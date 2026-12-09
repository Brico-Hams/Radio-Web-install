"use strict";
// Local administration page (phase 1, task 6). Talks only to the admin server of this PC. Shows no radio control.
(() => {
  const $ = id => document.getElementById(id);
  let csrf = "";
  let inviteTimer;

  function clearInvite() {
    clearTimeout(inviteTimer);
    $("invite-qr").removeAttribute("src");
    $("invite-link").textContent = "";
    $("invite-result").hidden = true;
  }
  let editingRadio = false;
  let radioProfiles = [];

  // Fixed Spanish texts (translated by ui-i18n.js); the server's own messages are never shown.
  const ERRORS = {
    PIN_INVALID: "El PIN tiene de 8 a 64 caracteres.",
    PIN_EXISTS: "Ya existe un PIN de administrador.",
    PIN_WRONG: "PIN incorrecto.",
    RECEIVE_ONLY: "Esta versión solo permite escuchar y controlar, nunca transmitir.",
    PIN_LOCKED: "Demasiados PIN incorrectos: espera 15 minutos.",
    PASSWORD_WEAK: "La contraseña de la copia necesita al menos 12 caracteres.",
    AGENT_STOPPED: "Arranca el agente para crear invitaciones o confirmar altas.",
    ADMIN_SESSION: "La sesión ha caducado. Vuelve a entrar.",
    NUMBER_MISMATCH: "El número no coincide. El alta se ha cancelado.",
    V2_FILES_EXIST: "El modo multioperador ya está activo.",
    AGENT_RUNNING: "Detén el agente antes de seguir.",
    STOP_INVALID: "La petición de detener la estación no es válida.",
    STOP_UNAVAILABLE: "Esta versión no puede detener la estación desde la página.",
    RADIO_CONFIG_UNAVAILABLE: "La configuraci\u00f3n de radios requiere el modo multioperador.",
    RADIO_EXISTS: "Esa radio ya está registrada.",
    RADIO_INVALID: "El identificador de la radio no es válido (letras, cifras, guion y guion bajo; hasta 64).",
    STATION_NOT_FOUND: "La estación no existe.",
    LIMIT_REACHED: "La estación ha alcanzado el máximo de radios."
  };
  const GENERIC = "No se ha podido completar la acción.";

  // `detail` (a file name) is shown as it is, outside the translated sentence.
  function status(text, detail) {
    const node = $("admin-status");
    node.replaceChildren();
    if (text) node.append(el("span", text));
    if (detail) node.append(" ", el("span", detail, { translate: "no" }));
  }

  async function api(method, route, body) {
    const headers = {};
    if (method !== "GET") { headers["Content-Type"] = "application/json"; headers["X-CSRF-Token"] = csrf; }
    const response = await fetch(route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: "same-origin", cache: "no-store" });
    let json = null;
    try { json = await response.json(); } catch { /* empty */ }
    if (!response.ok) throw Object.assign(new Error(ERRORS[json?.code] || (json?.code === "RADIO_CONNECTION_INVALID" ? json.error : GENERIC)), { code: json?.code });
    return json;
  }

  function el(tag, text, attrs = {}) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  }

  function button(text, action, label) {
    const node = el("button", text, { type: "button" });
    if (label) node.setAttribute("aria-label", label);
    node.addEventListener("click", () => run(action));
    return node;
  }

  async function run(action) {
    status("");
    try { await action(); } catch (error) {
      status(error.message);
      if (error.code === "ADMIN_SESSION") await refresh();
    }
  }

  function take(id) { const value = $(id).value; $(id).value = ""; return value; }

  // Statuses shown as words, in the page language.
  const STATUS = { active: "activo", suspended: "suspendido", revoked: "anulado" };

  async function loadAccess(v2) {
    if (!v2) return;
    const access = await api("GET", "/api/admin/access");
    const operators = $("operators");
    const select = $("invite-operator");
    operators.replaceChildren();
    select.replaceChildren();
    for (const operator of access.operators.filter(item => !item.deleted)) {
      const item = el("li");
      item.append(el("span", operator.callsign, { translate: "no" }), el("span", STATUS[operator.status], { class: "admin-badge" }));
      if (operator.status === "active") {
        item.append(button("Anular", async () => { await api("POST", "/api/admin/operators/revoke", { operatorId: operator.id }); await refresh(); }));
        for (const station of access.stations) {
          const current = (operator.permissions ?? []).find(permission => permission.stationId === station.id) ?? {};
          const group = el("fieldset", undefined, { class: "admin-radio-roles" });
          group.append(el("legend", station.name || station.id));
          const roles = station.radios.map(radio => {
            const id = `role-${operator.id}-${station.id}-${radio}`;
            const selectRole = el("select", undefined, { id });
            selectRole.append(el("option", "Sin acceso", { value: "none" }),
              el("option", "Escucha", { value: "listen" }),
              el("option", "Control RX", { value: "control" }));
            if (current.listen && current.radios?.includes(radio)) {
              selectRole.value = (current.controlRadios?.includes(radio) ?? current.control) ? "control" : "listen";
            }
            const row = el("div");
            row.append(el("label", radio, { for: id, translate: "no" }), selectRole);
            group.append(row);
            return { radio, selectRole };
          });
          const save = button("Guardar permisos", async () => {
            const radios = roles.filter(({ selectRole }) => selectRole.value !== "none").map(({ radio }) => radio);
            const controlRadios = roles.filter(({ selectRole }) => selectRole.value === "control").map(({ radio }) => radio);
            const permission = { listen: radios.length > 0, control: controlRadios.length > 0, radios };
            if (permission.control && controlRadios.length !== radios.length) permission.controlRadios = controlRadios;
            await api("POST", "/api/admin/permissions", { operatorId: operator.id, stationId: station.id, permission });
            status("Permisos guardados.");
          });
          group.append(save);
          item.append(group);
        }
        select.append(el("option", operator.callsign, { value: operator.id, translate: "no" }));
      }
      operators.append(item);
    }
    const config = await api("GET", "/api/admin/radio-config");
    radioProfiles = config.profiles;
    const baudSelect = $("radio-baud");
    const baudValue = baudSelect.value;
    baudSelect.replaceChildren(el("option", "Valor del perfil", { value: "" }),
      ...config.bauds.map(baud => el("option", String(baud), { value: String(baud) })));
    baudSelect.value = baudValue;
    renderRadioModels($("radio-profile").value);
    const radios = $("radios");
    const stationSelect = $("radio-station");
    const chosen = stationSelect.value;
    radios.replaceChildren();
    stationSelect.replaceChildren();
    for (const station of access.stations) {
      for (const radioId of station.radios) {
        const connection = config.connections.find(entry => entry.id === radioId);
        const profile = radioProfiles.find(entry => entry.id === connection?.profile);
        const label = [radioId, profile && profile.maker + " " + profile.model,
          connection?.external || connection?.path || "Pendiente de configurar"].filter(Boolean).join(" / ");
        const row = el("li");
        const edit = el("button", "Configurar", { type: "button", "aria-label": "Configurar " + radioId });
        edit.addEventListener("click", () => selectRadio(station.id, radioId, connection));
        row.append(el("span", label, { translate: "no" }), edit);
        radios.append(row);
      }
      stationSelect.append(el("option", station.name, { value: station.id, translate: "no" }));
    }
    if (chosen && access.stations.some(station => station.id === chosen)) stationSelect.value = chosen;
    stationSelect.hidden = $("radio-station-label").hidden = access.stations.length < 2;
    const clients = $("clients");
    clients.replaceChildren();
    for (const client of access.clients) {
      const item = el("li");
      item.append(el("span", client.label || client.id, { translate: "no" }), el("span", STATUS[client.status], { class: "admin-badge" }));
      if (client.status === "suspended") item.append(button("Confirmar", async () => { await api("POST", "/api/admin/clients/confirm", { clientId: client.id }); await refresh(); }));
      if (client.status !== "revoked") item.append(button("Anular", async () => { await api("POST", "/api/admin/clients/revoke", { clientId: client.id }); await refresh(); }));
      clients.append(item);
    }
    renderPending((await api("GET", "/api/admin/enrollments")).pending);
  }

  // Numbers already typed survive a redraw, and the list is drawn again only when the requests change.
  let shownPending = "";
  function renderPending(entries) {
    const ids = entries.map(entry => entry.inviteId).join(",");
    const pending = $("pending");
    if (ids === shownPending && pending.childElementCount === entries.length) return;
    shownPending = ids;
    const typed = new Map([...pending.querySelectorAll("input[id^='number-']")].map(input => [input.id, input.value]));
    pending.replaceChildren();
    for (const entry of entries) {
      const item = el("li");
      const number = el("input", undefined, { type: "text", inputmode: "numeric", maxlength: "6", id: `number-${entry.inviteId}` });
      number.value = typed.get(number.id) ?? "";
      item.append(el("span", entry.label, { translate: "no" }), el("label", "Número que muestra el cliente", { for: number.id }), number,
        button("Confirmar", async () => { await api("POST", "/api/admin/enrollments/confirm", { inviteId: entry.inviteId, number: number.value }); await refresh(); }),
        button("Rechazar", async () => { await api("POST", "/api/admin/enrollments/reject", { inviteId: entry.inviteId }); await refresh(); }));
      pending.append(item);
    }
  }

  // While an invitation can still be used, new requests appear without reloading the page.
  let watching = null;
  function watchEnrolments(untilMs) {
    clearInterval(watching);
    const until = Date.now() + untilMs;
    watching = setInterval(async () => {
      if (Date.now() > until || $("admin-panel").hidden) { clearInterval(watching); watching = null; return; }
      try { renderPending((await api("GET", "/api/admin/enrollments")).pending); } catch { /* the next tick tries again */ }
    }, 3000);
  }

  async function refresh() {
    const state = await api("GET", "/api/admin/state");
    // After a reload the session cookie is still valid; its CSRF key comes back with the state.
    csrf = state.csrf ?? "";
    $("admin-setup").hidden = state.pinSet;
    $("setup-file").textContent = state.setupFile ?? "";
    $("admin-login").hidden = !state.pinSet || state.loggedIn;
    $("admin-panel").hidden = !state.loggedIn;
    $("station-stop").hidden = !(state.loggedIn && state.canStopStation);
    if (!state.loggedIn) { clearInvite(); return; }
    $("admin-activate").hidden = state.v2;
    if (!state.v2) {
      const lan = $("act-lan");
      lan.replaceChildren(...(await api("GET", "/api/admin/interfaces")).interfaces.map(name => el("option", name, { value: name, translate: "no" })));
      if (!$("act-zone").value) $("act-zone").value = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    }
    await loadAccess(state.v2);
  }

  function renderRadioModels(selected = "") {
    const maker = $("radio-maker");
    const family = $("radio-family");
    const model = $("radio-profile");
    const saved = radioProfiles.find(entry => entry.id === selected);
    const choices = values => [...new Set(values)].sort((a, b) => a.localeCompare(b, "es"));
    const options = (values, placeholder) => [el("option", placeholder, { value: "" }),
      ...choices(values).map(value => el("option", value, { value, translate: "no" }))];
    const makerValue = saved?.maker ?? maker.value;
    const familyValue = saved?.family ?? family.value;
    maker.replaceChildren(...options(radioProfiles.map(entry => entry.maker), "Todos los fabricantes"));
    maker.value = makerValue;
    const byMaker = radioProfiles.filter(entry => !maker.value || entry.maker === maker.value);
    family.replaceChildren(...options(byMaker.map(entry => entry.family), "Todas las familias"));
    if ([...family.options].some(option => option.value === familyValue)) family.value = familyValue;
    const matches = byMaker.filter(entry => !family.value || entry.family === family.value);
    model.replaceChildren(el("option", "Selecciona un modelo", { value: "" }),
      ...matches.map(entry => el("option", maker.value ? entry.model : entry.maker + " " + entry.model,
        { value: entry.id, translate: "no" })));
    model.value = selected;
    renderRadioTransport();
  }

  function renderRadioTransport() {
    const profile = radioProfiles.find(entry => entry.id === $("radio-profile").value);
    const transport = $("radio-transport");
    transport.options[0].disabled = !profile?.usb;
    transport.options[1].disabled = !profile?.bridge;
    const available = Boolean(profile?.usb || profile?.bridge);
    transport.disabled = !available;
    if (available && (!transport.value || transport.selectedOptions[0]?.disabled)) {
      transport.value = profile.usb ? "usb" : "bridge";
    }
    $("radio-usb-fields").hidden = !available || transport.value !== "usb";
    $("radio-lan-fields").hidden = !available || transport.value !== "bridge";
    $("radio-add").disabled = !available;
    $("radio-profile-info").textContent = profile ? [
      profile.source, profile.portType, profile.status,
      profile.setFrequency === false && "Sin ajuste de frecuencia declarado",
      profile.setMode === false && "Sin ajuste de modo declarado",
      !available && "Necesita un adaptador específico"
    ].filter(Boolean).join(" / ") : "";
  }

  function selectRadio(stationId, radioId, connection) {
    editingRadio = Boolean(radioId);
    $("radio-id").value = radioId;
    $("radio-id").readOnly = editingRadio;
    $("radio-new").hidden = !editingRadio;
    $("radio-station").disabled = editingRadio;
    if (stationId) $("radio-station").value = stationId;
    const profile = radioProfiles.find(entry => entry.id === (connection?.profile || radioId));
    renderRadioModels(profile?.id || "");
    $("radio-transport").value = connection?.external ? "bridge" : "usb";
    $("radio-port").value = connection?.path || "";
    $("radio-detected-port").value = "";
    const [host = "", port = ""] = (connection?.external || "").split(":");
    $("radio-host").value = host;
    $("radio-lan-port").value = port;
    $("radio-baud").value = connection?.baud || profile?.baud || "";
    $("radio-audio").value = connection?.audioInput || "";
    $("radio-iq-port").value = connection?.rtlIqPort || "";
    $("radio-spectrum-port").value = connection?.sdrangelSpectrumPort || "";
    $("radio-spectrum-offset").value = connection?.sdrangelRfOffsetHz ?? "";
    $("radio-sdrpp").checked = connection?.sdrppServer === true;
    renderRadioTransport();
    (editingRadio ? $("radio-profile") : $("radio-id")).focus();
  }

  function bind() {
    $("radio-maker").addEventListener("change", () => {
      $("radio-family").value = "";
      renderRadioModels();
    });
    $("radio-family").addEventListener("change", () => renderRadioModels());
    $("radio-detected-port").addEventListener("change", () => {
      if ($("radio-detected-port").value) $("radio-port").value = $("radio-detected-port").value;
    });
    $("radio-profile").addEventListener("change", () => {
      $("radio-baud").value = radioProfiles.find(entry => entry.id === $("radio-profile").value)?.baud || "";
      renderRadioTransport();
    });
    $("radio-transport").addEventListener("change", renderRadioTransport);
    $("radio-new").addEventListener("click", () => selectRadio("", "", null));
    $("radio-detect").addEventListener("click", () => run(async () => {
      const { ports } = await api("GET", "/api/admin/radio-ports");
      const candidates = ports.filter(port => !port.nonCat);
      $("radio-ports").replaceChildren(...candidates.map(port => el("option", port.name, { value: port.port })));
      $("radio-detected-port").replaceChildren(el("option", "Selecciona un puerto", { value: "" }),
        ...candidates.map(port => el("option", port.port + " / " + port.name, { value: port.port })));
      status(candidates.length ? "Puertos detectados. Elige el que usa CAT." : "No se detectaron puertos CAT. Puedes introducir el puerto manualmente.");
    }));
    $("setup-go").addEventListener("click", () => run(async () => { csrf = (await api("POST", "/api/admin/pin/setup", { pin: take("setup-pin"), code: take("setup-code") })).csrf; await refresh(); }));
    $("login-go").addEventListener("click", () => run(async () => { csrf = (await api("POST", "/api/admin/login", { pin: take("login-pin") })).csrf; await refresh(); }));
    $("logout").addEventListener("click", () => run(async () => { await api("POST", "/api/admin/logout"); csrf = ""; await refresh(); }));
    // In-page confirmation: some embedded browsers answer window.confirm with "Cancel" on their own.
    const askStop = open => { $("station-stop-confirm").hidden = !open; $("station-stop").hidden = open; (open ? $("station-stop-yes") : $("station-stop")).focus(); };
    $("station-stop").addEventListener("click", () => askStop(true));
    $("station-stop-no").addEventListener("click", () => askStop(false));
    $("station-stop-yes").addEventListener("click", () => run(async () => {
      await api("POST", "/api/admin/station/stop", { confirm: true });
      for (const control of document.querySelectorAll("#admin-panel button, #admin-panel input, #admin-panel select")) control.disabled = true;
      status("Estación detenida. Ya puedes cerrar esta página.");
    }));
    $("pin-go").addEventListener("click", () => run(async () => {
      await api("POST", "/api/admin/pin/change", { current: take("pin-current"), pin: take("pin-new") });
      csrf = "";
      status("PIN cambiado. Vuelve a entrar.");
      await refresh();
    }));
    $("op-add").addEventListener("click", () => run(async () => {
      const name = take("op-name");
      await api("POST", "/api/admin/operators", { callsign: take("op-callsign"), ...(name ? { name } : {}) });
      await refresh();
    }));
    $("radio-add").addEventListener("click", () => run(async () => {
      const transport = $("radio-transport").value;
      const host = $("radio-host").value.trim();
      const tcpPort = $("radio-lan-port").value;
      const endpoint = transport === "usb" ? $("radio-port").value.trim() :
        (host && tcpPort ? host + ":" + tcpPort : "");
      const baud = Number($("radio-baud").value) || undefined;
      const radioId = $("radio-id").value.trim();
      const profile = $("radio-profile").value;
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(radioId)) throw new Error(ERRORS.RADIO_INVALID);
      if (!profile || !endpoint) throw new Error("Selecciona el modelo e indica el puerto CAT.");
      await api("POST", "/api/admin/radio-config", {
        stationId: $("radio-station").value, radioId, profile, transport, endpoint,
        ...(transport === "usb" && baud !== undefined ? { baud } : {}),
        audioInput: $("radio-audio").value.trim(),
        rtlIqPort: $("radio-iq-port").value ? Number($("radio-iq-port").value) : null,
        sdrangelSpectrumPort: $("radio-spectrum-port").value ? Number($("radio-spectrum-port").value) : null,
        sdrangelRfOffsetHz: $("radio-spectrum-offset").value ? Number($("radio-spectrum-offset").value) : null,
        sdrppServer: $("radio-sdrpp").checked
      });
      selectRadio("", "", null);
      await refresh();
      status("Radio guardada. Reinicia el agente para aplicar la conexión.");
    }));
    $("invite-go").addEventListener("click", () => run(async () => {
      clearInvite();
      const { link, qr } = await api("POST", "/api/admin/invites", { operatorId: $("invite-operator").value });
      $("invite-qr").src = qr;
      $("invite-link").textContent = link;
      $("invite-result").hidden = false;
      // The secret leaves the page once the invitation has expired.
      inviteTimer = setTimeout(clearInvite, 300_000);
      watchEnrolments(300_000);
    }));
    $("backup-go").addEventListener("click", () => run(async () => {
      const { file } = await api("POST", "/api/admin/backup", { password: take("backup-password") });
      status("Copia guardada junto a la configuración:", file);
    }));
    $("act-go").addEventListener("click", () => run(async () => {
      const { backupFile } = await api("POST", "/api/admin/activate", {
        agentName: $("act-agent").value, callsign: $("act-callsign").value, stationName: $("act-station").value,
        timeZone: $("act-zone").value, lanInterface: $("act-lan").value, password: take("act-password")
      });
      status("Modo multioperador activado. Arranca la estación cuando quieras. Copia del modo anterior:", backupFile);
      await refresh();
    }));
  }

  document.addEventListener("DOMContentLoaded", () => { bind(); run(refresh); }, { once: true });
})();
