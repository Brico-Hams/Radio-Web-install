"use strict";
// Serial transport for the Icom CI-V broker: opens the port with DTR/RTS low (an Icom can key TX on a USB line if its
// "USB SEND/Keying" menu uses it), cuts FE FE ... FD frames and drops the CI-V jack's echo of our own writes. No radio logic.
const { CIV } = require("./icom-civ-safety.cjs");

const MAX_FRAME = 64;
const ECHO_MS = 100;

function createFrameReader(onFrame) {
  let current = null;
  let previous = -1;
  return chunk => {
    for (const byte of chunk) {
      if (current === null) {
        if (previous === CIV.PREAMBLE && byte === CIV.PREAMBLE) current = [CIV.PREAMBLE, CIV.PREAMBLE];
        previous = byte;
        continue;
      }
      // A preamble inside a frame restarts it (collision on the bus); runaway frames are dropped.
      if (byte === CIV.PREAMBLE && current.length > 2 && current[current.length - 1] === CIV.PREAMBLE) { current = [CIV.PREAMBLE, CIV.PREAMBLE]; continue; }
      current.push(byte);
      if (byte === CIV.EOM) { const done = Buffer.from(current); current = null; previous = -1; onFrame(done); }
      else if (current.length > MAX_FRAME) { current = null; previous = -1; }
    }
  };
}

const promise = fn => new Promise((resolve, reject) => fn(error => (error ? reject(error) : resolve())));

async function openPort({ path, baud, dtr = false, rts = false, SerialPort } = {}) {
  if (typeof path !== "string" || !path || path.length > 128) throw new Error("Invalid serial port path.");
  if (!Number.isInteger(baud) || baud < 300 || baud > 4000000) throw new Error("Invalid baud rate.");
  // Loaded lazily: serialport is optional; without it the caller keeps Hamlib on the COM port.
  const Port = SerialPort || require("serialport").SerialPort;
  const port = new Port({ path, baudRate: baud, autoOpen: false, hupcl: false });
  await promise(cb => port.open(cb));
  try { await promise(cb => port.set({ dtr: Boolean(dtr), rts: Boolean(rts) }, cb)); }
  catch (error) { await promise(cb => port.close(cb)).catch(() => {}); throw error; }
  return port;
}

const writePort = async (port, bytes) => {
  await promise(cb => port.write(bytes, cb));
  await promise(cb => port.drain(cb));
};

// The same port without any protocol: whole chunks as they arrive.
async function openRaw(options) {
  const port = await openPort(options);
  port.on("error", () => {});
  return {
    write: bytes => writePort(port, bytes),
    stream: bytes => promise(cb => port.write(bytes, cb)),
    onData(listener) { port.on("data", listener); },
    onClose(listener) { port.on("close", listener); },
    close: () => promise(cb => port.close(cb))
  };
}

async function openTransport({ now = Date.now, ...options } = {}) {
  const port = await openPort(options);
  const frameListeners = [];
  const closeListeners = [];
  let echo = null;
  const reader = createFrameReader(bytes => {
    if (echo && now() - echo.at <= ECHO_MS && bytes.equals(echo.bytes)) { echo = null; return; }
    for (const listener of frameListeners) listener(bytes);
  });
  port.on("data", reader);
  port.on("close", () => { for (const listener of closeListeners) listener(); });
  port.on("error", () => {});
  return {
    async write(bytes) {
      echo = { bytes: Buffer.from(bytes), at: now() };
      await writePort(port, bytes);
    },
    onFrame(listener) { frameListeners.push(listener); },
    onClose(listener) { closeListeners.push(listener); },
    close: () => promise(cb => port.close(cb))
  };
}

module.exports = { createFrameReader, openRaw, openTransport };
