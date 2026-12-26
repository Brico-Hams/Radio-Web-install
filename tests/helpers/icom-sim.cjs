"use strict";
// Simulated Icom on the transport interface of icom-civ-transport.cjs: { write, onFrame, onClose, close }.
// Answers 03 (frequency), 05 (set frequency), 1C 00 (PTT), 1A 05 <sub> reads/writes from a table, FA otherwise.
const { CIV, frame, parseFrame } = require("../../icom-civ-safety.cjs");

const bcdFreq = hz => { const digits = String(hz).padStart(10, "0"); const out = []; for (let i = 8; i >= 0; i -= 2) out.push(parseInt(digits.slice(i, i + 2), 16)); return out; };

function createIcomSim({ address = 0x98, values = {}, ptt = false, freq = 14074000, noTx = false } = {}) {
  const frameListeners = [];
  const closeListeners = [];
  const sim = {
    address, values: { ...values }, ptt, freq, log: [], closed: false,
    // Switches: silent (no reply), corrupt (malformed reply), nak (always FA), delayMs, keepOld (ignore 1A 05 writes),
    // dropAfterWrite (close right after a 1A 05 write), broadcastDuring (a transceive frame before each reply).
    opts: { silent: false, corrupt: false, nak: false, delayMs: 0, keepOld: false, dropAfterWrite: false, broadcastDuring: false },
    emit(bytes) { if (!sim.closed) for (const listener of frameListeners) listener(Buffer.from(bytes)); },
    drop() { if (sim.closed) return; sim.closed = true; for (const listener of closeListeners) listener(); },
    reply(body) {
      const send = () => {
        if (sim.opts.broadcastDuring) sim.emit(frame(CIV.BROADCAST, [0x00, ...bcdFreq(sim.freq)], address));
        if (sim.opts.corrupt) return sim.emit([CIV.PREAMBLE, CIV.PREAMBLE, CIV.CONTROLLER, address, CIV.EOM]);
        sim.emit(frame(CIV.CONTROLLER, sim.opts.nak ? [CIV.NAK] : body, address));
      };
      if (sim.opts.delayMs) setTimeout(send, sim.opts.delayMs); else setImmediate(send);
    },
    transport: {
      async write(bytes) {
        if (sim.closed) throw new Error("port closed");
        const parsed = parseFrame(Buffer.from(bytes));
        if (!parsed || parsed.to !== address) return;
        const body = [...parsed.body];
        sim.log.push(Buffer.from(body).toString("hex"));
        if (sim.opts.silent) return;
        const [cmd, sub] = body;
        if (cmd === 0x03 && body.length === 1) return sim.reply([0x03, ...bcdFreq(sim.freq)]);
        // 25 00: selected VFO frequency, 07 D2: main/sub band (IC-7610 class; Hamlib asks both at open).
        if (cmd === 0x25 && sub === 0x00 && body.length === 2) return sim.reply([0x25, 0x00, ...bcdFreq(sim.freq)]);
        if (cmd === 0x25 && sub === 0x00 && body.length === 7) { sim.freq = Number(body.slice(2).reverse().map(b => b.toString(16).padStart(2, "0")).join("")); return sim.reply([CIV.ACK]); }
        if (cmd === 0x07 && sub === 0xd2 && body.length === 2) return sim.reply([0x07, 0xd2, 0x00]);
        if (cmd === 0x05 && body.length === 6) { sim.freq = Number(body.slice(1).reverse().map(b => b.toString(16).padStart(2, "0")).join("")); return sim.reply([CIV.ACK]); }
        if (cmd === 0x1c && sub === 0x00 && body.length === 2) return noTx ? sim.reply([CIV.NAK]) : sim.reply([0x1c, 0x00, sim.ptt ? 1 : 0]);
        if (cmd === 0x1c && sub === 0x00 && body.length === 3) { sim.ptt = body[2] !== 0; return sim.reply([CIV.ACK]); }
        if (cmd === 0x1a && sub === 0x05 && body.length >= 4) {
          const key = Buffer.from(body.slice(2, 4)).toString("hex");
          if (!(key in sim.values)) return sim.reply([CIV.NAK]);
          if (body.length === 4) return sim.reply([...body, ...Buffer.from(sim.values[key], "hex")]);
          if (!sim.opts.keepOld) sim.values[key] = Buffer.from(body.slice(4)).toString("hex");
          if (sim.opts.dropAfterWrite) { setImmediate(() => sim.drop()); return; }
          return sim.reply([CIV.ACK]);
        }
        return sim.reply([CIV.NAK]);
      },
      onFrame(listener) { frameListeners.push(listener); },
      onClose(listener) { closeListeners.push(listener); },
      async close() { sim.drop(); }
    }
  };
  return sim;
}

module.exports = { createIcomSim, bcdFreq };
