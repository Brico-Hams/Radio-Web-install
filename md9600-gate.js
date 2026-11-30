(function (root) {
  "use strict";
  // Install gate for the BricoHams MD-9600 firmware candidate. This build contains NO flashing or erase code:
  // TEST BUILD - not validated on hardware.
  const R = root.RadioWorkspace;
  const LABEL = "CANDIDATA - NO FLASHEAR";
  const REVISIONS = Object.freeze(["V1-V3", "V4", "V4A-V5"]);
  const ALLOWED_INPUT = Object.freeze(["liveIdentity", "boardRevision", "receipt", "sessionId", "calibrationFile", "recovery", "firmware", "confirmation"]);
  const HEX64 = /^[0-9a-f]{64}$/;
  const STOCK_SIZE = Object.freeze({ min: 256 * 1024, max: 2 * 1024 * 1024 });
  // No BricoHams MD-9600 image has been built and hashed yet, so the registry is empty and the gate always refuses.
  const BUILTIN_CANDIDATES = Object.freeze([]);

  const check = (id, ok, message) => ({ id, ok: Boolean(ok), message });
  const isBlank = bytes => bytes.every(value => value === 0x00) || bytes.every(value => value === 0xff);
  const asBytes = value => (value instanceof Uint8Array ? value : null);

  function confirmationPhrase(firmwareSha, calibrationSha) {
    return `INSTALAR BRICOHAMS MD9600 ${firmwareSha.slice(0, 8)} EN ${calibrationSha.slice(0, 8)}`.toUpperCase();
  }

  async function evaluate(input, candidates) {
    const checks = [];
    const B = R.MD9600Backup;
    if (!input || typeof input !== "object") return finish([check("input", false, "Entrada del control no valida.")]);
    const extra = Object.keys(input).filter(key => !ALLOWED_INPUT.includes(key));
    checks.push(check("no-bypass", extra.length === 0, extra.length ? `Opciones no admitidas (no existe modo avanzado ni salto): ${extra.join(", ")}` : "Sin opciones de salto."));

    const live = input.liveIdentity;
    const liveOk = Boolean(live) && live.model === "MD-9600" && live.radioType === 5 && live.flashId === 0x4018 && live.chipBytes === 0x1000000;
    checks.push(check("identified", liveOk, liveOk ? "Radio MD-9600/RT90 identificada en esta sesion." : "Falta identificar una MD-9600/RT90 (tipo 5, flash 0x4018, 16 MiB) en esta sesion."));

    const revision = input.boardRevision;
    const revisionOk = Boolean(revision) && revision.confirmed === true && REVISIONS.includes(revision.value);
    checks.push(check("board-revision", revisionOk, revisionOk ? `Revision de placa confirmada: ${revision.value}.` : "Revision de placa sin confirmar (la radio no la informa: el propietario debe confirmarla)."));

    const receipt = input.receipt;
    const issued = Boolean(receipt) && B.isIssuedReceipt(receipt);
    const complete = issued && receipt.status === B.STATUS.complete && receipt.model === "MD-9600" && receipt.chipBytes === 0x1000000;
    checks.push(check("backup-complete", complete, complete ? "COPIA COMPLETA emitida por esta aplicacion." : "Falta una COPIA COMPLETA emitida por esta aplicacion (un archivo importado o clonado no cuenta)."));
    const session = complete && typeof input.sessionId === "string" && input.sessionId !== "" && receipt.sessionId === input.sessionId && live?.sessionId === input.sessionId;
    checks.push(check("same-session", session, session ? "La copia es de esta sesion." : "La copia no es de la sesion actual."));
    const sameRadio = complete && liveOk && typeof live.calibrationSha256 === "string" && live.calibrationSha256 === receipt.calibrationSha256;
    checks.push(check("same-radio", sameRadio, sameRadio ? "La calibracion en vivo coincide con la de la copia." : "La radio conectada no coincide con la copia (otra radio o lectura de calibracion fallida)."));

    const cal = asBytes(input.calibrationFile);
    let calOk = false;
    if (cal && complete) calOk = cal.length === 512 && !isBlank(cal) && await R.sha256(cal) === receipt.calibrationSha256;
    checks.push(check("calibration-file", calOk, calOk ? "Archivo de calibracion guardado y verificado." : "Falta el archivo de calibracion guardado aparte (512 bytes, no en blanco, mismo SHA-256 que la copia)."));

    const recovery = input.recovery || {};
    const stock = asBytes(recovery.stockFirmware);
    const typed = typeof recovery.stockSha256 === "string" ? recovery.stockSha256.trim().toLowerCase() : "";
    let stockOk = false;
    if (stock && HEX64.test(typed) && stock.length >= STOCK_SIZE.min && stock.length <= STOCK_SIZE.max && !isBlank(stock)) stockOk = await R.sha256(stock) === typed;
    checks.push(check("recovery-firmware", stockOk, stockOk ? "Firmware original de recuperacion cargado y verificado por hash." : "Falta el firmware original de recuperacion verificado (archivo + SHA-256 que el propietario escribe)."));
    checks.push(check("recovery-cps", recovery.cpsConfirmed === true, recovery.cpsConfirmed === true ? "Propietario confirma disponer del CPS y del cable." : "Falta confirmar CPS/cable de recuperacion."));

    const firmware = asBytes(input.firmware);
    let firmwareSha = "";
    let firmwareOk = false;
    let candidate = null;
    if (!candidates.length) checks.push(check("candidate", false, "No hay firmware BricoHams MD9600 candidato registrado: nada que instalar."));
    if (firmware && firmware.length) {
      firmwareSha = await R.sha256(firmware);
      candidate = candidates.find(item => item.sha256 === firmwareSha && item.size === firmware.length) || null;
      firmwareOk = Boolean(candidate) && HEX64.test(candidate.sha256) && candidate.model === "MD-9600" && candidate.status === "CANDIDATA";
      if (firmwareOk && stockOk && firmwareSha === typed) firmwareOk = false;
    }
    if (candidates.length) checks.push(check("firmware-hash", firmwareOk, firmwareOk ? "El hash del firmware coincide con la candidata registrada." : "El firmware no coincide en hash/tamano con ninguna candidata registrada."));
    else checks.push(check("firmware-hash", false, "Sin candidata registrada, el hash no puede coincidir."));

    let confirmOk = false;
    if (firmwareOk && calOk) confirmOk = input.confirmation === confirmationPhrase(firmwareSha, receipt.calibrationSha256);
    checks.push(check("typed-confirmation", confirmOk, confirmOk ? "Confirmacion escrita correcta." : "Falta la confirmacion escrita exacta."));
    return finish(checks, firmwareSha && calOk ? confirmationPhrase(firmwareSha, receipt.calibrationSha256) : "");
  }

  function finish(checks, phrase = "") {
    const conditionsMet = checks.every(item => item.ok);
    // This build has no installer, so even with every condition met nothing may be flashed from here.
    return Object.freeze({
      candidateLabel: LABEL, conditionsMet, canInstall: false, installAvailable: false, checks: Object.freeze(checks),
      confirmationPhrase: phrase,
      note: conditionsMet ? "Condiciones cumplidas, pero esta version NO incluye instalador: CANDIDATA - NO FLASHEAR." : "Condiciones sin cumplir: instalacion imposible."
    });
  }

  const evaluateInstallGate = input => evaluate(input, BUILTIN_CANDIDATES);
  // Test seam: lets tests provide a registry entry. The shipped UI only ever calls evaluateInstallGate.
  const evaluateWithRegistry = (input, candidates) => evaluate(input, Object.freeze([...candidates]));

  Object.assign(R, { MD9600Gate: Object.freeze({ LABEL, REVISIONS, ALLOWED_INPUT, confirmationPhrase, evaluateInstallGate, evaluateWithRegistry, candidates: BUILTIN_CANDIDATES }) });
  if (typeof module !== "undefined") module.exports = R;
})(globalThis);
