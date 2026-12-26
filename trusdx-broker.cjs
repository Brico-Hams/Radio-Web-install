"use strict";
// Single owner of a (tr)uSDX's USB port, so its sound travels on the same cable as CAT and no sound card is needed.
// Hamlib connects over loopback TCP (rigctld -r 127.0.0.1:<port>) and is answered from here: reads come from the last
// values the radio gave, sets and PTT go to the radio. CAT and audio protocol: DL2MAN "(tr)uSDX supported CAT commands"
// (https://dl2man.de/5-trusdx-details/). Stop order and "no CAT while sound is sent" follow truSDX-Linux by SQ3SWF,
// PE1NNZ and miltonics (MIT, https://github.com/miltonics/truSDX-Linux). No code copied.
const net = require("node:net");

const PROFILE = "dl2man-trusdx";
const DEVICE = "cat:usb"; // the audio "device" name of this path in the station's configuration
const BAUD = 115200; // the sound needs the whole line
const RX_RATE = 7825;
const TX_RATE = 11520; // unsigned 8 bits: exactly what 115200 8N1 carries
const SEMICOLON = 0x3b;
const CHUNK = 230; // 20 ms
const AHEAD_MS = 60; // sound handed to the port ahead of time: what a stop may still have to wait for
const VOICE_BACKLOG = Math.round(TX_RATE * 0.5);
const SETTLE_MS = 1500; // measured: the radio needs this long after its port opens
const REOPEN_MS = 2000;
const PROOF_BYTES = 64; // received sound that proves the radio receives: it sends none while it transmits
const PROOF_AFTER_MS = 150; // sound this close to the key-down may have been on its way already
const PACE_MS = 60; // measured: orders sent right behind the one that ends a transmission are lost
const CLOSE_MS = 1640; // the station kills a process that takes 2 s to end

// One radio byte stream -> CAT replies and received sound ("US" + samples, until ';').
function createReader({ onReply, onAudio }) {
  let text = "";
  let streaming = false;
  return chunk => {
    let from = 0;
    for (let i = 0; i < chunk.length; i += 1) {
      const byte = chunk[i];
      if (streaming) {
        if (byte !== SEMICOLON) continue;
        if (i > from) onAudio(chunk.subarray(from, i));
        streaming = false;
        text = "";
      } else if (byte === SEMICOLON) {
        if (text) onReply(`${text};`);
        text = "";
      } else {
        // Only the end matters: noise in front of a reply must not hide it, nor grow without limit.
        text = (text + String.fromCharCode(byte)).slice(-40);
        if (text.endsWith("US")) { streaming = true; from = i + 1; }
      }
    }
    if (streaming && from < chunk.length) onAudio(chunk.subarray(from));
  };
}

// `open()` -> Promise of a port { write(buffer) -> Promise once sent, stream(buffer) -> Promise once taken, onData(fn),
// onClose(fn), close() }. It is called again while the radio is unplugged or off. `mayBeKeyed`: an earlier process may
// have left the radio transmitting, so receive is ordered until the radio proves it.
function createTrusdxBroker({ open, mayBeKeyed = false, log = () => {}, pollMs = 1000, retryMs = 300, settleMs = SETTLE_MS, reopenMs = REOPEN_MS, now = () => performance.now() }) {
  const known = { freq: null, mode: null };
  let port = null;
  let settled = false;
  let closed = false;
  let openTimer = null;
  let lastOpenError = "";
  let lastSound = -Infinity;
  let lastReply = -Infinity;
  let opening = null;
  let closing = false;
  let refused = false; // Hamlib only learns that an order failed from the "ID;" it sends after it
  let client = null;
  let server = null;
  let keyed = false;
  // True from the key-down until the radio itself shows it receives again: that is what Hamlib's PTT read gets.
  let onAir = false;
  let keyedAt = -Infinity;
  let stoppedAt = -Infinity;
  let proof = 0;
  let listener = null;
  let queue = [];
  let queued = 0;
  let pumping = false;
  let due = 0; // when the sound handed over so far will have been sent
  let line = { handed: 0 }; // bytes this port has not taken yet; a port that is lost never says so
  let releaseTimer = null;
  let waiting = [];

  const send = async text => {
    if (!port) return;
    try { await port.write(Buffer.from(text, "latin1")); } catch (error) { log(`(tr)uSDX: ${String(error.message).slice(0, 120)}`); }
  };
  const answer = text => { if (client && !client.destroyed) client.write(text); };

  function received() {
    if (!onAir || keyed) return;
    onAir = false;
    clearInterval(releaseTimer);
    releaseTimer = null;
    lastReply = now();
  }

  const makeReader = () => createReader({
    onReply(reply) {
      const freq = /FA(\d{11});$/.exec(reply)?.[1];
      const mode = /MD([1-5]);$/.exec(reply)?.[1];
      if (freq) known.freq = freq;
      if (mode) known.mode = mode;
      if (!freq && !mode) return;
      lastReply = now();
      if (known.freq !== null && known.mode !== null) for (const go of waiting.splice(0)) go();
    },
    onAudio(samples) {
      if (keyed) return;
      // Its answers prove nothing (it answers while it transmits); its sound does.
      if (onAir && now() - keyedAt > PROOF_AFTER_MS && (proof += samples.length) >= PROOF_BYTES) received();
      lastSound = now();
      listener?.(samples);
    }
  });

  function lost(which) {
    if (port !== which) return;
    port = null;
    settled = false;
    known.freq = null;
    known.mode = null;
    // It may still be transmitting: release() keeps asking for receive, also after the port comes back.
    if (keyed) release();
    if (closed) return;
    log("(tr)uSDX: se ha perdido el puerto USB; se reintenta");
    scheduleOpen(reopenMs);
  }

  function scheduleOpen(ms) {
    clearTimeout(openTimer);
    openTimer = setTimeout(tryOpen, ms);
    openTimer.unref?.();
  }

  const tryOpen = () => (opening = openOnce().finally(() => { opening = null; }));

  async function openOnce() {
    let opened;
    try { opened = await open(); }
    catch (error) {
      const text = String(error.message).slice(0, 120);
      if (text !== lastOpenError) log(`(tr)uSDX: no se puede abrir el puerto (${text}); se reintenta`);
      lastOpenError = text;
      if (!closed) scheduleOpen(reopenMs);
      return;
    }
    if (closed) { await opened.close().catch(() => {}); return; }
    lastOpenError = "";
    port = opened;
    line = { handed: 0 };
    opened.onData(makeReader());
    opened.onClose(() => lost(opened));
    if (onAir) release();
    openTimer = setTimeout(() => {
      if (port !== opened) return;
      settled = true;
      lastReply = now();
      // ';' ends a sound stream an earlier owner may have left open. No RX here: the radio may be in use in person.
      if (!onAir) void send(listener ? ";UA2;FA;MD;" : ";UA0;FA;MD;");
    }, settleMs);
    openTimer.unref?.();
  }

  // Read again now and then (its knob can be turned), never while transmitting: a command would cut the sound being sent.
  // Sound that should be arriving and is not (the radio was switched off and on) is asked for again.
  const refresh = () => {
    if (closed || onAir || !settled) return;
    // Its port can stay open with the radio off or stuck: an old frequency must not pass for the current one.
    if (now() - lastReply > 4 * pollMs) { known.freq = null; known.mode = null; }
    const sounding = now() - lastSound < 2 * pollMs;
    // Sound with nobody listening: it was on to prove a stop. The radio gets its speaker back.
    void send(listener && !sounding ? ";UA2;FA;MD;" : !listener && sounding ? ";UA0;FA;MD;" : "FA;MD;");
  };
  const pollTimer = setInterval(refresh, pollMs);
  pollTimer.unref?.();

  function dropSound() { queue = []; queued = 0; }

  function key() {
    if (keyed) return true;
    if (closing || !settled || known.freq === null || known.mode === null) return false;
    // An order this close to the stop would be lost, and the station would believe it transmits.
    if (onAir || now() - stoppedAt < PACE_MS) return false;
    keyed = true;
    onAir = true;
    keyedAt = now();
    dropSound();
    clearInterval(releaseTimer);
    releaseTimer = null;
    void send(";UA2;TX0;US");
    return true;
  }

  // The first ';' ends the sound still open. Repeated until the radio's sound comes back; the count starts again each time
  // because the answers of a radio that still transmits leave a few stray bytes.
  function orderReceive() {
    proof = 0;
    stoppedAt = now();
    void send(";RX;");
    if (onAir) setTimeout(() => { if (onAir && !keyed) void send(";UA2;"); }, PACE_MS).unref?.();
  }
  function release() {
    dropSound();
    if (closed) return;
    keyed = false;
    // An order that cannot reach the radio stays pending.
    if (!settled) onAir = true;
    orderReceive();
    if (!onAir || releaseTimer) return;
    let tries = 0;
    releaseTimer = setInterval(() => {
      orderReceive();
      if ((tries += 1) === 10) log("(tr)uSDX: la radio no confirma que haya dejado de transmitir; se sigue ordenando recepción");
    }, retryMs);
    releaseTimer.unref?.();
  }

  // The sound needs every bit of the line: the next piece is handed over before the last one has left, but never more than
  // AHEAD_MS of it, by the clock and by what the port has really taken, because a stop waits behind it.
  async function pump() {
    if (pumping) return;
    pumping = true;
    let failed = null;
    try {
      while (keyed && port && !closed && queued) {
        if (failed) throw failed;
        if (line.handed > TX_RATE * AHEAD_MS / 1000) {
          // Woken by the port itself: a timer alone is up to 16 ms late on Windows, a hole in the sound each time. The timer
          // is for a port that was lost.
          const taker = line;
          await new Promise(resolve => { taker.wake = resolve; setTimeout(resolve, 50); });
          continue;
        }
        const wait = due - now() - AHEAD_MS;
        if (wait > 0) { await new Promise(resolve => { setTimeout(resolve, wait); }); continue; }
        due = Math.max(due, now());
        let chunk = queue.shift();
        if (chunk.length > CHUNK) { queue.unshift(chunk.subarray(CHUNK)); chunk = chunk.subarray(0, CHUNK); }
        queued -= chunk.length;
        due += chunk.length * 1000 / TX_RATE;
        const { length } = chunk;
        const taker = line;
        taker.handed += length;
        port.stream(chunk).then(() => { taker.handed -= length; taker.wake?.(); }, error => { taker.handed -= length; failed = error; });
      }
    } catch (error) { dropSound(); log(`(tr)uSDX: ${String(error.message).slice(0, 120)}`); }
    finally { pumping = false; }
  }

  function onHamlib(line) {
    const ready = known.freq !== null && known.mode !== null;
    const whenReady = reply => { if (ready) answer(reply()); else { waiting.push(() => answer(reply())); void refresh(); } };
    if (/^FA\d{11}$/.test(line)) {
      if (onAir || !settled) { refused = true; return; }
      known.freq = line.slice(2);
      void send(`${line};FA;`);
    } else if (/^MD[1-5]$/.test(line)) {
      if (onAir || !settled) { refused = true; return; }
      known.mode = line[2];
      void send(`${line};MD;`);
    } else if (/^TX[01]?$/.test(line)) { // TX2 (tune) is not offered: nothing would watch it
      if (!key()) refused = true;
    }
    else if (line === "RX") release();
    else if (line === "FA") whenReady(() => `FA${known.freq};`);
    else if (line === "MD") whenReady(() => `MD${known.mode};`);
    // TS-480 layout. The radio's own IF only carries frequency and mode, so the PTT digit is what this broker knows.
    else if (line === "IF") whenReady(() => `IF${known.freq}     +0000` + `00000${onAir ? 1 : 0}${known.mode}000000 ;`);
    else if (line === "ID") { answer(refused ? "?;" : "ID020;"); refused = false; } // several firmware versions refuse it
    else if (line === "PS") answer("PS1;");
    else if (line === "AI") answer("AI0;");
    else if (line === "FR" || line === "FT") answer(`${line}0;`);
    else if (!/^(?:AI0|PS1|FR0|FT0)$/.test(line)) answer("?;");
  }

  return {
    async listen() {
      server = net.createServer(socket => {
        socket.on("error", () => {});
        if (client || closed) { socket.destroy(); return; }
        client = socket;
        let text = "";
        socket.on("data", data => {
          text += data.toString("latin1");
          for (let end; (end = text.indexOf(";")) >= 0; text = text.slice(end + 1)) onHamlib(text.slice(0, end).trim());
          if (text.length > 64) text = "";
        });
        socket.on("close", () => {
          if (client === socket) client = null;
          waiting = [];
          if (keyed) release(); // nobody is left to stop it
        });
      });
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      if (mayBeKeyed) release();
      void tryOpen();
      return server.address().port;
    },
    endpoint: () => server?.address() ?? null,
    onAir: () => onAir,
    // Received sound: unsigned 8 bits, RX_RATE. The radio's own speaker is off while somebody listens.
    listenAudio(onSamples) {
      listener = onSamples;
      if (!onAir && settled) void send(";UA2;");
      return () => {
        if (listener !== onSamples) return;
        listener = null;
        if (!onAir && settled) void send(";UA0;");
      };
    },
    // Sound to transmit: unsigned 8 bits, TX_RATE. `live` (voice) drops the oldest rather than fall behind.
    sendAudio(samples, { live = true } = {}) {
      if (!keyed || closed || !samples.length) return false;
      const safe = Buffer.from(samples);
      for (let i = 0; i < safe.length; i += 1) if (safe[i] === SEMICOLON) safe[i] = SEMICOLON - 1; // it would end the stream
      queue.push(safe);
      queued += safe.length;
      while (live && queued > VOICE_BACKLOG) queued -= queue.shift().length;
      void pump();
      return true;
    },
    dropAudio: dropSound,
    async close() {
      if (closing) return;
      closing = true;
      if (onAir) {
        const end = now() + CLOSE_MS;
        release();
        while (onAir && now() < end && (port || opening)) await new Promise(resolve => { setTimeout(resolve, 10); });
        if (onAir) log("(tr)uSDX: cierre sin confirmar que la radio haya dejado de transmitir");
      }
      if (port && now() - stoppedAt < CLOSE_MS) {
        if (onAir) await send(";RX;");
        await new Promise(resolve => { setTimeout(resolve, PACE_MS); });
      }
      closed = true;
      clearInterval(pollTimer);
      clearInterval(releaseTimer);
      clearTimeout(openTimer);
      dropSound();
      waiting = [];
      const done = server ? new Promise(resolve => { server.close(() => resolve()); }) : null;
      client?.destroy();
      if (port) await send(";UA0;");
      const last = port;
      port = null;
      await done;
      await last?.close().catch(() => {});
    }
  };
}

// Whether this broker owns the COM port: a (tr)uSDX on USB whose sound comes through the cable. Returns { use } or { reason }.
function useTrusdxBroker({ entry, rigctld, audioInput, audioOutput, serialPortAvailable }) {
  if (entry?.id !== PROFILE) return { reason: "not-trusdx" };
  if ((audioInput !== DEVICE && audioOutput !== DEVICE)) return { reason: "sound-card" };
  if (!rigctld) return { reason: "not-usb" };
  // On this radio RTS keys the transmitter: a PTT on that line would bypass the broker.
  if (/(?:^|,)ptt_type=(?:RTS|DTR)/i.test(rigctld.setConf || "")) return { reason: "ptt-line" };
  if (rigctld.baud && rigctld.baud !== BAUD) return { reason: "baud" };
  if (!serialPortAvailable) return { reason: "no-serialport" };
  return { use: true };
}

// The station's last resort when the radio process hung or died while it may have been transmitting: nobody else can reach
// the radio then. Runs in a process of its own (remote-central.cjs), so a stuck port holds up nothing.
async function releasePort({ path, SerialPort, settleMs = SETTLE_MS }) {
  const { openRaw } = require("./icom-civ-transport.cjs");
  const port = await openRaw({ path, baud: BAUD, SerialPort });
  const stop = Buffer.from(";RX;", "latin1");
  await port.write(stop);
  await new Promise(resolve => { setTimeout(resolve, settleMs); });
  await port.write(stop);
  await new Promise(resolve => { setTimeout(resolve, PACE_MS); });
  await port.write(Buffer.from(";UA0;", "latin1"));
  await port.close();
}

if (require.main === module) {
  const [flag, path] = process.argv.slice(2);
  if (flag !== "--release" || !path) process.exit(2);
  releasePort({ path }).then(() => process.exit(0), () => process.exit(1));
}

module.exports = { PROFILE, DEVICE, BAUD, RX_RATE, TX_RATE, createReader, createTrusdxBroker, releasePort, useTrusdxBroker };
