"use strict";

const inventory = require("./data/local-hamlib-radios.json");
const { findRadio } = require("./remote-catalog.cjs");
const { PROFILE: SDR_PROFILE } = require("./remote-sdr-radio.cjs");

function familyOf(model) {
  const match = /^([A-Z]+(?:-[A-Z]+)?)(?=[ -]*\d)/i.exec(model);
  return match ? match[1].toUpperCase() : "Otros modelos";
}

function entryOf(radio) {
  // Ports using USB HID, sound cards or proprietary protocols need dedicated integration.
  const physical = radio.id >= 1000 && radio.getFrequency;
  const usb = physical && radio.port === "RS-232";
  const lan = physical && /^(?:UDP )?Network link$/.test(radio.port ?? "");
  return { id: "hamlib-" + radio.id, maker: radio.maker, model: radio.model,
    family: familyOf(radio.model), portType: radio.port, status: radio.status, usb,
    bridge: usb || lan, links: [usb ? "usb" : null, lan ? "lan" : null].filter(Boolean),
    hamlibModel: radio.id, serial: { baud: 0 }, scope: "audio", listen: true, transmit: false,
    setFrequency: radio.setFrequency, getMode: radio.getMode, setMode: radio.setMode,
    source: "Inventario Hamlib local"
  };
}
// The SDR receiver the agent runs in SDRangel (remote-sdr-radio.cjs answers for it). Receive only.
const RECEIVER = Object.freeze({
  id: SDR_PROFILE, maker: "SDRangel", model: "RTL-SDR", family: "RTL-SDR", portType: "SDRangel", status: "beta", usb: false, bridge: true, links: ["usb"],
  hamlibModel: null, nativeProtocol: "rigctld", serial: { baud: 0 }, scope: "audio", listen: true, transmit: false,
  setFrequency: true, getMode: true, setMode: true, source: "Perfil RadiCodex"
});
const imported = [RECEIVER, ...inventory.map(entryOf)];
const byId = new Map(imported.map(radio => [radio.id, radio]));

function findStationRadio(id, catalog) {
  return findRadio(id, catalog) ?? byId.get(id) ?? null;
}

function adminProfiles(catalog) {
  const known = new Set(catalog.radios.map(radio => radio.hamlibModel));
  const curated = catalog.radios.map(radio => ({
    id: radio.id, maker: radio.maker, model: radio.model, family: familyOf(radio.model),
    usb: radio.links.includes("usb") && radio.hamlibModel !== null,
    bridge: true, baud: radio.serial.baud, status: radio.status, source: "Perfil RadiCodex"
  }));
  return [...curated, ...imported.filter(radio => radio.hamlibModel === null || !known.has(radio.hamlibModel)).map(radio => ({
    id: radio.id, maker: radio.maker, model: radio.model, family: radio.family,
    usb: radio.usb, bridge: radio.bridge, baud: 0, status: radio.status, portType: radio.portType, source: radio.source, setFrequency: radio.setFrequency, getMode: radio.getMode, setMode: radio.setMode
  }))];
}

module.exports = { findStationRadio, adminProfiles };
