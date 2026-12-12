"use strict";

const inventory = require("./data/local-hamlib-radios.json");
const { findRadio } = require("./remote-catalog.cjs");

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
const imported = inventory.map(entryOf);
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
  return [...curated, ...imported.filter(radio => !known.has(radio.hamlibModel)).map(radio => ({
    id: radio.id, maker: radio.maker, model: radio.model, family: radio.family,
    usb: radio.usb, bridge: radio.bridge, baud: 0, status: radio.status, portType: radio.portType, source: radio.source, setFrequency: radio.setFrequency, getMode: radio.getMode, setMode: radio.setMode
  }))];
}

module.exports = { findStationRadio, adminProfiles };
