const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../radio-core.js");
require("../transports.js");
require("../backup-store.js");
require("../quansheng-connector.js");
require("../quansheng-tools.js");
require("../quansheng-channels.js");
require("../planning-core.js");
require("../gd77-connector.js");
require("../codeplug-editor.js");

const le = data => new DataView(data.buffer, data.byteOffset, data.byteLength);
const key = [0x16, 0x6c, 0x14, 0xe6, 0x2e, 0x91, 0x0d, 0x40, 0x21, 0x35, 0xd5, 0x40, 0x13, 0x03, 0xe9, 0x80];
function response(type, data, badCRC = false) {
  const body = new Uint8Array(4 + data.length + 2);
  le(body).setUint16(0, type, true);
  le(body).setUint16(2, data.length, true);
  body.set(data, 4);
  le(body).setUint16(body.length - 2, badCRC ? 0x1234 : 0xffff, true);
  const packet = new Uint8Array(body.length + 6);
  packet.set([0xab, 0xcd, (body.length - 2) & 255, (body.length - 2) >> 8]);
  packet.set(body.map((byte, i) => byte ^ key[i % 16]), 4);
  packet.set([0xdc, 0xba], packet.length - 2);
  return packet;
}
function baseFlash() {
  const flash = new Uint8Array(0x200000).fill(255);
  const image = new Uint8Array(1024).fill(0);
  le(image).setUint32(0, 0x20003000, true);
  le(image).setUint32(4, 0x08002841, true);
  image.set(new TextEncoder().encode("F4HWN v6.2.0\0"), 64);
  const header = flash.subarray(0x20000, 0x20040);
  header.fill(0);
  le(header).setUint32(0, 0x31424d46, true);
  le(header).setUint16(4, 1, true);
  le(header).setUint16(6, 1, true);
  le(header).setUint32(8, image.length, true);
  le(header).setUint32(12, R.crc32(image), true);
  header.set(new TextEncoder().encode("Main"), 16);
  header.set(new TextEncoder().encode("v6.2.0"), 32);
  flash.set(image, 0x21000);
  for (let i = 0; i < 512; i++) flash[0x10000 + i] = i & 255;
  return flash;
}
function spectrumBlob() {
  const bytes = new Uint8Array(208);
  bytes.set(new TextEncoder().encode("BHSP"));
  bytes[4] = 1; bytes[5] = 1;
  bytes.set(new TextEncoder().encode("RAM1"), 12);
  le(bytes).setUint32(20, 14500000, true);
  le(bytes).setUint32(24, 125, true);
  le(bytes).setUint16(28, 128, true);
  le(bytes).setUint16(30, 20, true);
  bytes[32] = 1;
  le(bytes).setUint32(204, R.crc32(bytes.subarray(0, 204)), true);
  return bytes;
}
class QuanshengDevice extends R.BufferedTransport {
  constructor() { super(); this.flash = baseFlash(); this.commands = []; this.configuration = new Uint8Array(0xa180).fill(255); }
  async open(baud) { assert.equal(baud, 38400); this.opened = true; }
  async close() { this.opened = false; }
  async write(frame) {
    const { type, data } = R.decodeQuanshengPacket(frame);
    this.commands.push({ type, data: data.slice() });
    let result;
    if (type === 0x0514) {
      this.sessionTimestamp = le(data).getUint32(0, true);
      result = new Uint8Array(36);
      result.set(new TextEncoder().encode(this.version || "F4HWN v6.2.0"));
    } else if (type === 0x7b20) {
      assert.equal(data.length, 4);
      assert.equal(data[0], 1);
      assert.equal(data[1], 0);
      result = new Uint8Array(140);
      result[0] = 1; result[2] = 3; result[3] = 5;
      result.set(data.subarray(2), 4);
      le(result).setUint32(8, 7, true);
      le(result).setUint32(12, 60000, true);
      le(result).setUint32(16, 15000, true);
      le(result).setUint16(32, 2, true);
      result[34] = 3; result[35] = 1;
      le(result).setUint32(36, 1000, true);
      le(result).setUint32(40, 12000, true);
      if (this.statsWrongSequence) result[4] ^= 1;
      if (this.statsNoSession) result[1] = 3;
      if (this.statsBadFlags) result[2] = 16;
      if (this.statsBadGain) result[34] = 6;
      if (this.statsBadTime) le(result).setUint32(40, 16000, true);
      if (this.statsBadFox) result[3] = 1;
      if (this.statsBadEmpty) result[20] = 1;
      if (this.statsBadReserved) result[6] = 1;
      if (this.statsError) result[2] = 15;
    } else if (type === 0x7b10) {
      const operation = data[1];
      assert.equal(data.length, operation === 2 || operation === 3 ? 110 : 6);
      result = new Uint8Array(operation < 2 ? 110 : 6);
      result[0] = 1;
      result.set(data.subarray(2, 6), 2);
      const token = le(data).getUint32(2, true);
      assert.notEqual(token, 0);
      this.presets ||= spectrumBlob();
      if (operation === 0) {
        this.presetToken = token;
        this.presetSnapshot = this.presets.slice();
        result.set(this.presetSnapshot.subarray(0, 104), 6);
      } else if (operation === 1) {
        assert.equal(token, this.presetToken);
        result.set(this.presetSnapshot.subarray(104), 6);
      } else if (operation === 2) {
        this.presetToken = token;
        this.presetUpload = new Uint8Array(208);
        this.presetUpload.set(data.subarray(6));
      } else if (operation === 3) {
        assert.equal(token, this.presetToken);
        this.presetUpload.set(data.subarray(6), 104);
      } else if (operation === 4) {
        assert.equal(token, this.presetToken);
        if (!this.ignorePresetCommit) this.presets = this.presetUpload.slice();
      }
      if (this.presetWrongToken) result[2] ^= 1;
      if (this.presetRejected) result[1] = 3;
      if (this.presetCorruptRead && operation === 1) result[10] ^= 1;
    } else if (type === 0x7b30) {
      // Firmware model of BH_PASS_Request: session auth, erase, staged writes, verified commit.
      const operation = data[1], index = data[10], count = data[11];
      this.passEntries ||= new Uint8Array(64 * 32).fill(0x5a);
      this.passCount ??= 0;
      result = new Uint8Array(12 + (operation === 4 ? count * 32 : 0));
      result[0] = 1; result[2] = operation; result[8] = index; result[9] = count; result[10] = 64; result[11] = 32;
      let status = 0;
      if (le(data).getUint32(2, true) !== this.sessionTimestamp) status = 5;
      else if (operation === 1) { this.passEntries.fill(255); this.passCount = 0; }
      else if (operation === 2) {
        assert.equal(data.length, 12 + count * 32);
        assert(count >= 1 && count <= 4 && index + count <= 64);
        if (!this.passIgnoreWrite) this.passEntries.set(data.subarray(12), index * 32);
      } else if (operation === 3) {
        try { for (let i = 0; i < count; i++) R.decodeSatellitePass(this.passEntries.subarray(i * 32, i * 32 + 32)); this.passCount = count; }
        catch { status = 8; }
      } else if (operation === 4) result.set(this.passEntries.subarray(index * 32, (index + count) * 32), 12);
      if (le(data).getUint32(6, true) && status !== 5) this.passClock = le(data).getUint32(6, true);
      result[1] = status;
      result[3] = this.passCount;
      le(result).setUint32(4, this.passClock || 0, true);
    } else if (type === 0x7b00 && data.length === 12) {
      // CAT RX v2: old firmware answers with a v1 reply (status 2, capabilities 15); v2 firmware adds the uplink.
      this.catV2Requests = (this.catV2Requests || []).concat([Array.from(data)]);
      result = new Uint8Array(this.catV2 ? 20 : 16);
      result[0] = this.catV2 ? 2 : 1;
      result.set(data.subarray(2, 4), 2);
      const operation = data[1];
      if (!this.catV2) {
        result[1] = 2;
        le(result).setUint32(4, 15, true);
      } else {
        le(result).setUint32(4, 31, true);
        if (this.catPending && operation === 0 && !this.catStuck) { this.catApplied = this.catTarget; this.catPending = false; }
        if (operation !== 0) {
          result[1] = this.catActive ? 1 : 5;
          if (this.catActive) {
            this.catTarget = operation === 1 ? le(data).getUint32(4, true) : 43500000;
            this.catRemote = operation === 1;
            this.catUplink = operation === 1 ? le(data).getUint32(8, true) : 0;
            this.catPending = true;
          }
        }
        le(result).setUint32(8, this.catActive ? this.catApplied || 43500000 : 0, true);
        le(result).setUint32(12, (this.catActive ? 1 : 0) | (this.catRemote ? 2 : 0) | (this.catPending ? 4 : 0) |
          (this.catRemote && this.catUplink ? 32 : 0) | (this.txArmed ? 64 : 0) | (this.txKeyed ? 128 : 0), true);
        le(result).setUint32(16, this.catRemote ? this.catUplink || 0 : 0, true);
      }
    } else if (type === 0x7b00) {
      assert.equal(data.length, 8);
      assert.equal(data[0], 1);
      const operation = data[1];
      result = new Uint8Array(16);
      result[0] = 1;
      result.set(data.subarray(2, 4), 2);
      le(result).setUint32(4, this.catNewFirmware ? 15 : 7, true);
      if (this.catPending && operation === 0 && !this.catStuck) {
        this.catApplied = this.catTarget;
        this.catPending = false;
      }
      if (operation !== 0) {
        result[1] = this.catActive ? 1 : 5;
        if (this.catActive) {
          this.catTarget = operation === 1 ? le(data).getUint32(4, true) : 43500000;
          this.catRemote = operation === 1;
          this.catPending = true;
        }
      }
      le(result).setUint32(8, this.catActive ? this.catApplied || 43500000 : 0, true);
      le(result).setUint32(12, (this.catActive ? 1 : 0) | (this.catRemote ? 2 : 0) | (this.catPending ? 4 : 0) |
        (this.catNewFirmware && this.catRemoteEnabled ? 8 : 0) | (this.catNewFirmware && this.catHoldoff ? 16 : 0), true);
      if (this.catWrongSequence) result[2] ^= 1;
      if (this.catBadVersion) result[0] = 2;
      if (this.catBadFlags) le(result).setUint32(12, 8, true);
      if (this.catBadFrequency) le(result).setUint32(8, 1, true);
      if (this.catBadCapabilities) le(result).setUint32(4, 31, true);
      if (this.catRejected) result[1] = 6;
    } else if (type === 0x7b02) {
      assert.equal(data.length, 8);
      assert.equal(data[0], 1);
      const operation = data[1];
      result = new Uint8Array(16);
      result[0] = 1;
      result.set(data.subarray(2, 4), 2);
      const permitted = this.txArmed || (this.catNewFirmware && this.catRemoteEnabled);
      if (operation === 1) {
        result[1] = this.txLimit ? 8 : this.catHoldoff || !permitted ? 5 : this.txDenied ? 7 : this.txKeyed ? 0 : 1;
        if (result[1] <= 1) this.txKeyed = true;
      } else if (operation === 2) {
        this.txKeyed = false;
      } else if (this.txDenied) result[1] = 7;
      le(result).setUint32(4, this.catNewFirmware ? 24 : 8, true);
      le(result).setUint32(8, (this.txArmed ? 1 : 0) | (this.txKeyed ? 2 : 0) | (this.txLimit ? 8 : 0) |
        (this.catNewFirmware && this.catRemoteEnabled ? 16 : 0) | (this.catNewFirmware && this.catHoldoff ? 32 : 0) |
        (this.txDenied ? 3 << 8 : 0), true);
    } else if (type === 0x051b) {
      const offset = le(data).getUint16(0, true);
      const length = data[2];
      result = new Uint8Array(length + 4);
      le(result).setUint16(0, offset, true);
      result[2] = this.badConfiguration && offset < 0xb000 ? length - 1 : length;
      const physical = offset >= 0xc000 ? 0x11000 + offset - 0xc000 : 0x10000 + offset - 0xb000;
      result.set(offset < 0xb000 ? this.configuration.subarray(offset, offset + length) :
        this.flash.subarray(physical, physical + length), 4);
    } else if (type === 0x051d) {
      const offset = le(data).getUint16(0, true);
      assert.equal(data[2], 8);
      assert.equal(data.length, 16);
      if (offset < 0xb000) {
        assert.equal(data[3], 0);
        assert.ok(offset + 8 <= 0x8800);
        if (!this.ignoreConfigurationWrites) this.configuration.set(data.subarray(8), offset);
      } else {
        assert.equal(data[3], 1);
        assert.ok(offset >= 0xb000 && offset + 8 <= 0xb200 || offset >= 0xc000 && offset + 8 <= 0xc408);
        const physical = offset >= 0xc000 ? 0x11000 + offset - 0xc000 : 0x10000 + offset - 0xb000;
        if (!this.ignoreProtectedWrites) this.flash.set(data.subarray(8), physical);
      }
      result = data.slice(0, 2);
    } else if (type === 0x0738) {
      const address = le(data).getUint32(0, true);
      const length = le(data).getUint16(4, true);
      result = new Uint8Array(length + 7);
      le(result).setUint32(0, address, true);
      le(result).setUint16(4, length, true);
      result[6] = this.rejectFlash ? 8 : 0;
      result.set(this.flash.subarray(address, address + length), 7);
    } else if (type === 0x0720) {
      result = new Uint8Array(66);
      result[0] = data[0];
      const address = 0x20000 + data[0] * 0x20000;
      result.set(this.flash.subarray(address, address + 64), 2);
      result[1] = le(result).getUint32(2, true) === 0x31424d46 ? 0 : 1;
    } else if (type === 0x073e) {
      result = new Uint8Array(13);
      const address = le(data).getUint32(0, true);
      const length = le(data).getUint32(4, true);
      assert.ok(length > 0 && length <= 4096, "Firmware CRC command accepts at most one 4 KiB sector");
      le(result).setUint32(0, address, true);
      le(result).setUint32(4, length, true);
      le(result).setUint32(8, R.crc32(this.flash.subarray(address, address + length)) ^
        (this.badFlashCRC || this.badFlashCRCAddress === address ? 1 : 0), true);
    } else if (type === 0x073a) {
      const address = le(data).getUint32(0, true);
      assert.notEqual(address, 0x10000);
      assert.equal(address % 4096, 0);
      assert.equal(le(data).getUint32(4, true), this.timestamp);
      this.flash.fill(255, address, address + 4096);
      result = new Uint8Array(5);
      le(result).setUint32(0, address, true);
    } else if (type === 0x073c) {
      const address = le(data).getUint32(0, true);
      const size = le(data).getUint16(4, true);
      assert.ok(address >= 0x11000 || address + size <= 0x10000);
      assert.equal(le(data).getUint32(6, true), this.timestamp);
      if (!this.ignoreFlashWrite) this.flash.set(data.subarray(10), address);
      result = new Uint8Array(7);
      le(result).setUint32(0, address, true);
      le(result).setUint16(4, size, true);
    } else if (type === 0x0722) {
      this.flash.fill(255, 0x20000 + data[0] * 0x20000, 0x40000 + data[0] * 0x20000);
      result = Uint8Array.of(data[0], 0);
    } else if (type === 0x0724) {
      const address = 0x20000 + data[0] * 0x20000 + le(data).getUint32(2, true);
      assert.equal(data.length, 12 + le(data).getUint16(6, true));
      this.flash.set(data.subarray(12), address);
      result = Uint8Array.of(data[0], 0);
    } else if (type === 0x0726) {
      const address = 0x20000 + data[0] * 0x20000;
      const header = this.flash.subarray(address, address + 64);
      const size = le(header).getUint32(8, true);
      const crc = R.crc32(this.flash.subarray(address + 0x1000, address + 0x1000 + size));
      result = new Uint8Array(6);
      le(result).setUint32(0, this.badValidation ? crc ^ 1 : crc, true);
      result[4] = data[0];
      result[5] = crc === le(header).getUint32(12, true) ? 0 : 5;
    } else if (type === 0x0728) {
      this.flash.fill(255, 0xb0000 + data[0] * 0x10000, 0xc0000 + data[0] * 0x10000);
      result = Uint8Array.of(data[0], 0);
    } else if (type === 0x0730 || type === 0x0736) {
      if (this.noApps) return;
      const slot = data[0], base = 0x102000 + slot * 0x2000, header = this.flash.subarray(base, base + 64);
      let status = slot >= (this.appSlots || 16) ? 1 : le(header).getUint32(0, true) !== 0x31504146 ? 2 : 0;
      result = type === 0x0730 ? new Uint8Array(66) : new Uint8Array(2);
      result[0] = slot; result[1] = status;
      if (type === 0x0730) result.set(header, 2);
    } else if (type === 0x0732) {
      const authorized = le(data).getUint32(2, true) === this.timestamp;
      if (authorized) this.flash.fill(255, 0x102000 + data[0] * 0x2000, 0x104000 + data[0] * 0x2000);
      result = Uint8Array.of(data[0], authorized ? 0 : 8);
    } else if (type === 0x0734) {
      assert.equal(le(data).getUint32(8, true), this.timestamp);
      this.flash.set(data.subarray(12), 0x102000 + data[0] * 0x2000 + le(data).getUint32(2, true));
      if (this.corruptAppWrite) this.flash[0x102000 + data[0] * 0x2000 + le(data).getUint32(2, true)] ^= 1;
      result = Uint8Array.of(data[0], 0);
    } else throw new Error(`Unexpected command ${type.toString(16)}`);
    if (type === 0x0514) this.timestamp = le(data).getUint32(0, true);
    const answer = response(type + 1, result);
    this.push(answer.subarray(0, 5));
    this.push(answer.subarray(5));
  }
}
test("CAT RX v2: uplink solo con firmware v2 y TX armado en la radio; v1 sigue sin cambios", async () => {
  const device = new QuanshengDevice();
  device.catNewFirmware = true;
  device.catV2 = true;
  device.catActive = true;
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const down = 43688800, up = 14592500;
  // TX not armed on the radio: the uplink is never sent (uplink field 0).
  let state = await connector.setCatReceive(down, up);
  assert.equal(state.uplinkSent, false);
  assert.equal(state.uplinkReason, "tx-not-armed");
  const sets = () => device.catV2Requests.filter(request => request[1] === 1);
  assert(sets().length > 0 && sets().every(request => request[0] === 2 && request.length === 12));
  assert(sets().every(request => le(Uint8Array.from(request)).getUint32(8, true) === 0));
  // Armed with key 9: the uplink travels in the same SET and is echoed back.
  device.txArmed = true;
  state = await connector.setCatReceive(down, up);
  assert.equal(state.uplinkSent, true);
  assert.equal(state.version, 2);
  assert.equal(state.uplink10Hz, up);
  assert.equal(state.txArmed, true);
  assert.equal(state.halfDuplex, true);
  assert.equal(le(Uint8Array.from(sets().at(-1))).getUint32(8, true), up);
  assert.equal(le(Uint8Array.from(sets().at(-1))).getUint32(4, true), down);
  // Out-of-band uplink is refused before anything is sent.
  const count = device.commands.length;
  assert.throws(() => connector.setCatReceive(down, 12000000), /Uplink CAT fuera de banda/);
  assert.equal(device.commands.length, count);
  // No change is queued while the radio is keyed (half duplex: no retune during TX).
  device.txKeyed = true;
  const keyed = await connector.setCatReceive(down + 100, up + 100);
  assert.equal(keyed.uplinkSent, false);
  assert.equal(keyed.uplinkReason, "keyed");
  device.txKeyed = false;
  const stopped = await connector.stopCatReceive();
  assert.equal(stopped.remote, false);
  assert.equal(stopped.uplink10Hz, 0);
  await connector.disconnect();
});
test("CAT RX v2: firmware v1 no admite uplink y se recurre a RX v1", async () => {
  const device = new QuanshengDevice();
  device.catNewFirmware = true;
  device.catActive = true;
  device.txArmed = true;
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const state = await connector.setCatReceive(43688800, 14592500);
  assert.equal(state.version, 1);
  assert.equal(state.uplinkSent, false);
  assert.equal(state.uplinkReason, "v1-firmware");
  assert.equal(state.appliedFrequency10Hz, 43688800);
  assert.equal(connector.catUplinkSupported, false);
  const v1Sets = device.commands.filter(command => command.type === 0x7b00 && command.data.length === 8 && command.data[1] === 1);
  assert(v1Sets.length > 0 && v1Sets.every(command => command.data[0] === 1));
  // The probe is not repeated on later steps.
  const probes = device.catV2Requests.length;
  await connector.setCatReceive(43688900, 14592400);
  assert.equal(device.catV2Requests.length, probes);
  await connector.disconnect();
});
test("CAT RX Bricohams consulta capacidades, confirma aplicacion y restaura sin escribir memoria", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  assert.equal((await connector.getCatStatus()).active, false);
  device.catActive = true;
  connector.catSequence = 0xffff;
  const state = await connector.setCatReceive(14580000);
  assert.equal(state.appliedFrequency10Hz, 14580000);
  assert.equal(state.remote, true);
  assert.equal(state.pending, false);
  assert.equal(state.leaseMilliseconds, 3000);
  const stopped = await connector.stopCatReceive();
  assert.equal(stopped.appliedFrequency10Hz, 43500000);
  assert.equal(stopped.remote, false);
  assert(device.commands.every(command => [0x0514, 0x7b00].includes(command.type)));
  assert(device.commands.some(command => command.type === 0x7b00 && le(command.data).getUint16(2, true) === 0));
  await connector.disconnect();
});
test("CAT RX rechaza frecuencias invalidas antes de enviar y no acepta estado pendiente como exito", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const count = device.commands.length;
  for (const value of [0, 13599999, 17400001, 39999999, 47000001, 14580000.1, NaN, "14580000"]) {
    assert.throws(() => connector.setCatReceive(value), /fuera de banda/);
  }
  assert.equal(device.commands.length, count);
  await assert.rejects(connector.setCatReceive(14580000), /Entra primero/);
  assert(!device.commands.some(command => command.type === 0x7b00 && command.data[1] !== 0));
  await connector.disconnect();
  await connector.connect("UV-K5-V3");
  device.catActive = true;
  device.catStuck = true;
  await assert.rejects(connector.setCatReceive(14580000), /sigue pendiente/);
  assert.equal(connector.connected, true);
  await connector.disconnect();
});
test("CAT RX: sin armar es recuperable, se espera hasta armar y no obliga a reconectar", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  await assert.rejects(connector.setCatReceive(14580000), error => error.code === "CAT_NOT_ARMED" && /Entra primero/.test(error.message) && !/Desconecta/.test(error.message));
  assert.equal(connector.connected, true);
  let waits = 0;
  const armed = await connector.waitCatArmed({ intervalMs: 5, onWaiting: () => { if (++waits === 3) device.catActive = true; } });
  assert.equal(armed.active, true);
  assert.ok(waits >= 3);
  const state = await connector.setCatReceive(14580000);
  assert.equal(state.appliedFrequency10Hz, 14580000);
  await connector.disconnect();
});
test("CAT RX firmware nuevo (capacidad 'fuera de SAT RX'): indica activar CAT remoto, espera y sintoniza", async () => {
  const device = new QuanshengDevice();
  device.catNewFirmware = true;
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const status = await connector.getCatStatus();
  assert.equal(status.active, false);
  assert.equal(status.outsideSat, true);
  assert.equal(status.remoteEnabled, false);
  await assert.rejects(connector.setCatReceive(14580000), error => error.code === "CAT_NOT_ARMED" &&
    /CAT remoto/.test(error.message) && /F\+8/.test(error.message) && !/pulsa 8 /.test(error.message) &&
    error.catInfo.outsideSat && !error.catInfo.holdoff && !/Desconecta/.test(error.message));
  assert.equal(connector.connected, true);
  device.catHoldoff = true;
  await assert.rejects(connector.setCatReceive(14580000), error => /espera unos segundos/.test(error.message) && error.catInfo.holdoff);
  device.catHoldoff = false;
  let waits = 0;
  const hints = [];
  const armed = await connector.waitCatArmed({ intervalMs: 5, onWaiting: hint => {
    hints.push(hint);
    if (++waits === 3) { device.catRemoteEnabled = true; device.catActive = true; }
  } });
  assert.equal(armed.active, true);
  assert.equal(armed.remoteEnabled, true);
  assert(hints.length >= 3 && hints.every(hint => hint.outsideSat));
  const state = await connector.setCatReceive(14580000);
  assert.equal(state.appliedFrequency10Hz, 14580000);
  assert.equal(state.remote, true);
  await connector.disconnect();
});
test("CAT RX firmware antiguo (sin capacidad) conserva la guia SAT RX + 8", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const status = await connector.getCatStatus();
  assert.equal(status.outsideSat, false);
  await assert.rejects(connector.setCatReceive(14580000), error => error.code === "CAT_NOT_ARMED" &&
    /Entra primero en SAT RX/.test(error.message) && !error.catInfo);
  await connector.disconnect();
});
test("CAT TX: PTT con lease, no armado indica CAT remoto, limite y denegacion", async () => {
  const device = new QuanshengDevice();
  device.catNewFirmware = true;
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  assert.equal((await connector.getCatTxStatus()).outsideSat, true);
  await assert.rejects(connector.setCatTransmit(true), error => error.code === "CAT_TX_NOT_ARMED" &&
    /CAT remoto/.test(error.message) && error.catRecoverable);
  assert.equal(device.txKeyed, undefined);
  assert.equal(connector.connected, true);
  device.catRemoteEnabled = true;
  const keyed = await connector.setCatTransmit(true);
  assert.equal(keyed.keyed, true);
  assert.equal(keyed.leaseMilliseconds, 1500);
  assert.equal((await connector.setCatTransmit(false)).keyed, false);
  const seen = [];
  const hold = connector.holdCatTransmit({ intervalMs: 5, onState: event => seen.push(event) });
  while (seen.filter(event => event.keyed).length < 3) await new Promise(resolve => setTimeout(resolve, 5));
  hold.stop();
  await connector.catQueue;
  assert.equal(device.txKeyed, false); // stop() always sends unkey.
  device.txLimit = true;
  await assert.rejects(connector.setCatTransmit(true), error => error.code === "CAT_TX_LIMIT");
  device.txLimit = false;
  device.txDenied = true;
  await assert.rejects(connector.setCatTransmit(true), error => error.code === "CAT_TX_DENIED");
  device.txDenied = false;
  // The hold ends by itself on the 120 s cap (shortened here) and unkeys.
  const events = [];
  connector.holdCatTransmit({ intervalMs: 5, maxMs: 30, onState: event => events.push(event) });
  while (!events.some(event => event.limit)) await new Promise(resolve => setTimeout(resolve, 5));
  await connector.catQueue;
  assert.equal(device.txKeyed, false);
  await connector.disconnect();
});
test("CAT TX firmware antiguo: pide SAT RX + 9 y nunca marca fuera de SAT RX", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  await assert.rejects(connector.setCatTransmit(true), error => error.code === "CAT_TX_NOT_ARMED" && /tecla 9/.test(error.message));
  device.txArmed = true;
  const state = await connector.setCatTransmit(true);
  assert.equal(state.outsideSat, false);
  assert.equal(state.keyed, true);
  await connector.disconnect();
});
test("CAT RX: una respuesta perdida se reintenta y no invalida la conexion", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  device.catActive = true;
  const original = device.write.bind(device);
  let dropped = 0;
  device.write = async frame => { if (dropped++ < 1) return; return original(frame); };
  const state = await connector.getCatStatus();
  assert.equal(state.active, true);
  assert.equal(connector.connected, true);
  await connector.disconnect();
});
test("CAT RX: las peticiones concurrentes se serializan y el lease se renueva con confirmacion", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  device.catActive = true;
  const results = await Promise.all([connector.getCatStatus(), connector.setCatReceive(14580000), connector.getCatStatus()]);
  assert.equal(results[1].appliedFrequency10Hz, 14580000);
  const seen = [];
  const hold = connector.holdCatReceive(14590000, { intervalMs: 10, onState: event => seen.push(event) });
  while (seen.filter(event => event.armed && event.state.appliedFrequency10Hz === 14590000).length < 2) await new Promise(resolve => setTimeout(resolve, 5));
  hold.stop();
  assert.equal(connector.connected, true);
  await connector.disconnect();
});
test("CAT STOP es idempotente si el operador ya salio de SAT RX", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const state = await connector.stopCatReceive();
  assert.equal(state.active, false);
  assert.equal(state.remote, false);
  assert.equal(connector.connected, true);
  assert.ok(device.commands.filter(command => command.type === 0x7b00).every(command => command.data[1] === 0));
  await connector.disconnect();
});
test("CAT RX rechaza respuestas corruptas, capacidades desconocidas y errores del firmware", async () => {
  for (const property of ["catWrongSequence", "catBadVersion", "catBadFlags", "catBadFrequency", "catBadCapabilities", "catRejected"]) {
    const device = new QuanshengDevice();
    const connector = new R.QuanshengConnector(device);
    await connector.connect("UV-K5-V3");
    device.catActive = true;
    device[property] = true;
    await assert.rejects(connector.getCatStatus(), /CAT/);
    assert.equal(connector.connected, false);
    await connector.disconnect();
  }
});
test("presets BHSP exportan snapshot y se importan con relectura sin escribir memoria persistente", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const blob = await connector.readSpectrumPresets();
  assert.deepEqual(blob, spectrumBlob());
  assert.equal(R.inspectSpectrumPresets(blob).entries[0].name, "RAM1");
  blob[12] = 70;
  le(blob).setUint32(204, R.crc32(blob.subarray(0, 204)), true);
  const result = await connector.writeSpectrumPresets(blob);
  assert.equal(result.entries[0].name, "FAM1");
  assert.deepEqual(device.presets, blob);
  assert(device.commands.every(command => [0x0514, 0x7b10].includes(command.type)));
  assert.deepEqual(device.commands.filter(command => command.type === 0x7b10).map(command => command.data[1]), [0, 1, 2, 3, 4, 0, 1]);
  await connector.disconnect();
});
test("presets BHSP rechazan CRC, nombres, reservas y configuraciones fuera del adaptador antes de enviar", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const count = device.commands.length;
  const mutations = [
    bytes => { bytes[4] = 2; }, bytes => { bytes[5] = 0; }, bytes => { bytes[6] = 1; },
    bytes => { bytes[7] = 1; }, bytes => { bytes[12] = 0; },
    bytes => { bytes[14] = 0; bytes[15] = 70; }, bytes => { bytes[33] = 1; },
    bytes => { bytes[36] = 1; }, bytes => { le(bytes).setUint32(20, 11800000, true); },
    bytes => { le(bytes).setUint32(20, 17399999, true); },
    bytes => { le(bytes).setUint32(24, 126, true); }, bytes => { bytes[28] = 127; },
    bytes => { bytes[30] = 21; }, bytes => { bytes[32] = 3; }
  ];
  for (const mutate of mutations) {
    const bytes = spectrumBlob();
    mutate(bytes);
    le(bytes).setUint32(204, R.crc32(bytes.subarray(0, 204)), true);
    assert.throws(() => connector.writeSpectrumPresets(bytes), /BHSP|Preset/);
  }
  const corrupt = spectrumBlob(); corrupt[50] ^= 1;
  assert.throws(() => connector.writeSpectrumPresets(corrupt), /CRC/);
  assert.throws(() => connector.writeSpectrumPresets(new Uint8Array(209)));
  assert.equal(device.commands.length, count);
  await connector.disconnect();
});
test("presets BHSP no presentan rechazos, otra transferencia o relectura diferente como exito", async () => {
  for (const property of ["presetWrongToken", "presetRejected", "presetCorruptRead", "ignorePresetCommit"]) {
    const device = new QuanshengDevice();
    const connector = new R.QuanshengConnector(device);
    await connector.connect("UV-K5-V3");
    device[property] = true;
    const blob = spectrumBlob(); blob[12] = 70;
    le(blob).setUint32(204, R.crc32(blob.subarray(0, 204)), true);
    if (property === "ignorePresetCommit") await assert.rejects(connector.writeSpectrumPresets(blob), /no coinciden/);
    else await assert.rejects(connector.readSpectrumPresets(), /presets|Presets|BHSP/);
    assert.equal(connector.connected, false);
    await connector.disconnect();
  }
});
test("estadisticas ARDF exportan observaciones relativas, no detecciones ni ubicacion", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const result = await connector.readArdfStatistics();
  assert.equal(result.format, "bricohams-ardf-statistics");
  assert.equal(result.connectionSession, connector.session);
  assert.equal(result.session, 7);
  assert.equal(result.active, true);
  assert.equal(result.synchronized, true);
  assert.equal(result.elapsedMilliseconds, 15000);
  assert.deepEqual(result.observations, [{ fox: 2, count: 2, gainIndex: 3, firstMilliseconds: 1000, lastMilliseconds: 12000 }]);
  assert(Number.isFinite(Date.parse(result.receivedAt)));
  assert.match(result.warning, /not beacon detections or locations/);
  assert(device.commands.every(command => [0x0514, 0x7b20].includes(command.type)));
  device.statsError = true;
  const errorState = await connector.readArdfStatistics();
  assert.equal(errorState.firmwareError, true);
  assert.equal(errorState.countsSaturated, true);
  await connector.disconnect();
});
test("estadisticas ARDF rechazan ausencia de sesion y registros incoherentes", async () => {
  for (const property of ["statsWrongSequence", "statsNoSession", "statsBadFlags", "statsBadGain",
    "statsBadTime", "statsBadFox", "statsBadEmpty", "statsBadReserved"]) {
    const device = new QuanshengDevice();
    const connector = new R.QuanshengConnector(device);
    await connector.connect("UV-K5-V3");
    device[property] = true;
    await assert.rejects(connector.readArdfStatistics(), /ARDF/);
    assert.equal(connector.connected, false);
    await connector.disconnect();
  }
});
class MemoryStore {
  constructor() { this.records = new Map(); this.puts = 0; }
  async put(record) {
    this.puts++;
    if (this.failAt === this.puts) throw new Error("Quota exceeded");
    this.records.set(record.id, structuredClone(record));
  }
  async get(id) {
    const record = structuredClone(this.records.get(id));
    if (this.corrupt && record?.files[0]) record.files[0].bytes[0] ^= 1;
    return record;
  }
}
test("logo nativo convierte exactamente ST7565 sin invertir filas, columnas ni transparencia", () => {
  const pixels = new Uint8Array(128 * 64 * 4).fill(255);
  pixels.set([0, 0, 0, 255], 0);
  pixels.set([0, 0, 0, 255], (8 * 128 + 127) * 4);
  pixels.set([0, 0, 0, 0], (63 * 128 + 127) * 4);
  const logo = R.packQuanshengLogo(pixels);
  assert.equal(logo.length, 1032);
  assert.equal(new TextDecoder().decode(logo.subarray(0, 8)), "F4HWNLGO");
  assert.equal(logo[8], 1);
  assert.equal(logo[8 + 128 + 127], 1);
  assert.equal(logo[1031], 0, "transparent pixels are white");
  const result = R.unpackQuanshengLogo(logo);
  assert.deepEqual([...result.slice(0, 4)], [0, 0, 0, 255]);
  assert.deepEqual([...result.slice(4, 8)], [255, 255, 255, 255]);
  assert.throws(() => R.unpackQuanshengLogo(new Uint8Array(1032)), /logo/);
  assert.throws(() => R.packQuanshengLogo(new Uint8Array(3)), /Tamano/);
});
test("reinicio nativo exige respaldo/confirmacion, no reintenta y no afirma arranque", async () => {
  for (const failure of [false, true]) {
    const device = new QuanshengDevice();
    const connector = new R.QuanshengConnector(device);
    await connector.connect("UV-K5-V3");
    await assert.rejects(connector.requestReboot({}, "REINICIAR RADIO"), /respaldo/);
    const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
    let requests = 0;
    const original = device.write.bind(device);
    device.write = async frame => {
      const command = R.decodeQuanshengPacket(frame);
      if (command.type !== 0x05dd) return original(frame);
      requests++;
      assert.equal(command.data.length, 0);
      if (failure) throw new Error("USB disconnected during write");
    };
    await assert.rejects(connector.requestReboot(permit, ""), /Confirma/);
    assert.equal(requests, 0);
    if (failure) await assert.rejects(connector.requestReboot(permit, "REINICIAR RADIO"), /USB disconnected/);
    else assert.deepEqual(await connector.requestReboot(permit, "REINICIAR RADIO"),
      { requested: true, acknowledged: false, manualBootPending: true });
    assert.equal(requests, 1);
    assert.equal(connector.connected, false);
    assert.equal(R.hasBackup(connector, permit), false);
    await connector.disconnect();
  }
});
test("logo nativo escribe solo 1032 bytes con cabecera al final y verifica datos vecinos", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const original = device.flash.slice();
  const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  const logo = R.packQuanshengLogo(new Uint8Array(128 * 64 * 4).fill(255));
  logo[20] = 85;
  await connector.writeBootLogo(logo, permit);
  assert.deepEqual(await connector.readBootLogo(), logo);
  const writes = device.commands.filter(item => item.type === 0x051d);
  assert.equal(writes.length, 129);
  assert.equal(le(writes.at(-1).data).getUint16(0, true), 0xc000);
  const expected = original.slice();
  expected.set(logo, 0x11000);
  assert.deepEqual(device.flash, expected);
  assert.ok(R.hasBackup(connector, permit));
  await connector.disconnect();
});
test("calibracion nativa exige confirmacion e invalida permiso despues de relectura", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const original = device.flash.slice();
  const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  const calibration = original.slice(0x10000, 0x10200);
  calibration[200] ^= 1;
  await assert.rejects(connector.restoreCalibration(calibration, permit, ""), /Confirma/);
  assert.equal(device.commands.filter(item => item.type === 0x051d).length, 0);
  await connector.restoreCalibration(calibration, permit, "RESTAURAR CALIBRACION DE ESTA RADIO");
  assert.deepEqual(await connector.readCalibration(), calibration);
  const expected = original.slice();
  expected.set(calibration, 0x10000);
  assert.deepEqual(device.flash, expected);
  assert.equal(R.hasBackup(connector, permit), false);
  await connector.disconnect();
});
test("herramientas protegidas rechazan permisos falsos, archivos invalidos y copias corruptas antes de escribir", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const logo = R.packQuanshengLogo(new Uint8Array(128 * 64 * 4).fill(255));
  await assert.rejects(connector.writeBootLogo(logo, {}), /respaldo/);
  await assert.rejects(connector.restoreCalibration(new Uint8Array(512), {}, ""), /respaldo/);
  await assert.rejects(connector.restoreExternalFlash(device.flash, {}, ""), /respaldo/);
  const store = new MemoryStore();
  const { permit } = await new R.BackupManager(store).create(connector);
  await assert.rejects(connector.restoreCalibration(new Uint8Array(512), permit,
    "RESTAURAR CALIBRACION DE ESTA RADIO"), /Calibracion/);
  await assert.rejects(connector.writeBootLogo(new Uint8Array(1032), permit), /logo/);
  store.corrupt = true;
  await assert.rejects(connector.writeBootLogo(logo, permit), /corrupta/);
  assert.equal(device.commands.filter(item => [0x051d, 0x073a, 0x073c].includes(item.type)).length, 0);
  await connector.disconnect();
});
test("restore Flash nativo conserva sector completo de calibracion y escribe estados al final", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  const before = device.flash.slice();
  const target = before.slice();
  target[0x5010] = 45;
  target.fill(19, 0x10000, 0x11000);
  target[0x100040] = 7;
  target[0x101040] = 9;
  await assert.rejects(connector.restoreExternalFlash(target, permit, ""), /Confirma/);
  assert.equal(device.commands.filter(item => item.type === 0x073a).length, 0);
  await connector.restoreExternalFlash(target, permit, "RESTAURAR FLASH DE ESTA RADIO");
  const expected = target.slice();
  expected.set(before.subarray(0x10000, 0x11000), 0x10000);
  assert.deepEqual(device.flash, expected);
  const erased = device.commands.filter(item => item.type === 0x073a).map(item => le(item.data).getUint32(0, true));
  assert.deepEqual(erased, [0x5000, 0x100000, 0x101000]);
  assert.equal(R.hasBackup(connector, permit), false);
  assert.equal(device.commands.some(item => item.type === 0x05dd), false);
  await connector.disconnect();
});
test("restore Flash detecta escritura perdida y no continua con sectores posteriores", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  const target = device.flash.slice();
  target[0x5000] = 42;
  target[0x6000] = 43;
  device.ignoreFlashWrite = true;
  await assert.rejects(connector.restoreExternalFlash(target, permit, "RESTAURAR FLASH DE ESTA RADIO"), /sector.*distinta/);
  const erased = device.commands.filter(item => item.type === 0x073a).map(item => le(item.data).getUint32(0, true));
  assert.deepEqual(erased, [0x5000]);
  assert.equal(connector.connected, false);
  await connector.disconnect();
});
test("logo y calibracion detectan escritura ignorada, no devuelven exito", async () => {
  for (const type of ["logo", "calibration"]) {
    const device = new QuanshengDevice();
    const connector = new R.QuanshengConnector(device);
    await connector.connect("UV-K5-V3");
    const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
    device.ignoreProtectedWrites = true;
    if (type === "logo") {
      const logo = R.packQuanshengLogo(new Uint8Array(128 * 64 * 4).fill(255));
      await assert.rejects(connector.writeBootLogo(logo, permit), /relectura/);
    } else {
      const calibration = device.flash.slice(0x10000, 0x10200);
      calibration[0] ^= 1;
      await assert.rejects(connector.restoreCalibration(calibration, permit,
        "RESTAURAR CALIBRACION DE ESTA RADIO"), /relectura/);
    }
    assert.equal(connector.connected, false);
    await connector.disconnect();
  }
});
test("Flash fisica rechaza rangos protegidos, tramas entre paginas y legacy sin enviar comandos", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const count = device.commands.length;
  await assert.rejects(connector.eraseFlashSectorRaw(0x10000), /protegido/);
  await assert.rejects(connector.eraseFlashSectorRaw(1), /invalido/);
  await assert.rejects(connector.writeFlashChunkRaw(0xffc0, new Uint8Array(128)), /protegido/);
  await assert.rejects(connector.writeFlashChunkRaw(0x10000, new Uint8Array(128)), /protegido/);
  await assert.rejects(connector.writeFlashChunkRaw(0x11ff0, new Uint8Array(128)), /invalido/);
  connector.info.legacyReadOnly = true;
  await assert.rejects(connector.readExternalFlash(), /no admite la copia de Flash externa/);
  assert.equal(device.commands.length, count);
  await connector.disconnect();
});
class GD77Device extends R.BufferedTransport {
  constructor(family) {
    super();
    this.family = family;
    this.requests = [];
  }
  async open() { this.opened = true; }
  async close() { this.opened = false; }
  async write(data) {
    this.requests.push(data.slice());
    if (data[0] === 0x43) { this.push(Uint8Array.of(this.rejectCommand ? 0 : 0x2d)); return; }
    assert.equal(data[0], 0x52);
    const address = le(data).getUint32(2, false);
    const length = le(data).getUint16(6, false);
    const answer = new Uint8Array(length + 3);
    answer[0] = this.badHeader ? 0 : 0x52;
    le(answer).setUint16(1, length, false);
    if (data[1] === 9) {
      const info = new Uint8Array(46);
      le(info).setUint32(0, this.structVersion || 3, true);
      le(info).setUint32(4, this.type ?? (this.family === "MK22" ? 0 : this.family === "STM32" ? 6 : 11), true);
      info.set(new TextEncoder().encode("mock-build"), 8);
      answer.set(info.subarray(address, address + length), 3);
    } else {
      for (let i = 0; i < length; i++) answer[3 + i] = (address + i + data[1]) & 255;
    }
    this.push(answer.subarray(0, 2));
    this.push(answer.subarray(2));
  }
}

test("CRC16 y CRC32 usan vectores publicados independientes", () => {
  const data = new TextEncoder().encode("123456789");
  assert.equal(R.crc16(data), 0x31c3);
  assert.equal(R.crc32(data), 0xcbf43926);
});
test("SHA-256 vector conocido", async () => {
  assert.equal(await R.sha256(new TextEncoder().encode("abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});
test("Paquete UART coincide con captura calculada manualmente", () => {
  const packet = R.quanshengPacket(0x0514, Uint8Array.of(1, 2, 3, 4));
  assert.deepEqual(Array.from(packet.subarray(0, 12)), [0xab, 0xcd, 8, 0, 2, 0x69, 0x10, 0xe6, 0x2f, 0x93, 0x0e, 0x44]);
  assert.deepEqual(R.decodeQuanshengPacket(packet), { type: 0x0514, data: Uint8Array.of(1, 2, 3, 4) });
});
test("Decodificar respuesta UART impar y marcador CRC firmware", () => {
  assert.deepEqual(R.decodeQuanshengPacket(response(0x0739, Uint8Array.of(1, 2, 3))).data, Uint8Array.of(1, 2, 3));
});
test("Rechazar CRC UART corrupto, footer y longitud truncada", () => {
  assert.throws(() => R.decodeQuanshengPacket(response(1, Uint8Array.of(1), true)), /CRC/);
  const bad = response(1, Uint8Array.of(1)); bad[bad.length - 1] = 0;
  assert.throws(() => R.decodeQuanshengPacket(bad), /corrupta/);
  assert.throws(() => R.decodeQuanshengPacket(bad.subarray(0, 4)), /corta/);
});
test("Identificacion F4HWN resincroniza con ruido, falsa sincronia y respuesta fragmentada", async () => {
  const device = new R.BufferedTransport(); device.opened = true;
  const connector = new R.QuanshengConnector(device);
  const version = new Uint8Array(36); version.set(new TextEncoder().encode("F4HWN v6.2.0"));
  const reply = response(0x0515, version);
  const corrupt = response(0x0515, version, true);
  const falseSync = Uint8Array.of(0, 0xab, 0xcd, 8, 0); // swallows the first bytes of the next frame
  const pending = connector.receiveResponse(0x0515, 2000);
  device.push(falseSync);
  device.push(corrupt.subarray(0, 7));
  device.push(corrupt.subarray(7));
  device.push(reply.subarray(0, 1));
  device.push(reply.subarray(1, 20));
  device.push(reply.subarray(20));
  assert.equal(R.text((await pending).subarray(0, 16)), "F4HWN v6.2.0");
  assert.equal(device.error, null);
});
test("Una trama con CRC invalido nunca se acepta como respuesta", async () => {
  const device = new R.BufferedTransport(); device.opened = true;
  const connector = new R.QuanshengConnector(device);
  const pending = connector.receiveResponse(0x0515, 100);
  device.push(response(0x0515, new Uint8Array(36), true));
  await assert.rejects(pending, /CRC UART incorrecto \(recibido 0x1234/);
});
test("Buffer conserva paquetes fragmentados y bytes sobrantes", async () => {
  const transport = new R.BufferedTransport(); transport.opened = true;
  const read = transport.readExact(3);
  transport.push(Uint8Array.of(1));
  transport.push(Uint8Array.of(2, 3, 4));
  assert.deepEqual(await read, Uint8Array.of(1, 2, 3));
  assert.deepEqual(await transport.readExact(1), Uint8Array.of(4));
});
test("Timeout invalida transporte; no hay lectura tardia reutilizable", async () => {
  const transport = new R.BufferedTransport(); transport.opened = true;
  await assert.rejects(transport.readExact(2, 5), /Tiempo agotado/);
  assert(transport.error);
  await assert.rejects(transport.readExact(1), /Tiempo agotado/);
});
test("Desconexion rechaza inmediatamente lectura pendiente", async () => {
  const transport = new R.BufferedTransport(); transport.opened = true;
  const pending = transport.readExact(1);
  transport.fail(new Error("Cable retirado"));
  await assert.rejects(pending, /Cable retirado/);
});
test("No se permiten dos lectores simultaneos", async () => {
  const transport = new R.BufferedTransport(); transport.opened = true;
  const pending = transport.readExact(1);
  await assert.rejects(transport.readExact(1), /simultaneas/);
  transport.push(Uint8Array.of(7)); await pending;
});
test("Identificacion Quansheng y calibracion exacta 512 bytes", async () => {
  const device = new QuanshengDevice(); const connector = new R.QuanshengConnector(device);
  const info = await connector.connect("UV-K1");
  assert.equal(info.firmware, "F4HWN v6.2.0");
  assert.equal(info.hardwareConfirmed, false);
  assert.deepEqual(await connector.readCalibration(), device.flash.slice(0x10000, 0x10200));
  assert.equal(device.commands.filter(item => item.type === 0x051b).length, 32);
});
test("Biblioteca local de slots valida bytes PY32 y rechaza firmware V1 y variantes no admitidas", () => {
  const image = baseFlash().slice(0x21000, 0x21400);
  assert.deepEqual(R.inspectQuanshengSlotImage(image, "f4hwn.fusion.v6.2.0.bin"), { version: "6.2.0", size: 1024 });
  for (const name of ["firmware.packed.bin", "firmware.sa818.bin", "firmware.beta.bin", "firmware.development.bin", "firmware.rolling.bin", "firmware.app"]) {
    assert.throws(() => R.inspectQuanshengSlotImage(image, name), /Variante/);
  }
  const v1 = image.slice();
  le(v1).setUint32(4, 0x0000010b, true);
  assert.throws(() => R.inspectQuanshengSlotImage(v1, "v1_210826_2.bin"), /V1 en V3/);
  const old = image.slice();
  old.fill(0, 64, 100);
  old.set(new TextEncoder().encode("F4HWN v5.2.0"), 64);
  assert.throws(() => R.inspectQuanshengSlotImage(old), /v6.x/);
  assert.throws(() => R.inspectQuanshengSlotImage(new Uint8Array(512)), /Vectores/);
  assert.throws(() => R.inspectQuanshengSlotImage(new Uint8Array(0x1d801)), /limite/);
});
test("CRC Flash remoto discrepante al final aborta respaldo sin habilitar escrituras", async () => {
  const device = new QuanshengDevice(); device.badFlashCRCAddress = 0x1ff000;
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K1");
  const store = new MemoryStore();
  await assert.rejects(new R.BackupManager(store).create(connector), /CRC de la Flash/);
  assert.deepEqual([...store.records.values()][0].files.map(file => file.name), ["calibration"]);
  await assert.rejects(connector.eraseSlot(1, {}), /bloqueada/);
});
test("CRC Flash completo verifica exactamente 512 sectores de 4 KiB y no admite rangos mayores", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K1");
  assert.equal(await connector.verifyFlashRaw(device.flash), R.crc32(device.flash));
  const commands = device.commands.filter(command => command.type === 0x073e);
  assert.equal(commands.length, 512);
  for (const [index, command] of commands.entries()) {
    assert.equal(le(command.data).getUint32(0, true), index * 4096);
    assert.equal(le(command.data).getUint32(4, true), 4096);
    assert.equal(le(command.data).getUint32(8, true), connector.timestamp);
  }
  await assert.rejects(connector.flashRangeCRCRaw(0, 4097), /Rango CRC/);
  assert.equal(device.commands.filter(command => command.type === 0x073e).length, 512);
});
test("Rechazar Quansheng anterior a v6 sin modificar dispositivo", async () => {
  const device = new QuanshengDevice(); device.version = "F4HWN v5.0.0";
  const connector = new R.QuanshengConnector(device);
  await assert.rejects(connector.connect("UV-K1"), /no compatible/);
  assert.equal(connector.connected, false);
  assert.deepEqual(device.commands.map(item => item.type), [0x0514]);
});
test("Consulta de todos los slots incluye Main protegido", async () => {
  const connector = new R.QuanshengConnector(new QuanshengDevice());
  await connector.connect("UV-K5-V3");
  const slots = await connector.listSlots();
  assert.equal(slots.length, 5);
  assert.equal(slots[0].name, "Main");
  assert.equal(slots[1].status, 1);
});
test("Validacion CRC independiente del slot Main", async () => {
  const device = new QuanshengDevice(); const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K1");
  assert.equal(await connector.validateSlot(0), le(device.flash).getUint32(0x2000c, true));
});
test("Extraer Main verifica magic, version, compromiso, limites y CRC", () => {
  const flash = baseFlash();
  assert.equal(R.quanshengBaseFromFlash(flash).image.length, 1024);
  for (const index of [0x20000, 0x20004, 0x20006, 0x21001]) {
    const bad = flash.slice(); bad[index] ^= 1;
    assert.throws(() => R.quanshengBaseFromFlash(bad));
  }
  const bad = flash.slice(); le(bad).setUint32(0x20008, 0x1d801, true);
  assert.throws(() => R.quanshengBaseFromFlash(bad), /Tamano/);
});
test("Backup completo Quansheng persiste antes de conceder permiso", async () => {
  const device = new QuanshengDevice(); const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K1");
  const store = new MemoryStore();
  const { record, permit } = await new R.BackupManager(store).create(connector);
  assert.equal(record.status, "complete");
  assert.deepEqual(record.files.map(file => file.name), ["calibration", "external-flash", "base-firmware"]);
  assert.equal(record.files[1].bytes.length, 0x200000);
  assert.equal(device.commands.filter(item => item.type === 0x0738).length, 16385);
  const crcReads = device.commands.filter(item => item.type === 0x073e);
  assert.equal(crcReads.length, 513);
  assert.equal(le(crcReads[0].data).getUint32(4, true), 128);
  assert.ok(crcReads.slice(1).every(command => le(command.data).getUint32(4, true) === 4096));
  const flashCommands = device.commands.filter(item => [0x0738, 0x073e].includes(item.type));
  assert.deepEqual(flashCommands.slice(0, 3).map(item => item.type), [0x0738, 0x073e, 0x0738]);
  assert.deepEqual(crcReads.slice(1).map(command => le(command.data).getUint32(0, true)),
    Array.from({ length: 512 }, (_, index) => index * 4096));
  assert(store.puts >= 5);
  R.assertBackup(connector, permit);
  const json = JSON.parse(await R.exportBackup(await store.get(record.id)));
  assert.equal(Buffer.from(json.files[1].data, "base64").length, 0x200000);
  assert.match(json.scope, /Bootloader interno no accesible/);
});
test("No se emite permiso si Main esta corrupto; conserva calibracion y Flash", async () => {
  const device = new QuanshengDevice(); device.flash[0x21010] ^= 1;
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K1");
  const store = new MemoryStore();
  await assert.rejects(new R.BackupManager(store).create(connector), /CRC/);
  const record = [...store.records.values()][0];
  assert.equal(record.status, "failed");
  assert.equal(record.files.length, 2);
  await assert.rejects(connector.eraseSlot(1, {}), /bloqueada/);
});
for (const scenario of ["read-timeout", "crc-timeout", "crc-rejected", "crc-mismatch"]) test(`Preflight Flash ${scenario} conserva calibracion sin volcado ni permiso`, async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  assert.equal((await connector.readConfiguration()).length, 0xa180);
  const exchange = connector.exchange.bind(connector);
  connector.exchange = async (type, data, ...args) => {
    if ((scenario === "read-timeout" && type === 0x0738) || (scenario === "crc-timeout" && type === 0x073e)) {
      device.commands.push({ type, data: data.slice() });
      const error = Object.assign(new Error("Tiempo agotado: recibidos 0/1 bytes."), { code: "READ_TIMEOUT" });
      device.fail(error);
      throw error;
    }
    const result = await exchange(type, data, ...args);
    if (type === 0x073e && scenario === "crc-rejected") result[12] = 8;
    if (type === 0x073e && scenario === "crc-mismatch") result[8] ^= 1;
    return result;
  };
  const store = new MemoryStore();
  const expected = scenario === "read-timeout" ? /0x0738.*0x0.*firmware.*USB/i :
    scenario === "crc-mismatch" ? /CRC.*128.*No se habilitara escritura/ : /0x073e.*0x0/;
  await assert.rejects(new R.BackupManager(store).create(connector), expected);
  const record = [...store.records.values()][0];
  assert.equal(record.status, "failed");
  assert.deepEqual(record.files.map(file => file.name), ["calibration"]);
  assert.deepEqual(record.files[0].bytes, device.flash.slice(0x10000, 0x10200));
  assert.equal(connector.connected, false);
  const rawReads = device.commands.filter(command => command.type === 0x0738);
  assert.equal(rawReads.length, 1);
  assert.equal(le(rawReads[0].data).getUint32(0, true), 0);
  assert.equal(le(rawReads[0].data).getUint16(4, true), 128);
  const crcReads = device.commands.filter(command => command.type === 0x073e);
  assert.equal(crcReads.length, scenario === "read-timeout" ? 0 : 1);
  if (crcReads.length) assert.equal(le(crcReads[0].data).getUint32(4, true), 128);
  assert.ok(device.commands.every(command => [0x0514, 0x051b, 0x0738, 0x073e].includes(command.type)));
  await assert.rejects(connector.eraseSlot(1, {}), /bloqueada/);
});

test("Acceso Flash no soportado conserva copia parcial y no autoriza escritura", async () => {
  const device = new QuanshengDevice(); device.rejectFlash = true;
  const connector = new R.QuanshengConnector(device); await connector.connect("UV-K1");
  const store = new MemoryStore();
  await assert.rejects(new R.BackupManager(store).create(connector), /0x0738/);
  assert.equal([...store.records.values()][0].files[0].name, "calibration");
});
test("v6.0 guarda calibracion y configuracion, sigue conectado y no intenta Flash no soportada", async () => {
  const device = new QuanshengDevice(); device.version = "F4HWN v6.0.0";
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const { record, permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  assert.equal(permit, null);
  assert.equal(record.status, "partial");
  assert.deepEqual(record.files.map(file => file.name), ["calibration", "configuration"]);
  assert.deepEqual(record.files[1].bytes, device.configuration);
  assert.equal(connector.connected, true);
  assert.match(record.scope, /Solo lectura.*v6.0/);
  assert.equal(device.commands.some(command => [0x051d, 0x0738].includes(command.type)), false);
  await assert.rejects(connector.writeConfiguration(device.configuration, device.configuration, permit), /bloqueada/);
  assert.equal((await connector.listSlots()).length, 5);
});
test("lectura configuracion valida offset, tamano y timestamp del protocolo", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K1");
  assert.deepEqual(await connector.readConfiguration(), device.configuration);
  const requests = device.commands.filter(command => command.type === 0x051b);
  assert.equal(requests.length, 323);
  assert.equal(le(requests[0].data).getUint32(4, true), connector.timestamp);
  assert.equal(le(requests.at(-1).data).getUint16(0, true), 0xa100);
  device.badConfiguration = true;
  await assert.rejects(connector.readConfiguration(), /Respuesta de configuracion incorrecta/);
});
test("escribir canales requiere respaldo completo, preserva VFO/calibracion y verifica relectura", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const original = await connector.readConfiguration();
  const edited = original.slice(); edited[0x4000] = 65; edited[0x8000] = 7;
  await assert.rejects(connector.writeConfiguration(edited, original, {}), /bloqueada/);
  const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  const flashBefore = device.flash.slice();
  assert.equal(await connector.writeConfiguration(edited, original, permit), 2);
  assert.deepEqual(device.configuration, edited);
  assert.deepEqual(device.flash, flashBefore);
  assert.deepEqual(original, new Uint8Array(0xa180).fill(255));
});
test("escritura rechaza archivo desfasado o cambios de ajustes sin emitir 051d", async () => {
  for (const scenario of ["stale", "settings"]) {
    const device = new QuanshengDevice(); const connector = new R.QuanshengConnector(device);
    await connector.connect("UV-K1");
    const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
    const original = device.configuration.slice(); const edited = original.slice();
    if (scenario === "stale") device.configuration[0] = 1;
    else edited[0x9000] = 1;
    await assert.rejects(connector.writeConfiguration(edited, original, permit), /ha cambiado|ajustes estan protegidos/);
    assert.equal(device.commands.some(command => command.type === 0x051d), false);
  }
});
test("ACK sin persistencia de canales falla en relectura y revoca la sesion", async () => {
  const device = new QuanshengDevice(); const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K1");
  const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  const original = device.configuration.slice(); const edited = original.slice(); edited[0x4000] = 65;
  device.ignoreConfigurationWrites = true;
  await assert.rejects(connector.writeConfiguration(edited, original, permit), /relectura Quansheng no coincide/);
  assert.equal(connector.connected, false);
  assert.equal(R.hasBackup(connector, permit), false);
});
test("memorias existentes se desactivan antes de editar y se reactivan al final", async () => {
  const device = new QuanshengDevice(); const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K1");
  device.configuration[0x8000] = 2;
  const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  const original = device.configuration.slice(); const edited = original.slice(); edited[0x4000] = 65;
  await connector.writeConfiguration(edited, original, permit);
  const writes = device.commands.filter(command => command.type === 0x051d);
  assert.deepEqual(writes.map(command => le(command.data).getUint16(0, true)), [0x8000, 0x4000, 0x8000]);
  assert.equal(writes[0].data[8] & 7, 7);
  assert.equal(writes.at(-1).data[8], 2);
  assert.deepEqual(device.configuration, edited);
});
test("el editor Beta no extrapola el mapa de canales a una version mayor", async () => {
  const device = new QuanshengDevice(); device.version = "F4HWN v7.0.0";
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K1");
  await assert.rejects(connector.readConfiguration(), /solo admite F4HWN v6/);
  assert.equal(device.commands.some(command => command.type === 0x051b), false);
});
test("Quota y corrupcion del almacenamiento bloquean permiso", async () => {
  for (const option of ["quota", "corrupt"]) {
    const connector = new R.QuanshengConnector(new QuanshengDevice());
    await connector.connect("UV-K1");
    const store = new MemoryStore();
    if (option === "quota") store.failAt = 2;
    else store.corrupt = true;
    await assert.rejects(new R.BackupManager(store).create(connector), /Quota|guardo/);
    await assert.rejects(connector.resetBank(1, {}), /bloqueada/);
  }
});
test("Escrituras bloqueadas sin respaldo, incluso desde API", async () => {
  const device = new QuanshengDevice(); const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K1");
  for (const operation of [
    () => connector.eraseSlot(1), () => connector.resetBank(1),
    () => connector.writeSlot(1, new Uint8Array(1024), "X")
  ]) await assert.rejects(operation(), /bloqueada/);
  assert(device.commands.every(item => item.type === 0x0514));
});
test("Instalar slot escribe imagen antes de cabecera y verifica CRC", async () => {
  const device = new QuanshengDevice(); const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K1");
  const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  const image = device.flash.slice(0x21000, 0x21400);
  device.commands = [];
  await connector.writeSlot(1, image, "Fusion", permit);
  assert.deepEqual(device.flash.slice(0x41000, 0x41400), image);
  const writes = device.commands.filter(item => item.type === 0x0724);
  assert.equal(le(writes[0].data).getUint32(2, true), 0x1000);
  assert.equal(le(writes.at(-1).data).getUint32(2, true), 0);
  assert.deepEqual(device.commands.slice(-2).map(item => item.type), [0x0726, 0x0720], "CRC en la radio y relectura de cabecera del slot");
});
test("candidatas Scout ARDF y MILI se instalan en ranura con respaldo verificado, marcador y CRC", () => {
  const candidate = (id, version, vectors = true) => {
    const image = new Uint8Array(2048);
    const view = new DataView(image.buffer);
    if (vectors) { view.setUint32(0, 0x20004000, true); view.setUint32(4, 0x08002c01, true); }
    image.set(new TextEncoder().encode(`BHFW1:${id}:${version}\0`), 64);
    return image;
  };
  const scout = candidate("scout-ardf", "1.3"), mili = candidate("mili-admin-user", "0.4.3");
  assert.deepEqual(R.inspectQuanshengSlotImage(scout, "bricohams.scout-ardf.v1.3.bin"),
    { version: "1.3", size: 2048, edition: "scout-ardf" });
  assert.equal(R.inspectQuanshengSlotImage(mili).edition, "mili-admin-user");
  assert.throws(() => R.inspectQuanshengSlotImage(scout, "bricohams.scout-ardf.beta.bin"), /Variante/);
  assert.throws(() => R.inspectQuanshengSlotImage(candidate("scout-ardf", "1.3", false)), /Vectores/);
  assert.throws(() => R.inspectQuanshengSlotImage(candidate("other-fw", "1.0")), /F4HWN/);
  assert.throws(() => R.inspectQuanshengSlotImage(candidate("scout-ardf", "1.3.0.0.0.0.0.0")), /F4HWN/);
  return (async () => {
    for (const [slot, image, name, tag] of [[1, scout, "scout-ardf", "v1.3"], [2, mili, "mili-admin-user", "v0.4.3"]]) {
      const device = new QuanshengDevice(); const connector = new R.QuanshengConnector(device);
      await connector.connect("UV-K1");
      await assert.rejects(connector.writeSlot(slot, image, name), /bloqueada/);
      const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
      device.commands = [];
      await connector.writeSlot(slot, image, name, permit);
      const base = 0x20000 + slot * 0x20000;
      assert.deepEqual(device.flash.slice(base + 0x1000, base + 0x1000 + image.length), image);
      assert.equal(new TextDecoder().decode(device.flash.slice(base + 32, base + 32 + tag.length)), tag);
      assert.equal(await connector.validateSlot(slot), R.crc32(image));
      await assert.rejects(connector.writeSlot(0, image, name, permit), /Main/);
    }
  })();
});
test("Main, imagenes invalidas, versiones v5 y nombres invalidos no se borran", async () => {
  const device = new QuanshengDevice(); const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K1");
  const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  const image = device.flash.slice(0x21000, 0x21400);
  const bad = image.slice(); bad.fill(0, 64, 90);
  device.commands = [];
  await assert.rejects(connector.eraseSlot(0, permit), /Main/);
  await assert.rejects(connector.resetBank(5, permit), /Main/);
  await assert.rejects(connector.writeSlot(1, image, "<invalid name too long>", permit), /Nombre/);
  await assert.rejects(connector.writeSlot(1, bad, "Test", permit), /estables/);
  await assert.rejects(connector.writeSlot(1, new Uint8Array(256), "Test", permit), /Vectores/);
  assert.equal(device.commands.length, 0);
});
test("permiso legacy explicito solo instala las imagenes y slots autorizados una vez", async () => {
  const device = new QuanshengDevice(); device.version = "F4HWN v6.0.0";
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const store = new MemoryStore(), manager = new R.BackupManager(store);
  const image = device.flash.slice(0x21000, 0x21400);
  const selection = [{ slot: 2, image, name: "BH Labs" }];
  await assert.rejects(manager.authorizeSlotReplacement(connector, selection, ""), /aceptar expresamente/);
  await assert.rejects(manager.authorizeSlotReplacement(connector, [{ slot: 0, image, name: "Main" }],
    "REEMPLAZAR SLOTS SIN RESPALDO DE FIRMWARE"), /Main protegido/);
  const { record, permit } = await manager.authorizeSlotReplacement(connector, selection,
    "REEMPLAZAR SLOTS SIN RESPALDO DE FIRMWARE");
  assert.equal(record.status, "partial");
  assert.equal(R.hasBackup(connector, permit), false);
  await assert.rejects(connector.eraseSlot(2, permit), /bloqueada/);
  await assert.rejects(connector.resetBank(2, permit), /bloqueada/);
  await assert.rejects(connector.deleteApp(0, permit), /bloqueada/);
  await assert.rejects(connector.writeConfiguration(device.configuration, device.configuration, permit), /bloqueada/);
  await assert.rejects(connector.writeSlot(1, image, "BH Labs", permit), /autorizacion explicita/);
  const wrong = image.slice(); wrong[200] ^= 1;
  await assert.rejects(connector.writeSlot(2, wrong, "BH Labs", permit), /autorizacion explicita/);
  await assert.rejects(connector.writeSlot(2, image, "Other", permit), /autorizacion explicita/);
  assert.equal(device.commands.some(command => [0x0722, 0x0724].includes(command.type)), false);
  const before = device.flash.slice();
  await connector.writeSlot(2, image, "BH Labs", permit);
  assert.equal(await connector.validateSlot(2), R.crc32(image));
  assert.deepEqual(device.flash.slice(0, 0x60000), before.slice(0, 0x60000));
  assert.deepEqual(device.flash.slice(0x80000), before.slice(0x80000));
  await assert.rejects(connector.writeSlot(2, image, "BH Labs", permit), /autorizacion explicita/);
  await connector.disconnect();
  await assert.rejects(R.verifySlotReplacement(connector, permit, 2, image, "BH Labs"), /bloqueada/);
});
test("corrupcion de copia parcial revoca permiso limitado antes de borrar", async () => {
  const device = new QuanshengDevice(); device.version = "F4HWN v6.0.0";
  const connector = new R.QuanshengConnector(device); await connector.connect("UV-K5-V3");
  const store = new MemoryStore();
  const image = device.flash.slice(0x21000, 0x21400);
  const { permit } = await new R.BackupManager(store).authorizeSlotReplacement(connector,
    [{ slot: 1, image, name: "BH ARDF" }], "REEMPLAZAR SLOTS SIN RESPALDO DE FIRMWARE");
  store.corrupt = true;
  await assert.rejects(connector.writeSlot(1, image, "BH ARDF", permit), /corrupta/);
  assert.equal(device.commands.some(command => command.type === 0x0722), false);
  await assert.rejects(R.verifySlotReplacement(connector, permit, 1, image, "BH ARDF"), /bloqueada/);
  await connector.disconnect();
});
test("Borrado firmware y reset de banco son comandos diferentes y preservan Main/calibracion", async () => {
  const device = new QuanshengDevice(); const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K1");
  const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  const before = device.flash.slice();
  await connector.eraseSlot(2, permit);
  await connector.resetBank(2, permit);
  assert.deepEqual(device.commands.slice(-2).map(item => item.type), [0x0722, 0x0728]);
  assert.deepEqual(device.flash.slice(0x20000, 0x40000), before.slice(0x20000, 0x40000));
  assert.deepEqual(device.flash.slice(0x10000, 0x11000), before.slice(0x10000, 0x11000));
});
test("simulacion multiboot completa: cuatro slots, CFG independientes, CRUD, listas y CAT sin hardware", async () => {
  const device = new QuanshengDevice();
  device.version = "F4HWN v6.1.0";
  const banks = [0, 1, 2, 3, 4].map(bank => {
    const address = bank === 0 ? 0 : 0xb0000 + bank * 0x10000;
    const image = device.flash.subarray(address, address + R.QUANSHENG_CONFIG_SIZE);
    image.fill(255);
    image.fill(0, 0, 16);
    le(image).setUint32(0, 14550000, true);
    image[12] = 0x1d;
    image[13] = 15;
    image.fill(0, 0x4000, 0x4010);
    image.set(new TextEncoder().encode(`CFG${bank}`), 0x4000);
    image[0x8000] = 2;
    image[0x8001] = 0;
    image.fill(0, 0xa160, 0xa170);
    image.set(new TextEncoder().encode("v6.1.0"), 0xa160);
    return image;
  });
  const protectedMain = device.flash.slice(0x20000, 0x40000);
  const protectedCalibration = device.flash.slice(0x10000, 0x10200);
  const mainBank = banks[0].slice();
  const editions = ["Labs", "ARDF", "Satellite", "Spectrum"];
  const completed = new Map();
  for (const [index, edition] of editions.entries()) {
    const slot = index + 1;
    // Manual boot/SetCfg is a fixture action, not an invented UART command.
    const bank = [0, 4, 2, 1, 3][slot];
    device.configuration = banks[bank];
    const otherBanks = banks.map(image => image.slice());
    const connector = new R.QuanshengConnector(device);
    try {
      await connector.connect("UV-K5-V3");
      const original = await connector.readConfiguration();
      await assert.rejects(connector.writeSlot(slot, protectedMain.slice(0x1000, 0x1400), edition, null), /bloqueada/);
      const store = new MemoryStore();
      const { record, permit } = await new R.BackupManager(store).create(connector);
      assert.equal(record.status, "complete");
      assert.deepEqual(record.files.find(file => file.name === "external-flash").bytes, device.flash);
      const firmware = protectedMain.slice(0x1000, 0x1400);
      firmware.set(new TextEncoder().encode(`Bricohams ${edition}`), 128);
      device.commands = [];
      await connector.writeSlot(slot, firmware, edition, permit);
      assert.equal(await connector.validateSlot(slot), R.crc32(firmware));
      assert.deepEqual(device.flash.slice(0x21000 + slot * 0x20000, 0x21400 + slot * 0x20000), firmware);
      const slotWrites = device.commands.filter(command => command.type === 0x0724);
      assert.equal(le(slotWrites.at(-1).data).getUint32(2, true), 0);
      for (const [previousSlot, previous] of completed) {
        assert.equal(await connector.validateSlot(previousSlot), previous.crc);
      }
      assert.deepEqual(await connector.readConfiguration(), original);
      const csv = R.parseChannelCSV("Location,Name,Frequency,Duplex,Offset,Tone,rToneFreq,cToneFreq,DtcsCode,DtcsPolarity,Mode,TStep,Skip,Comment\n0,SIM-RPT,145.600000,-,0.600000,,88.5,88.5,023,NN,FM,12.50,,Simulated repeater\n");
      assert.deepEqual(csv.rejected, []);
      const repeaters = csv.channels;
      const groups = R.groupQuanshengChannels(original, [
        ...R.pmrChannels().map(channel => ({ ...channel, region: "PMR" })),
        ...repeaters.map(channel => ({ ...channel, region: "SIMULATION" }))
      ], "region");
      const imported = R.appendQuanshengChannels(original, groups.channels, 1);
      assert.equal(imported.added, 17);
      await connector.writeConfiguration(imported.image, original, permit);
      let readback = await connector.readConfiguration();
      assert.deepEqual(readback, imported.image);
      assert.equal(R.readQuanshengChannels(readback).length, 18);
      const selected = R.readQuanshengChannels(readback).find(channel => channel.name === "SIM-RPT");
      assert.ok(selected);
      const edited = R.updateQuanshengChannel(readback, {
        ...selected, name: `S${slot}-EDIT`, rx: "145.62500", tx: "145.02500", scanList: slot
      });
      await connector.writeConfiguration(edited, readback, permit);
      readback = await connector.readConfiguration();
      assert.equal(R.readQuanshengChannels(readback).find(channel => channel.number === selected.number).rx, "145.62500");
      const assigned = R.assignQuanshengScanList(readback, [selected.number], 24);
      await connector.writeConfiguration(assigned, readback, permit);
      readback = await connector.readConfiguration();
      assert.equal(R.readQuanshengChannels(readback).find(channel => channel.number === selected.number).scanList, 24);
      const removed = R.deleteQuanshengChannel(readback, selected.number);
      await connector.writeConfiguration(removed, readback, permit);
      readback = await connector.readConfiguration();
      assert.equal(R.readQuanshengChannels(readback).length, 17);
      assert.equal(R.readQuanshengChannels(readback).some(channel => channel.number === selected.number), false);
      const restored = R.appendQuanshengChannels(readback, [{
        ...repeaters[0], name: `S${slot}-RPT`, scanList: 24
      }], 1);
      assert.equal(restored.added, 1);
      await connector.writeConfiguration(restored.image, readback, permit);
      readback = await connector.readConfiguration();
      const channels = R.readQuanshengChannels(readback);
      assert.equal(channels.length, 18);
      assert.ok(channels.slice(1).every(channel => channel.rxOnly && channel.scanList > 0));
      assert.equal(channels.filter(channel => channel.name.startsWith("PMR")).length, 16);
      assert.deepEqual(readback.subarray(0x8800), original.subarray(0x8800));
      assert.throws(() => R.appendQuanshengChannels(readback, [{
        name: "AIR-SIM", rx: "121.50000", tx: "121.50000", mode: 1, rxOnly: true
      }], 1), /FM analogicos/);
      if (edition === "Satellite") {
        const flashBeforeCAT = device.flash.slice();
        device.catActive = true;
        assert.equal((await connector.setCatReceive(14580000)).appliedFrequency10Hz, 14580000);
        await connector.stopCatReceive();
        device.catActive = false;
        await connector.stopCatReceive();
        assert.deepEqual(device.flash, flashBeforeCAT);
      }
      for (let other = 0; other < banks.length; other++) {
        if (other !== bank) assert.deepEqual(banks[other], otherBanks[other]);
      }
      assert.deepEqual(device.flash.slice(0x20000, 0x40000), protectedMain);
      assert.deepEqual(device.flash.slice(0x10000, 0x10200), protectedCalibration);
      assert.deepEqual(banks[0], mainBank);
      assert.equal(device.commands.some(command => command.type === 0x0728), false);
      completed.set(slot, { bank, image: readback.slice(), crc: R.crc32(firmware) });
      R.assertBackup(connector, permit);
      await connector.disconnect();
      assert.equal(R.hasBackup(connector, permit), false);
    } finally {
      if (connector.connected) await connector.disconnect();
    }
  }
  assert.equal(completed.size, 4);
  for (const result of completed.values()) assert.deepEqual(banks[result.bank], result.image);
});
test("Permiso no reutilizable en otra radio, tras revocacion o tras desconectar", async () => {
  const first = new R.QuanshengConnector(new QuanshengDevice()); await first.connect("UV-K1");
  const { permit } = await new R.BackupManager(new MemoryStore()).create(first);
  const second = new R.QuanshengConnector(new QuanshengDevice()); await second.connect("UV-K1");
  await assert.rejects(second.eraseSlot(1, permit), /bloqueada/);
  await first.disconnect();
  await assert.rejects(first.eraseSlot(1, permit), /bloqueada/);
});
test("Error de CRC despues de escribir invalida sesion", async () => {
  const device = new QuanshengDevice(); const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K1");
  const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  device.badValidation = true;
  await assert.rejects(connector.writeSlot(1, device.flash.slice(0x21000, 0x21400), "Fusion", permit), /CRC/);
  assert.equal(connector.connected, false);
  await assert.rejects(connector.eraseSlot(1, permit), /bloqueada/);
});
for (const family of ["MK22", "SERIAL"]) {
  test(`${family}: identificar familia, leer segmentos y calibracion sin escribir`, async () => {
    const device = new GD77Device(family); const connector = new R.GD77Connector(family, device);
    const info = await connector.connect();
    assert.equal(info.family, family);
    const infoRequests = device.requests.filter(request => request[0] === 0x52 && request[1] === 9);
    assert.equal(infoRequests.length, 1);
    assert.equal(le(infoRequests[0]).getUint16(6, false), 46);
    const store = new MemoryStore();
    const { record, permit } = await new R.BackupManager(store).create(connector);
    assert.equal(permit, null);
    assert.equal(record.status, "partial");
    assert.match(record.scope, /firmware MCU original NO respaldado/);
    assert.equal(record.files.some(file => file.name === "base-firmware"), false);
    assert.equal(record.files[0].bytes.length, family === "MK22" ? 4096 : 512);
    assert.equal(record.files[1].bytes.length, 131072);
    for (const part of R.gd77Segments(family)) {
      assert.equal(record.files[1].bytes[part.start], (part.address + part.mode) & 255);
      assert.equal(record.files[1].bytes[part.end - 1], (part.address + part.end - part.start - 1 + part.mode) & 255);
    }
    assert(device.requests.every(request => [0x43, 0x52].includes(request[0])));
    const before = device.requests.length;
    await assert.rejects(connector.readCodeplug(permit), /bloqueada/);
    assert.equal(device.requests.length, before, "No se emiten operaciones adicionales sin firmware respaldado.");
    assert(!device.requests.some(request => request[0] === 0x43 && request[1] === 6), "Leer no debe guardar ajustes/VFO ni reiniciar la radio.");
    await assert.rejects(connector.writeCodeplug(record.files[1].bytes, permit), /bloqueada/);
  });
}
test("Familia GD77 incorrecta o estructura desconocida no se asume", async () => {
  for (const mode of ["family", "struct"]) {
    const device = new GD77Device("MK22");
    if (mode === "family") device.type = 11;
    else device.structVersion = 99;
    await assert.rejects(new R.GD77Connector("MK22", device).connect(), /incorrecta|desconocida/);
  }
});
test("GD77 rechaza comando no reconocido y cabecera de lectura corrupta", async () => {
  for (const field of ["rejectCommand", "badHeader"]) {
    const device = new GD77Device("MK22"); device[field] = true;
    await assert.rejects(new R.GD77Connector("MK22", device).connect(), /confirmado|incorrecta/);
  }
});
test("Conector rechaza operaciones solapadas", async () => {
  const device = new GD77Device("MK22"); const connector = new R.GD77Connector("MK22", device);
  await connector.connect();
  let finish;
  const pending = connector.run("Larga", () => new Promise(resolve => { finish = resolve; }));
  await assert.rejects(connector.run("Otra", async () => {}), /otra operacion/);
  await assert.rejects(connector.disconnect(), /No desconectes/);
  finish(); await pending;
});
test("Editor: BCD exacto y rechazo de frecuencias invalidas", () => {
  assert.deepEqual(Array.from(R.encodeFrequency("145.50000")), [0, 0, 0x55, 0x14]);
  assert.equal(R.decodeFrequency(Uint8Array.of(0, 0x25, 0x83, 0x43)), "438.32500");
  for (const input of ["0", "-1", "1000", "145.123456", "1e2", "145,5", "NaN"]) assert.throws(() => R.encodeFrequency(input));
  assert.throws(() => R.decodeFrequency(Uint8Array.of(0xff, 0, 0, 0)), /BCD/);
});
function channelImage() {
  const image = new Uint8Array(131072).fill(0);
  image[0x3780] = 1;
  const offset = 0x3790;
  image.set(new TextEncoder().encode("Simplex"), offset);
  image.set(R.encodeFrequency("145.5"), offset + 16);
  image.set(R.encodeFrequency("145.5"), offset + 20);
  image[offset + 49] = 0x12;
  image[offset + 51] = 0x21;
  return image;
}
test("Editor: cambiar canal preserva bytes ajenos y original inmutable", () => {
  const original = channelImage();
  const channel = R.readChannels(original)[0];
  assert.equal(channel.name, "Simplex");
  const edited = R.updateChannel(original, { ...channel, name: "Local", rx: "438.325", tx: "430.725", mode: 1, colorCode: 7, timeslot: 2, rxOnly: true });
  const parsed = R.readChannels(edited)[0];
  assert.equal(parsed.tx, "430.72500");
  assert.equal(parsed.colorCode, 7);
  assert.equal(parsed.timeslot, 2);
  assert.equal(parsed.rxOnly, true);
  const permitted = new Set([...Array(25).keys()].map(i => 0x3790 + i).concat([0x3790 + 44, 0x3790 + 49, 0x3790 + 51]));
  for (let i = 0; i < original.length; i++) if (!permitted.has(i)) assert.equal(edited[i], original[i]);
  assert.equal(edited[0x3790 + 49] & ~64, original[0x3790 + 49]);
  assert.equal(R.readChannels(original)[0].name, "Simplex");
});
test("Editor: no crea canales ni admite datos incorrectos", () => {
  const image = channelImage(); const channel = R.readChannels(image)[0];
  for (const patch of [{ number: 2 }, { number: 0 }, { name: "<script>too long text" }, { mode: 3 }, { colorCode: 16 }, { timeslot: 3 }]) assert.throws(() => R.updateChannel(image, { ...channel, ...patch }));
  assert.throws(() => R.readChannels(new Uint8Array(3)), /Tamano/);
});
test("Exportacion de copia corrupta no devuelve archivo con exito aparente", async () => {
  const file = { name: "calibration", bytes: Uint8Array.of(1), sha256: await R.sha256(Uint8Array.of(2)) };
  await assert.rejects(R.exportBackup({ files: [file] }), /corrupta/);
});
test("Calibracion vacia/borrada no se acepta como respaldo", () => {
  assert.throws(() => R.validateCalibration(new Uint8Array(512)), /vacia/);
  assert.throws(() => R.validateCalibration(new Uint8Array(512).fill(255)), /vacia/);
  assert.throws(() => R.validateCalibration(new Uint8Array(511).fill(1)), /vacia/);
});
test("Revocacion explicita invalida un permiso sin desconectar", async () => {
  const connector = new R.QuanshengConnector(new QuanshengDevice());
  await connector.connect("UV-K1");
  const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  R.revokeBackup(connector);
  await assert.rejects(connector.resetBank(1, permit), /bloqueada/);
});
test("SerialTransport reutiliza el unico puerto autorizado, abre 8N1, lee fragmentos y libera locks", async () => {
  let incoming;
  const sent = [];
  let opened;
  let closed = false;
  const port = {
    readable: new ReadableStream({ start(controller) { incoming = controller; } }),
    writable: new WritableStream({ write(data) { sent.push(data.slice()); } }),
    getInfo() { return { usbVendorId: 0x36b7, usbProductId: 0xffff }; },
    async open(options) { opened = options; },
    async close() { closed = true; }
  };
  let prompted = false;
  const api = { async getPorts() { return [port]; }, async requestPort() { prompted = true; return port; },
    addEventListener() {}, removeEventListener() {} };
  const transport = new R.SerialTransport(api);
  await transport.open(38400, [{ usbVendorId: 0x36b7, usbProductId: 0xffff }]);
  assert.equal(prompted, false);
  assert.deepEqual(opened, { baudRate: 38400, dataBits: 8, stopBits: 1, parity: "none", flowControl: "none" });
  const reading = transport.readExact(4);
  incoming.enqueue(Uint8Array.of(1, 2));
  incoming.enqueue(Uint8Array.of(3, 4));
  assert.deepEqual(await reading, Uint8Array.of(1, 2, 3, 4));
  await transport.write(Uint8Array.of(7, 8));
  assert.deepEqual(sent[0], Uint8Array.of(7, 8));
  await transport.close();
  assert.equal(closed, true);
  assert.equal(port.readable.locked, false);
  assert.equal(port.writable.locked, false);
});
test("SerialTransport detecta fin de stream y no oculta fallo", async () => {
  let incoming;
  const port = {
    readable: new ReadableStream({ start(controller) { incoming = controller; } }),
    writable: new WritableStream(), async open() {}, async close() {}
  };
  const transport = new R.SerialTransport({ async requestPort() { return port; }, addEventListener() {}, removeEventListener() {} });
  await transport.open(115200);
  const pending = transport.readExact(1);
  incoming.close();
  await assert.rejects(pending, /cerro/);
  await transport.close();
});
function usbMock(cdc = true) {
  const calls = [];
  let rejectRead;
  const device = {
    opened: false,
    configuration: { interfaces: cdc ? [
      { interfaceNumber: 0, alternates: [{ interfaceClass: 2, endpoints: [] }] },
      { interfaceNumber: 1, alternates: [{ interfaceClass: 10, alternateSetting: 0, endpoints: [
        { type: "bulk", direction: "in", endpointNumber: 2 },
        { type: "bulk", direction: "out", endpointNumber: 3 }
      ] }] }
    ] : [] },
    async open() { this.opened = true; },
    async claimInterface(number) { calls.push(["claim", number]); },
    async releaseInterface(number) { calls.push(["release", number]); },
    async selectAlternateInterface(number, alternate) { calls.push(["alt", number, alternate]); },
    async controlTransferOut(setup, bytes) { calls.push(["control", setup, bytes]); return { status: "ok" }; },
    transferIn() { return new Promise((resolve, reject) => { this.receive = resolve; rejectRead = reject; }); },
    async transferOut(endpoint, data) { calls.push(["out", endpoint]); return { status: "ok", bytesWritten: this.shortWrite ? 0 : data.length }; },
    async close() { this.opened = false; if (rejectRead) rejectRead(new Error("Closed")); }
  };
  return {
    device, calls,
    api: { async requestDevice(options) { calls.push(["request", options]); return device; }, addEventListener() {}, removeEventListener() {} }
  };
}
test("USBTransport descubre CDC, configura 115200, usa endpoints y libera interfaces", async () => {
  const { device, calls, api } = usbMock();
  const transport = new R.USBTransport(api);
  await transport.open();
  assert.deepEqual(calls[0][1].filters, [{ vendorId: 0x1fc9, productId: 0x0094 }]);
  const controls = calls.filter(call => call[0] === "control");
  assert.equal(controls.length, 2);
  assert.equal(le(controls[0][2]).getUint32(0, true), 115200);
  assert.equal(controls[0][2][6], 8);
  await transport.write(Uint8Array.of(1));
  assert.deepEqual(calls.find(call => call[0] === "out"), ["out", 3]);
  const pending = transport.readExact(2);
  device.receive({ status: "ok", data: new DataView(Uint8Array.of(5, 6).buffer) });
  assert.deepEqual(await pending, Uint8Array.of(5, 6));
  await transport.close();
  assert.equal(device.opened, false);
  assert.deepEqual(calls.filter(call => call[0] === "release").map(call => call[1]), [1, 0]);
});
test("USBTransport rechaza DFU sin interfaz CDC, no asume endpoints", async () => {
  const { api, device } = usbMock(false);
  await assert.rejects(new R.USBTransport(api).open(), /CDC/);
  assert.equal(device.opened, false);
});
test("USBTransport rechaza transferencias incompletas", async () => {
  const { api, device } = usbMock();
  const transport = new R.USBTransport(api);
  await transport.open(); device.shortWrite = true;
  await assert.rejects(transport.write(Uint8Array.of(1)), /incompleta/);
  await transport.close();
});
test("API USB y Serial ausentes fallan con error explicito", async () => {
  await assert.rejects(new R.SerialTransport(null).open(38400), /Web Serial/);
  await assert.rejects(new R.USBTransport(null).open(), /WebUSB/);
});
test("Corrupcion o borrado del respaldo posterior revoca permiso antes de modificar", async () => {
  for (const mode of ["corrupt", "removed"]) {
    const device = new QuanshengDevice();
    const connector = new R.QuanshengConnector(device);
    await connector.connect("UV-K1");
    const store = new MemoryStore();
    const { permit, record } = await new R.BackupManager(store).create(connector);
    if (mode === "corrupt") store.corrupt = true;
    else store.records.delete(record.id);
    device.commands = [];
    await assert.rejects(connector.eraseSlot(1, permit), /bloqueada/);
    assert.equal(R.hasBackup(connector, permit), false);
    assert.equal(device.commands.length, 0);
  }
});
test("Pantalla OpenGD77 en vivo: lee solo RAM de pantalla, sin modo CPS ni escrituras", async () => {
  for (const [family, size, block] of [["MK22", 1024, 32], ["STM32", 40960, 512]]) {
    const device = new GD77Device(family);
    const connector = new R.GD77Connector(family, device);
    await connector.connect();
    const before = device.requests.length;
    const screen = await connector.readScreen();
    const sent = device.requests.slice(before);
    assert(sent.every(request => request[0] === 0x52 && request[1] === 6), "Solo lecturas del buffer de pantalla.");
    assert.equal(sent.reduce((sum, request) => sum + le(request).getUint16(6, false), 0), size);
    assert(sent.every(request => le(request).getUint16(6, false) <= block));
    assert.equal(screen.raw.length, size);
    assert.equal(screen.rgba.length, screen.width * screen.height * 4);
  }
  const device = new GD77Device("SERIAL");
  const connector = new R.GD77Connector("SERIAL", device);
  await connector.connect();
  const before = device.requests.length;
  await assert.rejects(connector.readScreen(), /no soportada/);
  await assert.rejects(connector.syncClock(), /no soportado/);
  assert.equal(device.requests.length, before);
});
test("Decodificar pantalla OpenGD77 mono por paginas y RGB565 big-endian", () => {
  const mono = new Uint8Array(1024); mono[128 + 5] = 1 << 2; // x=5, y=10
  const image = R.gd77DecodeScreen(mono, { width: 128, height: 64, format: "mono" });
  assert.deepEqual(Array.from(image.subarray((10 * 128 + 5) * 4, (10 * 128 + 5) * 4 + 4)), [0, 0, 0, 255]);
  assert.deepEqual(Array.from(image.subarray(0, 4)), [255, 255, 255, 255]);
  const color = new Uint8Array(160 * 128 * 2); color[0] = 0xf8; color[1] = 0x00; // pure red
  assert.deepEqual(Array.from(R.gd77DecodeScreen(color, { width: 160, height: 128, format: "rgb565" }).subarray(0, 4)), [255, 0, 0, 255]);
  assert.deepEqual(Array.from(R.gd77DecodeScreen(color, { width: 160, height: 128, format: "bgr565" }).subarray(0, 4)), [0, 0, 255, 255]);
  assert.throws(() => R.gd77DecodeScreen(color.subarray(1), { width: 160, height: 128, format: "rgb565" }));
});
test("Reloj OpenGD77: C 6 7 con segundos UTC little-endian", async () => {
  const device = new GD77Device("STM32");
  const connector = new R.GD77Connector("STM32", device);
  await connector.connect();
  const before = device.requests.length;
  assert.equal(await connector.syncClock(new Date(Date.UTC(2026, 10, 1, 12, 0, 0))), 1793534400);
  const [request] = device.requests.slice(before);
  assert.deepEqual(Array.from(request), [0x43, 6, 7, 0xc0, 0x29, 0xe7, 0x6a]);
  await connector.ping();
  assert.deepEqual(Array.from(device.requests.at(-1)), [0x43, 254]);
});
test("Capacidades OpenGD77: sin CAT de frecuencia, Doppler, canal ni PTT en ningun modelo", () => {
  for (const model of R.gd77Models) {
    const map = Object.fromEntries(R.gd77Capabilities(model).map(item => [item.key, item]));
    for (const key of ["frequency", "doppler", "channel", "ptt", "keps"]) {
      assert.equal(map[key].supported, false, `${model} ${key}`);
      assert(map[key].reason.length > 10);
    }
    assert.equal(map.identify.supported, true);
    assert.equal(map.codeplug.supported, true);
  }
  const screen = model => R.gd77Capabilities(model).find(item => item.key === "screen").supported;
  assert.equal(screen("GD-77"), true);
  assert.equal(screen("MD-UV380"), true);
  assert.equal(screen("GD-77S"), false);
  assert.equal(screen("DM-32"), false);
  assert.throws(() => R.gd77Capabilities("UV-K5"), /desconocido/);
});
class GD77WritingDevice extends GD77Device {
  constructor(family) {
    super(family);
    this.memory = new Uint8Array(0x100000).fill(0xa5);
    this.eeprom = new Uint8Array(0x100000).fill(0xa5);
  }
  async write(data) {
    if (data[0] === 0x57 || data[0] === 0x58) {
      this.requests.push(data.slice());
      const v = le(data);
      if (data[1] === 1) {
        this.sector = ((data[2] << 16) | (data[3] << 8) | data[4]) * 4096;
        this.staging = this.memory.slice(this.sector, this.sector + 4096);
      } else if (data[1] === 2) {
        assert(this.staging);
        this.staging.set(data.subarray(8), v.getUint32(2, false) - this.sector);
      } else if (data[1] === 3) {
        this.memory.set(this.staging, this.sector);
        this.staging = null;
      } else if (data[1] === 4) {
        (this.family === "MK22" ? this.eeprom : this.memory).set(data.subarray(8), v.getUint32(2, false));
      } else throw new Error("Unknown subcommand");
      this.push(Uint8Array.of(this.rejectWrite ? 0 : data[0], data[1]));
      return;
    }
    if (data[0] === 0x52 && data[1] !== 9) {
      this.requests.push(data.slice());
      const address = le(data).getUint32(2, false);
      const length = le(data).getUint16(6, false);
      const answer = new Uint8Array(length + 3);
      answer[0] = 0x52;
      le(answer).setUint16(1, length, false);
      const memory = this.family === "MK22" && data[1] === 2 ? this.eeprom : this.memory;
      answer.set(memory.subarray(address, address + length), 3);
      this.push(answer);
      return;
    }
    return super.write(data);
  }
}
function isolatedWriter() {
  // Only this isolated VM bypasses the gate to exercise dormant write encoding.
  // Production still cannot mint an OpenGD77 firmware-backup permit.
  const vm = require("node:vm");
  const fs = require("node:fs");
  const sandbox = {
    RadioWorkspace: { ...R, assertBackup() {}, async verifyBackup() {} },
    Uint8Array, DataView
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("../gd77-connector.js"), "utf8"), sandbox);
  return sandbox.RadioWorkspace.GD77Connector;
}
for (const family of ["MK22", "STM32", "SERIAL"]) {
  test(`${family}: codificacion de escritura aislada W/X, sectores, EEPROM y readback`, async () => {
    const Writer = isolatedWriter();
    const device = new GD77WritingDevice(family);
    const connector = new Writer(family, device);
    await connector.connect();
    const image = channelImage();
    await connector.writeCodeplug(image, {});
    const char = family === "MK22" ? 0x57 : 0x58;
    assert(device.requests.some(request => request[0] === char && request[1] === 1));
    assert(device.requests.some(request => request[0] === char && request[1] === 2));
    assert(device.requests.some(request => request[0] === char && request[1] === 3));
    assert(device.requests.some(request => request[0] === char && request[1] === 4));
    for (const part of R.gd77Segments(family)) {
      const memory = family === "MK22" && part.mode === 2 ? device.eeprom : device.memory;
      assert.deepEqual(memory.slice(part.address, part.address + part.end - part.start), image.slice(part.start, part.end));
    }
    assert.equal((family === "MK22" ? device.eeprom : device.memory)[0x70], 0xa5);
    assert.equal(device.memory[family === "MK22" ? 0x8ee60 : 0xaee60], 0xa5);
  });
}
test("Escritor aislado aborta ante ACK negativo sin exito aparente", async () => {
  const Writer = isolatedWriter();
  const device = new GD77WritingDevice("MK22");
  const connector = new Writer("MK22", device);
  await connector.connect();
  device.rejectWrite = true;
  await assert.rejects(connector.writeCodeplug(channelImage(), {}), /rechazo/);
  assert.equal(connector.connected, false);
});
function overlayApp({ name = "FoxHunt", code = new Uint8Array(300).map((_, i) => i & 255), assets = new Uint8Array(0), flags = 1 } = {}) {
  const header = new Uint8Array(64);
  const v = le(header);
  v.setUint32(0, 0x31504146, true); v.setUint16(4, 1, true); header[6] = 1; header[7] = 3;
  v.setUint32(8, code.length, true); v.setUint32(12, R.crc32(code), true); v.setUint16(18, flags, true);
  header.set(new TextEncoder().encode(name), 20); header.set(new TextEncoder().encode("1.1"), 36);
  v.setUint32(52, 0x20000280, true); v.setUint16(60, assets.length, true);
  v.setUint16(62, R.crc32(assets) & 0xffff, true);
  const file = new Uint8Array(64 + code.length + assets.length);
  file.set(header); file.set(code, 64); file.set(assets, 64 + code.length);
  return file;
}
function assetFixture() {
  const pack = new Uint8Array(337).fill(19);
  le(pack).setUint32(0, 0x31415746, true);
  le(pack).setUint16(4, 1, true);
  le(pack).setUint16(6, 32, true);
  le(pack).setUint32(8, pack.length - 32, true);
  le(pack).setUint32(12, R.crc32(pack.subarray(32)), true);
  return pack;
}
test("v7 package parser validates nested lengths, vectors, version and both CRCs", () => {
  const image = baseFlash().slice(0x21000, 0x21400);
  image[71] = 55;
  const pack = assetFixture();
  const file = new Uint8Array(image.length + pack.length + 16);
  file.set(image); file.set(pack, image.length);
  const tail = file.length - 16;
  le(file).setUint32(tail, 0x54415746, true);
  le(file).setUint32(tail + 4, image.length, true);
  le(file).setUint32(tail + 8, pack.length, true);
  le(file).setUint32(tail + 12, R.crc32(file.subarray(0, tail)), true);
  const parsed = R.inspectQuanshengFirmwarePackage(file);
  assert.equal(parsed.version, "7.2.0");
  assert.deepEqual(parsed.image, image);
  assert.deepEqual(parsed.pack, pack);
  assert.equal(parsed.assets.buildId, "13".repeat(16));
  const corrupt = file.slice(); corrupt[300] ^= 1;
  assert.throws(() => R.inspectQuanshengFirmwarePackage(corrupt), /CRC FWAT/);
  assert.throws(() => R.inspectQuanshengFirmwarePackage(image), /paquete v7/);
  const badPack = pack.slice(); badPack[100] ^= 1;
  assert.throws(() => R.inspectQuanshengAssetPack(badPack), /CRC/);
  assert.throws(() => R.inspectQuanshengAssetPack(new Uint8Array(0x4001)), /limites/);
  assert.equal(R.inspectQuanshengFirmwarePackage(baseFlash().slice(0x21000, 0x21400)).version, "6.2.0");
});
test("v8 packages parse like v7 ones, and a v8 image without its resources is refused", () => {
  const image = baseFlash().slice(0x21000, 0x21400);
  image[71] = 56;
  const pack = assetFixture();
  const file = new Uint8Array(image.length + pack.length + 16);
  file.set(image); file.set(pack, image.length);
  const tail = file.length - 16;
  [0x54415746, image.length, pack.length].forEach((value, index) => le(file).setUint32(tail + index * 4, value, true));
  le(file).setUint32(tail + 12, R.crc32(file.subarray(0, tail)), true);
  assert.equal(R.inspectQuanshengFirmwarePackage(file).version, "8.2.0");
  assert.throws(() => R.inspectQuanshengFirmwarePackage(image), /paquete v7\/v8/);
});
test("the published v7/v8 packages are accepted by the web installer and match their build record", () => {
  const fs = require("node:fs");
  const dir = `${__dirname}/../firmware/quansheng-v7-v8`;
  const names = fs.readdirSync(dir).filter((name) => name.endsWith(".bin"));
  assert.equal(names.length, 9);
  for (const name of names) {
    const info = JSON.parse(fs.readFileSync(`${dir}/${name.replace(/bin$/, "build-info.json")}`, "utf8"));
    const parsed = R.inspectQuanshengFirmwarePackage(new Uint8Array(fs.readFileSync(`${dir}/${name}`)));
    assert.equal(info.firmware, name);
    assert.equal(info.hardwareBootTested, false);
    assert.equal(parsed.bound, true, name);
    assert.equal(parsed.assets.buildId, info.package.buildId, name);
  }
});
test("fixed-slot app commands never reach a radio running F4HWN v8", async () => {
  const connector = new R.QuanshengConnector({});
  connector.timestamp = 1;
  connector.info = { firmware: "F4HWN v8.0.0" };
  connector.exchange = () => assert.fail("no command may be sent");
  assert.throws(() => connector.authApp(0), /UV Studio/);
  await assert.rejects(connector.appInfoRaw(0), /UV Studio/);
  connector.info = { firmware: "F4HWN v7.0.0" };
  assert.equal(connector.authApp(0).length, 6);
});
test("v7 assets enforce identity, consent, header-last ordering and explicit programming/validation failures", async () => {
  for (const scenario of ["wrong-build", "success", "rejected", "not-loaded", "timeout"]) {
    const wrongBuild = scenario === "wrong-build";
    const device = new QuanshengDevice();
    const connector = new R.QuanshengConnector(device);
    await connector.connect("UV-K5-V3");
    const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
    connector.info.firmware = "F4HWN v7.0.0";
    const pack = assetFixture();
    const operations = [];
    const original = device.write.bind(device);
    const saved = new Uint8Array(pack.length).fill(255);
    let validated = false;
    let writesAttempted = 0;
    const exchange = connector.exchange.bind(connector);
    connector.exchange = async (type, ...args) => {
      if (type === 0x0754 && scenario === "timeout") {
        writesAttempted++;
        throw Object.assign(new Error("asset timeout"), { code: "READ_TIMEOUT" });
      }
      return exchange(type, ...args);
    };
    device.write = async frame => {
      const { type, data } = R.decodeQuanshengPacket(frame);
      if (type < 0x0750 || type > 0x0756) return original(frame);
      operations.push({ type, data: data.slice() });
      let result;
      if (type === 0x0750) {
        result = new Uint8Array(52);
        result[0] = 2; result[2] = 2; result[3] = validated && scenario !== "not-loaded" ? 1 : 0;
        result.fill(wrongBuild ? 20 : 19, 36, 52);
      } else {
        assert.equal(data[0], 2);
        result = Uint8Array.of(2, 0);
        if (type === 0x0754) {
          if (scenario === "rejected") {
            result[1] = 8;
            device.push(response(type + 1, result));
            return;
          }
          assert.equal(le(data).getUint32(8, true), connector.timestamp);
          saved.set(data.subarray(12), le(data).getUint32(2, true));
        }
        if (type === 0x0756) { assert.deepEqual(saved, pack); validated = true; }
      }
      device.push(response(type + 1, result));
    };
    await assert.rejects(connector.installFirmwareAssets(pack, {}, "RECURSOS UV-K5-V3"), /respaldo/);
    await assert.rejects(connector.installFirmwareAssets(pack, permit, ""), /Confirma/);
    if (wrongBuild) {
      await assert.rejects(connector.installFirmwareAssets(pack, permit, "RECURSOS UV-K5-V3"), /Build ID/);
      assert(operations.every(item => item.type === 0x0750));
    } else if (scenario === "success") {
      const result = await connector.installFirmwareAssets(pack, permit, "RECURSOS UV-K5-V3");
      assert.equal(result.firmwareValidated, true);
      assert.equal(result.physicalBootTested, false);
      const writes = operations.filter(item => item.type === 0x0754);
      assert.equal(le(writes[0].data).getUint32(2, true), 32);
      assert.equal(le(writes.at(-1).data).getUint32(2, true), 0);
      assert.equal(R.hasBackup(connector, permit), false);
    } else {
      await assert.rejects(connector.installFirmwareAssets(pack, permit, "RECURSOS UV-K5-V3"),
        scenario === "rejected" ? /rechazada/ : scenario === "not-loaded" ? /cargados/ : /timeout/);
      assert.equal(R.hasBackup(connector, permit), false);
      if (scenario === "timeout") assert.equal(writesAttempted, 5);
      if (scenario === "rejected") {
        assert.equal(operations.filter(item => item.type === 0x0754).length, 1);
        assert(!operations.some(item => item.type === 0x0756));
      }
    }
    await connector.disconnect();
  }
});
function v7PackageFixture({ buildIdOfImage = 19 } = {}) {
  const image = baseFlash().slice(0x21000, 0x21400);
  image[71] = 55;
  image.set([4, 0, 0, 0, 16, 0, 0, 0, 3, 0, 0, 0, 0x47, 0x4e, 0x55, 0], 400);
  image.fill(buildIdOfImage, 416, 432);
  const pack = assetFixture();
  const file = new Uint8Array(image.length + pack.length + 16);
  file.set(image); file.set(pack, image.length);
  const tail = file.length - 16;
  le(file).setUint32(tail, 0x54415746, true);
  le(file).setUint32(tail + 4, image.length, true);
  le(file).setUint32(tail + 8, pack.length, true);
  le(file).setUint32(tail + 12, R.crc32(file.subarray(0, tail)), true);
  return { file, image, pack };
}
test("v7 package slot install: image, header-last asset zone, validation, and fail-closed refusals", async () => {
  const good = v7PackageFixture();
  assert.equal(R.inspectQuanshengFirmwarePackage(good.file).bound, true);
  assert.equal(R.inspectQuanshengFirmwarePackage(v7PackageFixture({ buildIdOfImage: 20 }).file).bound, false);
  for (const scenario of ["success", "unbound", "raw-image", "running-slot", "no-permit", "asset-invalid"]) {
    const device = new QuanshengDevice();
    device.version = "F4HWN v7.0.0";
    const connector = new R.QuanshengConnector(device);
    await connector.connect("UV-K5-V3");
    const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
    connector.info.firmware = "F4HWN v7.0.0";
    const input = scenario === "unbound" ? v7PackageFixture({ buildIdOfImage: 20 }).file
      : scenario === "raw-image" ? good.image : good.file;
    const operations = [];
    const sequence = [];
    const zone = new Uint8Array(good.pack.length).fill(255);
    let validated = false;
    const original = device.write.bind(device);
    device.write = async frame => {
      const { type, data } = R.decodeQuanshengPacket(frame);
      sequence.push(type);
      if (type < 0x0750 || type > 0x0756) return original(frame);
      operations.push({ type, data: data.slice() });
      if (type === 0x0750) {
        const result = new Uint8Array(52);
        result[0] = data[0]; result[1] = scenario === "asset-invalid" && validated ? 5 : 0;
        result[2] = scenario === "running-slot" ? 2 : 1;
        result.set(zone.subarray(0, 32), 4);
        device.push(response(0x0751, result));
        return;
      }
      assert.equal(data[0], 2);
      if (type === 0x0754) zone.set(data.subarray(12), le(data).getUint32(2, true));
      if (type === 0x0756) validated = true;
      device.push(response(type + 1, Uint8Array.of(2, 0)));
    };
    const use = scenario === "no-permit" ? {} : permit;
    if (["success", "asset-invalid"].includes(scenario)) {
      const run = connector.writeSlotPackage(2, input, "BH Fusion7", use);
      if (scenario === "success") {
        const result = await run;
        assert.equal(result.firmwareValidated, true);
        assert.equal(result.physicalBootTested, false);
        assert.deepEqual(device.flash.slice(0x61000, 0x61400), good.image);
        assert.deepEqual(zone, good.pack);
        const types = sequence.filter(type => [0x0722, 0x0724, 0x0752, 0x0754, 0x0756].includes(type));
        assert(types.lastIndexOf(0x0724) < types.indexOf(0x0752), "image before asset zone");
        const assetWrites = operations.filter(item => item.type === 0x0754);
        assert.equal(le(assetWrites[0].data).getUint32(2, true), 32);
        assert.equal(le(assetWrites.at(-1).data).getUint32(2, true), 0);
        assert.equal(R.hasBackup(connector, permit), false);
      } else {
        await assert.rejects(run, /recursos del slot/);
        assert.equal(R.hasBackup(connector, permit), false);
      }
    } else {
      await assert.rejects(connector.writeSlotPackage(2, input, "BH Fusion7", use),
        scenario === "no-permit" ? /respaldo/ : scenario === "running-slot" ? /ejecucion/ : /verificable|paquete v7|FWAT/);
      assert(!device.commands.some(item => [0x0722, 0x0724].includes(item.type)));
      assert(!operations.some(item => item.type >= 0x0752));
    }
    await assert.rejects(connector.writeSlotPackage(0, good.file, "Main", permit), /Main|respaldo/);
    await connector.disconnect();
  }
});
test("Apps Labs: el archivo .app se valida antes de tocar la radio", () => {
  const app = R.parseQuanshengApp(overlayApp({ assets: Uint8Array.of(9, 9, 9) }));
  assert.equal(app.header.name, "FoxHunt"); assert.equal(app.header.apiMin, 3); assert.equal(app.assets.length, 3);
  const corrupt = overlayApp(); corrupt[100] ^= 1;
  assert.throws(() => R.parseQuanshengApp(corrupt), /CRC/);
  const corruptAssets = overlayApp({ assets: Uint8Array.of(1, 2, 3) }); corruptAssets[corruptAssets.length - 1] ^= 1;
  assert.throws(() => R.parseQuanshengApp(corruptAssets), /CRC de los assets/);
  assert.throws(() => R.parseQuanshengApp(overlayApp({ flags: 0 })), /completa/);
  assert.throws(() => R.parseQuanshengApp(overlayApp({ code: new Uint8Array(4097) })), /4 KiB/);
  assert.throws(() => R.parseQuanshengApp(overlayApp().subarray(0, 200)), /tamano/i);
  assert.throws(() => R.parseQuanshengApp(baseFlash().subarray(0x21000, 0x21400)), /FAP1/);
});
test("Apps Labs: instalar escribe codigo y assets antes que la cabecera y verifica", async () => {
  const device = new QuanshengDevice(); const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  await assert.rejects(connector.installApp(2, overlayApp()), /bloqueada/);
  const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  device.commands = [];
  const file = overlayApp({ assets: new Uint8Array(200).fill(7) });
  const result = await connector.installApp(2, file, permit);
  assert.equal(result.status, 0);
  const base = 0x102000 + 2 * 0x2000;
  assert.deepEqual(device.flash.slice(base, base + 64), file.slice(0, 64));
  assert.deepEqual(device.flash.slice(base + 0x1000, base + 0x1000 + 300), file.slice(64, 364));
  assert.deepEqual(device.flash.slice(base + 0x100, base + 0x100 + 200), file.slice(364));
  const writes = device.commands.filter(item => item.type === 0x0734);
  assert.equal(le(writes[0].data).getUint32(2, true), 0x1000);
  assert.equal(le(writes.at(-1).data).getUint32(2, true), 0);
  assert(writes.every(item => le(item.data).getUint16(6, true) <= 128));
  assert.equal(device.commands.at(-1).type, 0x0736);
  const apps = await connector.listApps();
  assert.equal(apps.length, 16);
  assert.equal(apps[2].name, "FoxHunt"); assert.equal(apps[2].status, 0); assert.equal(apps[0].status, 2);
  await connector.deleteApp(2, permit);
  assert.equal((await connector.listApps())[2].status, 2);
});
test("Apps Labs: firmware sin apps se identifica sin escribir", async () => {
  const device = new QuanshengDevice(); device.noApps = true;
  const connector = new R.QuanshengConnector(device); await connector.connect("UV-K1");
  await assert.rejects(connector.listApps(), /Labs/);
  assert(device.commands.every(item => [0x0514, 0x0730].includes(item.type)));
});
test("Apps Labs: exportar y mover conserva codigo/assets y borra origen solo tras verificar destino", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  const file = overlayApp({ assets: new Uint8Array(401).fill(19) });
  await connector.installApp(2, file, permit);
  assert.deepEqual(await connector.readApp(2), file);
  await assert.rejects(connector.moveApp(2, 4, permit, ""), /Confirma/);
  const before = device.flash.slice();
  device.commands = [];
  await connector.moveApp(2, 4, permit, "MOVER APP 3 A 5");
  assert.deepEqual(await connector.readApp(4), file);
  const apps = await connector.listApps();
  assert.equal(apps[2].status, 2);
  assert.equal(apps[4].status, 0);
  const erases = device.commands.filter(command => command.type === 0x0732);
  assert.deepEqual(erases.map(command => command.data[0]), [4, 2]);
  const sourceErase = device.commands.findIndex(command => command.type === 0x0732 && command.data[0] === 2);
  assert(device.commands.slice(0, sourceErase).some(command => command.type === 0x0736 && command.data[0] === 4));
  assert.deepEqual(device.flash.slice(0, 0x102000), before.slice(0, 0x102000));
  await connector.disconnect();
});
test("Apps Labs: mover rechaza destino ocupado sin borrados y fallo de copia conserva origen", async () => {
  for (const occupied of [true, false]) {
    const device = new QuanshengDevice();
    const connector = new R.QuanshengConnector(device);
    await connector.connect("UV-K5-V3");
    const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
    await connector.installApp(1, overlayApp(), permit);
    if (occupied) await connector.installApp(3, overlayApp({ name: "Second" }), permit);
    const origin = device.flash.slice(0x104000, 0x106000);
    device.commands = [];
    device.corruptAppWrite = !occupied;
    await assert.rejects(connector.moveApp(1, 3, permit, "MOVER APP 2 A 4"), occupied ? /vacio/ : /difiere/);
    assert.deepEqual(device.flash.slice(0x104000, 0x106000), origin);
    assert(!device.commands.some(command => command.type === 0x0732 && command.data[0] === 1));
    if (occupied) assert(!device.commands.some(command => command.type === 0x0732));
    await connector.disconnect();
  }
});
test("Apps Labs: borrado global exige confirmacion, limita huecos y verifica que todos quedan vacios", async () => {
  const device = new QuanshengDevice();
  device.appSlots = 48;
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  await connector.installApp(0, overlayApp(), permit);
  await connector.installApp(47, overlayApp(), permit);
  const protectedBytes = device.flash.slice(0, 0x102000);
  device.commands = [];
  await assert.rejects(connector.deleteAllApps({}, "BORRAR TODAS LAS APPS"), /respaldo/);
  await assert.rejects(connector.deleteAllApps(permit, ""), /Confirma/);
  assert(!device.commands.some(command => command.type === 0x0732));
  assert.deepEqual(await connector.deleteAllApps(permit, "BORRAR TODAS LAS APPS"), { deleted: 2 });
  assert.deepEqual(device.commands.filter(command => command.type === 0x0732).map(command => command.data[0]), [0, 47]);
  assert((await connector.listApps()).every(app => app.status === 2));
  assert.deepEqual(device.flash.slice(0, 0x102000), protectedBytes);
  await connector.disconnect();
});
test("Apps Labs: exportacion rechaza codigo corrupto sin mutar Flash", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  await connector.installApp(0, overlayApp(), permit);
  device.flash[0x103010] ^= 1;
  device.commands = [];
  await assert.rejects(connector.readApp(0), /CRC/);
  assert(device.commands.every(command => [0x0730, 0x0738].includes(command.type)));
  await connector.disconnect();
});
test("Apps Labs: ACK de borrado sin borrar no se presenta como exito global", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  await connector.installApp(0, overlayApp(), permit);
  const write = device.write.bind(device);
  device.write = async frame => {
    const command = R.decodeQuanshengPacket(frame);
    if (command.type === 0x0732) device.push(response(0x0733, Uint8Array.of(command.data[0], 0)));
    else await write(frame);
  };
  await assert.rejects(connector.deleteAllApps(permit, "BORRAR TODAS LAS APPS"), /Quedan apps/);
  assert.equal((await connector.listApps())[0].status, 0);
  await connector.disconnect();
});
test("Apps Labs: un ACK positivo no oculta una escritura corrupta ni confirma la cabecera", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const { permit } = await new R.BackupManager(new MemoryStore()).create(connector);
  device.commands = [];
  device.corruptAppWrite = true;
  await assert.rejects(connector.installApp(1, overlayApp(), permit), /difiere del archivo/);
  assert.equal(connector.connected, false);
  assert(!device.commands.some(item => item.type === 0x0734 && le(item.data).getUint32(2, true) === 0));
  assert(!device.commands.some(item => item.type === 0x0736));
});
function weekPasses(now, count) {
  return Array.from({ length: count }, (_, index) => ({ norad: 43017 + (index % 3), name: ["AO-91", "ISS (ZARYA)", "SAUDISAT 1C"][index % 3],
    start: now + (index + 1) * 5400000 + 123, maximum: now + (index + 1) * 5400000 + 300000, end: now + (index + 1) * 5400000 + 600400,
    elevation: 10 + (index % 80) + 0.4, azimuthStart: 359.6, azimuthEnd: 120.2, downlink: index % 2 ? 145800000 : 0 }));
}
test("pases SAT se graban por tramas de 4, se confirman y se releen con la sesion de identificacion", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  const now = Date.now();
  const passes = [{ ...weekPasses(now, 1)[0], start: now - 7200000, end: now - 6600000 }, ...weekPasses(now, 70)];
  const result = await connector.writeSatellitePasses(passes);
  assert.equal(result.format, "bricohams-radio-passes");
  assert.equal(result.passes.length, 64);
  assert.equal(device.passCount, 64);
  assert(Math.abs(Date.parse(result.radioClock) - now) < 5000);
  assert.equal(result.passes[0].name, "AO-91");
  assert.equal(result.passes[1].name, "ISS");
  assert.equal(result.passes[2].name, "SAUDISAT");
  assert.equal(result.passes[0].azimuthStart, 0);
  assert.equal(result.passes[1].downlink, 145800000);
  assert(result.passes.every((pass, index) => index === 0 || pass.start > result.passes[index - 1].start));
  const ops = device.commands.filter(command => command.type === 0x7b30).map(command => command.data[1]);
  assert.deepEqual(ops.slice(0, 18), [1, ...Array(16).fill(2), 3]);
  assert(device.commands.filter(command => command.type === 0x7b30)
    .every(command => le(command.data).getUint32(2, true) === connector.timestamp));
  assert.equal((await connector.readSatellitePasses()).passes.length, 64);
  await connector.clearSatellitePasses();
  assert.equal(device.passCount, 0);
  assert.deepEqual((await connector.readSatellitePasses()).passes, []);
  await connector.disconnect();
});
test("pases SAT: las lecturas no mueven el reloj de la radio y la sincronizacion es explicita", async () => {
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  await connector.writeSatellitePasses(weekPasses(Date.now(), 2));
  device.commands = [];
  await connector.readSatellitePasses();
  const reads = device.commands.filter(command => command.type === 0x7b30);
  assert(reads.length >= 2 && reads.every(command => le(command.data).getUint32(6, true) === 0));
  assert(reads.some(command => command.data[1] === 0) && reads.some(command => command.data[1] === 4));
  device.commands = [];
  const synced = await connector.syncSatelliteClock();
  const [sync] = device.commands.filter(command => command.type === 0x7b30);
  assert.equal(sync.data[1], 0);
  assert(Math.abs(le(sync.data).getUint32(6, true) - Date.now() / 1000) < 5);
  assert(Math.abs(Date.parse(synced.radioClock) - Date.now()) < 5000);
  await connector.disconnect();
});
test("pases SAT rechazan datos invalidos antes de enviar y no dan por buena una escritura perdida", async () => {
  const now = Date.now();
  const [pass] = weekPasses(now, 1);
  for (const patch of [{ norad: 0 }, { name: "ÑÑ" }, { end: pass.start + 7300000 }, { maximum: pass.end + 2000 },
    { downlink: 530000000 }, { elevation: NaN }])
    assert.throws(() => R.encodeSatellitePass({ ...pass, ...patch }));
  assert.throws(() => R.selectSatellitePasses([{ ...pass, end: now - 1 }], now), /futuros/);
  const bytes = R.encodeSatellitePass(pass);
  assert.equal(bytes.length, 32);
  assert.deepEqual(R.encodeSatellitePass(R.decodeSatellitePass(bytes)), bytes);
  for (const offset of [21, 26]) {
    const bad = bytes.slice(); bad[offset] = 1;
    assert.throws(() => R.decodeSatellitePass(bad), /no valido/);
  }
  const device = new QuanshengDevice();
  const connector = new R.QuanshengConnector(device);
  await connector.connect("UV-K5-V3");
  device.passIgnoreWrite = true;
  await assert.rejects(connector.writeSatellitePasses(weekPasses(now, 3)), /Verificacion de Flash/);
  assert.equal(device.passCount, 0);
  await connector.disconnect().catch(() => {});
  const stale = new QuanshengDevice();
  const other = new R.QuanshengConnector(stale);
  await other.connect("UV-K5-V3");
  other.timestamp ^= 1;
  await assert.rejects(other.writeSatellitePasses(weekPasses(now, 1)), /Sesion no autorizada/);
  assert.equal(stale.passCount ?? 0, 0);
});
