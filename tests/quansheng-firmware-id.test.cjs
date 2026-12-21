const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../radio-core.js");
require("../transports.js");
const Q = require("../quansheng-firmware-id.js");
require("../quansheng-connector.js");

// Texts are the ones each project builds into Version[] (checked in their sources on 2026-12-21, see the module header).
test("cada texto de version publicado se asigna a su familia", () => {
  const cases = [
    ["EGZUMER v0.22", ["egzumer"], ["dp32g030"]],
    ["EGZUMER 0_32_21q", ["quansheng-dock"], ["dp32g030"]],
    ["OEFW-6f8afac", ["dualtachyon"], ["dp32g030"]],
    ["1o11-5bdbf3f", ["oneofeleven"], ["dp32g030"]],
    ["OSFW-34abc0f", ["fagci"], ["dp32g030"]],
    ["R3b0rn", ["fagci-reborn"], ["dp32g030"]],
    ["LOSEHU133EK", ["losehu"], ["dp32g030"]],
    [" CEC_0.3V", ["kd8cec"], ["dp32g030"]],
    ["NUNU v.20.5", ["nunu"], ["dp32g030"]],
    ["MCFW-f6489bb", ["matoz-mcfw"], ["dp32g030"]],
    ["TA1JS v1.3", ["ta1js"], ["dp32g030"]],
    ["VUURWERK v1.5.1", ["vuurwerk"], ["dp32g030"]],
    ["SCOUT dev", ["ardf"], ["dp32g030", "py32f030", "py32f071"]],
    ["GOGUFW v5.1.0", ["gogufw"], ["py32f071"]],
    ["N7SIX v7.6.13", ["n7six-apex"], ["py32f071"]]
  ];
  for (const [text, families, platforms] of cases) {
    const result = Q.classifyVersionString(text + "\0\0\0");
    assert.deepEqual(result.candidates, families, text);
    assert.deepEqual(result.platforms.sort(), platforms.sort(), text);
    assert.equal(result.generationProven, false, text);
  }
});

test("F4HWN v4.3 es ambiguo entre V1, V2 y V3/K1: nunca decide la generacion", () => {
  const result = Q.classifyVersionString("F4HWN v4.3");
  assert.ok(["f4hwn-v1", "f4hwn-muzkr", "f4hwn-v3", "joaquimorg"].every(id => result.candidates.includes(id)));
  assert.deepEqual(result.platforms.sort(), ["dp32g030", "py32f030", "py32f071"]);
  assert.equal(result.unique, false);
  const resolution = Q.resolveGeneration({ firmware: "F4HWN v4.3" });
  assert.equal(resolution.platform, null);
  assert.deepEqual(Q.offerableFamilies(resolution), []);
});

test("F4HWN v7 identifica plataforma PY32F071 pero no separa Fusion, Service ni RxJa", () => {
  const result = Q.classifyVersionString("F4HWN v7.0.0");
  assert.deepEqual(result.candidates.sort(), ["f4hwn-v3", "uvk1-japanese"]);
  assert.deepEqual(result.platforms, ["py32f071"]);
  const v6 = Q.classifyVersionString("F4HWN v6.3.0");
  assert.ok(v6.candidates.includes("bricohams-fusion") && v6.candidates.includes("f4hwn-v3"));
});

test("OEM: la version numerica da una pista, no autoriza", () => {
  const v2 = Q.classifyVersionString("1.02.01");
  assert.deepEqual(v2.candidates, ["oem"]);
  assert.deepEqual(v2.platforms, ["py32f030"]);
  assert.equal(v2.unique, false);
  assert.match(v2.oemHint, /V2/);
  assert.deepEqual(Q.classifyVersionString("7.00.11").platforms, ["py32f071"]);
});

test("texto vacio o desconocido no produce candidatos", () => {
  assert.deepEqual(Q.classifyVersionString("\0\0").candidates, []);
  assert.match(Q.classifyVersionString("ZZTOP 1").summary, /no reconocido/);
});

test("bootloader: solo los valores PY32F071 documentados confirman la generacion", () => {
  assert.deepEqual([Q.generationFromBootloader("7.00.07").generation, Q.generationFromBootloader("7.02.02").generation,
    Q.generationFromBootloader("7.03.01\0").generation], ["v3", "k1", "k1"]);
  const other = Q.generationFromBootloader("2.00.06");
  assert.equal(other.proven, false);
  assert.equal(other.generation, null);
});

test("resolucion: el bootloader manda y una contradiccion bloquea", () => {
  const ok = Q.resolveGeneration({ bootloader: "7.00.07", firmware: "F4HWN v7.0.0" });
  assert.equal(ok.confirmed, true);
  assert.equal(ok.platform, "py32f071");
  const contradiction = Q.resolveGeneration({ bootloader: "7.00.07", declared: "v1" });
  assert.equal(contradiction.blocked, true);
  assert.deepEqual(Q.offerableFamilies(contradiction), []);
  const fwContradiction = Q.resolveGeneration({ declared: "v3", firmware: "EGZUMER v0.22" });
  assert.equal(fwContradiction.blocked, true);
  assert.equal(Q.resolveGeneration({ declared: "v9" }).blocked, true);
});

test("oferta: nunca cruza plataformas y no ofrece nada sin MCU confirmado o declarado", () => {
  const unknown = Q.resolveGeneration({ firmware: "EGZUMER v0.22" });
  assert.equal(unknown.platform, "dp32g030");
  assert.equal(unknown.confirmed, false);
  assert.deepEqual(Q.offerableFamilies(unknown), [], "inferido del firmware: sin oferta");
  assert.equal(Q.checkImagePlatform("dp32g030", unknown).allowed, false);

  const v2 = Q.resolveGeneration({ declared: "v2" });
  const offer = Q.offerableFamilies(v2);
  assert.ok(offer.includes("f4hwn-muzkr"));
  for (const id of offer) assert.ok(Q.familyById(id).platforms.includes("py32f030"), id);
  assert.ok(!offer.includes("f4hwn-v1") && !offer.includes("f4hwn-v3") && !offer.includes("egzumer"));

  const v3 = Q.resolveGeneration({ bootloader: "7.00.07" });
  assert.equal(Q.checkImagePlatform("py32f071", v3).allowed, true);
  assert.equal(Q.checkImagePlatform("dp32g030", v3).allowed, false);
  assert.equal(Q.checkImagePlatform("py32f030", v3).allowed, false);
  assert.equal(Q.checkImagePlatform("py32f030", Q.resolveGeneration({ declared: "v1" })).allowed, false);
  assert.equal(Q.checkImagePlatform("arm", v3).allowed, false);
  // Every family declares only known platforms, and every V3/K1 offer stays on PY32F071.
  for (const family of Q.FAMILIES) for (const p of family.platforms) assert.ok(Q.PLATFORMS[p], family.id);
  for (const id of Q.offerableFamilies(v3)) assert.ok(Q.familyById(id).platforms.includes("py32f071"));
});

test("las funciones son anunciadas y usan solo claves y estados conocidos", () => {
  for (const family of Q.FAMILIES) {
    for (const [key, status] of Object.entries(family.features)) {
      assert.ok(Q.FEATURES.includes(key), `${family.id}: ${key}`);
      assert.ok(Object.values(Q.STATUS).includes(status), `${family.id}: ${status}`);
    }
    assert.ok(family.license, family.id);
  }
});

// Simulated radio: answers the CPS hello with a given version string and records every command.
const le = data => new DataView(data.buffer, data.byteOffset, data.byteLength);
const key = [0x16, 0x6c, 0x14, 0xe6, 0x2e, 0x91, 0x0d, 0x40, 0x21, 0x35, 0xd5, 0x40, 0x13, 0x03, 0xe9, 0x80];
function response(type, data) {
  const body = new Uint8Array(4 + data.length + 2);
  le(body).setUint16(0, type, true);
  le(body).setUint16(2, data.length, true);
  body.set(data, 4);
  le(body).setUint16(body.length - 2, 0xffff, true);
  const packet = new Uint8Array(body.length + 6);
  packet.set([0xab, 0xcd, (body.length - 2) & 255, (body.length - 2) >> 8]);
  packet.set(body.map((byte, i) => byte ^ key[i % 16]), 4);
  packet.set([0xdc, 0xba], packet.length - 2);
  return packet;
}
class HelloRadio extends R.BufferedTransport {
  constructor(version) { super(); this.version = version; this.commands = []; }
  async open() { this.opened = true; }
  async close() { this.opened = false; }
  async write(frame) {
    const { type } = R.decodeQuanshengPacket(frame);
    this.commands.push(type);
    if (type === 0x0514) {
      const data = new Uint8Array(36);
      data.set(new TextEncoder().encode(this.version));
      this.push(response(0x0515, data));
    }
  }
}

test("el conector explica el firmware detectado y solo envia el hello", async () => {
  const transport = new HelloRadio("EGZUMER v0.22");
  const connector = new R.QuanshengConnector(transport);
  await assert.rejects(connector.connect("UV-K5-V3"), error => {
    assert.match(error.message, /Egzumer/);
    assert.match(error.message, /no existe para PY32F071/);
    assert.match(error.message, /No se ha escrito nada/);
    return true;
  });
  assert.deepEqual(transport.commands, [0x0514]);
  assert.deepEqual(connector.firmwareId.candidates, ["egzumer"]);
});

test("el conector conserva los candidatos de F4HWN v6+", async () => {
  const transport = new HelloRadio("F4HWN v6.3.0");
  const connector = new R.QuanshengConnector(transport);
  const info = await connector.connect("UV-K1");
  assert.ok(info.firmwareCandidates.includes("f4hwn-v3"));
  assert.deepEqual(transport.commands, [0x0514]);
});
