#include <cerrno>
#include <cwchar>
#include "plugin_abi.h"
#include <atomic>
#include <cstdio>

#ifdef _WIN32
#include <windows.h>
#else
#include <cstdlib>
#include <fcntl.h>
#include <spawn.h>
#include <signal.h>
#include <sys/wait.h>
#include <unistd.h>
extern char** environ;
#endif

namespace {
std::atomic<const CascadeHostApi*> host{nullptr};

struct Agent {
#ifdef _WIN32
    HANDLE process = nullptr;
    HANDLE input = nullptr;

    bool start() {
        wchar_t node[4096], script[4096];
        DWORD n = GetEnvironmentVariableW(L"RADICODEX_NODE", node, 4096);
        DWORD s = GetEnvironmentVariableW(L"RADICODEX_CENTRAL", script, 4096);
        if (!n || n >= 4096 || !s || s >= 4096 || wcschr(node, L'"') || wcschr(script, L'"')) return false;
        wchar_t command[8300];
        if (swprintf(command, 8300, L"\"%ls\" \"%ls\" --foxsdr-host", node, script) < 0) return false;
        SECURITY_ATTRIBUTES inherit{sizeof(inherit), nullptr, TRUE};
        HANDLE read = nullptr;
        if (!CreatePipe(&read, &input, &inherit, 0)) return false;
        HANDLE log = CreateFileW(L"NUL", GENERIC_WRITE, FILE_SHARE_WRITE, &inherit, OPEN_EXISTING, 0, nullptr);
        PROCESS_INFORMATION child{};
        STARTUPINFOEXW startup{};
        startup.StartupInfo.cb = sizeof(startup);
        startup.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
        startup.StartupInfo.hStdInput = read;
        startup.StartupInfo.hStdOutput = startup.StartupInfo.hStdError = log;
        // Only the stdin pipe and the NUL sink are inherited; no other handle of the host leaks into the child.
        HANDLE inherited[2] = {read, log};
        SIZE_T listSize = 0;
        InitializeProcThreadAttributeList(nullptr, 1, 0, &listSize);
        LPPROC_THREAD_ATTRIBUTE_LIST attributes = nullptr;
        if (listSize) attributes = static_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(HeapAlloc(GetProcessHeap(), 0, listSize));
        bool listReady = attributes && log != INVALID_HANDLE_VALUE &&
            InitializeProcThreadAttributeList(attributes, 1, 0, &listSize);
        bool listSet = listReady &&
            UpdateProcThreadAttribute(attributes, 0, PROC_THREAD_ATTRIBUTE_HANDLE_LIST, inherited, sizeof(inherited), nullptr, nullptr);
        startup.lpAttributeList = attributes;
        bool started = listSet && SetHandleInformation(input, HANDLE_FLAG_INHERIT, 0) &&
            CreateProcessW(node, command, nullptr, nullptr, TRUE, CREATE_NO_WINDOW | EXTENDED_STARTUPINFO_PRESENT,
                           nullptr, nullptr, &startup.StartupInfo, &child);
        if (listReady) DeleteProcThreadAttributeList(attributes);
        if (attributes) HeapFree(GetProcessHeap(), 0, attributes);
        if (log != INVALID_HANDLE_VALUE) CloseHandle(log);
        CloseHandle(read);
        if (started) {
            CloseHandle(child.hThread);
            process = child.hProcess;
        } else stop();
        return started;
    }

    bool running() {
        if (!process) return false;
        if (WaitForSingleObject(process, 0) == WAIT_TIMEOUT) return true;
        CloseHandle(process);
        process = nullptr;
        stop();
        return false;
    }

    void stop() { if (input) { CloseHandle(input); input = nullptr; } }
    ~Agent() {
        stop();
        if (process) {
            // The agent exits when its stdin closes; if it does not within 12 s it is terminated, like the POSIX branch.
            if (WaitForSingleObject(process, 12000) == WAIT_TIMEOUT) {
                TerminateProcess(process, 1);
                WaitForSingleObject(process, 5000);
            }
            CloseHandle(process);
            process = nullptr;
        }
    }
#else
    pid_t process = -1;
    int input = -1;

    bool start() {
        const char* node = std::getenv("RADICODEX_NODE");
        const char* script = std::getenv("RADICODEX_CENTRAL");
        if (!node || node[0] != '/' || !script || script[0] != '/') return false;
        int pipeEnds[2];
        if (pipe(pipeEnds) != 0) return false;
        auto moveFd = [](int fd) {
            const int replacement = fcntl(fd, F_DUPFD_CLOEXEC, 3);
            close(fd);
            return replacement;
        };
        const int read = moveFd(pipeEnds[0]);
        input = moveFd(pipeEnds[1]);
        if (read < 0 || input < 0) {
            if (read >= 0) close(read);
            stop();
            return false;
        }
        posix_spawn_file_actions_t actions;
        if (posix_spawn_file_actions_init(&actions) != 0) {
            close(read);
            stop();
            return false;
        }
        char* const argv[] = {const_cast<char*>(node), const_cast<char*>(script),
                              const_cast<char*>("--foxsdr-host"), nullptr};
        const bool started = posix_spawn_file_actions_adddup2(&actions, read, STDIN_FILENO) == 0 &&
            posix_spawn(&process, node, &actions, nullptr, argv, environ) == 0;
        posix_spawn_file_actions_destroy(&actions);
        close(read);
        if (!started) { process = -1; stop(); }
        return started;
    }

    bool running() {
        if (process < 0) return false;
        const pid_t result = waitpid(process, nullptr, WNOHANG);
        if (result == 0 || (result < 0 && errno == EINTR)) return true;
        process = -1;
        stop();
        return false;
    }

    void stop() { if (input >= 0) { close(input); input = -1; } }
    ~Agent() {
        stop();
        for (int attempt = 0; attempt < 120 && running(); ++attempt) usleep(100000);
        if (process >= 0) {
            kill(process, SIGKILL);
            while (waitpid(process, nullptr, 0) < 0 && errno == EINTR) {}
        }
    }
#endif
    const char* state = "Detenido";
};

void attach(const CascadeHostApi* api) {
    if (host.exchange(api) == api) return;
    if (CASCADE_HOST_HAS(api, add_command)) {
        api->add_command(api->ctx, 1, "Iniciar agente RadiCodex");
        api->add_command(api->ctx, 2, "Detener agente RadiCodex");
    }
}

void* create() { try { return new Agent; } catch (...) { return nullptr; } }
void destroy(void* agent) { delete static_cast<Agent*>(agent); }

uint32_t columns(void*, char labels[CASCADE_PANEL_MAX_COLUMNS][CASCADE_PANEL_CELL_CHARS]) {
    std::snprintf(labels[0], CASCADE_PANEL_CELL_CHARS, "Agente RadiCodex");
    return 1;
}

int32_t rows(void* handle, CascadePanelRow* output, uint32_t capacity) {
    if (!handle || !capacity) return 0;
    auto& agent = *static_cast<Agent*>(handle);
    const auto* api = host.load();
    bool active = agent.running();
    uint32_t id;
    while (CASCADE_HOST_HAS(api, poll_command) && api->poll_command(api->ctx, &id) == 1) {
        if (id == 1 && !active) {
            active = agent.start();
            agent.state = active ? "Proceso iniciado" : "Error al iniciar";
        } else if (id == 2 && active) {
            agent.stop();
            agent.state = "Deteniendo";
        }
    }
    if (!active && (agent.state[0] == 'P' || agent.state[0] == 'D')) agent.state = "Detenido";
    output[0] = CascadePanelRow{};
    std::snprintf(output[0].cells[0], CASCADE_PANEL_CELL_CHARS, "%s", agent.state);
    return 1;
}

const CascadeHostClientApi hostApi = {sizeof(CascadeHostClientApi), &attach};
const CascadePanelApi panel = {sizeof(CascadePanelApi), "RadiCodex", &create, &columns, &rows, &destroy};
const CascadeCapabilityEntry capabilities[] = {
    {CASCADE_CAP_HOST_CLIENT, sizeof(hostApi), &hostApi},
    {CASCADE_CAP_PANEL, sizeof(panel), &panel}
};
const CascadePluginDesc descriptor = {sizeof(CascadePluginDesc), CASCADE_PLUGIN_ABI_VERSION,
    "RadiCodex", "0.1.0", "BricoHams", "GPL-3.0-or-later",
    CASCADE_CAP_HOST_CLIENT | CASCADE_CAP_PANEL, 2, capabilities};
}

extern "C" CASCADE_PLUGIN_EXPORT const CascadePluginDesc* cascade_plugin_query(uint32_t version) {
    return version == CASCADE_PLUGIN_ABI_VERSION ? &descriptor : nullptr;
}
