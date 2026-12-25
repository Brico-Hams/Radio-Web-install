"use strict";
// Simulated (tr)uSDX: a port for trusdx-broker.cjs and a stand-in for serialport's SerialPort. While it streams it sends
// "US" + samples; a command ends the stream, is answered, and "US" starts it again. In TX the bytes after "US" are sound.
// As measured on a real one: it answers while it transmits too but sends no samples then, and the orders sent right behind
// the RX that ends a transmission are lost.
const { EventEmitter } = require("node:events");

function createTrusdxSim({ freq = 14074000, mode = "2", deaf = false } = {}) {
  const sim = {
    freq, mode, deaf, tx: false, stream: 0, log: [], sound: Buffer.alloc(0), opens: 0, ignoreRx: 0,
    data: null, gone: null, soundIn: false, text: ""
  };
  const reply = text => sim.data?.(Buffer.from(text, "latin1"));
  function run(line) {
    sim.log.push(line);
    let answer = "";
    let ended = false;
    if (line === "FA") answer = `FA${String(sim.freq).padStart(11, "0")};`;
    else if (/^FA\d{11}$/.test(line)) sim.freq = Number(line.slice(2));
    else if (line === "MD") answer = `MD${sim.mode};`;
    else if (/^MD\d$/.test(line)) sim.mode = line[2];
    else if (/^UA\d$/.test(line)) sim.stream = Number(line[2]);
    else if (line === "TX0") sim.tx = true;
    else if (line === "RX") { if (sim.ignoreRx) sim.ignoreRx -= 1; else { ended = sim.tx; sim.tx = false; if (ended) sim.lostUntil = Date.now() + 40; } }
    else answer = "?;";
    const text = `${sim.stream ? ";" : ""}${answer}${sim.stream ? "US" : ""}`;
    if (sim.latency) setTimeout(() => reply(text), sim.latency); else reply(text);
    return ended;
  }
  sim.write = async bytes => {
    if (sim.deaf || Date.now() < (sim.lostUntil || 0)) return;
    for (const byte of bytes) {
      if (sim.soundIn) {
        if (byte !== 0x3b) { sim.sound = Buffer.concat([sim.sound, Buffer.from([byte])]); continue; }
        sim.soundIn = false;
      } else if (byte === 0x3b) {
        const line = sim.text;
        sim.text = "";
        if (line && run(line)) return;
      } else {
        sim.text += String.fromCharCode(byte);
        if (sim.text === "US") { sim.soundIn = true; sim.text = ""; }
      }
    }
  };
  sim.play = samples => { if (sim.stream && !sim.tx) sim.data?.(Buffer.from(samples)); };
  const noise = setInterval(() => { if (!sim.quiet) sim.play(Buffer.alloc(156, 128)); }, 20);
  noise.unref();
  sim.unplug = () => { const gone = sim.gone; sim.data = null; sim.gone = null; sim.soundIn = false; gone?.(); };
  sim.open = async () => {
    if (sim.missing) throw new Error("File not found");
    sim.opens += 1;
    if (sim.openMs) await new Promise(resolve => setTimeout(resolve, sim.openMs));
    return { write: bytes => sim.write(bytes), stream: bytes => sim.write(bytes), onData(fn) { sim.data = fn; }, onClose(fn) { sim.gone = fn; }, async close() { sim.unplug(); } };
  };
  sim.SerialPort = class extends EventEmitter {
    constructor(options) { super(); sim.options = options; }
    open(cb) { sim.opens += 1; sim.data = bytes => this.emit("data", bytes); setImmediate(cb); }
    set(lines, cb) { sim.lines = lines; setImmediate(cb); }
    write(bytes, cb) { void sim.write(bytes); setImmediate(cb); return true; }
    drain(cb) { setImmediate(cb); }
    close(cb) { setImmediate(() => { cb?.(); this.emit("close"); }); }
  };
  return sim;
}

module.exports = { createTrusdxSim };
