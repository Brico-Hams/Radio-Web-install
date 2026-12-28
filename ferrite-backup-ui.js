(function (root) {
  "use strict";
  // ferrite.html, "Respaldo completo": Web Serial on the programming cable (CH340, 115200 8N1) driving ferrite-backup.js.
  const R = root.RadioWorkspace = root.RadioWorkspace || {};

  // Default: the RT-950 programming cable (CH340). Other USB-serial bridges are only offered through the explicit "otro adaptador" option.
  const CABLE_FILTERS = Object.freeze([{ usbVendorId: 0x1a86 }]);
  const OTHER_ADAPTER_WARNING = "Otro adaptador USB-serie: un cable CAT/PTT puede activar el transmisor (PTT) al abrir el puerto. Usa solo el cable de programación.";

  /** Web Serial port as the byte transport ferrite-backup.js expects: { write(bytes), onData(cb) } plus close().
   *  `otherAdapter` (explicit, with its warning shown by the caller) lifts the CH340 filter. */
  async function openSerial(nav = root.navigator, { otherAdapter = false } = {}) {
    if (!nav || !nav.serial) throw new Error("Este navegador no ofrece Web Serial (usa Chrome o Edge de escritorio).");
    const port = await nav.serial.requestPort(otherAdapter ? {} : { filters: CABLE_FILTERS.map(f => ({ ...f })) });
    await port.open({ baudRate: 115200, dataBits: 8, stopBits: 1, parity: "none", bufferSize: 65536 });
    // The OS asserts DTR/RTS on open (an unavoidable short window, see docs/ferrite/RESPALDO-COMPLETO.md); drop them at once.
    // Without setSignals the lines can't be controlled: close and abort rather than talk on a possibly keyed/reset radio.
    try {
      if (typeof port.setSignals !== "function") throw new Error("el navegador no ofrece setSignals");
      await port.setSignals({ dataTerminalReady: false, requestToSend: false });
    } catch (e) {
      try { await port.close(); } catch { /* already gone */ }
      throw new Error(`No se pudieron bajar DTR/RTS (${(e && e.message) || e}): puerto cerrado y operación cancelada.`);
    }
    let cb = () => {}, closed = false;
    const writer = port.writable.getWriter();
    const reader = port.readable.getReader();
    (async () => {
      try { for (;;) { const { value, done } = await reader.read(); if (done) break; if (value) cb(value); } }
      catch { /* port lost: the operation times out and reports it */ }
    })();
    return {
      onData(f) { cb = f; },
      write(bytes) { if (closed) throw new Error("Puerto cerrado."); return writer.write(bytes); },
      async close() { closed = true; try { await reader.cancel(); } catch { /* already gone */ } reader.releaseLock(); writer.releaseLock(); await port.close(); }
    };
  }

  const stamp = () => new Date().toISOString().replace(/[:]/g, "").replace(/\..*/, "Z");
  function download(doc, name, bytes, type = "application/zip") {
    const url = root.URL.createObjectURL(new root.Blob([bytes], { type }));
    const a = doc.createElement("a"); a.href = url; a.download = name; doc.body.append(a); a.click(); a.remove();
    root.setTimeout(() => root.URL.revokeObjectURL(url), 60000);
  }

  function mountFerriteBackupUI() {
    const doc = root.document;
    if (!doc || !doc.getElementById("fx-backup")) return;
    const B = R.FerriteBackup;
    const $ = id => doc.getElementById(id);
    const set = text => { $("fx-bk-status").textContent = text; };
    const bar = (done, total) => { $("fx-bk-progress").max = total || 1; $("fx-bk-progress").value = done; };
    const fileBytes = async id => { const f = $(id).files && $(id).files[0]; return f ? new Uint8Array(await f.arrayBuffer()) : null; };
    const fileText = async id => { const f = $(id).files && $(id).files[0]; return f ? f.text() : null; };
    const ID_KEY = "bricohams.ferrite.previous";
    // B2: one record per radio (the reader's UID), plus the last one for a radio left in the bootloader (no UID to ask)
    const loadAll = () => { try { return JSON.parse(root.localStorage.getItem(ID_KEY)) || {}; } catch { return {}; } };
    const saveId = id => {
      try {
        const all = loadAll(); all.byUid = all.byUid || {}; all.last = id;
        if (id.uid) all.byUid[id.uid] = id;
        root.localStorage.setItem(ID_KEY, JSON.stringify(all));
      } catch { /* storage unavailable: reinstall will ask for the explicit kind phrase */ }
    };
    // Without a UID (bootloader, failed sys) no record is ever matched automatically; reinstall gets the last one only to show it.
    const expectFor = uid => { const all = loadAll(); return uid && all.byUid ? all.byUid[uid] || null : null; };
    let busy = false;
    const buttons = ["fx-bk-identify", "fx-bk-data", "fx-bk-full", "fx-bk-reader-only", "fx-bk-reinstall"];
    async function run(label, fn) {
      if (busy) return;
      busy = true; buttons.forEach(id => { $(id).disabled = true; });
      let t = null;
      $("fx-bk-reader-only").classList.add("secondary"); $("fx-bk-reinstall").classList.add("secondary");
      try { set(label + "..."); t = await openSerial(root.navigator, { otherAdapter: !!($("fx-bk-other-adapter") && $("fx-bk-other-adapter").checked) }); await fn(new B.Wire(t)); }
      catch (e) {
        const msg = e && e.message ? e.message : String(e);
        // A2: after a failure mid-way, say where the radio is and point at the button that recovers it
        const where = e && e.radioState && e.radioState !== "ferrite" ? ` [Estado de la radio: ${e.radioState}${e.backupSaved ? ", copia guardada" : ""}]` : "";
        set("Error: " + msg + where);
        if (e && e.radioState === "reader" && !e.backupSaved) $("fx-bk-reader-only").classList.remove("secondary");
        if (e && e.radioState && e.radioState !== "ferrite") $("fx-bk-reinstall").classList.remove("secondary");
      }
      finally { if (t) try { await t.close(); } catch { /* ignore */ } busy = false; buttons.forEach(id => { $(id).disabled = false; }); }
    }
    /** Saves the .fbin before anything else is written: with the File System Access API the file is written and read back
     *  (SHA-256 compared); without it the browser downloads it and the owner confirms it is on disk. */
    function saveFbin(fbin, info) {
      const name = `ferrite-backup-${info.uid}-${stamp()}.fbin`;
      if (root.showSaveFilePicker) {
        return (async () => {
          const h = await root.showSaveFilePicker({ suggestedName: name, types: [{ description: "Copia Ferrite", accept: { "application/zip": [".fbin"] } }] });
          const w = await h.createWritable(); await w.write(fbin); await w.close();
          const back = new Uint8Array(await (await h.getFile()).arrayBuffer());
          return B.sha256Hex(back) === B.sha256Hex(fbin);
        })();
      }
      download(doc, name, fbin);
      $("fx-bk-saved").hidden = false;
      return new Promise(resolve => {
        const ok = () => { $("fx-bk-saved").hidden = true; resolve(true); };
        $("fx-bk-saved-yes").addEventListener("click", ok, { once: true });
        $("fx-bk-saved-no").addEventListener("click", () => { $("fx-bk-saved").hidden = true; resolve(false); }, { once: true });
      });
    }
    const describe = r => `Copia completa ${r.manifest.spi.bytes / 1048576} MB de la radio ${r.uid}: SHA-256 ${r.manifest.spi.sha256.slice(0, 16)}..., CRC ${r.radioCrc} (radio) = lectura${r.rereadCrc ? " = relectura" : ""}, calibración CRC ${r.calibrationCrc32}.` + (r.warnings.length ? " Aviso: " + r.warnings.join(" ") : "");

    const Id = R.Rt950FirmwareId;
    if (Id && $("fx-bk-declared")) for (const f of Id.FAMILIES) {
      const o = doc.createElement("option"); o.value = f.id; o.textContent = `${f.name} ${f.version}`; $("fx-bk-declared").append(o);
    }
    if (Id && $("fx-bk-identify")) $("fx-bk-identify").addEventListener("click", () => run("Identificando el firmware", async w => {
      const id = await Id.identify(w, { declared: $("fx-bk-declared").value || null, onStep: s => set("Sonda: " + s) });
      $("fx-bk-identity").textContent = Id.describe(id, Id.operationsFor(id, { platform: "web" }));
      set(`Firmware: ${id.name}${id.version ? " " + id.version : ""} (${id.confidence}).`);
    }));
    $("fx-bk-data").addEventListener("click", () => run("Copia de datos por el cable", async w => {
      const s = new B.LinkSession(w); await s.claim();
      const r = await B.linkDataBackup(s, { onProgress: bar });
      download(doc, `ferrite-datos-${r.hello.version}-${stamp()}.zip`, r.zip);
      set(`Copia de datos (${r.hello.version}, ${r.hello.kind}) descargada: SHA-256 ${r.manifest.data.sha256.slice(0, 16)}..., ${r.manifest.regions.length} regiones verificadas por la radio. NO incluye la calibración.`);
    }));
    $("fx-bk-reader-only").addEventListener("click", () => run("Leyendo con el lector", async w => {
      const r = await B.readerBackup(w, { onProgress: bar, onStep: s => set("Lector: " + s) });
      if (!(await saveFbin(r.fbin, r))) throw new Error("La copia no se guardó.");
      set(describe(r) + " Guardada. La radio sigue con el lector: reinstala Ferrite.");
    }));
    $("fx-bk-full").addEventListener("click", () => run("Copia completa con calibración", async w => {
      const readerBtf = await fileBytes("fx-bk-reader"), ffw = await fileBytes("fx-bk-ffw"), readerSig = await fileText("fx-bk-reader-sig");
      if (!readerBtf || !ffw) throw new Error("Elige ferrite-reader.btf, su .minisig y el .ffw de la versión instalada.");
      const r = await B.fullBackupWithReader(w, { readerBtf, readerSig, ffw, confirmation: $("fx-bk-confirm").value.trim(), saveBackup: saveFbin, onIdentity: saveId,
        onStep: s => set("Paso: " + s), onProgress: (what, d, t) => bar(d, t) });
      set(describe(r) + ` Ferrite ${r.ferriteAfter.version} reinstalado y respondiendo.` + (r.warnings.length ? " " + r.warnings.join(" ") : ""));
    }));
    $("fx-bk-reinstall").addEventListener("click", () => run("Reinstalando Ferrite", async w => {
      const ffw = await fileBytes("fx-bk-ffw");
      if (!ffw) throw new Error("Elige el .ffw firmado de la versión que tenía la radio.");
      const fbin = await fileBytes("fx-bk-reinstall-fbin");
      const r = await B.reinstallFerrite(w, { ffw, confirmation: $("fx-bk-reinstall-confirm").value.trim(), expect: expectFor, last: loadAll().last || null, fbin,
        override: $("fx-bk-reinstall-other").value.trim(), txConfirmation: $("fx-bk-reinstall-tx").value.trim(), onProgress: bar });
      set(`Ferrite ${r.ferrite.version} reinstalado y respondiendo.` + (r.warnings.length ? " " + r.warnings.join(" ") : ""));
    }));
  }
  R.mountFerriteBackupUI = mountFerriteBackupUI;
  R.FerriteBackupUI = { openSerial };
  if (typeof module !== "undefined") module.exports = { openSerial, CABLE_FILTERS, OTHER_ADAPTER_WARNING };
})(globalThis);
