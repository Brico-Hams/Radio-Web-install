"use strict";

// What the SDRangel service needs from Linux and macOS: the receivers plugged in, the program, and how to install both.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const RELEASE = "https://github.com/f4exb/sdrangel/releases/download/v8.4.0/";
const file = (name, size, sha256) => Object.freeze({ version: "8.4.0", url: RELEASE + name, size, sha256 });
// Raise them together with PACKAGE in remote-sdrangel.cjs.
const DEB = Object.freeze({
  "jammy-x64": file("sdrangel_8.4.0_ubuntu-22.04_amd64.deb", 175125406, "a5666e4131e4f8bdeaae6c045eab5179e691d47397138908bba590840504b460"),
  "noble-x64": file("sdrangel_8.4.0_ubuntu-24.04_amd64.deb", 175415648, "31473d6e0bcdabaaff044e78777c1158f87819526020fb5e265df3c6bb0ea4c2"),
  "26.04-x64": file("sdrangel_8.4.0_ubuntu-26.04_amd64.deb", 174120282, "2ad2c911b62498dc72d274cb01b68c7f3e91009208d633f1b1538fa15e2647c5"),
  "26.04-arm64": file("sdrangel_8.4.0_ubuntu-26.04_arm64.deb", 172212246, "c407a4b615d8e3784284b8871c5352d24480ff873e8785fc141eeb10ef53b7e6")
});
// Built for macOS 15 on Apple processors; there is no official one for Intel.
const DMG = file("sdrangel-8.4.0_mac-15.8.3_arm64.dmg", 542283852, "8d1383e46b512c00206febe8dc6a8ccb957ae84a19bf1537026a3d6157023585");
const USB = Object.freeze({
  "0bda:2838": ["RTL-SDR", "RTLSDR"], "0bda:2832": ["RTL-SDR", "RTLSDR"], "1d50:6089": ["HackRF", "HackRF"], "1d50:60a1": ["Airspy", "Airspy"], "03eb:800c": ["Airspy HF+", "AirspyHF"]
});
const word = text => `'${String(text).replaceAll("'", "'\\''")}'`;

// Linux lends an RTL-SDR to its own TV driver and lets only root open the others: the station's account gets them instead.
function driverScript(user) {
  if (!Number.isSafeInteger(user) || user < 0) throw new Error("user");
  const rules = Object.keys(USB).map(id => id.split(":")).map(([vendor, product]) => `SUBSYSTEM=="usb", ATTR{idVendor}=="${vendor}", ATTR{idProduct}=="${product}", OWNER="${user}", MODE="0660"`);
  return [
    "echo 'blacklist dvb_usb_rtl28xxu' > /etc/modprobe.d/bricohams-sdr.conf", "modprobe -r dvb_usb_rtl28xxu 2>/dev/null || true",
    `printf '%s\\n' ${rules.map(word).join(" ")} > /etc/udev/rules.d/70-bricohams-sdr.rules`,
    "udevadm control --reload-rules", "udevadm trigger --action=add --subsystem-match=usb", "udevadm settle --timeout=10 || true"
  ].join("\n");
}

function installScript(plan, download) {
  if (plan.kind === "repository") return "export DEBIAN_FRONTEND=noninteractive\napt-get update -qq || true\napt-get install -y sdrangel";
  // Checked again on a copy that only root can change.
  return ["export DEBIAN_FRONTEND=noninteractive", "d=$(mktemp -d)", "trap 'rm -rf \"$d\"' EXIT", "chmod 755 \"$d\"", `cp ${word(download)} "$d/sdrangel.deb"`,
    `echo "${plan.pack.sha256}  $d/sdrangel.deb" | sha256sum -c - >/dev/null || exit 21`, "chmod 644 \"$d/sdrangel.deb\"", "apt-get install -y \"$d/sdrangel.deb\""].join("\n");
}

function createUnix({ platform, run, env = process.env, arch = process.arch, sys = "/sys/bus/usb/devices", dev = "/dev/bus/usb", release = "/etc/os-release", home = os.homedir(), osMajor = Number(os.release().split(".")[0]), user = () => os.userInfo().uid }) {
  const read = name => { try { return fs.readFileSync(name, "utf8").trim(); } catch { return ""; } };

  function linuxReceivers() {
    let names = [];
    try { names = fs.readdirSync(sys); } catch { return []; }
    return names.flatMap(id => {
      const known = USB[`${read(path.join(sys, id, "idVendor"))}:${read(path.join(sys, id, "idProduct"))}`.toLowerCase()];
      if (!known) return [];
      const node = path.join(dev, read(path.join(sys, id, "busnum")).padStart(3, "0"), read(path.join(sys, id, "devnum")).padStart(3, "0"));
      let ready = true;
      try { fs.accessSync(node, fs.constants.R_OK | fs.constants.W_OK); } catch { ready = false; }
      let driver = "";
      try { driver = path.basename(fs.readlinkSync(path.join(sys, `${id}:1.0`, "driver"))); } catch { /* None: free to open. */ }
      return [{ id, name: known[0], type: known[1], ready: ready && !/^dvb_/.test(driver), other: false, product: read(path.join(sys, id, "product")), serial: read(path.join(sys, id, "serial")) }];
    });
  }

  // macOS needs no driver for them.
  async function macReceivers() {
    const text = await run("/usr/sbin/ioreg", ["-p", "IOUSB", "-l", "-w0"], 20_000);
    return text.split(/\+-o /).slice(1).flatMap((block, index) => {
      const number = key => Number(new RegExp(`"${key}" = (\\d+)`).exec(block)?.[1] ?? 0).toString(16).padStart(4, "0");
      const label = (...keys) => keys.map(key => new RegExp(`"${key}" = "([^"]*)"`).exec(block)?.[1]).find(Boolean) ?? "";
      const known = USB[`${number("idVendor")}:${number("idProduct")}`];
      return known ? [{ id: String(index), name: known[0], type: known[1], ready: true, other: false, product: label("USB Product Name", "kUSBProductString"), serial: label("USB Serial Number", "kUSBSerialNumberString") }] : [];
    });
  }

  // The server without a window first: it also works on a computer with no screen.
  function programs() {
    if (platform === "darwin") return [path.join(home, "Applications"), "/Applications"].map(folder => path.join(folder, "SDRangel.app", "Contents", "MacOS", "SDRangel"));
    const folders = [...(env.PATH || "").split(path.delimiter).filter(folder => path.isAbsolute(folder) && !/^\/snap\//.test(folder)), "/usr/bin", "/usr/local/bin", "/opt/install/sdrangel/bin"];
    const screen = Boolean(env.DISPLAY || env.WAYLAND_DISPLAY);
    return ["sdrangelsrv", ...(screen ? ["sdrangel"] : [])].flatMap(name => folders.map(folder => path.join(folder, name)));
  }

  // How this system can get SDRangel, or null when its owner must install it.
  async function plan() {
    if (platform === "darwin") return arch === "arm64" && osMajor >= 24 ? { kind: "app", pack: DMG } : null;
    if (platform !== "linux") return null;
    const candidate = /Candidate:\s*(\S+)/.exec(await run("apt-cache", ["policy", "sdrangel"], 20_000).catch(() => ""))?.[1];
    if (candidate && candidate !== "(none)") return { kind: "repository", command: "sudo apt install sdrangel" };
    const about = read(release);
    const value = key => new RegExp(`^${key}="?([^"\\n]*)`, "m").exec(about)?.[1] ?? "";
    const pack = DEB[`${value("UBUNTU_CODENAME")}-${arch}`] ?? (value("ID") === "ubuntu" ? DEB[`${value("VERSION_ID")}-${arch}`] : null);
    // The official package has no server without a window.
    return pack && (env.DISPLAY || env.WAYLAND_DISPLAY) ? { kind: "package", pack } : null;
  }

  // Runs one script as root after the system's own question. Returns the reason it did not work, or null.
  async function asRoot(script) {
    try { await run("pkexec", ["/bin/sh", "-ec", script], 40 * 60_000); return null; }
    catch (error) { return error.code === "ENOENT" || error.code === 126 || error.code === 127 ? "PERMISSION" : error.code === 21 ? "DIGEST" : error.code === 23 ? "DRIVER" : "INSTALL"; }
  }

  // Copies the application into the user's own folder, which needs no permission.
  async function installApp(download, work) {
    const mount = path.join(work, "sdrangel-dmg");
    fs.mkdirSync(mount, { recursive: true });
    // The image shows the program's licence (GPL) and waits for an answer.
    await run("/usr/bin/env", ["PAGER=cat", "/usr/bin/hdiutil", "attach", "-nobrowse", "-readonly", "-mountpoint", mount, download], 5 * 60_000, "Y\n");
    try {
      const app = fs.readdirSync(mount).find(name => /^sdrangel.*\.app$/i.test(name));
      if (!app) throw new Error("app");
      const target = path.join(home, "Applications", "SDRangel.app"), part = `${target}.part`;
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.rmSync(part, { recursive: true, force: true });
      await run("/usr/bin/ditto", [path.join(mount, app), part], 10 * 60_000);
      fs.renameSync(part, target);
    } finally {
      await run("/usr/bin/hdiutil", ["detach", mount, "-force"], 60_000).catch(() => {});
      try { fs.rmdirSync(mount); } catch { /* Still mounted, or used again next time. */ }
    }
  }

  return {
    receivers: async () => (platform === "darwin" ? macReceivers() : linuxReceivers()),
    async processes() {
      const text = await run("ps", ["-ax", "-o", "pid=", "-o", "comm="], 15_000);
      return text.split("\n").map(line => /^\s*(\d+)\s+(.+?)\s*$/.exec(line)).filter(match => match && /^sdrangel(srv)?$/i.test(path.posix.basename(match[2]))).map(match => match[1]);
    },
    // shortcut: its desktop program ends without saving its last window settings, ask it through its own menu if that matters.
    end: (pid, force) => run("kill", [force ? "-KILL" : "-TERM", pid], 15_000),
    programs, plan,
    // One question for everything that needs root. `drivers` asks for the receivers' access too.
    async install(chosen, download, drivers, work) {
      if (chosen?.kind === "app") { try { await installApp(download, work); } catch { return "INSTALL"; } return null; }
      const script = [chosen ? installScript(chosen, download) : "", drivers ? `/bin/sh -ec ${word(driverScript(user()))} || exit 23` : ""].filter(Boolean).join("\n");
      return script ? asRoot(script) : null;
    }
  };
}

module.exports = { createUnix, driverScript, installScript, DEB, DMG };
