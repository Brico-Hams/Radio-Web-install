"use strict";
// DOM-free audio helpers shared by remote-ui.js and the tests.
(function (root) {
  const TYPE_RX = 0x01;
  const TYPE_TX = 0x02;
  // v2 TX audio: type, press (uint32 BE), seq (uint32 BE), Opus. The press ties each packet to one key press.
  const TYPE_TX_PRESS = 0x03;
  const MAX_MESSAGE = 4096;
  const MAX_PRESS = 0xffffffff;

  function buildFrame(type, seq, packet) {
    const body = packet instanceof Uint8Array ? packet : new Uint8Array(packet);
    const frame = new Uint8Array(5 + body.length);
    frame[0] = type;
    new DataView(frame.buffer).setUint32(1, seq >>> 0, false);
    frame.set(body, 5);
    return frame;
  }

  function parseFrame(data) {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (bytes.length <= 5 || bytes.length > MAX_MESSAGE) return null;
    const type = bytes[0];
    if (type !== TYPE_RX && type !== TYPE_TX) return null;
    const seq = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(1, false);
    return { type, seq, packet: bytes.subarray(5) };
  }

  function buildPressFrame(press, seq, packet) {
    if (!Number.isInteger(press) || press < 1 || press > MAX_PRESS) throw new RangeError("press");
    const body = packet instanceof Uint8Array ? packet : new Uint8Array(packet);
    const frame = new Uint8Array(9 + body.length);
    const view = new DataView(frame.buffer);
    frame[0] = TYPE_TX_PRESS;
    view.setUint32(1, press, false);
    view.setUint32(5, seq >>> 0, false);
    frame.set(body, 9);
    return frame;
  }

  function parsePressFrame(data) {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (bytes.length <= 9 || bytes.length > MAX_MESSAGE || bytes[0] !== TYPE_TX_PRESS) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const press = view.getUint32(1, false);
    if (press < 1) return null;
    return { type: TYPE_TX_PRESS, press, seq: view.getUint32(5, false), packet: bytes.subarray(9) };
  }

  // One window per page load: a random id that lives only in memory and a press number that only grows.
  // Every key press (button, VOX, tune, CW) takes the next number; heartbeats and the release repeat it.
  function createPressWindow(random) {
    const bytes = random.getRandomValues(new Uint8Array(16));
    const id = [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
    let press = 0;
    return {
      get id() { return id; },
      get press() { return press; },
      next() {
        if (press >= MAX_PRESS) throw new RangeError("press");
        press += 1;
        return press;
      },
      key() { return press > 0 ? { window: id, press } : null; }
    };
  }

  // Voice TX is possible only when the station says so. A v2 station must also report tx.voice; a legacy hello has no such field.
  function voiceTx(hello, windowKeying) {
    const tx = hello && hello.tx;
    if (!tx || tx.allowed !== true) return false;
    return windowKeying ? tx.voice === true : tx.voice !== false;
  }

  // FT8, FT4 and WSPR are synthesised at the station: a radio that makes the tones itself (tx.digital) needs no audio output.
  function digitalTx(hello, windowKeying) {
    return voiceTx(hello, windowKeying) || (hello?.tx?.allowed === true && hello.tx.digital === true);
  }

  // Microphone uplink gate: packets leave only between start() and stop() and only while `ready()` holds.
  // A v2 station takes the downlink header (type 1); a legacy agent takes type 2.
  function createUplink({ send, ready, windowKeying }) {
    let held = false;
    let seq = 0;
    return {
      get held() { return held; },
      start() { held = true; },
      stop() { held = false; },
      push(packet) {
        if (!held || !ready() || packet.length < 1 || packet.length > MAX_MESSAGE - 5) return false;
        send(buildFrame((typeof windowKeying === "function" ? windowKeying() : windowKeying) ? TYPE_RX : TYPE_TX, seq, packet));
        seq = (seq + 1) >>> 0;
        return true;
      }
    };
  }

  // Receive passband shown by the audio waterfall: 0-6 kHz for AM/FM, 0-4 kHz otherwise.
  function passbandHz(mode) {
    return /^(AM|FM|WFM|PKTFM)$/i.test(String(mode || "")) ? 6000 : 4000;
  }

  function rmsToPercent(db) {
    if (!Number.isFinite(db)) return 0;
    return Math.max(0, Math.min(100, Math.round(((db + 60) / 60) * 100)));
  }

  function formatKhz(hz) {
    return Number.isFinite(hz) ? `${(hz / 1000).toFixed(3).replace(".", ",")} kHz` : "--";
  }

  const api = { TYPE_RX, TYPE_TX, TYPE_TX_PRESS, MAX_MESSAGE, MAX_PRESS, buildFrame, parseFrame, buildPressFrame, parsePressFrame, createPressWindow, voiceTx, digitalTx, createUplink, passbandHz, rmsToPercent, formatKhz };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RemoteAudioCore = api;
})(typeof self !== "undefined" ? self : globalThis);
