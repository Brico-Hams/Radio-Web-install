(function (root) {
  "use strict";
  // Page logic for ferrite.html. Pure helpers are exported for tests; mountFerriteUI() wires the DOM (browser only).
  const R = root.RadioWorkspace = root.RadioWorkspace || {};
  const req = name => (typeof module !== "undefined" ? require("./" + name + ".js") : R[{ "ferrite-hash": "FerriteHash", "ferrite-fpkg": "FerriteFpkg", "ferrite-link": "FerriteLink", "ferrite-aprs": "FerriteAprs", "ferrite-remote": "FerriteRemote", "ferrite-foxhunt": "FerriteFoxHunt" }[name]]);

  function parseMHz(text) {
    const t = String(text).trim().replace(",", ".");
    if (!/^\d{1,4}(\.\d{1,5})?$/.test(t)) return null;
    const hz = Math.round(Number(t) * 1e6);
    return hz % 10 === 0 ? hz : null;
  }
  const formatMHz = hz => (hz / 1e6).toFixed(5);
  function parseHexKey(text, min = 16) {
    const t = String(text).trim();
    if (t.length < min * 2 || t.length > 128 || !/^[0-9a-fA-F]+$/.test(t) || t.length % 2) return null;
    return req("ferrite-hash").fromHex(t);
  }
  function identityFromForm(v) {
    const n = x => (x === "" || x === null || x === undefined ? NaN : Number(x));
    const id = { model: String(v.model || "").trim(), hwRev: n(v.hwRev), sdkAbi: n(v.abi), apiLevel: n(v.api), granted: n(v.granted), maxState: n(v.maxState), maxPayload: n(v.maxPayload) };
    return id;
  }
  const hexToUid = text => (String(text).toUpperCase().replace(/[^0-9A-F]/g, "").match(/../g) || []).join(":");

  const api = { parseMHz, formatMHz, parseHexKey, identityFromForm, hexToUid };
  Object.assign(R, { FerriteUI: api });
  if (typeof module !== "undefined") module.exports = api;

  function mountFerriteUI() {
    const doc = root.document;
    if (!doc.getElementById("fx-link")) return;
    const $ = id => doc.getElementById(id);
    const L = R.FerriteLink, A = R.FerriteAprs, F = R.FerriteFpkg, X = R.FerriteRemote, Fox = R.FerriteFoxHunt, H = R.FerriteHash;
    const set = (id, text) => { $(id).textContent = text; };
    const fail = (id, e) => set(id, "Error: " + (e && e.message ? e.message : String(e)));
    const store = (key, value) => { try { root.localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ } };
    const load = key => { try { return JSON.parse(root.localStorage.getItem(key)); } catch { return null; } };

    // ---- Link
    let client = null, channels = [], contacts = [], identity = null;
    const writable = () => client && identity && identity.authorised && L.checkProfile(identity).ok;
    function refreshLinkButtons() {
      const on = !!client, w = writable();
      for (const id of ["fx-read-channels", "fx-read-contacts", "fx-clock-read", "fx-aprs-poll", "fx-ctl-read"]) $(id).disabled = !on || !identity || !identity.authorised;
      for (const id of ["fx-ch-write", "fx-ct-save", "fx-clock-set", "fx-aprs-send", "fx-ctl-set", "fx-ctl-go"]) $(id).disabled = !w;
      $("fx-pin-row").hidden = !on || !identity || identity.authorised;
      $("fx-snapshot").disabled = !channels.length;
    }
    async function bleTransport() {
      if (!root.navigator || !root.navigator.bluetooth) throw new Error("Este navegador no ofrece Web Bluetooth.");
      const dev = await root.navigator.bluetooth.requestDevice({ filters: [{ name: "walkie-talkie" }, { services: [0xffe0] }], optionalServices: [0xffe0] });
      const server = await dev.gatt.connect();
      const ch = await (await server.getPrimaryService(0xffe0)).getCharacteristic(0xffe1);
      const splitter = new L.FrameSplitter();
      let cb = () => {};
      ch.addEventListener("characteristicvaluechanged", e => {
        const v = e.target.value;
        for (const f of splitter.push(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))) cb(f);
      });
      await ch.startNotifications();
      dev.addEventListener("gattserverdisconnected", () => { client = null; set("fx-link-status", "Desconectado."); battery(null); refreshLinkButtons(); });
      return {
        onFrame(f) { cb = f; },
        // the radio's Bluetooth module runs at 9600 baud and drops what comes faster
        async send(frame) { for (let i = 0; i < frame.length; i += 20) { await ch.writeValueWithoutResponse(frame.slice(i, i + 20)); await new Promise(r => root.setTimeout(r, 25)); } },
        close() { dev.gatt.disconnect(); }
      };
    }
    /** Optional: a radio that does not answer it (older firmware) just shows no battery. */
    const battery = b => { set("fx-battery", b ? `${b.percent} % (${b.volts.toFixed(2)} V)` : ""); $("fx-battery-row").hidden = !b; $("fx-battery-low").hidden = !b || !b.low; };
    async function showBattery() {
      const asked = client;
      if (!asked || !identity || !identity.authorised) { battery(null); return; }
      let b = null;
      try { b = await asked.readBattery(); } catch { /* shown as unknown */ }
      if (client === asked) battery(b);
    }
    root.setInterval(showBattery, 60000);
    function showIdentity() {
      void showBattery();
      const p = L.checkProfile(identity);
      set("fx-link-status", !identity.authorised ? "Conectado. Escribe el PIN de la radio para continuar."
        : p.ok ? `Conectado: Ferrite ${identity.firmware} (protocolo ${identity.protocol}).` : `Conectado, pero ${p.reason}`);
      refreshLinkButtons();
    }
    $("fx-connect").addEventListener("click", async () => {
      let transport = null;
      try {
        set("fx-link-status", "Conectando..."); battery(null);
        identity = null;
        // Another radio may answer now: a channel is only written over the record read from this one.
        channels = []; contacts = []; renderChannels(); $("fx-contacts").replaceChildren();
        transport = await bleTransport();
        client = new L.LinkClient(transport, { timeoutMs: 8000 });
        identity = await client.hello();
        showIdentity();
      } catch (e) { client = null; if (transport) transport.close(); fail("fx-link-status", e); refreshLinkButtons(); }
    });
    $("fx-pin-send").addEventListener("click", async () => {
      const pin = $("fx-pin").value;
      $("fx-pin").value = "";
      try { identity = await client.authenticate(pin); showIdentity(); } catch (e) { fail("fx-link-status", e); }
    });
    // ---- Control of the radio's slots (frequency, mode, channel). There is no PTT here on purpose.
    const slotText = s => `${"ABC"[s.slot]}: ${formatMHz(s.rxHz)} MHz ${s.mode}${s.channel === null ? ", VFO" : ", canal " + (s.channel + 1)}${s.scanning ? ", escaneando" : ""}`;
    const control = fn => async () => {
      try {
        const s = await fn(Number($("fx-ctl-slot").value));
        $("fx-ctl-mhz").value = formatMHz(s.rxHz);
        if (s.mode in L.MODES) $("fx-ctl-mode").value = s.mode;
        set("fx-ctl-status", slotText(s));
      } catch (e) { fail("fx-ctl-status", e); }
    };
    $("fx-ctl-read").addEventListener("click", control(slot => client.readSlot(slot)));
    $("fx-ctl-set").addEventListener("click", control(slot => {
      const rxHz = parseMHz($("fx-ctl-mhz").value);
      if (rxHz === null) throw new Error("Frecuencia no válida.");
      return client.tuneSlot(slot, { rxHz, mode: $("fx-ctl-mode").value });
    }));
    $("fx-ctl-go").addEventListener("click", control(slot => {
      const text = $("fx-ctl-channel").value.trim();
      if (!/^\d{1,4}$/.test(text) || Number(text) < 1 || Number(text) > 4000) throw new Error("Numero de canal no valido.");
      return client.tuneChannel(slot, Number(text) - 1);
    }));
    function renderChannels() {
      const body = $("fx-channels").tBodies[0];
      body.replaceChildren(...channels.map(c => { const tr = doc.createElement("tr"); for (const t of [String(c.index + 1), c.name, formatMHz(c.rxHz)]) { const td = doc.createElement("td"); td.textContent = t; tr.append(td); } tr.addEventListener("click", () => { $("fx-ch-index").value = c.index + 1; $("fx-ch-name").value = c.name; $("fx-ch-rx").value = formatMHz(c.rxHz); }); return tr; }));
    }
    $("fx-read-channels").addEventListener("click", async () => {
      try {
        set("fx-link-status", "Leyendo canales...");
        channels = (await client.readAll(L.WHAT.CHANNEL, { onProgress: (d, t) => set("fx-link-status", `Leyendo canales: ${d} de ${t}...`) })).map(r => L.decodeChannel(r.index, r.raw));
        renderChannels(); set("fx-link-status", `${channels.length} canales leidos.`);
      } catch (e) { fail("fx-link-status", e); }
      refreshLinkButtons();
    });
    $("fx-ch-write").addEventListener("click", async () => {
      try {
        const index = Number($("fx-ch-index").value) - 1, old = channels.find(c => c.index === index);
        if (!old) throw new Error("Lee y elige un canal existente.");
        const rxHz = parseMHz($("fx-ch-rx").value);
        if (rxHz === null) throw new Error("Frecuencia no válida.");
        const raw = L.editChannel(H.fromHex(old.native), { name: $("fx-ch-name").value, rxHz });
        if (!root.confirm(`Canal ${index + 1}: ${old.name} ${formatMHz(old.rxHz)} -> ${$("fx-ch-name").value} ${formatMHz(rxHz)} MHz. Escribir?`)) return;
        const res = await client.writeChannels([{ index, raw }]);
        if (!res.ok) throw new Error(`${res.error} Aplicados: ${res.applied.map(i => i + 1).join(",") || "ninguno"}. Fallo en ${res.failed + 1}.`);
        Object.assign(old, L.decodeChannel(index, raw)); renderChannels();
        set("fx-link-status", "Canal escrito y verificado por lectura.");
      } catch (e) { fail("fx-link-status", e); }
    });
    $("fx-read-contacts").addEventListener("click", async () => {
      try {
        contacts = (await client.readAll(L.WHAT.CONTACT)).map(r => L.decodeContact(r.raw));
        $("fx-contacts").replaceChildren(...contacts.map(c => { const li = doc.createElement("li"); li.textContent = `${c.callsign} ${c.name}`; return li; }));
        set("fx-link-status", `${contacts.length} contactos leidos.`);
      } catch (e) { fail("fx-link-status", e); }
    });
    $("fx-ct-save").addEventListener("click", async () => {
      try {
        if (!root.confirm(`Guardar contacto ${$("fx-ct-call").value.toUpperCase()}?`)) return;
        const c = await client.saveContact($("fx-ct-call").value, $("fx-ct-name").value);
        set("fx-link-status", `Contacto ${c.callsign} guardado y confirmado.`);
      } catch (e) { fail("fx-link-status", e); }
    });
    $("fx-snapshot").addEventListener("click", () => {
      const snap = L.exportSnapshot({ identity, channels, contacts });
      const url = root.URL.createObjectURL(new root.Blob([JSON.stringify(snap, null, 1)], { type: "application/json" }));
      const a = doc.createElement("a"); a.href = url; a.download = "ferrite-rt950-copia.json"; a.click(); root.URL.revokeObjectURL(url);
    });
    const clockText = c => `Hora del radio: ${new Date(c.utc * 1000).toISOString()} (origen: ${c.source}).`;
    $("fx-clock-read").addEventListener("click", async () => { try { set("fx-clock-status", clockText(await client.readClock())); } catch (e) { fail("fx-clock-status", e); } });
    $("fx-clock-set").addEventListener("click", async () => {
      try { if (root.confirm("Poner la hora UTC de este equipo en el radio?")) set("fx-clock-status", clockText(await client.syncClockNow())); } catch (e) { fail("fx-clock-status", e); }
    });

    // ---- Packages (preflight only)
    let pkgBytes = null, lastValidation = null;
    $("fx-pkg-file").addEventListener("change", async e => {
      const f = e.target.files[0];
      pkgBytes = null;
      if (!f) return;
      if (f.size > F.MAX_PACKAGE) { set("fx-pkg-result", "Rechazado: TooLarge"); return; }
      pkgBytes = new Uint8Array(await f.arrayBuffer());
    });
    $("fx-pkg-check").addEventListener("click", () => {
      lastValidation = null;
      try {
        if (!pkgBytes) throw new Error("Elige un archivo .fpkg.");
        const key = parseHexKey($("fx-pk").value, 32);
        if (!key) throw new Error("Clave publica de confianza no valida (64 hex).");
        const id = identityFromForm({ model: $("fx-id-model").value, hwRev: $("fx-id-hw").value, abi: $("fx-id-abi").value, api: $("fx-id-api").value, granted: $("fx-id-perm").value, maxState: $("fx-id-state").value, maxPayload: $("fx-id-payload").value });
        const inst = new F.PackageInstaller(id, [F.trustedKey(key)], new F.InstallState(load("bricohams.ferrite.installed") || undefined));
        const v = inst.preflight(pkgBytes);
        lastValidation = v;
        set("fx-pkg-result", `Valido: ${v.manifest.appId} ${v.manifest.version.join(".")} (codigo ${v.manifest.versionCode}), permisos: ${F.permissionNames(v.manifest.permissions).join(", ") || "ninguno"}. Instalacion real bloqueada.`);
      } catch (e) { set("fx-pkg-result", "Rechazado: " + (e.message || e)); }
    });
    fetch("ferrite-catalog.json", { cache: "no-store" }).then(r => (r.ok ? r.text() : Promise.reject(new Error("sin catalogo")))).then(text => {
      const cat = F.parseCatalog(text);
      $("fx-catalog").replaceChildren(...(cat.apps.length ? cat.apps.map(a => { const li = doc.createElement("li"); li.textContent = `${a.name} ${a.version} (${a.appId}) - ${a.description}`; return li; })
        : [Object.assign(doc.createElement("li"), { textContent: "Catalogo vacio: aun no hay paquetes firmados publicados." })]));
    }).catch(() => { $("fx-catalog").replaceChildren(Object.assign(doc.createElement("li"), { textContent: "Catalogo no disponible." })); });

    // ---- APRS
    let book;
    try { book = A.ChatBook.fromJSON(load("bricohams.ferrite.chat")); } catch { book = new A.ChatBook(); }
    // Only a press of Enviar in this session transmits, never what an earlier one left waiting.
    for (const i of book.items) if (i.dir === "out" && i.state === A.STATE.QUEUED) { i.state = A.STATE.FAILED; i.lastError = "no enviado en la sesion anterior"; }
    const sender = { send: payload => client.ok(L.OP.MSG_SEND, payload) };
    function renderChat() {
      $("fx-aprs-list").replaceChildren(...book.items.slice(-50).map(i => { const li = doc.createElement("li"); li.textContent = `${i.dir === "out" ? "->" : "<-"} ${i.peer}: ${i.text} [${i.state}${i.lastError ? ": " + i.lastError : ""}]`; return li; }));
      store("bricohams.ferrite.chat", book.toJSON());
    }
    const updatePreview = () => {
      const t = $("fx-aprs-text").value;
      set("fx-aprs-count", `${t.length}/${A.MAX_TEXT}`);
      try { set("fx-aprs-preview", "En el aire: " + A.previewInfoField($("fx-aprs-to").value, t, book.nextId)); } catch (e) { set("fx-aprs-preview", e.message); }
    };
    $("fx-aprs-text").addEventListener("input", updatePreview); $("fx-aprs-to").addEventListener("input", updatePreview);
    $("fx-aprs-send").addEventListener("click", async () => {
      try { book.queue($("fx-aprs-to").value, $("fx-aprs-text").value); $("fx-aprs-text").value = ""; await book.pump(sender); } catch (e) { fail("fx-aprs-preview", e); }
      renderChat();
    });
    $("fx-aprs-poll").addEventListener("click", async () => {
      try {
        const data = await client.ok(L.OP.MSGS, Uint8Array.of(0, 0));
        for (const r of A.parseTray(data.subarray(2)).reverse()) // the first two bytes are the count; the radio lists the newest first
          if (r.incoming) book.receiveOnce(r.who, r.text, r.ageS);
          else book.applyRadioState(r.who, r.text, Object.keys(A.RADIO_STATE).find(k => A.RADIO_STATE[k] === r.state), r.ageS);
        if (writable()) await book.pump(sender);
      } catch (e) { fail("fx-aprs-preview", e); }
      renderChat();
    });
    root.setInterval(() => { if (writable()) book.pump(sender).then(renderChat); }, 5000);
    renderChat(); updatePreview();

    // ---- Remote station (WebSocket gateway to the broker; the browser cannot open raw TCP)
    let session = null, panel = null;
    function wsTransport(url) {
      return new Promise((resolve, reject) => {
        const u = new URL(url);
        if (!["ws:", "wss:"].includes(u.protocol) || !X.isOverlayHost(u.hostname)) return reject(new Error("Solo direcciones de la red privada (Tailscale/onion) o locales."));
        const ws = new root.WebSocket(url), q = [], waiters = [];
        const push = v => { const w = waiters.shift(); if (w) w(v); else q.push(v); };
        ws.onmessage = m => { try { const o = JSON.parse(m.data); if (o && typeof o === "object") push(o); } catch { /* ignore malformed */ } };
        ws.onclose = () => push(null);
        ws.onerror = () => reject(new Error("No se pudo abrir la pasarela."));
        ws.onopen = () => resolve({
          send: async f => ws.send(JSON.stringify(f)),
          recv: ms => new Promise(res => { if (q.length) return res(q.shift()); const t = setTimeout(() => res(null), ms); waiters.push(v => { clearTimeout(t); res(v); }); }),
          close: () => ws.close()
        });
      });
    }
    function renderControls() {
      $("fx-rm-controls").replaceChildren(...panel.controls().map(c => {
        const b = doc.createElement("button"); b.type = "button"; b.className = "button secondary"; b.textContent = c.op + (c.tx ? " (TX)" : ""); b.disabled = !c.enabled; b.title = c.reason;
        b.addEventListener("click", async () => {
          try {
            const args = c.op === "rig.set_freq" ? { hz: parseMHz(root.prompt("MHz")) } : c.op === "rig.set_mode" ? { mode: root.prompt("Modo") } : c.op === "rotor.set_az" ? { az: Number(root.prompt("Azimut")) } : c.op === "rig.ptt" ? { on: false } : {};
            if (!root.confirm(`Ejecutar ${c.op} ${JSON.stringify(args)}?`)) return;
            await panel.control(c.op, args, { confirmed: true });
            await refreshRemote();
          } catch (e) { fail("fx-rm-status", e); }
        });
        return b;
      }));
    }
    async function refreshRemote() { const st = await panel.refresh(); $("fx-rm-state").textContent = JSON.stringify(st, null, 1); renderControls(); }
    $("fx-rm-connect").addEventListener("click", async () => {
      try {
        const key = parseHexKey($("fx-rm-key").value);
        if (!key) throw new Error("Clave de cliente no valida.");
        set("fx-rm-status", "Conectando...");
        session = new X.RemoteSession(await wsTransport($("fx-rm-url").value.trim()), { clientId: $("fx-rm-client").value.trim(), clientKey: key });
        const info = await session.handshake();
        $("fx-rm-key").value = "";
        panel = new X.StationPanel(session);
        set("fx-rm-status", `Agente autenticado. Rol: ${info.role}. Leyendo estado...`);
        $("fx-rm-close").disabled = false;
        await refreshRemote();
        set("fx-rm-status", `Rol: ${info.role}. Estado leido; controles segun rol.`);
      } catch (e) { fail("fx-rm-status", e); }
    });
    $("fx-rm-close").addEventListener("click", async () => { if (session) await session.bye(); session = null; $("fx-rm-close").disabled = true; set("fx-rm-status", "Desconectado."); $("fx-rm-controls").replaceChildren(); });

    // ---- Fox Hunt
    let node = load("bricohams.ferrite.fox.node");
    if (!node || !/^[0-9A-F]{12}$/.test(node.nodeId) || !/^[0-9a-f]{64}$/.test(node.key || "")) {
      const n = Fox.newNode(); node = { nodeId: n.nodeId, key: H.toHex(n.key) }; store("bricohams.ferrite.fox.node", node);
    }
    const foxNode = { nodeId: node.nodeId, key: H.fromHex(node.key) };
    const queue = new Fox.FoxQueue();
    const seq = new Fox.SeqAllocator({ get: () => Number(load("bricohams.ferrite.fox.seq") || 0), set: n => store("bricohams.ferrite.fox.seq", n) });
    const engine = new Fox.FoxEngine({ node: foxNode, queue, seq });
    set("fx-fox-node", `Nodo: ${node.nodeId} (propio; el servidor debe tener su clave para aceptar eventos).`);
    const foxStatus = () => set("fx-fox-status", `Cola: ${queue.pending} pendientes, ${queue.parked} aparcados.`);
    $("fx-fox-game").addEventListener("click", () => { try { engine.setGame($("fx-fox-player").value.trim(), $("fx-fox-fox").value.trim()); set("fx-fox-status", "Partida aplicada. " + $("fx-fox-status").textContent); } catch (e) { fail("fx-fox-status", e); } });
    $("fx-fox-tag").addEventListener("click", () => {
      try { const r = engine.tag($("fx-fox-uid").value); foxStatus(); if (!r) set("fx-fox-status", "Etiqueta repetida: ignorada (5 s)."); } catch (e) { fail("fx-fox-status", e); }
    });
    $("fx-fox-sync").addEventListener("click", async () => {
      try { const s = new Fox.FoxSyncer(queue, $("fx-fox-url").value.trim(), (u, i) => root.fetch(u, i)); const r = await s.pump(); foxStatus(); set("fx-fox-status", `Enviados ${r.sent}, fallos ${r.failed}, rechazados ${r.rejected}. ` + $("fx-fox-status").textContent); } catch (e) { fail("fx-fox-status", e); }
    });
    if ("NDEFReader" in root) {
      $("fx-fox-nfc").hidden = false;
      $("fx-fox-nfc").addEventListener("click", async () => {
        try { const r = new root.NDEFReader(); await r.scan(); r.onreading = e => { $("fx-fox-uid").value = hexToUid(e.serialNumber.replace(/:/g, "")); }; set("fx-fox-status", "Acerca la etiqueta..."); } catch (e) { fail("fx-fox-status", e); }
      });
    }
    refreshLinkButtons();
    if (R.mountFerriteBackupUI) R.mountFerriteBackupUI();
    if (R.mountFerriteSstv) R.mountFerriteSstv();
  }
  R.mountFerriteUI = mountFerriteUI;
})(globalThis);
