"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const R = require("../radio-core.js");
require("../transports.js");
require("../quansheng-connector.js");
require("../custom-firmware-ui.js");
const root = path.join(__dirname, "..");
const appBuilds = [
  ["SystemInfo", "aec8dce24c5b216844f09730141556bca2bc072cdf0313097b64cf38fe1fc38a"],
  ["BroadcastFM", "634344cae2abad79f8a923cfe610a68327f4c9fa17f6300a339770f627320943"],
  ["Cube3D", "2360a1dc25580c361af00f6b1f03dabf5f097a1f8401f48323e2ba4f0f899889"],
  ["Tetris", "d0392f7559fa5f4909901b80b7bd6f35592f1ffef0592d392d54f6a87a91b9f0"],
  ["Breakout", "3f28a7d6535c38386dbcaa3e7aece5db0d43790dce23dc8831cb73211d7ec299"],
  ["Minesweeper", "4858c5e48a6fb7a16f9382fda4527fc52f33d62a87c305dde38368c609f2d1c1"]
];
async function publishApps() {
  const entries = [];
  const files = [];
  for (const [id, sha256] of appBuilds) {
    const bytes = new Uint8Array(await fs.readFile(path.join(root, "firmware", "Fusion61", "archive", "apps", "v6.1.0", `${id}.app`)));
    R.assert(await R.sha256(bytes) === sha256, `App distinta de la fijada: ${id}.`);
    const { header } = R.parseQuanshengApp(bytes);
    files.push([`${id}.app`, bytes]);
    entries.push({ id, path: `precompiled/apps/${id}.app`, size: bytes.length, sha256,
      name: header.name, version: header.appVersion, abi: header.abi, apiMin: header.apiMin,
      firmwareRelease: "v6.1.0", hardwareBootTested: false, license: "Apache-2.0",
      source: `https://github.com/armel/uv-k1-k5v3-firmware-custom/blob/f556a96e73c3e423a00cf473aeb37f827cac05a5/archive/apps/v6.1.0/${id}.app` });
  }
  const output = path.join(root, "precompiled", "apps");
  await fs.mkdir(output, { recursive: true });
  for (const [name, bytes] of files) await fs.writeFile(path.join(output, name), bytes);
  await fs.writeFile(path.join(output, "catalog.json"), JSON.stringify({
    format: "bricohams-precompiled-apps", version: 1, entries
  }, null, 2) + "\n");
  console.log(`Catalogo apps publicado: ${entries.length} apps con SHA-256 y FAP1 verificados.`);
}
// v0.11.1: CI ci-20261220 (Arm GNU 13.3.rel1) on F4HWN v6.3.0; beta until a radio boot test.
const builds = [
  ["bricohams-ardf", "ardf", "BH ARDF", "69a87e80ba272315eac3e6d5d3959029519bd7292b55777d5341cbae6839182f",
    "local-20261227", "v0.13.3"],
  ["bricohams-satellite", "satellite", "BH Satellite", "8645b5a6a6876f4febca249248447c02e3d729d36ada631b66db2931676ff110",
    "local-20261227", "v0.13.3"],
  ["bricohams-spectrum", "spectrum", "BH Spectrum", "3485e3da45512a034bd826cd9a495cd9bf34711b7aba62b1c8e115ea4e39fa01",
    "local-20261227", "v0.13.3"],
  ["bricohams-labs", "labs", "BH Labs", "8c653c6b05c04b81f7f33c8ac954731eff0c81d748d672330df7c55d861f6be1"],
  ["bricohams-fusion", "fusion", "BH Fusion", "a5562c5c03cbaad15227af5ba0b9b5c0f4ad54e76989eb4b4600fd691faf8056"],
  ["f4hwn-fusion", "f4hwn-fusion", "BH F4 Fusion", "7aa56ce525a7f005b14d370c3fccd17050167ddab1c8b9bcf8187e9c83589a44"],
  ["f4hwn-fieldops", "f4hwn-fieldops", "BH F4 FieldOps", "2815d0c68c5fec9f8a137f669afd5e7a5beb47de45bc53c254e6f4fef021e1d4"],
  ["f4hwn-labs", "f4hwn-labs", "BH F4 Labs", "03c09a0c236b38a69e39c6f4a25cf1888012e5f90351d9b00453cbe6d187e0c7"],
  ["f4hwn-transfer", "f4hwn-transfer", "BH F4 Transfer", "8a044ed2de4d166ee319eb27234e3d99c76ee8079a2ff7444d28292b0b03a082"]
];
async function publish() {
  const entries = [];
  const files = [];
  for (const [id, folder, edition, expected, batch = "ci-20261220", distribution = "v0.11.1"] of builds) {
    const directory = path.join(root, "firmware-builds", batch, folder, "artifacts");
    const artifacts = await Promise.all((await fs.readdir(directory)).map(async name =>
      ({ name, bytes: new Uint8Array(await fs.readFile(path.join(directory, name))) })));
    const checked = await R.verifyCustomBuild(artifacts);
    R.assert(checked.firmware.sha256 === expected, `Imagen distinta de la fijada: ${id}.`);
    R.assert(checked.info.backupReadIntegration?.physicalRead === true &&
      checked.info.backupReadIntegration?.crc === true &&
      checked.info.backupReadIntegration?.persistentWritesAdded === false,
      `Integracion de respaldo de solo lectura ausente: ${id}.`);
    R.assert(checked.info.fastRetuneIntegration?.audioPathKeptOnFrequencyStep === true,
      `Integracion de retune rapido ausente: ${id}.`);
    R.inspectQuanshengSlotImage(checked.firmware.bytes);
    const name = `${id}.bin`;
    files.push([name, checked.firmware.bytes]);
    entries.push({
      id, name, edition, publisher: "Bricohams", version: "v6.3.0",
      distributionVersion: distribution,
      size: checked.firmware.bytes.length, sha256: expected, path: `precompiled/${name}`,
      targets: ["UV-K1", "UV-K5-V3"], stability: "beta", hardwareBootTested: false,
      license: "GPL-3.0-or-later AND Apache-2.0",
      source: "https://github.com/Brico-Hams/Radio-Web-install",
      upstream: checked.info.upstream, build: checked.info
    });
  }
  const notices = path.join(root, "firmware-builds", "ci-20261220", "ardf", "artifacts");
  files.push(["LICENSE.txt", await fs.readFile(path.join(root, "LICENSE"))],
    ["APACHE-2.0.txt", await fs.readFile(path.join(notices, "LICENSE"))],
    ["NOTICE.txt", await fs.readFile(path.join(notices, "NOTICE"))],
    ["BRICOHAMS-NOTICE.txt", await fs.readFile(path.join(notices, "MODULE-NOTICE.txt"))]);
  const output = path.join(root, "precompiled");
  await fs.mkdir(output, { recursive: true });
  for (const [name, bytes] of files) await fs.writeFile(path.join(output, name), bytes);
  await fs.writeFile(path.join(output, "catalog.json"), JSON.stringify({
    format: "bricohams-precompiled-catalog", version: 1, license: "GPL-3.0-or-later",
    licensePath: "precompiled/LICENSE.txt", entries
  }, null, 2) + "\n");
  console.log(`Catalogo publicado: ${entries.length} imagenes con SHA-256 verificado.`);
  return entries;
}
if (require.main === module) (process.argv.includes("--apps-only") ? publishApps() : publish()).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
module.exports = { publish, publishApps };
