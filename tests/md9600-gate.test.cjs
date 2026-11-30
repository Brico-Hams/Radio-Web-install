const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { R, FakeMd9600, fakeSmall, quick, smallOptions, byteAt } = require("./md9600-fake-radio.cjs");

const G = () => R.MD9600Gate;
const bytesOf = (seed, size) => Uint8Array.from({ length: size }, (_, i) => byteAt(seed, 3, i));

// One full-size backup is reused: the gate only accepts a full-size MD-9600.
let fixturePromise;
function fixture() {
  fixturePromise ||= (async () => {
    const device = new FakeMd9600({ seed: 5 });
    const options = quick({ timeoutMs: 2000, sessionId: "sesion-A" });
    const result = await R.MD9600Backup.runBackup(device, options);
    assert.equal(result.status, "COPIA COMPLETA", result.reasons.join("|"));
    const live = await R.MD9600Backup.identify(new FakeMd9600({ seed: 5 }), options);
    const firmware = bytesOf(11, 400000);
    const stock = bytesOf(12, 600000);
    const candidate = { id: "bricohams-md9600-test", model: "MD-9600", status: "CANDIDATA", size: firmware.length, sha256: await R.sha256(firmware) };
    return { result, live, firmware, stock, candidate, stockSha: await R.sha256(stock), options };
  })();
  return fixturePromise;
}
async function goodInput() {
  const f = await fixture();
  const input = {
    liveIdentity: f.live, boardRevision: { value: "V4", confirmed: true }, receipt: f.result.receipt, sessionId: "sesion-A",
    calibrationFile: f.result.calibrationFile.bytes,
    recovery: { stockFirmware: f.stock, stockSha256: f.stockSha, cpsConfirmed: true },
    firmware: f.firmware, confirmation: ""
  };
  input.confirmation = G().confirmationPhrase(await R.sha256(f.firmware), f.result.receipt.calibrationSha256);
  return { input, f };
}
const gate = async (input, f) => G().evaluateWithRegistry(input, [f.candidate]);
const failedIds = verdict => verdict.checks.filter(item => !item.ok).map(item => item.id);

test("puerta: con todo correcto cumple condiciones pero NUNCA habilita instalar", async () => {
  const { input, f } = await goodInput();
  const verdict = await gate(input, f);
  assert.equal(verdict.conditionsMet, true, JSON.stringify(failedIds(verdict)));
  assert.equal(verdict.canInstall, false);
  assert.equal(verdict.installAvailable, false);
  assert.equal(verdict.candidateLabel, "CANDIDATA - NO FLASHEAR");
  assert(Object.isFrozen(verdict));
});

test("puerta publica: el registro de candidatas esta vacio, asi que siempre rechaza", async () => {
  const { input } = await goodInput();
  assert.equal(G().candidates.length, 0);
  const verdict = await G().evaluateInstallGate(input);
  assert.equal(verdict.conditionsMet, false);
  assert.equal(verdict.canInstall, false);
  assert(failedIds(verdict).includes("firmware-hash"));
  const empty = await G().evaluateInstallGate({});
  assert.equal(empty.conditionsMet, false);
  assert.equal((await G().evaluateInstallGate(null)).conditionsMet, false);
});

test("puerta: cada condicion faltante bloquea por si sola", async () => {
  const { input, f } = await goodInput();
  const cases = {
    "sin radio identificada": [{ liveIdentity: null }, "identified"],
    "otro modelo": [{ liveIdentity: { ...f.live, radioType: 6 } }, "identified"],
    "otro chip": [{ liveIdentity: { ...f.live, chipBytes: 0x800000 } }, "identified"],
    "revision sin confirmar": [{ boardRevision: { value: "V4", confirmed: false } }, "board-revision"],
    "revision inventada": [{ boardRevision: { value: "V9", confirmed: true } }, "board-revision"],
    "sin revision": [{ boardRevision: undefined }, "board-revision"],
    "sin copia": [{ receipt: undefined }, "backup-complete"],
    "sin archivo de calibracion": [{ calibrationFile: undefined }, "calibration-file"],
    "calibracion en blanco": [{ calibrationFile: new Uint8Array(512).fill(0xff) }, "calibration-file"],
    "calibracion distinta": [{ calibrationFile: bytesOf(99, 512) }, "calibration-file"],
    "sin firmware de recuperacion": [{ recovery: { cpsConfirmed: true } }, "recovery-firmware"],
    "hash de recuperacion erroneo": [{ recovery: { stockFirmware: f.stock, stockSha256: "0".repeat(64), cpsConfirmed: true } }, "recovery-firmware"],
    "recuperacion en blanco": [{ recovery: { stockFirmware: new Uint8Array(600000).fill(255), stockSha256: "f".repeat(64), cpsConfirmed: true } }, "recovery-firmware"],
    "recuperacion minuscula": [{ recovery: { stockFirmware: Uint8Array.of(1, 2, 3), stockSha256: f.stockSha, cpsConfirmed: true } }, "recovery-firmware"],
    "sin CPS": [{ recovery: { stockFirmware: f.stock, stockSha256: f.stockSha, cpsConfirmed: false } }, "recovery-cps"],
    "firmware distinto": [{ firmware: bytesOf(13, 400000) }, "firmware-hash"],
    "sin firmware": [{ firmware: undefined }, "firmware-hash"],
    "sin confirmacion": [{ confirmation: "" }, "typed-confirmation"],
    "confirmacion distinta": [{ confirmation: "instalar" }, "typed-confirmation"],
    "sesion distinta": [{ sessionId: "sesion-B" }, "same-session"]
  };
  for (const [name, [patch, expected]] of Object.entries(cases)) {
    const verdict = await gate({ ...input, ...patch }, f);
    assert.equal(verdict.conditionsMet, false, name);
    assert(failedIds(verdict).includes(expected), `${name}: ${failedIds(verdict)}`);
    assert.equal(verdict.canInstall, false, name);
  }
});

test("puerta: no hay modo avanzado ni salto de copia ni opciones desconocidas", async () => {
  const { input, f } = await goodInput();
  for (const key of ["advanced", "modoAvanzado", "pro", "skipBackup", "force", "bypass", "omitirCopia", "acknowledgeNoBackup", "unchecked", "permit"]) {
    const verdict = await gate({ ...input, [key]: true }, f);
    assert.equal(verdict.conditionsMet, false, key);
    assert(failedIds(verdict).includes("no-bypass"), key);
  }
  // Without a backup, no flag can substitute it.
  const noBackup = { ...input, receipt: undefined, skipBackup: true, advanced: true };
  const verdict = await gate(noBackup, f);
  assert.equal(verdict.conditionsMet, false);
  assert(failedIds(verdict).includes("backup-complete"));
  assert(failedIds(verdict).includes("no-bypass"));
});

test("puerta: un recibo clonado, importado, falsificado o de copia parcial no vale", async () => {
  const { input, f } = await goodInput();
  const receipt = f.result.receipt;
  const variants = {
    "JSON clonado": JSON.parse(JSON.stringify(receipt)),
    structuredClone: structuredClone(receipt),
    "objeto nuevo igual": { ...receipt },
    "recibo congelado nuevo": Object.freeze({ ...receipt }),
    "estado cambiado": Object.freeze({ ...receipt, status: "COPIA COMPLETA", sessionId: "sesion-A" }),
    "manifiesto del ZIP": f.result.manifest,
    "el ZIP": f.result.zip,
    "verificacion de ZIP importado": (await R.MD9600Backup.verifyBackupZip(f.result.zip)),
    texto: "COPIA COMPLETA"
  };
  for (const [name, value] of Object.entries(variants)) {
    const verdict = await gate({ ...input, receipt: value }, f);
    assert.equal(verdict.conditionsMet, false, name);
    assert(failedIds(verdict).includes("backup-complete"), name);
  }
  const partial = await R.MD9600Backup.runBackup(new FakeMd9600({ seed: 5, blankCalibration: true, romBytes: 0x20000, chipBytes: 0x100000, flashId: 0x4014 }), smallOptions({ sessionId: "sesion-A" }));
  assert.equal(partial.status, "COPIA PARCIAL");
  assert.equal(partial.receipt, null);
  assert.equal((await gate({ ...input, receipt: partial.receipt }, f)).conditionsMet, false);
});

test("puerta: una copia de tamano reducido (perfil de pruebas) no sirve para instalar", async () => {
  const { input, f } = await goodInput();
  const small = await R.MD9600Backup.runBackup(fakeSmall({ seed: 5 }), smallOptions({ sessionId: "sesion-A" }));
  assert.equal(small.status, "COPIA COMPLETA");
  const verdict = await gate({ ...input, receipt: small.receipt, calibrationFile: small.calibrationFile.bytes }, f);
  assert.equal(verdict.conditionsMet, false);
  assert(failedIds(verdict).includes("backup-complete"));
});

test("puerta: copia de otra radio (otra calibracion) o de otra sesion", async () => {
  const { input, f } = await goodInput();
  const otherLive = await R.MD9600Backup.identify(new FakeMd9600({ seed: 6 }), f.options);
  const otherRadio = await gate({ ...input, liveIdentity: otherLive }, f);
  assert.equal(otherRadio.conditionsMet, false);
  assert(failedIds(otherRadio).includes("same-radio"));
  const staleLive = await R.MD9600Backup.identify(new FakeMd9600({ seed: 5 }), { ...f.options, sessionId: "sesion-OLD" });
  const staleSession = await gate({ ...input, liveIdentity: staleLive }, f);
  assert.equal(staleSession.conditionsMet, false);
  assert(failedIds(staleSession).includes("same-session"));
  const unreadable = await gate({ ...input, liveIdentity: { ...f.live, calibrationSha256: null } }, f);
  assert(failedIds(unreadable).includes("same-radio"));
});

test("puerta: el firmware no puede ser el mismo archivo que el de recuperacion", async () => {
  const { input, f } = await goodInput();
  const same = { ...f.candidate, sha256: f.stockSha, size: f.stock.length };
  const verdict = await G().evaluateWithRegistry({ ...input, firmware: f.stock, confirmation: G().confirmationPhrase(f.stockSha, f.result.receipt.calibrationSha256) }, [same]);
  assert.equal(verdict.conditionsMet, false);
});

test("puerta: candidata mal registrada (hash invalido o estado distinto) no coincide", async () => {
  const { input, f } = await goodInput();
  for (const bad of [{ sha256: "xyz" }, { status: "LISTA" }, { model: "MD-UV380" }, { size: 1 }]) {
    const verdict = await G().evaluateWithRegistry(input, [{ ...f.candidate, ...bad }]);
    assert.equal(verdict.conditionsMet, false, JSON.stringify(bad));
  }
});

test("las fuentes de la copia y de la puerta no contienen ordenes de escritura, borrado ni DFU", () => {
  const root = path.join(__dirname, "..");
  const forbidden = /dnload|transferOut|erasePage|eraseSector|eraseChip|flashFirmware|writeFirmware|0xe0\b|setPtt|ptt\(/i;
  for (const name of ["md9600-backup.js", "md9600-gate.js"]) {
    const code = fs.readFileSync(path.join(root, name), "utf8").split("\n").filter(line => !line.trim().startsWith("//")).join("\n");
    assert.doesNotMatch(code, forbidden, name);
  }
});
