"use strict";
// Network rules of the v2 mode: one administrator-chosen LAN interface, peers from its subnet only, and limits per
// address. Addresses always come from the socket or the operating system, never from headers.

const MESSAGES = Object.freeze({
  LAN_INTERFACE_MISSING: "Falta la interfaz de red del modo nuevo (lanInterface).",
  LAN_INTERFACE_UNKNOWN: "La interfaz de red elegida no existe o no está disponible.",
  LAN_ADDRESS_NOT_UNIQUE: "La interfaz de red elegida debe tener exactamente una dirección IPv4.",
  LAN_ADDRESS_NOT_ALLOWED: "La interfaz de red elegida no tiene una dirección de red local privada válida."
});

// `status` lets the station's page show the message.
const lanError = code => Object.assign(new Error(MESSAGES[code]), { code, status: 409 });

// Dotted IPv4, also as IPv4-mapped IPv6, or null. Other spellings are refused so each address has only one value.
function parseIPv4(text) {
  const match = typeof text === "string" && /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/i.exec(text);
  if (!match) return null;
  const parts = match.slice(1);
  if (parts.some(part => Number(part) > 255 || String(Number(part)) !== part)) return null;
  return parts.reduce((value, part) => value * 256 + Number(part), 0);
}

function parseCidr(text) {
  const match = typeof text === "string" && /^([\d.]+)\/(\d{1,2})$/.exec(text);
  const address = match ? parseIPv4(match[1]) : null;
  const prefix = match ? Number(match[2]) : 0;
  return address !== null && prefix >= 1 && prefix <= 32 ? { address, prefix } : null;
}

function inSubnet(remoteAddress, cidr) {
  const remote = parseIPv4(remoteAddress);
  const subnet = parseCidr(cidr);
  if (remote === null || !subnet) return false;
  const size = 2 ** (32 - subnet.prefix);
  return Math.floor(remote / size) === Math.floor(subnet.address / size);
}

const PRIVATE_BLOCKS = Object.freeze(["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"]);
const LOOPBACK_BLOCK = "127.0.0.0/8";

// `allowLoopback` is only for tests that inject their own interfaces.
function selectLan(interfaces, name, { allowLoopback = false } = {}) {
  if (typeof name !== "string" || name === "") throw lanError("LAN_INTERFACE_MISSING");
  if (!interfaces || !Object.hasOwn(interfaces, name) || !Array.isArray(interfaces[name])) throw lanError("LAN_INTERFACE_UNKNOWN");
  const found = interfaces[name].filter(item => item && (item.family === "IPv4" || item.family === 4));
  if (found.length !== 1) throw lanError("LAN_ADDRESS_NOT_UNIQUE");
  const [{ address, cidr, internal }] = found;
  const subnet = parseCidr(cidr);
  const blocks = allowLoopback ? [...PRIVATE_BLOCKS, LOOPBACK_BLOCK] : PRIVATE_BLOCKS;
  // The whole subnet must be inside the block. Otherwise a wide prefix would also let public addresses in.
  const allowed = subnet && cidr === `${address}/${subnet.prefix}` && subnet.prefix <= 30 &&
    blocks.some(block => inSubnet(address, block) && subnet.prefix >= parseCidr(block).prefix) && (allowLoopback || !internal);
  if (!allowed) throw lanError("LAN_ADDRESS_NOT_ALLOWED");
  return { address, cidr };
}

// Sliding window per address. When full, new addresses are refused until old ones expire, so memory is bounded.
function createAddressLimiter({ limit = 30, windowMs = 60_000, maxAddresses = 1024, now = () => performance.now() } = {}) {
  const requests = new Map();
  return {
    allow(remoteAddress) {
      const address = parseIPv4(remoteAddress);
      if (address === null) return false;
      const time = now();
      // Written so that an invalid clock (NaN) keeps every request.
      const recent = list => list.filter(at => !(time - at >= windowMs));
      if (!requests.has(address) && requests.size >= maxAddresses) {
        for (const [key, list] of requests) if (!recent(list).length) requests.delete(key);
        if (requests.size >= maxAddresses) return false;
      }
      const list = recent(requests.get(address) ?? []);
      const allowed = list.length < limit;
      if (allowed) list.push(time);
      requests.set(address, list);
      return allowed;
    }
  };
}

// Decides on raw TCP connections, before TLS reads any byte.
function createConnectionGuard({ cidr, maxTotal = 256, maxPerAddress = 64 }) {
  const open = new Set();
  const counts = new Map();
  let closed = false;
  return {
    accept(socket) {
      const address = parseIPv4(socket.remoteAddress);
      const count = counts.get(address) ?? 0;
      if (closed || !inSubnet(socket.remoteAddress, cidr) || open.size >= maxTotal || count >= maxPerAddress) {
        socket.destroy();
        return false;
      }
      open.add(socket);
      counts.set(address, count + 1);
      socket.once("close", () => {
        open.delete(socket);
        const left = counts.get(address) - 1;
        if (left > 0) counts.set(address, left);
        else counts.delete(address);
      });
      return true;
    },
    shutdown() {
      closed = true;
      for (const socket of [...open]) socket.destroy();
    }
  };
}

module.exports = { selectLan, inSubnet, createAddressLimiter, createConnectionGuard };
