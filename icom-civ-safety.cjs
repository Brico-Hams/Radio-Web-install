"use strict";
// Icom CI-V frame rules for the broker (docs/superpowers/specs/2026-12-20-icom-civ-broker-design.md). Pure, no I/O.
// Frame: FE FE <to> <from> <body...> FD. PTT: 1C 00 00/01 (Hamlib icom_defs.h C_CTL_PTT); tuner start 1C 01 02 also keys TX.

const CIV = Object.freeze({ PREAMBLE: 0xfe, EOM: 0xfd, CONTROLLER: 0xe0, BROADCAST: 0x00, ACK: 0xfb, NAK: 0xfa });

function frame(to, body, from = CIV.CONTROLLER) {
  return Buffer.from([CIV.PREAMBLE, CIV.PREAMBLE, to, from, ...body, CIV.EOM]);
}

function parseFrame(bytes) {
  if (!bytes || bytes.length < 6 || bytes[0] !== CIV.PREAMBLE || bytes[1] !== CIV.PREAMBLE || bytes[bytes.length - 1] !== CIV.EOM) return null;
  return { to: bytes[2], from: bytes[3], body: Buffer.from(bytes.subarray(4, bytes.length - 1)) };
}

const isTxStart = body => body.length === 3 && body[0] === 0x1c
  && ((body[1] === 0x00 && (body[2] === 0x01 || body[2] === 0x02)) || (body[1] === 0x01 && body[2] === 0x02));
const isTxEnd = body => body.length === 3 && body[0] === 0x1c && body[1] === 0x00 && body[2] === 0x00;

// The only frames the settings path may build: 1A 05 <sub> from the radio's map, value as BCD digits of the map's width.
function settingsBody(setting, value) {
  if (!setting || setting.civ !== true || !/^1A05\d{4}$/.test(String(setting.read))) throw new Error("Not a CI-V 1A 05 setting.");
  let hex = setting.read;
  if (value !== undefined) {
    if (!Number.isInteger(setting.digits) || setting.digits % 2 !== 0 || !new RegExp(`^\\d{${setting.digits}}$`).test(String(value))) throw new RangeError("Value must be BCD digits of the setting width.");
    hex += value;
  }
  return Buffer.from(hex, "hex");
}

function isSettingsBodyFor(body, setting) {
  const prefix = settingsBody(setting);
  if (body.length !== prefix.length && body.length !== prefix.length + setting.digits / 2) return false;
  if (!body.subarray(0, prefix.length).equals(prefix)) return false;
  return /^\d*$/.test(body.subarray(prefix.length).toString("hex"));
}

module.exports = { CIV, frame, parseFrame, isTxStart, isTxEnd, settingsBody, isSettingsBodyFor };
