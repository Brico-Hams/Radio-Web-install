"use strict";
// Optional discovery (AG-06): answers "radicodex.local" with the station's address, nothing else. Off unless
// remote-agent.json says "mdns": true. No operator, station or radio name is ever sent, and only the LAN interface the
// administrator chose is used. Clients still pin the station's key, so a false answer cannot impersonate the station.
const dgram = require("node:dgram");
const { inSubnet } = require("./remote-lan.cjs");

const GROUP = "224.0.0.251";
const PORT = 5353;
const NAME = "radicodex.local";
const TTL_S = 120;
const LABELS = Buffer.concat([...NAME.split(".").map(label => Buffer.concat([Buffer.from([label.length]), Buffer.from(label)])), Buffer.from([0])]);

// True when the packet is a query that asks for the IPv4 address of NAME. Compressed names are not needed in questions we answer.
function asksForUs(packet) {
  if (packet.length < 12 || (packet.readUInt16BE(2) & 0xf800) !== 0) return false;
  let at = 12;
  for (let left = Math.min(packet.readUInt16BE(4), 16); left > 0; left--) {
    const start = at;
    while (at < packet.length && packet[at] !== 0 && packet[at] < 64) at += packet[at] + 1;
    if (at >= packet.length || packet[at] !== 0 || at + 5 > packet.length) return false;
    const type = packet.readUInt16BE(at + 1);
    const inet = (packet.readUInt16BE(at + 3) & 0x7fff) === 1;
    if (inet && (type === 1 || type === 255) && packet.toString("latin1", start, at + 1).toLowerCase() === LABELS.toString("latin1")) return true;
    at += 5;
  }
  return false;
}

function answer(address, ttl = TTL_S) {
  const header = Buffer.from([0, 0, 0x84, 0, 0, 0, 0, 1, 0, 0, 0, 0]);
  const record = Buffer.alloc(14);
  record.writeUInt16BE(1, 0);
  record.writeUInt16BE(0x8001, 2); // IN, and this answer replaces older ones
  record.writeUInt32BE(ttl, 4);
  record.writeUInt16BE(4, 8);
  Buffer.from(address.split(".").map(Number)).copy(record, 10);
  return Buffer.concat([header, LABELS, record]);
}

// shortcut: no name-conflict probing, so two stations in one LAN both answer; add probing if that is ever needed.
function createMdns({ address, cidr, log = () => {}, createSocket = dgram.createSocket }) {
  const socket = createSocket({ type: "udp4", reuseAddr: true });
  let open = false;
  let lastSent = -Infinity;
  const send = ttl => new Promise(resolve => socket.send(answer(address, ttl), PORT, GROUP, () => resolve()));
  socket.on("error", error => { log(`Descubrimiento en la red local no disponible (${error.code || error.message}).`); open = false; try { socket.close(); } catch { /* already closed */ } });
  socket.on("message", (packet, from) => {
    // One answer a second at most: a flood of queries is not amplified.
    if (!open || !inSubnet(from.address, cidr) || !asksForUs(packet) || performance.now() - lastSent < 1000) return;
    lastSent = performance.now();
    void send(TTL_S);
  });
  return {
    start() {
      socket.bind(PORT, () => {
        try {
          socket.addMembership(GROUP, address);
          socket.setMulticastInterface(address);
          socket.setMulticastTTL(255);
          open = true;
          log(`Descubrimiento en la red local activo: ${NAME}.`);
        } catch (error) { socket.emit("error", error); }
      });
      socket.unref();
    },
    // TTL 0 tells the network to forget the name at once.
    async close() {
      if (!open) return;
      open = false;
      await send(0);
      socket.close();
    }
  };
}

module.exports = { createMdns, asksForUs, answer, NAME };
