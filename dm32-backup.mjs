export const DM32_FLASH = Object.freeze({ program: 0x100000, data: 0x1000000 });
const PAGE = 0x1000;
const FACTORY_END = 0x0c9000;

export async function sha256(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function verifyDumpPair(kind, first, second, programBytes = DM32_FLASH.program) {
  if (!Object.hasOwn(DM32_FLASH, kind)) throw new Error("Tipo de flash desconocido.");
  if (![0x100000, 0x200000].includes(programBytes)) throw new Error("Capacidad de programa no admitida.");
  const length = kind === "program" ? programBytes : DM32_FLASH.data;
  if (first.length !== length || second.length !== length) {
    throw new Error(`La flash requiere dos lecturas de ${length.toLocaleString("es-ES")} bytes.`);
  }
  let nonuniform = false;
  for (let i = 0; i < length; i++) {
    if (first[i] !== second[i]) throw new Error(`Las lecturas difieren en 0x${i.toString(16)}.`);
    nonuniform ||= first[i] !== first[0];
  }
  if (!nonuniform) throw new Error("El volcado es uniforme y se rechaza.");
  return { bytes: length, sha256: await sha256(first) };
}

export async function calibrationCandidate(data) {
  if (data.length !== DM32_FLASH.data) throw new Error("Hace falta la flash de datos completa.");
  const candidates = [];
  for (let offset = PAGE; offset < FACTORY_END; offset += PAGE) {
    if (data[offset + PAGE - 1] === 2) candidates.push(offset);
  }
  if (candidates.length !== 1) {
    return { candidates, page: null };
  }
  const offset = candidates[0];
  const page = data.slice(offset, offset + PAGE);
  if (!page.subarray(0, -1).some(value => value !== page[0])) return { candidates, page: null };
  return { candidates, offset, page, sha256: await sha256(page) };
}
