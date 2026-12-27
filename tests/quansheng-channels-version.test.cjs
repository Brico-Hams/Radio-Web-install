const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../radio-core.js");
require("../transports.js");
require("../backup-store.js");
require("../quansheng-connector.js");
require("../quansheng-channels.js");

// Same records in every version: only the text at 0xA160 changes (F4HWN tags v6.1.0, v7.0.0 and v8.0.0 compared).
function image(version) {
  const bytes = new Uint8Array(0xa180).fill(255);
  const view = new DataView(bytes.buffer);
  for (let index = 0; index < 1024; index++) {
    view.setUint16(0x8000 + index * 2, 7, true);
    bytes.fill(0, 0x4000 + index * 16, 0x4010 + index * 16);
  }
  bytes.fill(0, 0xa160, 0xa170);
  bytes.set(new TextEncoder().encode(version), 0xa160);
  return bytes;
}
const channel = { name: "REPE", rx: "145.60000", tx: "145.00000", mode: 0 };

test("los canales v7 y v8 se leen y editan como los v6; otras versiones se rechazan", () => {
  for (const version of ["v6.1.0", "v7.0.0", "v8.0.0", "v8.1.2"]) {
    const { image: result } = R.appendQuanshengChannels(image(version), [channel], 0);
    assert.deepEqual(R.readQuanshengChannels(result).map(item => [item.name, item.rx, item.tx, item.rxOnly]),
      [["REPE", "145.60000", "145.00000", true]], version);
  }
  for (const version of ["v5.9.0", "v9.0.0", "v10.0.0", "v80.0.0", "v8.0", "v8.0.0-dev", ""]) {
    assert.throws(() => R.readQuanshengChannels(image(version)), /version F4HWN/, version);
  }
});

test("el conector lee la configuracion en v6, v7 y v8 y no pide nada en versiones desconocidas", async () => {
  for (const [firmware, supported] of [["F4HWN v6.1.0", true], ["F4HWN v7.0.0", true], ["F4HWN v8.0.0", true],
    ["F4HWN v9.0.0", false], ["F4HWN v80.0.0", false]]) {
    const source = image("v8.0.0");
    const connector = new R.QuanshengConnector(new R.BufferedTransport());
    connector.info = { firmware };
    connector.timestamp = 1;
    let requests = 0;
    connector.exchange = async (type, request) => {
      requests++;
      const offset = new DataView(request.buffer).getUint16(0, true);
      const reply = new Uint8Array(4 + request[2]);
      reply.set(request.subarray(0, 4));
      reply.set(source.subarray(offset, offset + request[2]), 4);
      return reply;
    };
    if (supported) assert.deepEqual(await connector.readConfigurationRaw(), source, firmware);
    else {
      await assert.rejects(connector.readConfigurationRaw(), /v6, v7 y v8/, firmware);
      assert.equal(requests, 0);
    }
  }
});
