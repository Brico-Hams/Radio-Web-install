"use strict";

// SDRangel as a part of the station: installed once when the owner asks, started, set up and closed by the agent. The
// official Windows package has no server program, so its desktop program is run; both answer the same local API. What is
// different on Linux and macOS is in remote-sdrangel-unix.cjs.
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { writeAtomic, renameWithRetry } = require("./remote-files.cjs");
const { fetchInstaller, runProgram, portFree } = require("./remote-foxsdr.cjs");
const { createUnix } = require("./remote-sdrangel-unix.cjs");
const { createSdrRadio, RANGES } = require("./remote-sdr-radio.cjs");

const CONFIG_FILE = "sdrangel-service.json";
const INCOMPLETE_FILE = "sdrangel-install.incomplete";
const SETUP_FILE = { win32: "sdrangel-setup.exe", darwin: "sdrangel-setup.dmg" };
// GPL-3.0. Raise all four values together.
const PACKAGE = Object.freeze({
  version: "8.4.0", size: 424361128,
  url: "https://github.com/f4exb/sdrangel/releases/download/v8.4.0/sdrangel-8.4.0-win64.exe",
  sha256: "c33bef7af70e0202bc9c2210606f0977c1900fb63a07458ae1b0a48cde3b0dca"
});
// Receivers the agent opens by itself: SDRangel's hardware type and the name of its settings object.
const RECEIVERS = Object.freeze({
  RTLSDR: "rtlSdrSettings", Airspy: "airspySettings", AirspyHF: "airspyHFSettings", HackRF: "hackRFInputSettings", SDRplayV3: "sdrPlayV3Settings"
});
// The same receivers on USB. Only these may be given Windows' own WinUSB driver; an RTL-SDR only on its radio interface.
const USB = Object.freeze([
  { name: "RTL-SDR", type: "RTLSDR", id: /^USB\\VID_0BDA&PID_283[28]&MI_00\\[\w&.-]+$/i },
  { name: "HackRF", type: "HackRF", id: /^USB\\VID_1D50&PID_6089\\[\w&.-]+$/i },
  { name: "Airspy", type: "Airspy", id: /^USB\\VID_1D50&PID_60A1\\[\w&.-]+$/i },
  { name: "Airspy HF+", type: "AirspyHF", id: /^USB\\VID_03EB&PID_800C\\[\w&.-]+$/i }
]);
// SDRangel opens an RTL-SDR with no gain and 64 kHz of spectrum. These suit a V4 on HF and VHF: 2.4 MHz, a middle gain (in
// tenths of a dB) that does not overload with HF's strong signals, and no power sent up the antenna cable.
const RTL_START = Object.freeze({ devSampleRate: 2_400_000, lowSampleRate: 0, log2Decim: 0, rfBandwidth: 2_500_000, dcBlock: 1, agc: 0, noModMode: 0, biasTee: 0 });
const RTL_GAIN = 297;
const FIRST_PORT = 8091;
const sdrError = (code, status = 409) => Object.assign(new Error(code), { code, status });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const quote = text => `'${String(text).replaceAll("'", "''")}'`;

function validate(config) {
  const port = value => Number.isInteger(value) && value >= 1024 && value <= 65535;
  if (!config || typeof config.executable !== "string" || !path.isAbsolute(config.executable) || !/^sdrangel(srv|\.exe)?$/i.test(path.basename(config.executable)) ||
      !port(config.port) || !port(config.spectrumPort) || config.port === config.spectrumPort ||
      typeof config.radio !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(config.radio) || typeof config.follow !== "boolean") {
    throw new Error("La configuración de SDRangel no es válida.");
  }
  return config;
}

function load(configDir) {
  try { return validate(JSON.parse(fs.readFileSync(path.join(configDir, CONFIG_FILE), "utf8"))); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

// One request to the local API. The program has no password: it listens on this machine only.
async function request(port, method, route, body) {
  const response = await fetch(`http://127.0.0.1:${port}/sdrangel${route}`, {
    method, redirect: "error", signal: AbortSignal.timeout(5000),
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {})
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${route}: ${response.status}`);
  return text ? JSON.parse(text) : {};
}

function start(config, log) {
  const child = spawn(config.executable, ["--api-address", "127.0.0.1", "--api-port", String(config.port)],
    { shell: false, cwd: path.dirname(config.executable), stdio: "ignore" });
  child.once("error", error => log(`SDRangel: ${error.message}`));
  return child.pid;
}

// Gives a receiver Windows' own WinUSB driver, already on the computer and signed by Microsoft. The interface GUID is what
// the receiver libraries look for.
const DRIVER_CODE = `using System;using System.Runtime.InteropServices;
public static class SdrDriver{const CharSet U=CharSet.Unicode;
[StructLayout(LayoutKind.Sequential)]struct Dev{public int cb;public Guid g;public uint i;public IntPtr r;}
[StructLayout(LayoutKind.Sequential,CharSet=U)]struct Drv{public int cb;public uint t;public IntPtr r;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=256)]public string d,m,p;public long f;public long v;}
[StructLayout(LayoutKind.Sequential,CharSet=U)]struct Prm{public int cb;public uint f,x;public IntPtr h,m,c,q,s;public uint r;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=260)]public string path;}
[DllImport("setupapi",SetLastError=true)]static extern IntPtr SetupDiCreateDeviceInfoList(IntPtr g,IntPtr h);
[DllImport("setupapi",SetLastError=true,CharSet=U)]static extern bool SetupDiOpenDeviceInfoW(IntPtr s,string id,IntPtr h,uint f,ref Dev d);
[DllImport("setupapi",SetLastError=true,CharSet=U)]static extern bool SetupDiGetDeviceInstallParamsW(IntPtr s,ref Dev d,ref Prm p);
[DllImport("setupapi",SetLastError=true,CharSet=U)]static extern bool SetupDiSetDeviceInstallParamsW(IntPtr s,ref Dev d,ref Prm p);
[DllImport("setupapi",SetLastError=true)]static extern bool SetupDiBuildDriverInfoList(IntPtr s,ref Dev d,uint t);
[DllImport("setupapi",SetLastError=true,CharSet=U)]static extern bool SetupDiEnumDriverInfoW(IntPtr s,ref Dev d,uint t,uint i,ref Drv v);
[DllImport("setupapi",SetLastError=true,CharSet=U)]static extern bool SetupDiGetDriverInfoDetailW(IntPtr s,ref Dev d,ref Drv v,IntPtr b,int n,out int need);
[DllImport("newdev",SetLastError=true)]static extern bool DiInstallDevice(IntPtr h,IntPtr s,ref Dev d,ref Drv v,uint f,out bool reboot);
static void Ok(bool ok){if(!ok)throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());}
public static void Install(string id,bool dry){var s=SetupDiCreateDeviceInfoList(IntPtr.Zero,IntPtr.Zero);var d=new Dev();d.cb=Marshal.SizeOf(d);
Ok(SetupDiOpenDeviceInfoW(s,id,IntPtr.Zero,0,ref d));var p=new Prm();p.cb=Marshal.SizeOf(p);Ok(SetupDiGetDeviceInstallParamsW(s,ref d,ref p));
p.f|=0x10000;p.x|=0x800;p.path=Environment.GetFolderPath(Environment.SpecialFolder.Windows)+"\\\\INF\\\\winusb.inf";
Ok(SetupDiSetDeviceInstallParamsW(s,ref d,ref p));Ok(SetupDiBuildDriverInfoList(s,ref d,1));var b=Marshal.AllocHGlobal(8192);
for(uint i=0;;i++){var v=new Drv();v.cb=Marshal.SizeOf(v);Ok(SetupDiEnumDriverInfoW(s,ref d,1,i,ref v));Marshal.WriteInt32(b,1584);int n;
Ok(SetupDiGetDriverInfoDetailW(s,ref d,ref v,b,8192,out n));if(Marshal.PtrToStringUni(IntPtr.Add(b,32))!="WINUSB")continue;
bool r;if(!dry)Ok(DiInstallDevice(IntPtr.Zero,s,ref d,ref v,0,out r));return;}}}`;

// The part that needs the administrator's permission, as one script so Windows asks once. It travels in the command line:
// a script file could be changed by another program before Windows runs it.
function adminScript({ installer, sha256, drivers = [], dry = false }) {
  return [
    "$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue';$code=0",
    // The file stays open without write or delete sharing from the check until the installer ends.
    ...(installer ? [`try{$f=[IO.File]::Open(${quote(installer)},'Open','Read','Read');try{`,
      `if([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($f)).Replace('-','') -ne ${quote(sha256)}){$code=21}`,
      `else{$p=Start-Process -FilePath ${quote(installer)} -ArgumentList '/S' -PassThru;$null=$p.Handle;$p.WaitForExit();if($p.ExitCode){$code=22}}}finally{$f.Close()}}catch{$code=22}`] : []),
    ...(drivers.length ? [`$bad=0;try{Add-Type -TypeDefinition @'\n${DRIVER_CODE}\n'@}catch{$bad=100}`, `foreach($id in ${drivers.map(quote).join(",")}){try{[SdrDriver]::Install($id,$${dry})`,
      ...(dry ? [] : ["$k=\"HKLM:\\SYSTEM\\CurrentControlSet\\Enum\\$id\\Device Parameters\"", "if(!(Test-Path $k)){$null=New-Item $k}",
        "if(!(Get-ItemProperty $k).DeviceInterfaceGUIDs){$null=New-ItemProperty $k DeviceInterfaceGUIDs -PropertyType MultiString -Value @(\"{$([guid]::NewGuid())}\")}",
        "$null=pnputil /restart-device $id"]), "}catch{$bad=100}}", "$code=$code+$bad"] : []),
    "exit $code"
  ].join("\n");
}

const encode = script => Buffer.from(script, "utf16le").toString("base64");
const powershell = env => path.join(env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");

function createService({ configDir, log = () => {}, startProcess = start, platform = process.platform, env = process.env, fetchImpl, pack = PACKAGE,
  run = runProgram, isFree = portFree, api = request, unixOf = createUnix, frequencyOf = () => null, isReceiver = () => false, radioCards = [], sdrPorts = {}, onChange = () => {}, tickMs = 3000, untilMs = 300, pauseMs = 2000, closeWaitMs = 5000 } = {}) {
  let config = null;
  let phase = null;
  let failure = null;
  let work = Promise.resolve();
  let closed = false;
  let mountedAt = null;
  let pids = []; // The copy the agent started or took over. No other SDRangel is ever closed.
  let answering = false;
  let seen = { text: "", times: 0 };
  let stopped = 0;
  let highOnly = null;
  let added = null; // The empty place the agent opened, reused if a try is cut short.
  let chosen = null; // Which receiver it is: SDRangel gives the places new numbers when one is closed.
  let failures = 0;
  let pause = 0;
  let plugged = false;
  let index = null; // The receiver's place in SDRangel once it has been set up.
  let reading = null;
  let timer = null;
  let ticking = null;
  let usb = { at: 0, list: [] };
  const abort = new AbortController();
  try { config = load(configDir); } catch (error) { log(error.message); }
  const windows = platform === "win32";
  const unix = ["linux", "darwin", "freebsd"].includes(platform) ? unixOf({ platform, run, env }) : null;
  const supported = windows || unix !== null;
  const incomplete = path.join(configDir, INCOMPLETE_FILE);
  const setupFile = path.join(configDir, SETUP_FILE[platform] ?? "sdrangel-setup.deb");
  // Left behind only if the station ended in the middle of an installation.
  try { fs.rmSync(setupFile, { force: true }); } catch { /* The installer still has it open; the next download replaces it. */ }
  const shell = script => run(powershell(env), ["-NoProfile", "-NonInteractive", "-EncodedCommand", encode(`$ProgressPreference='SilentlyContinue'\n${script}`)], 40 * 60_000);

  function program() {
    if (fs.existsSync(incomplete)) return null;
    return [config?.executable, ...unix ? unix.programs() : [env.ProgramFiles, env["ProgramFiles(x86)"]].filter(Boolean).map(folder => path.join(folder, "SDRangel", "sdrangel.exe"))]
      .find(file => file && fs.existsSync(file)) ?? null;
  }

  // The receivers plugged into this computer and whether Windows has a driver for them.
  async function receivers(fresh = false) {
    if (!supported) return [];
    if (!fresh && Date.now() - usb.at < 10_000) return usb.list;
    if (unix) return (usb = { at: Date.now(), list: await unix.receivers() }).list;
    const text = await shell("Get-CimInstance Win32_PnPEntity -Filter \"DeviceID LIKE 'USB%'\" | Where-Object Present | ForEach-Object { \"$($_.DeviceID)|$($_.Service)\" }");
    const list = text.split(/\r?\n/).flatMap(line => {
      const [id, service = ""] = line.trim().split("|");
      const known = USB.find(entry => entry.id.test(id));
      return known ? [{ id, name: known.name, type: known.type, ready: /^(winusb|libusbk|libusb0)$/i.test(service), other: service !== "" && !/^(winusb|libusbk|libusb0)$/i.test(service) }] : [];
    });
    usb = { at: Date.now(), list };
    return list;
  }

  // Airspy R2 and Mini start at 24 MHz. An RTL-SDR tunes below only if it is a Blog V4 or V4L, which names itself so on USB.
  async function startsAt24MHz(device) {
    if (device.hwType === "Airspy") return true;
    if (device.hwType !== "RTLSDR") return false;
    if (unix) return (await receivers().catch(() => [])).some(item => item.type === "RTLSDR" && item.product && !/^Blog V4L?$/.test(item.product) && item.serial.toLowerCase() === String(device.serial).toLowerCase());
    highOnly ??= shell("Get-CimInstance Win32_PnPEntity -Filter \"DeviceID LIKE 'USB%VID_0BDA&PID_283%'\" | Where-Object { $_.Present -and $_.DeviceID -notlike '*&MI_*' } | " +
      "ForEach-Object { \"$($_.DeviceID)|$((Get-PnpDeviceProperty -InstanceId $_.DeviceID -KeyName DEVPKEY_Device_BusReportedDeviceDesc).Data)\" }")
      .then(text => text.split(/\r?\n/).map(line => line.trim().split("|")).filter(([id, name]) => id && name && !/^Blog V4L?$/.test(name)).map(([id]) => id.split("\\").at(-1).toLowerCase()));
    return (await highOnly.catch(() => [])).includes(String(device.serial).toLowerCase());
  }

  async function processes() {
    if (unix) return unix.processes();
    const text = await shell("Get-CimInstance Win32_Process -Filter \"Name='sdrangel.exe'\" | ForEach-Object ProcessId");
    return text.split(/\s+/).filter(pid => /^\d+$/.test(pid));
  }

  async function closeProgram() {
    clearInterval(timer);
    timer = null;
    radio.close();
    await ticking;
    radio.close();
    failure = null; // What that copy could not do says nothing about the next one.
    failures = 0;
    pause = 0;
    plugged = false;
    index = null;
    added = null;
    reading = null;
    answering = false;
    seen = { text: "", times: 0 };
    stopped = 0;
    highOnly = null;
    try {
      // Its window is asked to close, so it saves its settings and frees the receiver. It is asked more than once: the first
      // time may only close a question it has open. What is left after that is ended.
      for (let attempt = 0; attempt < 10; attempt += 1) {
        const left = (await processes()).filter(pid => pids.includes(pid));
        if (!left.length) break;
        if (attempt % 2 === 0) for (const pid of left) await (unix ? unix.end(pid, attempt === 8) : run("taskkill", ["/PID", pid, ...(attempt === 8 ? ["/F"] : [])], 15_000)).catch(() => {});
        await wait(pauseMs);
      }
    } catch (error) { log(`SDRangel: ${error.message}`); }
    pids = [];
  }

  const call = (method, route, body) => api(config.port, method, route, body);
  const sets = async () => (await call("GET", "/devicesets")).deviceSets ?? [];
  const known = set => set?.samplingDevice?.direction === 0 && Object.hasOwn(RECEIVERS, set.samplingDevice.hwType);
  // SDRangel names the receiver before it has opened it, and starting it then would crash it. The bandwidth comes with the open one.
  const usable = set => known(set) && set.samplingDevice.bandwidth > 0;
  const identity = set => [set?.samplingDevice?.direction, set?.samplingDevice?.hwType, set?.samplingDevice?.serial].join("|");
  async function until(check) {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      if (timer === null) break; // Being closed.
      const result = await check();
      if (result) return result;
      await wait(untilMs);
    }
    throw sdrError("SDRANGEL_START");
  }

  // Used when the receiver is a radio of its own. A change of frequency or mode is applied at once, by a turn that starts after it.
  const own = () => config !== null && isReceiver(config.radio);
  const radio = createSdrRadio({
    call: (...args) => call(...args), setsOf: () => sets(), until: check => until(check), log, radioCards, ...sdrPorts,
    retune: async () => {
      if (ticking) await ticking;
      ticking ??= tick().finally(() => { ticking = null; });
      await ticking;
      if ((failure && failure !== "SDRANGEL_AUDIO") || !reading) throw sdrError(failure ?? "SDRANGEL_START");
    }
  });

  // Opens the receiver and its spectrum server. What the owner already had open in SDRangel is used as it is.
  async function setUp() {
    let list = await sets();
    let found = list.findIndex(known);
    if (found >= 0) await until(async () => usable((await sets())[found])).catch(() => { throw sdrError("SDRANGEL_DEVICE"); });
    else {
      const devices = (await call("GET", "/devices?direction=0")).devices ?? [];
      // Not one that another part of SDRangel already holds.
      const device = devices.find(item => Object.hasOwn(RECEIVERS, item.hwType) && !(item.deviceSetIndex >= 0));
      if (!device) throw sdrError("SDRANGEL_RECEIVER");
      if (added === null || list.length !== added.count || identity(list[added.at]) !== added.identity) {
        const count = list.length;
        await call("POST", "/deviceset?direction=0");
        list = await until(async () => { const now = await sets(); return now.length > count && now; });
        added = { at: list.length - 1, count: list.length, identity: identity(list.at(-1)) };
      }
      found = added.at;
      if (list[found].samplingDevice?.direction !== 0) throw sdrError("SDRANGEL_START");
      await call("PUT", `/deviceset/${found}/device`, { hwType: device.hwType, serial: device.serial, direction: 0 });
      await until(async () => usable((await sets())[found]));
      // Only here, the first time: from then on SDRangel keeps whatever the owner changes in its window.
      if (device.hwType === "RTLSDR") {
        const report = await call("GET", `/deviceset/${found}/device/report`).catch(() => ({}));
        const gains = (report.rtlSdrReport?.gains ?? []).map(item => item.gainCB).filter(Number.isFinite);
        const gain = gains.reduce((best, value) => (Math.abs(value - RTL_GAIN) < Math.abs(best - RTL_GAIN) ? value : best), gains[0] ?? RTL_GAIN);
        await call("PATCH", `/deviceset/${found}/device/settings`, { deviceHwType: "RTLSDR", direction: 0, rtlSdrSettings: { ...RTL_START, gain } });
      }
    }
    const base = `/deviceset/${found}`;
    const server = await call("GET", `${base}/spectrum/server`).catch(() => ({}));
    if (!server.run || server.listeningPort !== config.spectrumPort || server.listeningAddress !== "127.0.0.1") {
      if (server.run) await call("DELETE", `${base}/spectrum/server`);
      await call("PATCH", `${base}/spectrum/settings`, { wsSpectrumAddress: "127.0.0.1", wsSpectrumPort: config.spectrumPort });
      await call("POST", `${base}/spectrum/server`);
    }
    if ((await call("GET", `${base}/device/run`)).state !== "running") {
      // Each start without the receiver makes SDRangel show an error box, so one that was unplugged is waited for.
      const type = (await sets())[found]?.samplingDevice?.hwType;
      const present = (await receivers().catch(() => [])).some(item => item.type === type);
      if (plugged && !present) throw sdrError("SDRANGEL_RECEIVER");
      plugged ||= present;
      await call("POST", `${base}/device/run`);
    }
    await until(async () => (await call("GET", `${base}/device/run`)).state === "running").catch(() => { throw sdrError("SDRANGEL_DEVICE"); });
    chosen = identity((await sets())[found]);
    added = null;
    index = found;
  }

  // Returns the centre the receiver is left at.
  async function follow(device) {
    const wanted = own() ? radio.frequency() : config.follow ? frequencyOf(config.radio) : null;
    if (!Number.isSafeInteger(wanted) || wanted <= 0 || !(device.bandwidth > 0)) return device.centerFrequency;
    if (wanted < 24_000_000 && await startsAt24MHz(device)) throw sdrError("SDRANGEL_HF");
    if (Math.abs(wanted - device.centerFrequency) <= device.bandwidth * 0.3) return device.centerFrequency;
    // An eighth of the span to one side: receivers show a false signal exactly in their centre.
    const centerFrequency = Math.round(wanted + device.bandwidth / 8);
    if (centerFrequency === device.centerFrequency) return centerFrequency;
    await call("PATCH", `/deviceset/${index}/device/settings`, { deviceHwType: device.hwType, direction: 0, [RECEIVERS[device.hwType]]: { centerFrequency } });
    return centerFrequency;
  }

  async function tick() {
    try {
      let list = await sets();
      answering = true;
      if (index === null) {
        if (pause > 0) { pause -= 1; return; }
        // While it restores what was open the last time, the list still grows: the agent waits until it stays the same.
        const text = JSON.stringify(list.map(set => [set.samplingDevice?.hwType, set.samplingDevice?.serial, usable(set)]));
        seen = { text, times: text === seen.text ? seen.times + 1 : 0 };
        if (seen.times < 2 || (seen.times < 10 && list.some(set => known(set) && !usable(set)))) return;
        await setUp().catch(error => {
          // One more minute after each failed start, up to ten.
          if (error.code === "SDRANGEL_DEVICE") pause = Math.min(++failures, 10) * 20;
          throw error;
        });
        list = await sets();
      }
      const set = list[index];
      if (!usable(set) || identity(set) !== chosen) { index = null; reading = null; return; }
      const device = set.samplingDevice;
      stopped = device.state === "running" ? 0 : stopped + 1;
      // SDRangel restarts a receiver by itself after a fault. After a minute the agent tries too.
      if (stopped >= 20) { stopped = 0; index = null; }
      if (stopped >= 3 || index === null) { reading = null; throw sdrError("SDRANGEL_DEVICE"); }
      reading = { name: device.hwType, frequencyHz: device.centerFrequency, spanHz: device.bandwidth };
      failures = 0;
      if (own()) {
        const [low, high] = RANGES[device.hwType];
        radio.limit(low < 24_000_000 && await startsAt24MHz(device) ? 24_000_000 : low, high);
      }
      const centre = await follow(device);
      if (own()) {
        await radio.sync(index, set, centre);
        radio.open();
      } else await radio.remove(index, set);
      failure = own() && radio.silent() ? "SDRANGEL_AUDIO" : null;
    } catch (error) {
      if (error.code !== "SDRANGEL_HF") reading = null;
      if (!error.code?.startsWith?.("SDRANGEL_")) answering = false;
      // Until its API answers, SDRangel is still opening or has been closed.
      if (error.code?.startsWith?.("SDRANGEL_")) {
        if (failure !== error.code) log(`SDRangel: ${error.code}`);
        failure = error.code;
      }
    } finally { if (!reading) radio.close(); }
  }

  async function mount() {
    if (!config || closed || timer) return;
    try {
      const already = supported ? await processes() : [];
      const open = already.length > 0;
      if (closed) return;
      // One the owner opened may listen on other ports or the whole network: it is not taken over.
      if (open && !await api(config.port, "GET", "/devicesets").then(() => true, () => false)) throw sdrError("SDRANGEL_RUNNING");
      pids = open ? already : [String(startProcess(config, log))];
      mountedAt = Date.now();
      timer = setInterval(() => { ticking ??= tick().finally(() => { ticking = null; }); }, tickMs);
      timer.unref?.();
    } catch (error) {
      failure = error.code?.startsWith?.("SDRANGEL_") ? error.code : "SDRANGEL_START";
      log(`SDRangel: ${error.message}`);
    }
  }

  // Installs what is missing, with one permission request from Windows: the program, the receiver's driver, or both.
  async function prepare(withProgram) {
    const list = await receivers(true);
    const install = withProgram && !program();
    // With a receiver ready, or when only opening it again, Windows is not asked for the others: they have their own button.
    const missing = withProgram && (config || list.some(item => item.ready)) ? [] : list.filter(item => !item.ready && !item.other).map(item => item.id);
    if (!install && !missing.length) return;
    const file = setupFile;
    const plan = unix && install ? await unix.plan() : null;
    if (unix && install && !plan) throw sdrError("SDRANGEL_MANUAL");
    const wantedPack = unix ? plan?.pack : pack;
    try {
      if (install) {
        if ((await processes()).length) throw sdrError("SDRANGEL_RUNNING");
        if (wantedPack) {
          phase = "downloading";
          await fetchInstaller(file, { fetchImpl, pack: wantedPack, signal: AbortSignal.any([abort.signal, AbortSignal.timeout(60 * 60_000)]) })
            .catch(error => { throw sdrError(error.code === "FOXSDR_DIGEST" ? "SDRANGEL_DIGEST" : "SDRANGEL_DOWNLOAD"); });
        }
      }
      if (closed) throw sdrError("SDRANGEL_DOWNLOAD");
      phase = install ? "installing" : "driver";
      // An installer that stops half way leaves the program's file behind: the mark says it is not to be trusted.
      const marked = fs.existsSync(incomplete);
      if (install && plan?.kind !== "app") fs.writeFileSync(incomplete, ""); // The macOS copy appears whole or not at all.
      if (unix) {
        const reason = await unix.install(plan, file, missing.length > 0, configDir);
        if (install && (reason === "DRIVER" || (!marked && reason !== "INSTALL"))) fs.rmSync(incomplete, { force: true });
        if (reason) throw sdrError(install || reason === "PERMISSION" ? `SDRANGEL_${reason}` : "SDRANGEL_DRIVER");
        if (install) { fs.rmSync(incomplete, { force: true }); if (!program()) throw sdrError("SDRANGEL_INSTALL"); }
        if (missing.length && (await receivers(true)).some(item => missing.includes(item.id) && !item.ready)) throw sdrError("SDRANGEL_DRIVER");
        return;
      }
      const inner = encode(adminScript({ installer: install ? file : null, sha256: pack.sha256, drivers: missing }));
      const answer = (await shell(`try{$p=Start-Process -FilePath ${quote(powershell(env))} -Verb RunAs -WindowStyle Hidden -PassThru -Wait ` +
        `-ArgumentList '-NoProfile -NonInteractive -EncodedCommand ${inner}';"code=$($p.ExitCode)"}catch{"code=denied"}`)).match(/code=(\w+)/)?.[1];
      const code = Number(answer);
      if (install && !marked && (answer === "denied" || code % 100 === 21)) fs.rmSync(incomplete, { force: true });
      if (answer === "denied") throw sdrError("SDRANGEL_PERMISSION");
      if (code % 100 === 21) throw sdrError("SDRANGEL_DIGEST");
      if (install) {
        if (code % 100 !== 0) throw sdrError("SDRANGEL_INSTALL");
        fs.rmSync(incomplete, { force: true });
        if (!program()) throw sdrError("SDRANGEL_INSTALL");
      }
      const left = (await receivers(true)).filter(item => missing.includes(item.id) && !item.ready);
      if (left.length) throw sdrError("SDRANGEL_DRIVER");
    } finally { try { fs.rmSync(file, { force: true }); } catch { /* Removed at the next start. */ } }
  }

  function task(job) {
    if (!supported) throw sdrError("SDRANGEL_UNSUPPORTED");
    if (phase) throw sdrError("SDRANGEL_BUSY");
    failure = null;
    phase = "preparing";
    work = (async () => {
      try { await job(); }
      catch (error) {
        failure = error.code?.startsWith?.("SDRANGEL_") ? error.code : "SDRANGEL_FAILED";
        log(`SDRangel: ${error.message}`);
      } finally { phase = null; }
    })();
    return work;
  }

  const enable = (radio, followRadio) => task(async () => {
    let driverFailure = null;
    const had = program() !== null;
    // Without a driver the program still installs and starts: the panel then says what is missing.
    await prepare(true).catch(error => {
      if (error.code !== "SDRANGEL_DRIVER" && !(had && error.code === "SDRANGEL_PERMISSION")) throw error;
      driverFailure = error.code;
    });
    if (closed) return;
    phase = "preparing";
    // Only the agent's own copy is closed here; one the owner opened is reported by mount().
    if (config && mountedAt !== null) await closeProgram();
    let port = FIRST_PORT;
    const free = async () => { while (!await isFree(port)) if (++port > FIRST_PORT + 40) throw sdrError("SDRANGEL_PORT"); return port++; };
    const next = validate({ executable: program(), port: await free(), spectrumPort: await free(), radio, follow: followRadio });
    writeAtomic(path.join(configDir, CONFIG_FILE), JSON.stringify(next, null, 2) + "\n", (tmp, target) => renameWithRetry(fs, tmp, target));
    config = next;
    onChange(config);
    await mount();
    failure ??= driverFailure;
  });

  // SDRangel looks for receivers only when it opens.
  const installDriver = () => task(async () => {
    await prepare(false);
    if (!config || closed || mountedAt === null) return;
    await closeProgram();
    await mount();
  });

  async function disable() {
    if (phase) throw sdrError("SDRANGEL_BUSY");
    if (!config) return;
    failure = null;
    phase = "closing";
    try {
      fs.rmSync(path.join(configDir, CONFIG_FILE), { force: true });
      if (mountedAt !== null) await closeProgram();
      config = null;
      mountedAt = null;
      onChange(null);
    } finally { phase = null; }
  }

  async function state() {
    // During an installation Windows is busy with the same devices; the last list is enough.
    const list = phase ? usb.list : await receivers().catch(() => []);
    const service = !config ? "off" : reading ? "on" : answering && failure ? "idle" : mountedAt === null ? "stopped" : Date.now() - mountedAt < 90_000 ? "starting" : "silent";
    return {
      supported, installed: supported && program() !== null, system: platform, version: pack.version, sizeMb: Math.round(pack.size / 1e6), phase, failure, service,
      radio: config?.radio ?? null, follow: config?.follow ?? true, spectrumPort: config?.spectrumPort ?? null, receiver: reading,
      devices: list.map(({ name, ready, other }) => ({ name, ready, other }))
    };
  }

  return {
    config: () => config, busy: () => phase !== null, mount, enable, disable, state, installDriver, tick,
    async close() {
      closed = true;
      abort.abort();
      // Windows' question or its installer may last long, and they end well without the station.
      // This timer holds the process: without it the station could end before SDRangel is closed below.
      let timer;
      await Promise.race([work, new Promise(resolve => { timer = setTimeout(resolve, closeWaitMs); })]);
      clearTimeout(timer);
      if (config && mountedAt !== null) await closeProgram();
    }
  };
}

module.exports = { createService, adminScript, encode, load, request, PACKAGE, CONFIG_FILE };
