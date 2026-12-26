"use strict";

// The SDR receiver as a radio of its own: its frequency, mode and sound come from one demodulator that the agent keeps in
// SDRangel. The radio agent reaches it like any other radio, through a rigctld port on this machine. It never transmits.
const net = require("node:net");

const PROFILE = "rtl-sdr";
const RIG_PORT = 8140;
const AUDIO_PORT = 8141;
const TITLE = "RadiCodex"; // Marks the agent's demodulator among those the owner may open.
const PITCH = 600;
// SDRangel's demodulator, usual width and widths allowed, in Hz.
const MODES = Object.freeze({
  LSB: ["SSBDemod", 2700, 300, 6000], USB: ["SSBDemod", 2700, 300, 6000], PKTUSB: ["SSBDemod", 3000, 300, 6000],
  CW: ["SSBDemod", 500, 100, 1000], CWR: ["SSBDemod", 500, 100, 1000],
  AM: ["AMDemod", 6000, 2000, 20_000], FM: ["NFMDemod", 12_500, 8000, 30_000], WFM: ["BFMDemod", 180_000, 80_000, 250_000]
});
const START = Object.freeze({ frequency: 100_000_000, mode: "WFM", width: MODES.WFM[1] });
const RANGES = Object.freeze({ RTLSDR: [500_000, 1_766_000_000], Airspy: [24_000_000, 1_800_000_000], AirspyHF: [9_000, 260_000_000], HackRF: [1_000_000, 6_000_000_000], SDRplayV3: [1_000, 2_000_000_000] });

// What the demodulator needs for a mode: how far it sits from the dialled frequency and its filter.
function demodulator(mode, width) {
  const [type] = MODES[mode];
  if (type === "AMDemod") return { type, shift: 0, settings: { rfBandwidth: width, afBandwidth: width / 2, squelch: -100 } };
  if (type === "NFMDemod") return { type, shift: 0, settings: { rfBandwidth: width, afBandwidth: 3000, fmDeviation: Math.max(1500, (width - 6000) / 2), squelch: -100 } };
  if (type === "BFMDemod") return { type, shift: 0, settings: { rfBandwidth: width, afBandwidth: 15_000, squelch: -100 } };
  const cw = mode === "CW" || mode === "CWR";
  const low = cw ? PITCH - width / 2 : mode === "PKTUSB" ? 100 : 300;
  // SDRangel takes the lower sideband as negative numbers.
  const side = mode === "LSB" || mode === "CWR" ? -1 : 1;
  return { type, shift: cw ? -side * PITCH : 0, settings: { rfBandwidth: side * (low + width), lowCutoff: side * low, agc: 1 } };
}

// A sound card's own name, "2- USB Audio Device" in "Speakers (2- USB Audio Device)". Windows may cut the end of long names.
const card = name => (/\((.+?)\)?$/.exec(name)?.[1] ?? name).trim().toLowerCase();
const sameCard = (a, b) => card(a).startsWith(card(b)) || card(b).startsWith(card(a));

// SDRangel must play somewhere for its sound to reach the agent, but never into a radio: it would go on the air with its audio.
// A radio may be set up without its card, so only outputs known to be the computer's own are taken, and never a USB one.
const OWN_OUTPUT = /built-?in|internal|interno|intégré|hdmi|displayport|display audio|\bhda\b|hd audio|high definition audio|realtek|conexant|synaptics|senary|cirrus|sigmatel|\bidt\b|smart sound|nvidia|\bamd\b|bcm2835|macbook|mac mini|mac studio|imac|\bnull\b|dummy/i;
function pickOutput(devices, radioCards) {
  const free = devices.filter(item => item.index >= 0 && item.name && OWN_OUTPUT.test(item.name) && !/\busb/i.test(item.name) && !radioCards.some(name => sameCard(name, item.name)));
  return free.find(item => item.isSystemDefault === 1) ?? free[0] ?? null;
}

function createSdrRadio({ call, setsOf, until, retune, radioCards = [], log = () => {}, port = RIG_PORT, audioPort = AUDIO_PORT }) {
  const state = { ...START };
  const sockets = new Set();
  let range = null;
  let output = null;
  let applied = "";
  let server = null;

  // The sound goes out as 48 kHz mono to the port the radio agent listens on.
  async function openSound() {
    output = pickOutput((await call("GET", "/audio")).outputDevices ?? [], radioCards);
    if (!output) return; // The receiver still tunes and shows its spectrum, without sound.
    await call("PATCH", "/audio/output/parameters", { index: output.index, sampleRate: 48_000, copyToUDP: 1, udpUsesRTP: 0,
      udpChannelMode: 2, udpChannelCodec: 0, udpDecimationFactor: 1, udpAddress: "127.0.0.1", udpPort: audioPort });
  }

  // What the receiver in use can tune. One that cannot reach the last frequency goes back to the first one.
  function limit(low, high) {
    range = [low, high];
    if (state.frequency < low || state.frequency > high) Object.assign(state, START);
  }

  // Takes away the agent's demodulator when the receiver only shows another radio's spectrum.
  async function remove(index, set) {
    for (const item of (set.channels ?? []).filter(channel => channel.title === TITLE).reverse()) await call("DELETE", `/deviceset/${index}/channel/${item.index}`);
  }

  // Puts the agent's demodulator on the dialled frequency. Demodulators the owner opened are left alone.
  async function sync(index, set, centre) {
    if (!output) await openSound();
    const wanted = demodulator(state.mode, state.width);
    const offset = Math.round(state.frequency + wanted.shift - centre);
    const base = `/deviceset/${index}/channel`;
    const channels = set.channels ?? [];
    let mine = channels.find(item => item.title === TITLE && item.id === wanted.type);
    for (const old of channels.filter(item => item.title === TITLE && item !== mine).sort((a, b) => b.index - a.index)) {
      await call("DELETE", `${base}/${old.index}`);
      if (mine && old.index < mine.index) mine = { ...mine, index: mine.index - 1 };
    }
    const settings = { inputFrequencyOffset: offset, ...wanted.settings, title: TITLE, ...(output ? { audioDeviceName: output.name, audioMute: 0 } : { audioMute: 1 }) };
    const send = async channel => {
      await call("PATCH", `${base}/${channel.index}/settings`, { channelType: wanted.type, direction: 0, [`${wanted.type}Settings`]: settings });
      applied = JSON.stringify([channel.uid, settings]);
    };
    if (mine) {
      if (applied !== JSON.stringify([mine.uid, settings]) || mine.deltaFrequency !== offset) await send(mine);
      return;
    }
    // A new demodulator plays on the system's default output until it is told otherwise. If that may be a radio's card, the
    // receiver is stopped meanwhile, so there is nothing to play.
    const hold = output?.isSystemDefault !== 1;
    const run = `/deviceset/${index}/device/run`;
    const before = new Set(channels.map(item => item.uid));
    const added = async () => ((await setsOf())[index]?.channels ?? []).filter(item => item.id === wanted.type && !before.has(item.uid));
    if (hold) await call("DELETE", run);
    try {
      await call("POST", base, { channelType: wanted.type, direction: 0 });
      await send(await until(async () => (await added())[0]));
    } catch (error) {
      for (const item of (await added().catch(() => [])).reverse()) await call("DELETE", `${base}/${item.index}`).catch(() => {});
      throw error; // The next turn tries again and starts the receiver.
    }
    if (hold) await call("POST", run);
  }

  async function change(next) {
    const before = { ...state };
    Object.assign(state, next);
    try { await retune(); return "RPRT 0"; }
    catch (error) {
      log(`Receptor SDR: ${error.message}`);
      Object.assign(state, before);
      return "RPRT -6";
    }
  }

  async function answer(line) {
    const [command, value, width] = line.split(" ");
    switch (command) {
      case "f": return String(state.frequency);
      case "m": return `${state.mode}\n${state.width}`;
      case "t": return "0";
      case "v": return "VFOA";
      case "s": return "0\nVFOA";
      case "\\dump_caps": return `Model name:\tRTL-SDR\nMfg name:\tSDRangel\nMode list: ${Object.keys(MODES).join(" ")}\nRPRT 0`;
      case "F": {
        const frequency = Number(value);
        if (!Number.isSafeInteger(frequency) || !range || frequency < range[0] || frequency > range[1]) return "RPRT -1";
        return change({ frequency });
      }
      case "M": {
        if (!Object.hasOwn(MODES, value ?? "")) return "RPRT -1";
        const [, usual, least, most] = MODES[value];
        return change({ mode: value, width: Number(width) > 0 ? Math.min(most, Math.max(least, Number(width))) : usual });
      }
      case "T": return value === "0" ? "RPRT 0" : "RPRT -11";
      default: return "RPRT -11";
    }
  }

  // The port is open only while the receiver works, so the radio shows as disconnected when it does not.
  function open() {
    if (server) return;
    const mine = net.createServer(socket => {
      let buffer = "";
      let turn = Promise.resolve();
      sockets.add(socket);
      socket.setEncoding("utf8");
      socket.on("error", () => {});
      socket.on("close", () => sockets.delete(socket));
      socket.on("data", chunk => {
        buffer += chunk;
        const lines = buffer.split("\n");
        buffer = lines.pop();
        if (buffer.length > 256) { socket.destroy(); return; }
        for (const line of lines) turn = turn.then(async () => { const reply = await answer(line.trim()); if (socket.writable) socket.write(`${reply}\n`); });
      });
    });
    server = mine;
    mine.on("error", error => { log(`Receptor SDR: ${error.message}`); if (server === mine) server = null; });
    mine.listen(port, "127.0.0.1");
  }

  function close() {
    server?.close();
    server = null;
    for (const socket of sockets) socket.destroy();
    output = null;
    applied = "";
  }

  return { frequency: () => state.frequency, silent: () => output === null, limit, remove, sync, open, close, answer };
}

module.exports = { createSdrRadio, demodulator, pickOutput, PROFILE, RIG_PORT, AUDIO_PORT, RANGES };
