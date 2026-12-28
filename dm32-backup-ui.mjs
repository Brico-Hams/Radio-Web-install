import { DM32_FLASH, verifyDumpPair, calibrationCandidate } from "./dm32-backup.mjs";

const results = document.querySelector("#results");
const verify = document.querySelector("#verify");
const compare = document.querySelector("#compare");
const records = new Map();

function download(name, contents, type) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function pair(kind, size) {
  const files = [1, 2].map(n => document.querySelector(`#${kind}${n}`).files[0]);
  if (files.some(file => !file || file.size !== size)) {
    throw new Error(`Selecciona dos lecturas de ${size} bytes para ${kind === "program" ? "programa" : "datos"}.`);
  }
  return Promise.all(files.map(async file => new Uint8Array(await file.arrayBuffer())));
}

verify.addEventListener("click", async () => {
  const stage = document.querySelector("#stage").value;
  records.delete(stage);
  document.querySelector("#comparison").textContent = "";
  verify.disabled = compare.disabled = true;
  results.textContent = "Comprobando las lecturas en este navegador…";
  try {
    const programBytes = Number(document.querySelector("#program-size").value);
    const program = await verifyDumpPair("program", ...await pair("program", programBytes), programBytes);
    const dataPair = await pair("data", DM32_FLASH.data);
    const data = await verifyDumpPair("data", ...dataPair);
    const cal = await calibrationCandidate(dataPair[0]);
    const address = cal.page ? `0x${cal.offset.toString(16)}` : null;
    const manifest = {
      model: "Baofeng DM-32UV", stage, program, data,
      calibrationCandidate: cal.page ? { address, bytes: cal.page.length, sha256: cal.sha256 } : null,
    };
    records.set(stage, manifest);
    results.textContent = `Lecturas coincidentes · ${stage}\nPrograma SHA-256: ${program.sha256}\nDatos SHA-256: ${data.sha256}\n` +
      (address ? `Página candidata de calibración: ${address}\nSHA-256: ${cal.sha256}` :
        `Calibración sin identificar de forma inequívoca · coincidencias del marcador: ${cal.candidates.length}.`);
    const save = document.createElement("button");
    save.type = "button";
    save.textContent = "Descargar informe SHA-256";
    save.addEventListener("click", () => download(`DM32-${stage}-backup.json`, JSON.stringify(manifest, null, 2), "application/json"));
    results.append(document.createElement("br"), save);
    if (cal.page) {
      const extract = document.createElement("button");
      extract.type = "button";
      extract.textContent = "Descargar página candidata";
      extract.addEventListener("click", () => download(`DM32-${stage}-cal-${address}.bin`, cal.page, "application/octet-stream"));
      results.append(document.createElement("br"), extract);
    }
  } catch (error) {
    results.textContent = error.message;
  } finally {
    verify.disabled = false;
    compare.disabled = !(records.get("fabrica")?.calibrationCandidate && records.get("bricohams")?.calibrationCandidate);
  }
});

compare.addEventListener("click", () => {
  const factory = records.get("fabrica").calibrationCandidate;
  const brico = records.get("bricohams").calibrationCandidate;
  document.querySelector("#comparison").textContent =
    factory.address === brico.address && factory.sha256 === brico.sha256
      ? "La página candidata tiene la misma dirección y SHA-256 en las dos copias."
      : "La dirección o el SHA-256 de la página candidata difieren.";
});
