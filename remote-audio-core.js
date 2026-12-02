"use strict";
// DOM-free audio helpers shared by remote-ui.js and the tests.
(function (root) {
  const TYPE_RX = 0x01;
  const TYPE_TX = 0x02;
  const TYPE_TX_V2 = 0x03;
  const MAX_MESSAGE = 4096;

  function buildFrame(type, seq, packet) {
    const body = packet instanceof Uint8Array ? packet : new Uint8Array(packet);
    const frame = new Uint8Array(5 + body.length);
    frame[0] = type;
    new DataView(frame.buffer).setUint32(1, seq >>> 0, false);
    frame.set(body, 5);
    return frame;
  }

  // v2 TX audio: the press (uint32 big-endian) goes before the sequence, so audio of an old press cannot hold a new one.
  function buildTxFrameV2(press, seq, packet) {
    const body = packet instanceof Uint8Array ? packet : new Uint8Array(packet);
    const frame = new Uint8Array(9 + body.length);
    const view = new DataView(frame.buffer);
    frame[0] = TYPE_TX_V2;
    view.setUint32(1, press >>> 0, false);
    view.setUint32(5, seq >>> 0, false);
    frame.set(body, 9);
    return frame;
  }

  // v2: one per page load, from 16 random bytes, and only in memory. A reloaded or duplicated tab is another window,
  // so it can never hold this window's press. Each press (button, VOX, tune or CW) takes the next number.
  function createWindowKeying(bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.length !== 16) throw new TypeError("16 random bytes are needed");
    const windowId = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
    let press = 0;
    return {
      windowId,
      // Past 4294967295 the agent refuses the press; reloading the page starts a new window.
      next() {
        press += 1;
        return { window: windowId, press };
      }
    };
  }

  function parseFrame(data) {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (bytes.length <= 5 || bytes.length > MAX_MESSAGE) return null;
    const type = bytes[0];
    if (type !== TYPE_RX && type !== TYPE_TX) return null;
    const seq = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(1, false);
    return { type, seq, packet: bytes.subarray(5) };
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

  const api = { TYPE_RX, TYPE_TX, TYPE_TX_V2, MAX_MESSAGE, buildFrame, buildTxFrameV2, createWindowKeying, parseFrame, passbandHz, rmsToPercent, formatKhz };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RemoteAudioCore = api;
})(typeof self !== "undefined" ? self : globalThis);
