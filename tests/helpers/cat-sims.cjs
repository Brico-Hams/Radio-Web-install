"use strict";
// Simulated CAT radios on loopback TCP (Hamlib opens host:port where a COM port would go). They only keep frequency, mode and PTT:
// enough to prove that a catalogue profile, its Hamlib backend and our client understand each other. NOT a real radio.
const net = require("node:net");
const { CIV } = require("../../icom-civ-safety.cjs");

const bcd = (hz, bytes = 5) => { const d = String(hz).padStart(bytes * 2, "0"); const out = []; for (let i = bytes * 2 - 2; i >= 0; i -= 2) out.push(parseInt(d.slice(i, i + 2), 16)); return out; };
const fromBcd = bytes => Number([...bytes].reverse().map(b => b.toString(16).padStart(2, "0")).join(""));

// Icom and Xiegu CI-V. Answers on whatever address Hamlib calls and records it, so a test can check it.
function civ(state) {
  let buffer = Buffer.alloc(0);
  return (chunk, write) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (let end; (end = buffer.indexOf(CIV.EOM)) >= 0;) {
      const raw = buffer.subarray(0, end); buffer = buffer.subarray(end + 1);
      const start = raw.lastIndexOf(CIV.PREAMBLE) + 1;
      const [to, from, ...body] = raw.subarray(start);
      if (body.length === 0) continue;
      state.address = to;
      const reply = (...data) => write(Buffer.from([CIV.PREAMBLE, CIV.PREAMBLE, from, to, ...data, CIV.EOM]));
      const [cmd, sub, ...data] = body;
      state.log.push(Buffer.from(body).toString("hex"));
      if (cmd === 0x03) reply(0x03, ...bcd(state.freq));
      else if (cmd === 0x05) { state.freq = fromBcd(body.slice(1)); reply(CIV.ACK); }
      else if (cmd === 0x25 && !data.length) reply(0x25, sub, ...bcd(state.freq));
      else if (cmd === 0x25) { if (sub === 0) state.freq = fromBcd(data); reply(CIV.ACK); }
      else if (cmd === 0x04) reply(0x04, state.mode, 0x01);
      else if (cmd === 0x06) { state.mode = sub; reply(CIV.ACK); }
      else if (cmd === 0x26 && !data.length) reply(0x26, sub, state.mode, 0x00, 0x01);
      else if (cmd === 0x26) { state.mode = data[0]; reply(CIV.ACK); }
      else if (cmd === 0x1c && sub === 0x00 && !data.length) reply(0x1c, 0x00, state.ptt ? 1 : 0);
      else if (cmd === 0x1c && sub === 0x00) { state.ptt = data[0] !== 0; state.keyed ||= state.ptt; reply(CIV.ACK); }
      else if (cmd === 0x07) reply(...(sub === 0xd2 ? [0x07, 0xd2, 0x00] : [CIV.ACK]));
      else if (cmd === 0x0f && sub === undefined) reply(0x0f, 0x00);
      else if (cmd === 0x1a && !data.length && sub >= 0x02 && sub <= 0x06 && sub !== 0x05) reply(0x1a, sub, sub === 0x04 || sub === 0x06 ? 0x00 : 0x20);
      else if (cmd === 0x1a && data.length && (sub === 0x04 || sub === 0x06)) reply(CIV.ACK);
      else if (cmd === 0x19 && sub === 0x00) reply(0x19, 0x00, to);
      else reply(CIV.NAK);
    }
  };
}

// Semicolon CAT: Kenwood, Elecraft, QRP Labs, (tr)uSDX and Yaesu newcat (`yaesu`, frequency width in `digits`).
function text(state, { id, digits = 11, yaesu = false, extra = {} }) {
  let buffer = "";
  const freq = () => String(state.freq).padStart(digits, "0");
  return (chunk, write) => {
    buffer += chunk.toString("latin1");
    for (let end; (end = buffer.indexOf(";")) >= 0;) {
      const line = buffer.slice(0, end).trim(); buffer = buffer.slice(end + 1);
      state.log.push(line);
      const cmd = line.slice(0, 2); const arg = line.slice(2);
      const reply = value => write(Buffer.from(`${value};`, "latin1"));
      if (line in extra) { if (extra[line]) reply(extra[line]); } // null: a set command, no answer
      else if (cmd === "ID") reply(`ID${id}`);
      else if (cmd === "FA" || cmd === "FB") { if (arg) { if (cmd === "FA") state.freq = Number(arg); } else reply(cmd + freq()); }
      else if (cmd === "MD" && yaesu) { if (arg.length < 2) reply(`MD${arg}${state.mode}`); else if (arg[0] === "0") state.mode = arg[1]; }
      else if (cmd === "OM" && arg[0] === "0") { if (arg.length > 1) state.mode = arg[1]; else reply(`OM0${state.mode}`); }
      else if (cmd === "IF" && yaesu) reply(`IF001${freq()}+000000${state.mode}00000`);
      else if ((cmd === "SH" || cmd === "NA") && arg.length > 1) continue;
      else if (cmd === "SF" && arg.length <= 1) reply(`SF${arg}${freq()}${state.mode}`);
      else if (cmd === "SF") { if (arg[0] === "0") { state.freq = Number(arg.slice(1, 12)); state.mode = arg[12]; } }
      else if (cmd === "BW") { if (!arg || arg === "$") reply(`BW${arg}0240`); }
      else if (cmd === "CB") { if (!arg) reply("CB0"); }
      else if (cmd === "SH" || cmd === "NA") reply(`${line}${cmd === "SH" ? "00" : "0"}`);
      else if (cmd === "MD") { if (!arg || arg === "$") reply(`MD${arg}${state.mode}`); else if (arg[0] !== "$") state.mode = arg; }
      else if (cmd === "IF" && !yaesu) reply(`IF${freq()}     +000000000${state.ptt ? 1 : 0}${state.mode}0000000`);
      else if (cmd === "TX") { if (yaesu && !arg) reply(`TX${state.ptt ? 1 : 0}`); else { state.ptt = arg !== "0" || !yaesu; state.keyed ||= state.ptt; } }
      else if (cmd === "RX") state.ptt = false;
      else if (/^(AI|PS|FR|FT|VS|DA|K2|K3|TQ)$/.test(cmd)) { if (!arg) reply(cmd + (cmd === "PS" ? "1" : cmd === "K2" || cmd === "K3" ? "0" : "0")); }
      else if (cmd) reply("?");
    }
  };
}

// Kenwood handhelds: carriage return, space after the command, comma-separated fields.
function handheld(state, { id }) {
  let buffer = "";
  return (chunk, write) => {
    buffer += chunk.toString("latin1");
    for (let end; (end = buffer.search(/[\r\n]/)) >= 0;) {
      const line = buffer.slice(0, end).trim(); buffer = buffer.slice(end + 1);
      if (!line) continue;
      state.log.push(line);
      const [cmd, arg = ""] = line.split(" ");
      const reply = value => write(Buffer.from(`${value}\r`, "latin1"));
      const freq = () => String(state.freq).padStart(11, "0");
      if (cmd === "ID") reply(`ID ${id}`);
      else if (cmd === "BC") reply(`BC ${arg || "0"}`);
      else if (cmd === "VMC") reply(`VMC ${arg[0]},0`);
      else if (cmd === "FQ") { if (arg) state.freq = Number(arg.split(",")[0]); reply(`FQ ${freq()},0`); }
      // TH-D74 FO: "FO b,ffffffffff,..." 72 characters, frequency at column 5.
      else if (cmd === "FO") { if (arg.length > 1) state.freq = Number(line.slice(5, 15)); reply(line.length > 4 ? line : `${line},${String(state.freq).padStart(10, "0")},0000600000,0,0,0,0,0,0,0,0,0,0,0,08,08,000,0,CQCQCQ,0,00`); }
      else if (cmd === "MD" && id !== "TH-D7") { const [vfo, mode] = arg.split(","); if (mode) state.mode = mode; reply(`MD ${vfo},${state.mode}`); }
      else if (cmd === "MD") { if (arg) state.mode = arg; reply(`MD ${state.mode}`); }
      else reply("N");
    }
  };
}

// Yaesu five-byte CAT (FT-817 family): 4 data bytes and an opcode.
function fiveByte(state) {
  let buffer = Buffer.alloc(0);
  return (chunk, write) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 5) {
      const f = buffer.subarray(0, 5); buffer = buffer.subarray(5);
      state.log.push(f.toString("hex"));
      if (f[4] === 0x03) write(Buffer.from([...bcd(Math.round(state.freq / 10), 4).reverse(), state.mode]));
      else if (f[4] === 0x01) { state.freq = Number(f.subarray(0, 4).toString("hex")) * 10; write(Buffer.from([0])); }
      else if (f[4] === 0x07) { state.mode = f[0]; write(Buffer.from([0])); }
      else if (f[4] === 0xbb) write(Buffer.from([0x00, 0x00]));
      else if (f[4] === 0xe7) write(Buffer.from([0x05]));
      else if (f[4] === 0xf7) write(Buffer.from([state.ptt ? 0x00 : 0xff]));
      else if (f[4] === 0x08) { state.ptt = state.keyed = true; write(Buffer.from([0])); }
      else write(Buffer.from([0]));
      if (f[4] === 0x88) state.ptt = false;
    }
  };
}

// FlexRadio SmartSDR TCP API: numbered commands answered R<n>|0|, plus slice status lines.
function flex(state) {
  let buffer = "";
  return (chunk, write) => {
    buffer += chunk.toString("latin1");
    for (let end; (end = buffer.indexOf("\n")) >= 0;) {
      const line = buffer.slice(0, end).trim(); buffer = buffer.slice(end + 1);
      state.log.push(line);
      const [seq, command = ""] = line.split("|");
      const words = command.split(" ");
      if (words[0] === "slice" && words[1] === "tune") state.freq = Math.round(Number(words[3]) * 1e6);
      const mode = /mode=(\w+)/.exec(command); if (mode) state.mode = mode[1];
      if (/^xmit 1/.test(command)) state.keyed = true;
      write(Buffer.from(`S1|slice 0 in_use=1 RF_frequency=${(state.freq / 1e6).toFixed(6)} mode=${state.mode} filter_hi=2700\nR${seq.slice(1)}|0|\n`, "latin1"));
    }
  };
}

const KINDS = { civ: { make: civ, mode: 0x01 }, text: { make: text, mode: "2" }, handheld: { make: handheld, mode: "0" }, flex: { make: flex, mode: "USB" }, fiveByte: { make: fiveByte, mode: 0x01 } };

async function startSim(kind, options = {}) {
  const state = { freq: options.freq || 14074000, mode: options.mode ?? KINDS[kind].mode, ptt: false, keyed: false, log: [] };
  const sockets = new Set();
  const server = net.createServer(socket => {
    sockets.add(socket);
    const feed = KINDS[kind].make(state, options);
    socket.on("data", chunk => feed(chunk, data => socket.write(data)));
    socket.on("error", () => {});
    socket.on("close", () => sockets.delete(socket));
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(options.port || 0, options.host || "127.0.0.1", resolve); });
  return { state, port: server.address().port, close: () => new Promise(resolve => { for (const s of sockets) s.destroy(); server.close(resolve); }) };
}

module.exports = { startSim };
