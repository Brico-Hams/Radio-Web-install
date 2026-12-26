"use strict";
// Elecraft K3/K3S, KX3 and KX2 menu reads (K3S/K3/KX3/KX2 Programmer's Reference rev. G5, Tables 5, 6 and 6A):
// "MNnnn;" opens menu entry nnn on the
// radio, "MP;" answers its 8-bit value ("MPnnn;", or "?;" for entries Table 5 does not mark), "MN255;" leaves the menu.
// Writes: "MNnnn;" then "MPnnn;" then "MN255;". The reference documents no per-entry MP range and the radio does not check
// it ("no range checking with MP"): values are limited to the 8-bit 000..255 form and marked unverified.
// On the KX3/KX2 some MP values are bit fields (the radio masks the unused bits): shown as the radio answers them.
const MAPS = { k3: "elecraft-k3-menu.json", kx3: "elecraft-kx3-menu.json", kx2: "elecraft-kx2-menu.json" };
const FAMILIES = new Set(["k3-menu", "kx3-menu", "kx2-menu"]);
const isElecraftMenuFamily = family => FAMILIES.has(family);
// Raw commands the agent lets through without the TX gate: read the open entry (MN), select or leave one (MNnnn),
// read the value (MP). An MP set (MPnnn) never matches.
const MN_RAW_MATCHER = /^(?:MN(?:\d{3})?|MP)$/;
const MN_READ_LINE = /^W (?:MN; ;|MP; ;|MN\d{3}; 0)$/;
// The MP set, for the settings write path only (after K3_CODEC.write selected the entry).
const MP_WRITE_MATCHER = /^MP\d{3}$/;
const EXIT = "MN255";

const answer = (reply, prefix) => {
  const text = String(reply ?? "").replace(/[\0\r\n]/g, "").trim();
  if (text === "?;" || text === "?") return null;
  const match = new RegExp(`^${prefix}(\\d{3});$`).exec(text);
  if (!match) throw new Error(`Unexpected ${prefix} reply.`);
  return match[1];
};

const K3_CODEC = {
  // The menu may be in use at the radio: then nothing is selected, so the owner's place in it is kept.
  async read(setting, send, timeoutMs) {
    if (answer(await send("MN", { read: true, timeoutMs }), "MN") !== "255") throw new Error("The radio's menu is open at the front panel: read skipped.");
    try {
      await send(`MN${setting.mn}`, { read: false, menuSelect: true, timeoutMs });
      return answer(await send("MP", { read: true, timeoutMs }), "MP");
    } finally {
      await send(EXIT, { read: false, menuSelect: true, timeoutMs });
    }
  },
  // Same guard as the read: with the menu open at the radio nothing is written.
  async write(setting, value, send, timeoutMs) {
    if (!/^\d{3}$/.test(value) || Number(value) > 255) throw new RangeError("MP value must be 000..255.");
    if (answer(await send("MN", { read: true, timeoutMs }), "MN") !== "255") throw new Error("The radio's menu is open at the front panel: write skipped.");
    try {
      await send(`MN${setting.mn}`, { read: false, menuSelect: true, timeoutMs });
      await send(`MP${value}`, { read: false, timeoutMs });
    } finally {
      await send(EXIT, { read: false, menuSelect: true, timeoutMs });
    }
  },
  readCommand: () => "MP",
  writeCommand: () => { throw new Error("Elecraft menu values are written with K3_CODEC.write."); },
  parse: reply => answer(reply, "MP"),
  checkAck: null
};

function k3Settings(model = "k3") {
  if (!Object.hasOwn(MAPS, model)) throw new Error(`Unknown Elecraft menu map ${model}`);
  const menu = require(`./data/${MAPS[model]}`);
  const source = `data/${MAPS[model]} (${menu.source})`;
  return menu.items.filter(item => item.mp && !item.removed).map(item => ({
    id: `mn-${item.mn}`, label: item.name, group: "Elecraft menu", type: "number", min: 0, max: 255, digits: 3, mn: item.mn,
    read: "MP;", write: "MP<value>;", codec: K3_CODEC, source, risk: "low", writable: true, unverified: true, readOnlyReason: null
  }));
}

module.exports = { k3Settings, isElecraftMenuFamily, K3_CODEC, MN_RAW_MATCHER, MN_READ_LINE, MP_WRITE_MATCHER };
