(function (root) {
  "use strict";
  // Quansheng UV-K5 / UV-K6 / UV-K1: which firmware is running, which hardware generation the radio is, and which
  // firmware images may be offered for it.
  //
  // Read-only. Two sources, neither writes the radio:
  //  1. The 16-byte version string of the CPS hello reply (0x0514 -> 0x0515). Every DualTachyon-derived firmware copies its
  //     `Version[]` there (app/uart.c SendVersion). The string names a firmware family, NEVER the hardware: F4HWN v4.3 is
  //     published for V1 (armel/uv-k5-firmware-custom), V2 (muzkr/uv-k5-firmware-custom, branch v2) and V3/K1
  //     (armel/uv-k1-k5v3-firmware-custom tags v4.3.x) with the same "F4HWN v4.3".
  //  2. The bootloader version announced by the 0x0518 notice in DFU mode. Only the PY32F071 values are documented in this
  //     repository (quansheng-factory.js, docs/ATLAS-UV-K5-V3.md): 7.00.07 = UV-K5 V3, 7.02.02 / 7.03.xx = UV-K1.
  // V1 (DP32G030) and V2 (PY32F030) are not told apart by any probe here: the owner declares the generation after looking
  // at the MCU marking on the board. A declaration narrows the offer but never enables a write by itself.
  //
  // Firmware data: owner's inventory of 2026-12-21, checked the same day against each public repository (git ls-remote and
  // a shallow clone of the default branch; commits below). Features are ANNOUNCED by each project, not verified by BricoHams.
  const R = root.RadioWorkspace = root.RadioWorkspace || {};

  const CHECKED = "2026-12-21";
  const GENERATIONS = Object.freeze({
    v1: Object.freeze({ id: "v1", name: "UV-K5 V1 / UV-K6 / UV-5R Plus", mcu: "DP32G030", platform: "dp32g030", flashKiB: 64, ramKiB: 8 }),
    v2: Object.freeze({ id: "v2", name: "UV-K5 V2", mcu: "PY32F030", platform: "py32f030", flashKiB: 64, ramKiB: 8 }),
    v3: Object.freeze({ id: "v3", name: "UV-K5 V3", mcu: "PY32F071", platform: "py32f071", flashKiB: 128, ramKiB: 16 }),
    k1: Object.freeze({ id: "k1", name: "UV-K1", mcu: "PY32F071", platform: "py32f071", flashKiB: 128, ramKiB: 16 })
  });
  const PLATFORMS = Object.freeze({ dp32g030: ["v1"], py32f030: ["v2"], py32f071: ["v3", "k1"] });

  const STATUS = Object.freeze({ DOC: "documentado", EXP: "experimental", NO: "no confirmado" });
  const D = STATUS.DOC, E = STATUS.EXP;
  const FEATURES = Object.freeze(["espectro", "escaneo", "aprs", "kiss", "mensajeria", "satelites-doppler", "sstv-tx", "pocsag",
    "ais", "radiosondas", "epirb", "cw", "fox-hunt", "ssb-rx", "control-remoto", "apps-instalables", "memoria-ampliada",
    "compilador-web", "solo-rx"]);

  // detect: regular expression over the trimmed 0x0515 version string, as built by the project's own version.c/Makefile.
  // shared: other families that send the same string (the match is then ambiguous between them).
  const FAMILIES = Object.freeze([
    { id: "oem", name: "Quansheng OEM", platforms: ["dp32g030", "py32f030", "py32f071"], inventory: "varias", license: "propietaria",
      source: "https://en.qsfj.com/support/downloads/3268", archive: "https://github.com/amnemonic/Quansheng_UV-K5_Firmware",
      checked: "archivo amnemonic@94a3600 (2026-01-29); web del fabricante no accesible desde la nube",
      detect: /^\*?(\d)\.(\d{2})\.(\d{2})$/,
      detectEvidence: "hipotesis: version numerica X.YY.ZZ como en el archivo comunitario; sin captura propia de 0x0515 OEM",
      features: { escaneo: D } },
    { id: "dualtachyon", name: "DualTachyon OEFW", platforms: ["dp32g030"], inventory: "base 2.1.27", license: "Apache-2.0",
      source: "https://github.com/DualTachyon/uv-k5-firmware", commit: "6f8afac", detect: /^OEFW-/,
      detectEvidence: "codigo version.c: \"OEFW-\" GIT_HASH", features: {} },
    { id: "oneofeleven", name: "OneOfEleven", platforms: ["dp32g030"], inventory: "desarrollo", license: "Apache-2.0",
      source: "https://github.com/OneOfEleven/uv-k5-firmware-custom", commit: "5bdbf3f", detect: /^1o11-/,
      detectEvidence: "codigo version.c: \"1o11-\" GIT_HASH", features: { escaneo: D } },
    { id: "egzumer", name: "Egzumer", platforms: ["dp32g030"], inventory: "0.22", latestTag: "v0.22", license: "Apache-2.0",
      source: "https://github.com/egzumer/uv-k5-firmware-custom", commit: "7607f0a", detect: /^EGZUMER v\d/,
      detectEvidence: "codigo version.c + Makefile: AUTHOR_STRING EGZUMER, VERSION_STRING = etiqueta git",
      features: { espectro: D, escaneo: D, "ssb-rx": E } },
    { id: "fagci", name: "Fagci mod (OSFW)", platforms: ["dp32g030"], inventory: "varias", latestTag: "v1.2.1", license: "Apache-2.0",
      source: "https://github.com/fagci/uv-k5-firmware-fagci-mod", commit: "34abc0f", detect: /^OSFW-/,
      detectEvidence: "codigo version.c: \"OSFW-\" GIT_HASH", features: { espectro: D } },
    { id: "fagci-reborn", name: "Fagci R3B0RN", platforms: ["dp32g030"], inventory: "nightly", latestTag: "v0.8.1-test5", license: "sin archivo de licencia",
      source: "https://github.com/fagci/uvk5-fagci-reborn", commit: "d377fd1", detect: /^R3b0rn/,
      detectEvidence: "codigo src/driver/uart.c: Version[] = \"R3b0rn\"", features: { espectro: D, escaneo: D } },
    { id: "f4hwn-v1", name: "F4HWN V1 (armel)", platforms: ["dp32g030"], inventory: "4.3", latestTag: "v4.3", license: "Apache-2.0",
      source: "https://github.com/armel/uv-k5-firmware-custom", commit: "fbcf26d", detect: /^F4HWN [vV]4\./,
      shared: ["f4hwn-muzkr", "f4hwn-v3", "joaquimorg"],
      detectEvidence: "codigo version.c: AUTHOR_STRING_2 \" \" VERSION_STRING_2 = \"F4HWN v4.3\"; la edicion no viaja en 0x0515",
      editions: ["Basic", "Bandscope", "Broadcast", "RescueOps", "Game"], features: { espectro: D, escaneo: D } },
    { id: "f4hwn-muzkr", name: "F4HWN Muzkr (port V2)", platforms: ["py32f030"], inventory: "4.3", latestTag: "v4.3", license: "Apache-2.0",
      source: "https://github.com/muzkr/uv-k5-firmware-custom", branch: "v2", commit: "2d09f04", detect: /^F4HWN [vV]4\./,
      shared: ["f4hwn-v1", "f4hwn-v3", "joaquimorg"],
      detectEvidence: "codigo: AUTHOR_STRING_2 ?= F4HWN, VERSION_STRING_2 ?= v4.3 (mismo texto que V1)", features: { espectro: D, escaneo: D } },
    { id: "f4hwn-v3", name: "F4HWN V3/K1 (Fusion)", platforms: ["py32f071"], inventory: "8.0.0", latestTag: "v8.0.0", license: "Apache-2.0",
      source: "https://github.com/armel/uv-k1-k5v3-firmware-custom", commit: "11dae87", detect: /^F4HWN [vV][4-9]\./,
      shared: ["f4hwn-v1", "f4hwn-muzkr", "joaquimorg", "uvk1-japanese", "bad-apple", "bricohams-fusion"],
      detectEvidence: "codigo App/version.c: \"F4HWN \" VERSION_STRING_2; etiquetas v4.3..v8.0.0; Fusion y Service (hasta v7) envian el mismo texto",
      editions: ["Fusion", "Service"],
      features: { espectro: D, escaneo: D, aprs: E, kiss: E, mensajeria: E, pocsag: E, ais: E, radiosondas: E, epirb: E, cw: E,
        "fox-hunt": D, "sstv-tx": E, "apps-instalables": E, "memoria-ampliada": D, "ssb-rx": E } },
    { id: "ijv", name: "IJV", platforms: ["dp32g030"], inventory: "3.60 (N/X/S)", latestTag: "3.60 (changelog 10/04/2025)",
      license: "freeware: uso personal no comercial; prohibe modificar e ingenieria inversa (FIRMWARE-LICENSE.txt)",
      source: "https://www.universirius.com/en/preppers/quansheng-uv-k5-manuale-del-firmware-ijv_v3/", detect: null,
      checked: "firmware_IJV_V3.60.zip sha256 e5ce0406b622636cbcf42cabdac4bb499568278657a627261707b1c7dc921d68",
      detectEvidence: "sin codigo fuente e imagenes cifradas: texto de 0x0515 desconocido; N = EEPROM 24C64 original, S = 24M02 lenta, X = EEPROM > 64K (modificacion fisica)",
      note: "No se reutiliza en BricoHams: la licencia prohibe modificarlo.",
      features: { "ssb-rx": D, cw: D, escaneo: D, "memoria-ampliada": E } },
    { id: "losehu", name: "LoseHu", platforms: ["dp32g030"], inventory: "varias", latestTag: "0.13.3 (y DPL0.3)", license: "Apache-2.0",
      source: "https://github.com/losehu/uv-k5-firmware-custom", commit: "49222a9", detect: /^LOSEHU\d/,
      detectEvidence: "codigo version.c + Makefile: PACKED_FILE_SUFFIX = LOSEHU133 + sufijos E/K/H segun compilacion",
      features: { espectro: D, mensajeria: D, "satelites-doppler": D, "apps-instalables": E, "memoria-ampliada": E, "compilador-web": D, "ssb-rx": E } },
    { id: "kd8cec", name: "KD8CEC (HamsKey)", platforms: ["dp32g030"], inventory: "0.3V / 0.51HF", latestTag: "v0.3q / v_01HF", license: "Apache-2.0",
      source: "https://github.com/phdlee/uvk5cec", commit: "f17c0a5", detect: /^ ?CEC_\d/,
      detectEvidence: "codigo version.c: Version[] = \" \" VERSION_STRING (CEC_0.3V / CEC_0.51HF)",
      features: { "ssb-rx": D, cw: D, "sstv-tx": D } },
    { id: "quansheng-dock", name: "QuanshengDock (nicsure)", platforms: ["dp32g030"], inventory: "0.32.21q", latestTag: "0.32.21q", license: "Apache-2.0 (firmware) / GPL-2.0 (aplicacion)",
      source: "https://github.com/nicsure/quansheng-dock-fw", commit: "431deaa", detect: /^EGZUMER 0_\d+_\d+q/,
      detectEvidence: "codigo version.c: con ENABLE_DOCK, \"EGZUMER\" \" 0_32_21q\"; protocolo propio, no Hamlib ni CHIRP",
      features: { espectro: D, "control-remoto": D } },
    { id: "nunu", name: "NUNU (kamilsss655)", platforms: ["dp32g030"], inventory: "20.5", latestTag: "v.20.5", license: "Apache-2.0",
      source: "https://github.com/kamilsss655/uv-k5-firmware-custom", commit: "5be5b19", detect: /^NUNU\b/,
      detectEvidence: "codigo version.c + Makefile: AUTHOR_STRING := NUNU", features: { mensajeria: D, espectro: D } },
    { id: "matoz-mcfw", name: "Matoz MCFW", platforms: ["dp32g030"], inventory: "1.35.0D", license: "Apache-2.0",
      source: "https://github.com/spm81/MCFW_UV-K5_Open_Source_Firmware", commit: "f6489bb", detect: /^MCFW-/,
      detectEvidence: "codigo version.c: \"MCFW-\" GIT_HASH", features: { espectro: D } },
    { id: "joaquimorg", name: "Joaquimorg UV-KX", platforms: ["dp32g030"], inventory: "1.0", license: "Apache-2.0",
      source: "https://github.com/joaquimorg/UV-KX-firmware", commit: "a5aa43a", detect: /^F4HWN [vV]4\./,
      shared: ["f4hwn-v1", "f4hwn-muzkr", "f4hwn-v3"],
      detectEvidence: "codigo src/radio/version.c: con ENABLE_FEAT_F4HWN envia \"F4HWN V4.3\"; sin el, solo \" V1.0\"",
      features: { mensajeria: D } },
    { id: "ta1js", name: "TA1JS APRS", platforms: ["dp32g030"], inventory: "desarrollo", latestTag: "v1.3", license: "Apache-2.0",
      source: "https://github.com/bcanata/uv-k5-firmware-ta1js", commit: "845a910", detect: /^TA1JS v\d/,
      detectEvidence: "codigo Makefile: AUTHOR_STRING_2 ?= TA1JS, VERSION_STRING_2 ?= v1.3",
      note: "El README aclara que TX no es Bell 202 estandar: FFSK 1200/1800 Hz.",
      features: { aprs: D, mensajeria: D, "control-remoto": E } },
    { id: "vuurwerk", name: "VUURWERK", platforms: ["dp32g030"], inventory: "desarrollo", latestTag: "v1.5.1", license: "GPL-3.0 con restricciones de extraccion",
      source: "https://github.com/Tokeloshe/vuurwerk-firmware", commit: "0b488bd", detect: /^VUURWERK\b/,
      detectEvidence: "codigo Makefile: AUTHOR_STRING ?= VUURWERK, VERSION_STRING ?= v1.5.1",
      note: "Su LICENSE prohibe extraer funciones propias a otro firmware sin licencia comercial: no reutilizar en BricoHams.",
      features: { espectro: D, escaneo: D } },
    { id: "gogufw", name: "GOGUFW", platforms: ["py32f071"], inventory: "3.6.3", latestTag: "v5.1.0", license: "Apache-2.0",
      source: "https://github.com/Gogu-Qs/GOGUFW-UV-K1-Messenger", commit: "f543e81", detect: /^GOGUFW\b/,
      detectEvidence: "codigo CMakePresets.json: AUTHOR_STRING_2 GOGUFW, VERSION_STRING_2 v5.1.0",
      features: { mensajeria: D, espectro: D, "apps-instalables": E } },
    { id: "n7six-apex", name: "N7SIX ApeX", platforms: ["py32f071"], inventory: "7.6.10D", latestTag: "v7.6.13", license: "Apache-2.0",
      source: "https://github.com/N7SIX/UV-K1Series_ApeX-Edition_v7.6.0", commit: "40a554a", detect: /^N7SIX\b/,
      detectEvidence: "codigo CMakePresets.json: AUTHOR_STRING_2 N7SIX, VERSION_STRING_2 v7.6.12/v7.6.13", features: { espectro: D } },
    { id: "n7six-dx1arm", name: "N7SIX DX1ARM", platforms: ["py32f071"], inventory: "7.6.1", license: "no comprobada", source: null, detect: null,
      detectEvidence: "repositorio no localizado en esta revision", features: {} },
    { id: "trakt", name: "TRAKT (Rust)", platforms: ["py32f071"], inventory: "desarrollo", latestTag: "sin etiquetas (README 0.5.29)", license: "0BSD/ISC (permiso sin condiciones)",
      source: "https://github.com/shorekeeper/trakt-quansheng", commit: "b0101d1", detect: null,
      detectEvidence: "codigo src/: sin respuesta 0x0515 localizada", features: { escaneo: D, espectro: D } },
    { id: "ardf", name: "ARDF / Fox Hunt (DeDuben7)", platforms: ["dp32g030", "py32f030", "py32f071"], inventory: "desarrollo", latestTag: "v1.3", license: "Apache-2.0",
      source: "https://github.com/DeDuben7/quansheng-uvk5-ardf", commit: "52c12b6", detect: /^SCOUT\b/,
      detectEvidence: "codigo platform/uv-k5-v1-dp32g030: AUTHOR_STRING ?= SCOUT; las plataformas V2/V3 no tienen respuesta 0x0515 localizada",
      note: "Una imagen por plataforma: nunca se intercambian.", features: { "fox-hunt": D } },
    { id: "uvk1-japanese", name: "UVK1 Japanese (RxJa)", platforms: ["py32f071"], inventory: "desarrollo", latestTag: "rxja-v3.0.0", license: "Apache-2.0",
      source: "https://github.com/dosei/uvk1-japanese", commit: "58d63b5", detect: /^F4HWN [vV]7\./,
      shared: ["f4hwn-v3", "bricohams-fusion"],
      detectEvidence: "codigo App/version.c: Version = \"F4HWN v7.0.0\" (RxJa solo en DisplayVersion)", features: { "solo-rx": D } },
    { id: "bad-apple", name: "Bad Apple (demo)", platforms: ["py32f071"], inventory: "demo", license: "Apache-2.0",
      source: "https://github.com/booqoffsky/bad-apple-quansheng-uv-k1-k5v3", commit: "dd6fad3", detect: /^F4HWN [vV]5\.6/,
      shared: ["f4hwn-v3", "bricohams-fusion"], detectEvidence: "codigo CMakePresets.json: VERSION_STRING_2 v5.6.0", features: {} },
    { id: "bricohams-fusion", name: "BricoHams Fusion / Labs (sobre F4HWN)", platforms: ["py32f071"], inventory: "desarrollo propio", license: "Apache-2.0 (base F4HWN)",
      source: "docs/BRICOHAMS-FIRMWARE.md", detect: /^F4HWN [vV]6\./, shared: ["f4hwn-v3"],
      detectEvidence: "repositorio: el hello envia el texto F4HWN de su base; el marcador BricoHams solo esta en la imagen de slot",
      features: { espectro: D, "fox-hunt": D, "control-remoto": E, "satelites-doppler": E } }
  ]);
  const familyById = id => FAMILIES.find(f => f.id === id) || null;

  // OEM versions found in the community archive amnemonic/Quansheng_UV-K5_Firmware@94a3600. The file names carry the MCU
  // ("py030", "071"), which ties the major number to a platform for these files only; it is a hint, never an authorisation.
  const OEM_MAJOR = Object.freeze({
    1: { platform: "py32f030", hint: "UV-K5 V2 (k5_py030_v1.01.07, v1.02.01)" },
    2: { platform: "dp32g030", hint: "UV-K5 V1 (k5_v2.01.35, v2.01.39)" },
    3: { platform: "dp32g030", hint: "UV-K6 (k6_v3.00.18, v3.00.22); hay informes de K6 con PY32F030" },
    4: { platform: "dp32g030", hint: "UV-5R Plus (k5_v4.00.09)" },
    7: { platform: "py32f071", hint: "UV-K5 V3 7.00.11 (K5ENG-071), 7.01.09 (K5CHI-071), UV-K1 7.02.02 (sin archivo)" }
  });

  const cleanVersion = text => String(text ?? "").replace(/\0[\s\S]*$/, "").replace(/[\r\n]+$/, "").trimEnd();

  // Classifies a 0x0515 version string. Returns every family whose published string matches, never a single guess when
  // several families send the same text.
  function classifyVersionString(raw) {
    const text = cleanVersion(raw);
    const matches = text ? FAMILIES.filter(f => f.detect && f.detect.test(text)) : [];
    let oem = null;
    if (matches.some(f => f.id === "oem")) {
      const major = Number(text.replace(/^\*/, "")[0]);
      oem = OEM_MAJOR[major] || null;
    }
    // A specific match (bad-apple v5.6, uvk1-japanese v7, BricoHams v6) also matches the generic F4HWN V3/K1 pattern:
    // all of them stay as candidates because the string does not separate them.
    const candidates = matches.map(f => f.id);
    const platforms = new Set();
    for (const f of matches) {
      if (f.id === "oem") { if (oem) platforms.add(oem.platform); } else f.platforms.forEach(p => platforms.add(p));
    }
    const version = (text.match(/\bv?(\d+(?:[._]\d+)+[A-Za-z]*)/) || [])[1] || null;
    return {
      text, version, candidates, platforms: [...platforms],
      unique: candidates.length === 1 && candidates[0] !== "oem",
      oemHint: oem ? oem.hint : null,
      // The version string never proves the hardware generation.
      generationProven: false,
      summary: !text ? "La radio no devolvio texto de version."
        : !candidates.length ? `Firmware no reconocido: «${text}». Declaralo y comprueba el MCU antes de elegir imagen.`
          : candidates.length === 1 ? `Firmware: ${familyById(candidates[0]).name} (${text}).`
            : `Firmware ambiguo «${text}»: ${candidates.map(id => familyById(id).name).join(", ")}.`
    };
  }

  // Bootloader version from the 0x0518 DFU notice (bytes 16..31 of the notice, NUL padded).
  function generationFromBootloader(raw) {
    const text = cleanVersion(raw);
    if (/^7\.00\.07$/.test(text)) return { generation: "v3", platform: "py32f071", proven: true, text };
    if (/^(?:7\.02\.02|7\.03\.\d{2})$/.test(text)) return { generation: "k1", platform: "py32f071", proven: true, text };
    return { generation: null, platform: null, proven: false, text,
      note: text ? `Bootloader ${text} sin correspondencia documentada en este repositorio: declara el MCU.` : "Sin aviso de bootloader." };
  }

  // Decides the hardware generation from the evidence. Bootloader beats declaration; a declaration that contradicts the
  // bootloader or the firmware string stops everything.
  function resolveGeneration({ bootloader = null, declared = null, firmware = null } = {}) {
    const reasons = [];
    const bl = bootloader ? generationFromBootloader(bootloader) : null;
    const fw = firmware ? classifyVersionString(firmware) : null;
    if (declared && !GENERATIONS[declared]) return { generation: null, platform: null, confirmed: false, blocked: true, reasons: ["Generacion declarada desconocida."] };
    const declaredPlatform = declared ? GENERATIONS[declared].platform : null;
    if (bl && bl.proven) {
      if (declared && declaredPlatform !== bl.platform) {
        return { generation: null, platform: null, confirmed: false, blocked: true,
          reasons: [`Contradiccion: declarada ${GENERATIONS[declared].mcu}, bootloader ${bl.text} indica ${GENERATIONS[bl.generation].mcu}.`] };
      }
      reasons.push(`Bootloader ${bl.text}: ${GENERATIONS[bl.generation].name} (${GENERATIONS[bl.generation].mcu}).`);
      return { generation: bl.generation, platform: bl.platform, confirmed: true, blocked: false, reasons };
    }
    if (fw && fw.platforms.length && declaredPlatform && !fw.platforms.includes(declaredPlatform)) {
      return { generation: null, platform: null, confirmed: false, blocked: true,
        reasons: [`Contradiccion: «${fw.text}» solo existe para ${fw.platforms.join("/")}, pero se declaro ${GENERATIONS[declared].mcu}.`] };
    }
    if (declared) {
      reasons.push(`Declarada por el propietario: ${GENERATIONS[declared].name} (${GENERATIONS[declared].mcu}). Sin prueba por protocolo.`);
      return { generation: declared, platform: declaredPlatform, confirmed: false, blocked: false, reasons };
    }
    if (fw && fw.platforms.length === 1) {
      reasons.push(`El firmware solo se publica para ${fw.platforms[0]}, pero el texto de version no prueba el hardware.`);
      return { generation: null, platform: fw.platforms[0], confirmed: false, blocked: false, reasons };
    }
    reasons.push("Generacion desconocida: comprueba el MCU (DP32G030, PY32F030 o PY32F071) y declaralo.");
    return { generation: null, platform: null, confirmed: false, blocked: false, reasons };
  }

  // Which firmware families may be OFFERED for a radio. An offer is not an installation: writing still needs the backup,
  // confirmation and the image checks of the flasher. Nothing is offered until the platform is confirmed by the bootloader
  // or declared by the owner, and never across platforms.
  function offerableFamilies(resolution) {
    if (!resolution || resolution.blocked || !resolution.platform || !(resolution.confirmed || resolution.generation)) return [];
    return FAMILIES.filter(f => f.id !== "oem" && f.platforms.includes(resolution.platform)).map(f => f.id);
  }

  // Strict guard for a concrete image: its platform must equal the radio's confirmed platform.
  function checkImagePlatform(imagePlatform, resolution) {
    if (!PLATFORMS[imagePlatform]) return { allowed: false, reason: `Plataforma de imagen desconocida: ${imagePlatform}.` };
    if (!resolution || resolution.blocked) return { allowed: false, reason: "Identificacion bloqueada por contradiccion." };
    if (!resolution.platform) return { allowed: false, reason: "MCU de la radio sin confirmar: no se ofrece ninguna imagen." };
    if (imagePlatform !== resolution.platform) {
      return { allowed: false, reason: `Imagen ${imagePlatform} incompatible con radio ${resolution.platform}. Las generaciones no son intercambiables.` };
    }
    if (!resolution.confirmed && !resolution.generation) return { allowed: false, reason: "Plataforma solo inferida del firmware: declara o confirma el MCU." };
    return { allowed: true, confirmed: resolution.confirmed,
      reason: resolution.confirmed ? "Plataforma confirmada por bootloader." : "Plataforma declarada por el propietario (sin prueba por protocolo)." };
  }

  const api = { CHECKED, GENERATIONS, PLATFORMS, STATUS, FEATURES, FAMILIES, OEM_MAJOR, familyById, cleanVersion,
    classifyVersionString, generationFromBootloader, resolveGeneration, offerableFamilies, checkImagePlatform };
  R.QuanshengFirmwareId = Object.freeze(api);
  if (typeof module !== "undefined") module.exports = R.QuanshengFirmwareId;
})(typeof globalThis !== "undefined" ? globalThis : this);
