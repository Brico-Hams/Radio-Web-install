(function (root) {
  "use strict";
  // Local BricoHams TEST-build catalogue (catalogo.json, format bricohams-test-catalog). It is separate from the signed
  // stable catalogue and from firmware-signature.js, which stay untouched: nothing described here is ever offered to the flasher.
  // The module is pure (no I/O); callers supply the parsed JSON and the detected radio/image hash.
  const R = root.RadioWorkspace = root.RadioWorkspace || {};
  const FORMAT = "bricohams-test-catalog";
  const WARNING = "TEST BUILD - not validated on hardware. Compilacion modificada y NO oficial, sin firmar: solo descarga, nunca se flashea desde RadiCodex.";
  const SHA = /^[0-9a-f]{64}$/;
  function fail(message) { throw new Error(message); }
  function safePath(path) {
    if (typeof path !== "string" || !path || /[\\\0]/.test(path) || path.startsWith("/") || /^[A-Za-z]:/.test(path)) return false;
    return path.split("/").every(part => part && part !== "." && part !== "..");
  }
  function validateTestCatalog(catalog) {
    if (!catalog || catalog.format !== FORMAT || catalog.version !== 1 || !Array.isArray(catalog.firmwares) || !Array.isArray(catalog.apps)) fail("Catalogo de pruebas no valido.");
    const firmwareIds = new Set();
    const paths = new Set();
    const hashes = new Set();
    const addFile = (file, where) => {
      if (!safePath(file.path) || !SHA.test(file.sha256 ?? "")) fail(`${where}: ruta o SHA-256 no validos.`);
      if (paths.has(file.path)) fail(`${where}: ruta duplicada ${file.path}.`);
      paths.add(file.path);
    };
    for (const firmware of catalog.firmwares) {
      if (typeof firmware.id !== "string" || firmwareIds.has(firmware.id)) fail("Firmware duplicado o sin id.");
      firmwareIds.add(firmware.id);
      if (!Array.isArray(firmware.radios) || !firmware.radios.length || !Array.isArray(firmware.files)) fail(`Firmware ${firmware.id} mal formado.`);
      if (firmware.flashable === true && (firmware.signed !== true || !/^READY/.test(firmware.state ?? ""))) fail(`Firmware ${firmware.id}: flashable exige firma y estado READY.`);
      for (const file of firmware.files) {
        addFile(file, `firmware ${firmware.id}`);
        if (file.role === "firmware") {
          if (hashes.has(file.sha256)) fail(`Imagen duplicada (mismo SHA-256) en ${firmware.id}.`);
          hashes.add(file.sha256);
        }
      }
    }
    const appIds = new Set();
    for (const app of catalog.apps) {
      if (typeof app.id !== "string" || appIds.has(app.id)) fail("App duplicada o sin id.");
      appIds.add(app.id);
      if (app.restricted === true || app.class === "restricted") fail(`App restringida presente: ${app.id}.`);
      if (app.tx_capable !== (app.class === "tx-capable")) fail(`App ${app.id}: bandera TX incoherente.`);
      if (app.path) addFile(app, `app ${app.id}`);
      for (const id of app.firmware_ids ?? []) if (!firmwareIds.has(id)) fail(`App ${app.id}: firmware desconocido ${id}.`);
    }
    return catalog;
  }
  // Identification only by image SHA-256 or explicit firmware id. A BricoHams edition keeps the upstream version string
  // (CHIRP/flasher compatibility), so a version string alone can never identify a firmware: such a request is "unknown".
  function identifyFirmware(catalog, detected) {
    if (!detected || typeof detected.radio !== "string") return null;
    const byHash = detected.sha256 && catalog.firmwares.find(f => f.files.some(x => x.role === "firmware" && x.sha256 === String(detected.sha256).toLowerCase()));
    const byId = !byHash && detected.firmwareId && catalog.firmwares.find(f => f.id === detected.firmwareId);
    const firmware = byHash || byId || null;
    return firmware && firmware.radios.includes(detected.radio) ? firmware : null;
  }
  // Compiled apps for a detected radio + firmware. Refuses before anything is written; TX-capable apps need opt-in.
  function appsFor(catalog, detected, options = {}) {
    const result = { ok: false, reason: "", warning: WARNING, firmware: null, apps: [], hiddenTx: 0 };
    const firmware = identifyFirmware(catalog, detected);
    if (!firmware) { result.reason = "Radio o firmware desconocido: par rechazado."; return result; }
    result.firmware = firmware;
    if (firmware.apps_mode === "none") { result.reason = "Este firmware no carga apps."; return result; }
    if (!/^READY/.test(firmware.state ?? "") || firmware.flashable !== true) {
      result.reason = `Firmware no instalable (${firmware.state}).`;
      result.apps = [];
      result.listOnly = catalog.apps.filter(a => a.firmware_ids.includes(firmware.id) && a.class !== "restricted").length;
      return result;
    }
    const compatible = catalog.apps.filter(a => a.firmware_ids.includes(firmware.id) && a.radios.includes(detected.radio) && a.class !== "restricted" && a.restricted !== true);
    result.hiddenTx = options.allowTx === true ? 0 : compatible.filter(a => a.tx_capable).length;
    result.apps = compatible.filter(a => options.allowTx === true || !a.tx_capable);
    result.ok = true;
    return result;
  }
  // Gate every write: unsigned TEST builds are download-only, and an app only goes to its exact compatible firmware.
  function canInstallApp(catalog, detected, appId, options = {}) {
    const app = catalog.apps.find(a => a.id === appId);
    if (!app) return { allowed: false, reason: "App desconocida." };
    const list = appsFor(catalog, detected, options);
    if (!list.ok) return { allowed: false, reason: list.reason };
    if (!list.apps.some(a => a.id === appId)) return { allowed: false, reason: app.tx_capable && options.allowTx !== true ? "App con TX: requiere opt-in explicito." : "Par app/firmware incompatible." };
    return { allowed: true, reason: "", warning: WARNING };
  }
  // The catalogue is never a flasher source.
  function canFlash() { return { allowed: false, reason: "Catalogo de pruebas sin firmar: solo descarga." }; }
  function downloadEntries(catalog) {
    return catalog.firmwares.flatMap(f => f.files.filter(x => x.role === "firmware").map(x => ({ id: f.id, radios: f.radios, state: f.state, path: x.path, sha256: x.sha256, warning: WARNING })));
  }
  const api = { FORMAT, WARNING, validateTestCatalog, identifyFirmware, appsFor, canInstallApp, canFlash, downloadEntries };
  R.BricoTestCatalog = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
