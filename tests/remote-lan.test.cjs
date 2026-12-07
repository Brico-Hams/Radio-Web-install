"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { selectLan, inSubnet, createAddressLimiter, createConnectionGuard } = require("../remote-lan.cjs");

const ipv4 = (cidr, extra = {}) => ({ address: cidr.split("/")[0], family: "IPv4", internal: false, cidr, ...extra });
const ipv6 = { address: "fe80::1", family: "IPv6", internal: false, cidr: "fe80::1/64", scopeid: 3 };

test("only the chosen LAN subnet is accepted", () => {
  assert.equal(inSubnet("192.168.1.77", "192.168.1.10/24"), true);
  assert.equal(inSubnet("::ffff:192.168.1.77", "192.168.1.10/24"), true);
  assert.equal(inSubnet("::FFFF:192.168.1.77", "192.168.1.10/24"), true);
  for (const ip of ["192.168.2.1", "100.64.0.5", "8.8.8.8", "fe80::1", ""]) assert.equal(inSubnet(ip, "192.168.1.10/24"), false, ip);
});

test("subnet limits are exact for every kind of prefix", () => {
  for (const [ip, cidr, expected] of [
    ["10.255.255.255", "10.0.0.1/8", true], ["11.0.0.0", "10.0.0.1/8", false], ["9.255.255.255", "10.0.0.1/8", false],
    ["172.31.255.254", "172.16.0.1/12", true], ["172.32.0.1", "172.16.0.1/12", false],
    ["192.168.1.67", "192.168.1.66/30", true], ["192.168.1.68", "192.168.1.66/30", false],
    ["192.168.1.129", "192.168.1.130/25", true], ["192.168.1.127", "192.168.1.130/25", false]
  ]) assert.equal(inSubnet(ip, cidr), expected, `${ip} ${cidr}`);
});

test("malformed addresses and subnets are never inside", () => {
  for (const ip of [
    undefined, null, 0, {}, [], ["192.168.1.77"], "192.168.1", "192.168.1.256", "192.168.1.077", "192.168.1.77 ",
    " 192.168.1.77", "192.168.1.77\n", "192.168.1.77/24", "0xC0A8014D", "3232235853", "::ffff:c0a8:14d",
    "::ffff:::ffff:192.168.1.77", "::192.168.1.77", "::1", "localhost", "192.168.1.77%eth0"
  ]) assert.equal(inSubnet(ip, "192.168.1.10/24"), false, String(ip));
  for (const cidr of [undefined, null, "", "192.168.1.10", "192.168.1.10/", "192.168.1.10/33", "192.168.1.10/-1", "192.168.1.10/24 ", "x/24", "192.168.1.10/0", "fe80::1/64"]) {
    assert.equal(inSubnet("192.168.1.77", cidr), false, String(cidr));
  }
});

test("selectLan returns the only IPv4 of the chosen interface", () => {
  for (const cidr of ["192.168.1.10/24", "10.1.2.3/8", "172.16.5.4/12", "172.31.0.1/16", "192.168.0.1/16", "192.168.1.2/30"]) {
    assert.deepEqual(selectLan({ lan: [ipv6, ipv4(cidr)], other: [ipv4("10.9.9.9/24")] }, "lan"), { address: cidr.split("/")[0], cidr });
  }
  assert.deepEqual(selectLan({ lan: [ipv4("10.1.2.3/24", { family: 4 })] }, "lan"), { address: "10.1.2.3", cidr: "10.1.2.3/24" });
});

const fails = (code, interfaces, name = "lan", options) =>
  assert.throws(() => selectLan(interfaces, name, options), error => {
    assert.equal(error.code, code, JSON.stringify([interfaces, name]));
    // Fixed texts: neither names nor addresses.
    assert.doesNotMatch(error.message, /\d+\.\d+|lan0|secret/);
    return true;
  });

test("selectLan refuses missing and unknown interfaces", () => {
  for (const name of [undefined, null, "", 0, {}, ["lan"]]) fails("LAN_INTERFACE_MISSING", { lan: [ipv4("10.0.0.1/24")] }, name ?? null);
  for (const name of ["secret", "toString", "__proto__", "constructor", "LAN"]) fails("LAN_INTERFACE_UNKNOWN", { lan: [ipv4("10.0.0.1/24")] }, name);
  for (const interfaces of [undefined, null, {}, { lan: null }, { lan: "10.0.0.1/24" }]) fails("LAN_INTERFACE_UNKNOWN", interfaces);
});

test("selectLan refuses interfaces without exactly one IPv4", () => {
  for (const list of [[], [ipv6], [null], [ipv4("10.0.0.1/24"), ipv4("10.0.0.2/24")], [ipv4("10.0.0.1/24"), ipv4("8.8.8.8/24")]]) {
    fails("LAN_ADDRESS_NOT_UNIQUE", { lan: list });
  }
});

test("selectLan only accepts whole RFC1918 subnets between /30 and the size of their block", () => {
  for (const cidr of [
    "8.8.8.8/24", "100.64.0.1/24", "100.100.1.1/10", "169.254.1.1/16", "172.15.255.1/24", "172.32.0.1/24",
    "192.169.0.1/24", "192.167.1.1/24", "0.0.0.0/24", "127.0.0.1/8", "224.0.0.1/24",
    "192.168.1.10/31", "192.168.1.10/32", "10.0.0.1/7", "172.16.0.1/11", "192.168.0.1/15", "192.168.0.1/8", "10.0.0.1/0"
  ]) fails("LAN_ADDRESS_NOT_ALLOWED", { lan: [ipv4(cidr)] });
  for (const cidr of [null, undefined, "", "10.0.0.1", "10.0.0.2/24"]) fails("LAN_ADDRESS_NOT_ALLOWED", { lan: [{ ...ipv4("10.0.0.1/24"), cidr }] });
  fails("LAN_ADDRESS_NOT_ALLOWED", { lan: [ipv4("10.0.0.1/24", { internal: true })] });
});

test("loopback needs the test-only option, which allows nothing else", () => {
  const loopback = { lan: [ipv4("127.0.0.1/8", { internal: true })] };
  fails("LAN_ADDRESS_NOT_ALLOWED", loopback);
  fails("LAN_ADDRESS_NOT_ALLOWED", loopback, "lan", { allowLoopback: false });
  assert.deepEqual(selectLan(loopback, "lan", { allowLoopback: true }), { address: "127.0.0.1", cidr: "127.0.0.1/8" });
  for (const cidr of ["8.8.8.8/24", "100.64.0.1/24", "127.0.0.1/7", "127.0.0.1/32"]) {
    fails("LAN_ADDRESS_NOT_ALLOWED", { lan: [ipv4(cidr)] }, "lan", { allowLoopback: true });
  }
});

// ---- Address limiter ----

test("the limiter allows 30 requests in any minute for each address", () => {
  let clock = 0;
  const limiter = createAddressLimiter({ now: () => clock });
  for (let i = 0; i < 30; i += 1) { assert.equal(limiter.allow("10.0.0.1"), true); clock += 1000; }
  assert.equal(limiter.allow("10.0.0.1"), false);
  assert.equal(limiter.allow("::ffff:10.0.0.1"), false, "IPv4 and IPv4-mapped IPv6 are the same address");
  assert.equal(limiter.allow("10.0.0.2"), true);
  clock = 59_999;
  assert.equal(limiter.allow("10.0.0.1"), false);
  clock = 60_000;
  assert.equal(limiter.allow("10.0.0.1"), true, "only the first one has expired");
  assert.equal(limiter.allow("10.0.0.1"), false);
});

test("the limiter refuses unknown addresses and an invalid clock never removes the limit", () => {
  let clock = 0;
  const limiter = createAddressLimiter({ limit: 2, now: () => clock });
  for (const address of [undefined, null, "", "fe80::1", "x"]) assert.equal(limiter.allow(address), false);
  clock = NaN;
  assert.deepEqual([1, 2, 3].map(() => limiter.allow("10.0.0.1")), [true, true, false]);
});

test("a full limiter refuses new addresses until old ones expire, and keeps the known ones", () => {
  let clock = 0;
  const limiter = createAddressLimiter({ now: () => clock });
  for (let i = 0; i < 1024; i += 1) assert.equal(limiter.allow(`10.0.${i >> 8}.${i & 255}`), true);
  assert.equal(limiter.allow("10.9.9.9"), false);
  assert.equal(limiter.allow("10.0.0.0"), true);
  clock = 60_000;
  assert.equal(limiter.allow("10.9.9.9"), true);
});

// ---- Connection guard ----

function fakeSocket(remoteAddress) {
  const socket = new EventEmitter();
  Object.assign(socket, { remoteAddress, destroyed: false });
  socket.destroy = () => { if (!socket.destroyed) { socket.destroyed = true; socket.emit("close"); } };
  return socket;
}

test("the connection guard destroys connections from outside the subnet", () => {
  const guard = createConnectionGuard({ cidr: "10.0.0.1/24" });
  for (const address of ["10.0.1.1", "8.8.8.8", "fe80::1", undefined]) {
    const socket = fakeSocket(address);
    assert.equal(guard.accept(socket), false);
    assert.equal(socket.destroyed, true);
  }
  assert.equal(guard.accept(fakeSocket("::ffff:10.0.0.9")), true);
});

test("the connection guard limits each address and the total, and closing frees the place", () => {
  const guard = createConnectionGuard({ cidr: "10.0.0.1/24", maxTotal: 3, maxPerAddress: 2 });
  const first = fakeSocket("10.0.0.2");
  assert.equal(guard.accept(first), true);
  assert.equal(guard.accept(fakeSocket("::ffff:10.0.0.2")), true);
  const extra = fakeSocket("10.0.0.2");
  assert.equal(guard.accept(extra), false);
  assert.equal(extra.destroyed, true);
  assert.equal(guard.accept(fakeSocket("10.0.0.3")), true);
  assert.equal(guard.accept(fakeSocket("10.0.0.4")), false, "total");
  first.destroy();
  assert.equal(guard.accept(fakeSocket("10.0.0.4")), true);
});

test("the connection guard closes everything once and then accepts nothing", () => {
  const guard = createConnectionGuard({ cidr: "10.0.0.1/24" });
  const sockets = [fakeSocket("10.0.0.2"), fakeSocket("10.0.0.3")];
  for (const socket of sockets) assert.equal(guard.accept(socket), true);
  guard.shutdown();
  guard.shutdown();
  assert.ok(sockets.every(socket => socket.destroyed));
  const late = fakeSocket("10.0.0.2");
  assert.equal(guard.accept(late), false);
  assert.equal(late.destroyed, true);
});
