(function (root) {
  "use strict";
  const R = root.RadioWorkspace;
  function mountCountryTemplates({ container, action, download, addChannels, loadPasses, nativeProfile = "" }) {
    container.innerHTML = `<h3>2. Elegir plantilla</h3>
      <p>Elige país y zona, revisa la selección y añádela al archivo local. La radio no se modifica.</p>
      <div class="template-filters">
        <div><label for="country-template">País</label><select id="country-template"></select></div>
        <div><label for="region-template">Región / estado</label><select id="region-template"><option value="">Todas las regiones</option></select></div>
        <div><label for="profile-template">Modelo de destino</label><select id="profile-template"></select></div>
      </div>
      <label for="search-template">Buscar indicativo o localidad</label><input id="search-template" type="search" maxlength="80">
      <label class="check"><input id="airport-template" type="checkbox" checked> Añadir aeropuertos (AM solo RX, 118-136.975 MHz)</label>
      <label class="check"><input id="pmr-template" type="checkbox" checked> Añadir PMR446 (16 canales solo RX)</label>
      <label class="check"><input id="cb-template" type="checkbox"> Añadir CB 27 MHz (40 canales AM y FM, solo RX, última zona con PMR446; solo España y modelos que reciben 27 MHz)</label>
      <label class="check"><input id="sat-template" type="checkbox"> Añadir memorias de satélites FM (solo RX)</label>
      <p>PMR446 no autoriza transmitir con un walkie de radioaficionado. Las memorias SAT no contienen horarios ni seguimiento Doppler. Los aeropuertos son frecuencias publicadas, no para navegación.</p>
      <p id="template-coverage" role="status"></p>
      <p id="template-profile-note" role="status"></p>
      <ul id="template-zones" role="status" aria-label="Zonas de la radio"></ul>
      <div class="operation-buttons"><button id="template-select" type="button" class="button secondary">Seleccionar resultados (max. 1024)</button><button id="template-clear" type="button" class="button secondary">Quitar selección</button></div>
      <div class="table-scroll template-preview"><table><thead><tr><th>Elegir</th><th>Nombre</th><th>RX MHz</th><th>Localidad</th></tr></thead><tbody id="template-preview"></tbody></table></div>
      <div class="operation-buttons"><button id="template-previous" type="button" class="button secondary">Anterior</button><span id="template-page" role="status"></span><button id="template-next" type="button" class="button secondary">Siguiente</button></div>
      <p id="template-count" role="status"></p>
      <div class="operation-buttons"><button id="template-add" type="button" class="button primary">Añadir selección al archivo local</button><button id="template-export" type="button" class="button secondary">Descargar selección para el modelo</button></div>
      <details class="template-pass-panel"><summary>Pases del mes por zona</summary>
        <p>Previsión orientativa, no operativa. Solo días restantes del mes UTC. Más de 7 días desde el TLE: provisional. Recalcula con tu posición y TLE reciente antes de usar.</p>
        <label for="template-pass-zone">Ciudad / punto de referencia</label><select id="template-pass-zone"></select>
        <p id="template-pass-position"></p>
        <div class="operation-buttons"><button id="template-pass-show" type="button" class="button secondary">Ver pases de referencia</button><button id="template-pass-export" type="button" class="button secondary">Descargar pases JSON</button><button id="template-pass-radio" type="button" class="button primary" hidden>Cargar pases en la radio (SAT)</button></div>
        <p id="template-pass-radio-note" hidden>Graba hasta 64 pases futuros en el banco CFG activo de la imagen Bricohams Satélites y pone en hora UTC su reloj de pases. En la radio: SAT RX y tecla 0. Usa preferiblemente el cálculo de 7 días para tu posición.</p>
        <details><summary>Recalcular para mi posición</summary>
          <label for="template-lat">Latitud</label><input id="template-lat" type="number" min="-90" max="90" step="any">
          <label for="template-lon">Longitud</label><input id="template-lon" type="number" min="-180" max="180" step="any">
          <button id="template-recalculate" type="button" class="button secondary">Recalcular mes (solo previsión)</button>
          <button id="template-week" type="button" class="button secondary">Calcular 7 días para mi posición</button>
        </details>
        <p id="template-pass-status" role="status"></p>
        <div class="table-scroll template-preview"><table><thead><tr><th>Satélite</th><th>Inicio UTC</th><th>Fin UTC</th><th>Elevación max.</th><th>Provisional</th></tr></thead><tbody id="template-pass-rows"></tbody></table></div>
        <div class="operation-buttons"><button id="template-pass-previous" type="button" class="button secondary">Anterior</button><span id="template-pass-page"></span><button id="template-pass-next" type="button" class="button secondary">Siguiente</button></div>
      </details>
      <details class="template-repeater-panel"><summary>Plantillas de repetidores</summary>
        <p>Archivos ya preparados para cada radio. Los repetidores se graban solo RX. Los países marcados como pendiente de fuente no tienen datos y no se pueden descargar.</p>
        <div class="template-filters">
          <div><label for="repeater-radio">Radio</label><select id="repeater-radio"></select></div>
          <div><label for="repeater-country">País o zona</label><select id="repeater-country"></select></div>
        </div>
        <div class="operation-buttons"><button id="repeater-download" type="button" class="button secondary">Descargar</button><button id="repeater-apply" type="button" class="button primary">Aplicar</button></div>
        <p id="repeater-status" role="status"></p>
      </details><p id="template-status" role="status"></p>`;
    const $ = id => container.querySelector(`#${id}`);
    for (const country of R.TEMPLATE_COUNTRIES) $("country-template").add(new Option(country.name, country.code));
    if (nativeProfile === "opengd77") $("profile-template").add(new Option("OpenGD77 (archivo local abierto)", "opengd77"));
    for (const [id, profile] of Object.entries(R.TEMPLATE_PROFILES)) $("profile-template").add(new Option(profile.label, id));
    $("profile-template").value = nativeProfile || "radicodex";
    let file = null, airports = null, guide = null, forecast = null, satellites = null, entries = [], passRows = [], passSource = null;
    // Shared country list for web, desktop and Android (scripts/build-template-availability.cjs); null when it cannot be read.
    const availabilityPromise = fetch("data/channel-templates/availability.json", { signal: AbortSignal.timeout(30000) })
      .then(response => response.ok ? response.json() : null).catch(() => null);
    let page = 0, passPage = 0, request = 0, previewRequest = 0, blocked = false, calculating = false;
    const selected = new Set(), cache = new Map();
    const text = (id, value) => { $(id).textContent = value; };
    async function json(name) {
      if (cache.has(name)) {
        const existing = cache.get(name);
        const date = existing.generatedAt || existing.fetchedAt;
        if (Date.now() - Date.parse(date) <= 86400000 &&
          (!name.endsWith("-passes") || existing.month === new Date().toISOString().slice(0, 7))) return existing;
        cache.delete(name);
      }
      const response = await fetch(`data/channel-templates/${name}.json`, { signal: AbortSignal.timeout(30000) });
      R.assert(response.ok, `Plantilla no disponible: HTTP ${response.status} (${name}).`);
      const data = await response.json();
      cache.set(name, data);
      return data;
    }
    function run(label, handler) {
      return action(label, async () => {
        try { await handler(); }
        catch (error) { text("template-status", `ERROR: ${error.message}`); throw error; }
      });
    }
    function on(id, label, handler) { $(id).addEventListener("click", () => run(label, handler)); }
    function updateButtons() {
      $("template-add").disabled = blocked || !file || !selected.size || !nativeProfile || $("profile-template").value !== nativeProfile;
      $("template-export").disabled = blocked || !selected.size;
      $("template-recalculate").disabled = blocked || calculating || !file;
      $("template-week").disabled = blocked || calculating || !file;
      $("template-pass-radio").disabled = blocked || calculating || !passRows.length;
    }
    function render() {
      $("template-preview").replaceChildren();
      const pages = Math.max(1, Math.ceil(entries.length / 50));
      page = Math.min(page, pages - 1);
      for (const entry of entries.slice(page * 50, (page + 1) * 50)) {
        const row = document.createElement("tr"), choice = document.createElement("td"), checkbox = document.createElement("input");
        checkbox.type = "checkbox"; checkbox.checked = selected.has(entry.key); checkbox.disabled = blocked;
        checkbox.setAttribute("aria-label", `Seleccionar ${entry.name}`);
        checkbox.addEventListener("change", () => { checkbox.checked ? selected.add(entry.key) : selected.delete(entry.key); count(); });
        choice.append(checkbox); row.append(choice);
        for (const value of [entry.name, R.templateModulation(entry) === "AM" ? `${entry.rx} AM` : entry.rx, entry.city || entry.region || "SAT / PMR"]) {
          const cell = document.createElement("td"); cell.textContent = value; row.append(cell);
        }
        $("template-preview").append(row);
      }
      text("template-page", `${page + 1} / ${pages}`);
      $("template-previous").disabled = page === 0;
      $("template-next").disabled = page + 1 >= pages;
      count();
    }
    const PROFILE_NOTES = {
      radicodex: "RadiCodex: CSV de referencia con modulación y RX_Only explícitos. No programa ninguna radio.",
      rt950pro: "Radtel RT-950 Pro: CSV FM/AM de referencia; no hay contrato de importación verificado ni posiciones de memoria, y no se genera archivo CPS.",
      uvk5v3: "UV-K5 V3: FM y AM solo RX con bloqueo de TX en la memoria; CSV compatible con CHIRP o carga al archivo local.",
      d878: "AT-D878: proyecto Bricohams AnyTone solo FM; no hay AM y no se genera archivo CPS.",
      ftx1: "FTX-1: CSV FM/AM de referencia. El editor CAT no garantiza el bloqueo de TX por memoria.",
      opengd77: "OpenGD77: solo FM; se omiten los canales AM."
    };
    function count() {
      const profile = $("profile-template").value, chosenEntries = entries.filter(entry => selected.has(entry.key));
      const exportable = Object.hasOwn(R.TEMPLATE_PROFILES, profile) && chosenEntries.length > 0;
      const prepared = exportable ? R.templateZonePlan(profile, chosenEntries) : R.prepareTemplateExport(profile, chosenEntries);
      const reasons = Object.entries(prepared.reasons).map(([reason, total]) => `${reason} ${total}`).join(", ");
      text("template-count", `${selected.size} seleccionados / ${entries.length} resultados.`);
      text("template-profile-note", `${PROFILE_NOTES[profile]} ${chosenEntries.length ? `${prepared.accepted.length} representables; ${prepared.omitted} omitidos${reasons ? ` (${reasons})` : ""}.` : ""}`);
      $("template-zones").replaceChildren(...(exportable ? prepared.zones : []).map(zone => {
        const item = document.createElement("li");
        item.textContent = `Zona ${zone.index}: ${zone.name} (canales: ${zone.channels.length})`;
        return item;
      }));
      updateButtons();
    }
    async function preview() {
      if (!file) return;
      const current = ++previewRequest, country = file;
      entries = []; selected.clear(); page = 0; render();
      if ($("sat-template").checked && !satellites) satellites = await json("satellites");
      if (current !== previewRequest || country !== file) return;
      entries = R.countryTemplateChannels(file, { region: $("region-template").value, query: $("search-template").value,
        pmr: $("pmr-template").checked, cb: $("cb-template").checked && $("country-template").value === "ES", satellites: $("sat-template").checked ? satellites : null,
        airports: $("airport-template").checked ? airports : null, guide: $("airport-template").checked ? guide : null });
      selected.clear(); page = 0;
      render();
    }
    async function load() {
      const id = ++request, code = $("country-template").value;
      previewRequest++;
      file = null; airports = null; guide = null; forecast = null; passSource = null; entries = []; selected.clear(); passRows = [];
      $("region-template").replaceChildren(new Option("Todas las regiones", ""));
      $("template-pass-zone").replaceChildren(); render(); renderPasses();
      const pmr = R.TEMPLATE_COUNTRIES.find(country => country.code === code).pmr;
      $("pmr-template").disabled = !pmr; $("pmr-template").checked = pmr;
      $("cb-template").disabled = code !== "ES"; if (code !== "ES") $("cb-template").checked = false;
      text("template-coverage", "Cargando plantilla...");
      const availability = (await availabilityPromise)?.countries.find(item => item.code === code);
      // Known airport-only countries have no repeater file to fetch; without the index, try the file and fall back to airports.
      let countryData = null;
      if (!availability || availability.repeaters > 0) {
        try { countryData = R.validateCountryTemplate(await json(code), code); }
        catch (error) { if (availability) throw error; }
      }
      let airportData = null, airportError = "", guideData = null;
      try { airportData = R.validateAirportTemplate(await json(`${code}-airports`), code); }
      catch (error) { airportError = error.message; }
      const data = R.resolveCountryTemplate(countryData, airportData);
      // Optional primary airport source (Spain only); a missing or invalid file falls back to OurAirports alone.
      if (airportData && code === "ES") {
        try { guideData = R.validateAirbandGuide(await json("ES-airband-guide")); }
        catch { guideData = null; }
      }
      if (id !== request) return;
      file = data; airports = airportData; guide = guideData;
      $("airport-template").disabled = !airports;
      for (const region of file.regions) {
        const total = file.channels.filter(entry => entry.regionId === region.id).length +
          (airports ? airports.frequencies.filter(entry => airports.airports[entry.ident].regionId === region.id).length : 0);
        $("region-template").add(new Option(`${region.name} (${total})`, region.id));
      }
      text("template-coverage", `${data.airportsOnly ? "Sin plantilla de repetidores para este país (sin fuente verificada): no hay repetidores FM." :
        `${file.channels.length} repetidores FM disponibles. HearHam.com · ${file.fetchedAt.slice(0, 10)}. Cobertura parcial; no es un registro nacional completo.`} ${airports ?
        `${airports.frequencies.length} frecuencias AM de ${Object.keys(airports.airports).length} aeropuertos (OurAirports, dominio público) · ${airports.fetchedAt.slice(0, 10)}; ${airports.rejected.total} excluidas. Cobertura parcial.` :
        `Aeropuertos no disponibles: ${airportError}`}`);
      await preview();
      text("template-status", "Selecciona una región o busca una localidad. Ningún canal se selecciona automáticamente.");
    }
    function renderPasses() {
      const pages = Math.max(1, Math.ceil(passRows.length / 50));
      passPage = Math.min(passPage, pages - 1);
      $("template-pass-rows").replaceChildren();
      for (const pass of passRows.slice(passPage * 50, (passPage + 1) * 50)) {
        const row = document.createElement("tr");
        for (const value of [pass.name, new Date(pass.start).toISOString(), new Date(pass.end).toISOString(),
          `${pass.elevation}°`, pass.tentative ? "Si" : "No"]) {
          const cell = document.createElement("td"); cell.textContent = value; row.append(cell);
        }
        $("template-pass-rows").append(row);
      }
      text("template-pass-page", `${passPage + 1} / ${pages}`);
      $("template-pass-previous").disabled = passPage === 0;
      $("template-pass-next").disabled = passPage + 1 >= pages;
      updateButtons();
    }
    function useZone() {
      const zone = forecast?.zones.find(item => item.id === $("template-pass-zone").value);
      if (!zone) return;
      $("template-lat").value = zone.latitude; $("template-lon").value = zone.longitude;
      passRows = zone.passes.filter(pass => pass.end > Date.now()); passPage = 0;
      passSource = { ...forecast, zones: [{ ...zone, passes: passRows }] };
      text("template-pass-position", `${zone.name}: ${zone.latitude}, ${zone.longitude} · UTC`);
      text("template-pass-status", `${passRows.length} pases. ${forecast.month} · ${forecast.generatedAt}. Solo previsión; no usar para CAT.`);
      renderPasses();
    }
    on("template-pass-show", "Ver pases de referencia", async () => {
      const code = $("country-template").value;
      const data = await json(`${code}-passes`);
      if (code !== $("country-template").value) return;
      R.assert(data.format === "bricohams-monthly-passes" && data.planningOnly === true && data.operational === false &&
        Array.isArray(data.zones) && data.month === new Date().toISOString().slice(0, 7), "Previsión mensual caducada o no válida.");
      R.assert(Date.now() - Date.parse(data.generatedAt) <= 7 * 86400000, "Previsión sin actualizar en más de siete días.");
      forecast = data; $("template-pass-zone").replaceChildren(...data.zones.map(zone => new Option(zone.name, zone.id))); useZone();
    });
    $("template-pass-zone").addEventListener("change", useZone);
    on("template-pass-export", "Descargar pases JSON", async () => {
      R.assert(passSource, "Muestra o recalcula primero los pases.");
      download(`sat-${$("country-template").value}-monthly-passes.json`, JSON.stringify(passSource, null, 2), "application/json");
    });
    async function calculate(weekly) {
      R.assert($("template-lat").value.trim() && $("template-lon").value.trim(), "Introduce latitud y longitud.");
      const observer = { latitude: Number($("template-lat").value), longitude: Number($("template-lon").value), height: 0 };
      R.assert(Number.isFinite(observer.latitude) && Math.abs(observer.latitude) <= 90 &&
        Number.isFinite(observer.longitude) && Math.abs(observer.longitude) <= 180, "Posición no válida.");
      satellites = await json("satellites");
      calculating = true; updateButtons(); text("template-pass-status", "Calculando previsión mensual...");
      const code = $("country-template").value;
      const worker = new Worker("channel-template-worker.js");
      try {
        const result = await new Promise((resolve, reject) => {
          worker.onmessage = event => event.data.error ? reject(new Error(event.data.error)) : resolve(event.data.result);
          worker.onerror = event => reject(new Error(event.message || "Error al calcular los pases."));
          worker.postMessage({ satellites, observer, now: Date.now(), weekly });
        });
        if (code !== $("country-template").value) return;
        passRows = result.passes; passPage = 0; passSource = result;
        text("template-pass-position", `${observer.latitude}, ${observer.longitude} · UTC`);
        text("template-pass-status", weekly ? `${passRows.length} pases en 7 días (limitado a 7 días desde cada TLE).` :
          `${passRows.length} pases. Solo previsión; no usar para CAT.`);
        renderPasses();
      } finally { worker.terminate(); calculating = false; updateButtons(); }
    }
    on("template-recalculate", "Recalcular mes (solo previsión)", () => calculate(false));
    on("template-week", "Calcular pases de 7 días", () => calculate(true));
    if (loadPasses) {
      $("template-pass-radio").hidden = false;
      $("template-pass-radio-note").hidden = false;
      on("template-pass-radio", "Cargar pases SAT en la radio", async () => {
        const result = await loadPasses(passRows);
        text("template-pass-status", `${result.passes.length} pases grabados y releídos en la radio; reloj UTC ${result.radioClock}. En SAT RX pulsa 0 para verlos.`);
      });
    }
    $("country-template").addEventListener("change", () => run("Cargar plantilla de país", load));
    for (const id of ["region-template", "pmr-template", "cb-template", "sat-template", "airport-template"]) $(id).addEventListener("change", () => run("Actualizar plantilla", preview));
    $("profile-template").addEventListener("change", count);
    $("search-template").addEventListener("input", () => run("Actualizar plantilla", preview));
    on("template-select", "Seleccionar resultados (max. 1024)", async () => {
      R.assert(entries.length <= 1024, "Más de 1024 canales: elige una región o filtra antes de seleccionar todos.");
      entries.forEach(entry => selected.add(entry.key)); render();
    });
    on("template-clear", "Quitar selección", async () => { selected.clear(); render(); });
    on("template-previous", "Anterior", async () => { page--; render(); });
    on("template-next", "Siguiente", async () => { page++; render(); });
    on("template-pass-previous", "Anterior", async () => { passPage--; renderPasses(); });
    on("template-pass-next", "Siguiente", async () => { passPage++; renderPasses(); });
    const chosen = () => { const channels = entries.filter(entry => selected.has(entry.key)); R.assert(channels.length > 0, "Selecciona canales de la plantilla."); return channels; };
    on("template-add", "Añadir selección al archivo local", async () => {
      const prepared = R.templateImportChannels($("profile-template").value, chosen());
      R.assert(prepared.accepted.length > 0, "Ningún canal seleccionado es representable en el modelo con modo y bloqueo de TX seguros.");
      const result = await addChannels(prepared.accepted); selected.clear(); render();
      text("template-status", `${result.added} canales añadidos; ${result.duplicates} duplicados omitidos; ${prepared.omitted} no representables en el modelo omitidos. La radio no se modifica.`);
    });
    on("template-export", "Descargar selección para el modelo", async () => {
      const profile = $("profile-template").value;
      R.assert(Object.hasOwn(R.TEMPLATE_PROFILES, profile), "Elige un modelo exportable.");
      const result = R.templateExportFile(profile, chosen());
      const zone = $("region-template").value || $("country-template").value;
      download(`template-${profile}-${zone}.${result.extension}`, result.content, result.mime);
      text("template-status", `${result.accepted.length} canales exportados para ${result.label}; ${result.omitted} omitidos por modo, banda, bloqueo de TX o capacidad. ${result.warnings.length ? "Este formato no garantiza solo RX; revisa TX antes de usarlo. " : ""}La radio no se modifica.`);
    });
    // Prebuilt per-radio repeater files listed in templates/repeaters/index.json.
    let repeaterIndex = null;
    const label = text => root.BricohamsUI?.translate?.(text) ?? text;
    const PENDING = "pendiente de fuente";
    function repeaterEntry() {
      return repeaterIndex?.files.find(item => item.radio === $("repeater-radio").value && item.country === $("repeater-country").value);
    }
    function updateRepeaterButtons() {
      const entry = repeaterEntry();
      $("repeater-download").disabled = blocked || !entry;
      $("repeater-apply").disabled = blocked || !entry || !nativeProfile || $("repeater-radio").value !== nativeProfile;
    }
    async function loadRepeaterIndex() {
      const response = await fetch("templates/repeaters/index.json", { signal: AbortSignal.timeout(30000) });
      if (!response.ok) { text("repeater-status", `Plantillas de repetidores no disponibles: HTTP ${response.status}.`); return; }
      repeaterIndex = await response.json();
      $("repeater-radio").replaceChildren(...repeaterIndex.radios.map(radio => new Option(radio.name, radio.id)));
      if (repeaterIndex.radios.some(radio => radio.id === nativeProfile)) $("repeater-radio").value = nativeProfile;
      const groups = { europa: document.createElement("optgroup"), america: document.createElement("optgroup") };
      groups.europa.label = label("Europa"); groups.america.label = label("América");
      for (const country of repeaterIndex.countries) {
        const known = R.TEMPLATE_COUNTRIES.some(item => item.code === country.code);
        const option = new Option(country.status === "ok" ? country.name : `${country.name} (${label(PENDING)})`, country.code);
        option.disabled = country.status !== "ok";
        groups[known ? R.templateGroup(country.code) : "europa"].append(option);
      }
      $("repeater-country").replaceChildren(groups.europa, groups.america);
      const first = repeaterIndex.countries.find(country => country.status === "ok");
      if (first) $("repeater-country").value = first.code;
      updateRepeaterButtons();
    }
    for (const id of ["repeater-radio", "repeater-country"]) $(id).addEventListener("change", updateRepeaterButtons);
    on("repeater-download", "Descargar plantilla de repetidores", async () => {
      const entry = repeaterEntry();
      R.assert(entry, "Esa combinación de radio y país no tiene archivo.");
      const response = await fetch(`templates/repeaters/${entry.path}`, { signal: AbortSignal.timeout(60000) });
      R.assert(response.ok, `Plantilla no disponible: HTTP ${response.status}.`);
      download(`repeaters-${entry.radio}-${entry.country}${entry.path.slice(entry.path.lastIndexOf("."))}`, await response.text(),
        entry.path.endsWith(".json") ? "application/json" : "text/csv");
      text("repeater-status", `${entry.channels} canales (${entry.dropped} descartados por capacidad). Repetidores solo RX. La radio no se modifica.`);
    });
    on("repeater-apply", "Aplicar plantilla de repetidores", async () => {
      const entry = repeaterEntry(), code = $("repeater-country").value;
      R.assert(entry && nativeProfile && entry.radio === nativeProfile, "Esta radio no coincide con el archivo local abierto.");
      const data = R.validateCountryTemplate(await json(code), code);
      const prepared = R.templateImportChannels(nativeProfile, R.countryTemplateChannels(data, { pmr: false }));
      R.assert(prepared.accepted.length > 0, "Ningún canal seleccionado es representable en el modelo con modo y bloqueo de TX seguros.");
      const result = await addChannels(prepared.accepted);
      text("repeater-status", `${result.added} canales añadidos; ${result.duplicates} duplicados omitidos; ${prepared.omitted} no representables en el modelo omitidos. La radio no se modifica.`);
    });
    loadRepeaterIndex().catch(error => text("repeater-status", `Plantillas de repetidores no disponibles: ${error.message}`));
    // Countries with neither a repeater template nor airport data stay listed but disabled. Airport-only countries load
    // from their airport file (own regions, no repeaters); data/channel-templates/availability.json is the shared list.
    async function applyAvailability() {
      const index = await availabilityPromise;
      for (const item of index?.unavailable || []) {
        const option = [...$("country-template").options].find(candidate => candidate.value === item.code);
        if (option) { option.disabled = true; option.textContent = `${option.textContent} (${label(PENDING)})`; }
      }
      const current = $("country-template").selectedOptions[0];
      if (current?.disabled) { const ok = [...$("country-template").options].find(option => !option.disabled); if (ok) $("country-template").value = ok.value; }
    }
    run("Cargar plantilla de país", async () => { await applyAvailability(); await load(); });
    return { setBusy(value) { blocked = value; container.querySelectorAll("input,select,button").forEach(control => { control.disabled = value; }); $("pmr-template").disabled = value || $("country-template").value === "US"; $("cb-template").disabled = value || $("country-template").value !== "ES"; $("airport-template").disabled = value || !airports; if (!value) { render(); renderPasses(); } updateButtons(); updateRepeaterButtons(); } };
  }
  R.mountCountryTemplates = mountCountryTemplates;
})(globalThis);
