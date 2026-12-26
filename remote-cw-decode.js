"use strict";
// CW decoder of the remote shack console: it reads the received audio already decoded in this browser and writes text.
// Ported from QMX Manager (https://qmx-manager.com/, netVD, HB9HPG), src/cw/decodeur.ts, GPL-3.0. Changes: plain JavaScript,
// bounded text, reset between sessions. It works with any radio and has no way to key one.
(function (root) {
  const RATE = 48000;
  const BLOCK = 240; // 5 ms
  const TEXT_MAX = 2000;
  const MORSE = Object.freeze({
    ".-": "A", "-...": "B", "-.-.": "C", "-..": "D", ".": "E", "..-.": "F", "--.": "G", "....": "H", "..": "I", ".---": "J", "-.-": "K", ".-..": "L",
    "--": "M", "-.": "N", "---": "O", ".--.": "P", "--.-": "Q", ".-.": "R", "...": "S", "-": "T", "..-": "U", "...-": "V", ".--": "W", "-..-": "X",
    "-.--": "Y", "--..": "Z", "-----": "0", ".----": "1", "..---": "2", "...--": "3", "....-": "4", ".....": "5", "-....": "6", "--...": "7",
    "---..": "8", "----.": "9", ".-.-.-": ".", "--..--": ",", "..--..": "?", "-..-.": "/", "-...-": "=", ".-.-.": "+", "-....-": "-", ".--.-.": "@",
    "...-.-": "<SK>", "-.--.": "<KN>", ".-...": "<AS>"
  });

  function goertzel(block, hz) {
    const c = 2 * Math.cos((2 * Math.PI * hz) / RATE);
    let s1 = 0, s2 = 0;
    for (let i = 0; i < block.length; i++) { const s = block[i] + c * s1 - s2; s2 = s1; s1 = s; }
    return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2)) / block.length;
  }

  function createCwDecoder() {
    const block = new Float32Array(BLOCK);
    const search = new Float32Array(48);
    let fill, tone, level, noise, peak, down, ms, symbol, dot, count, text, spaced;
    function reset() {
      fill = 0; tone = 700; level = 0; noise = 0.001; peak = 0.01; down = false; ms = 0; symbol = ""; dot = 60; count = 0; text = ""; spaced = true;
      search.fill(0);
    }
    const write = value => { text = (text + value).slice(-TEXT_MAX); };

    function edge(nowDown, length) {
      if (nowDown || length < 12) return;
      if (length < dot * 2) { symbol += "."; dot = dot * 0.85 + length * 0.15; }
      else { symbol += "-"; dot = dot * 0.85 + (length / 3) * 0.15; }
      dot = Math.max(20, Math.min(240, dot));
    }

    function step() {
      // The strongest tone between 300 and 1240 Hz, on a running average, is looked for every half second.
      if (++count % 4 === 0) {
        let best = 0;
        for (let k = 0; k < search.length; k++) {
          search[k] = search[k] * 0.92 + goertzel(block, 300 + k * 20);
          if (search[k] > search[best]) best = k;
        }
        if (count % 100 === 0 && Math.abs(300 + best * 20 - tone) > 30) tone = 300 + best * 20;
      }
      level = level * 0.4 + goertzel(block, tone) * 0.6;
      peak = level > peak ? level : peak * 0.9995;
      noise = level < noise * 3 ? noise * 0.99 + level * 0.01 : noise * 1.0005;
      const isDown = peak > noise * 4 && level > noise + (peak - noise) * 0.45;
      ms += 5;
      if (isDown !== down) { edge(isDown, ms); down = isDown; ms = 0; if (isDown) spaced = false; }
      else if (!isDown && symbol && ms > dot * 2.5) { write(MORSE[symbol] ?? (symbol.length > 7 ? "" : "_")); symbol = ""; }
      else if (!isDown && !spaced && !symbol && ms >= dot * 6) { write(" "); spaced = true; }
    }

    reset();
    return {
      // Returns true when the text changed.
      push(pcm) {
        const before = text;
        for (let i = 0; i < pcm.length; i++) {
          block[fill++] = pcm[i];
          if (fill === BLOCK) { fill = 0; step(); }
        }
        return text !== before;
      },
      text: () => text,
      clear() { text = ""; },
      status: () => ({ toneHz: tone, wpm: Math.round(1200 / dot) }),
      reset
    };
  }

  const api = { createCwDecoder, MORSE };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RemoteCwDecode = api;
})(typeof self !== "undefined" ? self : globalThis);
