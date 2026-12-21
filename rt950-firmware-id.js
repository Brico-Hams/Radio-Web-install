(function (root) {
  "use strict";
  // RT-950 Pro: which firmware is running, and which BricoHams operations that firmware allows.
  //
  // Read-only identification over the programming cable (115200 8N1). Probes, in order, stopping at the first that answers:
  //  1. Ferrite Link HELLO (COBS frame; FerriteFW/ferrite crates/ferrite-app/src/link.rs, f4a1e85): version, RX/TX build,
  //     bench/unofficial bits and, on a flavoured build, the flavour ("xl" = Ferrite XL). BricoHams Ferrite is built on
  //     Ferrite and answers the same HELLO.
  //  2. PocketFox line console `info` (lycanananas/PocketFox-RT950Pro src/console/cmd.c, e679727): "fw PocketFox-RT950Pro <v>".
  //  3. Stock CPS handshake PROGRAMBT9000U -> ACK, `F` (16 bytes), `M` (12-byte model), then `E` to close the session
  //     (docs/rt950-pro/PROTOCOLO-BLE-CPS.md). OEM, Erkanz (patched OEM 0.29) and Hertzz58 (src/app/cps.c) all answer
  //     "RT-950": the answer narrows it to that set, never to one of them.
  // nicFW950, SPARK, BARA and CEC Dock have no documented identification command: they can only be declared by the owner,
  // and a declaration never enables a write. No probe writes radio memory, firmware or settings, and none transmits.
  const R = root.RadioWorkspace = root.RadioWorkspace || {};
  const req = name => (typeof module !== "undefined" ? require("./" + name + ".js") : R[{ "ferrite-backup": "FerriteBackup" }[name]]);

  const STATUS = Object.freeze({ DOC: "documentado", EXP: "experimental", NO: "no confirmado" });
  const FEATURES = Object.freeze(["aprs", "aprs-mensajeria", "gps", "kiss", "hf-rx", "ssb-rx", "espectro", "waterfall", "sstv-rx",
    "sstv-tx", "ft8-rx", "ft8-tx", "ft4-rx", "js8-rx", "acars", "pocsag", "radiosondas", "cw-manipulador", "cw-decodificador",
    "crossband", "apps-instalables"]);

  // Announced by each project (owner's inventory of 2026-12-21), NOT verified on hardware by BricoHams. Missing key = no confirmado.
  const D = STATUS.DOC, E = STATUS.EXP;
  const FAMILIES = Object.freeze([
    { id: "oem", name: "Radtel OEM", version: "0.30", date: "2026-11-13", availability: "oficial", license: "propietaria",
      source: "https://www.radtels.com/pages/software-download", cps: "1.3.3",
      detection: { method: "cps", evidence: "medido por autor (pe1hvh, USB, 0.29): M = RT-950", unique: false,
        note: "El handshake CPS no da la version de firmware (pe1hvh docs/protocol.md)." }, features: {} },
    { id: "ferrite", name: "Ferrite", version: "0.9.16", date: "2026-12-18", availability: "codigo publico", license: "PolyForm-Noncommercial-1.0.0",
      source: "https://github.com/FerriteFW/ferrite",
      detection: { method: "ferrite-hello", evidence: "codigo (link.rs f4a1e85) + radio real 2026-12-06 (HELLO v0.9.10 TX)", unique: true },
      features: { aprs: D, "aprs-mensajeria": D, gps: D, kiss: D, "hf-rx": D, "ssb-rx": D, espectro: D, "sstv-rx": D, "sstv-tx": D, acars: D, pocsag: D, crossband: D } },
    { id: "ferrite-xl", name: "Ferrite XL", version: "0.9.16", date: "2026-12-18", availability: "acceso anticipado", license: "PolyForm-Noncommercial-1.0.0",
      source: "https://github.com/FerriteFW/ferrite", parent: "ferrite",
      detection: { method: "ferrite-hello", evidence: "codigo (link.rs f4a1e85: sabor tras el byte de modelo); sin captura real", unique: true },
      features: { aprs: D, "aprs-mensajeria": D, gps: D, kiss: D, "hf-rx": D, "ssb-rx": D, espectro: D, "sstv-rx": D, "sstv-tx": D, acars: D, pocsag: D, crossband: D } },
    { id: "bricohams-ferrite", name: "BricoHams Ferrite", version: "0.9.9", availability: "experimental", license: "PolyForm-Noncommercial-1.0.0 (base Ferrite)",
      source: "local: C:\\HamRadio\\BricoHam\\20_terceros\\firmware-reference\\Radtel-RT950-Ferrite-BricoHams", parent: "ferrite",
      detection: { method: "ferrite-hello", evidence: "inferencia: base Ferrite; HELLO marca no oficial (bit 0x40) salvo que la compilacion fije OFFICIAL", unique: false,
        note: "Sin marcador propio en HELLO no se distingue de otra compilacion no oficial de Ferrite." }, features: { acars: E } },
    { id: "nicfw950", name: "nicFW950", version: "6.00.20b (6.00.21d2 sin comprobar)", availability: "beta", license: "no publicada",
      source: "https://github.com/nicsure",
      detection: { method: null, evidence: "consola ASCII por BLE FFE0/FFE1 (nicFW950_BTLE_Console 5bd0f22) sin orden de version documentada", unique: false },
      features: { aprs: D, "aprs-mensajeria": E, gps: D, kiss: D, "hf-rx": D, "ssb-rx": D, espectro: D, waterfall: D, acars: E } },
    { id: "spark", name: "SPARK (RadioGrid)", version: "R1", availability: "preliminar", license: "no publicada",
      source: "https://site.radiogrid.online/spark",
      detection: { method: null, evidence: "CAT por cable/BT y rigctld en Spark Studio; protocolo no publicado (cifrado por radio)", unique: false },
      features: { aprs: D, "aprs-mensajeria": D, gps: D, kiss: D, "hf-rx": D, "ssb-rx": D, espectro: D, waterfall: D, "sstv-rx": D, "sstv-tx": D,
        "ft8-rx": E, acars: E, pocsag: E, radiosondas: D, "cw-manipulador": D, crossband: D, "apps-instalables": E } },
    { id: "bara", name: "BARA (KG5ZZB)", version: "2.2+", availability: "disponible", license: "no publicada",
      source: "https://rf.jeyp.net/bara",
      detection: { method: null, evidence: "sin protocolo de identificacion publicado", unique: false },
      features: { aprs: D, "aprs-mensajeria": D, gps: D, kiss: D, "hf-rx": D, "ssb-rx": D, espectro: D, "sstv-rx": D, "sstv-tx": D,
        "ft8-rx": D, "ft4-rx": D, "js8-rx": D, "cw-decodificador": E, crossband: D } },
    { id: "pocketfox", name: "PocketFox (SQ5FOX)", version: "beta", availability: "codigo publico", license: "GPL-3.0-only",
      source: "https://github.com/lycanananas/PocketFox-RT950Pro",
      detection: { method: "pocketfox-info", evidence: "codigo (src/console/cmd.c e679727): linea 'fw PocketFox-RT950Pro <version>'; sin captura real", unique: true },
      features: { gps: D, "hf-rx": D, "ssb-rx": D, espectro: D, waterfall: D, "ft8-rx": D, "ft8-tx": D } },
    { id: "cec-dock", name: "CEC Dock (KD8CEC)", version: "beta cerrada", availability: "en desarrollo", license: "no publicada (apps en RT950-AppStore)",
      source: "https://github.com/phdlee/RT950-AppStore",
      detection: { method: null, evidence: "doc. autor: CAT tipo FT-817 y CEC RT-950 Manager por cable; sin orden de identificacion publicada", unique: false },
      features: { "hf-rx": D, "ssb-rx": D, espectro: E, "ft8-rx": E, "ft8-tx": E, "cw-manipulador": E, "apps-instalables": D } },
    { id: "erkanz", name: "Erkanz RT950PRO", version: "1.1 (sobre OEM 0.29)", availability: "codigo publico", license: "sin licencia",
      source: "https://github.com/erkanz/radtel-RT950PRO",
      detection: { method: "cps", evidence: "inferencia: OEM 0.29 parcheado, mismo handshake CPS", unique: false,
        note: "Indistinguible del OEM por el handshake: hay que declararlo." }, features: { aprs: D, "aprs-mensajeria": D, kiss: D } },
    { id: "hertzz58", name: "Hertzz58", version: "desarrollo", availability: "codigo publico", license: "GPL-3.0",
      source: "https://github.com/Hertzz58/Radtel-RT950-Pro-Firmware",
      detection: { method: "cps", evidence: "codigo (src/app/cps.c fef7056): responde M = 'RT-950      ' como el OEM", unique: false },
      features: { espectro: D, crossband: D } },
    { id: "bricohams-satellite", name: "BricoHams Satellite/APRS", version: "desarrollo", availability: "desarrollo", license: "GPL-3.0",
      source: "https://github.com/Brico-Hams/rt950pro-satellite-mode-aprs",
      detection: { method: null, evidence: "repositorio no accesible desde esta revision: identificacion pendiente", unique: false },
      features: { aprs: E, "aprs-mensajeria": E } }
  ]);
  const familyById = id => FAMILIES.find(f => f.id === id) || null;
  const CPS_SET = Object.freeze(["oem", "erkanz", "hertzz58"]);

  // BricoHams operations and what backs them. writes: what the operation changes in the radio.
  const OPERATIONS = Object.freeze([
    { id: "ferrite-copia-datos", name: "Copia de datos por Link (sin calibracion)", platforms: ["web"], families: ["ferrite"], writes: null,
      evidence: "radio real PASS 2026-12-06 (Ferrite v0.9.10 TX, COM9, solo lectura)" },
    { id: "ferrite-link", name: "Link Ferrite: canales, APRS, remoto, foxhunt", platforms: ["web", "android"], families: ["ferrite"], writes: "memoria",
      evidence: "pruebas unitarias y simulador; radio real pendiente" },
    { id: "ferrite-paquetes", name: "Paquetes de apps Ferrite (FPKG)", platforms: ["web", "android"], families: ["ferrite"], writes: "memoria",
      evidence: "pruebas unitarias; radio real pendiente" },
    { id: "ferrite-copia-completa", name: "Copia completa con calibracion (lector + reinstalar Ferrite)", platforms: ["web"], families: ["ferrite"], writes: "firmware",
      evidence: "simulador PASS; radio real NOT RUN", officialOnly: true },
    { id: "pocketfox-info", name: "Estado de PocketFox (orden info)", platforms: ["web"], families: ["pocketfox"], writes: null,
      evidence: "simulador PASS; radio real NOT RUN" },
    { id: "cps-lectura", name: "Lectura CPS de canales y ajustes", platforms: ["android"], families: ["oem", "erkanz"], writes: null,
      evidence: "radio real 2026-11-11 (docs/RADTEL-RT950-PRO.md); version OEM no registrada" },
    { id: "cps-escritura", name: "Escritura CPS por sectores 0x0000-0x6FFF", platforms: ["android"], families: ["oem", "erkanz"], writes: "memoria",
      evidence: "radio real 2026-11-11 (docs/RADTEL-RT950-PRO.md); version OEM no registrada" }
  ]);

  // ---- parsers
  const ascii = (b, s, e) => String.fromCharCode(...b.subarray(s, e));
  const KINDS = ["RX", "TX", "TX-dry", "TX-dry-on"];
  /** Ferrite HELLO answer data (status byte removed), tolerant of other protocol numbers: link.rs f4a1e85 order is
   *  protocol, max payload, authorised, version (len+text), build, caps, layout own, layout found, lists gen (u32 LE),
   *  then on a flavoured build or another radio: model id, and the flavour (len+text). */
  function parseFerriteHello(d) {
    d = d instanceof Uint8Array ? d : Uint8Array.from(d);
    if (d.length < 4) return null;
    const n = d[3];
    if (d.length < 4 + n) return null;
    const version = ascii(d, 4, 4 + n);
    if (!/^v?\d+\.\d+(\.\d+)?([-+][\w.]+)?$/.test(version)) return null;
    const b = d[4 + n];
    const out = { protocol: d[0], maxPayload: d[1], authorised: !!d[2], version, build: b === undefined ? null : b,
      kind: b === undefined ? "?" : KINDS[b & 3], bench: b !== undefined && !!(b & 0x80), official: b === undefined ? null : !(b & 0x40),
      caps: d[5 + n] ?? null, layout: d.length >= 8 + n ? { own: d[6 + n], found: d[7 + n] } : null, modelId: 1, flavour: "" };
    const t = 12 + n; // after lists gen
    if (d.length > t) out.modelId = d[t];
    if (d.length > t + 1) { const fl = d[t + 1]; out.flavour = d.length >= t + 2 + fl ? ascii(d, t + 2, t + 2 + fl).toLowerCase() : ""; }
    return out;
  }
  /** PocketFox console text: the `info` answer ("fw PocketFox-RT950Pro <v>") or the boot banner ("# PocketFox-RT950Pro <v> ready"). */
  function parsePocketFox(text) {
    const m = /(?:^|[\r\n])(?:fw|#) PocketFox-RT950Pro (\S+)/.exec(String(text || ""));
    return m ? { version: m[1] } : null;
  }
  /** Stock CPS identification: `F` reply (16 bytes) and `M` model (12 ASCII bytes, space padded). */
  function parseCps(f, m) {
    const model = String.fromCharCode(...(m || [])).replace(/[\0 ]+$/, "");
    return { model, f: Array.from(f || [], x => x.toString(16).padStart(2, "0")).join("") };
  }

  // ---- classification
  const cmpVersion = (a, b) => {
    const pa = String(a).replace(/^v/, "").split(/[.-]/).map(Number), pb = String(b).replace(/^v/, "").split(/[.-]/).map(Number);
    for (let i = 0; i < 3; i++) { const x = pa[i] || 0, y = pb[i] || 0; if (Number.isNaN(x) || Number.isNaN(y)) return 0; if (x !== y) return x < y ? -1 : 1; }
    return 0;
  };
  /** One identity from the probes' observations: { ferrite, pocketfox, cps } (each null when silent). */
  function classify(obs = {}, { declared = null } = {}) {
    const id = { family: null, candidates: [], name: "Desconocido", version: null, kind: null, official: null, bench: false, flavour: "", mode: "normal",
      confidence: "desconocido", via: null, evidence: [], warnings: [], declared: declared || null };
    const f = obs.ferrite;
    if (f) {
      const xl = f.flavour === "xl";
      id.family = "ferrite"; id.via = "ferrite-hello"; id.version = f.version; id.kind = f.kind; id.official = f.official; id.flavour = f.flavour; id.bench = f.bench;
      id.candidates = f.official === false ? ["bricohams-ferrite", "ferrite"] : [xl ? "ferrite-xl" : "ferrite"];
      id.name = f.official === false ? "Ferrite no oficial (posible BricoHams Ferrite)" : xl ? "Ferrite XL" : "Ferrite";
      id.confidence = "confirmado";
      id.evidence.push(`HELLO Link: ${f.version} ${f.kind}${f.bench ? " banco" : ""}${f.official === false ? " no oficial" : ""}${f.flavour ? " sabor " + f.flavour : ""}, protocolo ${f.protocol}.`);
      if (f.protocol !== 1) id.warnings.push(`Ferrite habla el protocolo Link ${f.protocol}; BricoHams solo conoce el 1: operaciones desactivadas hasta revisarlo.`);
      if (f.modelId !== 1) id.warnings.push(`HELLO informa el modelo ${f.modelId}, no la RT-950 Pro (1).`);
      if (f.flavour && !xl) id.warnings.push(`Sabor de Ferrite desconocido: ${f.flavour}.`);
      if (f.bench) id.warnings.push("Compilacion de banco (ordenes de prueba incluidas).");
      const ref = familyById(xl ? "ferrite-xl" : "ferrite");
      if (cmpVersion(f.version, ref.version) > 0) id.warnings.push(`Version mas nueva que la inventariada (${ref.version}).`);
      if (declared && !["ferrite", "ferrite-xl", "bricohams-ferrite"].includes(declared)) id.warnings.push(`Se declaro ${declared} pero la radio responde como Ferrite: se usa lo detectado.`);
      if (declared === "bricohams-ferrite" && f.official === false) { id.candidates = ["bricohams-ferrite"]; id.name = "BricoHams Ferrite (declarado, HELLO no oficial)"; }
      return id;
    }
    if (obs.pocketfox) {
      Object.assign(id, { family: "pocketfox", candidates: ["pocketfox"], name: "PocketFox", version: obs.pocketfox.version, via: "pocketfox-info", confidence: "confirmado" });
      id.evidence.push(`Consola: PocketFox-RT950Pro ${obs.pocketfox.version}.`);
      return id;
    }
    if (obs.cps) {
      id.via = "cps"; id.evidence.push(`Handshake CPS: modelo "${obs.cps.model}", F ${obs.cps.f || "?"}.`);
      if (!/^RT-950/.test(obs.cps.model)) {
        id.warnings.push(`El modelo "${obs.cps.model}" no es el de la RT-950 Pro: no se activa ninguna operacion.`);
        return id;
      }
      id.candidates = CPS_SET.slice();
      id.warnings.push("El modelo \"RT-950\" no da la version ni distingue OEM, Erkanz o Hertzz58 (ni, sin fuente, la RT-950 sin Pro).");
      if (declared && CPS_SET.includes(declared)) {
        Object.assign(id, { family: declared, candidates: [declared], name: familyById(declared).name + " (declarado)", confidence: "declarado-compatible" });
      } else {
        Object.assign(id, { name: "Firmware de serie compatible CPS (OEM, Erkanz o Hertzz58)", confidence: "ambiguo" });
        if (declared) id.warnings.push(`Se declaro ${declared} pero la radio responde al CPS de serie.`);
      }
      return id;
    }
    if (declared && familyById(declared)) {
      Object.assign(id, { family: declared, candidates: [declared], name: familyById(declared).name + " (declarado, sin respuesta)", confidence: "declarado" });
      id.warnings.push("Ninguna sonda respondio: la declaracion solo sirve para mostrar informacion; no activa operaciones.");
    }
    return id;
  }

  /** Each BricoHams operation, allowed or not for this identity, with the reason. Rules:
   *  - no operation for an unknown radio or a family only declared without any answer;
   *  - reads need the family among the candidates; writes need one family (confirmed, or declared and compatible with the answer);
   *  - Ferrite: protocol 1 and the RT-950 Pro model; firmware-writing operations only on official, non-bench builds. */
  function operationsFor(id, { platform = null } = {}) {
    return OPERATIONS.filter(op => !platform || op.platforms.includes(platform)).map(op => {
      const r = { id: op.id, name: op.name, writes: op.writes, evidence: op.evidence, platforms: op.platforms, allowed: false, reason: "" };
      const fam = id.candidates.map(c => (familyById(c) || {}).parent || c);
      const matches = fam.filter(c => op.families.includes(c));
      if (!matches.length || id.confidence === "desconocido" || id.confidence === "declarado") {
        r.reason = matches.length ? "Firmware no confirmado por la radio." : "No disponible para este firmware.";
        return r;
      }
      if (op.writes && matches.length !== fam.length) { r.reason = "Identificacion ambigua: declara el firmware para escribir."; return r; }
      if (id.family === "ferrite" && id.warnings.some(w => /protocolo Link|modelo \d/.test(w))) { r.reason = "Ferrite con protocolo o modelo no soportado."; return r; }
      if (op.officialOnly && (id.official === false || id.bench)) { r.reason = "Solo con compilaciones oficiales de Ferrite."; return r; }
      r.allowed = true;
      r.reason = op.writes ? `Escribe ${op.writes}: requiere respaldo verificado y confirmacion en su pantalla.` : "Solo lectura.";
      if (matches.length !== fam.length) r.reason += " Identificacion ambigua.";
      return r;
    });
  }

  // ---- probes over a ferrite-backup.js Wire (write/clear/take/waitText/quiet/sleep)
  const latin1 = s => Uint8Array.from(s, c => c.charCodeAt(0) & 255);
  async function probeFerrite(wire, { timeoutMs = 1500 } = {}) {
    const FB = req("ferrite-backup");
    try {
      const s = new FB.LinkSession(wire, { timeoutMs });
      await s.claim();
      const r = await s.request(FB.LINK.HELLO, Uint8Array.from([1, 0, 0, 0, 0, 0, 0, 0, 0, ...latin1("BricoHamsIdentify")]));
      return r.status === 0 ? parseFerriteHello(r.data) : null;
    } catch { return null; }
  }
  async function probePocketFox(wire, { timeoutMs = 1500 } = {}) {
    wire.clear();
    await wire.write("\r\ninfo\r\n");
    const m = await wire.waitText(/(?:^|[\r\n])(?:fw|#) PocketFox-RT950Pro \S+/, timeoutMs);
    return m ? parsePocketFox(wire.text()) : null;
  }
  async function probeCps(wire, { timeoutMs = 2500 } = {}) {
    wire.clear();
    await wire.write("PROGRAMBT9000U");
    const ack = await wire.take(1, timeoutMs);
    if (!ack || ack[0] !== 0x06) return null;
    await wire.quiet(100, 500);
    while (wire.buf.length && wire.buf[0] === 0x06) wire.buf.shift(); // a repeated ACK (nivin) before F
    await wire.write("F");
    const f = await wire.take(16, timeoutMs);
    await wire.write("M");
    const m = f ? await wire.take(12, timeoutMs) : null;
    await wire.write("E"); // close the programming session: nothing was written
    return f && m ? parseCps(f, m) : null;
  }
  /** Runs the probes in order and classifies. `only` limits them (e.g. ["ferrite"]). onStep(name) reports progress. */
  async function identify(wire, { declared = null, only = null, onStep = () => {}, timing = {} } = {}) {
    const obs = { ferrite: null, pocketfox: null, cps: null }, tried = [];
    const want = p => !only || only.includes(p);
    if (want("ferrite")) { onStep("ferrite"); tried.push("ferrite"); obs.ferrite = await probeFerrite(wire, timing); }
    if (!obs.ferrite && want("pocketfox")) { onStep("pocketfox"); tried.push("pocketfox"); obs.pocketfox = await probePocketFox(wire, timing); }
    if (!obs.ferrite && !obs.pocketfox && want("cps")) { onStep("cps"); tried.push("cps"); obs.cps = await probeCps(wire, timing); }
    const id = classify(obs, { declared });
    id.tried = tried;
    return id;
  }

  function describe(id, ops) {
    const lines = [`${id.name}${id.version ? " " + id.version : ""}${id.kind ? " " + (id.kind === "RX" ? "SOLO-RX" : id.kind) : ""} (identificacion: ${id.confidence}).`];
    lines.push(...id.evidence, ...id.warnings.map(w => "Aviso: " + w));
    for (const o of ops || []) lines.push(`${o.allowed ? "[activo]" : "[bloqueado]"} ${o.name}: ${o.reason}`);
    return lines.join("\n");
  }

  const api = { STATUS, FEATURES, FAMILIES, OPERATIONS, CPS_SET, familyById, parseFerriteHello, parsePocketFox, parseCps, classify,
    operationsFor, probeFerrite, probePocketFox, probeCps, identify, describe, cmpVersion };
  R.Rt950FirmwareId = api;
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
