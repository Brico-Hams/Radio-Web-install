"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { writeAtomic, renameWithRetry } = require("./remote-files.cjs");

const CONFIG_FILE = "foxsdr-service.json";

function validate(config) {
  if (!["win32", "linux"].includes(process.platform)) throw new Error("FoxSDR gestionado requiere Windows o Linux.");
  if (!config || typeof config.executable !== "string" || !path.isAbsolute(config.executable) ||
      !Number.isInteger(config.port) || config.port < 1 || config.port > 65535 ||
      typeof config.radio !== "string" || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(config.radio)) {
    throw new Error("Indica la ruta absoluta de FoxSDR, el puerto local y el identificador de radio.");
  }
  return config;
}

function load(configDir) {
  try {
    return validate(JSON.parse(fs.readFileSync(path.join(configDir, CONFIG_FILE), "utf8")));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

function start(config, log) {
  fs.accessSync(config.executable, fs.constants.X_OK);
  const child = spawn(config.executable, [], {
    shell: false, cwd: path.dirname(config.executable), stdio: "ignore"
  });
  let stopping = false;
  const stopped = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", code => {
      if (!stopping) log(`FoxSDR terminó (código ${code ?? "desconocido"}).`);
      resolve();
    });
  });
  stopped.catch(error => log(`FoxSDR: ${error.message}`));
  return {
    async close() {
      stopping = true;
      if (child.exitCode === null && child.signalCode === null) child.kill();
      const force = setTimeout(() => child.kill("SIGKILL"), 3000);
      try { await stopped.catch(() => {}); } finally { clearTimeout(force); }
    }
  };
}

if (require.main === module) {
  try {
    const [directory, executable, port, radio] = process.argv.slice(2);
    if (process.argv.length !== 6) throw new Error("Uso: node remote-foxsdr.cjs <config-dir> <ejecutable> <puerto> <radio>");
    const configDir = path.resolve(directory);
    const config = validate({ executable: path.resolve(executable), port: Number(port), radio });
    fs.accessSync(config.executable, fs.constants.X_OK);
    writeAtomic(path.join(configDir, CONFIG_FILE), JSON.stringify(config, null, 2) + "\n", (tmp, file) => renameWithRetry(fs, tmp, file));
    console.log("FoxSDR registrado como proceso gestionado del agente central.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { load, start };
