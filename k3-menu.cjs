"use strict";
// Elecraft K3/K3S menu reads (K3S/K3/KX3/KX2 Programmer's Reference rev. G5): "MNnnn;" opens menu entry nnn on the
// radio, "MP;" answers its 8-bit value ("MPnnn;", or "?;" for entries Table 5 does not mark), "MN255;" leaves the menu.
// Read-only: the reference documents no MP ranges and the radio does not check them ("no range checking with MP").
const MENU = require("./data/elecraft-k3-menu.json");

const SOURCE = `data/elecraft-k3-menu.json (${MENU.source})`;
const NO_RANGE = "The reference documents no range for this value and the radio does not check it: not written remotely.";
// Raw commands the agent lets through without the TX gate: read the open entry (MN), select or leave one (MNnnn),
// read the value (MP). An MP set (MPnnn) never matches.
const MN_RAW_MATCHER = /^(?:MN(?:\d{3})?|MP)$/;
const MN_READ_LINE = /^W (?:MN; ;|MP; ;|MN\d{3}; 0)$/;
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
  readCommand: () => "MP",
  writeCommand: () => { throw new Error("K3 menu values are not written."); },
  parse: reply => answer(reply, "MP"),
  checkAck: null
};

function k3Settings() {
  return MENU.items.filter(item => item.mp && !item.removed).map(item => ({
    id: `mn-${item.mn}`, label: item.name, group: "K3 menu", type: "number", mn: item.mn, read: "MP;", codec: K3_CODEC,
    source: SOURCE, risk: "low", class: "never", writable: false, readOnlyReason: NO_RANGE
  }));
}

module.exports = { k3Settings, K3_CODEC, MN_RAW_MATCHER, MN_READ_LINE };
