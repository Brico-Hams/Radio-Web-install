"use strict";
// Local administration page (phase 1, task 6). Talks only to the admin server of this PC. Shows no radio control.
(() => {
  const $ = id => document.getElementById(id);
  let csrf = "";
  let inviteTimer;
  let visibleInviteId = null;

  function clearInvite() {
    clearTimeout(inviteTimer);
    visibleInviteId = null;
    $("invite-go").disabled = false;
    $("invite-qr").removeAttribute("src");
    $("invite-link").textContent = "";
    $("invite-spki").textContent = "";
    $("invite-result").hidden = true;
  }
  let editingRadio = false;
  let savingRadio = false;
  let radioProfiles = [];
  let accessoryDevices = [];
  let savedAccessories = null;
  const radioStateLabels = { rx: "En recepción", "rx-only": "En recepción", tx: "En transmisión", offline: "Sin conexión", blocked: "Bloqueada", unknown: "Estado sin confirmar" };
  let connections = new Map();
  let currentRadio = "";
  let currentTab = "connection";
  let multiOperator = false;
  const radioPanels = new Map();

  // Fixed Spanish texts (translated by ui-i18n.js); the server's own messages are never shown.
  const ERRORS = {
    PIN_INVALID: "El PIN tiene de 8 a 64 caracteres.",
    PIN_EXISTS: "Ya existe un PIN de administrador.",
    PIN_WRONG: "PIN incorrecto.",
    RESERVE_REFUSED: "Esta versión no permite conceder reservas de grupo.",
    PERMISSION_INVALID: "El permiso no es válido. Revisa las bandas y la potencia.",
    TX_POWER_REQUIRED: "Un permiso para transmitir necesita una potencia máxima (W) entre 0 y 10000.",
    TX_INVALID: "La petición de transmisión no es válida.",
    TX_POWER_INVALID: "Indica la potencia nominal de la radio en vatios (mayor que 0 y hasta 10000).",
    TX_CONFIRMATIONS_MISSING: "Para activar la TX hay que marcar las confirmaciones de límite de tiempo de TX y de accesos remotos.",
    TX_INTERLOCK_REQUIRED: "Esta radio comparte antena o amplificador: hay que confirmar el bloqueo físico.",
    RADIO_NOT_FOUND: "La radio no existe en esta estación.",
    RESERVATION_MISSING: "Esa reserva ya no existe.",
    PREFLIGHT_TX_NOT_ENABLED: "Activa antes la TX de esta radio.",
    PREFLIGHT_BUSY: "La radio está en uso, transmitiendo o sin recepción confirmada.",
    PREFLIGHT_RUNNING: "Ya hay un preflight en marcha en esta radio.",
    PREFLIGHT_NOT_VALIDATABLE: "Solo se valida un informe completo y sin fallos.",
    PIN_LOCKED: "Demasiados PIN incorrectos: espera 15 minutos.",
    LOCAL_LOGIN_FAILED: "Credenciales incorrectas o cuenta bloqueada.",
    LOCAL_LOGIN_BUSY: "Hay otra comprobación en curso. Inténtalo de nuevo.",
    LOCAL_PIN_REQUIRED: "Entra con el PIN para gestionar cuentas locales.",
    LOCAL_ACCOUNT_INVALID: "Revisa el nombre de usuario y la longitud de la contraseña.",
    LOCAL_ACCOUNT_EXISTS: "Ese nombre de usuario ya está registrado.",
    LOCAL_ACCOUNT_MISSING: "La cuenta local no existe.",
    LINK_LOGIN_INVALID: "Escribe un nombre de administrador de 3 a 64 caracteres: letras, números, punto, guion o guion bajo.",
    FOXSDR_SDRANGEL: "Desactiva antes SDRangel: los dos usan el mismo receptor.",
    SDRANGEL_INVALID: "Elige una radio de esta estación.",
    SDRANGEL_RADIO: "Esa radio no está en esta estación.",
    SDRANGEL_FOXSDR: "Desactiva antes FoxSDR: los dos usan el mismo receptor.",
    SDRANGEL_UNSUPPORTED: "El agente no puede usar SDRangel en este sistema.",
    SDRANGEL_MANUAL: "No hay un paquete de SDRangel que el agente pueda instalar en este sistema. Instálalo tú y vuelve a pulsar el botón: el agente lo encontrará y hará el resto.",
    SDRANGEL_AUDIO: "El receptor funciona sin sonido: este PC no tiene una salida de sonido que no sea de una radio. Activa los altavoces de este PC. No usa tarjetas de sonido USB, porque podrían ser de una radio.",
    TX_RECEIVER: "Esta radio es un receptor: no puede transmitir.",
    SDRANGEL_BUSY: "SDRangel todavía se está preparando.",
    SDRANGEL_DOWNLOAD: "No se ha podido descargar SDRangel. Comprueba la conexión a internet y vuelve a intentarlo.",
    SDRANGEL_DIGEST: "El archivo descargado no es el esperado y no se ha ejecutado.",
    SDRANGEL_PERMISSION: "El sistema no ha recibido el permiso de administrador y no se ha instalado nada. En un Linux sin pantalla, instala sdrangel desde su terminal.",
    SDRANGEL_INSTALL: "El instalador de SDRangel no ha terminado bien. Vuelve a intentarlo.",
    SDRANGEL_DRIVER: "El controlador del receptor no se ha podido instalar. Desconecta el receptor, conéctalo y pulsa «Instalar el controlador del receptor».",
    SDRANGEL_RUNNING: "SDRangel está abierto por su cuenta. Ciérralo y vuelve a intentarlo.",
    SDRANGEL_PORT: "No hay ningún puerto libre para SDRangel.",
    SDRANGEL_RECEIVER: "SDRangel no encuentra ningún receptor. Comprueba que está conectado, con su controlador, y que otro programa no lo usa. Después pulsa «Volver a abrir SDRangel».",
    SDRANGEL_DEVICE: "SDRangel no ha podido arrancar el receptor. Comprueba que está conectado y que otro programa no lo usa. Después pulsa «Volver a abrir SDRangel».",
    SDRANGEL_HF: "Este receptor no recibe por debajo de 24 MHz y no puede seguir a la radio en esta banda. Los RTL-SDR Blog V4 y V4L sí pueden.",
    SDRANGEL_START: "SDRangel no ha podido arrancar.",
    SDRANGEL_FAILED: "No se ha podido preparar SDRangel. Mira el registro de la estación.",
    DXCLUSTER_INVALID: "Revisa el servidor, el puerto y el indicativo del cluster DX.",
    FOXSDR_INVALID: "Elige una radio y acepta la licencia de FoxSDR.",
    FOXSDR_RADIO: "Esa radio no está en esta estación.",
    FOXSDR_UNSUPPORTED: "El agente solo instala FoxSDR en Windows.",
    FOXSDR_BUSY: "FoxSDR todavía se está preparando.",
    FOXSDR_DOWNLOAD: "No se ha podido descargar FoxSDR. Comprueba la conexión a internet y vuelve a intentarlo.",
    FOXSDR_DIGEST: "El archivo descargado no es el esperado y no se ha ejecutado.",
    FOXSDR_INSTALL: "El instalador de FoxSDR no ha terminado bien. Vuelve a intentarlo.",
    FOXSDR_RUNNING: "FoxSDR está abierto. Ciérralo y vuelve a intentarlo.",
    FOXSDR_SETTINGS: "No se han podido leer los ajustes de FoxSDR y no se han cambiado. Abre FoxSDR una vez, ciérralo y vuelve a intentarlo.",
    FOXSDR_PORT: "No hay ningún puerto libre para FoxSDR.",
    FOXSDR_START: "FoxSDR no ha podido arrancar.",
    FOXSDR_FAILED: "No se ha podido preparar FoxSDR. Mira el registro de la estación.",
    LINK_LOGIN_REVOKED: "Ese administrador está revocado. Reactívalo en Usuarios o elige otro nombre.",
    IDENTITY_MISSING: "Ese administrador no tiene ninguna cuenta vinculada con este proveedor.",
    OIDC_LOCALHOST: "Abre el panel en localhost para usar el acceso federado.",
    OIDC_DISABLED: "El proveedor de acceso federado no está configurado.",
    SECRETS_UNAVAILABLE: "No se pudo cifrar el secreto y no se ha guardado. Entra en Windows con la cuenta que usa la estación o consulta la ayuda.",
    GOOGLE_INVALID: "Revisa el ID y el secreto de cliente de Google.",
    MICROSOFT_INVALID: "El ID de aplicación de Microsoft no es válido.",
    SAML_URL_INVALID: "La URL de inicio de sesión debe empezar por https://.",
    SAML_ISSUER_INVALID: "Indica el ID de entidad del proveedor.",
    SAML_CERTIFICATE_INVALID: "El certificado no es válido. Debe ser X.509 con clave RSA de al menos 2048 bits.",
    HTTPS_UNAVAILABLE: "Activa el modo multioperador para publicar la estación.",
    HTTPS_START_FAILED: "No se pudo iniciar la estación HTTPS. Revisa la configuración y el estado del agente.",
    HTTPS_CHECK_FAILED: "No se pudo verificar la conexión HTTPS con la clave del agente.",
    PASSWORD_WEAK: "La contraseña de la copia necesita al menos 12 caracteres.",
    AGENT_STOPPED: "Arranca el agente para consultar el estado o gestionar las altas.",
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
    LIMIT_REACHED: "La estación ha alcanzado el máximo de radios.",
    RX_NOT_CONFIRMED: "No se ha confirmado que la radio esté en recepción. Sigue bloqueada: comprueba que el PTT está apagado e inténtalo de nuevo.",
    GROUP_TRANSMITTING: "No se pueden cambiar los recursos mientras el grupo transmite.",
    VALUE_INVALID: "Valor no válido. Los recursos usan letras minúsculas, cifras y guiones (hasta 32 caracteres, máximo 16).",
    RELAY_INVALID: "La petición del relé no es válida.",
    RELAY_ADDRESS_INVALID: "La dirección del relé debe ser un nombre de host o una IPv4, con un puerto opcional de 1 a 65535.",
    RELAY_SECRET_INVALID: "El secreto del relé necesita de 16 a 128 caracteres (letras, cifras y . _ ~ + / = -)."
  };
  const GENERIC = "No se ha podido completar la acción.";
  let sessionEnd = null;
  let pollStopped = false;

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
    const expires = response.headers?.get("X-Admin-Session-Expires");
    if (expires !== null && expires !== undefined && Number.isFinite(Number(expires))) sessionEnd = Date.now() + Number(expires) * 1000;
    let json = null;
    try { json = await response.json(); } catch { /* empty */ }
    if (json?.code === "ADMIN_SESSION") sessionEnd = null;
    if (!response.ok) throw Object.assign(new Error(ERRORS[json?.code] || (["RADIO_CONNECTION_INVALID", "PREFLIGHT_RUN_INVALID"].includes(json?.code) ? json.error : GENERIC)), { code: json?.code });
    return json;
  }

  function el(tag, text, attrs = {}) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  }

  function button(text, action, label, alert) {
    const node = el("button", text, { type: "button" });
    if (label) node.setAttribute("aria-label", label);
    node.addEventListener("click", () => run(action, alert));
    return node;
  }

  // `alert` is the role="alert" node of the card whose button was pressed, so the reason shows next to the action.
  function showAlert(alert, text) {
    if (!alert) return;
    alert.textContent = text;
    alert.hidden = !text;
  }

  async function run(action, alert) {
    status("");
    showAlert(alert, "");
    try { await action(); } catch (error) {
      status(error.message);
      showAlert(alert, error.message);
      if (error.code === "ADMIN_SESSION") await refresh();
    }
  }

  function take(id) { const value = $(id).value; $(id).value = ""; return value; }

  // One view at a time, named in the address so the browser's back button and a bookmark work.
  const VIEWS = ["status", "radios", "operators", "access", "settings"];
  function showView() {
    const wanted = String(location.hash || "").replace("#view-", "");
    const view = !multiOperator ? "settings" : VIEWS.includes(wanted) ? wanted : "status";
    for (const name of VIEWS) {
      $(`view-${name}`).hidden = name !== view;
      if (name === view) $(`nav-${name}`).setAttribute("aria-current", "page");
      else $(`nav-${name}`).removeAttribute("aria-current");
    }
  }

  // The three steps of a radio. Without a saved connection there is nothing to transmit with or to test.
  const TABS = ["connection", "tx", "test"];
  // The SDR receiver as a radio of its own. The agent sets its real connection when it saves it.
  const SDR_PROFILE = "rtl-sdr";
  const TRUSDX_PROFILE = "dl2man-trusdx";
  const CABLE_AUDIO = "cat:usb";
  const SDR_ENDPOINT = "127.0.0.1:8140";

  function showTab(name) {
    const configured = connections.has(currentRadio);
    const receiver = connections.get(currentRadio)?.profile === SDR_PROFILE;
    $("radio-tabs").hidden = receiver; // A receiver has nothing to transmit or to test on the air.
    currentTab = configured && !receiver ? name : "connection";
    for (const tab of TABS) {
      const node = $(`tab-${tab}`);
      const selected = tab === currentTab;
      node.setAttribute("aria-selected", String(selected));
      node.tabIndex = selected ? 0 : -1;
      node.disabled = tab !== "connection" && !configured;
      $(`panel-${tab}`).hidden = !selected;
    }
    $("radio-tabs-note").hidden = configured;
    // The modes a radio can send change with its TX settings.
    if (currentTab === "test") radioPanels.get(currentRadio)?.test.reload();
  }

  function syncRadioDetail() {
    if (editingRadio && !radioPanels.has(currentRadio)) { editingRadio = false; currentRadio = ""; $("radio-detail").hidden = true; }
    for (const [id, panels] of radioPanels) {
      for (const node of [panels.tx, panels.test]) node.hidden = id !== currentRadio;
      if (id === currentRadio) panels.pick.setAttribute("aria-current", "true"); else panels.pick.removeAttribute("aria-current");
    }
    $("radio-live").replaceChildren();
    detailRig = null;
    if (connections.has(currentRadio)) { detailRig = rigPanel(currentRadio, radioName(currentRadio)); $("radio-live").append(detailRig.node); }
    showTab(currentTab);
  }

  function radioName(radioId) {
    const profile = radioProfiles.find(entry => entry.id === connections.get(radioId)?.profile);
    return profile ? `${profile.maker} ${profile.model}` : radioId;
  }

  // The front of a radio: what it reports now. Read only; the page has no radio control.
  const rigs = new Map();
  let detailRig = null;
  const lastTx = new Map();
  const sText = db => (db > 0 ? `S9 +${Math.round(db)} dB` : `S${Math.max(0, Math.round((db + 54) / 6))}`);
  const decimal = value => value.toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const watts = value => `${value < 10 ? decimal(value) : Math.round(value)} W`;
  const swrText = data => (data.swrInfinite ? "Muy alta" : decimal(data.swr));
  function rigPanel(radioId, title, actions = []) {
    const shown = new Map();
    // Written only when it changes: a translated text must not be written again every second.
    const put = (node, text) => { if (shown.get(node) !== text) { shown.set(node, text); node.textContent = text; } };
    const node = el("article", undefined, { class: "rig-front", "aria-label": title });
    const head = el("div", undefined, { class: "rig-front-head" });
    const state = el("span", "Estado sin confirmar", { class: "rig-lamp" });
    head.append(el("h3", title, { translate: "no" }), state);
    const screen = el("div", undefined, { class: "rig-screen" });
    const freq = el("p", undefined, { class: "rig-freq", translate: "no" });
    const main = el("span", "–");
    const hz = el("small", "");
    const mode = el("span", "", { class: "rig-mode" });
    freq.append(main, hz, mode);
    screen.append(freq);
    const meters = {};
    for (const [key, label] of [["signal", "Señal"], ["power", "Potencia"], ["swr", "ROE"]]) {
      const row = el("div", undefined, { class: "rig-meter" });
      const bar = el("span", undefined, { class: "rig-bar", role: "meter", "aria-label": label, "aria-valuemin": "0", "aria-valuemax": "100" });
      const fill = el("span");
      const value = el("span", "–", { class: "rig-value" });
      bar.append(fill);
      row.append(el("span", label), bar, value);
      screen.append(row);
      meters[key] = (percent, text, alarm = false) => {
        const width = percent === null ? 0 : Math.max(0, Math.min(100, Math.round(percent)));
        fill.style.width = `${width}%`;
        bar.setAttribute("aria-valuenow", String(width));
        bar.setAttribute("aria-valuetext", text);
        row.classList.toggle("alarm", alarm);
        put(value, text);
      };
    }
    const note = el("p", "", { class: "rig-note", role: "status" });
    note.hidden = true;
    const facts = el("dl", undefined, { class: "rig-facts" });
    const fact = label => {
      const value = el("dd", "–");
      const row = el("div");
      row.append(el("dt", label), value);
      facts.append(row);
      return value;
    };
    const setPower = fact("Potencia ajustada");
    const tx = fact("Transmisión remota");
    const user = fact("En uso por");
    const last = fact("Última transmisión");
    node.append(head, screen, note, facts);
    if (actions.length) {
      const row = el("div", undefined, { class: "admin-radio-actions" });
      row.append(...actions);
      node.append(row);
    }
    // `data` is null when the running station does not know the radio or the live reading is lost.
    function update(data, reason) {
      const word = data?.blocked ? "blocked" : data?.transmitting ? "tx" : data?.state ?? "unknown";
      node.setAttribute("data-state", word);
      node.classList.toggle("unset", !connections.has(radioId));
      put(state, !connections.has(radioId) ? "Sin configurar" : data?.tuning ? "Sintonizando" : radioStateLabels[word] || radioStateLabels.unknown);
      const known = Number.isFinite(data?.freq);
      const digits = known ? String(Math.round(data.freq)).padStart(7, "0") : "";
      put(main, known ? `${digits.slice(0, -6)}.${digits.slice(-6, -3)}` : "–");
      put(hz, known ? `.${digits.slice(-3)}` : "");
      put(mode, data?.mode ?? "");
      const keyed = data?.transmitting === true;
      meters.signal(Number.isFinite(data?.smeter) && !keyed ? ((data.smeter + 54) / 114) * 100 : null, Number.isFinite(data?.smeter) && !keyed ? sText(data.smeter) : "–");
      const scale = data?.ratedPowerW || 100;
      meters.power(keyed && data.powerW !== null ? (data.powerW / scale) * 100 : null, keyed && data.powerW !== null ? watts(data.powerW) : "–");
      const measured = keyed && (data.swrInfinite || data.swr !== null);
      meters.swr(measured ? (data.swrInfinite ? 100 : ((data.swr - 1) / 2) * 100) : null, measured ? swrText(data) : "–", measured && (data.swrInfinite || data.swr > 2));
      if (keyed && (data.powerW !== null || measured)) lastTx.set(radioId, { ...data, at: Date.now() });
      put(setPower, Number.isFinite(data?.setPowerW) ? watts(data.setPowerW) : "–");
      put(tx, !data ? "–" : data.txEnabled ? "Activada" : "Desactivada");
      put(user, !data ? "–" : data.preflightStep ? "Prueba en marcha" : data.inUse ? data.operator ?? "Un operador" : "Nadie");
      const old = lastTx.get(radioId);
      put(last, !old ? "–" : [new Date(old.at).toLocaleTimeString(), old.powerW !== null ? watts(old.powerW) : null, old.swrInfinite ? "ROE > 25" : old.swr !== null ? `ROE ${decimal(old.swr)}` : null].filter(Boolean).join(", "));
      const text = reason ?? (data.blocked ? "Comprueba que la radio está en recepción y desbloquéala en Radios, Transmisión."
        : data.swrTrip ? "ROE demasiado alta: la transmisión se ha cortado. Revisa la antena antes de volver a transmitir."
          : data.state === "offline" ? "La radio no responde. Comprueba que está encendida, el cable y el puerto."
            : data.state === "unknown" ? "Esperando a que la radio confirme que está en recepción." : "");
      put(note, text);
      note.hidden = !text;
    }
    return { node, update };
  }

  function renderRigs(stations) {
    rigs.clear();
    const nodes = stations.flatMap(station => station.radios).map(radioId => {
      const open = el("button", connections.has(radioId) ? "Ajustes de la radio" : "Configurar conexión", { type: "button" });
      open.addEventListener("click", () => {
        location.hash = "#view-radios";
        showView();
        openRadio(radioId);
      });
      const rig = rigPanel(radioId, radioName(radioId), [open]);
      rigs.set(radioId, rig);
      return rig.node;
    });
    $("live-radios").replaceChildren(...nodes);
    if (!nodes.length) {
      const add = el("button", "Añadir radio", { type: "button", class: "primary" });
      add.addEventListener("click", () => { location.hash = "#view-radios"; showView(); selectRadio("", "", null); });
      $("live-radios").append(el("p", "Todavía no hay ninguna radio en esta estación."), add);
    }
  }

  let servicesShown = "";
  let liveNote = "";
  function renderServices(live) {
    const items = !live ? [["bad", "Sin datos de la estación"]] : [
      live.running ? ["ok", "Estación en marcha"] : ["bad", "Estación detenida"],
      live.https ? ["ok", "Red local abierta"] : ["off", "Red local cerrada"],
      !live.relay.configured ? ["off", "Sin relé"] : live.relay.connected ? ["ok", "Relé conectado"] : ["bad", "Relé sin conexión"]
    ];
    const key = JSON.stringify(items);
    if (key === servicesShown) return;
    servicesShown = key;
    $("station-services").replaceChildren(...items.map(([level, text]) => el("li", text, { class: `service-${level}` })));
  }

  // Reads the live state. A background request: it never renews the session.
  async function liveTick() {
    if ($("admin-panel").hidden || document.hidden || pollStopped || !multiOperator) return;
    let live = null;
    try { live = await api("GET", "/api/admin/live"); } catch (error) {
      if (error.code === "ADMIN_SESSION") { await sessionGone(); return; }
    }
    renderServices(live);
    const note = live ? "Se actualiza cada segundo." : "No llegan datos de la estación. Se vuelve a intentar cada segundo.";
    if (liveNote !== note) { liveNote = note; $("live-note").textContent = note; }
    const states = new Map((live?.radios ?? []).map(radio => [radio.id, radio]));
    const paint = (rig, radioId) => {
      const data = states.get(radioId);
      const configured = connections.has(radioId);
      rig.update(configured ? data ?? null : null, !live ? "Sin datos en directo." : !configured ? "Falta indicar el modelo y el puerto de esta radio."
        : data ? undefined : "Reinicia el agente para empezar a usar esta radio.");
    };
    for (const [radioId, rig] of rigs) paint(rig, radioId);
    if (detailRig) paint(detailRig, currentRadio);
    for (const [radioId, panels] of radioPanels) {
      const data = states.get(radioId);
      const word = !connections.has(radioId) ? "Sin configurar" : !data ? "Pendiente de aplicar"
        : radioStateLabels[data.blocked ? "blocked" : data.transmitting ? "tx" : data.state] || radioStateLabels.unknown;
      if (panels.word !== word) { panels.word = word; panels.badge.textContent = word; }
    }
  }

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
          const group = el("details", undefined, { class: "admin-radio-roles station-more" });
          const summary = el("summary");
          summary.append(el("span", "Permisos en"), " ", el("span", station.name || station.id, { translate: "no" }));
          group.append(summary);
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
          const transmit = el("input", undefined, { type: "checkbox", id: `tx-${operator.id}-${station.id}` });
          transmit.checked = current.transmit === true;
          const remote = el("input", undefined, { type: "checkbox", id: `txr-${operator.id}-${station.id}` });
          remote.checked = current.transmitRemote === true;
          const power = el("input", undefined, { type: "number", id: `txp-${operator.id}-${station.id}`, min: "1", max: "10000", step: "any" });
          if (current.maxPowerW) power.value = String(current.maxPowerW);
          const bands = el("input", undefined, { type: "text", id: `txb-${operator.id}-${station.id}`, maxlength: "200", autocomplete: "off", spellcheck: "false", translate: "no" });
          bands.value = (current.bands ?? []).map(band => band.name).join(", ");
          const transmitLabel = el("label");
          transmitLabel.append(transmit, " ", "Transmitir");
          const remoteLabel = el("label");
          remoteLabel.append(remote, " ", "Transmitir desde fuera (relé)");
          const powerRow = el("div");
          powerRow.append(el("label", "Potencia máxima permitida (W)", { for: power.id }), power);
          const bandsRow = el("div");
          bandsRow.append(el("label", "Bandas permitidas (ej.: 20m, 40m)", { for: bands.id }), bands);
          group.append(transmitLabel, remoteLabel, powerRow, bandsRow);
          const save = button("Guardar permisos", async () => {
            const radios = roles.filter(({ selectRole }) => selectRole.value !== "none").map(({ radio }) => radio);
            const controlRadios = roles.filter(({ selectRole }) => selectRole.value === "control").map(({ radio }) => radio);
            const permission = { listen: radios.length > 0, control: controlRadios.length > 0, radios };
            if (transmit.checked) {
              // The store keeps TX only with full control, so every radio with access must be on Control RX.
              if (controlRadios.length !== radios.length || !radios.length) throw new Error("Para transmitir, todas las radios con acceso deben tener el rol Control RX.");
              permission.transmit = true;
              permission.transmitRemote = remote.checked;
              permission.maxPowerW = Number(power.value);
            } else if (permission.control && controlRadios.length !== radios.length) permission.controlRadios = controlRadios;
            const names = bands.value.split(/[\s,;]+/).filter(Boolean);
            if (names.length) permission.bands = names;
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
    accessoryDevices = config.accessoryDevices || [];
    const baudSelect = $("radio-baud");
    const baudValue = baudSelect.value;
    baudSelect.replaceChildren(el("option", "Valor del perfil", { value: "" }),
      ...config.bauds.map(baud => el("option", String(baud), { value: String(baud) })));
    baudSelect.value = baudValue;
    renderRadioModels($("radio-profile").value);
    const txByRadio = new Map((await api("GET", "/api/admin/radios/tx")).radios.map(entry => [entry.radioId, entry]));
    connections = new Map(config.connections.map(entry => [entry.id, entry]));
    radioPanels.clear();
    const radios = $("radios");
    const stationSelect = $("radio-station");
    const chosen = stationSelect.value;
    radios.replaceChildren();
    stationSelect.replaceChildren();
    for (const station of access.stations) {
      for (const radioId of station.radios) {
        const connection = config.connections.find(entry => entry.id === radioId);
        const profile = radioProfiles.find(entry => entry.id === connection?.profile);
        const row = el("li");
        const description = el("button", undefined, { type: "button", class: "admin-radio-description", "aria-label": "Configurar " + radioId });
        const endpoint = connection?.profile === SDR_PROFILE ? "receptor por SDRangel" : connection?.external ? "Puente CAT " + connection.external : connection?.path;
        description.append(el("strong", profile ? `${profile.maker} ${profile.model}` : radioId, { translate: "no" }),
          el("span", endpoint ? `${radioId}, ${endpoint}` : "Falta la conexión"));
        const badge = el("span", "", { class: "admin-badge" });
        description.addEventListener("click", () => selectRadio(station.id, radioId, connection));
        row.append(description, badge);
        radios.append(row);
        const entry = txByRadio.get(radioId);
        radioPanels.set(radioId, {
          stationId: station.id, pick: description, badge, word: "",
          tx: txPanel(station.id, radioId, entry), test: preflightPanel(radioId, entry?.tx.enabled === true)
        });
      }
      stationSelect.append(el("option", station.name, { value: station.id, translate: "no" }));
    }
    $("panel-tx").replaceChildren(...[...radioPanels.values()].map(panels => panels.tx));
    $("panel-test").replaceChildren(...[...radioPanels.values()].map(panels => panels.test));
    renderRigs(access.stations);
    syncRadioDetail();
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
    const { reservations } = await api("GET", "/api/admin/reservations");
    $("admin-reservations").hidden = reservations.length === 0;
    $("reservations").replaceChildren(...reservations.map(({ id, radioId, operatorId, start, end }) => {
      const operator = access.operators.find(item => item.id === operatorId);
      const item = el("li");
      item.append(el("span", `${radioId} · ${operator?.callsign || operator?.name || operatorId} · ${new Date(start).toLocaleString()} – ${new Date(end).toLocaleTimeString()}`, { translate: "no" }),
        button("Anular", async () => { await api("POST", "/api/admin/reservations/cancel", { radioId, id }); await refresh(); }));
      return item;
    }));
    renderPending((await api("GET", "/api/admin/enrollments")).pending);
    void liveTick();
  }

  function showTransmitting(node, transmitting) {
    node.replaceChildren();
    node.hidden = !transmitting;
    if (!transmitting) return;
    node.append(el("span", "Transmitiendo ahora"), ": ", el("span", `${transmitting.operator} · ${transmitting.entry}`, { translate: "no" }));
  }

  // The «Transmisión» section of a radio. Confirmations are never prefilled: each activation needs them ticked again.
  function txPanel(stationId, radioId, entry) {
    const wrapper = el("div", undefined, { class: "station-steps" });
    const panel = el("fieldset", undefined, { class: "admin-radio-roles" });
    panel.append(el("legend", "Transmisión remota"));
    const enabled = entry?.tx.enabled === true;
    panel.append(el("p", enabled ? "TX activada." : "TX desactivada.", { "data-tx-state": radioId, class: enabled ? "station-flag on" : "station-flag" }));
    const now = el("p", undefined, { role: "status", "data-tx-now": radioId });
    showTransmitting(now, entry?.transmitting);
    panel.append(now);
    const powerId = `tx-power-${radioId}`;
    const power = el("input", undefined, { type: "number", id: powerId, min: "1", max: "10000", step: "any" });
    if (entry?.tx.ratedPowerW) power.value = String(entry.tx.ratedPowerW);
    const powerRow = el("div");
    powerRow.append(el("label", "Potencia máxima de la radio (W)", { for: powerId }), power,
      el("p", "Es la potencia máxima de salida de la radio, no un límite. Los límites se fijan por operador."));
    panel.append(powerRow);
    const boxes = {};
    for (const [key, text] of [
      ["tot", "Esta radio tiene un límite de tiempo de TX propio (TOT) o un corte físico independiente del PC."],
      ["interlock", "Si comparte antena o amplificador con otra radio, hay un bloqueo físico que impide que transmitan a la vez"],
      ["noForwarding", "No hay más accesos remotos a esta red que el relé de RadiCodex."]
    ]) {
      boxes[key] = el("input", undefined, { type: "checkbox", id: `tx-${key}-${radioId}` });
      const label = el("label");
      label.append(boxes[key], " ", text);
      panel.append(label);
    }
    // A choice, not a confirmation: it shows what is saved.
    let cw = null;
    if (entry?.cwSupported === true) {
      cw = el("input", undefined, { type: "checkbox", id: `tx-cw-${radioId}` });
      cw.checked = entry.tx.cw === true;
      const label = el("label");
      label.append(cw, " ", "Permitir CW remota: los operadores con permiso de transmitir pueden enviar texto en CW. Se aplica al pulsar Activar TX.");
      panel.append(label);
    }
    const alert = el("p", undefined, { role: "alert", "data-radio-alert": radioId });
    alert.hidden = true;
    const actions = el("div", undefined, { class: "admin-radio-actions" });
    const enable = button("Activar TX", async () => {
        const confirmations = Object.fromEntries(Object.entries(boxes).map(([key, box]) => [key, box.checked]));
        await api("POST", "/api/admin/radios/tx", { stationId, radioId, enabled: true, ratedPowerW: Number(power.value), confirmations, ...(cw ? { cw: cw.checked } : {}) });
        await refresh();
        status("TX activada.");
      }, undefined, alert);
    if (!enabled) enable.setAttribute("class", "primary");
    actions.append(enable,
      button("Desactivar TX", async () => {
        await api("POST", "/api/admin/radios/tx", { stationId, radioId, enabled: false });
        await refresh();
        status("TX desactivada.");
      }, undefined, alert));
    const unlock = button("Desbloquear", async () => {
      await api("POST", "/api/admin/radios/unlock", { radioId });
      await refresh();
      status("Radio desbloqueada.");
    }, "Desbloquear " + radioId, alert);
    unlock.setAttribute("data-unlock", radioId);
    unlock.hidden = entry?.blocked !== true;
    actions.append(unlock);
    panel.append(alert, actions);

    const shared = el("fieldset", undefined, { class: "admin-radio-roles" });
    shared.append(el("legend", "Antena y amplificador compartidos"));
    const resourcesId = `tx-resources-${radioId}`;
    const resources = el("input", undefined, { type: "text", id: resourcesId, maxlength: "600", autocomplete: "off", spellcheck: "false" });
    resources.value = (entry?.resources ?? []).join(", ");
    const isolated = el("input", undefined, { type: "checkbox", id: `tx-isolated-${radioId}` });
    isolated.checked = entry?.isolated === true;
    const resourcesRow = el("div");
    resourcesRow.append(el("label", "Recursos compartidos (antena, amplificador; separados por comas)", { for: resourcesId }), resources);
    const isolatedLabel = el("label");
    isolatedLabel.append(isolated, " ", "Radio aislada: no comparte nada con otras radios");
    shared.append(resourcesRow, isolatedLabel, button("Guardar recursos", async () => {
      const names = resources.value.split(",").map(name => name.trim()).filter(Boolean);
      // Without names and not isolated the radio shares with everyone, which the store stores as null.
      await api("POST", "/api/admin/radios/resources", { radioId, resources: names.length || isolated.checked ? names : null, isolated: isolated.checked });
      await refresh();
      status("Recursos guardados. La TX de las radios cuyo grupo ha cambiado queda desactivada: confírmala de nuevo.");
    }, undefined, alert));
    wrapper.append(panel, shared);
    return wrapper;
  }

  // The «Preflight» of a radio: RX and every TX mode tested through the remote path, with the owner present. Both
  // declarations start unticked on every run. Reports stay on this PC; JSON/Markdown are downloads for the owner only.
  const PREFLIGHT_STATES = {
    validated: "Validada", legacy: "Sin preflight (aviso): sigue disponible hasta que la valides",
    pending: "Pendiente: no se ofrece en remoto hasta validar un preflight", stale: "Configuración cambiada: vuelve a pasar el preflight"
  };
  const PREFLIGHT_MODES = { voice: "Voz (tono 1 kHz, 3 s)", cw: "CW (TEST)", ft8: "FT8 (DE indicativo)", ft4: "FT4 (DE indicativo)" };
  const OUTCOMES = { complete: "completo", failed: "con fallos", cancelled: "cancelado", interrupted: "interrumpido" };
  function preflightPanel(radioId, txEnabled) {
    const panel = el("div", undefined, { class: "station-steps" });
    const step = (title, ...nodes) => {
      const group = el("fieldset", undefined, { class: "admin-radio-roles" });
      group.append(el("legend", title), ...nodes);
      return group;
    };
    const state = el("p", "Cargando…", { role: "status", class: "station-flag" });
    const progress = el("p", undefined, { role: "status", "aria-live": "polite" });
    const alert = el("p", undefined, { role: "alert" });
    alert.hidden = true;
    const field = (label, attrs) => {
      const id = `pf-${attrs.name}-${radioId}`;
      const input = el("input", undefined, { id, ...attrs });
      const row = el("div");
      row.append(el("label", label, { for: id }), input);
      return { row, input };
    };
    const freq = field("Frecuencia de la prueba (kHz)", { name: "freq", type: "number", min: "1800", max: "450000", step: "0.1" });
    const limit = field("Límite de potencia de la prueba (W); ajusta la potencia en la propia radio", { name: "limit", type: "number", min: "0.1", max: "10000", step: "any" });
    const swr = field("ROE máxima", { name: "swr", type: "number", min: "1.5", max: "3", step: "0.1" });
    swr.input.value = "2";
    const call = field("Indicativo del titular (para FT8/FT4)", { name: "call", type: "text", maxlength: "12", autocomplete: "off", spellcheck: "false" });
    const modes = {};
    const modeRow = el("div", undefined, { class: "station-choices" });
    for (const [mode, text] of Object.entries(PREFLIGHT_MODES)) {
      modes[mode] = el("input", undefined, { type: "checkbox", id: `pf-mode-${mode}-${radioId}` });
      const label = el("label");
      label.append(modes[mode], " ", text);
      modeRow.append(label);
    }
    const marks = {};
    const markRow = el("div", undefined, { class: "station-choices" });
    for (const [key, text] of [["ownerPresent", "Estoy delante de la estación."], ["dummyLoad", "Hay una carga ficticia o una antena adecuada conectada a esta radio."]]) {
      marks[key] = el("input", undefined, { type: "checkbox", id: `pf-${key}-${radioId}` });
      const label = el("label");
      label.append(marks[key], " ", text);
      markRow.append(label);
    }
    const reports = el("ul");
    // Opt-in sharing: nothing leaves this PC unless the owner ticks this, presses Compartir and then sends the mail themselves.
    const consentId = `pf-share-${radioId}`;
    const consent = el("input", undefined, { type: "checkbox", id: consentId });
    const consentRow = el("div");
    consentRow.append(consent, " ", el("label", "Quiero compartir informes con BricoHams (support@bricohams.org) para mejorar las pruebas. Se descarga una copia sin tu indicativo y se abre tu correo; tú decides si lo envías.", { for: consentId }));
    consent.addEventListener("change", () => { for (const node of reports.querySelectorAll("button[data-share]")) node.disabled = !consent.checked; });
    const missing = {
      ownerPresent: "Falta marcar la casilla «Estoy delante de la estación».",
      dummyLoad: "Falta marcar la casilla «Hay una carga ficticia o una antena adecuada conectada a esta radio»."
    };
    const start = button("Iniciar preflight", async () => {
      const unticked = Object.keys(marks).find(key => !marks[key].checked);
      if (unticked) { marks[unticked].focus(); throw new Error(missing[unticked]); }
      await api("POST", "/api/admin/preflight/start", {
        radioId, freqHz: Math.round(Number(freq.input.value) * 1000), powerLimitW: Number(limit.input.value), swrLimit: Number(swr.input.value),
        modes: Object.keys(modes).filter(mode => modes[mode].checked), callsign: call.input.value.trim(),
        ownerPresent: marks.ownerPresent.checked, dummyLoad: marks.dummyLoad.checked
      });
      for (const box of Object.values(marks)) box.checked = false;
      status("Preflight en marcha.");
      await load();
    }, "Iniciar preflight de " + radioId, alert);
    start.setAttribute("class", "primary");
    const stop = button("Parar", async () => { await api("POST", "/api/admin/preflight/stop", { radioId }); await load(); }, "Parar preflight de " + radioId, alert);
    let timer = null;
    let wasRunning = false;
    async function load() {
      clearTimeout(timer);
      const view = await api("GET", "/api/admin/preflight?radioId=" + encodeURIComponent(radioId));
      if (wasRunning && !view.state.running) {
        status(view.reports[0]?.outcome === "complete" ? "Preflight terminado sin fallos. Revisa el informe y pulsa Validar." : "Preflight terminado con fallos o detenido. Revisa el informe.");
      }
      wasRunning = view.state.running;
      state.textContent = PREFLIGHT_STATES[view.status?.state] ?? "";
      if (view.status?.state === "validated") state.textContent += ` · modos: ${view.status.modes.join(", ") || "ninguno"}`;
      for (const [mode, box] of Object.entries(modes)) {
        box.disabled = !view.state.supported.includes(mode);
        box.title = box.disabled ? "Esta radio no admite este modo por el camino remoto (sin salida de audio, sin orden CW o con la CW remota desactivada)." : "";
        if (box.disabled) box.checked = false;
      }
      start.disabled = view.state.running;
      stop.hidden = !view.state.running;
      progress.textContent = view.state.running ? `En marcha: ${view.state.step ?? ""}` : "";
      reports.replaceChildren();
      for (const report of view.reports) {
        const item = el("li");
        item.append(el("span", new Date(report.startedAt).toLocaleString(), { translate: "no" }), " ",
          el("span", OUTCOMES[report.outcome] ?? report.outcome, { class: "admin-badge" }));
        const base = `/api/admin/preflight/export?radioId=${encodeURIComponent(radioId)}&reportId=${encodeURIComponent(report.id)}`;
        item.append(" ", el("a", "JSON", { href: base + "&format=json", download: "" }), " ", el("a", "Markdown", { href: base + "&format=md", download: "" }));
        const share = button("Compartir", async () => {
          if (!consent.checked) return;
          const response = await fetch(base + "&format=json&share=1", { credentials: "same-origin", cache: "no-store" });
          if (!response.ok) throw new Error(GENERIC);
          const full = await response.json();
          const download = el("a", undefined, { href: base + "&format=json&share=1", download: "" });
          download.hidden = true;
          document.body.append(download);
          download.click();
          download.remove();
          const lines = [
            "Informe de preflight de RadiCodex (el JSON va adjunto: añádelo desde Descargas).", "",
            `Radio: ${full.model ?? "?"}${full.firmware ? ` (firmware ${full.firmware})` : ""}`,
            `Software: ${full.version ?? "?"} · Resultado: ${full.outcome}`,
            ...(full.steps || []).map(entry => `- ${entry.id}: ${entry.status}${entry.reason ? ` (${String(entry.reason).slice(0, 120)})` : ""}`)
          ];
          const subject = `Preflight ${full.model ?? radioId} · ${full.outcome}`;
          location.href = `mailto:support@bricohams.org?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join("\n"))}`;
          status("Se ha descargado el informe y abierto tu correo: adjunta el archivo y envíalo si quieres.");
        }, "Compartir con BricoHams el informe " + report.startedAt, alert);
        share.dataset.share = "";
        share.disabled = !consent.checked;
        item.append(" ", share);
        if (report.outcome === "complete") {
          const validate = button("Validar", async () => {
            await api("POST", "/api/admin/preflight/validate", { radioId, reportId: report.id });
            status("Radio validada para el acceso remoto con los modos que pasaron.");
            await load();
          }, "Validar informe " + report.startedAt, alert);
          if (report === view.reports[0] && view.status?.state !== "validated") validate.setAttribute("class", "primary");
          item.append(" ", validate);
        }
        reports.append(item);
      }
      if (view.state.running) timer = setTimeout(quietLoad, 1000);
    }
    const needsTx = el("p", "Activa antes la TX en la pestaña Transmisión.", { class: "station-flag" });
    needsTx.hidden = txEnabled;
    panel.append(state, el("p", "Prueba la recepción y cada modo de TX por el mismo camino que los operadores remotos. La potencia solo se lee: nunca se cambia desde aquí."),
      needsTx, step("1. Qué modos se prueban", modeRow), step("2. Frecuencia y límites", freq.row, limit.row, swr.row, call.row),
      step("3. Confirma antes de transmitir", markRow), progress, alert);
    const actions = el("div", undefined, { class: "admin-radio-actions" });
    actions.append(start, stop);
    panel.append(actions, step("Informes (solo en este PC)", reports, consentRow));
    // Background refreshes never clear the page's status line, unlike a button press.
    function quietLoad() { load().catch(error => showAlert(alert, error.message)); }
    panel.reload = quietLoad;
    quietLoad();
    return panel;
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
        button("Confirmar", () => finishInvite(entry.inviteId, "confirm", { number: number.value })),
        button("Rechazar", () => finishInvite(entry.inviteId, "reject")));
      pending.append(item);
    }
  }

  async function finishInvite(inviteId, action, fields) {
    await api("POST", `/api/admin/enrollments/${action}`, { inviteId, ...fields });
    if (visibleInviteId === inviteId) clearInvite();
    await refresh();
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

  function renderHttps(publication = {}) {
    const running = publication.running === true;
    $("https-endpoint").hidden = !running;
    $("https-check").hidden = !running;
    $("https-start").hidden = running || publication.canStart !== true;
    $("https-url").value = publication.url || "";
    $("https-spki").textContent = publication.spki || "";
    $("https-state").textContent = publication.protocol
      ? `Conexión verificada · ${publication.protocol} · Certificado válido hasta ${new Date(publication.expiresAt).toLocaleDateString()}`
      : running ? "HTTPS activo en la red local." : "La estación está detenida.";
  }

  function showWebClient(open) {
    const frame = $("web-client-frame");
    const toggle = $("web-client-toggle");
    if (open) frame.src = "/remote-client.html";
    else frame.removeAttribute("src");
    frame.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? "Cerrar cliente web" : "Mostrar cliente web";
  }

  // Warns when the session is about to end; it only reads the clock, so it never renews anything.
  function showSessionLeft() {
    const box = $("admin-session");
    const left = sessionEnd === null || $("admin-panel").hidden ? null : sessionEnd - Date.now();
    if (left !== null && left <= 0) {
      sessionEnd = null;
      box.hidden = true;
      run(refresh);
      return;
    }
    box.hidden = left === null || left >= 120_000;
    if (box.hidden) return;
    const seconds = Math.ceil(left / 1000);
    $("admin-session-left").textContent = `La sesión caduca en ${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s.`;
  }

  const PROVIDERS = ["google", "microsoft", "saml"];
  const PROVIDER_NAMES = { google: "Google", microsoft: "Microsoft", saml: "SAML" };
  let federationLoaded = false;
  // Filled when the owner signs in and after saving, never by a background refresh: it would erase what they are typing.
  // After saving, only the saved provider's fields, for the same reason.
  function renderFederation(view, only) {
    federationLoaded = true;
    $("oidc-redirect").textContent = view.redirect;
    $("fed-saml-acs").textContent = view.acs;
    $("fed-saml-entity").textContent = view.entityId;
    const fill = (provider, fields) => {
      if (!only || only === provider) for (const [id, value] of Object.entries(fields)) $(id).value = value;
    };
    fill("google", { "fed-google-client": view.google.clientId });
    fill("microsoft", { "fed-microsoft-client": view.microsoft.clientId });
    fill("saml", { "fed-saml-entry": view.saml.entryPoint, "fed-saml-issuer": view.saml.idpIssuer, "fed-saml-certificate": view.saml.certificate });
    $("fed-saml-fingerprint").textContent = view.saml.fingerprint ? `SHA-256 ${view.saml.fingerprint} · ${view.saml.validTo.slice(0, 10)}` : "";
    for (const provider of PROVIDERS) {
      const { source, locked } = view[provider];
      $(`fed-${provider}-state`).textContent = locked ? "Escribe de nuevo el secreto" : source === "panel" ? "Configurado" : source ? "Configurado con variables del agente" : "Sin configurar";
      $(`fed-${provider}-remove`).hidden = source !== "panel" && !locked;
    }
  }

  // The question takes the place of the button, with the focus on the answer that changes nothing.
  let asked = 0;
  function askButton(text, question, yes, action, label, alert) {
    const box = el("span", undefined, { class: "ask" });
    const start = button(text, () => {
      const cancel = button("Cancelar", () => { box.replaceChildren(start); start.focus(); });
      const text = el("span", question, { id: `ask-${++asked}` });
      const confirm = button(yes, action, undefined, alert);
      for (const node of [confirm, cancel]) node.setAttribute("aria-describedby", text.getAttribute("id"));
      box.replaceChildren(text, confirm, cancel);
      cancel.focus();
    }, label, alert);
    box.append(start);
    return box;
  }

  // Drawn again only when something changed, so a background refresh never closes an open question.
  let shownUsers = "";
  async function loadUsers() {
    const view = await api("GET", "/api/admin/users");
    const key = JSON.stringify(view);
    if (key === shownUsers) return;
    shownUsers = key;
    const { owner, users } = view;
    $("users-owner").hidden = !owner;
    $("users-self").hidden = owner;
    $("users-empty").hidden = !owner || users.length > 0;
    const alert = $("users-alert");
    const change = (route, body, message) => async () => { await api("POST", `/api/admin/local/${route}`, body); await refresh(); status(message); $("users-title").focus(); };
    const when = (text, at) => { const line = el("span", text); line.append(" ", el("span", new Date(at).toLocaleString(), { translate: "no" })); return line; };
    $("users-list").replaceChildren(...users.map(({ login, enabled, lastAt, identities }) => {
      const item = el("li");
      const head = el("div", undefined, { class: "user-head" });
      head.append(el("strong", login, { translate: "no" }), el("span", enabled ? "Activo" : "Revocado", { class: "admin-badge" }),
        lastAt ? when("Último acceso:", lastAt) : el("span", "Sin accesos registrados"));
      const linked = el("ul");
      for (const { provider, label, linkedAt } of identities) {
        const line = el("li");
        line.append(el("strong", PROVIDER_NAMES[provider], { translate: "no" }),
          label ? el("span", label, { translate: "no" }) : el("span", "El correo aparecerá la próxima vez que entre con esta cuenta."));
        if (linkedAt) line.append(when("Vinculada:", linkedAt));
        if (owner) line.append(askButton("Desvincular", "¿Desvincular? Esta cuenta dejará de entrar.", "Sí, desvincular",
          change("unlink", { login, provider }, "Cuenta desvinculada."), `Desvincular ${PROVIDER_NAMES[provider]} de ${login}`, alert));
        linked.append(line);
      }
      item.append(head, identities.length ? linked : el("p", "Sin cuentas externas vinculadas."));
      if (owner) {
        const actions = el("div", undefined, { class: "admin-radio-actions" });
        if (!enabled) actions.append(button("Reactivar", change("restore", { login }, "Administrador reactivado."), `Reactivar ${login}`, alert));
        else {
          actions.append(button("Vincular otra cuenta", () => {
            $("fed-link-login").value = login;
            const target = $("oidc-link").hidden ? $("federation-title") : $("fed-link-login");
            target.scrollIntoView({ block: "center" });
            target.focus();
          }, `Vincular otra cuenta a ${login}`, alert),
          askButton("Revocar", "¿Revocar? No podrá entrar y se cerrarán sus sesiones.", "Sí, revocar",
            change("revoke", { login }, "Administrador revocado."), `Revocar ${login}`, alert));
        }
        item.append(actions);
      }
      return item;
    }));
  }

  async function refresh() {
    const state = await api("GET", "/api/admin/state");
    // After a reload the session cookie is still valid; its CSRF key comes back with the state.
    csrf = state.csrf ?? "";
    pollStopped = !state.loggedIn;
    if (!state.loggedIn) sessionEnd = null;
    $("admin-setup").hidden = state.pinSet;
    $("setup-file").textContent = state.setupFile ?? "";
    $("admin-login").hidden = !state.pinSet || state.loggedIn;
    $("admin-panel").hidden = !state.loggedIn;
    $("admin-web-client").hidden = !state.v2;
    if ((!state.loggedIn || !state.v2) && !$("web-client-frame").hidden) showWebClient(false);
    $("admin-https").hidden = !state.v2;
    renderHttps(state.publication);
    $("local-accounts").hidden = !state.manageLocalAccounts;
    $("federation").hidden = !state.manageLocalAccounts;
    if (!state.manageLocalAccounts) federationLoaded = false;
    else if (!federationLoaded) renderFederation(await api("GET", "/api/admin/federation"));
    const providers = state.oidcProviders || [];
    for (const section of ["login", "link"]) {
      $(`oidc-${section}`).hidden = providers.length === 0;
      const localLink = $(`oidc-${section}-localhost`);
      localLink.hidden = location.hostname === "localhost" || !state.oidcPanel;
      if (state.oidcPanel) localLink.href = state.oidcPanel;
    }
    $("fed-link-none").hidden = providers.length > 0;
    for (const provider of PROVIDERS) {
      const hidden = location.hostname !== "localhost" || !providers.includes(provider);
      $(`oidc-${provider}`).hidden = hidden;
      $(`oidc-link-${provider}`).hidden = hidden;
    }
    $("admin-audit-warning").hidden = !state.auditFailed;
    $("admin-navigation").hidden = !state.v2;
    multiOperator = state.v2 === true;
    $("station-services").hidden = !(state.loggedIn && multiOperator);
    $("logout").hidden = !state.loggedIn;
    showView();
    for (const id of ["radios-title", "operators-title", "invite-title", "clients-title"]) {
      $(id).closest("section").hidden = !state.v2;
    }
    $("station-stop").hidden = !(state.loggedIn && state.canStopStation);
    if (!state.loggedIn) { clearTimeout(foxTimer); clearTimeout(angelTimer); clearTimeout(dxTimer); clearInvite(); shownUsers = ""; $("users-list").replaceChildren(); return; }
    $("admin-activate").hidden = state.v2;
    if (!state.v2) {
      const lan = $("act-lan");
      lan.replaceChildren(...(await api("GET", "/api/admin/interfaces")).interfaces.map(name => el("option", name, { value: name, translate: "no" })));
      if (!$("act-zone").value) $("act-zone").value = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    }
    await loadAccess(state.v2);
    await loadRelay(state.v2);
    try { await loadSdrangel(state.v2); } catch (error) { showAlert($("sdrangel-alert"), error.message); }
    try { await loadDxCluster(state.v2); } catch (error) { showAlert($("dxcluster-alert"), error.message); }
    try { await loadFoxsdr(state.v2); } catch (error) { showAlert($("foxsdr-alert"), error.message); }
    // Its own failure stays in its own section: the rest of the page, and what was just saved, are fine.
    try { await loadUsers(); showAlert($("users-alert"), ""); } catch (error) { shownUsers = ""; showAlert($("users-alert"), error.message); }
  }

  const ANGEL_PHASES = {
    preparing: "Preparando SDRangel…", downloading: "Descargando SDRangel de su página oficial…",
    installing: "Instalando SDRangel. Acepta el permiso que pide el sistema…", driver: "Instalando el controlador. Acepta el permiso que pide el sistema…",
    closing: "Cerrando SDRangel…"
  };
  const ANGEL_STATES = {
    off: "SDRangel no está activado.", on: "SDRangel está en marcha.", starting: "SDRangel está arrancando.", stopped: "SDRangel está activado, pero el agente no lo ha abierto.",
    idle: "SDRangel está abierto, pero no recibe.", silent: "SDRangel está cerrado o no responde."
  };
  let angelTimer = null;
  let receiverChosen = false;
  // The receiver used as a radio always follows its own dial.
  const syncFollow = () => { $("sdrangel-follow-row").hidden = connections.get($("sdrangel-radio").value)?.profile === SDR_PROFILE; };
  async function loadSdrangel(v2 = true) {
    clearTimeout(angelTimer);
    const angel = await api("GET", "/api/admin/sdrangel");
    const show = (id, on) => { $(`sdrangel-${id}`).hidden = !on; };
    const devices = angel.devices ?? [];
    const off = angel.service === "off";
    const mine = angel.available && angel.owner && angel.supported && !angel.phase;
    $("sdrangel-state").textContent = !v2 ? "Activa el modo multioperador para usar SDRangel." : !angel.available ? "Arranca la estación para usar SDRangel."
      : angel.phase ? ANGEL_PHASES[angel.phase] : !angel.supported && off ? ERRORS.SDRANGEL_UNSUPPORTED : ANGEL_STATES[angel.service];
    $("sdrangel-devices").replaceChildren(...(!angel.available || !angel.supported || (!devices.length && angel.receiver) ? [] : !devices.length ? ["No se ve ningún RTL-SDR, HackRF ni Airspy conectado a este PC."]
      : devices.map(({ name, ready, other }) => (ready ? `Receptor ${name}: listo.`
        : other ? `Receptor ${name}: Windows le ha puesto otro controlador. En el Administrador de dispositivos, desinstala ese dispositivo con su controlador y vuelve a conectarlo.` : `Receptor ${name}: falta su controlador.`))).map(text => el("p", text)));
    const seen = angel.receiver;
    const mhz = hz => (hz / 1e6).toLocaleString(undefined, { maximumFractionDigits: 6 });
    $("sdrangel-reading").textContent = seen ? `${seen.name} · ${mhz(seen.frequencyHz)} MHz · ± ${mhz(seen.spanHz / 2)} MHz` : "";
    show("reading", Boolean(seen));
    showAlert($("sdrangel-alert"), angel.failure ? (ERRORS[angel.failure] || GENERIC) : "");
    show("owner", angel.available && !angel.owner);
    show("setup", mine && off);
    show("start", mine && ["stopped", "silent", "idle"].includes(angel.service));
    show("disable", angel.available && angel.owner && !angel.phase && !off);
    show("driver", mine && devices.some(({ ready, other }) => !ready && !other));
    show("notice", mine && off && devices.length > 0 && !angel.foxsdr);
    $("radio-add-sdr").hidden = !devices.length || !$("radio-station").value || [...connections.values()].some(entry => entry.profile === SDR_PROFILE);
    if (angel.available) {
      const radio = $("sdrangel-radio");
      const chosen = angel.radio ?? (receiverChosen ? radio.value : angel.receiverRadio ?? radio.value);
      receiverChosen ||= Boolean(angel.receiverRadio);
      radio.replaceChildren(...angel.radios.map(id => el("option", id, { value: id })));
      radio.value = angel.radios.includes(chosen) ? chosen : angel.radios[0];
      if (!off) $("sdrangel-follow").checked = angel.follow;
      syncFollow();
      $("sdrangel-enable").textContent = angel.installed ? "Activar SDRangel" : "Instalar y activar SDRangel";
    }
    if (angel.phase || ["starting", "idle"].includes(angel.service)) angelTimer = setTimeout(() => { loadSdrangel().catch(() => {}); }, 2000);
  }

  const FOX_PHASES = {
    preparing: "Preparando FoxSDR…", downloading: "Descargando FoxSDR de su página oficial…", installing: "Instalando FoxSDR…",
    closing: "Cerrando FoxSDR…"
  };
  const FOX_STATES = {
    off: "FoxSDR no está activado.", on: "FoxSDR está en marcha.", starting: "FoxSDR está arrancando.", stopped: "FoxSDR está activado, pero cerrado.",
    silent: "FoxSDR está abierto, pero su web no responde. Revisa Web access en FoxSDR.",
    password: "FoxSDR está en marcha con contraseña: el agente no puede leer su estado."
  };
  let dxTimer = null;
  let foxTimer = null;
  async function loadDxCluster(v2 = true) {
    clearTimeout(dxTimer);
    const dx = await api("GET", "/api/admin/dxcluster");
    $("dxcluster-state").textContent = !v2 ? "Activa el modo multioperador para usar el cluster DX." : !dx.available ? "Arranca la estación para usar el cluster DX."
      : !dx.enabled ? "Cluster DX sin configurar." : dx.connected ? "Cluster DX conectado." : "Conectando con el cluster DX…";
    $("dxcluster-form").hidden = !dx.available || !dx.owner;
    $("dxcluster-owner").hidden = !dx.available || dx.owner;
    $("dxcluster-disable").hidden = !dx.enabled;
    if (dx.enabled && !$("dxcluster-form").contains(document.activeElement)) {
      $("dxcluster-host").value = dx.host;
      $("dxcluster-port").value = dx.port;
      $("dxcluster-call").value = dx.callsign;
    }
    if (dx.enabled && !dx.connected) dxTimer = setTimeout(() => { loadDxCluster().catch(() => {}); }, 3000);
  }

  async function loadFoxsdr(v2 = true) {
    clearTimeout(foxTimer);
    const fox = await api("GET", "/api/admin/foxsdr");
    const show = (id, on) => { $(id).hidden = !on; };
    const idle = fox.available && !fox.phase;
    const mounted = idle && fox.service !== "off";
    $("foxsdr-state").textContent = !v2 ? "Activa el modo multioperador para usar FoxSDR." : !fox.available ? "Arranca la estación para usar FoxSDR."
      : fox.phase ? FOX_PHASES[fox.phase] : !fox.supported && fox.service === "off" ? "En este sistema el agente no instala FoxSDR. Sigue la guía." : FOX_STATES[fox.service];
    const seen = fox.receiver;
    $("foxsdr-reading").textContent = seen ? [seen.frequencyHz === null ? null : `${(seen.frequencyHz / 1e6).toLocaleString(undefined, { maximumFractionDigits: 6 })} MHz`,
      seen.mode, seen.signalDb === null ? null : `${Math.round(seen.signalDb)} dB`].filter(Boolean).join(" · ") : "";
    show("foxsdr-reading", Boolean(seen));
    showAlert($("foxsdr-alert"), fox.failure ? (ERRORS[fox.failure] || GENERIC) : "");
    show("foxsdr-owner", fox.available && !fox.owner);
    show("foxsdr-setup", idle && fox.owner && fox.supported && fox.service === "off");
    show("foxsdr-start", mounted && fox.owner && fox.supported && fox.service === "stopped");
    show("foxsdr-disable", mounted && fox.owner);
    show("foxsdr-local", mounted && ["on", "password"].includes(fox.service));
    if (fox.port) $("foxsdr-local").href = `http://127.0.0.1:${fox.port}/`;
    if (fox.available) {
      const radio = $("foxsdr-radio");
      const chosen = fox.radio ?? radio.value;
      radio.replaceChildren(...fox.radios.map(id => el("option", id, { value: id })));
      radio.value = fox.radios.includes(chosen) ? chosen : fox.radios[0];
      $("foxsdr-enable").textContent = fox.installed ? "Activar FoxSDR" : "Instalar y activar FoxSDR";
    }
    if (fox.phase || fox.service === "starting") foxTimer = setTimeout(() => { loadFoxsdr().catch(() => {}); }, 2000);
  }

  async function loadRelay(v2) {
    $("admin-relay").hidden = !v2;
    if (!v2) return;
    const relay = await api("GET", "/api/admin/relay");
    $("relay-address").value = relay.address || "";
    $("relay-remove").hidden = !relay.configured;
    $("relay-state").textContent = !relay.configured ? "No hay relé configurado."
      : relay.connected ? "Relé conectado." : "Relé configurado, sin conexión.";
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

  // Only when the owner picks the model or the link: a saved radio with an empty field stays as it is.
  function suggestCableAudio() {
    if (!$("radio-audio-cable").hidden && !$("radio-audio").value) $("radio-audio").value = CABLE_AUDIO;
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
    // The (tr)uSDX has its sound in the same USB cable.
    const cable = profile?.id === TRUSDX_PROFILE && transport.value === "usb";
    $("radio-audio-cable").hidden = !cable;
    if (!cable && $("radio-audio").value === CABLE_AUDIO) $("radio-audio").value = "";
    const receiver = profile?.id === SDR_PROFILE;
    for (const id of ["radio-cat", "radio-sound", "radio-accessories"]) $(id).hidden = receiver;
    $("radio-usb-fields").hidden = !available || transport.value !== "usb";
    $("radio-lan-fields").hidden = !available || transport.value !== "bridge";
    $("radio-add").disabled = savingRadio || !available;
    $("radio-profile-info").textContent = receiver ? "Receptor SDR, solo recepción. SDRangel lo abre y le da la frecuencia, el modo y el sonido: actívalo en Ajustes → SDRangel." : profile ? [
      profile.source, profile.portType, profile.status,
      profile.setFrequency === false && "Sin ajuste de frecuencia declarado",
      profile.setMode === false && "Sin ajuste de modo declarado",
      !available && "Necesita un adaptador específico"
    ].filter(Boolean).join(" / ") : "";
  }

  // Only the devices that fit the chosen model; an unknown saved device stays listed so it is never dropped silently.
  function renderAccessories(profileId) {
    for (const [kind, id] of [["tuner", "radio-tuner"], ["amplifier", "radio-amplifier"]]) {
      const saved = savedAccessories?.[kind]?.device || "";
      const fitting = accessoryDevices.filter(device => device.kind === kind && (!device.fits || device.fits.includes(profileId)));
      const options = [el("option", "Ninguno", { value: "" }),
        ...fitting.map(device => el("option", device.maker + " " + device.model + (device.driver ? "" : " (sin control remoto)"), { value: device.id, translate: "no" }))];
      if (saved && !fitting.some(device => device.id === saved)) options.push(el("option", saved, { value: saved, translate: "no" }));
      $(id).replaceChildren(...options);
      $(id).value = saved;
    }
  }

  function accessoriesInput() {
    const watts = id => ($(id).value ? Number($(id).value) : undefined);
    const keep = savedAccessories?.amplifier || {};
    const amplifier = { ...(keep.operateAllowed ? { operateAllowed: true } : {}) };
    for (const key of ["host", "port", "model"]) if (keep[key] !== undefined) amplifier[key] = keep[key];
    if ($("radio-amplifier").value) amplifier.device = $("radio-amplifier").value;
    if (watts("radio-amplifier-watts") !== undefined) amplifier.outputW = watts("radio-amplifier-watts");
    const tuner = {};
    if ($("radio-tuner").value) tuner.device = $("radio-tuner").value;
    if (watts("radio-tuner-watts") !== undefined) tuner.ratedPowerW = watts("radio-tuner-watts");
    return { antenna: { kind: $("radio-antenna").value || "fixed" }, tuner, amplifier };
  }

  function selectRadio(stationId, radioId, connection) {
    editingRadio = Boolean(radioId);
    $("radio-probe-result").textContent = "";
    $("radio-editor-title").textContent = editingRadio ? "Configurar " + radioId : "Añadir radio";
    $("radio-id").value = radioId;
    $("radio-id").readOnly = editingRadio;
    currentRadio = radioId;
    $("radio-detail").hidden = false;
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
    savedAccessories = connection?.accessories || null;
    $("radio-antenna").value = savedAccessories?.antenna?.kind || "fixed";
    $("radio-tuner-watts").value = savedAccessories?.tuner?.ratedPowerW ?? "";
    $("radio-amplifier-watts").value = savedAccessories?.amplifier?.outputW ?? "";
    renderAccessories(profile?.id || "");
    renderRadioTransport();
    syncRadioDetail();
    void liveTick();
    (editingRadio ? $("radio-editor-title") : $("radio-id")).focus();
  }

  const openRadio = radioId => selectRadio(radioPanels.get(radioId)?.stationId ?? "", radioId, connections.get(radioId));

  async function sessionGone() {
    pollStopped = true;
    try { await refresh(); } catch { /* the next login refreshes the page */ }
  }

  function bind() {
    $("web-client-toggle").addEventListener("click", () => showWebClient($("web-client-frame").hidden));
    for (const [id, action] of [["https-start", "start"], ["https-check", "check"]]) {
      $(id).addEventListener("click", () => run(async () => {
        const button = $(id);
        button.disabled = true;
        try {
          const publication = await api("POST", `/api/admin/station/https/${action}`, {});
          if (action === "start") await refresh();
          renderHttps(publication);
        } finally { button.disabled = false; }
      }));
    }
    function clearProbe() { $("radio-probe-result").textContent = ""; }
    $("radio-host").addEventListener("input", clearProbe);
    $("radio-lan-port").addEventListener("input", clearProbe);
    $("radio-rigplane").addEventListener("click", () => {
      $("radio-host").value = "127.0.0.1";
      $("radio-lan-port").value = "4534";
      $("radio-probe-result").textContent = "Inicia el servidor CAT de RigPlane en 127.0.0.1:4534 para probar la conexión.";
    });
    $("radio-probe").addEventListener("click", () => {
      const probe = $("radio-probe");
      if (probe.disabled) return;
      probe.disabled = true;
      clearProbe();
      void run(async () => {
        const host = $("radio-host").value.trim();
        const port = Number($("radio-lan-port").value);
        if (!["127.0.0.1", "localhost"].includes(host)) throw new Error("La prueba CAT local requiere 127.0.0.1 o localhost.");
        $("radio-probe-result").textContent = "Consultando frecuencia, modo y PTT…";
        try {
          const result = await api("POST", "/api/admin/radio-probe-local", { port });
          if (host === $("radio-host").value.trim() && port === Number($("radio-lan-port").value)) {
            $("radio-probe-result").textContent = `${result.frequencyHz.toLocaleString("es-ES")} Hz · ${result.mode} · ${result.ptt ? "PTT activo" : "PTT inactivo"}`;
          }
        } catch (error) {
          clearProbe();
          throw error;
        }
      }).finally(() => { probe.disabled = false; });
    });
    for (const [index, name] of TABS.entries()) {
      $(`tab-${name}`).addEventListener("click", () => showTab(name));
      $(`tab-${name}`).addEventListener("keydown", event => {
        const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (!move || !connections.has(currentRadio)) return;
        event.preventDefault();
        const next = TABS[(index + move + TABS.length) % TABS.length];
        showTab(next);
        $(`tab-${next}`).focus();
      });
    }
    for (const [field, go] of [["login-pin", "login-go"], ["local-password", "local-go"], ["setup-pin", "setup-go"]]) {
      $(field).addEventListener("keydown", event => { if (event.key === "Enter") $(go).click(); });
    }
    $("radio-detect-audio").addEventListener("click", () => run(async () => {
      const { inputs } = await api("GET", "/api/admin/radio-audio-devices");
      $("radio-audio-devices").replaceChildren(...inputs.map(value => el("option", undefined, { value })));
      status(inputs.length ? "Entradas detectadas. Selecciona la que lleva el audio RX de la radio." : "No se detectaron entradas. Puedes indicar un dispositivo manualmente.");
      $("radio-audio").focus();
    }));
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
      renderAccessories($("radio-profile").value);
      renderRadioTransport();
      suggestCableAudio();
    });
    $("radio-transport").addEventListener("change", () => { renderRadioTransport(); suggestCableAudio(); });
    $("radio-new").addEventListener("click", () => selectRadio("", "", null));
    $("radio-add-sdr").addEventListener("click", () => run(async () => {
      const add = $("radio-add-sdr");
      if (add.disabled) return;
      add.disabled = true;
      try {
        let radioId = SDR_PROFILE;
        for (let n = 2; connections.has(radioId); n += 1) radioId = `${SDR_PROFILE}-${n}`;
        await api("POST", "/api/admin/radio-config", { stationId: $("radio-station").value, radioId, profile: SDR_PROFILE, transport: "bridge", endpoint: SDR_ENDPOINT });
        await refresh();
        openRadio(radioId);
        status("Receptor añadido. Reinicia el agente, dale permiso en Operadores y actívalo en Ajustes → SDRangel.");
      } finally { add.disabled = false; }
    }));
    $("sdrangel-radio").addEventListener("change", syncFollow);
    $("radio-detect").addEventListener("click", () => run(async () => {
      const { ports } = await api("GET", "/api/admin/radio-ports");
      const candidates = ports.filter(port => !port.nonCat);
      $("radio-ports").replaceChildren(...candidates.map(port => el("option", port.name, { value: port.port })));
      $("radio-detected-port").replaceChildren(el("option", "Selecciona un puerto", { value: "" }),
        ...candidates.map(port => el("option", port.port === port.name ? port.port : port.port + " / " + port.name, { value: port.port })));
      status(candidates.length ? "Puertos detectados. Elige el que usa CAT." : "No se detectaron puertos CAT. Puedes introducir el puerto manualmente.");
    }));
    $("setup-go").addEventListener("click", () => run(async () => { csrf = (await api("POST", "/api/admin/pin/setup", { pin: take("setup-pin"), code: take("setup-code") })).csrf; await refresh(); }));
    $("login-go").addEventListener("click", () => run(async () => { csrf = (await api("POST", "/api/admin/login", { pin: take("login-pin") })).csrf; await refresh(); }));
    $("local-go").addEventListener("click", () => run(async () => {
      csrf = (await api("POST", "/api/admin/local/login", {
        login: $("local-login").value.trim(), password: take("local-password")
      })).csrf;
      await refresh();
    }));
    const angelAct = action => () => run(async () => {
      showAlert($("sdrangel-alert"), "");
      try { await action(); } catch (error) { showAlert($("sdrangel-alert"), error.message); throw error; }
      await loadSdrangel();
      $("sdrangel-title").focus();
    });
    const angelEnable = angelAct(() => api("POST", "/api/admin/sdrangel/enable", { radio: $("sdrangel-radio").value, follow: $("sdrangel-follow").checked }));
    $("sdrangel-enable").addEventListener("click", angelEnable);
    $("sdrangel-start").addEventListener("click", angelEnable);
    $("sdrangel-driver").addEventListener("click", angelAct(() => api("POST", "/api/admin/sdrangel/driver", {})));
    $("sdrangel-disable").addEventListener("click", angelAct(() => api("POST", "/api/admin/sdrangel/disable", {})));
    $("sdrangel-go").addEventListener("click", () => { location.hash = "view-settings"; setTimeout(() => $("sdrangel-title").focus(), 0); });
    const dxAct = action => () => run(async () => {
      showAlert($("dxcluster-alert"), "");
      try { await action(); } catch (error) { showAlert($("dxcluster-alert"), error.message); throw error; }
      $("dxcluster-title").focus();
      await loadDxCluster();
    });
    $("dxcluster-form").addEventListener("submit", event => {
      event.preventDefault();
      dxAct(() => api("POST", "/api/admin/dxcluster/enable", { host: $("dxcluster-host").value.trim(), port: Number($("dxcluster-port").value), callsign: $("dxcluster-call").value.trim().toUpperCase() }))();
    });
    $("dxcluster-disable").addEventListener("click", dxAct(() => api("POST", "/api/admin/dxcluster/disable", {})));
    const foxAct = action => () => run(async () => {
      showAlert($("foxsdr-alert"), "");
      try { await action(); } catch (error) { showAlert($("foxsdr-alert"), error.message); throw error; }
      await loadFoxsdr();
      $("foxsdr-title").focus();
    });
    const foxEnable = () => api("POST", "/api/admin/foxsdr/enable", { radio: $("foxsdr-radio").value, acceptLicense: true });
    $("foxsdr-enable").addEventListener("click", foxAct(async () => {
      if (!$("foxsdr-license").checked) throw new Error("Elige una radio y acepta la licencia de FoxSDR.");
      await foxEnable();
    }));
    $("foxsdr-start").addEventListener("click", foxAct(foxEnable));
    $("foxsdr-disable").addEventListener("click", foxAct(() => api("POST", "/api/admin/foxsdr/disable", {})));
    $("local-add").addEventListener("click", () => run(async () => {
      await api("POST", "/api/admin/local/accounts", {
        login: $("local-new-login").value.trim(), password: take("local-new-password")
      });
      await refresh();
      status("Administrador local creado.");
    }));
    for (const provider of PROVIDERS) {
      const name = PROVIDER_NAMES[provider];
      const saveSettings = (fields, message) => run(async () => {
        renderFederation(await api("POST", "/api/admin/federation", { provider, ...fields }), provider);
        await refresh();
        status(message);
      });
      $(`fed-${provider}-save`).addEventListener("click", () => saveSettings(({
        google: () => ({ clientId: $("fed-google-client").value.trim(), secret: take("fed-google-secret").trim() }),
        microsoft: () => ({ clientId: $("fed-microsoft-client").value.trim() }),
        saml: () => ({ entryPoint: $("fed-saml-entry").value.trim(), idpIssuer: $("fed-saml-issuer").value.trim(), certificate: $("fed-saml-certificate").value })
      })[provider](), `${name} guardado. Ahora vincula una cuenta.`));
      $(`fed-${provider}-remove`).addEventListener("click", () => saveSettings({ remove: true }, `${name} quitado del panel.`));
      const begin = link => run(async () => {
        const { url } = await api("POST", "/api/admin/oidc/start", {
          provider, ...(link ? { login: $("fed-link-login").value } : {})
        });
        location.assign(url);
      });
      $(`oidc-${provider}`).addEventListener("click", () => begin(false));
      $(`oidc-link-${provider}`).addEventListener("click", () => begin(true));
    }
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
    $("radio-editor").addEventListener("submit", event => {
      event.preventDefault();
      const save = $("radio-add");
      if (save.disabled) return;
      savingRadio = true;
      save.disabled = true;
      void run(async () => {
        const transport = $("radio-transport").value;
        const host = $("radio-host").value.trim();
        const tcpPort = $("radio-lan-port").value;
        let endpoint = transport === "usb" ? $("radio-port").value.trim() :
          (host && tcpPort ? host + ":" + tcpPort : "");
        const baud = Number($("radio-baud").value) || undefined;
        const radioId = $("radio-id").value.trim();
        const profile = $("radio-profile").value;
        if (profile === SDR_PROFILE) endpoint = SDR_ENDPOINT;
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(radioId)) throw new Error(ERRORS.RADIO_INVALID);
        if (!profile || !endpoint) throw new Error("Selecciona el modelo e indica el puerto CAT.");
        const saved = await api("POST", "/api/admin/radio-config", {
          stationId: $("radio-station").value, radioId, profile, transport, endpoint,
          ...(transport === "usb" && baud !== undefined ? { baud } : {}),
          audioInput: profile === SDR_PROFILE ? "" : $("radio-audio").value.trim(),
          rtlIqPort: $("radio-iq-port").value ? Number($("radio-iq-port").value) : null,
          sdrangelSpectrumPort: $("radio-spectrum-port").value ? Number($("radio-spectrum-port").value) : null,
          sdrangelRfOffsetHz: $("radio-spectrum-offset").value ? Number($("radio-spectrum-offset").value) : null,
          sdrppServer: $("radio-sdrpp").checked,
          accessories: accessoriesInput()
        });
        await refresh();
        openRadio(radioId);
        status(saved.changed === false ? "Sin cambios: la conexión ya estaba guardada así y la TX queda como estaba." : "Radio guardada. Reinicia el agente para aplicar la conexión.");
      }).finally(() => {
        savingRadio = false;
        renderRadioTransport();
      });
    });
    $("invite-go").addEventListener("click", () => run(async () => {
      if ($("invite-go").disabled) return;
      $("invite-go").disabled = true;
      try {
        const { link, qr, spki, inviteId } = await api("POST", "/api/admin/invites", { operatorId: $("invite-operator").value });
        if ($("admin-panel").hidden) return;
        visibleInviteId = inviteId;
        $("invite-qr").src = qr;
        $("invite-link").textContent = link;
        $("invite-spki").textContent = spki || "";
        $("invite-result").hidden = false;
        inviteTimer = setTimeout(clearInvite, 300_000);
        watchEnrolments(300_000);
      } finally {
        if (!visibleInviteId) $("invite-go").disabled = false;
      }
    }));
    $("invite-cancel").addEventListener("click", () => run(async () => {
      if (!visibleInviteId) return;
      const cancel = $("invite-cancel");
      cancel.disabled = true;
      try {
        await finishInvite(visibleInviteId, "reject");
        $("invite-go").focus();
      } finally { cancel.disabled = false; }
    }));
    $("backup-go").addEventListener("click", () => run(async () => {
      const { file } = await api("POST", "/api/admin/backup", { password: take("backup-password") });
      status("Copia guardada junto a la configuración:", file);
    }));
    $("relay-save").addEventListener("click", () => run(async () => {
      await api("POST", "/api/admin/relay", { address: $("relay-address").value.trim(), secret: take("relay-secret") });
      status("Relé guardado. La TX de todas las radios queda apagada.");
      await loadRelay(true);
    }, $("relay-error")));
    $("relay-remove").addEventListener("click", () => run(async () => {
      await api("POST", "/api/admin/relay/remove", {});
      status("Relé quitado. La TX de todas las radios queda apagada.");
      await loadRelay(true);
    }, $("relay-error")));
    $("act-go").addEventListener("click", () => run(async () => {
      const { backupFile } = await api("POST", "/api/admin/activate", {
        agentName: $("act-agent").value, callsign: $("act-callsign").value, stationName: $("act-station").value,
        timeZone: $("act-zone").value, lanInterface: $("act-lan").value, password: take("act-password")
      });
      status("Modo multioperador activado. Arranca la estación cuando quieras. Copia del modo anterior:", backupFile);
      await refresh();
    }));
  }

  document.addEventListener("DOMContentLoaded", () => {
    $("foxsdr-url").addEventListener("input", event => {
      const link = $("foxsdr-open");
      link.hidden = true;
      link.removeAttribute("href");
      try {
        const url = new URL(event.target.value);
        const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
        if (!(localHttp || url.protocol === "https:") || url.username || url.password) return;
        link.href = url.href;
        link.hidden = false;
      } catch {
        // The link stays hidden while the URL is incomplete.
      }
    });
    bind();
    // Live "transmitting now" line of each radio; a failed poll leaves the page as it was. It is a background request, so
    // it never renews the session; once the session is gone it stops and the login view takes over.
    setInterval(async () => {
      if ($("admin-panel").hidden || document.hidden || pollStopped) return;
      try {
        const { radios } = await api("GET", "/api/admin/radios/tx");
        for (const entry of radios) {
          const node = document.querySelector(`[data-tx-now="${CSS.escape(entry.radioId)}"]`);
          if (node) showTransmitting(node, entry.transmitting);
          const unlock = document.querySelector(`[data-unlock="${CSS.escape(entry.radioId)}"]`);
          if (unlock) unlock.hidden = entry.blocked !== true;
        }
      } catch (error) {
        if (error.code !== "ADMIN_SESSION") return;
        await sessionGone();
      }
    }, 5000);
    // Chained, not an interval: a slow answer never piles up requests.
    const liveLoop = () => setTimeout(async () => { try { await liveTick(); } finally { liveLoop(); } }, 1000);
    liveLoop();
    globalThis.addEventListener?.("hashchange", () => { showView(); globalThis.scrollTo?.(0, 0); });
    setInterval(showSessionLeft, 1000);
    $("admin-session-renew").addEventListener("click", () => run(refresh));
    run(async () => {
      await refresh();
      if (new URLSearchParams(location.search).get("oidc") === "linked") status("Identidad federada vinculada.");
    });
  }, { once: true });
})();
