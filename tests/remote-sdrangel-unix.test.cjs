"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createUnix, driverScript, installScript, DEB, DMG } = require("../remote-sdrangel-unix.cjs");

const folder = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sdr-unix-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const never = async () => { throw new Error("nothing may run"); };

test("Linux: a receiver is ready once the station can open it and the TV driver has let it go", async t => {
  const dir = folder(t);
  const sys = path.join(dir, "sys"), dev = path.join(dir, "dev");
  const device = (id, values) => { for (const [name, value] of Object.entries(values)) put(path.join(sys, id, name), `${value}\n`); };
  device("1-1", { idVendor: "0bda", idProduct: "2838", busnum: 1, devnum: 5, product: "Blog V4L", serial: "00000001" });
  device("1-2", { idVendor: "046d", idProduct: "c52b", busnum: 1, devnum: 6 });
  const unix = createUnix({ platform: "linux", run: never, sys, dev });
  assert.deepEqual(await unix.receivers(), [{ id: "1-1", name: "RTL-SDR", type: "RTLSDR", ready: false, other: false, product: "Blog V4L", serial: "00000001" }]);
  put(path.join(dev, "001", "005"), "");
  assert.equal((await unix.receivers())[0].ready, true);
  if (process.platform !== "win32") { // Windows has no such file names.
    const driver = path.join(dir, "drivers", "dvb_usb_rtl28xxu");
    fs.mkdirSync(driver, { recursive: true });
    fs.mkdirSync(path.join(sys, "1-1:1.0"));
    fs.symlinkSync(driver, path.join(sys, "1-1:1.0", "driver"));
    assert.equal((await unix.receivers())[0].ready, false, "taken by the TV driver");
  }
  assert.deepEqual(await createUnix({ platform: "linux", run: never, sys: path.join(dir, "none") }).receivers(), []);
});

test("macOS: receivers are read from the USB list and need no driver", async () => {
  const text = `+-o Root  <class IORegistryEntry>
  +-o Blog V4L@01100000  <class IOUSBHostDevice, id 0x1>
      {
        "idProduct" = 10296
        "idVendor" = 3034
        "USB Product Name" = "Blog V4L"
        "USB Serial Number" = "00000001"
      }
  +-o Keyboard@01200000  <class IOUSBHostDevice, id 0x2>
      {
        "idProduct" = 591
        "idVendor" = 1452
      }`;
  const list = await createUnix({ platform: "darwin", run: async () => text }).receivers();
  assert.deepEqual(list.map(({ name, ready, product, serial }) => [name, ready, product, serial]), [["RTL-SDR", true, "Blog V4L", "00000001"]]);
});

test("each system gets its own package, and an unknown one is left to its owner", async t => {
  const release = path.join(folder(t), "os-release");
  const plan = (text, { candidate = "(none)", ...more } = {}) => {
    fs.writeFileSync(release, text);
    return createUnix({ platform: "linux", arch: "x64", release, env: { DISPLAY: ":0" }, run: async () => `sdrangel:\n  Candidate: ${candidate}\n`, ...more }).plan();
  };
  const noble = 'ID=ubuntu\nVERSION_ID="24.04"\nUBUNTU_CODENAME=noble\n';
  assert.equal((await plan("ID=kali\n", { candidate: "7.27.2+dfsg-1" })).kind, "repository");
  assert.equal((await plan(noble)).pack, DEB["noble-x64"]);
  assert.equal((await plan('ID=linuxmint\nVERSION_ID="22"\nUBUNTU_CODENAME=noble\n')).pack, DEB["noble-x64"]);
  assert.equal((await plan('ID=ubuntu\nVERSION_ID="26.04"\n', { arch: "arm64" })).pack, DEB["26.04-arm64"]);
  assert.equal(await plan(noble, { arch: "arm64" }), null);
  assert.equal(await plan(noble, { env: {} }), null, "the official package needs a screen");
  assert.equal(await plan("ID=fedora\n", { run: async () => { throw Object.assign(new Error("x"), { code: "ENOENT" }); } }), null);
  const mac = (arch, osMajor) => createUnix({ platform: "darwin", arch, osMajor, run: never }).plan();
  assert.equal((await mac("arm64", 24)).pack, DMG);
  assert.equal(await mac("x64", 24), null);
  assert.equal(await mac("arm64", 23), null);
});

test("Linux asks for one permission for everything, checks the file again as root, and names each failure", async () => {
  const scripts = [];
  const answer = result => createUnix({ platform: "linux", user: () => 1000, run: async (file, args) => { scripts.push([file, args]); if (result) throw Object.assign(new Error("x"), { code: result }); return ""; } });
  const chosen = { kind: "package", pack: DEB["noble-x64"] };
  assert.equal(await answer().install(chosen, "/home/o'neil/setup.deb", true), null);
  assert.equal(scripts.length, 1);
  const [file, [shell, flags, script]] = scripts[0];
  assert.deepEqual([file, shell, flags], ["pkexec", "/bin/sh", "-ec"]);
  assert.match(script, new RegExp(`${DEB["noble-x64"].sha256}  \\$d/sdrangel\\.deb" \\| sha256sum -c`));
  assert.ok(script.includes("'/home/o'\\''neil/setup.deb'"), script);
  assert.ok(script.indexOf("sha256sum") < script.indexOf("apt-get install"));
  assert.match(script, /blacklist dvb_usb_rtl28xxu[\s\S]*OWNER="1000"/);
  for (const [code, reason] of [[126, "PERMISSION"], [127, "PERMISSION"], ["ENOENT", "PERMISSION"], [21, "DIGEST"], [23, "DRIVER"], [100, "INSTALL"]]) assert.equal(await answer(code).install(chosen, "/x", false), reason);
  assert.throws(() => driverScript('ham", RUN+="/bin/sh'));
  if (process.platform !== "win32") {
    // The receivers' part is a script inside the script: a real shell must read it whole and give its own failure.
    const shell = async more => { let code = 0; await createUnix({ platform: "linux", user: () => 1000, run: async (_, args) => { const done = require("node:child_process").spawnSync("/bin/sh", ["-ec", `PATH=${more}\n${args[2].replaceAll(/\/etc\/\S+\//g, "/nonexistent/")}`]); code = done.status; } }).install(null, "", true); return code; };
    assert.equal(await shell("/nonexistent"), 23);
  }
  assert.doesNotMatch(installScript({ kind: "repository" }), /http/);
});

test("macOS copies the application into the user's folder without asking for a permission", async t => {
  const dir = folder(t);
  const ran = [];
  const run = async (file, args, timeout, input) => {
    ran.push([path.posix.basename(file), input]);
    if (args[2] === "attach") fs.mkdirSync(path.join(args[6], "SDRangel.app"));
    if (file.endsWith("ditto")) fs.cpSync(args[0], args[1], { recursive: true });
    return "";
  };
  const unix = createUnix({ platform: "darwin", run, home: dir });
  assert.equal(await unix.install({ kind: "app", pack: DMG }, path.join(dir, "setup.dmg"), false, dir), null);
  assert.deepEqual(ran, [["env", "Y\n"], ["ditto", undefined], ["hdiutil", undefined]], "the image waits for an answer to its licence");
  assert.deepEqual(fs.readdirSync(path.join(dir, "Applications")), ["SDRangel.app"]);
  assert.equal(await createUnix({ platform: "darwin", home: dir, run: async () => { throw new Error("bad image"); } }).install({ kind: "app", pack: DMG }, "x", false, dir), "INSTALL");
});

test("only SDRangel's own processes are listed, and the server without a window comes first", async () => {
  const unix = createUnix({ platform: "linux", env: { PATH: "/usr/bin", DISPLAY: ":0" }, run: async () => "  10 sdrangelsrv\n  11 /Applications/SDRangel.app/Contents/MacOS/SDRangel\n  12 sdrangel-helper\n  13 bash\n" });
  assert.deepEqual(await unix.processes(), ["10", "11"]);
  const names = unix.programs().map(file => path.basename(file));
  assert.equal(names[0], "sdrangelsrv");
  assert.ok(names.includes("sdrangel"));
  assert.ok(!createUnix({ platform: "linux", env: { PATH: "/usr/bin" }, run: never }).programs().some(file => path.basename(file) === "sdrangel"), "no window without a screen");
});
