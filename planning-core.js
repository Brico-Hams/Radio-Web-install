(function (root) {
  "use strict";
  const R = root.RadioWorkspace;
  const S = typeof module !== "undefined" ? require("./satellite.min.js") : root.satellite;
  const norm = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  function bricohamsRepeaterChannels() {
    return [
      { name: "U75-MUR", rx: "438.77500", tx: "431.17500", narrow: true, city: "Carrascoy", callsign: "ED5YBF" },
      { name: "R0-MUR", rx: "145.60000", tx: "145.00000", narrow: false, city: "Sierra Espuna", callsign: "ED5YAK" },
      { name: "U70-MUR", rx: "438.65000", tx: "431.05000", narrow: true, city: "Sierra Espuna", callsign: "ED5YAL" }
    ].map(channel => ({ ...channel, key: `bricohams:${channel.name}`, mode: 0, rxOnly: true, region: "Murcia",
      zone: "Bricohams Murcia", tone: "", source: "PRESET_CSV del ZIP Bricohams-Studio aportado por el usuario; vigencia no confirmada.",
      notes: `${channel.callsign}; CTCSS publicado 77.0 Hz, no programado; solo RX. Verificar frecuencia y actividad.` }));
  }
  function murciaAirportTemplate() {
    const airports = [
      { icao: "LEMI", airport: "Región de Murcia", latitude: 37.803, longitude: -1.125,
        services: [["TWR", "121.325", "121.330"], ["GMC", "121.750", "121.755"], ["APP", "130.300", ""], ["APP BACKUP", "125.025", ""]] },
      { icao: "LELC", airport: "San Javier", latitude: 37.775, longitude: -0.812,
        services: [["TWR", "124.425", ""], ["GMC", "121.600", ""], ["APP", "130.300", ""], ["ATIS", "128.600", "128.605"]] },
      { icao: "LEAL", airport: "Alicante-Elche", latitude: 38.282, longitude: -0.558,
        services: [["TWR", "118.150", "118.155"], ["CLR", "119.850", "119.855"], ["GMC", "130.650", "130.655"],
          ["APP I", "118.800", ""], ["APP H", "120.400", ""], ["ATIS", "120.075", "120.080"]] }
    ];
    const results = airports.flatMap(({ services, ...airport }) => services.map(([service, frequencyMHz, channelDesignator]) => ({
      ...airport, name: `${airport.icao}-${service.replace(/ /g, "-")}`, service, frequencyMHz, channelDesignator,
      mode: "AM", rxOnly: true, source: `AIP ENAIRE AD 2.18 https://aip.enaire.es/AIP/contenido_AIP/AD/AD2/${airport.icao}/LE_AD_2_${airport.icao}_en.pdf`,
      notes: "Portadora RF, no designador de canal. Coordenadas aproximadas del aeródromo para filtro geográfico. Verificar AIP/NOTAM antes de usar."
    })));
    results.push({ name: "GUARDIA-1215", airport: "General", service: "Emergencia, solo escucha", frequencyMHz: "121.500",
      channelDesignator: "", mode: "AM", rxOnly: true,
      source: "AIP ENAIRE AD 2.18 https://aip.enaire.es/AIP/contenido_AIP/AD/AD2/LEMI/LE_AD_2_LEMI_en.pdf",
      notes: "No transmitir ni usar para comunicaciones rutinarias." });
    return { format: "bricohams-airport-template", version: 1, checkedAt: "2026-10-26", results };
  }
  function murciaBroadcastTemplate() {
    const stations = [
      ["Carrascoy", "105.3"], ["Ricote", "106.1"], ["Murcia", "99.9"], ["Cartagena", "104.6"],
      ["Lorca", "101.1"], ["Aguilas", "105.9"], ["Caravaca", "91.1"], ["Cehegin", "100.7"],
      ["Jumilla", "90.9"], ["La Paca", "102.9"], ["Mazarron", "93.8"], ["Yecla", "91.6"], ["Cieza", "88.6"]
    ].map(([city, frequencyMHz]) => ({ station: "Onda Regional", city, frequencyMHz }));
    stations.push({ station: "OR Música", city: "Carrascoy", frequencyMHz: "105.9" },
      { station: "OR Música", city: "Ricote", frequencyMHz: "96.5" });
    return { format: "bricohams-broadcast-template", version: 1, checkedAt: "2026-10-26",
      results: stations.map(row => ({ ...row, name: `${row.station} ${row.city}`, region: "Murcia",
        mode: "WFM", rxOnly: true, source: "https://www.orm.es/donde-escucharnos/",
        notes: "Radiodifusión FM, no FM estrecha de comunicaciones. Usar receptor FM comercial. Sin coordenadas de transmisor verificadas; no usar como listado por proximidad." })) };
  }
  function asciiName(value, length = 16) {
    const name = String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, "").trim().slice(0, length);
    R.assert(name.length > 0, "Nombre sin caracteres ASCII utilizables.");
    return name;
  }
  function validMHz(value) {
    R.assert(/^\d{1,3}(?:\.\d{1,5})?$/.test(String(value)), "Frecuencia no representable en pasos de 10 Hz.");
    const mhz = Number(value);
    R.assert((mhz >= 136 && mhz <= 174) || (mhz >= 400 && mhz <= 470), "Solo se importan VHF 136-174 / UHF 400-470 MHz. Comprueba las bandas de tu modelo.");
    return mhz.toFixed(5);
  }
  function normalizeRepeaters(payload, mode) {
    R.assert(["FM", "DMR"].includes(mode), "Modo no admitido.");
    R.assert(payload && Array.isArray(payload.results) && payload.results.length <= 30000, "Se requiere JSON de exportación RepeaterBook con results (máximo 30000).");
    const entries = [];
    const rejected = [];
    const seen = new Set();
    for (let index = 0; index < payload.results.length; index++) {
      const row = payload.results[index];
      try {
        R.assert(row && typeof row === "object", "Registro no válido.");
        R.assert(norm(row[mode === "FM" ? "FM Analog" : "DMR"]) === "yes", `No consta soporte ${mode}.`);
        const status = row["Operational Status"];
        R.assert(!status || norm(status) === "on-air", "No figura operativo.");
        const rx = validMHz(row.Frequency);
        const tx = validMHz(row["Input Freq"]);
        const name = asciiName(row.Callsign || row.Landmark);
        const cc = Number(row["DMR Color Code"]);
        R.assert(mode !== "DMR" || (row["DMR Color Code"] !== "" && row["DMR Color Code"] != null && Number.isInteger(cc) && cc >= 0 && cc <= 15), "Color Code DMR ausente/invalido.");
        const key = `${mode}:${rx}:${tx}:${name}`;
        if (seen.has(key)) { rejected.push({ index: index + 1, reason: "Duplicado en la consulta." }); continue; }
        seen.add(key);
        entries.push({ key, name, rx, tx, mode: mode === "DMR" ? 1 : 0, colorCode: mode === "DMR" ? cc : 0,
          country: String(row.Country || ""), region: String(row.State || row.Region || ""),
          city: String(row["Nearest City"] || row.Landmark || ""), tone: String(row.PL || ""),
          source: "https://www.repeaterbook.com", rxOnly: true });
      } catch (error) { rejected.push({ index: index + 1, reason: error.message }); }
    }
    return { entries, rejected };
  }
  function filterRecords(entries, { country = "", region = "", query = "", band = "both" }) {
    return entries.filter(entry => (!country || norm(entry.country).includes(norm(country))) &&
      (!region || norm(`${entry.region} ${entry.city}`).includes(norm(region))) &&
      (!query || norm(`${entry.name} ${entry.callsign || ""} ${entry.id || ""}`).includes(norm(query))) &&
      (!entry.rx || band === "both" || (band === "vhf" ? Number(entry.rx) < 200 : Number(entry.rx) >= 400)));
  }
  function csvCell(value) {
    let text = String(value ?? "");
    if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }
  function channelCSV(channels) {
    R.assert(channels.length > 0 && channels.every(channel => channel.mode === 0), "CSV CHIRP: solo canales FM, nunca DMR.");
    const rows = [["Location", "Name", "Frequency", "Duplex", "Offset", "Tone", "rToneFreq", "cToneFreq", "DtcsCode", "DtcsPolarity", "RxDtcsCode", "CrossMode", "Mode", "TStep", "Skip", "Comment"]];
    channels.forEach((channel, index) => rows.push([index, asciiName(channel.name, 10), validMHz(channel.rx), "off", "0.000000",
      "", "88.5", "88.5", "023", "NN", "023", "Tone->Tone", channel.narrow ? "NFM" : "FM", "5.00", "",
      `RX ONLY. ${channel.window ? `Doppler ${channel.window}, error max. ${channel.errorHz} Hz. ` : ""}TX nominal ${channel.tx}; tono de proveedor ${channel.tone || "sin dato"}. ${channel.source || ""} ${channel.notes || ""} ${channel.attribution || ""} ${channel.license || ""}`]));
    return rows.map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
  }
  function parseChannelCSV(text) {
    R.assert(typeof text === "string" && text.length > 0 && text.length <= 8 * 1024 * 1024,
      "CSV de canales vacío o superior a 8 MiB.");
    const rows = [];
    let row = [];
    let value = "";
    let quoted = false;
    let closedQuote = false;
    for (let index = 0; index < text.length; index++) {
      const character = text[index];
      if (quoted) {
        if (character === '"' && text[index + 1] === '"') { value += '"'; index++; }
        else if (character === '"') { quoted = false; closedQuote = true; }
        else value += character;
      } else if (closedQuote && character === "\r" && text[index + 1] === "\n") {
        continue;
      } else if (character === ",") { row.push(value); value = ""; closedQuote = false; }
      else if (character === "\n") {
        row.push(value.replace(/\r$/, "")); value = "";
        if (row.some(cellValue => cellValue !== "")) rows.push(row);
        row = [];
        closedQuote = false;
        R.assert(rows.length <= 4097, "CSV superior al máximo de 4096 registros.");
      } else if (closedQuote) R.assert(false, "CSV con caracteres tras una comilla de cierre.");
      else if (character === '"' && value.length === 0) quoted = true;
      else if (character === '"') R.assert(false, "CSV con comilla sin escapar.");
      else value += character;
    }
    R.assert(!quoted, "CSV con comillas sin cerrar.");
    if (row.length || value.length) {
      row.push(value.replace(/\r$/, ""));
      if (row.some(cellValue => cellValue !== "")) rows.push(row);
    }
    R.assert(rows.length >= 2, "CSV sin filas de canales.");
    const headers = rows[0].map((header, index) => norm(index === 0 ? header.replace(/^\uFEFF/, "") : header));
    R.assert(new Set(headers).size === headers.length, "CSV con columnas duplicadas.");
    const headerIndex = Object.fromEntries(headers.map((header, index) => [header, index]));
    const column = (record, name) => {
      const position = headerIndex[norm(name)];
      return position === undefined ? "" : String(record[position] ?? "").trim();
    };
    const openGD77 = ["channel name", "channel type", "rx frequency", "tx frequency"]
      .every(header => Object.hasOwn(headerIndex, header));
    const chirp = ["name", "frequency", "duplex", "offset", "mode"]
      .every(header => Object.hasOwn(headerIndex, header));
    R.assert(openGD77 || chirp,
      "Formato CSV no reconocido. Admite OpenGD77 CPS Channels.csv o CHIRP; no convierte exportaciones propietarias.");
    const channels = [];
    const rejected = [];
    const seen = new Set();
    const parseMHz = (input, label) => {
      const frequency = String(input).replace(/\s/g, "").replace(/(\.\d{1,5})0+$/, "$1");
      R.assert(/^\d{1,3}(?:\.\d{1,5})?$/.test(frequency), `${label}: frecuencia MHz inválida.`);
      return validMHz(frequency);
    };
    for (let index = 1; index < rows.length; index++) {
      const record = rows[index];
      try {
        R.assert(record.length <= headers.length, "La fila tiene más campos que la cabecera.");
        let name;
        let rx;
        let tx;
        let notes;
        if (openGD77) {
          const type = norm(column(record, "Channel Type"));
          R.assert(type === "analogue", type === "digital"
            ? "DMR omitido: contactos, TG Lists y referencias CPS no se migran automáticamente."
            : "Tipo de canal OpenGD77 no admitido.");
          name = asciiName(column(record, "Channel Name"), 16);
          rx = parseMHz(column(record, "Rx Frequency"), "RX");
          tx = parseMHz(column(record, "Tx Frequency"), "TX");
          const rxTone = column(record, "RX Tone");
          const txTone = column(record, "TX Tone");
          notes = `OpenGD77 CPS CSV; solo RX. Tonos de origen RX=${rxTone || "sin dato"}, TX=${txTone || "sin dato"}; revisar en CPS.`;
        } else {
          const mode = norm(column(record, "Mode"));
          R.assert(mode === "fm" || mode === "nfm", `Modo CHIRP ${mode || "vacio"} no convertido (solo FM/NFM).`);
          name = asciiName(column(record, "Name"), 16);
          rx = parseMHz(column(record, "Frequency"), "RX");
          const duplex = norm(column(record, "Duplex"));
          const offsetText = column(record, "Offset").replace(/\s/g, "").replace(/(\.\d{1,5})0+$/, "$1");
          if (duplex === "off" || duplex === "") tx = rx;
          else if (duplex === "+" || duplex === "-") {
            R.assert(/^\d{1,3}(?:\.\d{1,5})?$/.test(offsetText), "Offset CHIRP inválido.");
            const offset = Number(offsetText);
            R.assert(offset > 0, "Offset CHIRP debe ser mayor que cero.");
            tx = parseMHz((Number(rx) + (duplex === "+" ? offset : -offset)).toFixed(5), "TX");
          } else if (duplex === "split") tx = parseMHz(offsetText, "TX split");
          else throw new Error(`Duplex CHIRP ${duplex} no admitido.`);
          const tone = column(record, "Tone");
          notes = `CHIRP ${mode.toUpperCase()} CSV; solo RX. Tono de origen ${tone || "sin dato"} no programado.`;
        }
        const key = `csv:${rx}:${tx}:${name}:${openGD77 ? "opengd77" : "chirp"}`;
        if (seen.has(key)) { rejected.push({ row: index + 1, reason: "Canal duplicado en el CSV." }); continue; }
        seen.add(key);
        channels.push({ key, name, rx, tx, mode: 0, colorCode: 0, timeslot: 1,
          rxOnly: true, narrow: openGD77
            ? (column(record, "Bandwidth") ? norm(column(record, "Bandwidth")) === "12.5" : undefined)
            : norm(column(record, "Mode")) === "nfm",
          country: column(record, "Country"), region: column(record, "Region") || column(record, "State"),
          city: column(record, "City"), tone: "", zone: column(record, "Zone") || (openGD77 ? "OpenGD77 CSV" : "CHIRP CSV"),
          source: openGD77 ? "Importación de OpenGD77 CPS Channels.csv" : "Importación de CSV CHIRP", notes });
      } catch (error) {
        rejected.push({ row: index + 1, reason: error.message });
      }
    }
    return { format: openGD77 ? "OpenGD77 CPS" : "CHIRP", channels, rejected };
  }
  function validateSatellitePlan(plan, now = Date.now()) {
    R.assert(plan?.format === "radio-workspace-satellite-plan" && plan.version === 1, "Formato de plan de pases no reconocido.");
    validateTLE(plan.orbital, now);
    const prediction = plan.prediction;
    const observer = prediction?.observer;
    R.assert(observer && Number.isFinite(observer.latitude) && Math.abs(observer.latitude) <= 90 &&
      Number.isFinite(observer.longitude) && Math.abs(observer.longitude) <= 180 &&
      Number.isFinite(observer.height) && observer.height >= -0.5 && observer.height <= 9,
    "Posición del plan de pases inválida.");
    R.assert([24, 48].includes(prediction.hours) && Number.isFinite(prediction.minimumElevation) &&
      prediction.minimumElevation >= 0 && prediction.minimumElevation <= 60, "Ventana/elevación del plan de pases inválida.");
    if (plan.transmitter) {
      R.assert(typeof plan.transmitter.id === "string" && plan.transmitter.id.length > 0 &&
        typeof plan.transmitter.name === "string", "Identificación de frecuencia del plan inválida.");
      satelliteChannel(plan.orbital, plan.transmitter);
    }
    return { orbital: plan.orbital, observer, hours: prediction.hours, minimum: prediction.minimumElevation,
      transmitter: plan.transmitter || null };
  }
  function validateTLE(orbital, now = Date.now()) {
    R.assert(orbital && typeof orbital.tle1 === "string" && typeof orbital.tle2 === "string", "Faltan líneas TLE.");
    const lines = [orbital.tle1, orbital.tle2];
    for (let index = 0; index < 2; index++) {
      const line = lines[index];
      R.assert(line.length === 69 && line[0] === String(index + 1) && /^\d$/.test(line[68]), "Longitud/número/checksum de línea TLE incorrectos.");
      let checksum = 0;
      for (const char of line.slice(0, 68)) checksum += /\d/.test(char) ? Number(char) : char === "-" ? 1 : 0;
      R.assert(checksum % 10 === Number(line[68]), "Checksum TLE incorrecto.");
    }
    R.assert(lines.every(line => Number(line.slice(2, 7)) === Number(orbital.norad)), "NORAD TLE inconsistente.");
    const record = S.twoline2satrec(...lines);
    R.assert(record.error === 0 && Number.isFinite(record.jdsatepoch), "Elementos orbitales no propagables.");
    const epoch = (record.jdsatepoch - 2440587.5) * 86400000;
    R.assert(now - epoch <= 7 * 86400000 && epoch - now <= 86400000, "TLE caducado (>7 días) o con época futura (>24 h). Actualiza los elementos.");
    return { record, epoch };
  }
  function validateSatellitesFile(json) {
    R.assert(json && json.format === "radio-workspace-satellites" && json.version === 1 && Array.isArray(json.satellites) &&
      typeof json.attribution === "string" && typeof json.license === "string" && Number.isFinite(Date.parse(json.fetchedAt)),
    "Archivo de satélites: formato o versión no reconocidos.");
    return json;
  }
  function validateSatelliteEntry(entry, now = Date.now()) {
    R.assert(entry && Number.isInteger(entry.norad) && entry.norad > 0 && entry.norad < 100000 && typeof entry.name === "string" &&
      typeof entry.source === "string" && typeof entry.stale === "boolean" && Array.isArray(entry.transmitters) &&
      Number.isFinite(Date.parse(entry.fetchedAt)), "registro de satélite no válido.");
    return validateTLE(entry, now);
  }
  // Client-facing lookup: only the requested satellite must be valid, so one bad entry does not hide the others.
  function pickSatellite(file, norad) {
    validateSatellitesFile(file);
    const sat = file.satellites.find(item => item && item.norad === Number(norad));
    R.assert(sat, "Satélite no incluido en la lista diaria. Usa la versión instalada para otros NORAD.");
    try { validateSatelliteEntry(sat, Date.parse(sat.fetchedAt)); } // valid when fetched; use-time age is re-checked by the caller
    catch (error) { throw new Error(`Datos del satélite ${norad} no válidos en la lista diaria: ${error.message}`); }
    return sat;
  }
  function satelliteAgeWarning(file, now = Date.now()) {
    const age = now - Date.parse(file.fetchedAt);
    return age > 7 * 86400000 ? `Aviso: la lista de satélites tiene ${Math.floor(age / 86400000)} días (más de 7 días); los elementos pueden no ser fiables.` : null;
  }
  function lookFor(record, observer) {
    const location = { latitude: observer.latitude * Math.PI / 180, longitude: observer.longitude * Math.PI / 180, height: observer.height };
    return function look(time) {
      const date = new Date(time);
      const state = S.propagate(record, date);
      R.assert(state && state.position && record.error === 0, "Fallo SGP4: órbita no propagable.");
      const position = S.eciToEcf(state.position, S.gstime(date));
      const angles = S.ecfToLookAngles(location, position);
      R.assert(Number.isFinite(angles.elevation), "Predicción orbital no finita.");
      return { time, elevation: angles.elevation * 180 / Math.PI, azimuth: angles.azimuth * 180 / Math.PI, rangeKm: angles.rangeSat };
    };
  }
  function predictPasses(orbital, observer, options = {}) {
    const start = options.start ?? Date.now();
    const hours = options.hours ?? 24;
    const minimum = options.minimum ?? 10;
    R.assert(Number.isFinite(start) && Number.isFinite(hours) && hours > 0 && hours <= 48 &&
      Number.isFinite(minimum) && minimum >= 0 && minimum <= 60, "Ventana/elevación de predicción no válidas.");
    R.assert(Number.isFinite(observer.latitude) && Math.abs(observer.latitude) <= 90 &&
      Number.isFinite(observer.longitude) && Math.abs(observer.longitude) <= 180 &&
      Number.isFinite(observer.height) && observer.height >= -0.5 && observer.height <= 9, "Posición no válida (altura en km).");
    const { record, epoch } = validateTLE(orbital, start);
    R.assert(start + hours * 3600000 - epoch <= 7 * 86400000, "La ventana supera la validez máxima de siete días del TLE.");
    return calculatePassWindow(orbital, observer, { start, hours, minimum, record, epoch, sampleSeconds: 5 });
  }
  function lookAt(orbital, observer, time) {
    const { record } = validateTLE(orbital, time);
    return lookFor(record, observer)(time);
  }
  function passTrack(orbital, observer, pass, points = 90) {
    R.assert(Number.isInteger(points) && points >= 2 && points <= 1000, "Número de puntos de trayectoria no válido.");
    R.assert(pass && Number.isFinite(pass.aos?.time) && Number.isFinite(pass.los?.time) && pass.los.time > pass.aos.time, "Pase no válido.");
    const { record } = validateTLE(orbital, pass.aos.time);
    const look = lookFor(record, observer);
    const span = pass.los.time - pass.aos.time;
    return Array.from({ length: points }, (_, index) => {
      const point = look(index === points - 1 ? pass.los.time : pass.aos.time + span * index / (points - 1));
      return { time: point.time, azimuth: point.azimuth, elevation: point.elevation, rangeKm: point.rangeKm };
    });
  }
  // Hand-off file for the remote rotor console (remote-rotor-ui.js): AZ/EL by UTC time only, independent of Doppler.
  function passTrackFile(orbital, observer, pass, name = "", points = 120) {
    const track = passTrack(orbital, observer, pass, points);
    return {
      format: "radicodex-pass-track", version: 1, name: String(name).slice(0, 60),
      samples: track.map(point => ({ t: point.time, az: Math.round(point.azimuth * 10) / 10, el: Math.round(point.elevation * 10) / 10 }))
    };
  }
  function subPoint(orbital, time) {
    const { record } = validateTLE(orbital, time);
    const date = new Date(time);
    const state = S.propagate(record, date);
    R.assert(state && state.position && record.error === 0, "Fallo SGP4: órbita no propagable.");
    const geodetic = S.eciToGeodetic(state.position, S.gstime(date));
    const latitude = S.degreesLat(geodetic.latitude), longitude = S.degreesLong(geodetic.longitude);
    R.assert(Number.isFinite(latitude) && Number.isFinite(longitude), "Predicción orbital no finita.");
    return { latitude, longitude, altitudeKm: geodetic.height };
  }
  function maidenheadToLatLon(locator) {
    const text = String(locator ?? "").trim();
    R.assert(/^[A-R]{2}\d{2}(?:[A-X]{2}(?:\d{2})?)?$/i.test(text), "Locator Maidenhead no válido.");
    const upper = text.toUpperCase();
    let longitude = -180 + (upper.charCodeAt(0) - 65) * 20 + Number(upper[2]) * 2;
    let latitude = -90 + (upper.charCodeAt(1) - 65) * 10 + Number(upper[3]);
    let cellLon = 2, cellLat = 1;
    if (upper.length >= 6) {
      longitude += (upper.charCodeAt(4) - 65) * (5 / 60);
      latitude += (upper.charCodeAt(5) - 65) * (2.5 / 60);
      cellLon = 5 / 60; cellLat = 2.5 / 60;
    }
    if (upper.length === 8) {
      longitude += Number(upper[6]) * (5 / 600);
      latitude += Number(upper[7]) * (2.5 / 600);
      cellLon = 5 / 600; cellLat = 2.5 / 600;
    }
    return { latitude: latitude + cellLat / 2, longitude: longitude + cellLon / 2 };
  }
  function icsText(value) {
    return String(value).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
  }
  function icsFold(line) {
    const encoder = new TextEncoder();
    const parts = [];
    let current = "", bytes = 0, limit = 75;
    for (const character of line) {
      const size = encoder.encode(character).length;
      if (bytes + size > limit) { parts.push(current); current = ""; bytes = 0; limit = 74; }
      current += character;
      bytes += size;
    }
    parts.push(current);
    return parts.join("\r\n ");
  }
  function passesToIcs(orbital, prediction, { now = Date.now() } = {}) {
    R.assert(prediction && Array.isArray(prediction.passes) && prediction.passes.length > 0, "No hay pases que exportar.");
    const stamp = time => new Date(time).toISOString().replace(/[-:]|\.\d{3}/g, "");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Bricohams//Radio Workspace//ES", "CALSCALE:GREGORIAN"];
    for (const pass of prediction.passes) {
      const elevation = Math.round(pass.maximum.elevation);
      lines.push("BEGIN:VEVENT",
        `UID:${orbital.norad}-${pass.aos.time}@bricohams-radio`,
        `DTSTAMP:${stamp(now)}`,
        `DTSTART:${stamp(pass.aos.time)}`,
        `DTEND:${stamp(pass.los.time)}`,
        `SUMMARY:${icsText(`${orbital.name} max ${elevation}°`)}`,
        `DESCRIPTION:${icsText(`NORAD ${orbital.norad}\nAOS azimuth ${pass.aos.azimuth.toFixed(0)}°\nMax elevation ${pass.maximum.elevation.toFixed(1)}° at ${new Date(pass.maximum.time).toISOString()}\nLOS azimuth ${pass.los.azimuth.toFixed(0)}°`)}`,
        "END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    return lines.map(icsFold).join("\r\n") + "\r\n";
  }
  function mutualPasses(orbital, observerA, observerB, options = {}) {
    const a = predictPasses(orbital, observerA, options);
    const b = predictPasses(orbital, observerB, options);
    const passes = [];
    for (const left of a.passes) for (const right of b.passes) {
      const start = Math.max(left.aos.time, right.aos.time);
      const end = Math.min(left.los.time, right.los.time);
      if (end > start) passes.push({ start, end, maxElevationA: left.maximum.elevation, maxElevationB: right.maximum.elevation });
    }
    passes.sort((x, y) => x.start - y.start);
    return { start: a.start, hours: a.hours, minimumElevation: a.minimumElevation, passes };
  }
  function predictMonthlyPasses(orbital, observer, now = Date.now()) {
    const { record, epoch } = validateTLE(orbital, now);
    R.assert(Number.isFinite(observer.latitude) && Math.abs(observer.latitude) <= 90 &&
      Number.isFinite(observer.longitude) && Math.abs(observer.longitude) <= 180 &&
      Number.isFinite(observer.height) && observer.height >= -0.5 && observer.height <= 9, "Posición no válida (altura en km).");
    const date = new Date(now);
    const end = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
    const prediction = calculatePassWindow(orbital, observer, {
      start: now, hours: (end - now) / 3600000, minimum: 10, record, epoch, sampleSeconds: 60
    });
    return { ...prediction, planningOnly: true, operational: false,
      validUntil: new Date(epoch + 7 * 86400000).toISOString(),
      warning: "Monthly forecast only, not an operational pass plan. Reference coordinates are not your position. Beyond seven days from the TLE epoch predictions are tentative. Recalculate with fresh TLE and your position before use." };
  }
  function calculatePassWindow(orbital, observer, { start, hours, minimum, record, epoch, sampleSeconds }) {
    const look = lookFor(record, observer);
    function crossing(left, right, rising) {
      while (right - left > 500) {
        const middle = (left + right) / 2;
        if ((look(middle).elevation >= minimum) === rising) right = middle; else left = middle;
      }
      return look((left + right) / 2);
    }
    const end = start + hours * 3600000;
    const passes = [];
    let previous = look(start);
    let current = previous.elevation >= minimum ? { aos: previous, maximum: previous, partialStart: true } : null;
    const step = sampleSeconds * 1000;
    for (let time = Math.min(start + step, end); ; time = Math.min(time + step, end)) {
      const point = look(time);
      if (!current && point.elevation >= minimum) current = { aos: crossing(previous.time, time, true), maximum: point, partialStart: false };
      if (current) {
        if (point.elevation > current.maximum.elevation) current.maximum = point;
        if (point.elevation < minimum) {
          current.los = crossing(previous.time, time, false);
          passes.push(current);
          current = null;
        }
      }
      previous = point;
      if (time === end) break;
    }
    if (current) passes.push({ ...current, los: look(end), partialEnd: true });
    return { norad: orbital.norad, name: orbital.name, epoch: new Date(epoch).toISOString(),
      source: orbital.source, calculatedAt: new Date().toISOString(), start: new Date(start).toISOString(),
      hours, minimumElevation: minimum, observer: { ...observer }, sampleSeconds, passes };
  }
  function satelliteChannel(orbital, transmitter) {
    R.assert(transmitter && ["FM", "FMN"].includes(transmitter.mode) &&
      Number.isFinite(transmitter.downlink) && (!transmitter.downlinkHigh || transmitter.downlinkHigh === transmitter.downlink),
    "Solo se preparan frecuencias puntuales FM/FM estrecha, no transpondedores lineales ni datos.");
    const rx = validMHz((transmitter.downlink / 1000000).toFixed(5));
    return { key: `sat:${orbital.norad}:${transmitter.id}`, name: asciiName(orbital.name), rx,
      tx: rx, mode: 0, colorCode: 0, rxOnly: true, source: transmitter.source,
      tone: "", note: "Solo RX nominal. Sin seguimiento Doppler ni control automático de la radio.", norad: orbital.norad,
      attribution: transmitter.attribution || "SatNOGS DB / Libre Space Foundation (CC BY-SA 4.0).",
      license: transmitter.license || "https://creativecommons.org/licenses/by-sa/4.0/" };
  }
  const LIGHT_KM_S = 299792.458;
  // Received frequency for a downlink at `time`: range rate from a centred 1 s difference (km/s, positive = receding).
  function dopplerHz(look, downlinkHz, time) {
    const rangeRate = look(time + 500).rangeKm - look(time - 500).rangeKm;
    return downlinkHz * (1 - rangeRate / LIGHT_KM_S);
  }
  // Doppler-corrected uplink: the satellite receives f_up * (1 - rr/c), so the ground station sends f_up / (1 - rr/c).
  function uplinkDopplerHz(look, uplinkHz, time) {
    const rangeRate = look(time + 500).rangeKm - look(time - 500).rangeKm;
    return uplinkHz / (1 - rangeRate / LIGHT_KM_S);
  }
  const inCatBand = value => (value >= 13600000 && value <= 17400000) || (value >= 40000000 && value <= 47000000);
  function catPassTarget(orbital, transmitter, pass, observer, time = Date.now(), uplinkHz = 0) {
    R.assert(Number.isFinite(time) && pass && Number.isFinite(pass.aos?.time) &&
      Number.isFinite(pass.los?.time) && pass.los.time > pass.aos.time &&
      pass.los.time - pass.aos.time <= 2 * 3600000, "Pase CAT no válido.");
    R.assert(time >= pass.aos.time && time < pass.los.time, "Fuera del pase CAT seleccionado.");
    R.assert(observer && Number.isFinite(observer.latitude) && Math.abs(observer.latitude) <= 90 &&
      Number.isFinite(observer.longitude) && Math.abs(observer.longitude) <= 180 &&
      Number.isFinite(observer.height) && observer.height >= -0.5 && observer.height <= 9, "Posición CAT no válida.");
    satelliteChannel(orbital, transmitter);
    const { record } = validateTLE(orbital, time);
    const look = lookFor(record, observer);
    const position = look(time);
    R.assert(position.elevation >= 0, "Satélite bajo el horizonte; CAT detenido.");
    const frequency10Hz = Math.round(dopplerHz(look, transmitter.downlink, time) / 10);
    R.assert(Number.isInteger(frequency10Hz) &&
      ((frequency10Hz >= 13600000 && frequency10Hz <= 17400000) ||
      (frequency10Hz >= 40000000 && frequency10Hz <= 47000000)), "Doppler CAT fuera de banda RX.");
    // Half duplex cross-band: RX on the downlink, TX on this uplink only while PTT is keyed on the radio.
    let uplink10Hz = 0;
    if (Number.isFinite(uplinkHz) && uplinkHz > 0) {
      uplink10Hz = Math.round(uplinkDopplerHz(look, uplinkHz, time) / 10);
      R.assert(Number.isInteger(uplink10Hz) && inCatBand(uplink10Hz),
        "Uplink Doppler fuera de la banda TX permitida de la radio (136-174 / 400-470 MHz); no se transmite.");
    }
    return { frequency10Hz, uplink10Hz, elevation: position.elevation, azimuth: position.azimuth, time };
  }
  class CatPassTracker {
    constructor(connector, plan, clock = () => Date.now()) {
      this.connector = connector;
      this.plan = structuredClone(plan);
      this.clock = clock;
      this.active = false;
      this.inFlight = null;
      this.lastTime = null;
      this.started = false;
      this.stopPromise = null;
      this.misses = 0;
    }
    async start() {
      R.assert(!this.started && this.stopPromise == null, "Crea una sesión CAT nueva para cada inicio.");
      this.started = true;
      catPassTarget(this.plan.orbital, this.plan.transmitter, this.plan.pass, this.plan.observer, this.clock(), this.plan.uplinkHz);
      this.active = true;
      return this.step();
    }
    async step() {
      R.assert(this.active && this.inFlight == null, "Seguimiento CAT inactivo u ocupado.");
      const task = async () => {
        const time = this.clock();
        R.assert(this.lastTime === null || time > this.lastTime && time - this.lastTime <= 2000,
          "Reloj o intervalo CAT discontinuo; reinicia el seguimiento.");
        const target = catPassTarget(this.plan.orbital, this.plan.transmitter, this.plan.pass, this.plan.observer, time,
                  this.plan.uplinkHz);
        this.lastTime = time;
        const state = target.uplink10Hz ? await this.connector.setCatReceive(target.frequency10Hz, target.uplink10Hz) :
          await this.connector.setCatReceive(target.frequency10Hz);
        if (!this.active) return null;
        R.assert(this.clock() - time >= 0 && this.clock() - time < 2000,
          "Confirmación CAT demasiado tardía; reinicia el seguimiento.");
        this.misses = 0;
        return { ...target, state };
      };
      const operation = task();
      this.inFlight = operation;
      try { return await operation; }
      catch (error) {
        // The radio answered but had not applied the change: the next step sends a fresh one, up to three in a row.
        if (this.active && ["CAT_UNCONFIRMED", "CAT_PENDING"].includes(error.code) && ++this.misses < 3) return { retry: true, error };
        this.active = false; throw error;
      }
      finally { if (this.inFlight === operation) this.inFlight = null; }
    }
    stop() {
      this.active = false;
      if (!this.stopPromise) this.stopPromise = this.finishStop();
      return this.stopPromise;
    }
    async finishStop() {
      const errors = [];
      if (this.inFlight != null) {
        try { await this.inFlight; } catch (error) { errors.push(error); }
      }
      if (this.connector.connected) {
        try { await this.connector.stopCatReceive(); } catch (error) { errors.push(error); }
      } else {
        errors.push(new Error("Sin conexión CAT: restauración no confirmada; esperar caducidad del lease en el firmware."));
      }
      if (errors.length) throw new AggregateError(errors, "Seguimiento CAT detenido sin restauración confirmada");
    }
  }
  // Splits one pass into equal frequency steps (short windows around closest approach), so every RX-only
  // memory is within half a step of the received frequency for its whole window.
  function dopplerChannels(orbital, transmitter, pass, observer, segments = 5) {
    R.assert(Number.isInteger(segments) && segments >= 1 && segments <= 10, "Entre 1 y 10 canales Doppler por pase.");
    R.assert(pass && Number.isFinite(pass.aos?.time) && Number.isFinite(pass.los?.time) && pass.los.time > pass.aos.time, "Pase no válido.");
    const base = satelliteChannel(orbital, transmitter);
    const { record } = validateTLE(orbital, pass.aos.time);
    const look = lookFor(record, observer);
    const at = time => dopplerHz(look, transmitter.downlink, time);
    const first = at(pass.aos.time), last = at(pass.los.time);
    // Within one pass the range rate only grows, so the received frequency falls monotonically.
    R.assert(first > last, "Doppler no monótono en este pase; usa el canal nominal.");
    const level = index => first + (last - first) * index / segments;
    const edges = [pass.aos.time];
    for (let index = 1; index < segments; index++) {
      let left = edges[index - 1], right = pass.los.time;
      while (right - left > 500) { const middle = (left + right) / 2; if (at(middle) > level(index)) left = middle; else right = middle; }
      edges.push((left + right) / 2);
    }
    edges.push(pass.los.time);
    const label = asciiName(orbital.name.replace(/\s*\(.*?\)\s*/g, " ").trim() || orbital.name, 7);
    const channels = [];
    for (let index = 0; index < segments; index++) {
      const from = edges[index], to = edges[index + 1];
      const centre = (level(index) + level(index + 1)) / 2;
      const window = `${new Date(from).toISOString().slice(11, 19)}-${new Date(to).toISOString().slice(11, 19)} UTC`;
      const rx = validMHz((centre / 1000000).toFixed(5));
      const tunedHz = Number(rx) * 1000000;
      const errorHz = Math.ceil(Math.max(Math.abs(at(from) - tunedHz), Math.abs(at(to) - tunedHz)));
      channels.push({ ...base, key: `${base.key}:${pass.aos.time}:${index}`, name: asciiName(`${label} ${index + 1}`, 10), rx, tx: rx,
        window, from, to, errorHz: Math.round(errorHz),
        note: `Solo RX. Doppler corregido para ${window} (error max. ${Math.round(errorHz)} Hz). Cambia de memoria al pasar cada ventana.` });
    }
    return channels;
  }
  function pmrChannels() {
    return Array.from({ length: 16 }, (_, index) => {
      const frequency = ((44600625 + index * 1250) / 100000).toFixed(5);
      return { key: `pmr446:${index + 1}`, name: `PMR${String(index + 1).padStart(2, "0")}`,
        rx: frequency, tx: frequency, mode: 0, rxOnly: true, narrow: true, source: "PMR446 analógico solo RX" };
    });
  }
  function normalizeTalkgroups(data, prefix) {
    R.assert(/^\d{1,7}$/.test(String(prefix)), "Prefijo TG: 1-7 dígitos.");
    R.assert(data && typeof data === "object" && !Array.isArray(data), "Lista BrandMeister no reconocida.");
    const entries = Object.entries(data).filter(([id]) => id.startsWith(prefix)).map(([id, name]) => {
      R.assert(/^\d+$/.test(id) && Number(id) > 0 && Number(id) <= 0xffffff && typeof name === "string",
        "Grupo BrandMeister inválido.");
      return { id: Number(id), callsign: `TG${id}`, name: name.slice(0, 80), type: 0, source: "https://brandmeister.network" };
    }).sort((a, b) => a.id - b.id);
    R.assert(entries.length > 0 && entries.length <= 1024, "Selección TG vacía o superior a 1024. Ajusta el prefijo.");
    return { provider: "BrandMeister", entries };
  }
  Object.assign(R, { norm, asciiName, validMHz, normalizeRepeaters, filterRecords, channelCSV, parseChannelCSV, validateSatellitePlan, validateTLE, validateSatellitesFile, validateSatelliteEntry, pickSatellite, satelliteAgeWarning, predictPasses, passTrack, passTrackFile, subPoint, lookAt, maidenheadToLatLon, passesToIcs, mutualPasses, predictMonthlyPasses, satelliteChannel, dopplerChannels, catPassTarget, CatPassTracker, csvCell, pmrChannels, bricohamsRepeaterChannels, murciaAirportTemplate, murciaBroadcastTemplate, normalizeTalkgroups });
  if (typeof module !== "undefined") module.exports = R;
})(globalThis);
