(function (root) {
  "use strict";
  const R = root.RadioWorkspace;
  const $ = id => document.getElementById(id);
  function download(name, data, type = "application/octet-stream") {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function saveLocalFile(name, data, type = "application/octet-stream") {
    if (typeof root.showSaveFilePicker !== "function") {
      download(name, data, type);
      return "download-requested";
    }
    const handle = await root.showSaveFilePicker({ suggestedName: name });
    const writer = await handle.createWritable();
    try {
      await writer.write(new Blob([data], { type }));
      await writer.close();
    } catch (error) {
      try { await writer.abort(); }
      catch (cleanup) { throw new AggregateError([error, cleanup], "Error al guardar y cerrar el archivo local."); }
      throw error;
    }
    return "saved";
  }
  const SLOT_MAGIC = 0x31424d46;
  const SLOT_MAX = 0x1d800;
  const isFirmwarePackage = bytes => bytes.length >= 272 &&
    new DataView(bytes.buffer, bytes.byteOffset, bytes.length).getUint32(bytes.length - 16, true) === 0x54415746;
  const EMPTY_CELL = "\u2014";
  // Presentation model of one row of the firmware-slot table; slot 0 (Main) is read-only.
  function slotRowModel(item) {
    const main = item.slot === 0;
    const unknown = item.status === null || item.status === undefined;
    const state = main ? "protected" : unknown ? "unknown" : item.status === 0 ? "valid" : item.status === 1 ? "empty" :
      item.status === 5 ? "crc" : "error";
    const hasHeader = !unknown && item.magic === SLOT_MAGIC && item.status !== 1 && item.size > 0;
    return {
      slot: item.slot, main, state,
      label: main ? "M (protegido)" : String(item.slot),
      name: hasHeader && item.name ? item.name : EMPTY_CELL,
      version: hasHeader && item.firmware ? item.firmware : EMPTY_CELL,
      sizeKiB: hasHeader ? (item.size / 1024).toFixed(1) : EMPTY_CELL,
      canInstall: !main,
      canVerify: !main && (state === "valid" || state === "crc"),
      canErase: !main && state !== "empty" && state !== "unknown"
    };
  }
  // Catalog images offered for Multiboot: stable v6.x for the connected model that fit a slot.
  function slotCatalogEntries(entries, model) {
    return entries.filter(entry => /^v6\./.test(entry.version) && entry.size >= 256 && entry.size <= SLOT_MAX &&
      entry.targets.includes(model));
  }
  function mountRadioUI(page) {
    const store = new R.BackupStore();
    let connector = null;
    let permit = null;
    let partialPermit = null;
    let backupRetry = false;
    let busy = false;
    let catTracking = false;
    let image = null;
    let originalConfiguration = null;
    let slotImage = null;
    let slotImageLabel = "";
    let slotItems = null;
    let slotTarget = false;
    let slotOperation = false;
    let editNumber = null;
    let planning = null;
    let renderCodeplug = null;
    let renderLoadable = null;
    let countryTemplates = null;
    let live = null;
    let autoLivePending = false;
    let rfRows = [];
    let factoryControls = null;
    let useApp = null;
    const model = $("model");
    const confirmation = $("confirmed");
    const pro = $("pro-mode");
    const consent = (message, word) => pro.checked ||
      root.prompt(`${message}\nEl respaldo ya está guardado. Esta acción modifica la radio. Escribe ${word} para confirmar.`) === word;
    const status = $("radio-status");
    const log = message => {
      $("radio-log").textContent += `${new Date().toLocaleTimeString()} ${message}\n`;
      $("radio-log").scrollTop = $("radio-log").scrollHeight;
    };
    const fail = error => {
      R.recordDiagnostic?.("usb", error);
      if (error.code === "FLASH_READ_UNSUPPORTED") {
        status.textContent = error.message;
        delete status.dataset.error;
        log(error.message);
        return;
      }
      const message = error instanceof AggregateError ? `${error.message}: ${error.errors.map(item => item.message).join("; ")}` : error.message;
      status.textContent = `ERROR: ${message}`;
      status.dataset.error = "true";
      log(`ERROR: ${message}`);
    };
    const stored = () => store.db ? Promise.resolve() : store.open();
    const state = () => {
      const connected = Boolean(connector?.connected && !connector.transport.error);
      if (permit && !R.hasBackup(connector, permit)) {
        permit = null;
        $("backup-status").textContent = "Escritura bloqueada: respaldo o conexión invalidados. Reconecta para crear una nueva copia.";
      }
      if (partialPermit && !R.hasPartialBackup(connector, partialPermit)) partialPermit = null;
      const api = page === "quansheng" || model.value === "SERIAL" ? "serial" : "usb";
      $("radio-connect").disabled = busy || Boolean(connector) || !model.value || model.value === "TK-11" || !(confirmation.checked || pro.checked) || !(api in navigator) || !root.isSecureContext;
      if ($("qs-connect-readonly")) $("qs-connect-readonly").disabled = $("radio-connect").disabled;
      if ($("qs-connect-channels")) $("qs-connect-channels").disabled = $("radio-connect").disabled;
      if ($("gd77-connect-live")) $("gd77-connect-live").disabled = $("radio-connect").disabled;
      if ($("gd77-full-backup")) $("gd77-full-backup").disabled = $("radio-connect").disabled;
      document.querySelectorAll("[data-gd77-live]").forEach(button => { button.disabled = busy || !connected; });
      $("radio-disconnect").disabled = busy || catTracking || !connector;
      if ($("backup-retry")) {
        const retry = backupRetry && connected && !permit;
        $("backup-retry").hidden = !retry;
        $("backup-retry").disabled = busy || !retry;
      }
      model.disabled = busy || Boolean(connector);
      confirmation.disabled = busy || Boolean(connector);
      pro.disabled = busy || Boolean(connector);
      const skip = $("pro-skip-backup");
      if (skip) {
        skip.disabled = busy || Boolean(connector) || !pro.checked || page !== "quansheng";
        if (skip.disabled && !connector) skip.checked = skip.checked && pro.checked && page === "quansheng";
      }
      $("launch").disabled = busy || Boolean(connector) || !model.value || !(confirmation.checked || pro.checked);
      if ($("quick-actions-panel")) {
        $("quick-actions-panel").hidden = !connector;
        $("quick-hint").hidden = Boolean(connector);
        if (!connector) $("radio-detected").textContent = "Radio detectada: ninguna.";
      }
      document.querySelectorAll("[data-connected]").forEach(button => { button.disabled = busy || catTracking || !connected || page === "opengd77" && !permit; });
      document.querySelectorAll("[data-write]").forEach(button => { button.disabled = busy || catTracking || !connected || !permit; });
      document.querySelectorAll("[data-internal-write]").forEach(button => { button.disabled = busy || catTracking || !connected || !(permit || partialPermit); });
      const flashBackup = $("qs-flash-backup");
      if (flashBackup) {
        const unsupported = connector?.flashReadSupport === "unsupported";
        if (unsupported) {
          flashBackup.disabled = true;
          flashBackup.title = R.QUANSHENG_FLASH_UNSUPPORTED_TEXT;
          if ($("qs-flash-info")) $("qs-flash-info").textContent = R.QUANSHENG_FLASH_UNSUPPORTED_TEXT;
        } else flashBackup.removeAttribute("title");
      }
      if ($("write-codeplug")) $("write-codeplug").disabled = busy || !connected || !permit || !image;
      if ($("qs-write")) $("qs-write").disabled = busy || !connected || !permit || !image || !originalConfiguration;
      document.querySelectorAll("#radio-operations input, #radio-operations select").forEach(input => { input.disabled = busy; });
      $("backup-status").dataset.ready = Boolean(permit);
      planning?.setBusy(busy);
      countryTemplates?.setBusy(busy || catTracking);
      $("radio-operations").inert = catTracking;
      if ($("qs-live-start")) $("qs-live-start").disabled = busy || catTracking || !connected || Boolean(live);
      if ($("qs-live-stop")) $("qs-live-stop").disabled = busy || !live;
      if ($("qs-keyboard-enabled")) {
        const enabled = !busy && !catTracking && !factoryControls?.pending() && connected && Boolean(permit) && Boolean(live);
        $("qs-keyboard-enabled").disabled = !enabled;
        if (!enabled) $("qs-keyboard-enabled").checked = false;
        document.querySelectorAll("[data-qs-key]").forEach(button => {
          button.disabled = !enabled || !$("qs-keyboard-enabled").checked;
        });
      }
      if (factoryControls?.pending()) {
        $("radio-connect").disabled = true;
        $("qs-connect-readonly").disabled = true;
        $("qs-connect-channels").disabled = true;
        $("qs-live-start").disabled = true;
        model.disabled = true;
        document.querySelectorAll("[data-connected], [data-write], [data-internal-write]").forEach(button => { button.disabled = true; });
      }
      if ($("qs-channel-model")) {
        $("qs-channel-model").value = model.value;
        $("qs-channel-model").disabled = model.disabled;
        $("qs-channel-consent").checked = confirmation.checked;
        $("qs-channel-consent").disabled = confirmation.disabled;
        $("qs-channel-disconnect").disabled = $("radio-disconnect").disabled;
      }
    };
    async function action(label, operation) {
      if (busy) return;
      if (factoryControls?.pending() && !["Desconectar", "DFU firmware"].includes(label)) {
        fail(new Error("Completa el DFU pendiente; no ejecutes otras operaciones entre la preparación y la programación."));
        return;
      }
      if (catTracking) {
        fail(new Error("Detén primero el seguimiento CAT con Detener seguimiento CAT."));
        return;
      }
      if (!/CAT RX/.test(label)) connector?.stopCatHold?.();
      if (!/CAT TX/.test(label)) connector?.stopCatTransmit?.();
      busy = true;
      state();
      delete status.dataset.error;
      status.textContent = label;
      $("radio-progress").value = 0;
      log(label);
      try {
        if (live) {
          $("qs-live-status").textContent = "Pausando visor antes de la operación...";
          await live.stop();
          $("qs-live-status").textContent = "Visor pausado. La última captura no es una imagen en directo.";
        }
        await operation();
        status.textContent = `${label}: finalizado.`;
        log(`${label}: finalizado.`);
      } catch (error) {
        if (connector && (!connector.connected || connector.transport.error)) {
          R.revokeBackup(connector);
          permit = null;
          partialPermit = null;
          originalConfiguration = null;
          try {
            await connector.disconnect();
            connector = null;
          } catch (cleanup) {
            error = new AggregateError([error, cleanup], "Error de operación y de liberación del puerto. Pulsa Desconectar antes de reintentar.");
          }
        }
        fail(error);
      } finally {
        busy = false;
        state();
        if (autoLivePending) {
          autoLivePending = false;
          startLive();
        }
      }
    }
    function attach(id, label, callback) {
      $(id).addEventListener("click", () => action(label, callback));
    }
    async function history() {
      await stored();
      const records = (await store.list()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      $("backup-list").replaceChildren();
      if (!records.length) {
        const li = document.createElement("li");
        li.textContent = "Todavía no hay copias.";
        $("backup-list").append(li);
      }
      for (const record of records) {
        const li = document.createElement("li");
        const text = document.createElement("span");
        text.textContent = `${new Date(record.createdAt).toLocaleString()} | ${record.device.model} | ${record.status} | ${record.files.map(file => file.name).join(", ")}`;
        li.append(text);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button secondary";
        button.textContent = "Exportar copia + manifiesto";
        button.addEventListener("click", () => action("Exportar copia", async () => {
          const latest = await store.get(record.id);
          R.assert(latest, "La copia ya no existe.");
          download(`radio-backup-${record.id}.rwb.json`, await R.exportBackup(latest), "application/json");
        }));
        li.append(button);
        if (R.gd77BackupZip && record.files.some(file => file.name === "manifest") && record.files.some(file => file.name === "mcu-rom")) {
          const zip = document.createElement("button");
          zip.type = "button";
          zip.className = "button primary";
          zip.textContent = "ZIP UV390/UV380";
          zip.addEventListener("click", () => action("Exportar ZIP UV390/UV380", async () => {
            const latest = await store.get(record.id);
            R.assert(latest, "La copia ya no existe.");
            download(`radio-backup-${record.id}.zip`, await R.gd77BackupZip(latest.files), "application/zip");
          }));
          li.append(zip);
        }
        for (const file of record.files) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "button secondary";
          button.textContent = `${file.name} (${file.bytes.length} B)`;
          button.addEventListener("click", () => action("Exportar archivo", async () => {
            const latest = await store.get(record.id);
            const saved = latest?.files.find(item => item.name === file.name);
            R.assert(saved && await R.sha256(saved.bytes) === saved.sha256, "Archivo ausente o corrupto.");
            download(`${record.id}-${file.name}.bin`, saved.bytes);
          }));
          li.append(button);
        }
        $("backup-list").append(li);
      }
    }
    const operations = $("radio-operations");
    function startLive() {
      if (page !== "quansheng" || busy || catTracking || live || factoryControls?.pending() || !connector?.connected || connector.transport.error) return;
      const session = new R.QuanshengLiveSession(connector, event => {
        if (event.type === "screen") {
          const context = $("qs-live-screen").getContext("2d");
          const pixels = context.createImageData(128, 64);
          for (let bit = 0; bit < 8192; bit++) {
            const on = (event.screen[bit >> 3] >> (bit & 7)) & 1;
            const color = on ? [22, 43, 31] : [178, 209, 151];
            pixels.data.set([...color, 255], bit * 4);
          }
          context.putImageData(pixels, 0, 0);
          $("qs-live-status").textContent = `LCD en directo · ${new Date().toLocaleTimeString()} · LED RX ${event.flags & 4 ? "encendido" : "apagado"} · LED TX ${event.flags & 2 ? "encendido" : "apagado"}`;
        } else if (event.type === "rf") {
          rfRows = event.rows;
          $("qs-rf-status").textContent = `${rfRows.length} registros recibidos (máximo 512). ${event.status === null ? "Historial recibido." : event.status & 8 ? "Registro deshabilitado en la radio." : event.status & 1 ? "Recepcion/transmision activa." : "Sin actividad actual."} Sin fecha UTC: la radio no la proporciona.`;
          $("qs-rf-body").replaceChildren();
          for (const entry of rfRows) {
            const row = document.createElement("tr");
            for (const [index, value] of [entry.sequence, entry.flags & 8 ? "ENCENDIDO" : entry.flags & 1 ? "TX" : "RX",
              entry.frequency10Hz ? (entry.frequency10Hz / 100000).toFixed(5) : "-", entry.name || "-",
              entry.durationSeconds, entry.channel === 65535 ? "-" : entry.channel + 1].entries()) {
              const cell = document.createElement("td");
              if (index === 1) cell.setAttribute("translate", "yes");
              cell.textContent = String(value);
              row.append(cell);
            }
            $("qs-rf-body").append(row);
          }
          $("qs-rf-export").disabled = !rfRows.length;
          $("qs-rf-body").dispatchEvent(new Event("rf-rows-updated"));
        } else if (event.type === "unavailable") $("qs-live-status").textContent = event.message;
      });
      live = session;
      $("qs-live-status").textContent = "Esperando LCD y registro RF del firmware...";
      session.start().catch(error => {
        $("qs-live-status").textContent = `ERROR: ${error.message}`;
        fail(error);
      }).finally(() => {
        if (live === session) live = null;
        state();
      });
      state();
    }
    if (page === "quansheng") {
      const viewer = document.createElement("section");
      viewer.className = "panel";
      viewer.id = "qs-live-panel";
      viewer.innerHTML = `<h2>Visor en directo Quansheng</h2>
        <canvas id="qs-live-screen" class="qs-live-screen" width="128" height="64" role="img" aria-label="Pantalla LCD de la radio, 128 por 64 pixels"></canvas>
        <p id="qs-live-status" role="status">Conecta la radio para iniciar el visor. Requiere K5Viewer habilitado en el firmware.</p>
        <div class="operation-buttons"><button id="qs-live-start" type="button" class="button secondary" disabled>Iniciar visor y registro RF</button><button id="qs-live-stop" type="button" class="button secondary" disabled>Pausar visor</button><button id="qs-live-capture" type="button" class="button secondary">Guardar captura PNG</button><button id="qs-reboot" data-write type="button" class="button secondary" disabled>Solicitar reinicio y desconectar</button></div>
        <p>Se inicia tras conectar y completar el respaldo, o inmediatamente en conexión de solo lectura. Comparte el puerto: cualquier operación pausa el visor antes de enviar comandos. El visor por sí solo no transmite ni pulsa teclas.</p>
        <h3>Teclado remoto</h3>
        <p>Solo con respaldo completo y visor activo. Las teclas pueden cambiar ajustes persistentes; F1/F2 dependen de su asignación en la radio y pueden activar funciones de emisión. No se ofrece PTT. Cada envío requiere confirmación y no acredita ejecución por la radio.</p>
        <label><input id="qs-keyboard-enabled" type="checkbox" disabled> Habilitar teclado remoto conscientemente</label>
        <label><input id="qs-keyboard-long" type="checkbox"> Pulsación larga</label>
        <div id="qs-keyboard" class="operation-buttons"></div>
        <p id="qs-keyboard-status" role="status">Teclado bloqueado. No se envían teclas automáticamente.</p>`;
      $("main").prepend(viewer);
      for (const [label, code] of [["MENU", 10], ["Arriba", 11], ["Abajo", 12], ["EXIT", 13],
        ...Array.from({ length: 10 }, (_, code) => [String(code), code]), ["*", 14], ["#", 15], ["F1", 18], ["F2", 17]]) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button secondary";
        button.textContent = label;
        button.dataset.qsKey = String(code);
        button.disabled = true;
        button.addEventListener("click", async () => {
          if (busy) return;
          try {
            R.assert(!catTracking && !factoryControls?.pending() && live && $("qs-keyboard-enabled").checked,
              "Habilita el teclado con visor activo; no puede compartir CAT ni recuperación de fábrica.");
            R.assertBackup(connector, permit);
            const longPress = $("qs-keyboard-long").checked;
            if (!root.confirm(`Enviar ${label}, pulsación ${longPress ? "larga" : "corta"}? Puede modificar ajustes o activar la función asignada. No se garantiza solo recepción.`)) return;
            busy = true;
            state();
            await live.sendKey(code, longPress, permit);
            $("qs-keyboard-status").textContent = `${label} (${longPress ? "larga" : "corta"}) enviada; sin confirmación de ejecución. Comprueba LCD. Habilita de nuevo para otra tecla.`;
            log(`Teclado remoto: ${label} ${longPress ? "larga" : "corta"} enviada, sin ACK.`);
          } catch (error) {
            $("qs-keyboard-status").textContent = `ERROR: ${error.message}`;
            fail(error);
          } finally { busy = false; state(); }
        });
        $("qs-keyboard").append(button);
      }
      $("qs-keyboard-enabled").addEventListener("change", state);
      $("qs-live-start").addEventListener("click", startLive);
      attach("qs-reboot", "Solicitar reinicio", async () => {
        if (root.prompt("Se perderá el estado transitorio no guardado. No cambia de slot ni de banco CFG. Escribe REINICIAR RADIO.") !== "REINICIAR RADIO") {
          log("Reinicio cancelado.");
          return;
        }
        await connector.requestReboot(permit, "REINICIAR RADIO");
        await connector.disconnect();
        connector = null;
        permit = null;
        partialPermit = null;
        originalConfiguration = null;
        $("qs-live-status").textContent = "Orden de reinicio enviada, sin ACK. Puerto cerrado; verifica el arranque y reconecta para respaldar.";
        log("Reinicio solicitado una sola vez; sin confirmación de arranque.");
      });
      attach("qs-live-stop", "Pausar visor", async () => {
        $("qs-live-status").textContent = "Visor pausado. La última captura no es una imagen en directo.";
      });
      $("qs-live-capture").addEventListener("click", () => {
        $("qs-live-screen").toBlob(blob => {
          if (!blob) { fail(new Error("No se pudo crear la captura LCD.")); return; }
          download(`quansheng-lcd-${Date.now()}.png`, blob, "image/png");
        });
      });
      const rfPanel = document.createElement("section");
      rfPanel.className = "panel";
      rfPanel.id = "qs-rf-panel";
      rfPanel.innerHTML = `<h2>Registro RF de la radio</h2>
        <p id="qs-rf-status" role="status">Sin datos. Inicia el visor; requiere RF Log v2 habilitado en el firmware. No se inventan registros a partir del escaneo web.</p>
        <button id="qs-rf-export" type="button" class="button secondary" disabled>Exportar registro RF CSV</button>
        <div class="table-scroll"><table><thead><tr><th>Secuencia</th><th>Evento</th><th>MHz</th><th>Nombre</th><th>Duración (s)</th><th>Memoria</th></tr></thead><tbody id="qs-rf-body"></tbody></table></div>
        <label for="qs-rf-filter">Filtrar nombre de memoria o frecuencia MHz</label><input id="qs-rf-filter" type="search" maxlength="80">
        <label for="qs-rf-event">Evento</label><select id="qs-rf-event"><option value="all">Todos</option><option value="rx">RX</option><option value="tx">TX</option><option value="session">Encendido</option></select>
        <div class="operation-buttons"><button id="qs-rf-filter-export" type="button" class="button secondary">Exportar selección CSV</button><button id="qs-rf-json" type="button" class="button secondary">Exportar registro JSON</button></div>
        <p id="qs-rf-filter-status" role="status">Sin selección. Los filtros no borran el historial recibido.</p>`;
      $("main").append(rfPanel);
      const toolMenu = document.createElement("section");
      toolMenu.id = "qs-native-menu";
      toolMenu.className = "panel";
      toolMenu.innerHTML = `<h2>Herramientas propias Bricohams</h2>
        <p>Operaciones locales con implementación independiente. Estos accesos no abren UV Studio ni entregan el puerto a otra web. Cada escritura conserva sus requisitos de respaldo, confirmación y verificación.</p>
        <div class="operation-buttons">${[
          ["qs-factory-native", "Restablecer de fábrica"],
          ["qs-live-panel", "Teclado remoto y reinicio"],
          ["qs-main-firmware-file", "Firmware principal / DFU v6-v8"],
          ["qs-assets-file", "Recursos externos v7/v8"],
          ["qs-calibration-file", "Backup / Restore calibración"],
          ["qs-logo-file", "Descargar / Instalar logo"],
          ["qs-flash-file", "Backup / Restore Flash externa"],
          ["precompiled-apps-panel", "Catálogo de apps"],
          ["app-slot", "Orden y gestión de apps"],
          ["slots-heading", "Slots y bancos CFG"],
          ["qs-rf-panel", "Registro RF, filtros y exportación"]
        ].map(([id, label]) => `<a class="button secondary" href="#${id}">${label}</a>`).join("")}</div>
        <p>DFU acepta BIN v6 y paquetes v7/v8 FWAT/FWA1. Los recursos v7/v8 se instalan después, con respaldo nuevo y Build ID igual al firmware activo; no se cargan automáticamente ni en otros slots. No hay validación física v7/v8 en esta unidad. Stock requiere dos archivos originales: no se sustituyen por copias inventadas.</p>
        <p>El código propio no elimina las licencias de firmware, apps, fuentes o recursos de terceros. Se conservan sus atribuciones y avisos; no se ofrece garantía jurídica ni se atribuyen esas obras a Bricohams.</p>`;
      rfPanel.before(toolMenu);
      $("qs-rf-export").addEventListener("click", () => {
        download(`quansheng-rf-${Date.now()}.csv`, R.rfLogCSV(rfRows), "text/csv;charset=utf-8");
      });
      const filteredRF = () => R.filterRFLog(rfRows, $("qs-rf-filter").value, $("qs-rf-event").value);
      const updateRFFilter = () => {
        const selected = filteredRF();
        const sequences = new Set(selected.map(row => row.sequence));
        [...$("qs-rf-body").rows].forEach(row => { row.hidden = !sequences.has(Number(row.cells[0].textContent)); });
        $("qs-rf-filter-status").textContent = `${selected.length} de ${rfRows.length} registros recibidos. Sin fechas UTC ni valores RF calibrados.`;
        $("qs-rf-filter-export").disabled = !selected.length;
        $("qs-rf-json").disabled = !rfRows.length;
      };
      $("qs-rf-filter").addEventListener("input", updateRFFilter);
      $("qs-rf-event").addEventListener("change", updateRFFilter);
      $("qs-rf-filter-export").addEventListener("click", () => download(`quansheng-rf-selection-${Date.now()}.csv`, R.rfLogCSV(filteredRF()), "text/csv;charset=utf-8"));
      $("qs-rf-json").addEventListener("click", () => download(`quansheng-rf-${Date.now()}.json`,
        JSON.stringify({ format: "bricohams-rf-log", version: 1, exportedAt: new Date().toISOString(),
          eventUTCProvided: false, calibratedRF: false, rows: rfRows }, null, 2), "application/json"));
      updateRFFilter();
      $("qs-rf-body").addEventListener("rf-rows-updated", updateRFFilter);
      operations.innerHTML = `<h2>CAT RX Bricohams Beta</h2>
        <button id="qs-connect-readonly" class="button secondary" type="button">Conectar solo lectura / CAT (sin escritura persistente)</button>
        <p>Selecciona y confirma el modelo arriba. Esta conexión permite leer canales y usar CAT sin esperar una copia Flash completa; no habilita ninguna escritura persistente. Para escribir, desconecta y usa Conectar y crear respaldo automático.</p>
        <p>Solo para la imagen Bricohams Satélites con CAT v1. En firmware nuevo activa <strong>CAT remoto</strong> en la radio (en SAT RX: <strong>F+8</strong>; queda guardado) y funciona también en la pantalla VFO normal y con FT8/FT2 desde esta página o el teléfono/PC; en firmware antiguo entra en SAT RX y pulsa 8. No compatible con F4HWN original, ARDF o Espectro. Sin CAT remoto (o la tecla 9 en SAT RX) la radio no transmite por CAT. No guarda VFO/canales/calibración en memoria. No requiere respaldo para esta sintonía temporal; las escrituras persistentes conservan sus protecciones.</p>
        <p>Al sintonizar, la página renueva el permiso de 3 s cada 1 s y confirma la frecuencia leída de la radio. Si se pierde la página o el cable, la radio vuelve sola a la frecuencia nominal al caducar. El seguimiento continuo de un pase visible se inicia desde SAT / pases. Cualquier tecla de la radio, el PTT propio o el bloqueo del teclado cancelan CAT (espera unos segundos antes de reanudar); salir restaura el VFO.</p>
        <label class="check"><input id="cat-firmware-confirmed" type="checkbox"> Imagen Bricohams Satélites con CAT v1 (se marca sola cuando la radio responde; no F4HWN original).</label>
        <ol id="cat-rx-guide" class="cat-guide" aria-label="Guía para habilitar CAT RX">
          <li id="cat-guide-1"><strong>Activa CAT remoto.</strong> En SAT RX (el firmware Satélites lo abre al encender; si saliste con EXIT usa la tecla lateral asignada) pulsa <code>F+8</code>: debe verse el indicador <code>CAT</code>. Con firmware antiguo (sin esa opción) pulsa solo <code>8</code> en SAT RX.</li>
          <li id="cat-guide-2"><strong>Vuelve a la pantalla VFO</strong> (EXIT) si vas a usar FT8/FT2 o el VFO normal; el indicador <code>CAT</code> sigue visible. Una tecla pulsada en la radio cancela el control remoto unos segundos.</li>
          <li id="cat-guide-3"><strong>Sintoniza aquí.</strong> La página renueva el permiso cada 1 s y confirma la frecuencia leída de la radio.</li>
        </ol>
        <p id="cat-arm-state" class="card-note" role="status">Estado CAT: sin comprobar.</p>
        <label for="cat-rx-frequency">Frecuencia RX en MHz (136-174 o 400-470, resolución 10 Hz)</label>
        <input id="cat-rx-frequency" type="number" min="136" max="470" step="0.00001" value="145.80000">
        <div class="operation-buttons"><button id="cat-rx-query" data-connected class="button secondary" type="button" disabled>Comprobar CAT</button><button id="cat-rx-set" data-connected class="button primary" type="button" disabled>Sintonizar RX y mantener</button><button id="cat-rx-stop" data-connected class="button secondary" type="button" disabled>Volver a RX nominal</button></div>
        <p id="cat-rx-status" role="status">CAT no consultado. La confirmación es software, no una medida de frecuencia RF.</p>
        <p>PTT remoto (CAT TX) para FT8/FT2 y modos digitales: requiere CAT remoto activo; transmite en el VFO de TX de la radio (ajústalo antes para simplex), audio por el cable de micrófono. Permiso de 1,5 s renovado cada 0,5 s, máximo 120 s por transmisión; cualquier tecla de la radio lo corta.</p>
        <div class="operation-buttons"><button id="cat-tx-start" data-connected class="button primary" type="button" disabled>Transmitir (PTT CAT)</button><button id="cat-tx-stop" data-connected class="button secondary" type="button" disabled>Soltar PTT</button></div>
        <p id="cat-tx-status" role="status">PTT CAT sin usar.</p>
        <h2>Estadísticas ARDF Bricohams Beta</h2>
        <p>Solo imagen ARDF con estadísticas v1. La tecla 8 guarda una observación manual y el índice de atenuación para la baliza del turno sincronizado. No detecta ni localiza balizas. Los datos se reinician al entrar de nuevo o cambiar número/duración; quedan consultables al salir mientras no reinicies la radio.</p>
        <div class="operation-buttons"><button id="ardf-stats-read" data-connected class="button secondary" type="button" disabled>Consultar y descargar estadísticas ARDF</button></div>
        <p id="ardf-stats-status" role="status">Sin consulta. Tiempos relativos de la radio, no GPS/UTC. Exporta antes de reiniciar la sesión; índice de ganancia no equivale a dB.</p>
        <h2>Presets de Espectro Bricohams Beta</h2>
        <p>Solo imagen Espectro con transferencia BHSP v1. Guarda presets con 8 en la radio; pausa el barrido con 4 (HOLD), desactiva MULTI y desbloquea el teclado. Exportar/importar conserva los ocho presets en un archivo local, no escribe EEPROM ni calibración. La importación reemplaza la tabla RAM completa; exporta antes para conservarla. Cualquier tecla durante la transferencia la interrumpe.</p>
        <label for="spectrum-presets-file">Archivo de presets BHSP v1 (208 bytes)</label><input id="spectrum-presets-file" type="file" accept=".bhsp,.bin">
        <div class="operation-buttons"><button id="spectrum-presets-export" data-connected class="button secondary" type="button" disabled>Exportar presets RAM a archivo</button><button id="spectrum-presets-import" data-connected class="button secondary" type="button" disabled>Importar archivo a RAM (reemplaza tabla)</button></div>
        <p id="spectrum-presets-status" role="status">Sin transferencia. Al salir/apagar se pierde la tabla RAM; conserva el archivo para recuperarla. Importar no sintoniza ni reanuda el barrido: 9 recupera un preset y 4 reanuda.</p>
        <h2 id="slots-heading">Ranuras de firmware</h2>
        <div class="slots-panel">
          <p>Guarda varios firmwares F4HWN compatibles en la radio y elige uno al arrancar (mantén MENU). La escritura solo afecta a la Flash externa; la radio sigue utilizable.</p>
          <div class="slots-toolbar"><button id="slots-refresh" data-connected class="button primary" type="button" disabled>Actualizar ranuras</button></div>
          <div class="table-scroll" role="region" aria-labelledby="slots-heading" tabindex="0"><table class="slots-table"><caption class="sr-only">Ranuras de firmware de la radio: Main y ranuras 1 a 4</caption><thead><tr><th scope="col">#</th><th scope="col">Edición</th><th scope="col">Versión</th><th scope="col">Tamaño (KiB)</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead><tbody id="slots-body"></tbody></table></div>
          <div class="slots-source">
            <label for="slot-catalog">Firmware F4HWN compatible con multiboot</label>
            <select id="slot-catalog"><option value="">Selecciona un firmware</option></select>
            <p class="slots-divider" role="separator">o cargar un archivo local</p>
            <label for="slot-file">Archivo de firmware (.bin)</label>
            <div class="file-picker"><input id="slot-file" type="file" accept=".bin" aria-describedby="slot-file-name"><label class="button secondary" for="slot-file">Elegir archivo</label><span id="slot-file-name">Ningún archivo seleccionado</span></div>
            <p id="slots-selection" class="card-note" role="status">Ningún firmware seleccionado.</p>
          </div>
          <div id="slots-progress-box" class="slots-progress" hidden><progress id="slots-progress" max="1" value="0" aria-label="Progreso de la ranura"></progress><span id="slots-percent" translate="no"></span><p id="slots-status" role="status" aria-live="polite"></p></div>
          <p id="slots-boot-help" class="slots-boot-help" role="status" hidden>Para arrancar esta ranura: apaga la radio, enciéndela manteniendo MENU, elige la ranura y confirma con M dos veces.</p>
          <p class="card-note">Escrituras solo tras respaldo completo. La copia Flash requiere una compilación con lectura física 0x0738 y CRC 0x073e; el nombre Labs o la versión no lo garantizan. Main es la aplicación base inicializada por el firmware, no el bootloader.</p>
          <details class="slots-advanced">
            <summary>Avanzado</summary>
            <label for="slot-name">Nombre (ASCII, máximo 15 caracteres)</label><input id="slot-name" maxlength="15" value="F4HWN">
            <label for="slot-library-folder">Biblioteca local: selecciona tu carpeta Multiboot (no se sube a ningún servidor)</label><input id="slot-library-folder" type="file" webkitdirectory multiple>
            <label for="slot-library-entry">Imagen de la biblioteca</label><select id="slot-library-entry"><option value="">Selecciona primero una carpeta</option></select>
            <p id="slot-library-info" class="card-note" role="status">Solo se preparan imágenes F4HWN v6.x o candidatas Bricohams (Scout ARDF, MILI Admin/User) con vectores PY32 válidos. Karina V1, stock y versiones antiguas no se habilitan para slots. Las candidatas son BETA sin prueba de arranque en radio. La validación estructural no acredita autenticidad ni compatibilidad física.</p>
            <button id="slot-library-use" class="button secondary" type="button">Preparar imagen local (sin escribir)</button>
            <label for="slot-number">Slot / banco de destino (Main protegido)</label><select id="slot-number"><option value="1">1 / CFG 1</option><option value="2">2 / CFG 2</option><option value="3">3 / CFG 3</option><option value="4">4 / CFG 4</option></select>
            <div class="operation-buttons"><button id="bank-reset" data-write class="button secondary" type="button" disabled>Restablecer banco CFG</button></div>
            <p class="card-note">Cambiar solo banco: SetCfg en la radio. No se inventa un comando remoto para estas acciones. No se implementa flash DFU ni restauración de calibración.</p>
          </details>
        </div>
        <h2 id="apps">Apps de F4HWN Labs</h2>
        <p class="muted">Apps (APRS, SSTV, sondas, CW, caza del zorro...) en los huecos de la Flash externa. Solo las ejecuta la edición Labs y cada una exige un nivel de API mínimo: usa las de la misma versión que el firmware arrancado. Una app es código nativo con acceso total a la radio; instala solo las que conozcas. No toca canales, ajustes, calibración ni firmware.</p>
        <p class="muted">Descarga los <code>.app</code> de tu versión en <a href="https://github.com/armel/uv-k1-k5v3-firmware-custom/tree/main/archive/apps" target="_blank" rel="noopener noreferrer">archive/apps de F4HWN &nearr;</a> o de una compilación a medida.</p>
        <div class="operation-buttons"><button id="apps-refresh" data-connected class="button secondary" type="button" disabled>Consultar apps</button></div>
        <div class="table-scroll"><table><thead><tr><th>Hueco</th><th>App</th><th>Versión</th><th>API min.</th><th>Bytes</th><th>Estado</th></tr></thead><tbody id="apps-body"></tbody></table></div>
        <label for="app-file">Archivo .app (cabecera FAP1, código máximo 4 KiB)</label><input id="app-file" type="file" accept=".app">
        <p id="app-file-info" class="card-note" role="status">Ningún archivo cargado.</p>
        <label for="app-slot">Hueco de destino</label><select id="app-slot"><option value="">Consulta las apps primero</option></select>
        <div class="operation-buttons"><button id="app-install" data-write class="button primary" type="button" disabled>Instalar app y verificar</button><button id="app-delete" data-write class="button secondary" type="button" disabled>Borrar app del hueco</button><button id="app-export" data-connected class="button secondary" type="button" disabled>Exportar app del hueco</button></div>
        <label for="app-move-target">Destino vacío para mover / reordenar</label><select id="app-move-target"><option value="">Consulta las apps primero</option></select>
        <p>Se copia y verifica el destino antes de borrar el origen. No se intercambian huecos ocupados: usa un hueco vacío intermedio. Una interrupción puede dejar dos copias; consulta los huecos antes de reintentar.</p>
        <div class="operation-buttons"><button id="app-move" data-write class="button secondary" type="button" disabled>Mover app al hueco vacío</button><button id="apps-delete-all" data-write class="button secondary" type="button" disabled>Borrar todas las apps</button></div>`;
      const slot = () => Number($("slot-number").value);
      const showArm = (armed, info = null) => {
        const hint = info && info.outsideSat ? "Activa CAT remoto en la radio (en SAT RX: F+8; debe verse el indicador CAT)" +
          (info.holdoff ? ". Pulsaste una tecla: la radio espera unos segundos" : "") : "Entra en SAT RX y pulsa 8 (firmware antiguo)";
        $("cat-arm-state").textContent = armed === null ? "Estado CAT: sin comprobar." : armed ?
          "Estado CAT: ACTIVO (indicador CAT / CAT READY RX). Ya puedes sintonizar." :
          `Estado CAT: NO activo. ${hint}; la página espera y no hace falta reconectar.`;
        for (const id of ["cat-guide-1", "cat-guide-2"]) $(id).style.fontWeight = armed === false ? "700" : "";
        if (armed) $("cat-firmware-confirmed").checked = true;
      };
      const showCat = result => {
        showArm(Boolean(result.active), result);
        $("cat-rx-status").textContent = result.active ?
          `Última respuesta CAT v${result.version}: RX ${(result.appliedFrequency10Hz / 100000).toFixed(5)} MHz leído de la radio; ${result.pending ? "pendiente" : result.remote ? "remoto (permiso renovado cada 1 s mientras esta página lo mantiene)" : "habilitado localmente"}. Confirmación software, sin medida RF.` :
          result.outsideSat ? "CAT v1 disponible pero CAT remoto está desactivado. En SAT RX pulsa F+8 en la radio." :
          "CAT v1 disponible pero deshabilitado. Entra en SAT RX y pulsa 8 en la radio.";
      };
      let catCancel = false;
      const showHold = event => {
        if (event.fatal) {
          $("cat-rx-status").textContent = `ERROR: ${event.error.message}. Se detuvo la renovación; reconecta si el puerto se perdió.`;
        } else if (event.waiting) {
          showArm(false, event.error.catInfo);
          $("cat-rx-status").textContent = event.error.catInfo?.outsideSat ?
            "La radio dejó de aceptar CAT (¿pulsaste una tecla o desactivaste CAT remoto?). Reactívalo con F+8 en SAT RX: se reanuda solo." :
            "La radio dejó de estar armada (¿pulsaste 8, EXIT o una tecla?). Vuelve a SAT RX y pulsa 8: se reanuda solo.";
        } else if (event.armed && event.state) showCat(event.state);
        else $("cat-rx-status").textContent = `Reintentando: ${event.error.message}`;
      };
      const catAction = (label, operation) => action(label, async () => {
        connector.stopCatHold();
        catCancel = false;
        $("cat-rx-status").textContent = "Esperando respuesta CAT...";
        try { showCat(await operation()); }
        catch (error) {
          if (error.code === "CAT_NOT_ARMED") showArm(false, error.catInfo);
          $("cat-rx-status").textContent = `ERROR: ${error.message}. Sin confirmación de sintonía; si había control remoto, el firmware vuelve a nominal al caducar el permiso de 3 s.`;
          throw error;
        }
      });
      $("cat-rx-query").addEventListener("click", () => catAction("Consultar CAT RX", () => connector.getCatStatus()));
      $("cat-rx-set").addEventListener("click", () => catAction("Sintonizar CAT RX", async () => {
        const input = $("cat-rx-frequency").value.trim();
        R.assert(/^\d{3}(?:\.\d{1,5})?$/.test(input), "Introduce MHz con hasta cinco decimales.");
        const frequency10Hz = Math.round(Number(input) * 100000);
        let result;
        try { result = await connector.setCatReceive(frequency10Hz); }
        catch (error) {
          if (error.code !== "CAT_NOT_ARMED") throw error;
          showArm(false, error.catInfo);
          $("cat-rx-status").textContent = error.catInfo?.outsideSat ?
            "Esperando a que actives CAT remoto en la radio (F+8 en SAT RX; se comprueba cada 0,5 s)..." :
            "Esperando a que armes CAT con 8 en SAT RX (se comprueba cada 0,5 s)...";
          await connector.waitCatArmed({ shouldStop: () => catCancel, onWaiting: hint => hint && showArm(false, hint) });
          result = await connector.setCatReceive(frequency10Hz);
        }
        connector.holdCatReceive(frequency10Hz, { onState: showHold });
        return result;
      }));
      $("cat-rx-stop").addEventListener("click", () => {
        catCancel = true; // Also ends a pending "wait until armed" poll.
        return catAction("Restaurar RX nominal CAT", () => connector.stopCatReceive());
      });
      const showTx = event => {
        const text = $("cat-tx-status");
        if (event.fatal) text.textContent = `ERROR: ${event.error.message}. PTT CAT detenido.`;
        else if (event.limit) text.textContent = "Límite de 120 s: PTT soltado.";
        else if (event.ended && event.error) text.textContent = `PTT CAT terminado: ${event.error.message}`;
        else if (event.state) text.textContent = event.keyed ? "TRANSMITIENDO por CAT (permiso renovado cada 0,5 s)." : "PTT CAT solicitado; esperando a la radio...";
      };
      $("cat-tx-start").addEventListener("click", () => action("Transmitir CAT TX", async () => {
        $("cat-tx-status").textContent = "Solicitando PTT CAT...";
        try { showTx({ state: await connector.setCatTransmit(true) }); }
        catch (error) {
          $("cat-tx-status").textContent = `ERROR: ${error.message}`;
          throw error;
        }
        connector.holdCatTransmit({ onState: showTx });
      }));
      $("cat-tx-stop").addEventListener("click", () => action("Soltar PTT CAT TX", async () => {
        connector.stopCatTransmit();
        await connector.setCatTransmit(false);
        $("cat-tx-status").textContent = "PTT soltado.";
      }));
      $("ardf-stats-read").addEventListener("click", () => action("Consultar estadísticas ARDF", async () => {
        $("ardf-stats-status").textContent = "Consultando instantánea ARDF...";
        try {
          const result = await connector.readArdfStatistics();
          const total = result.observations.reduce((sum, item) => sum + item.count, 0);
          download(`bricohams-ardf-session-${result.session}.json`, JSON.stringify(result, null, 2), "application/json");
          $("ardf-stats-status").textContent = `Sesión ${result.session}, ${result.active ? "activa" : "finalizada"}, ${total} observaciones manuales en ${result.observations.length}/${result.foxCount} balizas. ${result.countsSaturated ? "AVISO: contador saturado; los totales son un mínimo. " : ""}${result.firmwareError ? "ERROR de módulo indicado por firmware. " : ""}Descarga solicitada; confirma que se ha guardado. Sin posición ni detecciones automáticas.`;
        } catch (error) {
          $("ardf-stats-status").textContent = `ERROR: ${error.message}. No se han obtenido estadísticas verificadas.`;
          throw error;
        }
      }));
      const presetAction = (label, operation) => action(label, async () => {
        $("spectrum-presets-status").textContent = "Transferencia en curso; no pulses teclas en la radio.";
        try { await operation(); }
        catch (error) {
          $("spectrum-presets-status").textContent = `ERROR: ${error.message}. No se confirma la transferencia; consulta/exporta de nuevo la tabla. No se ha escrito EEPROM.`;
          throw error;
        }
      });
      $("spectrum-presets-export").addEventListener("click", () => presetAction("Exportar presets Espectro", async () => {
        const bytes = await connector.readSpectrumPresets();
        const info = R.inspectSpectrumPresets(bytes);
        download("bricohams-spectrum-presets.bhsp", bytes);
        $("spectrum-presets-status").textContent = `${info.entries.length} presets leídos y validados; descarga solicitada. Comprueba que el archivo se ha guardado.`;
      }));
      $("spectrum-presets-import").addEventListener("click", () => presetAction("Importar presets Espectro a RAM", async () => {
        const file = $("spectrum-presets-file").files[0];
        R.assert(file && file.size === 208, "Selecciona un archivo BHSP de exactamente 208 bytes.");
        const result = await connector.writeSpectrumPresets(new Uint8Array(await file.arrayBuffer()));
        $("spectrum-presets-status").textContent = `${result.entries.length} presets importados y releídos en RAM. Sin EEPROM ni cambio de sintonía; 9 recupera un preset, 4 reanuda. Conserva el archivo para la próxima sesión.`;
      }));
      const slotStates = { valid: "Válida", empty: "Vacía", crc: "Error CRC", error: "Error", protected: "Protegido", unknown: "Sin consultar" };
      const slotButton = (text, label, kind, permission, handler) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `button ${kind}`;
        button.setAttribute("translate", "yes");
        button.setAttribute("aria-label", label);
        button.setAttribute(permission, "");
        button.textContent = text;
        button.addEventListener("click", handler);
        return button;
      };
      const markSlotTarget = number => {
        $("slot-number").value = String(number);
        slotTarget = true;
        document.querySelectorAll("#slots-body tr").forEach(row => {
          if (row.dataset.slot === String(number)) row.dataset.target = "";
          else delete row.dataset.target;
        });
      };
      const showSlotStatus = (message, progress = null) => {
        $("slots-progress-box").hidden = false;
        $("slots-status").textContent = message;
        if (progress === null) {
          $("slots-progress").removeAttribute("value");
          $("slots-percent").textContent = "";
        } else {
          $("slots-progress").value = progress;
          $("slots-percent").textContent = `${Math.round(progress * 100)}%`;
        }
      };
      // Single place that records the image chosen for a slot and mirrors it in the UI.
      function setSlotImage(bytes, name, label = "", source = "") {
        slotImage = bytes || null;
        slotImageLabel = bytes ? label : "";
        if (bytes) $("slot-name").value = name;
        if (source !== "file") {
          $("slot-file").value = "";
          $("slot-file-name").textContent = "Ningún archivo seleccionado";
        }
        if (source !== "catalog" && $("slot-catalog")) $("slot-catalog").value = "";
        $("slots-selection").textContent = bytes ? `Firmware seleccionado: ${label}. Aún no escrito en la radio.` : "Ningún firmware seleccionado.";
      }
      const slotSource = () => ({ image: slotImage, label: slotImageLabel || $("slot-name").value });
      function renderSlots(items) {
        $("slots-body").replaceChildren();
        for (const item of items) {
          const model = slotRowModel(item);
          const row = document.createElement("tr");
          row.dataset.slot = String(model.slot);
          if (model.main) row.dataset.protected = "";
          if ($("slot-number").value === String(model.slot) && !model.main && slotTarget) row.dataset.target = "";
          for (const [text, translated] of [[model.label, true], [model.name, false], [model.version, false], [model.sizeKiB, false]]) {
            const cell = document.createElement("td");
            if (translated) cell.setAttribute("translate", "yes");
            cell.textContent = text;
            row.append(cell);
          }
          const stateCell = document.createElement("td");
          const badge = document.createElement("span");
          badge.className = "slot-badge";
          badge.dataset.state = model.state;
          badge.setAttribute("translate", "yes");
          badge.textContent = slotStates[model.state];
          stateCell.append(badge);
          row.append(stateCell);
          const actions = document.createElement("td");
          const group = document.createElement("div");
          group.className = "slots-actions";
          if (model.canInstall) {
            group.append(slotButton("Instalar aquí", `Instalar en la ranura ${model.slot}`, "primary", "data-write", () => installInSlot(model.slot)));
          }
          if (model.canVerify) {
            group.append(slotButton("Verificar CRC", `Verificar CRC de la ranura ${model.slot}`, "secondary", "data-connected", () => verifySlot(model.slot)));
          }
          if (model.canErase) {
            group.append(slotButton("Vaciar", `Vaciar la ranura ${model.slot}`, "secondary", "data-write", () => eraseSlotRow(model.slot)));
          }
          if (model.main) {
            const lock = document.createElement("span");
            lock.setAttribute("translate", "yes");
            lock.textContent = "Protegido";
            group.append(lock);
          }
          actions.append(group);
          row.append(actions);
          $("slots-body").append(row);
        }
      }
      async function refreshSlots() {
        slotItems = await connector.listSlots();
        renderSlots(slotItems);
      }
      renderSlots([0, 1, 2, 3, 4].map(slot => ({ slot, status: null })));
      attach("slots-refresh", "Actualizar ranuras", refreshSlots);
      async function installInSlot(number) {
        const { image, label } = slotSource();
        markSlotTarget(number);
        if (!image) {
          $("slots-progress-box").hidden = false;
          $("slots-status").textContent = "Elige primero un firmware del catálogo o un archivo local.";
          $("slot-catalog").focus();
          return;
        }
        await action("Instalar firmware en la ranura", async () => {
          const current = (slotItems || await connector.listSlots()).find(item => item.slot === number);
          const occupant = current && slotRowModel(current).state !== "empty" ? slotRowModel(current).name : "";
          const detail = occupant
            ? `Se instalará ${label} en la ranura ${number}, que contiene ${occupant}. Ese firmware se borrará. Main y calibración no se modifican. No apagues ni desconectes la radio.`
            : `Se instalará ${label} en la ranura ${number}, actualmente vacía. Main y calibración no se modifican. No apagues ni desconectes la radio.`;
          if (!root.confirm(detail) ||
            !consent(`Se reemplazará el firmware de la ranura ${number} por ${label}. No apagues ni desconectes.`, `SLOT ${number}`)) {
            log("Instalación cancelada.");
            return;
          }
          $("slots-boot-help").hidden = true;
          slotOperation = true;
          showSlotStatus("Borrando la ranura", null);
          try {
            if (isFirmwarePackage(image)) await connector.writeSlotPackage(number, image, $("slot-name").value, permit);
            else await connector.writeSlot(number, image, $("slot-name").value, permit);
          } finally { slotOperation = false; }
          await refreshSlots();
          markSlotTarget(number);
          showSlotStatus(`Ranura ${number} instalada y verificada (CRC ${R.crc32(image).toString(16).padStart(8, "0")}).`, 1);
          $("slots-boot-help").hidden = false;
        });
      }
      async function verifySlot(number) {
        await action("Verificar CRC de la ranura", async () => {
          showSlotStatus("Verificando CRC en la radio", null);
          try {
            const crc = await connector.validateSlot(number);
            showSlotStatus(`CRC correcto en la ranura ${number}: ${crc.toString(16).padStart(8, "0")}`, 1);
          } catch (error) {
            const row = document.querySelector(`#slots-body tr[data-slot="${number}"] .slot-badge`);
            if (row) { row.dataset.state = "crc"; row.textContent = slotStates.crc; }
            showSlotStatus(`Error CRC en la ranura ${number}.`, 1);
            throw error;
          }
        });
      }
      async function eraseSlotRow(number) {
        markSlotTarget(number);
        await action("Vaciar ranura", async () => {
          const current = slotItems?.find(item => item.slot === number);
          const name = current ? slotRowModel(current).name : EMPTY_CELL;
          if (!root.confirm(`Se vaciará la ranura ${number} (${name}). Se borra su firmware, no sus ajustes. Main no se modifica.`) ||
            !consent(`Se borrará el firmware de la ranura ${number}, NO sus ajustes.`, `BORRAR ${number}`)) {
            log("Borrado cancelado.");
            return;
          }
          $("slots-boot-help").hidden = true;
          slotOperation = true;
          showSlotStatus("Borrando la ranura", null);
          try { await connector.eraseSlot(number, permit); } finally { slotOperation = false; }
          await refreshSlots();
          showSlotStatus(`Ranura ${number} vaciada.`, 1);
        });
      }
      $("slot-file").addEventListener("change", () => action("Cargar firmware local", async () => {
        const file = $("slot-file").files[0];
        if (!file) { setSlotImage(null); return; }
        setSlotImage(null);
        R.assert(file.size >= 256 && file.size <= 0x1d800 + 0x4000 + 16, "Selecciona una imagen de 256 bytes a 118 KiB o un paquete v7/v8 completo.");
        const bytes = new Uint8Array(await file.arrayBuffer());
        let edition = "F4HWN";
        if (isFirmwarePackage(bytes)) {
          const parsed = R.inspectQuanshengFirmwarePackage(bytes);
          R.assert(/^[78]\./.test(parsed.version) && parsed.bound && /\.bin$/i.test(file.name),
            "Paquete v7/v8 no verificable: el Build ID de la imagen no coincide con los recursos FWA1.");
        } else {
          R.assert(bytes.length <= 0x1d800, "Selecciona una imagen de 256 bytes a 118 KiB.");
          edition = R.inspectQuanshengSlotImage(bytes, file.name).edition || edition;
        }
        setSlotImage(bytes, edition, file.name, "file");
        $("slot-file-name").textContent = file.name;
        log(`Archivo local: ${file.name}; SHA-256 ${await R.sha256(bytes)}. Aún no escrito.`);
      }));
      let slotCatalog = [];
      const slotCatalogBytes = new Map();
      const renderSlotCatalog = () => {
        const entries = slotCatalogEntries(slotCatalog, model.value || "UV-K1");
        $("slot-catalog").replaceChildren(new Option(entries.length ? "Selecciona un firmware" : "Sin firmwares compatibles en el catálogo", ""),
          ...entries.map(entry => new Option(`${entry.edition} · ${entry.version} · ${(entry.size / 1024).toFixed(1)} KiB`, entry.id)));
      };
      // Only images whose hash, signature and slot structure verify are offered.
      async function loadSlotCatalog() {
        const response = await fetch("precompiled/catalog.json", { cache: "no-store", signal: AbortSignal.timeout(15000) });
        R.assert(response.ok, `Catálogo precompilado: HTTP ${response.status}.`);
        const entries = R.validatePrecompiledCatalog(await response.json());
        const checked = await Promise.allSettled(slotCatalogEntries(entries, "UV-K1").map(async entry => {
            const download = await fetch(entry.path, { cache: "no-store", signal: AbortSignal.timeout(60000) });
            R.assert(download.ok, `Firmware precompilado: HTTP ${download.status}.`);
            const bytes = await R.verifyPrecompiledImage(entry, new Uint8Array(await download.arrayBuffer()));
            await R.verifyPrecompiledSignature(entry, bytes);
            slotCatalogBytes.set(entry.id, bytes);
            return entry;
          }));
        slotCatalog = checked.filter(result => result.status === "fulfilled").map(result => result.value);
        for (const result of checked) if (result.status === "rejected") log(`Catálogo multiboot: imagen omitida (${result.reason.message}).`);
        renderSlotCatalog();
      }
      model.addEventListener("change", renderSlotCatalog);
      $("slot-catalog").addEventListener("change", () => action("Preparar firmware del catálogo", async () => {
        const entry = slotCatalog.find(item => item.id === $("slot-catalog").value);
        if (!entry) { setSlotImage(null); return; }
        const bytes = slotCatalogBytes.get(entry.id);
        R.assert(bytes, "Imagen del catálogo no verificada.");
        R.inspectQuanshengSlotImage(bytes);
        setSlotImage(bytes.slice(), entry.edition, `${entry.edition} ${entry.version}`, "catalog");
        log(`${entry.edition}: ${entry.sha256}; preparado para ranura, sin escritura.`);
      }));
      if (page === "quansheng") loadSlotCatalog().catch(error => log(`ERROR: catálogo multiboot no disponible: ${error.message}`));

      let library = [];
      $("slot-library-folder").addEventListener("change", () => action("Examinar biblioteca Multiboot local", async () => {
        library = [];
        setSlotImage(null);
        $("slot-library-entry").replaceChildren(new Option("Sin imágenes", ""));
        $("slot-library-info").textContent = "Examinando imágenes locales...";
        try {
          const files = [...$("slot-library-folder").files].filter(file => /\.bin$/i.test(file.name));
          R.assert(files.length > 0 && files.length <= 256, "Selecciona una carpeta con entre 1 y 256 archivos .bin.");
          for (const file of files) {
            const entry = { name: file.webkitRelativePath || file.name, bytes: null, reason: "" };
            if (file.size < 256 || file.size > 0x1d800) {
              entry.reason = "Tamaño fuera de los límites para slots.";
            } else {
              const bytes = new Uint8Array(await file.arrayBuffer());
              try { entry.info = R.inspectQuanshengSlotImage(bytes, file.name); }
              catch (error) { entry.reason = error.message; }
              if (!entry.reason) {
                entry.bytes = bytes;
                entry.sha256 = await R.sha256(bytes);
              }
            }
            library.push(entry);
          }
          $("slot-library-entry").replaceChildren(new Option("Selecciona una imagen para ver su estado", ""),
            ...library.map((entry, index) => new Option(`${entry.bytes ? "Preparar" : "Bloqueada"}: ${entry.name}`, index)));
          const accepted = library.filter(entry => entry.bytes).length;
          $("slot-library-info").textContent = `${library.length} imágenes; ${accepted} cumplen las comprobaciones de slots; ${library.length - accepted} bloqueadas. No se ha escrito nada.`;
          log($("slot-library-info").textContent);
        } catch (error) {
          library = [];
          $("slot-library-entry").replaceChildren(new Option("Sin imágenes", ""));
          $("slot-library-info").textContent = `Biblioteca no disponible: ${error.message}`;
          throw error;
        }
      }));
      $("slot-library-entry").addEventListener("change", () => {
        const entry = library[$("slot-library-entry").value];
        $("slot-library-info").textContent = entry
          ? (entry.info?.edition
            ? `${entry.name}: Candidata Bricohams ${entry.info.edition} v${entry.info.version}, ${entry.info.size} bytes (BETA, sin prueba de arranque en radio). SHA-256 local ${entry.sha256}. No acredita autenticidad ni compatibilidad física.`
            : `${entry.name}: ${entry.reason || `F4HWN v${entry.info.version}, ${entry.info.size} bytes. SHA-256 local ${entry.sha256}. No acredita autenticidad ni compatibilidad física.`}`)
          : "Selecciona una imagen.";
      });
      attach("slot-library-use", "Preparar imagen de la biblioteca", async () => {
        const entry = library[$("slot-library-entry").value];
        R.assert(entry?.bytes, entry?.reason || "Selecciona una imagen local admitida.");
        R.inspectQuanshengSlotImage(entry.bytes, entry.name.split(/[\\/]/).pop());
        setSlotImage(entry.bytes.slice(), entry.info.edition || "F4HWN", entry.name.split(/[\\/]/).pop());
        log(`Imagen local preparada: ${entry.name}; SHA-256 ${entry.sha256}. Sin escritura; exige respaldo completo y confirmación para instalar.`);
      });
      attach("bank-reset", "Restablecer banco", async () => {
        if (!consent(`Se eliminarán canales y ajustes del banco CFG ${slot()}. No es borrar firmware.`, `CFG ${slot()}`)) { log("Restablecimiento cancelado."); return; }
        await connector.resetBank(slot(), permit);
      });
      let appFile = null;
      useApp = bytes => {
        const app = R.parseQuanshengApp(bytes);
        appFile = bytes.slice();
        $("app-file-info").textContent = `${app.header.name} ${app.header.appVersion} · ABI ${app.header.abi} · API mínima ${app.header.apiMin} · ${bytes.length} bytes · CRC correcto. Preparada, sin instalar.`;
      };
      const appSlot = () => Number($("app-slot").value);
      async function refreshApps() {
        const apps = await connector.listApps();
        $("apps-body").replaceChildren();
        const previous = $("app-slot").value;
        $("app-slot").replaceChildren(...apps.map(item => new Option(`${item.slot + 1} · ${item.status === 2 ? "vacio" : item.name}`, item.slot)));
        $("app-slot").value = previous || String(apps.find(item => item.status === 2)?.slot ?? 0);
        $("app-move-target").replaceChildren(new Option("Selecciona hueco vacío", ""),
          ...apps.filter(item => item.status === 2).map(item => new Option(String(item.slot + 1), item.slot)));
        for (const item of apps) {
          const row = document.createElement("tr");
          const filled = item.status !== 2;
          for (const [index, text] of [item.slot + 1, filled ? item.name : "-", filled ? item.appVersion : "-", filled ? item.apiMin : "-",
            filled ? item.codeSize + item.assetSize : "-", item.statusText].entries()) {
            const cell = document.createElement("td");
            if (index === 5) cell.setAttribute("translate", "yes");
            cell.textContent = String(text);
            row.append(cell);
          }
          $("apps-body").append(row);
        }
        log(`${apps.length} huecos de apps; ${apps.filter(item => item.status !== 2).length} ocupados.`);
      }
      attach("apps-refresh", "Consultar apps", refreshApps);
      attach("app-export", "Exportar app", async () => {
        R.assert($("app-slot").value !== "", "Consulta las apps y selecciona el origen.");
        const bytes = await connector.readApp(appSlot());
        const app = R.parseQuanshengApp(bytes);
        download(`quansheng-slot-${appSlot() + 1}.app`, bytes);
        log(`App ${app.header.name}: exportación solicitada, SHA-256 ${await R.sha256(bytes)}. Comprueba Descargas.`);
      });
      attach("app-move", "Mover app", async () => {
        R.assert($("app-slot").value !== "" && $("app-move-target").value !== "", "Selecciona origen y destino vacío.");
        const source = appSlot();
        const destination = Number($("app-move-target").value);
        const word = `MOVER APP ${source + 1} A ${destination + 1}`;
        if (root.prompt(`Se instalará y verificará una copia en destino y después se borrará el origen. No es una transacción atómica. Escribe ${word}.`) !== word) {
          log("Movimiento cancelado.");
          return;
        }
        const result = await connector.moveApp(source, destination, permit, word);
        log(`App ${result.name} movida y verificada. Estado de compatibilidad: ${result.statusText}. No ejecutada.`);
        await refreshApps();
      });
      attach("apps-delete-all", "Borrar todas las apps", async () => {
        const word = "BORRAR TODAS LAS APPS";
        if (root.prompt(`Se borrarán todas las apps Labs, sin modificar firmware, canales ni calibración. No se puede deshacer sin respaldo. Escribe ${word}.`) !== word) {
          log("Borrado global cancelado.");
          return;
        }
        const result = await connector.deleteAllApps(permit, word);
        log(`${result.deleted} apps borradas; todos los huecos verificados vacíos.`);
        await refreshApps();
      });
      $("app-file").addEventListener("change", () => action("Cargar app local", async () => {
        appFile = null;
        const file = $("app-file").files[0];
        R.assert(file && file.size <= 64 + 0x1000 + 0xf00, "Selecciona un archivo .app de hasta 7,8 KiB.");
        const bytes = new Uint8Array(await file.arrayBuffer());
        const app = R.parseQuanshengApp(bytes);
        appFile = bytes;
        $("app-file-info").textContent = `${app.header.name} ${app.header.appVersion} · API mínima ${app.header.apiMin} · ${bytes.length} bytes · CRC correcto · SHA-256 ${await R.sha256(bytes)}`;
        log(`App local: ${file.name} (${app.header.name}). Aún no escrita.`);
      }));
      attach("app-install", "Instalar app", async () => {
        R.assert(appFile, "Carga primero un archivo .app válido.");
        R.assert($("app-slot").value !== "", "Consulta las apps y elige un hueco.");
        if (!consent(`Se instalará la app en el hueco ${appSlot() + 1}, reemplazando lo que haya. Se ejecutará con acceso total a la radio.`, `APP ${appSlot() + 1}`)) { log("Instalación cancelada."); return; }
        const result = await connector.installApp(appSlot(), appFile, permit);
        log(result.status === 0 ? `App ${result.name} instalada y verificada.` : `App ${result.name} instalada, pero este firmware no la puede ejecutar: ${result.statusText}.`);
        await refreshApps();
      });
      attach("app-delete", "Borrar app", async () => {
        R.assert($("app-slot").value !== "", "Consulta las apps y elige un hueco.");
        if (!consent(`Se borrará la app del hueco ${appSlot() + 1}. No afecta a canales ni firmware.`, `BORRAR APP ${appSlot() + 1}`)) { log("Borrado cancelado."); return; }
        await connector.deleteApp(appSlot(), permit);
        await refreshApps();
      });
      operations.insertAdjacentHTML("beforeend", `<hr><h2>Canales Quansheng - Beta</h2>
        <p class="qs-steps">1. Leer el walkie · 2. Elegir plantilla · 3. Revisar y guardar</p>
        <details><summary>Compatibilidad y seguridad</summary>
        <p>Configuración F4HWN v6-v8 de 41344 bytes del banco activo (1024 memorias). Importa PMR, repetidores y memorias SAT FM desde el panel de preparación usando una plantilla FM. Todo se añade solo RX, sin tonos ni señalización DTMF heredados; nombres limitados a 10 caracteres.</p>
        <p class="card-note">La lectura y la edición local no necesitan permiso de escritura. Escribir exige respaldo Flash completo verificado; en v6.0 queda bloqueado. No cambia de banco, no borra slots y no modifica calibración. No equivale a seguimiento SAT nativo.</p>
        </details><h3>1. Leer el walkie</h3>
        <label for="qs-channel-model">Modelo / familia de hardware</label><select id="qs-channel-model"></select>
        <label class="check"><input id="qs-channel-consent" type="checkbox"><span>He comprobado el modelo y el firmware. Autorizo leer la radio y guardar automáticamente copias locales.</span></label>
        <p id="qs-channel-status" role="status">Sin conexión.</p><progress id="qs-channel-progress" max="1" value="0" aria-label="Progreso de la operación"></progress>
        <div class="operation-buttons"><button id="qs-connect-channels" class="button primary" type="button" disabled>Conectar y leer canales (solo lectura)</button><button id="qs-read" data-connected class="button secondary" type="button" disabled>Leer canales del banco activo</button><button id="qs-channel-disconnect" class="button secondary" type="button" disabled>Desconectar</button></div>
        <p>Lee el walkie o abre una copia. Añadir y editar cambia solo el archivo local; Escribir requiere respaldo completo.</p>
        <details class="qs-advanced"><summary>Copias y abrir archivo local</summary><h3>Backup / Restore de canales</h3>
        <p>Backup lee de nuevo el banco activo y guarda una copia original, sin reemplazar tu edición local. No es una copia Flash completa. Restore prepara las memorias del archivo sobre el banco leído, conserva sus ajustes y exige la misma versión. Puede recuperar canales con TX habilitada: revísalos antes de escribir. No cambia slots, apps ni calibración.</p>
        <div class="operation-buttons"><button id="qs-backup" data-connected class="button secondary" type="button" disabled>Descargar canales del walkie (copia original)</button><button id="qs-restore" class="button secondary" type="button">Restore: abrir copia de canales</button></div>
        <input id="qs-restore-file" type="file" accept=".bin" hidden>
        <p id="qs-backup-result" role="status">Sin backup de canales en esta vista.</p>
        <label for="qs-file">Abrir configuración lógica F4HWN v6-v8 de 41344 bytes (no firmware, Flash completa ni calibración)</label><input id="qs-file" type="file" accept=".bin">
        </details><form id="qs-channel-form" hidden><h3>Editar canal Quansheng</h3>
        <label for="qs-channel-name">Nombre ASCII (máximo 10 caracteres)</label><input id="qs-channel-name" maxlength="10" required pattern="[ -~]{1,10}">
        <label for="qs-channel-rx">RX MHz</label><input id="qs-channel-rx" inputmode="decimal" required>
        <label for="qs-channel-tx">TX nominal MHz (editar activa el bloqueo TX)</label><input id="qs-channel-tx" inputmode="decimal" required>
        <label for="qs-channel-scan">Lista de escaneo (0 ninguna, 1-24, 25 todas)</label><input id="qs-channel-scan" type="number" min="0" max="25" required>
        <div class="operation-buttons"><button class="button primary" type="submit">Aplicar al archivo local</button><button id="qs-channel-cancel" class="button secondary" type="button">Cancelar</button></div></form>
        <p id="qs-count" role="status">Lee o abre una configuración para ver los canales.</p>
        <details class="qs-advanced"><summary>Selección y listas de escaneo</summary>
        <label class="check"><input id="qs-select-all" type="checkbox"> Seleccionar todos los canales del archivo</label>
        <label for="qs-scan-list">Asignar selección a lista (0 ninguna, 1-24, 25 todas)</label><input id="qs-scan-list" type="number" min="0" max="25" value="1">
        <button id="qs-scan-apply" class="button secondary" type="button">Aplicar lista al archivo local</button>
        <p>Las listas son números nativos del firmware, no zonas DMR. Cada memoria pertenece a una lista; 25 participa en todas. Los nombres de zona/geografía se muestran en el informe de importación, no se escriben como nombres de lista.</p>
        </details><form id="qs-add-form" hidden><h3>Añadir canal</h3>
        <label for="qs-add-number">Número de memoria (1-1024; vacío = al final)</label><input id="qs-add-number" type="number" min="1" max="1024">
        <label for="qs-add-name">Nombre ASCII (máximo 10 caracteres)</label><input id="qs-add-name" maxlength="10" required pattern="[ -~]{1,10}">
        <label for="qs-add-rx">RX MHz</label><input id="qs-add-rx" inputmode="decimal" required>
        <label for="qs-add-tx">TX nominal MHz (vacío = igual que RX)</label><input id="qs-add-tx" inputmode="decimal">
        <label for="qs-add-scan">Lista de escaneo (0 ninguna, 1-24, 25 todas)</label><input id="qs-add-scan" type="number" min="0" max="25" value="25" required>
        <p class="card-note">Se crea solo RX sobre la plantilla FM, como el resto de canales añadidos desde esta web.</p>
        <div class="operation-buttons"><button class="button primary" type="submit">Añadir al archivo local</button><button id="qs-add-cancel" class="button secondary" type="button">Cancelar</button></div></form>
        <dialog id="qs-place-dialog" class="qs-dialog"><form method="dialog"><p id="qs-place-text"></p>
        <div class="operation-buttons"><button class="button primary" value="before">Antes</button><button class="button primary" value="after">Después</button><button class="button secondary" value="cancel">Cancelar</button></div></form></dialog>
        <details class="qs-advanced"><summary>Ayuda para ordenar y copiar</summary><p class="card-note">Arrastra un canal del walkie para cambiar su posición. Arrastra canales entre las dos tablas, o selecciónalos y usa Copiar y Pegar (Ctrl+C / Ctrl+V con la tabla enfocada): en el walkie se insertan delante de la fila elegida o, sin selección, al final. Nada se escribe en la radio hasta pulsar Escribir y releer canales.</p></details>
        <div class="qs-tables">
          <section class="qs-table-box" aria-labelledby="qs-radio-title"><h3 id="qs-radio-title">Canales del walkie</h3>
            <div class="operation-buttons"><button id="qs-add-open" class="button secondary" type="button">Añadir canal</button><button id="qs-radio-copy" class="button secondary" type="button">Copiar selección</button><button id="qs-radio-paste" class="button secondary" type="button">Pegar aquí</button></div>
            <div id="qs-radio-zone" class="table-scroll qs-drop" tabindex="0" aria-label="Canales del walkie: arrastra o pega aquí"><table><thead><tr><th>Mover</th><th>Elegir</th><th>Canal</th><th>Nombre</th><th>RX MHz</th><th>TX nominal MHz</th><th>Modo</th><th>TX bloqueada</th><th>Escaneo</th><th>Archivo local</th></tr></thead><tbody id="qs-channels"></tbody></table></div></section>
          <section class="qs-table-box" aria-labelledby="qs-loadable-title"><h3 id="qs-loadable-title">Canales para cargar</h3>
            <div id="qs-country-templates"></div>
            <details class="qs-advanced"><summary>Importación avanzada y arrastrar</summary>
            <label for="qs-template-source">Plantillas de canales</label><select id="qs-template-source"><option value="pmr">PMR446 analógicos 1-16 (solo RX)</option><option value="bricohams">Repetidores Bricohams Murcia (solo RX)</option></select>
            <button id="qs-template-prepare" class="button secondary" type="button">Preparar plantilla para arrastrar</button>
            <label class="check"><input id="qs-loadable-select-all" type="checkbox"> Seleccionar todos los canales para cargar</label>
            <p class="card-note">Los preparados en Canales y Satélites (repetidores, PMR446, SAT y Doppler, aeropuertos, FM, CSV) y los que copies del walkie.</p>
            <div class="operation-buttons"><button id="qs-loadable-copy" class="button secondary" type="button">Copiar selección</button><button id="qs-loadable-paste" class="button secondary" type="button">Pegar aquí</button><button id="qs-loadable-load" class="button secondary" type="button">Cargar selección al final del walkie</button></div>
            <div id="qs-loadable-zone" class="table-scroll qs-drop" tabindex="0" aria-label="Canales para cargar: arrastra o pega aquí"><table><thead><tr><th>Mover</th><th>Elegir</th><th>Nombre</th><th>RX MHz</th><th>TX MHz</th><th>Origen</th><th></th></tr></thead><tbody id="qs-loadable"></tbody></table></div>
            <p id="qs-loadable-count" role="status"></p></details></section>
        </div><h3>3. Revisar y guardar</h3>
        <p>Guardar descarga el archivo editado. Solo Escribir y releer modifica la radio.</p>
        <div class="operation-buttons"><button id="qs-save" class="button secondary" type="button">Guardar configuración local</button><button id="qs-write" data-write class="button primary" type="button" disabled>Escribir y releer canales (Beta)</button></div>`);
      $("qs-channel-model").replaceChildren(...[...model.options].map(option => option.cloneNode(true)));
      $("qs-channel-model").addEventListener("change", () => {
        model.value = $("qs-channel-model").value;
        model.dispatchEvent(new Event("change"));
      });
      $("qs-channel-consent").addEventListener("change", () => {
        confirmation.checked = $("qs-channel-consent").checked;
        confirmation.dispatchEvent(new Event("change"));
      });
      $("qs-channel-disconnect").addEventListener("click", () => $("radio-disconnect").click());
      const channelStatus = () => {
        $("qs-channel-status").textContent = status.textContent;
        $("qs-channel-status").dataset.error = status.dataset.error || "";
        $("qs-channel-progress").value = $("radio-progress").value;
      };
      new MutationObserver(channelStatus).observe(status, { subtree: true, childList: true, characterData: true,
        attributes: true, attributeFilter: ["data-error"] });
      new MutationObserver(channelStatus).observe($("radio-progress"), { attributes: true, attributeFilter: ["value"] });
      channelStatus();
      function renderQuansheng() {
        const channels = R.readQuanshengChannels(image);
        editNumber = null;
        $("qs-channel-form").hidden = true;
        $("qs-select-all").checked = false;
        $("qs-channels").replaceChildren();
        for (const channel of channels) {
          const row = document.createElement("tr");
          row.dataset.number = channel.number;
          row.draggable = true;
          const handle = document.createElement("td");
          handle.className = "qs-handle";
          handle.textContent = "\u2817";
          handle.title = "Arrastra para mover o copiar";
          row.append(handle);
          const selected = document.createElement("input");
          selected.type = "checkbox";
          selected.dataset.qsChannel = channel.number;
          selected.setAttribute("aria-label", `Seleccionar canal ${channel.number}`);
          const selection = document.createElement("td");
          selection.append(selected);
          row.append(selection);
          for (const [index, value] of [channel.number, channel.name, channel.rx, channel.tx,
            channel.mode === 0 ? "FM" : `Modulación ${channel.mode}`, channel.rxOnly ? "Si" : "No",
            `${channel.scanList === 25 ? "Todas" : channel.scanList}${channel.scanExcluded ? " (excluido)" : ""}`].entries()) {
            const cell = document.createElement("td");
            if (index >= 4) cell.setAttribute("translate", "yes");
            cell.textContent = value;
            row.append(cell);
          }
          const cell = document.createElement("td");
          const edit = document.createElement("button");
          edit.type = "button";
          edit.className = "guide-tab";
          edit.textContent = "Editar";
          edit.disabled = channel.mode !== 0;
          edit.addEventListener("click", () => {
            if (busy || catTracking) return;
            editNumber = channel.number;
            $("qs-channel-name").value = channel.name;
            $("qs-channel-rx").value = channel.rx;
            $("qs-channel-tx").value = channel.tx;
            $("qs-channel-scan").value = channel.scanList;
            $("qs-channel-form").hidden = false;
            $("qs-channel-name").focus();
          });
          cell.append(edit);
          const menu = document.createElement("details"), summary = document.createElement("summary");
          summary.textContent = "Más acciones"; menu.append(summary); cell.append(menu);
          const remove = document.createElement("button");
          remove.type = "button";
          remove.className = "guide-tab";
          remove.textContent = "Borrar del archivo";
          remove.addEventListener("click", () => action("Borrar canal local Quansheng", async () => {
            if (!pro.checked && !root.confirm(`Quitar canal ${channel.number} del archivo local? La radio no se modifica.`)) return;
            image = R.deleteQuanshengChannel(image, channel.number);
            editNumber = null;
            $("qs-channel-form").hidden = true;
            renderQuansheng();
          }));
          menu.append(remove);
          const copy = document.createElement("button");
          copy.type = "button";
          copy.className = "guide-tab";
          copy.textContent = "Copiar";
          copy.addEventListener("click", () => action("Copiar canal local Quansheng", async () => {
            const copied = R.copyQuanshengChannel(image, channel.number);
            image = copied.image;
            renderQuansheng();
            log(`Canal ${channel.number} copiado en la memoria ${copied.number} del archivo local. La radio no se modifica.`);
          }));
          menu.append(copy);
          const move = document.createElement("button");
          move.type = "button";
          move.className = "guide-tab";
          move.textContent = "Mover a...";
          move.addEventListener("click", () => action("Mover canal local Quansheng", async () => {
            const answer = root.prompt(`Mover el canal ${channel.number} a la memoria (1-1024). Las intermedias se desplazan una posición.`, String(channel.number));
            if (answer === null || answer.trim() === "") return;
            const target = Number(answer);
            image = R.moveQuanshengChannel(image, channel.number, target);
            renderQuansheng();
            log(`Canal ${channel.number} movido a la memoria ${target} del archivo local. La radio no se modifica.`);
          }));
          menu.append(move);
          row.append(cell);
          $("qs-channels").append(row);
        }
        $("qs-count").textContent = `${channels.length} canales en el archivo local; los cambios no se escriben automáticamente en la radio.`;
        planning?.refreshTemplates();
        renderLoadable?.();
      }
      renderCodeplug = renderQuansheng;
      // Channels ready to load: catalog channels prepared in the planning panel plus raw copies taken from the radio.
      let copiedMemories = [];
      let clipboard = null;
      let dragging = null;
      const radioSelection = () => [...document.querySelectorAll("[data-qs-channel]:checked")].map(input => Number(input.dataset.qsChannel));
      const loadableSelection = () => [...document.querySelectorAll("[data-qs-loadable]:checked")].map(input => input.dataset.qsLoadable);
      function loadableItems() {
        const planned = (planning?.stagedEntries() ?? []).filter(entry => entry.mode === 0).map(entry => ({ key: `plan:${entry.key}`,
          name: entry.name.slice(0, 10), rx: entry.rx, tx: entry.tx, source: entry.window ? `${entry.source} · ${entry.window}` : entry.source, entry }));
        return [...copiedMemories, ...planned];
      }
      function templateNumber() {
        const chosen = Number($("plan-template")?.value);
        if (chosen) return chosen;
        const fm = R.readQuanshengChannels(image).find(channel => channel.mode === 0);
        return fm ? fm.number : 0;
      }
      // Memories are built before inserting: an insertion may move the template channel.
      function memoriesOf(items) {
        const list = Number($("plan-scan-list")?.value || 25);
        const template = items.some(item => !item.memory) ? templateNumber() : 0;
        return items.map(item => item.memory ?? R.plannedQuanshengMemory(image, item.entry, template, item.entry.scanList ?? list));
      }
      function radioItems(numbers) {
        const channels = R.readQuanshengChannels(image);
        return numbers.map(number => {
          const channel = channels.find(item => item.number === number);
          return { key: `copy:${Date.now()}:${number}:${Math.random().toString(36).slice(2, 8)}`, name: channel.name, rx: channel.rx, tx: channel.tx,
            source: `Copia del canal ${number} del walkie`, memory: R.readQuanshengMemory(image, number) };
        });
      }
      function endPosition() {
        const channels = R.readQuanshengChannels(image);
        const last = channels.at(-1)?.number ?? 0;
        if (last < 1024) return last + 1;
        const occupied = new Set(channels.map(channel => channel.number));
        const free = Array.from({ length: 1024 }, (_, index) => index + 1).find(number => !occupied.has(number));
        R.assert(free, "No quedan memorias Quansheng libres para añadir canales.");
        return free;
      }
      function insertItems(items, position) {
        R.assert(image, "Lee o abre primero los canales del walkie.");
        R.assert(items.length > 0, "No hay canales que insertar.");
        let next = image;
        memoriesOf(items).forEach((memory, index) => { next = R.insertQuanshengMemory(next, memory, position + index); });
        image = next;
        renderQuansheng();
        log(`${items.length} canales insertados desde la memoria ${position} del archivo local. La radio no se modifica hasta Escribir y releer canales.`);
      }
      function addCopies(items) {
        copiedMemories = [...copiedMemories, ...items];
        renderLoadable();
        log(`${items.length} canales del walkie copiados a la tabla de canales para cargar.`);
      }
      renderLoadable = function () {
        const items = loadableItems();
        const selected = new Set(loadableSelection());
        $("qs-loadable-select-all").checked = false;
        $("qs-loadable").replaceChildren();
        for (const item of items) {
          const row = document.createElement("tr");
          row.dataset.key = item.key;
          row.draggable = true;
          const handle = document.createElement("td");
          handle.className = "qs-handle";
          handle.textContent = "\u2817";
          handle.title = "Arrastra al walkie para insertar";
          const choose = document.createElement("td");
          const box = document.createElement("input");
          box.type = "checkbox";
          box.dataset.qsLoadable = item.key;
          box.checked = selected.has(item.key);
          box.setAttribute("aria-label", `Seleccionar ${item.name}`);
          choose.append(box);
          row.append(handle, choose);
          for (const value of [item.name, item.rx, item.tx, item.source]) {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.append(cell);
          }
          const actions = document.createElement("td");
          if (item.memory) {
            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "guide-tab";
            remove.textContent = "Quitar";
            remove.addEventListener("click", () => { copiedMemories = copiedMemories.filter(entry => entry.key !== item.key); renderLoadable(); });
            actions.append(remove);
          }
          row.append(actions);
          $("qs-loadable").append(row);
        }
        $("qs-loadable-count").textContent = items.length ? `${items.length} canales para cargar.` :
          "Sin canales para cargar: prepáralos en Canales o Satélites, o copia canales del walkie.";
      };
      $("qs-template-prepare").addEventListener("click", () => {
        if (busy || catTracking) return;
        const source = $("qs-template-source").value;
        $({ pmr: "plan-pmr-stage", bricohams: "plan-bricohams-load" }[source]).click();
      });
      $("qs-loadable-select-all").addEventListener("change", () => {
        document.querySelectorAll("[data-qs-loadable]").forEach(input => { input.checked = $("qs-loadable-select-all").checked; });
      });
      const loadableByKeys = keys => loadableItems().filter(item => keys.includes(item.key));
      function copyFrom(source) {
        const items = source === "radio" ? radioItems(radioSelection()) : loadableByKeys(loadableSelection());
        R.assert(items.length > 0, "Selecciona primero los canales que quieres copiar.");
        clipboard = { source, items };
        log(`${items.length} canales copiados. Pégalos en la otra tabla o en otra posición del walkie.`);
      }
      function pasteInto(target) {
        R.assert(clipboard?.items.length, "No hay canales copiados.");
        if (target === "radio") insertItems(clipboard.items, radioSelection()[0] ?? endPosition());
        else {
          R.assert(clipboard.source === "radio", "Esos canales ya están en la tabla de canales para cargar.");
          addCopies(clipboard.items.map(item => ({ ...item, key: `${item.key}:${Date.now()}` })));
        }
      }
      attach("qs-radio-copy", "Copiar canales del walkie", async () => copyFrom("radio"));
      attach("qs-loadable-copy", "Copiar canales para cargar", async () => copyFrom("loadable"));
      attach("qs-radio-paste", "Pegar canales en el walkie", async () => pasteInto("radio"));
      attach("qs-loadable-paste", "Pegar canales en la tabla para cargar", async () => pasteInto("loadable"));
      attach("qs-loadable-load", "Cargar canales seleccionados", async () => {
        const items = loadableByKeys(loadableSelection());
        R.assert(items.length > 0, "Selecciona los canales que quieres cargar.");
        insertItems(items, endPosition());
      });
      for (const [zone, target] of [["qs-radio-zone", "radio"], ["qs-loadable-zone", "loadable"]]) {
        $(zone).addEventListener("keydown", event => {
          if (!(event.ctrlKey || event.metaKey) || event.target.closest("input:not([type=checkbox]),select,textarea")) return;
          const key = event.key.toLowerCase();
          if (key !== "c" && key !== "v") return;
          event.preventDefault();
          void action(key === "c" ? "Copiar canales" : "Pegar canales", async () => key === "c" ? copyFrom(target) : pasteInto(target));
        });
        $(zone).addEventListener("dragstart", event => {
          const row = event.target.closest("tr[data-number], tr[data-key]");
          if (!row || busy || catTracking) { event.preventDefault(); return; }
          // Dragging a selected row carries the whole selection; otherwise just that row.
          if (target === "radio") {
            const number = Number(row.dataset.number);
            const chosen = radioSelection();
            dragging = { source: "radio", numbers: chosen.includes(number) ? chosen : [number] };
          } else {
            const chosen = loadableSelection();
            dragging = { source: "loadable", keys: chosen.includes(row.dataset.key) ? chosen : [row.dataset.key] };
          }
          event.dataTransfer.effectAllowed = "copyMove";
          event.dataTransfer.setData("text/plain", "bricohams-quansheng");
          row.classList.add("qs-dragging");
        });
        $(zone).addEventListener("dragend", () => {
          dragging = null;
          document.querySelectorAll(".qs-dragging, .qs-drop-target").forEach(node => node.classList.remove("qs-dragging", "qs-drop-target"));
        });
        $(zone).addEventListener("dragover", event => {
          if (!dragging) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = dragging.source === target && target === "radio" ? "move" : "copy";
          document.querySelectorAll(".qs-drop-target").forEach(node => node.classList.remove("qs-drop-target"));
          (event.target.closest("tr[data-number]") || $(zone)).classList.add("qs-drop-target");
        });
        $(zone).addEventListener("drop", event => {
          if (!dragging) return;
          event.preventDefault();
          const drag = dragging;
          const row = event.target.closest("tr[data-number]");
          dragging = null;
          void action(target === "radio" ? "Soltar canales en el walkie" : "Soltar canales en la tabla para cargar", async () => {
            if (target === "loadable") {
              R.assert(drag.source === "radio", "Esos canales ya están en la tabla de canales para cargar.");
              addCopies(radioItems(drag.numbers));
            } else if (drag.source === "radio") {
              R.assert(row, "Suelta el canal sobre la fila de la posición que quieres.");
              const to = Number(row.dataset.number);
              if (drag.numbers.includes(to)) return;
              const placement = event.clientY > row.getBoundingClientRect().top + row.getBoundingClientRect().height / 2 ? "after" : "before";
              image = R.moveQuanshengChannels(image, drag.numbers, to, placement);
              renderQuansheng();
              log(`${drag.numbers.length} canales movidos en el archivo local. La radio no se modifica.`);
            } else insertItems(loadableByKeys(drag.keys), row ? Number(row.dataset.number) : endPosition());
          });
        });
      }
      // Add channel: if the number is taken, ask whether the new one goes before or after the existing channel.
      $("qs-add-open").addEventListener("click", () => {
        if (busy || catTracking) return;
        $("qs-add-form").hidden = false;
        $("qs-add-name").focus();
      });
      $("qs-add-cancel").addEventListener("click", () => { $("qs-add-form").reset(); $("qs-add-form").hidden = true; });
      function askPlacement(channel) {
        const dialog = $("qs-place-dialog");
        $("qs-place-text").textContent = `La memoria ${channel.number} ya tiene «${channel.name}» (${channel.rx} MHz). ¿Pongo el canal nuevo antes o después?`;
        // The form's submit (button) and the dialog's cancel (Esc) fire synchronously; "close" is not reliable in background tabs.
        return new Promise(resolve => {
          const form = dialog.querySelector("form");
          const done = value => {
            form.removeEventListener("submit", onSubmit);
            dialog.removeEventListener("cancel", onCancel);
            if (dialog.open) dialog.close(value);
            resolve(value);
          };
          const onSubmit = event => { event.preventDefault(); done(event.submitter?.value || "cancel"); };
          const onCancel = event => { event.preventDefault(); done("cancel"); };
          form.addEventListener("submit", onSubmit);
          dialog.addEventListener("cancel", onCancel);
          dialog.showModal();
        });
      }
      $("qs-add-form").addEventListener("submit", event => {
        event.preventDefault();
        void action("Añadir canal Quansheng local", async () => {
          R.assert(image, "Lee o abre primero los canales del walkie.");
          const rx = $("qs-add-rx").value.trim();
          const entry = { key: "nuevo", name: $("qs-add-name").value, rx, tx: $("qs-add-tx").value.trim() || rx, mode: 0 };
          const memory = R.plannedQuanshengMemory(image, entry, templateNumber(), Number($("qs-add-scan").value));
          let position = $("qs-add-number").value ? Number($("qs-add-number").value) : endPosition();
          R.assert(Number.isInteger(position) && position >= 1 && position <= 1024, "Número de memoria entre 1 y 1024.");
          const existing = R.readQuanshengChannels(image).find(channel => channel.number === position);
          if (existing) {
            const choice = await askPlacement(existing);
            if (choice === "cancel") { log("Canal nuevo no añadido."); return; }
            if (choice === "after") position += 1;
            R.assert(position <= 1024, "No hay memoria después de la 1024.");
          }
          insertItems([{ name: entry.name, rx, tx: entry.tx, source: "Canal nuevo", memory }], position);
          $("qs-add-form").reset();
          $("qs-add-form").hidden = true;
        });
      });
      renderLoadable();
      $("qs-select-all").addEventListener("change", () => {
        document.querySelectorAll("[data-qs-channel]").forEach(input => { input.checked = $("qs-select-all").checked; });
      });
      attach("qs-scan-apply", "Asignar lista de escaneo Quansheng", async () => {
        R.assert(image, "Abre o lee primero una configuración Quansheng.");
        R.assert($("qs-scan-list").value !== "", "Introduce una lista de escaneo entre 0 y 25.");
        const numbers = [...document.querySelectorAll("[data-qs-channel]:checked")].map(input => Number(input.dataset.qsChannel));
        image = R.assignQuanshengScanList(image, numbers, Number($("qs-scan-list").value));
        renderQuansheng();
        log(`${numbers.length} canales asignados a la lista ${$("qs-scan-list").value}. Guarda la configuración local.`);
      });
      async function readRadioChannels() {
        const snapshot = await connector.readConfiguration();
        R.readQuanshengChannels(snapshot);
        image = snapshot;
        originalConfiguration = snapshot.slice();
        editNumber = null;
        $("qs-channel-form").hidden = true;
        renderQuansheng();
      }
      const replaceLocalChannels = () => !image || root.confirm("Leer la radio reemplazará la edición local de canales. Guarda primero los cambios que quieras conservar. Continuar?");
      attach("qs-connect-channels", "Conectar y leer canales Quansheng", async () => {
        if (!replaceLocalChannels()) return;
        await connectRadio(false);
        autoLivePending = false;
        await readRadioChannels();
      });
      attach("qs-read", "Leer configuración Quansheng", async () => {
        if (!replaceLocalChannels()) return;
        await readRadioChannels();
      });
      attach("qs-save", "Guardar configuración Quansheng", async () => {
        R.assert(image, "Lee o abre primero una configuración Quansheng.");
        const result = await saveLocalFile("quansheng-f4hwn-v6-config-41344.bin", image);
        log(result === "saved" ? "Configuración escrita y archivo cerrado en el destino elegido." :
          "Descarga de configuración solicitada. Comprueba Descargas; este navegador no confirma que se haya guardado.");
      });
      attach("qs-backup", "Backup de canales del banco activo", async () => {
        const snapshot = await connector.readConfiguration();
        R.readQuanshengChannels(snapshot);
        const sha256 = await R.sha256(snapshot);
        const name = `quansheng-backup-banco-activo-${new Date().toISOString().replace(/[:.]/g, "-")}.bin`;
        const result = await saveLocalFile(name, snapshot);
        $("qs-backup-result").textContent = `${snapshot.length} bytes; SHA-256 ${sha256}. ${result === "saved" ?
          "Archivo escrito y cerrado." : "Descarga solicitada; comprueba Descargas."} No es Flash completa.`;
        log($("qs-backup-result").textContent);
      });
      $("qs-restore").addEventListener("click", () => {
        if (!busy && !catTracking) $("qs-restore-file").click();
      });
      $("qs-restore-file").addEventListener("change", () => action("Preparar Restore de canales", async () => {
        try {
          const file = $("qs-restore-file").files[0];
          R.assert(file?.size === R.QUANSHENG_CONFIG_SIZE, "Restore requiere un binario de configuración de 41344 bytes.");
          R.assert(originalConfiguration && connector?.connected, "Conecta y lee primero el banco activo de destino.");
          const backup = new Uint8Array(await file.arrayBuffer());
          const restored = R.restoreQuanshengChannels(backup, originalConfiguration);
          if (!root.confirm("Reemplazar los canales de la edición local por esta copia? Los ajustes del banco leído se conservan. Todavía no se escribe en la radio.")) {
            log("Restore local cancelado.");
            return;
          }
          image = restored;
          editNumber = null;
          $("qs-channel-form").hidden = true;
          renderQuansheng();
          log("Restore preparado solo en memoria. Revisa canales y usa Escribir y releer canales con respaldo completo y confirmación.");
        } finally { $("qs-restore-file").value = ""; }
      }));
      attach("qs-write", "Escribir canales Quansheng Beta", async () => {
        R.assertBackup(connector, permit);
        R.assert(image && originalConfiguration, "Lee primero la configuración de esta radio.");
        if (!consent("Se modificarán memorias del banco activo. No apagues la radio durante la escritura.", "ESCRIBIR")) { log("Escritura cancelada."); return; }
        await connector.writeConfiguration(image, originalConfiguration, permit);
        originalConfiguration = image.slice();
        log("Canales releídos byte a byte. Reinicia la radio manualmente para recargar sus cachés.");
      });
      $("qs-file").addEventListener("change", () => action("Abrir configuración Quansheng", async () => {
        const file = $("qs-file").files[0];
        R.assert(file?.size === R.QUANSHENG_CONFIG_SIZE, "La configuración debe tener exactamente 41344 bytes.");
        const next = new Uint8Array(await file.arrayBuffer());
        R.readQuanshengChannels(next);
        image = next;
        editNumber = null;
        $("qs-channel-form").hidden = true;
        renderQuansheng();
      }));
      $("qs-channel-cancel").addEventListener("click", () => {
        editNumber = null;
        $("qs-channel-form").reset();
        $("qs-channel-form").hidden = true;
      });
      $("qs-channel-form").addEventListener("submit", event => {
        event.preventDefault();
        void action("Actualizar canal Quansheng local", async () => {
          R.assert(image && editNumber !== null, "Selecciona primero un canal Quansheng.");
          image = R.updateQuanshengChannel(image, {
            number: editNumber, name: $("qs-channel-name").value,
            rx: $("qs-channel-rx").value, tx: $("qs-channel-tx").value,
            scanList: Number($("qs-channel-scan").value)
          });
          editNumber = null;
          $("qs-channel-form").reset();
          $("qs-channel-form").hidden = true;
          renderQuansheng();
        });
      });
    } else {
      operations.innerHTML = `<h2>Control en vivo OpenGD77</h2>
        <button id="gd77-connect-live" class="button secondary" type="button" disabled>Conectar solo lectura / en vivo (sin respaldo ni escritura)</button>
        <p>OpenGD77 no ofrece CAT de sintonía por USB: el firmware solo expone memoria, pantalla, reloj y órdenes CPS. Por eso no hay frecuencia, Doppler desde el PC, canal ni PTT remotos; la radio calcula el Doppler en su menú Satélite. Estas acciones solo leen RAM de pantalla o ajustan el reloj, nunca la Flash.</p>
        <div class="operation-buttons"><button id="gd77-screen" data-gd77-live class="button secondary" type="button" disabled>Capturar pantalla</button><button id="gd77-clock" data-gd77-live class="button primary" type="button" disabled>Sincronizar reloj UTC</button><button id="gd77-ping" data-gd77-live class="button secondary" type="button" disabled>Comprobar enlace</button></div>
        <label class="check"><input id="gd77-screen-auto" type="checkbox"> Refrescar la pantalla cada 2 s mientras esté conectada</label>
        <canvas id="gd77-screen-canvas" class="qs-live-screen" width="128" height="64" role="img" aria-label="Pantalla de la radio OpenGD77" hidden></canvas>
        <p id="gd77-live-status" role="status">Sin conexión en vivo.</p>
        <div class="table-scroll"><table><caption>Funciones de radio por USB para el modelo detectado</caption><thead><tr><th>Función</th><th>Estado</th><th>Motivo</th></tr></thead><tbody id="gd77-capabilities"><tr><td colspan="3">Conecta para ver el modelo detectado. La matriz completa por modelo está en la ayuda OpenGD77.</td></tr></tbody></table></div>
        <h2>Codeplug OpenGD77</h2><p class="muted">Al conectar se inicia automáticamente la copia de calibración y codeplug estándar de 128 KiB. En MK22 y SERIAL el firmware MCU original no se puede respaldar de forma integral con el protocolo verificado actual: la copia es parcial y bloquea posteriores operaciones de radio, incluso lecturas adicionales. En STM32 con OpenGD77 la copia completa incluye además calibración de fábrica, Flash SPI y ROM MCU. El archivo de la copia se abre para edición offline. No incluye canales extendidos 1025+.</p>
        <h2>Backup completo UV390/UV380</h2>
        <ol><li>Instala antes OpenGD77 con el CPS oficial: con firmware TYT de fábrica la calibración no se puede leer por USB.</li><li>Selecciona la familia STM32 y conecta la radio.</li><li>Pulsa el botón de backup completo y espera a que terminen las seis fases.</li><li>Descarga el ZIP con calibration-factory.bin, calibration-local.bin, spi-flash.bin, mcu-rom.bin y manifest.json.</li></ol>
        <p><a href="ayuda-opengd77.html">Ayuda OpenGD77: backup completo UV390/UV380</a></p>
        <button id="gd77-full-backup" class="button primary" type="button" disabled>Backup completo UV390/UV380</button>
        <p class="muted">El firmware TYT STOCK no se puede respaldar desde el navegador: conserva el .bin oficial de TYT y su CPS. El flasheo sigue siendo externo (OpenGD77 CPS) en esta etapa; la escritura desde la web continúa bloqueada.</p>
        <p role="alert"><strong>Aviso:</strong> el proyecto OpenGD77 no confirma la imagen exacta de cada variante del UV390; la web usa la imagen estándar OpenMDUV380. Revisa primero la etiqueta 10W/PLUS.</p>
        <div class="operation-buttons"><button id="read-codeplug" data-connected class="button secondary" type="button" disabled>Leer codeplug</button><button id="write-codeplug" data-write class="button primary" type="button" disabled>Escribir codeplug</button><button id="save-codeplug" class="button secondary" type="button">Guardar binario 128 KiB</button></div>
        <label for="codeplug-file">Abrir codeplug binario de 128 KiB (no JSON del CPS ni firmware)</label><input id="codeplug-file" type="file" accept=".bin,.g77">
        <div class="table-scroll"><table><thead><tr><th>Canal</th><th>Nombre</th><th>RX MHz</th><th>TX MHz</th><th>Modo</th><th>Editar</th></tr></thead><tbody id="channels-body"></tbody></table></div>
        <form id="channel-form" hidden><h3>Editar canal existente</h3>
        <label for="channel-name">Nombre ASCII</label><input id="channel-name" maxlength="16" required>
        <label for="channel-rx">RX MHz</label><input id="channel-rx" inputmode="decimal" required>
        <label for="channel-tx">TX MHz</label><input id="channel-tx" inputmode="decimal" required>
        <label for="channel-mode">Modo</label><select id="channel-mode"><option value="0">FM</option><option value="1">DMR</option></select>
        <label for="channel-color">Color Code</label><input id="channel-color" type="number" min="0" max="15" required>
        <label for="channel-slot">Time Slot</label><select id="channel-slot"><option value="1">1</option><option value="2">2</option></select>
        <label class="check"><input id="channel-rxonly" type="checkbox"> Solo recepción (TX deshabilitada)</label>
        <button class="button primary" type="submit">Aplicar al archivo local</button></form>
        <p class="card-note">Se preservan los campos no editados. No se crean canales con valores arbitrarios. Las frecuencias se validan como BCD, no como autorización legal para transmitir.</p>`;
      const drawScreen = screen => {
        const canvas = $("gd77-screen-canvas");
        canvas.width = screen.width;
        canvas.height = screen.height;
        canvas.getContext("2d").putImageData(new ImageData(screen.rgba, screen.width, screen.height), 0, 0);
        canvas.hidden = false;
        $("gd77-live-status").textContent = `Pantalla ${connector.info.model} ${screen.width}x${screen.height} leída a las ${new Date().toLocaleTimeString()}.`;
      };
      attach("gd77-screen", "Capturar pantalla OpenGD77", async () => drawScreen(await connector.readScreen()));
      attach("gd77-clock", "Sincronizar reloj OpenGD77", async () => {
        const seconds = await connector.syncClock();
        $("gd77-live-status").textContent = `Reloj enviado: ${new Date(seconds * 1000).toISOString()} UTC. Vuelve a abrir el menú Satélite para recalcular pases.`;
      });
      attach("gd77-ping", "Comprobar enlace OpenGD77", async () => {
        await connector.ping();
        $("gd77-live-status").textContent = `Enlace correcto con ${connector.info.model}, firmware ${connector.info.firmware}.`;
      });
      let screenTimer = null;
      const refresh = async () => {
        clearTimeout(screenTimer);
        if (!$("gd77-screen-auto").checked) return;
        if (!busy && connector?.connected && connector.info) {
          try {
            drawScreen(await connector.readScreen());
          } catch (error) {
            $("gd77-screen-auto").checked = false;
            fail(error);
          }
        }
        screenTimer = setTimeout(refresh, 2000);
      };
      $("gd77-screen-auto").addEventListener("change", refresh);
      function renderChannels() {
        const channels = R.readChannels(image);
        $("channel-form").hidden = true;
        editNumber = null;
        $("channels-body").replaceChildren();
        for (const channel of channels) {
          const row = document.createElement("tr");
          for (const [index, value] of [channel.number, channel.name, channel.rx, channel.tx, ["FM", "DMR", "FM+", "AM"][channel.mode] || "Desconocido"].entries()) {
            const cell = document.createElement("td");
            if (index === 4) cell.setAttribute("translate", "yes");
            cell.textContent = value;
            row.append(cell);
          }
          const cell = document.createElement("td");
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = "Editar";
          button.className = "guide-tab";
          button.disabled = ![0, 1].includes(channel.mode);
          button.addEventListener("click", () => {
            if (busy) return;
            editNumber = channel.number;
            for (const [id, key] of [["name", "name"], ["rx", "rx"], ["tx", "tx"], ["mode", "mode"], ["color", "colorCode"], ["slot", "timeslot"]]) $(`channel-${id}`).value = channel[key];
            $("channel-rxonly").checked = channel.rxOnly;
            $("channel-form").hidden = false;
            $("channel-name").focus();
          });
          cell.append(button);
          const remove = document.createElement("button");
          remove.type = "button";
          remove.className = "guide-tab";
          remove.textContent = "Borrar del archivo";
          remove.addEventListener("click", () => action("Borrar canal local OpenGD77", async () => {
            if (!pro.checked && !root.confirm(`Quitar canal ${channel.number} del archivo y sus referencias en zonas/listas? La radio no se modifica.`)) return;
            image = R.deleteChannel(image, channel.number);
            renderChannels();
          }));
          cell.append(remove);
          row.append(cell);
          $("channels-body").append(row);
        }
        log(`${channels.length} canales estándar cargados.`);
        planning?.refreshTemplates();
      }
      renderCodeplug = renderChannels;
      attach("read-codeplug", "Leer codeplug", async () => { image = await connector.readCodeplug(permit); renderChannels(); });
      attach("save-codeplug", "Guardar codeplug", async () => { R.assert(image, "No hay codeplug cargado."); download("codeplug-128k.bin", image); });
      attach("write-codeplug", "Escribir codeplug", async () => {
        R.assertBackup(connector, permit);
        if (!consent("Se modificará el codeplug de la radio.", "ESCRIBIR")) { log("Escritura cancelada."); return; }
        await connector.writeCodeplug(image, permit);
      });
      $("codeplug-file").addEventListener("change", () => action("Abrir codeplug", async () => {
        const file = $("codeplug-file").files[0];
        R.assert(file && file.size === 0x20000, "El archivo debe tener exactamente 131072 bytes.");
        const next = new Uint8Array(await file.arrayBuffer());
        R.readChannels(next);
        image = next;
        renderChannels();
      }));
      $("channel-form").addEventListener("submit", event => {
        event.preventDefault();
        void action("Editar canal local", async () => {
          image = R.updateChannel(image, {
            number: editNumber, name: $("channel-name").value, rx: $("channel-rx").value, tx: $("channel-tx").value,
            mode: Number($("channel-mode").value), colorCode: Number($("channel-color").value), timeslot: Number($("channel-slot").value),
            rxOnly: $("channel-rxonly").checked
          });
          renderChannels();
        });
      });
    }
    planning = R.mountPlanningUI({
      page, model, action, download, saveFile: saveLocalFile, log, onStaged: () => renderLoadable?.(),
      cat: page === "quansheng" ? {
        connector: () => {
          R.assert(!factoryControls?.pending(), "Completa la recuperación de fábrica antes de iniciar CAT.");
          R.assert(!live, "Pausa el visor LCD antes de iniciar el seguimiento CAT; comparten el puerto.");
          R.assert($("cat-firmware-confirmed").checked, "Confirma la imagen Satélites CAT v1 en el panel CAT antes de seguir el pase.");
          R.assert(connector?.connected && !connector.transport.error && !connector.busy,
            "Conecta primero la radio con firmware Bricohams CAT y habilita SAT RX con 8.");
          return connector;
        },
        setTracking(value) { catTracking = value; state(); },
        error: fail
      } : null,
      templates: () => image ? page === "quansheng" ? R.readQuanshengChannels(image).filter(channel => channel.mode === 0) : R.readChannels(image) : [],
      importChannels(channels, template, options = {}) {
        R.assert(image, page === "quansheng" ? "Abre o lee primero una configuración Quansheng F4HWN v6-v8." : "Abre o lee primero un codeplug estándar OpenGD77 de 128 KiB.");
        const grouped = page === "quansheng" ? R.groupQuanshengChannels(image, channels, options.groupBy || "none", options.scanList ?? 25) : { channels, groups: [] };
        const result = page === "quansheng" ? R.appendQuanshengChannels(image, grouped.channels, template, options) : R.appendChannels(image, channels, template);
        const decoded = page === "quansheng" ? R.readQuanshengChannels(result.image) : R.readChannels(result.image);
        for (const entry of channels) {
          const storedName = entry.name.slice(0, page === "quansheng" ? 10 : 16);
          R.assert(decoded.some(channel => channel.name === storedName && channel.rx === entry.rx &&
            channel.tx === entry.tx && channel.mode === entry.mode && channel.rxOnly),
          `El parser no puede volver a leer el canal ${entry.name}; se conserva el archivo anterior.`);
        }
        image = result.image;
        renderCodeplug();
        return { ...result, verified: channels.length, groups: grouped.groups };
      },
      importContacts(contacts) {
        R.assert(page === "opengd77" && image, "Abre o lee primero un codeplug estándar OpenGD77 de 128 KiB.");
        const result = R.appendContacts(image, contacts);
        image = result.image;
        renderCodeplug();
        return result;
      },
      importSatellites(satellites) {
        R.assert(page === "opengd77" && image, "Abre o lee primero un codeplug estándar OpenGD77 de 128 KiB.");
        const result = R.writeSatellites(image, satellites);
        image = result.image;
        renderCodeplug();
        return { ...result, satellites: R.readSatellites(image) };
      },
      readSatellites() {
        R.assert(page === "opengd77" && image, "Abre o lee primero un codeplug estándar OpenGD77 de 128 KiB.");
        return R.readSatellites(image);
      }
    });
    const countryContainer = page === "quansheng" ? $("qs-country-templates") : document.createElement("section");
    if (page !== "quansheng") {
      countryContainer.className = "panel";
      $("planning-panel").before(countryContainer);
    }
    countryTemplates = R.mountCountryTemplates({
      container: countryContainer, action, download, nativeProfile: page === "quansheng" ? "uvk5v3" : "opengd77",
      addChannels(channels) {
        return planning.addTemplateChannels(channels);
      },
      // Only the Bricohams Satellite image answers 0x7B30; other firmwares fail with a clear error.
      loadPasses: page === "quansheng" ? passes => {
        R.assert(connector?.connected && connector.info, "Conecta primero la radio con la imagen Bricohams Satélites.");
        return connector.writeSatellitePasses(passes);
      } : undefined
    });
    const useImage = (data, edition) => {
      if (data && page === "quansheng") R.inspectQuanshengSlotImage(data);
      if (page === "quansheng") setSlotImage(data, edition, edition);
      else slotImage = data;
      $("slot-file").value = "";
      $("slot-name").value = edition;
      log(data ? "Imagen preparada para slot; no se ha modificado la radio." : "Modelo cambiado: imagen de slot eliminada de la selección.");
      state();
    };
    R.mountFirmwareCatalog({ page, model, action, download, log, useImage })
      .catch(error => log(`ERROR: catálogo de firmware no disponible: ${error.message}`));
    R.mountCustomFirmware?.({ page, action, log, useImage });
    if (page === "quansheng") R.mountPrecompiledApps({ model, action, log, useApp, download })
      .catch(error => {
        $("precompiled-app-info").textContent = `ERROR: ${error.message}`;
        log(`ERROR: catálogo apps: ${error.message}`);
      });
    if (page === "quansheng") R.mountQuanshengTools({
      action, download, log, getConnector: () => connector, getPermit: () => permit
    });
    if (page === "quansheng") factoryControls = R.mountFactoryRestore({
      model, action, log, getConnector: () => connector, getPermit: () => permit,
      getInternalPermit: () => permit || partialPermit,
      onProgress: ({ value, message }) => { $("radio-progress").value = value; status.textContent = message; }
    });
    if (page === "quansheng") R.mountPrecompiledCatalog({ model, action, log, useImage, download })
      .catch(error => {
        $("precompiled-info").textContent = `ERROR: ${error.message}`;
        log(`ERROR: catálogo precompilado: ${error.message}`);
      });
    async function connectRadio(withBackup) {
      R.assert(model.value !== "TK-11", "El TK-11 se gestiona en su panel propio, sin firmware.");
      permit = null;
      partialPermit = null;
      originalConfiguration = null;
      if (withBackup) await stored();
      connector = page === "quansheng" ? new R.QuanshengConnector() : new R.GD77Connector(model.value);
      const activeConnector = connector;
      connector.onProgress = ({ value, message }) => {
        $("radio-progress").value = value;
        status.textContent = `${message} (${Math.round(value * 100)}%)`;
        if (slotOperation) showSlotStatus(message, value);
      };
      connector.transport.onDisconnect = error => {
        if (connector !== activeConnector) return;
        R.revokeBackup(connector);
        permit = null;
        partialPermit = null;
        connector.connected = false;
        $("backup-status").textContent = "Conexión perdida: permiso de escritura revocado. Se requiere nuevo respaldo.";
        fail(error);
        state();
      };
      const info = await connector.connect(model.value);
      log(`Radio: ${info.model}; firmware: ${info.firmware}.`);
      if ($("radio-detected")) $("radio-detected").textContent = `Radio detectada: ${info.model} · firmware ${info.firmware}`;
      if (page === "quansheng") {
        await connector.probeFlashRead().catch(() => "unknown");
        rfRows = [];
        $("qs-rf-body").replaceChildren();
        $("qs-rf-export").disabled = true;
        $("qs-rf-status").textContent = "Nueva conexión: esperando registros de esta radio.";
        $("qs-rf-body").dispatchEvent(new Event("rf-rows-updated"));
      }
      if (page === "opengd77") {
        $("gd77-capabilities").replaceChildren(...connector.capabilities().map(item => {
          const row = document.createElement("tr");
          for (const value of [item.label, item.supported ? "Soportado" : "No soportado", item.reason || "-"]) {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.append(cell);
          }
          return row;
        }));
        $("gd77-live-status").textContent = `${info.model} conectado. ${connector.capabilities().filter(item => item.supported).length} funciones disponibles por USB.`;
      }
      if (!withBackup) {
        $("backup-status").textContent = "Sesión solo lectura / CAT: sin respaldo ni permiso de escritura persistente.";
        log("Conexión solo lectura / CAT. No se ha creado respaldo; escrituras persistentes bloqueadas.");
        autoLivePending = page === "quansheng";
        return;
      }
      if (withBackup && pro.checked && $("pro-skip-backup")?.checked && page === "quansheng") {
        if (root.prompt("MODO PRO: vas a poder escribir SIN copia de seguridad. Si la escritura falla no habrá forma de recuperar la radio. Escribe ESCRIBIR SIN COPIA para continuar.") !== "ESCRIBIR SIN COPIA") {
          $("pro-skip-backup").checked = false;
          throw new Error("Omisión de la copia cancelada. Vuelve a conectar para crear el respaldo automático.");
        }
        permit = R.issueUncheckedPermit(connector, "ESCRIBIR SIN COPIA");
        $("backup-status").textContent = "PRO: SIN copia de seguridad. Escritura habilitada solo en esta sesión; se mantienen CRC, verificación y protección de Main.";
        log("Modo PRO: copia de seguridad omitida por decisión expresa del usuario.");
        originalConfiguration = await connector.readConfiguration();
        image = originalConfiguration ? originalConfiguration.slice() : null;
        if (image) renderCodeplug();
        autoLivePending = true;
        return;
      }
      await createBackup();
    }
    async function createBackup() {
      backupRetry = false;
      try { await runBackup(); }
      catch (error) {
        // The radio stays connected and identified; writes stay locked until a full backup completes.
        backupRetry = Boolean(error.recoverable && connector?.connected && !connector.transport.error);
        if (backupRetry) $("backup-status").textContent = "Escrituras bloqueadas: copia incompleta. Pulsa Reintentar copia; la radio sigue conectada.";
        throw error;
      }
    }
    async function runBackup() {
      if (navigator.storage?.persist) {
        const persistent = await navigator.storage.persist();
        log(persistent ? "Almacenamiento persistente concedido." : "Persistencia no garantizada por el navegador: exporta las copias.");
      }
      const result = await new R.BackupManager(store).create(connector, record => {
        $("backup-status").textContent = `${record.status}: ${record.files.map(file => file.name).join(", ") || "iniciando"} ${record.scope}`;
      });
      log(result.record.scope);
      const fullStm32 = result.record.files.some(file => file.name === "manifest") && result.record.files.some(file => file.name === "mcu-rom");
      if (fullStm32 && result.record.status === "complete") {
        download(`radio-backup-${result.record.id}.zip`, await R.gd77BackupZip(result.record.files), "application/zip");
      } else {
        download(`radio-backup-${result.record.id}.rwb.json`, await R.exportBackup(result.record), "application/json");
      }
      permit = result.permit;
      partialPermit = result.partialPermit || null;
      if (partialPermit) log(R.QUANSHENG_FLASH_UNSUPPORTED_TEXT);
      log("Exportación automática solicitada al navegador. Comprueba Descargas; el historial permite repetirla.");
      if (page === "quansheng") {
        image = result.record.files.find(file => file.name === "configuration")?.bytes.slice() || await connector.readConfiguration();
        if (image) {
          originalConfiguration = image.slice();
          renderCodeplug();
        }
      } else {
        image = result.record.files.find(file => file.name === "codeplug")?.bytes.slice() || null;
        if (image) {
          renderCodeplug();
          log("Codeplug de la copia parcial abierto para edición offline. Firmware original no respaldado: operaciones adicionales de radio bloqueadas.");
        }
      }
      await history();
      autoLivePending = page === "quansheng";
    }
    attach("radio-connect", "Conectar y crear respaldo automático", () => connectRadio(true));
    if ($("gd77-connect-live")) attach("gd77-connect-live", "Conectar OpenGD77 solo lectura / en vivo", () => connectRadio(false));
    if ($("gd77-full-backup")) attach("gd77-full-backup", "Backup completo UV390/UV380", () => connectRadio(true));
    if ($("qs-connect-readonly")) attach("qs-connect-readonly", "Conectar Quansheng solo lectura / CAT", () => connectRadio(false));
    attach("radio-disconnect", "Desconectar", async () => {
      permit = null;
      partialPermit = null;
      backupRetry = false;
      R.revokeBackup(connector);
      await connector.disconnect();
      connector = null;
      $("backup-status").textContent = "Escrituras bloqueadas: nueva sesión requiere nuevo respaldo.";
    });
    if ($("backup-retry")) attach("backup-retry", "Reintentar copia", async () => {
      R.assert(backupRetry && connector?.connected, "No hay una copia pendiente que reintentar.");
      await createBackup();
    });
    attach("refresh-backups", "Consultar historial local", history);
    model.addEventListener("change", state);
    confirmation.addEventListener("change", state);
    pro.addEventListener("change", () => {
      log(pro.checked ? "Modo PRO activo para esta sesión: sin confirmaciones repetitivas; protecciones de escritura intactas." : "Modo normal: confirmaciones activas.");
      state();
    });
    root.addEventListener("beforeunload", event => {
      if (busy || connector && !pro.checked) {
        event.preventDefault();
        event.returnValue = "";
      }
    });
    document.querySelectorAll('a[href$=".html"]').forEach(link => link.addEventListener("click", event => {
      if (busy || connector) {
        event.preventDefault();
        status.textContent = busy ? "No navegues durante una operación." : "Desconecta la radio antes de cambiar de página.";
      }
    }));
    if (!root.isSecureContext) status.textContent = "Se requiere localhost o HTTPS para los conectores.";
    else status.textContent = "Sin conexión. Al conectar comenzará el respaldo automático.";
    state();
  }
  Object.assign(R, { mountRadioUI, slotRowModel, slotCatalogEntries });
})(globalThis);
