"use strict";
// The preflight's voice test signal: a 1 kHz tone of 3 s as 20 ms Opus packets, the same frames a remote console's
// microphone sends up the audio link. Built once with ffmpeg (already the station's audio tool) and kept in memory.
const childProcess = require("node:child_process");
const { OggPacketParser } = require("./remote-audio.cjs");

const TONE_ARGS = Object.freeze([
  "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=1000:sample_rate=48000:duration=3",
  "-ac", "1", "-c:a", "libopus", "-b:a", "24k", "-frame_duration", "20", "-application", "voip", "-f", "ogg", "-"
]);
let cached = null;

function opusTone({ ffmpegPath = process.env.RADICODEX_FFMPEG || "ffmpeg", spawn = childProcess.spawn, timeoutMs = 15000 } = {}) {
  if (cached) return cached;
  cached = new Promise((resolve, reject) => {
    const parser = new OggPacketParser();
    const packets = [];
    const child = spawn(ffmpegPath, TONE_ARGS, { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.stdout.on("data", chunk => packets.push(...parser.feed(chunk)));
    child.on("error", error => { clearTimeout(timer); reject(error); });
    child.on("close", code => {
      clearTimeout(timer);
      if (code === 0 && packets.length > 0) resolve(packets);
      else reject(new Error(`ffmpeg no ha generado el tono (${code}).`));
    });
  });
  cached.catch(() => { cached = null; });
  return cached;
}

module.exports = { opusTone, TONE_ARGS };
