import { test } from "node:test";
import assert from "node:assert/strict";
import { DM32_FLASH, verifyDumpPair, calibrationCandidate } from "../dm32-backup.mjs";

test("DM32 checks both exact-sized physical reads and reports the digest", async () => {
  const data = new Uint8Array(DM32_FLASH.program);
  data[0] = 1;
  const report = await verifyDumpPair("program", data, data.slice());
  assert.equal(report.bytes, 0x100000);
  assert.match(report.sha256, /^[0-9a-f]{64}$/);
  await assert.rejects(verifyDumpPair("program", data, data.subarray(1)), /dos lecturas/);
  const mismatch = data.slice();
  mismatch[1024] = 9;
  await assert.rejects(verifyDumpPair("program", data, mismatch), /0x400/);
  data[0] = 0;
  await assert.rejects(verifyDumpPair("program", data, data.slice()), /uniforme/);
});

test("DM32 verifies a 2 MiB program chip only when explicitly selected", async () => {
  const full = new Uint8Array(0x200000);
  full[0x1fffff] = 4;
  await assert.rejects(verifyDumpPair("program", full, full.slice()), /dos lecturas/);
  const report = await verifyDumpPair("program", full, full.slice(), 0x200000);
  assert.equal(report.bytes, 0x200000);
});

test("DM32 extracts only a unique nonblank calibration candidate", async () => {
  const data = new Uint8Array(DM32_FLASH.data);
  assert.equal((await calibrationCandidate(data)).page, null);
  data[0x1fff] = 2;
  assert.equal((await calibrationCandidate(data)).page, null);
  data[0x1001] = 7;
  const result = await calibrationCandidate(data);
  assert.equal(result.offset, 0x1000);
  assert.equal(result.page[1], 7);
  assert.equal(result.page.length, 0x1000);
  assert.match(result.sha256, /^[0-9a-f]{64}$/);
  data[0x2fff] = 2;
  assert.deepEqual(await calibrationCandidate(data), { candidates: [0x1000, 0x2000], page: null });
});
