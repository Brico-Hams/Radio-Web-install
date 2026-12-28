"use strict";
// Loader and validator for data/remote-station-catalog.json (radios, rotors and amplifiers Hamlib can drive at the station).
const fs = require("node:fs");
const path = require("node:path");

const FILE = path.join(__dirname, "data", "remote-station-catalog.json");
const LINKS = Object.freeze(["usb", "lan", "wifi"]);
const SCOPES = Object.freeze(["civ", "smartsdr", "sdr", "audio", "none"]);
const STATUSES = Object.freeze(["tested", "expected", "beta"]);
const ID = /^[a-z0-9][a-z0-9-]{1,63}$/;
const HEX4 = /^[0-9A-F]{4}$/;
const CIV_ADDRESS = /^0x[0-9A-F]{2}$/;
const SET_CONF = /^[a-z_]+=[A-Za-z0-9]+(,[a-z_]+=[A-Za-z0-9]+)*$/;
const CAT_COMMAND = /^[A-Z]{2}[0-9]{0,3}$/;

const isText = value => typeof value === "string" && value.trim() !== "";
const isModel = value => Number.isInteger(value) && value > 0;

function validateRadio(radio, where) {
  const fail = message => { throw new Error(`${where}: ${message}`); };
  if (!radio || typeof radio !== "object") fail("entrada no válida");
  if (typeof radio.id !== "string" || !ID.test(radio.id)) fail("id no válido");
  for (const key of ["maker", "model", "notes_es"]) if (!isText(radio[key])) fail(`${key} obligatorio`);
  // hamlibModel is null only for radios the Node shack cannot drive yet; nativeProtocol names the protocol code that exists elsewhere in the repo.
  if (radio.hamlibModel === null) {
    if (!isText(radio.nativeProtocol)) fail("hamlibModel null exige nativeProtocol");
  } else if (!isModel(radio.hamlibModel)) fail("hamlibModel debe ser un entero");
  for (const key of ["nativeProtocol", "hamlibNote"]) if (radio[key] !== undefined && !isText(radio[key])) fail(`${key} no válido`);
  // maxPowerW: the model's rated maximum output, used as a floor for the owner-typed rated power.
  if (radio.maxPowerW !== undefined && (!Number.isFinite(radio.maxPowerW) || radio.maxPowerW <= 0 || radio.maxPowerW > 10_000)) fail("maxPowerW no válido");
  if (radio.civAddress !== undefined && !CIV_ADDRESS.test(radio.civAddress)) fail("civAddress no válido");
  if (!Array.isArray(radio.links) || !radio.links.length || radio.links.some(link => !LINKS.includes(link))) fail("links no válidos");
  if (!Array.isArray(radio.bands) || !radio.bands.length || radio.bands.some(band => !isText(band))) fail("bands no válidas");
  for (const key of ["listen", "transmit"]) if (typeof radio[key] !== "boolean") fail(`${key} debe ser booleano`);
  if (![true, false, "unknown"].includes(radio.remotePowerOn)) fail("remotePowerOn debe ser true, false o \"unknown\"");
  // scope = the physical radio's own spectrum: civ (CI-V 0x27), smartsdr (panadapter API), sdr (computed from IQ), audio (passband from RX audio), none.
  if (!SCOPES.includes(radio.scope)) fail("scope no válido");
  if (!STATUSES.includes(radio.status)) fail("status no válido");
  const serial = radio.serial;
  if (!serial || typeof serial !== "object") fail("serial obligatorio");
  if (!Number.isInteger(serial.baud) || serial.baud < 0 || serial.baud > 4_000_000) fail("serial.baud no válido");
  if (!Array.isArray(serial.usb)) fail("serial.usb debe ser una lista");
  for (const entry of serial.usb) {
    if (!entry || !HEX4.test(entry.vid) || !HEX4.test(entry.pid)) fail("serial.usb necesita vid y pid de 4 cifras hex en mayúsculas");
  }
  if (serial.openDelayMs !== undefined && (!Number.isInteger(serial.openDelayMs) || serial.openDelayMs < 0 || serial.openDelayMs > 10_000)) fail("serial.openDelayMs no válido");
  if (serial.setConf !== undefined && (typeof serial.setConf !== "string" || !SET_CONF.test(serial.setConf))) fail("serial.setConf no válido");
  if (radio.cat !== undefined) validateCat(radio.cat, fail);
  // Dual receive of a radio whose Hamlib backend lacks it: exact set and read strings from the maker's CAT manual.
  if (radio.dualCat !== undefined && (!radio.dualCat || ["on", "off", "read"].some(key => typeof radio.dualCat[key] !== "string" || !CAT_COMMAND.test(radio.dualCat[key])))) fail("dualCat no válido");
  return radio;
}

// Per-radio raw CAT overrides (Yaesu CAT syntax, without the trailing ";"), sent through rigctld's raw command.
function validateCat(cat, fail) {
  if (!cat || typeof cat !== "object" || Array.isArray(cat)) fail("cat no válido");
  if (cat.protocol === "qmx") {
    if (cat.firmware !== "VN" || Object.keys(cat).length !== 2) fail("cat QMX solo admite la consulta VN");
    return;
  }
  // QCX: only the QM menu (qcx-menu.cjs); the QDX shares the profile and answers "?;" to it.
  if (cat.protocol === "qcx") {
    if (Object.keys(cat).length !== 1) fail("cat QCX solo admite el protocolo");
    return;
  }
  if (cat.protocol !== "yaesu") fail("cat.protocol debe ser \"yaesu\"");
  const command = (value, name) => { if (typeof value !== "string" || !CAT_COMMAND.test(value)) fail(`cat.${name} no válido`); };
  if (cat.tuner !== undefined) {
    if (!cat.tuner || typeof cat.tuner !== "object") fail("cat.tuner no válido");
    command(cat.tuner.read, "tuner.read");
    if (cat.tuner.atas !== undefined) {
      if (!cat.tuner.atas || typeof cat.tuner.atas !== "object") fail("cat.tuner.atas no válido");
      for (const key of ["start", "stop"]) command(cat.tuner.atas[key], `tuner.atas.${key}`);
    }
    if (cat.tuner.internal !== undefined) {
      if (!cat.tuner.internal || typeof cat.tuner.internal !== "object") fail("cat.tuner.internal no válido");
      for (const key of ["on", "off", "start", "stop"]) command(cat.tuner.internal[key], `tuner.internal.${key}`);
    }
    if (!cat.tuner.atas && !cat.tuner.internal) fail("cat.tuner necesita atas o internal");
  }
  if (cat.status !== undefined) command(cat.status, "status");
  if (cat.txOff !== undefined) command(cat.txOff, "txOff");
  // Sourced power-off CAT string (e.g. FTX-1 PS0, docs/FTX1-KNOWLEDGE.md); sent only by the owner-confirmed /api/power route.
  if (cat.powerOff !== undefined) command(cat.powerOff, "powerOff");
  command(cat.txState, "txState");
  if (!cat.meters || typeof cat.meters !== "object") fail("cat.meters obligatorio");
  for (const key of ["alc", "po", "swr"]) command(cat.meters[key], `meters.${key}`);
  for (const key of ["comp", "id", "vdd"]) if (cat.meters[key] !== undefined) command(cat.meters[key], `meters.${key}`);
  command(cat.power, "power");
  // Read-only strings: the second receiver, and which side receives and transmits.
  for (const [group, keys] of [["sub", ["freq", "mode", "smeter", "af", "squelch"]], ["side", ["rx", "tx", "split"]]]) {
    if (cat[group] === undefined) continue;
    if (!cat[group] || typeof cat[group] !== "object") fail(`cat.${group} no válido`);
    for (const key of keys) command(cat[group][key], `${group}.${key}`);
  }
  if (!Number.isInteger(cat.swrRawLimit) || cat.swrRawLimit < 1 || cat.swrRawLimit > 255) fail("cat.swrRawLimit debe estar entre 1 y 255");
}

// Every raw string the agent may send for a radio; nothing else ever reaches the radio.
function catAllowList(cat) {
  if (!cat) return [];
  const tuner = cat.tuner ? [cat.tuner.read, ...Object.values(cat.tuner.atas || {}), ...Object.values(cat.tuner.internal || {})] : [];
  const list = [cat.txState, cat.power, cat.status, cat.firmware, cat.txOff, cat.powerOff, ...Object.values(cat.meters || {}), ...Object.values(cat.sub || {}), ...Object.values(cat.side || {}), ...tuner].filter(Boolean);
  return [...new Set(list)];
}

const TUNER_KINDS = Object.freeze(["atas", "internal"]);

function validateAccessory(item, where) {
  const fail = message => { throw new Error(`${where}: ${message}`); };
  if (!item || typeof item.id !== "string" || !ID.test(item.id)) fail("id no válido");
  for (const key of ["maker", "model", "notes_es"]) if (!isText(item[key])) fail(`${key} obligatorio`);
  if (!isModel(item.hamlibModel)) fail("hamlibModel debe ser un entero");
  if (item.profile !== undefined && !isText(item.profile)) fail("profile no válido");
  if (item.serial !== undefined && (!item.serial || !Number.isInteger(item.serial.baud) || item.serial.baud <= 0)) fail("serial.baud no válido");
  return item;
}

function validateCatalog(data) {
  if (!data || data.format !== "radicodex-remote-station-catalog" || data.version !== 1) throw new Error("Catálogo de estación remota no reconocido.");
  const ids = new Set();
  const check = (list, name, validate) => {
    if (!Array.isArray(list)) throw new Error(`${name} debe ser una lista.`);
    list.forEach((item, index) => {
      validate(item, `${name}[${index}]`);
      if (ids.has(item.id)) throw new Error(`${name}[${index}]: id duplicado ${item.id}`);
      ids.add(item.id);
    });
  };
  check(data.radios, "radios", validateRadio);
  check(data.rotors, "rotors", validateAccessory);
  check(data.amplifiers, "amplifiers", validateAccessory);
  return data;
}

let cached = null;
function loadCatalog(file = FILE) {
  if (file === FILE && cached) return cached;
  const catalog = validateCatalog(JSON.parse(fs.readFileSync(file, "utf8")));
  if (file === FILE) cached = catalog;
  return catalog;
}

const findRadio = (id, catalog = loadCatalog()) => catalog.radios.find(radio => radio.id === id) || null;

// Rotor profiles (data/rotor-profiles-catalog.json): one generic profile per Hamlib rotor model plus controller and owner profiles.
const ROTOR_PROFILES_FILE = path.join(__dirname, "data", "rotor-profiles-catalog.json");
const EVIDENCE = Object.freeze(["documented", "bench", "validated"]);
const ROTOR_AXES = Object.freeze(["az", "el", "azel"]);
const ROTOR_SENSORS = Object.freeze(["pot", "encoder", "pulse", "compass", "none", "unknown"]);
const ROTOR_DRIVES = Object.freeze(["ac", "dc", "stepper", "unknown"]);
const ROTOR_KINDS = Object.freeze(["generic", "controller", "diy", "owner", "software"]);
const ROTOR_LINKS = Object.freeze(["serial", "network", "software"]);

function validateRotorProfile(profile, where) {
  const fail = message => { throw new Error(`${where}: ${message}`); };
  if (!profile || typeof profile.id !== "string" || !ID.test(profile.id)) fail("id no válido");
  for (const key of ["maker", "model", "protocol", "notes_es"]) if (!isText(profile[key])) fail(`${key} obligatorio`);
  if (!ROTOR_AXES.includes(profile.axes)) fail("axes no válido");
  if (!ROTOR_KINDS.includes(profile.kind)) fail("kind no válido");
  if (!ROTOR_LINKS.includes(profile.link)) fail("link no válido");
  if (!EVIDENCE.includes(profile.evidence)) fail("evidence debe ser documented, bench o validated");
  if (profile.evidence === "validated" && !isText(profile.benchRecord)) fail("un perfil validated exige benchRecord");
  if (profile.hamlibModel !== null && !isModel(profile.hamlibModel)) fail("hamlibModel debe ser un entero o null");
  if (!ROTOR_SENSORS.includes(profile.sensor)) fail("sensor no válido");
  if (!ROTOR_DRIVES.includes(profile.drive)) fail("drive no válido");
  const caps = profile.capabilities;
  if (!caps || ["goto", "stop", "park", "position"].some(key => typeof caps[key] !== "boolean")) fail("capabilities incompletas");
  if (profile.sensor === "none" && (caps.goto || caps.park)) fail("sensor none no admite goto ni park");
  if (profile.motionDefault !== false) fail("motionDefault debe ser false");
  if (!profile.ranges || typeof profile.ranges !== "object") fail("ranges obligatorio");
  if (profile.link === "serial") {
    if (!profile.serial || (profile.serial.baud !== null && !(Number.isInteger(profile.serial.baud) && profile.serial.baud > 0))) fail("serial.baud no válido");
  } else if (profile.serial !== null) fail("un perfil sin serie no lleva serial");
  if (profile.kind === "software" && profile.link !== "software") fail("kind software exige link software");
  if (!Array.isArray(profile.sources) || !profile.sources.length) fail("sources obligatorio");
  if (profile.pending !== undefined && (!Array.isArray(profile.pending) || !profile.pending.every(isText))) fail("pending no válido");
  return profile;
}

let cachedProfiles = null;
function loadRotorProfiles(file = ROTOR_PROFILES_FILE) {
  if (file === ROTOR_PROFILES_FILE && cachedProfiles) return cachedProfiles;
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!data || data.format !== "radicodex-rotor-profiles" || data.version !== 1 || !Array.isArray(data.profiles)) throw new Error("Catálogo de perfiles de rotor no reconocido.");
  const ids = new Set();
  data.profiles.forEach((profile, index) => {
    validateRotorProfile(profile, `profiles[${index}]`);
    if (ids.has(profile.id)) throw new Error(`profiles[${index}]: id duplicado ${profile.id}`);
    ids.add(profile.id);
  });
  if (file === ROTOR_PROFILES_FILE) cachedProfiles = data;
  return data;
}

const findRotorProfile = (id, profiles = loadRotorProfiles()) => profiles.profiles.find(profile => profile.id === id) || null;
// Motion can only be enabled once a profile has bench evidence or better.
const rotorMotionAllowed = profile => Boolean(profile) && profile.evidence !== "documented";

// Station rotor ids: a profile id, or a legacy id in catalog.rotors whose "profile" field points at a profile.
function findRotor(id, catalog = loadCatalog()) {
  const legacy = catalog.rotors.find(rotor => rotor.id === id) || null;
  return findRotorProfile(legacy?.profile || id) || legacy;
}

module.exports = {
  loadCatalog, validateCatalog, findRadio, findRotor, catAllowList, TUNER_KINDS, FILE,
  loadRotorProfiles, validateRotorProfile, findRotorProfile, rotorMotionAllowed, ROTOR_PROFILES_FILE
};
