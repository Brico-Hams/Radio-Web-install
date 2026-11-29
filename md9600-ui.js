(function (root) {
  "use strict";
  // OpenGD77 page panel: read-only verified backup of a TYT MD-9600 / Retevis RT90 and its install gate (display only).
  // TEST BUILD - not validated on hardware. All protocol logic lives in md9600-backup.js / md9600-gate.js (DOM-free, reusable on Android).
  const R = root.RadioWorkspace;
  const doc = root.document;
  if (!doc || !R || !R.MD9600Backup || !R.MD9600Gate) return;

  const el = (tag, props = {}, children = []) => {
    const node = doc.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === "text") node.textContent = value;
      else if (key in node && key !== "list") node[key] = value;
      else node.setAttribute(key, value);
    }
    for (const child of [].concat(children)) if (child) node.append(child);
    return node;
  };
  const labelled = (text, control) => el("label", { className: "md9600-field" }, [el("span", { text }), " ", control]);
  const toHex = bytes => [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
  const save = (name, bytes, type = "application/octet-stream") => {
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    const link = el("a", { href: url, download: name });
    doc.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  const readFile = async input => (input.files && input.files[0] ? new Uint8Array(await input.files[0].arrayBuffer()) : null);

  function mount(host) {
    const state = { session: null, result: null, live: null };
    const badge = el("p", { id: "md9600-status", className: "md9600-status", role: "status", "aria-live": "polite", text: "Sin copia todavia." });
    const progress = el("progress", { id: "md9600-progress", max: 100, value: 0, "aria-label": "Progreso de la copia" });
    const progressText = el("span", { id: "md9600-progress-text", text: "" });
    const table = el("table", { id: "md9600-ranges", className: "md9600-ranges" }, [
      el("caption", { text: "Rangos leidos y verificados" }),
      el("thead", {}, [el("tr", {}, ["Rango", "Estado", "Tamano", "SHA-256", "Metodo"].map(text => el("th", { scope: "col", text })))]),
      el("tbody")
    ]);
    const notIncluded = el("ul", { id: "md9600-not-included" });
    const reasons = el("ul", { id: "md9600-reasons" });
    const transportChoice = el("select", { id: "md9600-transport" }, [
      el("option", { value: "serial", text: "Web Serial (puerto COM, controlador de OpenGD77) - recomendado" }),
      el("option", { value: "usb", text: "WebUSB (requiere cambiar el controlador a WinUSB)" })
    ]);
    const start = el("button", { id: "md9600-start", type: "button", className: "button", text: "Iniciar copia verificada (solo lectura)" });
    const cancel = el("button", { id: "md9600-cancel", type: "button", className: "button secondary", text: "Cancelar", disabled: true });
    const downloads = el("p", { id: "md9600-downloads" });
    const verifyInput = el("input", { id: "md9600-verify-file", type: "file", accept: ".zip" });
    const verifyOut = el("p", { id: "md9600-verify-out", role: "status", "aria-live": "polite" });

    const revision = el("select", { id: "md9600-revision" }, [el("option", { value: "", text: "Sin confirmar" }), ...R.MD9600Gate.REVISIONS.map(value => el("option", { value, text: value }))]);
    const revisionOk = el("input", { id: "md9600-revision-ok", type: "checkbox" });
    const calInput = el("input", { id: "md9600-cal-file", type: "file", accept: ".bin" });
    const stockInput = el("input", { id: "md9600-stock-file", type: "file" });
    const stockSha = el("input", { id: "md9600-stock-sha", type: "text", size: 66, autocomplete: "off", spellcheck: false });
    const cpsOk = el("input", { id: "md9600-cps-ok", type: "checkbox" });
    const fwInput = el("input", { id: "md9600-fw-file", type: "file" });
    const typed = el("input", { id: "md9600-typed", type: "text", size: 50, autocomplete: "off", spellcheck: false });
    const gateButton = el("button", { id: "md9600-gate-check", type: "button", className: "button secondary", text: "Comprobar condiciones (no instala nada)" });
    const gateList = el("ul", { id: "md9600-gate-list", "aria-live": "polite" });
    const gateSummary = el("p", { id: "md9600-gate-summary", role: "status" });

    host.replaceChildren(
      el("h2", { text: "Copia MD-9600 / RT90 (solo lectura) e instalacion bloqueada" }),
      el("p", { className: "notice", text: "TEST BUILD - not validated on hardware. Compilacion de prueba no oficial y modificada: sin afiliacion ni respaldo de OpenGD77, TYT, Retevis ni RadioFoundry." }),
      el("p", { text: "Lee la flash SPI NOR completa, la calibracion de fabrica y la flash MCU de una MD-9600/RT90 con OpenGD77, dos veces cada rango, y solo emite ordenes de lectura. Nunca escribe, borra, reinicia ni transmite." }),
      labelled("Conexion", transportChoice),
      el("p", { className: "muted", text: "En Windows, OpenGD77 usa el controlador de puerto serie (usbser): aparece un puerto COM. Si el Administrador de dispositivos muestra «Codigo 10», reinstala el controlador de OpenGD77 antes de continuar." }),
      el("p", {}, [start, " ", cancel]),
      el("p", {}, [progress, " ", progressText]),
      badge, reasons, table,
      el("h3", { text: "No incluido en esta copia" }), notIncluded,
      downloads,
      el("h3", { text: "Comprobar un archivo guardado" }),
      labelled("ZIP de copia MD-9600", verifyInput), verifyOut,
      el("h2", { text: "Firmware BricoHams MD9600: CANDIDATA - NO FLASHEAR" }),
      el("p", { text: "Esta version no incluye instalador. Aqui solo se comprueban las condiciones que deberia cumplir una instalacion futura; ningun ajuste avanzado, copia omitida o copia importada las sustituye." }),
      labelled("Revision de placa (la radio no la informa)", revision),
      labelled("Confirmo la revision de placa", revisionOk),
      labelled("Archivo de calibracion guardado aparte (.bin)", calInput),
      labelled("Firmware original de TYT para recuperacion", stockInput),
      labelled("SHA-256 del firmware original (escribelo tu)", stockSha),
      labelled("Tengo el CPS oficial y el cable de programacion", cpsOk),
      labelled("Archivo del firmware BricoHams MD9600", fwInput),
      labelled("Confirmacion escrita", typed),
      el("p", {}, [gateButton]), gateSummary, gateList,
      el("p", { className: "brand-line", text: "BricoHams · RADIOAFICIÓN · HAZLO TÚ MISMO · https://bricohams.org · Anatol EA5KAO, Diego EA5JEF, Pedro Roca Molina" })
    );

    const setStatus = (status, extra = "") => { badge.textContent = `${status}${extra ? ": " + extra : ""}`; badge.dataset.status = status; };
    const fill = result => {
      const body = table.querySelector("tbody");
      body.replaceChildren(...(result.manifest?.ranges || []).map(item => el("tr", {}, [
        item.name, item.status === "verified" ? "verificado" : item.status === "refused" ? "rechazado por la radio" : item.status === "skipped" ? "no ejecutado" : "fallido",
        String(item.size || 0), item.sha256 || "-", item.reason || item.method || ""
      ].map(text => el("td", { text })))));
      notIncluded.replaceChildren(...(result.manifest?.notIncluded || []).map(item => el("li", { text: `${item.what}: ${item.reason}` })));
      reasons.replaceChildren(...(result.reasons || []).map(text => el("li", { text })));
    };
    let cancelled = false;
    cancel.addEventListener("click", () => { cancelled = true; cancel.disabled = true; });

    start.addEventListener("click", async () => {
      start.disabled = true;
      cancel.disabled = false;
      cancelled = false;
      downloads.replaceChildren();
      state.result = null;
      state.live = null;
      let transport = null;
      try {
        const sessionId = root.crypto?.randomUUID ? root.crypto.randomUUID() : `s-${Date.now()}`;
        state.session = sessionId;
        transport = transportChoice.value === "usb" ? new R.USBTransport() : new R.SerialTransport();
        setStatus("CONECTANDO", "elige la radio en el dialogo del navegador");
        if (transportChoice.value === "usb") await transport.open();
        else await transport.open(115200, [{ usbVendorId: 0x1fc9, usbProductId: 0x0094 }]);
        const options = {
          sessionId, appVersion: R.appVersion || "dev", transportKind: transportChoice.value, isCancelled: () => cancelled,
          onProgress: ({ value, message }) => { progress.value = Math.round(value * 100); progressText.textContent = message || ""; }
        };
        setStatus("COPIANDO", "no desconectes ni apagues la radio");
        const result = await R.MD9600Backup.runBackup(transport, options);
        state.result = result;
        if (result.status === "COPIA COMPLETA") {
          try { state.live = await R.MD9600Backup.identify(transport, options); } catch (error) { result.reasons.push(`No se pudo releer la identidad: ${error.message}`); }
        }
        fill(result);
        setStatus(result.status, result.status === "COPIA COMPLETA" ? "SPI NOR, calibracion y flash MCU leidas dos veces y comprobadas" : result.status === "COPIA PARCIAL" ? "faltan rangos: NO es una copia completa" : "no hay copia utilizable");
        if (result.zip) {
          const stamp = new Date().toISOString().replace(/[:.]/g, "-");
          downloads.append(el("button", { type: "button", className: "button", text: "Descargar ZIP de la copia", onclick: () => save(`BricoHams-MD9600-copia-${stamp}.zip`, result.zip, "application/zip") }), " ");
        }
        if (result.calibrationFile) {
          const file = result.calibrationFile;
          downloads.append(
            el("button", { type: "button", className: "button", text: "Descargar calibracion (.bin)", onclick: () => save(file.name, file.bytes) }), " ",
            el("button", { type: "button", className: "button secondary", text: "Descargar calibracion (.json)", onclick: () => save(file.sidecar.name, file.sidecar.text, "application/json") }),
            el("p", { text: `SHA-256 de la calibracion: ${file.sha256}` })
          );
        }
        if (result.zip) {
          const again = await R.MD9600Backup.verifyBackupZip(result.zip);
          verifyOut.textContent = again.ok ? `Archivo re-leido y verificado: ${again.status}.` : `El archivo generado NO pasa la verificacion: ${again.problems.join("; ")}`;
        }
      } catch (error) {
        setStatus("FALLIDA", error.message);
      } finally {
        try { await transport?.close(); } catch { /* already closed */ }
        start.disabled = false;
        cancel.disabled = true;
      }
    });

    verifyInput.addEventListener("change", async () => {
      const bytes = await readFile(verifyInput);
      if (!bytes) return;
      const check = await R.MD9600Backup.verifyBackupZip(bytes);
      verifyOut.textContent = check.ok
        ? `Archivo valido: ${check.status}. Un archivo importado sirve para consultar, nunca para habilitar una instalacion.`
        : `Archivo NO valido: ${check.problems.join("; ")}`;
    });

    gateButton.addEventListener("click", async () => {
      const verdict = await R.MD9600Gate.evaluateInstallGate({
        liveIdentity: state.live || undefined,
        boardRevision: { value: revision.value, confirmed: revisionOk.checked },
        receipt: state.result?.receipt || undefined,
        sessionId: state.session || "",
        calibrationFile: (await readFile(calInput)) || undefined,
        recovery: { stockFirmware: (await readFile(stockInput)) || undefined, stockSha256: stockSha.value, cpsConfirmed: cpsOk.checked },
        firmware: (await readFile(fwInput)) || undefined,
        confirmation: typed.value
      });
      gateList.replaceChildren(...verdict.checks.map(item => el("li", { text: `${item.ok ? "✔ CUMPLE" : "✘ FALTA"}: ${item.message}` })));
      gateSummary.textContent = `${verdict.candidateLabel}. ${verdict.note}`;
    });
    return { state };
  }

  function boot() {
    const host = doc.getElementById("md9600-panel");
    if (host && !host.dataset.mounted) { host.dataset.mounted = "1"; mount(host); }
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot); else boot();
  root.RadioWorkspace.mountMD9600Panel = boot;
})(globalThis);
