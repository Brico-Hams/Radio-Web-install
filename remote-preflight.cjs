"use strict";
// Per-radio preflight (docs/superpowers/specs/2026-12-16-radio-preflight-design.md). Pure: the steps, the limits, the
// verdict of each transmission and the report. Every radio action goes through the `io` the central injects, which uses
// the same TX path as a remote operator; nothing here opens a port or keys a radio.
const crypto = require("node:crypto");
const { version } = require("./package.json");

const MODES = Object.freeze(["voice", "cw", "ft8", "ft4"]);
const LIMITS = Object.freeze({ swrDefault: 2.0, swrMin: 1.5, swrMax: 3.0, voiceMs: 5000, cwMs: 10000, rxConfirmMs: 2000, history: 20 });
const RUN_KEYS = Object.freeze(["radioId", "freqHz", "powerLimitW", "swrLimit", "modes", "callsign", "ownerPresent", "dummyLoad"]);
// FT8/FT4 only encode standard messages: the test sends "DE <owner's callsign>", so it is needed when a digital mode is tested.
const CALLSIGN = /^[A-Z0-9]{1,3}[0-9][A-Z0-9]{0,4}(?:\/[A-Z0-9]{1,4})?$/;

class PreflightError extends Error {
  constructor(code, message = code) { super(message); this.code = code; }
}

// The run as the owner asked for it, or PreflightError("RUN_INVALID"). Both marks are per run and never stored as defaults.
function validateRun(body, { bandsOf, supported }) {
  const fail = message => { throw new PreflightError("RUN_INVALID", message); };
  if (!body || typeof body !== "object" || Array.isArray(body)) fail("Petición no válida.");
  const keys = Object.keys(body);
  if (keys.length !== RUN_KEYS.length || !RUN_KEYS.every(key => keys.includes(key))) fail("Petición no válida.");
  const { radioId, freqHz, powerLimitW, swrLimit, modes, callsign, ownerPresent, dummyLoad } = body;
  if (ownerPresent !== true || dummyLoad !== true) fail("Faltan las declaraciones del titular (presente y carga ficticia).");
  if (typeof radioId !== "string" || !radioId) fail("Radio no válida.");
  if (!Number.isSafeInteger(freqHz) || freqHz <= 0 || !bandsOf(freqHz)) fail("Frecuencia fuera de las bandas permitidas. Escríbela en kHz y sin punto de miles, por ejemplo 14200.");
  if (typeof powerLimitW !== "number" || !Number.isFinite(powerLimitW) || powerLimitW <= 0 || powerLimitW > 10_000) fail("Límite de potencia no válido.");
  if (typeof swrLimit !== "number" || !(swrLimit >= LIMITS.swrMin && swrLimit <= LIMITS.swrMax)) fail("Límite de ROE no válido (1,5 a 3,0).");
  if (!Array.isArray(modes) || modes.length === 0 || new Set(modes).size !== modes.length ||
      modes.some(mode => !MODES.includes(mode) || !supported.includes(mode))) fail("Marca al menos un modo que admita esta radio.");
  const call = typeof callsign === "string" ? callsign.trim().toUpperCase() : null;
  if (call === null || (call !== "" && !CALLSIGN.test(call))) fail("Indicativo no válido.");
  if (!call && modes.some(mode => mode === "ft8" || mode === "ft4")) fail("FT8/FT4 necesitan el indicativo del titular.");
  return { radioId, freqHz, band: bandsOf(freqHz), powerLimitW, swrLimit, modes: MODES.filter(mode => modes.includes(mode)), callsign: call, ownerPresent, dummyLoad };
}

const maxOf = (samples, key) => samples.reduce((max, sample) => (Number.isFinite(sample?.[key]) && (max === null || sample[key] > max) ? sample[key] : max), null);

// A radio without power or SWR meters is not a failure: the value is reported as unknown.
// With a known SWR meter (`swrMeter`), a finished transmission (`final`) without one reading was not protected: it fails.
function evaluateTxSamples(samples, { powerLimitW, swrLimit }, { swrMeter = false, final = false } = {}) {
  const result = { status: "ok", reason: null, maxPowerW: maxOf(samples, "powerW"), maxSwr: maxOf(samples, "swr"), maxAlc: maxOf(samples, "alc") };
  for (const sample of samples) {
    if (Number.isFinite(sample?.powerW) && sample.powerW > powerLimitW) return { ...result, status: "fail", reason: `Potencia ${sample.powerW} W por encima del límite de ${powerLimitW} W.` };
    if (sample?.swr === Infinity) return { ...result, status: "fail", reason: "ROE fuera de escala (infinita)." };
    if (Number.isFinite(sample?.swr) && sample.swr > swrLimit) return { ...result, status: "fail", reason: `ROE ${sample.swr}${Number.isFinite(sample.powerW) ? ` con ${sample.powerW} W` : ""} por encima del límite de ${swrLimit}.` };
  }
  if (swrMeter && final && !samples.some(sample => Number.isFinite(sample?.swr))) {
    return { ...result, status: "fail", reason: "No se pudo leer la ROE durante la transmisión: la protección iba a ciegas." };
  }
  return result;
}

const isoId = ms => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z").replace(/:/g, "-");

async function runPreflight(io, run, { signal } = {}) {
  const startedMs = io.now();
  const report = {
    id: isoId(startedMs), radioId: run.radioId, startedAt: new Date(startedMs).toISOString(), endedAt: null, version,
    profile: null, model: null, firmware: null, run, outcome: "complete", steps: []
  };
  const aborted = () => signal?.aborted === true;
  const step = (id, status, values = {}, reason = null) => { report.steps.push({ id, status, values, reason }); return status; };
  let previous = null;
  try {
    if (aborted()) throw new PreflightError("CANCELLED");
    const identity = await io.identify();
    report.profile = identity.profile ?? null;
    report.model = identity.model ?? null;
    report.firmware = identity.firmware ?? null;
    step("identify", "ok", { model: report.model, firmware: report.firmware });

    const before = await io.readRx({ settle: true });
    previous = { freqHz: before.freqHz, mode: before.mode };
    await io.setFreq(run.freqHz);
    const rx = await io.readRx();
    step("rx-freq", rx.freqHz === run.freqHz ? "ok" : "fail", { freqHz: rx.freqHz, mode: rx.mode, smeter: rx.smeter ?? null },
      rx.freqHz === run.freqHz ? null : "La frecuencia leída no coincide con la pedida.");

    const audio = await io.rxAudio(2000);
    if (!audio.configured) step("rx-audio", "n/a", {}, "Sin audio de RX configurado.");
    else step("rx-audio", audio.packets > 0 ? "ok" : "fail", { packets: audio.packets }, audio.packets > 0 ? null : "No llega audio de RX.");

    // Real reads of the radio's menu values (a sample, see the io). A broken menu path does not stop the TX tests.
    const menu = await io.menuRead();
    if (!menu || !menu.listed) step("menu", "n/a", {}, "Sin menú legible.");
    else if (menu.read === 0 && menu.failed > 0) step("menu", "fail", menu, "No se pudo leer ningún ajuste del menú.");
    else step("menu", "ok", menu);

    // One real menu write: change a receive-class setting, read it back and put the old value back. Passing it is what
    // enables remote menu writes on this radio (remote-preflight-store.cjs menuWrite). A failure does not stop TX.
    const write = io.menuWrite ? await io.menuWrite() : null;
    if (!write) step("menu-write", "n/a", {}, "Sin ajuste de menú escribible de forma segura.");
    else if (!write.written) step("menu-write", "fail", write, `No se pudo escribir el ajuste: ${String(write.error ?? "sin respuesta").slice(0, 120)}`);
    else if (!write.restored) step("menu-write", "fail", write, "El ajuste se escribió pero no se pudo restaurar el valor anterior: revísalo en la radio.");
    else step("menu-write", "ok", write);

    let stopTx = report.steps.some(entry => entry.status === "fail" && entry.id !== "menu" && entry.id !== "menu-write");
    for (const mode of run.modes) {
      if (aborted()) throw new PreflightError("CANCELLED");
      if (stopTx) { step(`tx-${mode}`, "skipped", {}, "Detenido por un fallo anterior."); continue; }
      const samples = [];
      const result = await io.transmit(mode, {
        signal,
        onSample(sample) {
          samples.push(sample);
          return evaluateTxSamples([sample], run).status === "ok" && !aborted();
        }
      });
      const verdict = evaluateTxSamples(samples, run, { swrMeter: identity.swrMeter === true, final: result.keyed === true });
      const values = { maxPowerW: verdict.maxPowerW, maxSwr: verdict.maxSwr, maxAlc: verdict.maxAlc, rxConfirmedMs: result.rxConfirmedMs ?? null };
      // W/SWR of every sample (one each 500 ms): an SWR read with 0 W says nothing about the antenna.
      const trace = samples.filter(sample => sample.powerW !== null || sample.swr !== null).slice(0, 40).map(sample => `${sample.powerW ?? "-"}/${sample.swr ?? "-"}`).join(" ");
      if (trace) values.trace = trace;
      let reason = verdict.reason;
      if (!reason && !result.keyed) reason = result.error ? `TX rechazada: ${result.error}` : "La radio no entró en TX.";
      if (!reason && result.swrTrip) reason = "La protección de la estación cortó la transmisión por ROE alta.";
      // A radio that is keyed but gives nothing (its own SWR lock, a microphone chosen as the source) has not passed. CW has gaps.
      if (!reason && mode !== "cw" && verdict.maxPowerW === 0) reason = `La radio no entregó potencia (0 W). ${mode === "voice" ? "Comprueba que use el sonido del USB y no el micrófono, y que no esté bloqueada por ROE." : "Comprueba que no esté bloqueada por ROE y que su tarjeta de sonido no esté silenciada ni con el volumen bajo en el PC."}`;
      if (!reason && result.cut) reason = "La transmisión terminó antes de tiempo.";
      if (!reason && !result.released) reason = "El PTT no se soltó.";
      if (!reason && !(result.rxConfirmedMs <= LIMITS.rxConfirmMs)) reason = "RX no confirmada en 2 s.";
      if (step(`tx-${mode}`, reason ? "fail" : "ok", values, reason) === "fail") stopTx = true;
      if (aborted()) throw new PreflightError("CANCELLED");
    }
  } catch (error) {
    report.outcome = aborted() || error?.code === "CANCELLED" ? "cancelled" : "interrupted";
    if (report.outcome === "interrupted") report.error = String(error?.message ?? error).slice(0, 200);
  } finally {
    try {
      if (previous) await io.restore(previous);
      step("restore", previous ? "ok" : "n/a", {}, previous && !previous.mode ? "El modo anterior no se conocía: compruébalo en la radio." : null);
    } catch {
      step("restore", "fail", {}, "No se pudo volver a la frecuencia y el modo anteriores.");
    }
    await io.release().catch(() => {});
  }
  if (report.outcome === "complete" && report.steps.some(entry => entry.status === "fail")) report.outcome = "failed";
  report.endedAt = new Date(io.now()).toISOString();
  return report;
}

function toMarkdown(report) {
  const run = report.run || {};
  const lines = [
    `# Preflight ${report.radioId}`, "",
    `- Resultado: **${report.outcome}**`,
    `- Inicio: ${report.startedAt} · Fin: ${report.endedAt}`,
    `- Software: ${report.version} · Radio: ${report.model ?? "?"}${report.firmware ? ` (firmware ${report.firmware})` : ""}`,
    `- Frecuencia: ${run.freqHz} Hz (${run.band ?? "?"}) · Límite: ${run.powerLimitW} W · ROE máx.: ${run.swrLimit}`,
    `- Modos: ${(run.modes || []).join(", ")} · Titular presente: ${run.ownerPresent ? "sí" : "no"} · Carga ficticia: ${run.dummyLoad ? "sí" : "no"}`,
    ...(run.callsign ? [`- Indicativo: ${run.callsign}`] : []),
    "", "| Paso | Estado | Valores | Motivo |", "|---|---|---|---|"
  ];
  const cell = value => String(value ?? "").replace(/[|\r\n]/g, " ");
  for (const entry of report.steps) {
    const values = Object.entries(entry.values || {}).filter(([, value]) => value !== null && value !== undefined).map(([key, value]) => `${key}=${value}`).join(" ");
    lines.push(`| ${cell(entry.id)} | ${cell(entry.status)} | ${cell(values)} | ${cell(entry.reason)} |`);
  }
  return `${lines.join("\n")}\n`;
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}
const fingerprint = parts => crypto.createHash("sha256").update(JSON.stringify(canonical(parts))).digest("hex");

module.exports = { MODES, LIMITS, PreflightError, validateRun, evaluateTxSamples, runPreflight, toMarkdown, fingerprint };
