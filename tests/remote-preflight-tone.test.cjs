"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const childProcess = require("node:child_process");
const { opusTone } = require("../remote-preflight-tone.cjs");

const hasFfmpeg = childProcess.spawnSync(process.env.RADICODEX_FFMPEG || "ffmpeg", ["-version"], { stdio: "ignore" }).status === 0;

test("the voice tone is about 3 s of 20 ms Opus packets without Ogg headers", { skip: !hasFfmpeg && "ffmpeg not installed" }, async () => {
  const packets = await opusTone();
  assert.ok(packets.length >= 145 && packets.length <= 155, `${packets.length} packets`);
  assert.ok(packets.every(packet => packet.length > 0 && packet.length <= 1024));
  assert.ok(packets.every(packet => !packet.subarray(0, 8).toString("latin1").startsWith("Opus")));
});
