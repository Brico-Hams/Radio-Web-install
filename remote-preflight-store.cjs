"use strict";
// Preflight reports, the owner's validation and the radios that predate the preflight, as files under <configDir>/preflight.
// Everything stays on the station. An unreadable file reads as missing, so a damaged validation never opens a radio.
const fs = require("node:fs");
const path = require("node:path");
const { MODES, LIMITS, PreflightError } = require("./remote-preflight.cjs");

const RADIO_ID = /^[A-Za-z0-9_-]{1,64}$/; // same rule as the central's radio ids
const REPORT_ID = /^[0-9TZ-]{20,30}$/;

function createPreflightStore({ dir, now = Date.now }) {
  if (typeof dir !== "string" || !dir) throw new Error("Falta la carpeta del preflight.");
  const radioDir = radioId => {
    if (typeof radioId !== "string" || !RADIO_ID.test(radioId)) throw new Error("Radio no válida.");
    return path.join(dir, radioId);
  };
  const reportFile = (radioId, id) => {
    if (typeof id !== "string" || !REPORT_ID.test(id)) throw new Error("Informe no válido.");
    return path.join(radioDir(radioId), `${id}.json`);
  };
  const read = file => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
  const write = (file, value) => {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const temp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(value, null, 2), { mode: 0o600 });
    fs.renameSync(temp, file);
  };
  const legacyFile = path.join(dir, "legacy.json");
  const legacy = () => {
    const value = read(legacyFile);
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  };
  const ids = radioId => {
    try { return fs.readdirSync(radioDir(radioId)).filter(name => name.endsWith(".json") && REPORT_ID.test(name.slice(0, -5))).map(name => name.slice(0, -5)).sort().reverse(); }
    catch (error) { if (error.code === "ENOENT") return []; throw error; }
  };
  const okModes = report => MODES.filter(mode => report.steps?.some(step => step.id === `tx-${mode}` && step.status === "ok"));

  return {
    save(report) {
      write(reportFile(report?.radioId, report?.id), report);
      for (const old of ids(report.radioId).slice(LIMITS.history)) fs.rmSync(reportFile(report.radioId, old), { force: true });
    },
    list(radioId) {
      return ids(radioId).map(id => {
        const report = read(reportFile(radioId, id));
        return report ? { id, startedAt: report.startedAt ?? null, outcome: report.outcome ?? null } : null;
      }).filter(Boolean);
    },
    get(radioId, id) {
      const report = read(reportFile(radioId, id));
      return report && report.id === id && report.radioId === radioId ? report : null;
    },
    validate(radioId, id, print) {
      const report = this.get(radioId, id);
      if (!report || report.outcome !== "complete" || !Array.isArray(report.steps) || report.steps.some(step => step.status === "fail")) {
        throw new PreflightError("NOT_VALIDATABLE", "Solo se valida un informe completo y sin fallos.");
      }
      if (typeof print !== "string" || !print) throw new Error("Huella no válida.");
      const menuWrite = report.steps.some(step => step.id === "menu-write" && step.status === "ok");
      write(path.join(radioDir(radioId), "validation.json"), { reportId: id, print, modes: okModes(report), menuWrite, validatedAt: new Date(now()).toISOString() });
    },
    status(radioId, print) {
      const validation = read(path.join(radioDir(radioId), "validation.json"));
      if (validation && typeof validation.print === "string" && Array.isArray(validation.modes)) {
        return validation.print === print ? { state: "validated", modes: MODES.filter(mode => validation.modes.includes(mode)) } : { state: "stale", modes: [] };
      }
      if (legacy()[radioId] === print) return { state: "legacy", modes: [...MODES] };
      return { state: "pending", modes: [] };
    },
    // Remote menu writes: only after a validated preflight whose menu-write step passed, for this same configuration.
    menuWrite(radioId, print) {
      const validation = read(path.join(radioDir(radioId), "validation.json"));
      return Boolean(validation && validation.print === print && validation.menuWrite === true);
    },
    // Only on the first start with the preflight: radios configured before then keep working with a warning.
    markLegacyOnce(prints) {
      if (fs.existsSync(legacyFile)) return false;
      for (const radioId of Object.keys(prints)) radioDir(radioId);
      write(legacyFile, { ...prints });
      return true;
    },
    dropLegacy(radioId) {
      radioDir(radioId);
      const current = legacy();
      if (!Object.hasOwn(current, radioId)) return;
      delete current[radioId];
      write(legacyFile, current);
    }
  };
}

module.exports = { createPreflightStore };
