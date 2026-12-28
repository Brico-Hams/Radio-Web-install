"use strict";

// Clickjacking guard: a meta CSP cannot set frame-ancestors, so refuse to run framed.
if (window.top !== window.self) {
  const notice = document.createElement("p");
  notice.append("Esta herramienta no puede ejecutarse dentro de un marco. ");
  const link = document.createElement("a");
  link.href = location.href;
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = "Abrir en una pestaña nueva";
  notice.append(link);
  document.getElementById("app").replaceChildren(notice);
  throw new Error("Bricohams: framed context, initialization stopped");
}

const tools = {
  opengd77: {
    name: "OpenGD77",
    subtitle: "Codeplug y canales",
    tag: "DMR + FM",
    icon: "GD",
    short: "Edita canales FM y DMR de tu radio OpenGD77.",
    // [target, label, one-sentence help, optional planning tab]; targets are selectors for pages that scroll.
    actions: [
      [".backups-panel", "Copia de seguridad", "Guarda una copia de tu radio y revisa las anteriores."],
      ["#radio-operations", "Canales", "Lee, edita y guarda los canales de la radio."],
      ["#planning-panel", "Repetidores y contactos", "Busca repetidores y prepara contactos.", "repeaters"],
      ["#planning-panel", "Satélite", "Calcula pases y prepara las memorias del satélite.", "sat"]
    ],
    description: "Lee el codeplug y la calibración de radios compatibles. Edita canales FM y DMR localmente; las escrituras quedan bloqueadas sin respaldo completo del firmware.",
    url: "https://grid.radio/opengd77/",
    action: "Abrir OpenGD77 CPS",
    firmware: "El equipo debe tener instalado el firmware OpenGD77 correspondiente a su modelo.",
    models: [
      ["MK22", "GD-77 / DM-1801 / RD-5R", "WebUSB. En Windows, comprueba el controlador WinUSB indicado por el CPS."],
      ["STM32", "MD-UV380 / MD-UV390 (GPS) / MD-9600 / MD-2017 / DM-1701", "WebUSB. En Windows, comprueba el controlador WinUSB indicado por el CPS. MD-UV390 (GPS): misma plataforma que MD-UV380; backup completo con OpenGD77 ya instalado. MD-9600/RT90: usa el panel «Copia MD-9600» (Web Serial con el controlador de puerto COM de OpenGD77, o WebUSB con WinUSB); no se asume que valga lo del MD-UV380."],
      ["SERIAL", "Baofeng DM-32 / UV008", "Web Serial. Utiliza el puerto serie USB; no necesita el controlador WinUSB del grupo anterior."]
    ],
    features: ["Conexión USB / Serial", "Copia automática de calibración", "Editor de canales existentes", "Lectura del codeplug estándar"],
    guides: [
      ["Preparar y conectar", [
        "Comprueba el modelo y el firmware instalado. No instales una imagen destinada a otro equipo.",
        "Conecta el cable de datos y enciende la radio normalmente.",
        "Abre el CPS y selecciona el mismo grupo de radio elegido aquí.",
        "Pulsa Connect y elige tu dispositivo en el permiso del navegador.",
        "Utiliza Read antes de editar y guarda una copia del codeplug original."
      ]],
      ["Configurar canales", [
        "En Channels, crea o edita el nombre, la frecuencia RX y la frecuencia TX.",
        "Selecciona FM o DMR. Para DMR, revisa Color Code, Time Slot y el contacto.",
        "Organiza los canales en Zones y comprueba las frecuencias antes de escribir.",
        "Guarda una copia local. Write modifica la radio: confirma el equipo conectado en el CPS."
      ]],
      ["Copias y archivos", [
        "Utiliza Save para guardar el codeplug JSON desde el CPS.",
        "Export permite guardar un archivo binario G77; no es un firmware Quansheng.",
        "Para recuperar una configuración, abre el archivo en el CPS y revisa su compatibilidad antes de escribir."
      ]]
    ]
  },
  quansheng: {
    name: "Quansheng",
    subtitle: "Multiboot y Multiconfig",
    tag: "F4HWN",
    icon: "UV",
    short: "Instala firmware, guarda copias, edita canales y sigue satélites.",
    // [view, label, one-sentence help]; targets are Quansheng views.
    actions: [
      ["conexion", "Copia de seguridad", "Guarda una copia de tu radio y revisa las anteriores."],
      ["firmware", "Instalar firmware", "Pon un firmware F4HWN oficial o propio en la radio."],
      ["canales", "Canales", "Lee, edita y envía los canales de tu radio."],
      ["satelites", "CAT / Satélite", "Sintoniza la radio siguiendo un satélite."]
    ],
    description: "Consulta y verifica slots de UV-K1 y UV-K5 V3 compatibles. Modifica slots y bancos solo tras respaldar la calibración, la Flash externa y Main.",
    url: "#qs-native-menu",
    action: "Abrir herramientas Bricohams",
    firmware: "Multiboot requiere F4HWN v6.0.0 o posterior con soporte Multiboot. No es compatible con cualquier UV-K5.",
    models: [
      ["UV-K1", "Quansheng UV-K1 (PY32F071)", "Web Serial. Cable USB-C de datos o cable USB-serie compatible de doble conector."],
      ["UV-K5-V3", "Quansheng UV-K5 V3 (PY32F071)", "Web Serial. Comprueba que sea V3 y que use el MCU PY32F071, no una revisión anterior."],
      ["TK-11", "Quansheng TK-11 (AP8048)", "Web Serial a 38400 baudios. Se gestiona en el panel TK-11 de Herramientas: ajustes, canales y copia de memoria. Sin firmware."]
    ],
    features: ["4 slots editables + Main protegido", "Restablecer bancos CFG 1-4", "CRC después de instalar", "Backup Flash con lectura física y CRC"],
    guides: [
      ["Multiboot", [
        "Haz una copia de calibración y de los canales. La copia Flash completa requiere una compilación con lectura física y CRC; el nombre Labs o la versión no lo garantizan.",
        "Inicia normalmente con F4HWN compatible. Usa Actualizar ranuras en esta web; no uses DFU para gestionar slots.",
        "Elige un firmware F4HWN estable v6.x compatible, un slot del 1 al 4 y, opcionalmente, un nombre de hasta 15 caracteres.",
        "Instalar aquí borra, escribe y verifica el slot. No desconectes el cable. El límite de imagen por slot es 118 KiB.",
        "Para cambiar de firmware, apaga y enciende manteniendo solo MENU (M), no PTT. Selecciona el slot y confirma dos veces con M.",
        "Main (M) está protegido. No apagues durante Init Main ni durante Writing / Verify."
      ]],
      ["Multiconfig", [
        "Por defecto, Main utiliza CFG M y los slots 1 a 4 utilizan CFG 1 a CFG 4.",
        "Cada banco conserva sus canales, nombres, VFO, listas de escaneo y ajustes. La calibración y otros recursos son compartidos.",
        "Para cambiar solo de configuración, abre SetCfg en el menú de la propia radio, elige un banco y confirma con M dos veces.",
        "SetCfg carga el banco sin cambiar de firmware ni reiniciar. Comprueba las etiquetas SLOT y CFG en SysInf.",
        "El cambio persiste al apagar, pero seleccionar un firmware desde Multiboot vuelve a asociarlo con su banco predeterminado.",
        "Erase FW no elimina el banco de configuración. No confundas borrar firmware con restablecer ajustes."
      ]],
      ["Copias y recuperación", [
        "Calibration guarda datos específicos de tu unidad. No restaures la calibración de otra radio.",
        "Una imagen CHIRP guarda los canales y ajustes que entiende su driver; no sustituye la copia de calibración.",
        "External Flash requiere una compilación con lectura física y CRC. Su restauración preserva la calibración ya presente en el equipo de destino.",
        "DFU se utiliza para Flash Firmware: radio apagada, mantén PTT al encender y suéltalo antes de conectar el cable.",
        "Nunca coloques firmware stock o v5.x en slots Multiboot: puede impedir volver al selector."
      ]]
    ]
  }
};

const BRAND = { name: "Bricohams", product: "Radio Workspace", repository: "https://github.com/Brico-Hams/Radio-Web-install" };
const page = document.body.dataset.page;
const current = tools[page];
const helpTemplate = document.getElementById("help-content");
const anytoneTemplate = document.getElementById("anytone-content");
const ftx1Template = document.getElementById("ftx1-content");
const icomTemplate = document.getElementById("icom-content");
const stationTemplate = document.getElementById("station-content");
const ferriteTemplate = document.getElementById("ferrite-content");
const external = 'target="_blank" rel="noopener noreferrer"';
// Quansheng shows one view at a time (no in-page anchors); the other pages keep scrolling to the step.
const steps = page === "quansheng"
  ? [["Conexión y copias", "conexion"], ["Canales", "canales"], ["Firmware", "firmware"], ["Herramientas", "herramientas"], ["Seguimiento CAT de satélites", "satelites"]]
  : [["Conexión y copias", "#connection"], ["Codeplug", "#radio-operations"], ["Canales y contactos", "#planning-panel"], ["Satélites", "#planning-panel", "sat"], ["Firmware", ".firmware-panel"]];
// Blocks of each Quansheng view; [data-group] are the h2 sections of #radio-operations, grouped at start-up.
const VIEWS = {
  conexion: [".detail-grid", ".backups-panel", "#log-panel", "#main > .notice", "#main > .sources"],
  canales: ["#radio-operations", '[data-group="canales"]', "#planning-panel"],
  satelites: ["#radio-operations", '[data-group="cat"]', "#planning-panel"],
  firmware: ["#official-firmware", "#precompiled-panel", "#precompiled-apps-panel", "#radio-operations", '[data-group="slots"]', '[data-group="apps"]', "#custom-firmware"],
  herramientas: ["#qs-native-menu", "#qs-native-tools", "#qs-factory-native", "#qs-live-panel", "#qs-rf-panel", "#tk11-panel", "#radio-operations", '[data-group="ardf"]', '[data-group="espectro"]']
};
const VIEW_TABS = { canales: "repeaters", satelites: "sat" };
let currentView = null;
const MODELS = [["opengd77", "OpenGD77"], ["quansheng", "Quansheng"], ["anytone", "AnyTone Beta"], ["ftx1", "Yaesu FTX-1"], ["icom", "Icom transversores"]];
const isModel = MODELS.some(([key]) => key === page);
const modelName = key => MODELS.find(([id]) => id === key)?.[1] ?? null;
const STORAGE_LAST_RADIO = "bricohams.lastRadio";
const STORAGE_STATION = "bricohams.station";
// Task groups of each family that link to anchors existing at runtime (see setupViews/navigate for Quansheng).
const RADIO_TASKS = {
  opengd77: [["Conexión y copias", "opengd77.html#connection"], ["Codeplug", "opengd77.html#radio-operations"], ["Canales y contactos", "opengd77.html#planning-panel"]],
  quansheng: [["Conexión y copias", "quansheng.html#connection"], ["Canales", "quansheng.html#radio-operations"], ["Herramientas", "quansheng.html#qs-native-menu"], ["Seguimiento CAT de satélites", "quansheng.html#plan-sat"]]
};
// Entries marked data-desktop-only are removed unless runtime.json reports the desktop app (mode "local").
const DESKTOP_ONLY = " data-desktop-only";
const navItem = (file, label, key, extra = "", children = "", itemAttrs = "") =>
  `<li${itemAttrs}><a href="${file}"${page === key ? ' aria-current="page"' : ""}${extra}>${label}</a>${children}</li>`;
const nav = (key, label) => navItem(`${key}.html`, label, key);
const sidebarNav = () => `<nav aria-label="Navegación principal"><ul class="nav-list">${navItem("index.html", "Inicio", "home")}${navItem("herramientas.html", "Estación", "estacion", page === "herramientas" ? ' class="nav-ancestor"' : "",
  `<ul class="nav-sub" aria-label="Herramientas de estación">${navItem("herramientas.html", "Herramientas de radio", "herramientas", "", "", DESKTOP_ONLY)}${navItem("remoto.html", "Remote shack", "remoto", "", "", DESKTOP_ONLY)}</ul>`, DESKTOP_ONLY)}${navItem("satelites.html", "Satélites", "satelites")}${navItem("antenna.html", "Antenas", "antenas")}${navItem("radios.html", "Radios", "radios", isModel ? ' class="nav-ancestor"' : "",
  `<ul class="nav-sub" aria-label="Modelos de radio">${nav("opengd77", "OpenGD77")}${nav("quansheng", "Quansheng")}${nav("anytone", "AnyTone Beta")}${nav("ftx1", "Yaesu FTX-1")}${nav("icom", "Icom transversores")}</ul>`)}${navItem("station.html", "Estación remota (host/agente Python)", "station")}${navItem("ferrite.html", "Ferrite RT-950", "ferrite")}${navItem("ayuda.html", "Ayuda", "ayuda")}</ul></nav>`;
function readStorage(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function storedStation() {
  const station = readStorage(STORAGE_STATION);
  const valid = station && Number.isFinite(station.latitude) && Math.abs(station.latitude) <= 90 &&
    Number.isFinite(station.longitude) && Math.abs(station.longitude) <= 180 &&
    Number.isFinite(station.heightM) && station.heightM >= -500 && station.heightM <= 9000;
  return valid ? station : null;
}
if (isModel) {
  try { localStorage.setItem(STORAGE_LAST_RADIO, page); } catch { /* storage unavailable */ }
}

function card(key, tool) {
  return `<article class="tool-card ${key}">
    <div class="card-top"><span class="device-icon" aria-hidden="true">${tool.icon}</span><span class="pill">${tool.tag}</span></div>
    <h2>${tool.name}</h2>
    <p class="card-description">${tool.short}</p>
    <a class="button ${key === "opengd77" ? "primary" : "secondary"}" href="${key}.html">Entrar al espacio <span aria-hidden="true">&rarr;</span></a>
    <p class="card-note">${key === "opengd77" ? "Radios compatibles con OpenGD77" : "Solo UV-K1 / UV-K5 V3 compatibles"}</p>
  </article>`;
}

const eyebrow = '<p class="eyebrow accent">RADIOAFICIÓN · HAZLO TÚ MISMO</p>';
const anytoneCard = `<article class="tool-card anytone"><div class="card-top"><span class="device-icon" aria-hidden="true">AT</span><span class="pill">BETA</span></div><h2>AnyTone Beta</h2><p class="card-description">Prepara canales FM/DMR y AM aérea. Sin USB.</p><a class="button secondary" href="anytone.html">Entrar al editor AnyTone</a></article>`;
const ftx1Card = `<article class="tool-card ftx1"><div class="card-top"><span class="device-icon" aria-hidden="true">FT</span><span class="pill">BETA</span></div><h2>Yaesu FTX-1</h2><p class="card-description">Lee, edita y copia memorias y menú por CAT USB.</p><a class="button secondary" href="ftx1.html">Entrar al editor FTX-1</a></article>`;
const icomCard = `<article class="tool-card icom"><div class="card-top"><span class="device-icon" aria-hidden="true">IC</span><span class="pill">SIN PROBAR</span></div><h2>Icom transversores</h2><p class="card-description">Prepara el firmware personalizado IC-705 / IC-9700 en tu navegador.</p><a class="button secondary" href="icom.html">Abrir la página Icom</a></article>`;

function lastRadio() {
  try {
    const key = localStorage.getItem(STORAGE_LAST_RADIO);
    return modelName(key) ? key : null;
  } catch { return null; }
}

function taskList(key) {
  return RADIO_TASKS[key] ? `<ul class="task-list" aria-label="Tareas de ${modelName(key)}">${RADIO_TASKS[key].map(([label, href]) => `<li><a href="${href}">${label}</a></li>`).join("")}</ul>` : "";
}

function radios() {
  const families = [...Object.entries(tools).map(([key, tool]) => [key, card(key, tool)]), ["anytone", anytoneCard], ["ftx1", ftx1Card], ["icom", icomCard]];
  return `<header class="page-head">${eyebrow}<h1>Radios</h1><p class="page-lead">Elige tu familia de radio y entra en la tarea que necesitas.</p></header>
  <p><a class="button secondary" href="dm32-backup.html">Baofeng DM-32UV: copias y configuración</a></p>
  <section id="families" class="cards radio-families" aria-label="Familias de radio">${families.map(([key, html]) => `<div class="radio-family">${html}${taskList(key)}</div>`).join("")}</section>`;
}

function home() {
  const last = lastRadio();
  const yourRadio = last
    ? `<div class="home-actions"><a class="button primary" href="${last}.html">Continuar con ${modelName(last)}</a><a class="button secondary" href="radios.html">Elegir otra radio</a></div>`
    : `<p>Elige tu radio para ver sus herramientas</p><div class="home-actions"><a class="button primary" href="radios.html">Elegir radio</a></div>`;
  return `<header class="page-head">${eyebrow}<h1>Inicio</h1></header>
  <section id="home-next-pass" class="panel home-panel" aria-live="polite" aria-labelledby="home-next-pass-title"><h2 id="home-next-pass-title">Próximo pase</h2><div id="home-next-pass-body"></div></section>
  <section id="home-your-radio" class="panel home-panel" aria-labelledby="home-your-radio-title"><h2 id="home-your-radio-title">Tu radio</h2>${yourRadio}</section>
  <section class="panel home-panel"><h2>Estación remota</h2><a class="button secondary" href="station.html">Conectar con tu host</a></section>
  <aside class="notice"><span class="notice-icon" aria-hidden="true">!</span><div><h2>Parecidas por fuera. Diferentes por dentro.</h2><p>OpenGD77 y F4HWN no son firmware intercambiables. Confirma el modelo, la revisión de hardware y el firmware antes de conectar o escribir.</p></div></aside>
  <section class="steps-summary" aria-label="Cómo empezar"><div><span>01</span><h3>Conecta</h3><p>Elige tu familia y pulsa Conectar radio.</p></div><div><span>02</span><h3>Reconocemos tu radio</h3><p>Verás su nombre y su firmware.</p></div><div><span>03</span><h3>Elige una acción</h3>  <p>Sin copia verificada, no se escribe.</p></div></section>
    <p class="card-note home-help"><a href="ayuda.html">Primeros pasos y ayuda</a> &middot; <a href="ayuda-quansheng.html#puesta-en-marcha-de-0-a-100">Quansheng de 0 a 100 %</a> &middot; <a href="ayuda-atlas-uv-k5-v3.html">Atlas técnico UV-K5 V3</a> &middot; <a href="ayuda-firmwares.html">Biblioteca de firmware</a></p>`;
}

function detail(tool) {
  return `<a class="back" href="index.html">&larr; Todos los espacios</a>
    <section class="detail-hero"><p class="eyebrow accent">RADIOAFICIÓN · HAZLO TÚ MISMO <span class="pill">${tool.tag}</span></p><h1>${tool.name}<span>${tool.subtitle}</span></h1><p>${tool.description}</p><button id="advanced-toggle" class="button secondary" type="button" aria-pressed="false">Mostrar opciones avanzadas</button></section>
       <p class="op-legend">Rojo: escribe en la radio. Azul: prepara datos locales. Discontinuo: edita datos locales. Sin marca: solo consulta.</p>
    <div class="detail-grid">
      <section id="connection" class="panel connection"><div class="section-heading"><span class="step-badge">01</span><h2>Conecta tu radio</h2></div>
        <p class="muted">Elige el modelo y pulsa Conectar radio. Antes de escribir se guarda una copia.</p>
        <label for="model">Tu radio</label>
        <select id="model"><option value="">Selecciona tu equipo</option>${tool.models.map(([id, name]) => `<option value="${id}">${name}</option>`).join("")}</select>
        <p id="model-help" class="model-help" role="status">Selecciona un modelo para consultar su conexión.</p>
        <label class="check"><input id="confirmed" type="checkbox"><span>He comprobado el modelo y el firmware. Autorizo leer la radio y guardar automáticamente copias locales.</span></label>
        <button id="radio-connect" class="button primary big" type="button" disabled>Conectar radio</button>
        <button id="backup-retry" class="button primary" type="button" hidden disabled>Reintentar copia</button>
        <p id="radio-detected" class="radio-detected" role="status">Radio detectada: ninguna.</p>
        <button id="radio-disconnect" class="button secondary" type="button" disabled>Desconectar</button>
        <p id="radio-status" class="model-help" role="status">Sin conexión.</p>
        <label for="radio-progress">Progreso de la operación</label>
        <progress id="radio-progress" max="1" value="0"></progress>
        <p id="backup-status" class="card-note" role="status">Escrituras bloqueadas: sin copia verificada.</p>
        <p id="quick-hint" class="card-note">Al conectar, aquí verás las acciones para tu radio.</p>
        <div id="quick-actions-panel" hidden><h3>¿Qué quieres hacer?</h3>
          <ul class="quick-actions">${tool.actions.map(([target, label, help, tab]) => `<li><button type="button" class="quick-action" data-go="${target}"${tab ? ` data-tab="${tab}"` : ""}><strong>${label}</strong><span>${help}</span></button></li>`).join("")}</ul></div>
        <details id="advanced" class="qs-advanced"><summary>Avanzado</summary>
          <div class="firmware-note"><strong>Firmware necesario</strong><p>${tool.firmware}</p></div>
          <label class="check"><input id="pro-mode" type="checkbox"><span><strong>Modo PRO (esta sesión)</strong>: autorizo la lectura y las acciones que pulse sin confirmaciones adicionales. Debo seleccionar el modelo correcto. No desactiva CRC, permisos USB ni la protección de Main; el respaldo solo se puede omitir con la casilla expresa de abajo.</span></label>
          <label class="check"><input id="pro-skip-backup" type="checkbox" disabled><span><strong>PRO: omitir copia de seguridad</strong> (solo Quansheng). Escribir sin copia puede dejar la radio inservible si algo falla.</span></label>
          <button id="launch" class="button primary" type="button" disabled>${tool.action} <span aria-hidden="true">&nearr;</span></button>
          <p class="card-note">Alternativa externa. Desconecta aquí antes de abrir otra herramienta; esta no hereda la protección de nuestras copias.</p>
          <p id="launch-status" role="status" class="muted"></p>
        </details>
      </section>
      <section class="panel guide"><div class="section-heading"><span class="step-badge">02</span><h2>Guías de las referencias</h2></div>
        <div class="guide-tabs" role="group" aria-label="Seleccionar guía">${tool.guides.map(([title], index) => `<button type="button" class="guide-tab" data-guide="${index}" aria-pressed="${index === 0}">${title}</button>`).join("")}</div>
        <h3 id="guide-title"></h3><ol id="guide-steps" class="guide-steps"></ol>
        ${page === "quansheng" ? '<div class="bank-map" aria-label="Asociación predeterminada de slots y bancos"><span>M &rarr; CFG M</span><span>1 &rarr; CFG 1</span><span>2 &rarr; CFG 2</span><span>3 &rarr; CFG 3</span><span>4 &rarr; CFG 4</span></div><p class="card-note">Esquema de referencia; no representa el estado de una radio conectada.</p>' : ""}
      </section>
    </div>
    ${page === "opengd77" ? `<section class="panel" id="cps-web-capabilities" data-advanced-only><h2>OpenGD77 CPS: disponibilidad real en web</h2>
      <p>Esta web funciona en HTTPS sin instalar el servidor Node. No equivale al CPS completo. Chrome/Edge de escritorio y permiso USB/Serial son necesarios para acceder a una radio; algunos sistemas necesitan un controlador. Abrir el CPS externo no comparte nuestras protecciones.</p>
      <div class="table-scroll"><table><thead><tr><th>Función</th><th>Estado en esta web</th></tr></thead><tbody>
        <tr><td>Abrir, guardar y editar codeplug estándar 128 KiB</td><td>Disponible en navegador: canales FM/DMR, borrado y referencias de zonas/listas</td></tr>
        <tr><td>Contactos privados RadioID</td><td>Importar user.csv en navegador. Consulta directa bloqueada por CORS del proveedor; descarga e importación por API solo en servidor local</td></tr>
        <tr><td>Salas / grupos BrandMeister</td><td>Consulta e importación directa en web por prefijo TG. No activa salas ni configura el hotspot</td></tr>
        <tr><td>Repetidores RepeaterBook</td><td>Importar JSON autorizado en web. Consulta API autenticada necesita servidor; no se exponen tokens en Pages</td></tr>
        <tr><td>Satélites / TLE / pases / Doppler</td><td>Disponible en navegador con lista publicada, cálculo local y edición de lista SAT o memorias RX</td></tr>
        <tr><td>Identificación y respaldo automático</td><td>Antes de otras operaciones de radio: identificación, calibración y codeplug. La copia es parcial: falta firmware MCU original</td></tr>
        <tr><td>Respaldo del firmware MCU instalado</td><td>NO disponible con protocolo integral verificado por modelo. No se sustituye por firmware descargado ni por el codeplug</td></tr>
        <tr><td>MD-9600 / RT90: copia completa verificada (SPI NOR, calibración de fábrica, flash MCU)</td><td>Panel dedicado «Copia MD-9600»: solo lectura, dos lecturas por rango, COPIA COMPLETA / PARCIAL / FALLIDA. Instalación del firmware BricoHams MD9600: CANDIDATA - NO FLASHEAR, sin instalador. Probado solo con una radio simulada; sin validar en hardware</td></tr>
        <tr><td>Leer nuevamente, capturar pantalla, escribir, borrar o restaurar en radio</td><td>Bloqueado sin respaldo integral persistido y verificado, también en PRO</td></tr>
        <tr><td>Flasheo, calibrar/restaurar, voces, base masiva DMR, ajustes generales, editor de zonas completo y canales extendidos</td><td>No implementado aquí; consultar CPS compatible. No se afirma paridad total</td></tr>
      </tbody></table></div>
      <p>El firmware comercial de fábrica ya sustituido por OpenGD77 no puede recuperarse leyendo el firmware actualmente instalado. Conserva una copia previa de tu unidad. No se ha validado hardware OpenGD77 en esta sesión.</p>
    </section>` : ""}
    ${page === "opengd77" ? `<section class="panel" id="md9600-panel" aria-label="Copia MD-9600 RT90"></section>` : ""}
    <section id="radio-operations" class="panel operations" aria-label="Operaciones reales"></section>
    <section class="panel backups-panel"><h2>Copias locales de esta web</h2><p class="muted">Se guardan en IndexedDB en este navegador y origen. Expórtalas: borrar datos del navegador elimina las copias locales. Incluyen canales y otros datos privados; no las publiques.</p><button id="refresh-backups" class="button secondary" type="button">Actualizar historial</button><ul id="backup-list"></ul></section>
    <section id="log-panel" class="panel"><h2>Registro de operaciones</h2><pre id="radio-log" role="log" aria-label="Registro local"></pre></section>
    <aside class="notice"><span class="notice-icon" aria-hidden="true">!</span><div><h2>Beta: antes de escribir, verifica.</h2><p>En fase de validación: lectura USB probada en una unidad declarada UV-K5 V3 con F4HWN v6.0.0; no se han probado escrituras físicas ni radios OpenGD77. No es una certificación de todos los modelos. La selección de modelo Quansheng es manual. No cierres ni desconectes durante una operación.</p></div></aside>
    <section class="sources"><h2>Documentación de referencia</h2><a href="ayuda.html#drivers">Controladores USB y solución de errores</a><a href="${tool.url}" ${external}>${tool.action} &nearr;</a>${page === "quansheng" ? `<a href="ayuda-quansheng.html#puesta-en-marcha-de-0-a-100">Puesta en marcha de 0 a 100 %</a><a href="ayuda-atlas-uv-k5-v3.html">Atlas técnico UV-K5 V3: hardware, protocolos y esquemas</a><a href="https://github.com/armel/uv-k1-k5v3-firmware-custom/wiki/Multiboot-and-Multiconfig" ${external}>Multiboot y Multiconfig &nearr;</a><a href="https://github.com/armel/uv-k1-k5v3-firmware-custom/wiki/UV-Studio" ${external}>Guía de UV Studio &nearr;</a><a id="studio-link" href="https://brico-hams.github.io/Bricohams-Studio/" ${external}>Bricohams Quansheng Studio (UV-K1 / UV-K5 V3) &nearr;</a>` : ""}</section>`;
}

document.getElementById("app").innerHTML = `
  <aside class="sidebar" id="sidebar">
    <button id="nav-close" class="button secondary nav-close" type="button">Cerrar menú</button>
    <a class="brand" href="index.html" aria-label="Bricohams Radio Workspace: inicio"><img class="brand-logo" src="bricohams-logo.png" alt="Bricohams" width="1200" height="446"><span class="brand-product">${BRAND.product.toUpperCase()}</span></a>
    <p class="nav-label">TU ESTACIÓN</p>${sidebarNav()}
    ${current ? `<p class="nav-label">PASOS</p><nav class="steps" aria-label="Pasos de este espacio">${steps.map(([label, target, tab], index) => page === "quansheng"
      ? `<button type="button" class="step-view" data-view="${target}"><span class="step-num" aria-hidden="true">${index}</span>${label}</button>`
      : `<a href="${target.startsWith("#") ? target : "#radio-operations"}" data-step="${target}"${tab ? ` data-tab="${tab}"` : ""}><span class="step-num" aria-hidden="true">${index}</span>${label}</a>`).join("")}</nav>` : ""}
    <div class="sidebar-bottom"><span class="local-dot"></span> USB / Serial local<p>Sin envío de datos a servidores.<br>Copias antes de escribir.</p></div>
  </aside>
  <div id="nav-backdrop" class="nav-backdrop" hidden></div>
  <div class="workspace"><header class="topbar">
    <button id="nav-toggle" class="button secondary nav-toggle" type="button" aria-controls="sidebar" aria-expanded="false"><span aria-hidden="true">&#9776;</span> Menú</button>
    <div class="topbar-left"><span class="crumb">${BRAND.name} <span class="breadcrumb">/ ${current ? current.name : ferriteTemplate ? "Ferrite RT-950" : stationTemplate ? "Estación remota (host/agente Python)" : anytoneTemplate ? "AnyTone Beta" : ftx1Template ? "Yaesu FTX-1" : icomTemplate ? "Icom transversores" : helpTemplate ? "Ayuda y soporte" : page === "satelites" ? "Satélites" : page === "antenas" ? "Antenas" : page === "herramientas" ? "Estación / Herramientas de radio" : page === "radios" ? "Radios" : "Inicio"}</span></span>${current ? '<span class="topbar-status"><span class="status-dot" aria-hidden="true"></span><span id="topbar-status">Sin conexión.</span></span>' : ""}</div>
    <div class="topbar-right"><span class="pill">BETA - EN VALIDACIÓN</span><span id="mode-badge" class="mode-badge"></span><span class="local-badge">SIN CUENTA &middot; SIN SUBIDAS</span>${current ? '<button id="topbar-connect" class="button primary topbar-connect" type="button" disabled><span aria-hidden="true">⌁</span> Conectar</button>' : ""}</div></header>
  <main id="main">${current ? detail(current) : stationTemplate || ferriteTemplate || helpTemplate || anytoneTemplate || ftx1Template || icomTemplate || page === "satelites" || page === "antenas" || page === "herramientas" ? "" : page === "radios" ? radios() : home()}</main>  <footer><span>&copy; 2026 ${BRAND.name} ${BRAND.product} <span class="muted">/ RADIOAFICIÓN · HAZLO TÚ MISMO / <a href="https://bricohams.org" target="_blank" rel="noopener noreferrer">bricohams.org</a> / Anatol EA5KAO, Diego EA5JEF, Pedro Roca Molina / GPL-3.0-or-later / Sin garantía</span></span><span><a href="ayuda-referencias.html">Documentación de referencia</a> &middot; <a href="ayuda.html#inicio">Instalar en local</a> &middot; <a href="ayuda.html">Ayuda y soporte</a> &middot; <a href="${BRAND.repository}" target="_blank" rel="noopener noreferrer">Código fuente</a> &middot; No afiliado a OpenGD77, grid.radio, F4HWN ni Quansheng.</span></footer></div>`;
// Below 900px the sidebar is a drawer opened by the menu button; the top bar height feeds scroll-padding-top.
{
  const sidebar = document.getElementById("sidebar"), toggle = document.getElementById("nav-toggle");
  const close = document.getElementById("nav-close"), backdrop = document.getElementById("nav-backdrop");
  const topbar = document.querySelector(".topbar");
  const setOpen = (open, restoreFocus) => {
    if (open) sidebar.setAttribute("data-open", ""); else sidebar.removeAttribute("data-open");
    backdrop.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    if (open) close.focus(); else if (restoreFocus) toggle.focus();
  };
  toggle.addEventListener("click", () => setOpen(!sidebar.hasAttribute("data-open")));
  close.addEventListener("click", () => setOpen(false, true));
  backdrop.addEventListener("click", () => setOpen(false, true));
  sidebar.addEventListener("click", event => { if (event.target.closest && event.target.closest("a, .step-view")) setOpen(false); });
  document.addEventListener("keydown", event => { if (event.key === "Escape" && sidebar.hasAttribute("data-open")) setOpen(false, true); });
  const syncTopbar = () => document.documentElement.style.setProperty("--topbar-h", `${topbar.offsetHeight}px`);
  syncTopbar();
  if (typeof ResizeObserver === "function") new ResizeObserver(syncTopbar).observe(topbar);
  else globalThis.addEventListener("resize", syncTopbar);
}
if (anytoneTemplate) {
  document.getElementById("main").append(anytoneTemplate.content.cloneNode(true));
  globalThis.RadioWorkspace.mountAnytoneUI();
}

if (ferriteTemplate) {
  document.getElementById("main").replaceChildren(ferriteTemplate.content.cloneNode(true));
  globalThis.RadioWorkspace.mountFerriteUI();
}

if (stationTemplate) {
  document.getElementById("main").replaceChildren(stationTemplate.content.cloneNode(true));
  globalThis.RadioWorkspace.mountStationUI();
}

if (ftx1Template) {
  document.getElementById("main").append(ftx1Template.content.cloneNode(true));
  globalThis.RadioWorkspace.mountFtx1UI();
}

if (icomTemplate) document.getElementById("main").append(icomTemplate.content.cloneNode(true));

if (helpTemplate) {
  document.getElementById("main").append(helpTemplate.content.cloneNode(true));
  if (location.hash.length > 1) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  const filter = document.getElementById("help-filter");
  const status = document.getElementById("help-filter-status");
  const fold = value => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  filter.addEventListener("input", () => {
    const query = fold(filter.value.trim());
    let visible = 0;
    document.querySelectorAll("[data-help]").forEach(section => {
      const items = section.querySelectorAll("details, tbody tr");
      let match = !query || fold(section.querySelector("h2").textContent).includes(query);
      items.forEach(item => {
        const hit = !query || match || fold(item.textContent).includes(query);
        item.hidden = !hit;
        if (hit && query && item.tagName === "DETAILS") item.open = true;
      });
      match = match || !query || fold(section.textContent).includes(query);
      section.hidden = !match;
      if (match) visible++;
    });
    status.textContent = query ? `${visible} secciones coinciden con "${filter.value.trim()}".` : "";
  });
}

if (current) {
  const model = document.getElementById("model");
  const confirmed = document.getElementById("confirmed");
  const pro = document.getElementById("pro-mode");
  const launch = document.getElementById("launch");
  const update = () => {
    const selection = current.models.find(([id]) => id === model.value);
    const api = selection && (page === "quansheng" || selection[0] === "SERIAL") ? "serial" : "usb";
    const available = api in navigator;
    document.getElementById("model-help").textContent = selection
      ? `${selection[2]} ${available ? "Este navegador expone la API requerida; se solicitarán permisos al conectar." : "La API requerida no está disponible. Utiliza Chrome o Edge de escritorio en localhost o HTTPS."}`
      : "Selecciona un modelo para consultar su conexión.";
    launch.disabled = !selection || !(confirmed.checked || pro.checked);
  };
  model.addEventListener("change", update);
  confirmed.addEventListener("change", update);
  pro.addEventListener("change", update);
  if (globalThis.RadioWorkspace) globalThis.RadioWorkspace.mountRadioUI(page);
  if (page === "quansheng") globalThis.RadioWorkspace?.mountTK11UI?.(document.getElementById("main"));
  launch.addEventListener("click", () => {
    if (launch.disabled) return;
    if (page === "quansheng") {
      const panel = document.getElementById(model.value === "TK-11" ? "tk11-panel" : "qs-native-menu");
      showView("herramientas");
      panel.tabIndex = -1;
      panel.scrollIntoView({ block: "start" });
      panel.focus({ preventScroll: true });
      document.getElementById("launch-status").textContent = "Herramientas propias en esta página. No se ha abierto otra web ni conectado la radio.";
      return;
    }
    window.open(current.url, "_blank", "noopener,noreferrer");
    const status = document.getElementById("launch-status");
    status.textContent = "Si el navegador bloqueó la nueva pestaña, utiliza este enlace: ";
    const link = document.createElement("a");
    link.href = current.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = current.action;
    status.append(link);
  });
  function showGuide(index) {
    const [title, steps] = current.guides[index];
    document.getElementById("guide-title").textContent = title;
    document.getElementById("guide-steps").replaceChildren(...steps.map(text => {
      const item = document.createElement("li");
      item.textContent = text;
      return item;
    }));
    document.querySelectorAll("[data-guide]").forEach(button => {
      button.setAttribute("aria-pressed", String(Number(button.dataset.guide) === index));
    });
  }
  document.querySelectorAll("[data-guide]").forEach(button => button.addEventListener("click", () => showGuide(Number(button.dataset.guide))));
  showGuide(0);
  // Topbar mirrors the section's connect button and status; the section stays the source of truth.
  const radioConnect = document.getElementById("radio-connect");
  const radioStatus = document.getElementById("radio-status");
  const topConnect = document.getElementById("topbar-connect");
  const topStatus = document.getElementById("topbar-status");
  const mirror = () => {
    topConnect.disabled = radioConnect.disabled;
    topStatus.textContent = radioStatus.textContent;
    topStatus.dataset.error = radioStatus.dataset.error ?? "";
  };
  new MutationObserver(mirror).observe(radioConnect, { attributes: true, attributeFilter: ["disabled"] });
  new MutationObserver(mirror).observe(radioStatus, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["data-error"] });
  mirror();
  topConnect.addEventListener("click", () => radioConnect.click());
  document.querySelectorAll("[data-step]").forEach(link => link.addEventListener("click", event => {
    const target = document.querySelector(link.dataset.step);
    if (!target) return;
    event.preventDefault();
    if (link.dataset.tab) document.querySelector(`[data-plan-tab="${link.dataset.tab}"]`)?.click();
    target.tabIndex = -1;
    target.scrollIntoView({ block: "start" });
    target.focus({ preventScroll: true });
  }));
  if (page === "quansheng") setupViews();
  document.querySelectorAll("[data-go]").forEach(button => button.addEventListener("click", () => {
    const target = button.dataset.go;
    if (page === "quansheng") { showView(target); return; }
    if (button.dataset.tab) document.querySelector(`[data-plan-tab="${button.dataset.tab}"]`)?.click();
    const node = document.querySelector(target);
    if (!node) return;
    node.tabIndex = -1;
    node.scrollIntoView({ block: "start" });
    node.focus({ preventScroll: true });
  }));
  // Advanced sections (slots, apps, ARDF, spectrum, factory, raw tools) stay hidden until requested or PRO is on.
  const advancedToggle = document.getElementById("advanced-toggle");
  const setAdvanced = on => {
    document.body.toggleAttribute("data-advanced", on);
    advancedToggle.setAttribute("aria-pressed", String(on));
    advancedToggle.textContent = on ? "Ocultar opciones avanzadas" : "Mostrar opciones avanzadas";
  };
  advancedToggle.addEventListener("click", () => setAdvanced(!document.body.hasAttribute("data-advanced")));
  pro.addEventListener("change", () => { if (pro.checked) setAdvanced(true); });
}

// Operation kinds by the first Spanish verb of the label: write > prepare > edit; anything else only consults.
const OPERATION_KINDS = [
  [/^(Escribir|Instalar|Restaurar|Borrar|Vaciar|Enviar|Grabar)/i, "write"],
  [/^(Preparar|A[nñ]adir|Cargar|Importar|Generar)/i, "prepare"],
  [/^(Editar|Mover|Copiar|Insertar)/i, "edit"]
];
function tagOperations(container) {
  for (const button of container.querySelectorAll("button:not([data-op], .quick-action, .guide-tab, .step-view, [data-go])")) {
    const kind = OPERATION_KINDS.find(([pattern]) => pattern.test(button.textContent.trim()));
    if (kind) button.dataset.op = kind[1];
  }
}
if (isModel) {
  const main = document.getElementById("main");
  tagOperations(main);
  // Runs before the translation observer, so labels are still the Spanish source text.
  new MutationObserver(() => tagOperations(main)).observe(main, { childList: true, subtree: true });
}

// Pages that scroll (no Quansheng views) honour in-page task links such as opengd77.html#connection.
if (current && page !== "quansheng" && location.hash.length > 1) {
  let anchor = null;
  try { anchor = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch { /* malformed hash */ }
  if (anchor) {
    anchor.tabIndex = -1;
    anchor.scrollIntoView({ block: "start" });
    anchor.focus({ preventScroll: true });
  }
}

function mountNextPass() {
  const body = document.getElementById("home-next-pass-body");
  if (!body) return;
  const SOURCES = ["data/satellites.json", "data/channel-templates/satellites.json"];
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const anchorTo = (href, label, kind) => {
    const link = make("a", `button ${kind}`, label);
    link.href = href;
    return link;
  };
  const show = (...nodes) => body.replaceChildren(...nodes);
  const actions = (...links) => { const row = make("div", "home-actions"); row.append(...links); return row; };
  const message = (text, ...links) => show(make("p", "home-pass-message", text), actions(...links));
  const toSatellites = () => anchorTo("satelites.html", "Ir a Satélites", "secondary");
  const ageText = fetchedAt => {
    const hours = Math.max(0, Math.floor((Date.now() - Date.parse(fetchedAt)) / 3600000));
    return hours < 48 ? `${hours} h` : `${Math.floor(hours / 24)} d`;
  };

  const station = storedStation();
  if (!station) {
    message("Configura tu ubicación para ver el próximo pase.", anchorTo("satelites.html#ubicacion", "Configurar ubicación", "primary"));
    return;
  }
  const R = globalThis.RadioWorkspace;
  if (!R || typeof R.predictPasses !== "function") {
    message("No se pudieron cargar los datos orbitales. Abre Satélites para ver más detalles.", toSatellites());
    return;
  }
  show(make("p", "home-pass-message", "Calculando el próximo pase..."));

  const observer = { latitude: station.latitude, longitude: station.longitude, height: station.heightM / 1000 };
  let file = null;
  let timer = null;
  const stop = () => { if (timer !== null) { clearInterval(timer); timer = null; } };

  async function loadFile() {
    for (const url of SOURCES) {
      try {
        const response = await fetch(url, { cache: "no-cache" });
        if (response.ok) return R.validateSatellitesFile(await response.json());
      } catch { /* try the next source */ }
    }
    return null;
  }

  function findNext(now) {
    const start = Math.floor(now / 60000) * 60000 - 15 * 60000;
    let usable = 0;
    let best = null;
    for (const sat of file.satellites) {
      try {
        R.validateSatelliteEntry(sat, now);
        const { passes } = R.predictPasses(sat, observer, { start, hours: 24, minimum: 10 });
        usable++;
        for (const pass of passes) {
          if (pass.los.time > now && (!best || pass.aos.time < best.aos)) best = { sat, aos: pass.aos.time, los: pass.los.time, max: pass.maximum.elevation };
        }
      } catch { /* expired or unpropagable orbital data: skipped */ }
    }
    return { usable, best };
  }

  function clock(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const pad = value => String(value).padStart(2, "0");
    return `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total % 3600 / 60))}:${pad(total % 60)}`;
  }

  function refresh() {
    stop();
    const now = Date.now();
    const { usable, best } = findNext(now);
    if (!usable) {
      message(`Los datos orbitales tienen ${ageText(file.fetchedAt)} de antigüedad y están caducados. Actualiza la lista en Satélites.`, toSatellites());
      return;
    }
    if (!best) {
      message("No hay pases de 10 grados o más en las próximas 24 horas.", toSatellites());
      return;
    }
    const start = new Date(best.aos);
    const today = start.toDateString() === new Date(now).toDateString();
    const lang = document.documentElement.lang || "es";
    const time = start.toLocaleString(lang, { ...(today ? {} : { weekday: "short", day: "numeric", month: "short" }), hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
    const fact = (label, value) => {
      const row = make("div");
      row.append(make("dt", "", label), value);
      return row;
    };
    const value = (text, className) => make("dd", className, text);
    const countdown = make("span", "tabular", clock(best.aos - now));
    countdown.setAttribute("role", "timer");
    const countdownValue = make("dd");
    countdownValue.append(countdown);
    const countdownRow = fact("Empieza en", countdownValue);
    const label = countdownRow.firstChild;
    const status = value("Próximo");
    const facts = make("dl", "pass-facts");
    facts.append(fact("Satélite", value(best.sat.name)), fact("Hora de inicio", value(time, "tabular")), countdownRow,
      fact("Elevación máxima", value(`${Math.round(best.max)}°`, "tabular")), fact("Estado", status));
    show(facts, actions(anchorTo(`satelites.html#pase=${best.sat.norad}-${Math.round(best.aos)}`, "Ver el pase en Satélites", "secondary")));
    let wasLive = false;
    const tick = () => {
      const current = Date.now();
      if (current >= best.los) { refresh(); return; }
      const live = current >= best.aos;
      if (live !== wasLive) {
        wasLive = live;
        label.textContent = live ? "Termina en" : "Empieza en";
        status.textContent = live ? "En curso" : "Próximo";
      }
      countdown.textContent = clock((live ? best.los : best.aos) - current);
    };
    timer = setInterval(tick, 1000);
    tick();
  }

  setTimeout(async () => {
    file = await loadFile();
    if (!body.isConnected) return;
    if (!file) { message("No se pudieron cargar los datos orbitales. Abre Satélites para ver más detalles.", toSatellites()); return; }
    refresh();
  }, 0);
}
if (page === "home") mountNextPass();

// Shows only the blocks of one view; everything else in <main> stays in the DOM but is not displayed.
function applyView(name) {
  const main = document.getElementById("main");
  const wanted = new Set(VIEWS[name].flatMap(selector => [...main.querySelectorAll(selector)]));
  for (const block of [...main.children, ...main.querySelectorAll("#radio-operations > .ops-group")]) {
    if (block.matches("a.back, .detail-hero")) continue;
    block.toggleAttribute("data-view-off", !wanted.has(block));
  }
}
function showView(name, focus = null) {
  if (!VIEWS[name]) return;
  currentView = name;
  applyView(name);
  document.querySelectorAll("[data-view]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.view === name)));
  if (VIEW_TABS[name]) document.querySelector(`[data-plan-tab="${VIEW_TABS[name]}"]`)?.click();
  const target = focus || document.getElementById("main");
  target.tabIndex = -1;
  target.scrollIntoView({ block: "start" });
  target.focus({ preventScroll: true });
}
function setupViews() {
  const operations = document.getElementById("radio-operations");
  document.getElementById("planning-panel").before(operations);
  const groups = [[/^CAT RX/, "cat"], [/ARDF/, "ardf"], [/Espectro/, "espectro"], [/Slots|Ranuras/, "slots"], [/^Apps/, "apps"], [/^Canales/, "canales"]];
  let group = null;
  for (const node of [...operations.children]) {
    if (node.tagName === "H2" || !group) {
      group = document.createElement("div");
      group.className = "ops-group";
      group.dataset.group = groups.find(([pattern]) => pattern.test(node.textContent.trim()))?.[1] ?? "otros";
      if (["ardf", "espectro", "slots", "apps"].includes(group.dataset.group)) group.dataset.advancedOnly = "";
      operations.insertBefore(group, node);
    }
    group.append(node);
  }
  document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => showView(button.dataset.view)));
  document.querySelectorAll("#qs-factory-native, #precompiled-apps-panel").forEach(panel => panel.setAttribute("data-advanced-only", ""));
  const viewFor = target => {
    if (target.closest("#plan-sat, #plan-sat-map")) return "satelites";
    if (target === operations) return "canales";
    return Object.keys(VIEWS).find(name => VIEWS[name].some(selector =>
      selector !== "#radio-operations" && target.closest(selector)));
  };
  const navigate = hash => {
    let id;
    try { id = decodeURIComponent(hash.slice(1)); }
    catch (error) { console.warn("Bricohams: invalid section URL", error); return false; }
    const target = document.getElementById(id);
    const view = target && viewFor(target);
    if (!view) return false;
    showView(view, target);
    if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
    return true;
  };
  // In-page links (tool menu, help shortcuts) switch to the view that holds their target instead of scrolling the page.
  document.getElementById("main").addEventListener("click", event => {
    const link = event.target.closest('a[href^="#"]');
    if (link && navigate(link.getAttribute("href"))) event.preventDefault();
  });
  // Panels mounted later (live viewer, RF log) follow the current view.
  new MutationObserver(() => { if (currentView) applyView(currentView); }).observe(document.getElementById("main"), { childList: true });
  if (!navigate(location.hash)) showView("conexion");
  window.addEventListener("hashchange", () => navigate(location.hash));
}

(globalThis.RadioWorkspace?.runtime ?? Promise.resolve({ mode: "web" })).then(({ mode }) => {
  document.body.dataset.mode = mode;
  document.getElementById("mode-badge").textContent = mode === "local" ? "Local · instalado" : "Web · GitHub Pages";
  if (mode !== "local") document.querySelectorAll("[data-desktop-only]").forEach(item => item.remove());
  // The installers ship a pinned copy of Studio; the static site links to its own GitHub Pages origin.
  const studio = document.getElementById("studio-link");
  if (studio && mode === "local") {
    studio.href = "studio.html";
    studio.removeAttribute("target");
    studio.textContent = "Bricohams Quansheng Studio incluido (UV-K1 / UV-K5 V3)";
  }
});
