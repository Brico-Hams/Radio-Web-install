"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createAccessStore, initAccessStore } = require("../remote-access.cjs");
const remoteAuth = require("../remote-auth.cjs");
const v = require("./fixtures/remote-auth-v2.json");

const SPKI = v.input.spki;
const OTHER_SPKI = SPKI.replace("00:01", "01:00");
const MINUTE = 60_000;
const INVITE_INVALID = { code: "INVITE_INVALID" };
const LOGIN_REFUSED = { code: "LOGIN_REFUSED" };
const NOT_PENDING = { code: "ENROLL_NOT_PENDING" };
const MALFORMED = [undefined, null, 0, true, "", "x", "a\nb", {}, [], ["x"], "__proto__", "x".repeat(10_000)];

const bytes = text => Buffer.from(text, "base64url");
const random = size => crypto.randomBytes(size).toString("base64url");
const hmac = (code, text) => crypto.createHmac("sha256", bytes(code)).update(text).digest("base64url");
const sign = (key, message) => crypto.sign("sha256", Buffer.from(message), key.privateKey).toString("base64url");
const wrong = number => (number === "000000" ? "000001" : "000000");

function newKey(namedCurve = "prime256v1") {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve });
  return { privateKey, spki: publicKey.export({ type: "spki", format: "der" }).toString("base64url") };
}
const keyA = newKey();
const keyB = newKey();

function verifyFixture(message, signature) {
  const key = crypto.createPublicKey({ key: bytes(v.input.publicKey), type: "spki", format: "der" });
  return crypto.verify("sha256", Buffer.from(message), key, bytes(signature));
}

// Every test has its own folder, fake clocks and no timer. `env.errors` holds what onError received.
function setup(t, options = {}, storeOptions = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radicodex-auth-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  initAccessStore({
    dir, agentName: "Test agent", station: { name: "Test shack", timeZone: "Europe/Madrid", radioId: "main" },
    ...storeOptions.init
  });
  const env = { dir, clock: 1000, errors: [], ended: [], fsImpl: { ...fs } };
  env.store = createAccessStore({ dir, now: () => 1_800_000_000_000, fsImpl: env.fsImpl, ...storeOptions.open });
  env.agentId = env.store.data().agentId;
  env.op = env.store.addOperator({ callsign: "EA5AAA" });
  env.createAuth = (extra = {}) => {
    const auth = remoteAuth.createAuth({
      store: env.store, spki: SPKI, now: () => env.clock, autoSweep: false, onError: error => env.errors.push(error),
      ...options, ...extra
    });
    t.after(() => auth.close());
    return auth;
  };
  env.auth = env.createAuth();
  env.auth.onClientEnd((id, reason) => env.ended.push([id, reason]));
  env.failSaves = () => { env.fsImpl.renameSync = () => { throw Object.assign(new Error("boom"), { code: "EIO" }); }; };
  env.allowSaves = () => { env.fsImpl.renameSync = fs.renameSync; };
  env.events = () => env.store.data().audit.map(entry => entry.event);
  env.invite = (operator = env.op) => env.auth.createInvite({ operatorId: operator.id });

  // A correct request unless a field or the code is replaced.
  env.request = (invite, key, { code = invite.code, signWith = key, ...fields } = {}) => {
    const request = { inviteId: invite.id, publicKey: key.spki, clientNonce: random(32), label: "Fake phone", ...fields };
    const message = remoteAuth.enrollMessage({ agentId: env.agentId, spki: SPKI, ...request });
    return { proof: hmac(code, `client\n${message}`), signature: sign(signWith, message), ...request };
  };
  env.enroll = (invite, key, changes) => {
    const request = env.request(invite, key, changes);
    return { ...env.auth.startEnroll(request), request };
  };
  env.statusRequest = (started, key) => ({
    inviteId: started.request.inviteId,
    signature: sign(key, remoteAuth.statusMessage({
      inviteId: started.request.inviteId, agentId: env.agentId, spki: SPKI,
      clientNonce: started.request.clientNonce, serverNonce: started.serverNonce
    }))
  });
  env.status = (started, key) => env.auth.enrollStatus(env.statusRequest(started, key));
  env.addClient = (key, operator = env.op) => ({
    ...env.store.addClient({ operatorId: operator.id, publicKey: key.spki, label: "Fake PC" }), key
  });
  env.signed = (client, { signWith = client.key, challenge = env.auth.challenge(client.id).challenge, ...fields } = {}) => ({
    challenge, clientId: client.id,
    signature: sign(signWith, remoteAuth.sessionMessage({
      challenge, clientId: client.id, agentId: env.agentId, spki: SPKI, ...fields
    }))
  });
  env.login = (client, changes) => env.auth.openSession(env.signed(client, changes));
  return env;
}

function withClient(t, ...options) {
  const env = setup(t, ...options);
  env.a = env.addClient(keyA);
  return env;
}

// Confirms that exactly `used` failures were counted: the rest of the five must kill the invitation.
function assertFailuresUsed(env, invite, used) {
  for (let i = used; i < 4; i += 1) assert.throws(() => env.enroll(invite, keyA, { code: random(16) }), INVITE_INVALID);
  assert.ok(env.enroll(invite, keyA).number);
}

// Counts the calls to trim() on this exact text. `action` must be synchronous: the original is always restored before
// any other test can run, and other texts behave as usual.
function countTrims(text, action) {
  const { trim } = String.prototype;
  let count = 0;
  String.prototype.trim = function () {
    if (String(this) === text) count += 1;
    return trim.call(this);
  };
  try {
    action();
  } finally {
    String.prototype.trim = trim;
  }
  return count;
}

// ---- Fixed examples ----

test("messages, proofs and number match the fixed examples", () => {
  assert.equal(v.testOnly, true);
  assert.ok(Array.isArray(v.notes) && v.notes.length > 0);
  assert.equal(remoteAuth.enrollMessage(v.input), v.enrollMessage);
  assert.equal(remoteAuth.statusMessage(v.statusInput), v.statusMessage);
  assert.equal(remoteAuth.sessionMessage(v.sessionInput), v.sessionMessage);
  assert.equal(remoteAuth.compareNumber(v.enrollMessage, v.serverNonce), v.number);
  assert.match(v.number, /^\d{6}$/);
  for (const { serverNonce, number } of v.numbers) {
    assert.equal(remoteAuth.compareNumber(v.enrollMessage, serverNonce), number);
    assert.match(number, /^\d{6}$/);
  }
  assert.ok(v.numbers.length >= 2 && v.numbers.some(item => item.number.startsWith("0")));
  assert.equal(hmac(v.code, `client\n${v.enrollMessage}`), v.proof);
  assert.equal(hmac(v.code, `server\n${v.enrollMessage}\n${v.serverNonce}`), v.serverProof);
  for (const [message, signature] of [
    [v.enrollMessage, v.enrollSignature], [v.statusMessage, v.statusSignature], [v.sessionMessage, v.sessionSignature]
  ]) {
    assert.equal(verifyFixture(message, signature), true);
    assert.equal(verifyFixture(`${message}\n`, signature), false);
  }
  const values = { ...v.input, ...v.sessionInput, ...v };
  for (const [name, size] of Object.entries(v.byteLengths)) {
    assert.equal(bytes(values[name]).length, size, name);
    assert.equal(bytes(values[name]).toString("base64url"), values[name], name);
  }
  assert.doesNotMatch(JSON.stringify(v), /PRIVATE KEY/);
});

test("the module accepts the fixed examples from start to finish", t => {
  const fromHex = id => Buffer.from(id.split("_")[1], "hex");
  const storeIds = { agt: fromHex(v.input.agentId), cl: fromHex(v.sessionInput.clientId) };
  const env = setup(t, {}, {
    init: { randomBytes: () => Buffer.from(storeIds.agt) },
    open: { randomBytes: () => Buffer.from(storeIds.cl) }
  });
  const next = { 8: [fromHex(v.input.inviteId)], 16: [bytes(v.code)], 32: [bytes(v.serverNonce), bytes(v.sessionInput.challenge)] };
  env.auth = env.createAuth({ randomBytes: size => next[size].shift() ?? crypto.randomBytes(size) });
  // createAuth must not use up the fixed values before they are needed.
  const invite = env.invite();
  assert.deepEqual([invite.id, invite.code], [v.input.inviteId, v.code]);
  const { publicKey, clientNonce, inviteId } = v.input;
  assert.deepEqual(
    env.auth.startEnroll({ inviteId, publicKey, clientNonce, proof: v.proof, signature: v.enrollSignature, label: "Fake phone" }),
    { serverNonce: v.serverNonce, serverProof: v.serverProof, number: v.number }
  );
  env.auth.confirmEnroll(inviteId, v.number);
  assert.deepEqual(env.auth.enrollStatus({ inviteId, signature: v.statusSignature }),
    { state: "active", clientId: v.sessionInput.clientId });
  const { challenge, clientId } = v.sessionInput;
  assert.equal(env.auth.challenge(clientId).challenge, challenge);
  const { token } = env.auth.openSession({ challenge, clientId, signature: v.sessionSignature });
  assert.deepEqual(env.auth.authenticate(token), { clientId, operatorId: env.op.id });
});

test("message fields must be text without line breaks, spaces or other special characters", () => {
  const builders = [["enrollMessage", v.input], ["statusMessage", v.statusInput], ["sessionMessage", v.sessionInput]];
  for (const [name, input] of builders) {
    for (const field of Object.keys(input)) {
      for (const bad of ["a\nb", "a\rb", "a\n", "", "a b", "é", "a b", undefined, null, 1, ["x"]]) {
        assert.throws(() => remoteAuth[name]({ ...input, [field]: bad }), { code: "FIELD_INVALID" }, `${name} ${field}`);
      }
    }
  }
  for (const bad of ["x", `${v.serverNonce}\n`, undefined]) {
    assert.throws(() => remoteAuth.compareNumber(v.enrollMessage, bad), { code: "FIELD_INVALID" });
  }
  for (const bad of [undefined, 1, "", {}]) {
    assert.throws(() => remoteAuth.compareNumber(bad, v.serverNonce), { code: "FIELD_INVALID" });
  }
});

test("createAuth needs a valid agent pin", t => {
  const env = setup(t);
  for (const spki of [undefined, "", SPKI.toLowerCase(), `${SPKI}\n`, SPKI.slice(3)]) {
    assert.throws(() => env.createAuth({ spki }), { code: "FIELD_INVALID" });
  }
});

// ---- Enrolment ----

test("a client is active only after the number is confirmed", t => {
  const env = setup(t);
  const invite = env.invite();
  const started = env.enroll(invite, keyA);
  assert.equal(env.store.findClientByKey(keyA.spki), null);
  assert.deepEqual(env.status(started, keyA), { state: "pending" });
  assert.throws(() => env.auth.confirmEnroll(invite.id, wrong(started.number)), { code: "NUMBER_MISMATCH" });
  assert.equal(env.status(started, keyA).state, "rejected");
  assert.equal(env.store.findClientByKey(keyA.spki), null);
  assert.throws(() => env.auth.confirmEnroll(invite.id, started.number), NOT_PENDING);
  assert.deepEqual(env.events(), ["enroll-rejected"]);
  assert.deepEqual(env.auth.pending(), []);
});

test("a confirmed client can log in and read its result", t => {
  const env = setup(t);
  const invite = env.invite();
  assert.match(invite.id, /^inv_[0-9a-f]{16}$/);
  assert.equal(bytes(invite.code).length, 16);
  assert.equal(invite.expiresAt, env.clock + 5 * MINUTE);
  const started = env.enroll(invite, keyA, { label: "  Fake phone " });
  const { request } = started;
  const message = remoteAuth.enrollMessage({ agentId: env.agentId, spki: SPKI, ...request });
  assert.equal(started.serverProof, hmac(invite.code, `server\n${message}\n${started.serverNonce}`));
  assert.equal(started.number, remoteAuth.compareNumber(message, started.serverNonce));
  const item = { inviteId: invite.id, operatorId: env.op.id, label: "Fake phone", number: started.number, existingClient: null };
  assert.deepEqual(env.auth.pending(), [item]);
  env.auth.pending()[0].number = "changed";
  assert.deepEqual(env.auth.pending(), [item]);

  const { clientId } = env.auth.confirmEnroll(invite.id, started.number);
  assert.deepEqual(env.store.findClientByKey(keyA.spki),
    { id: clientId, operatorId: env.op.id, publicKey: keyA.spki, label: "Fake phone", status: "active" });
  assert.deepEqual(env.status(started, keyA), { state: "active", clientId });
  assert.deepEqual(env.auth.pending(), []);
  const { event, operatorId, clientId: audited } = env.store.data().audit[0];
  assert.deepEqual([event, operatorId, audited], ["enroll-confirmed", env.op.id, clientId]);
  // A repeat (double click, lost answer) gets the same answer and changes nothing; a wrong number does not.
  assert.deepEqual(env.auth.confirmEnroll(invite.id, started.number), { clientId });
  for (const action of [() => env.auth.confirmEnroll(invite.id, "x"), () => env.auth.confirmEnroll(invite.id), () => env.auth.rejectEnroll(invite.id)]) {
    assert.throws(action, NOT_PENDING);
  }
  assert.equal(env.store.findClientByKey(keyA.spki).status, "active");
  assert.equal(env.store.data().audit.length, 1);
  assert.equal(env.store.data().clients.length, 1);
  assert.equal(env.auth.hasSession(clientId), false);
  assert.ok(env.login({ id: clientId, key: keyA }).token);
  assert.deepEqual(env.errors, []);
});

test("the administrator can reject an enrolment", t => {
  const env = setup(t);
  const invite = env.invite();
  for (const id of MALFORMED) assert.throws(() => env.auth.rejectEnroll(id), NOT_PENDING);
  for (const id of [invite.id, ...MALFORMED]) {
    assert.throws(() => env.auth.confirmEnroll(id, "000000"), NOT_PENDING);
  }
  const started = env.enroll(invite, keyA);
  env.auth.rejectEnroll(invite.id);
  assert.deepEqual(env.status(started, keyA), { state: "rejected" });
  assert.throws(() => env.auth.confirmEnroll(invite.id, started.number), NOT_PENDING);
  assert.deepEqual(env.events(), ["enroll-rejected"]);
  assert.equal(env.store.data().clients.length, 0);
});

test("the administrator can cancel an invitation that has not started", t => {
  const env = setup(t);
  const codes = [];
  env.auth = env.createAuth({
    randomBytes: size => {
      const value = crypto.randomBytes(size);
      if (size === 16) codes.push(value);
      return value;
    }
  });
  const invites = Array.from({ length: 20 }, () => env.invite());
  assert.throws(() => env.invite(), { code: "INVITE_LIMIT" });
  const [first, second, expired] = invites;
  const request = env.request(first, keyA);
  env.auth.rejectEnroll(first.id);
  assert.deepEqual(codes.map(code => code.every(byte => byte === 0)), [true, ...Array(19).fill(false)]);
  assert.throws(() => env.auth.startEnroll(request), INVITE_INVALID);
  assert.throws(() => env.auth.enrollStatus({ inviteId: first.id, signature: sign(keyA, "x") }), INVITE_INVALID);
  assert.throws(() => env.auth.rejectEnroll(first.id), NOT_PENDING);
  assert.throws(() => env.auth.confirmEnroll(first.id, "000000"), NOT_PENDING);
  const [entry] = env.store.data().audit;
  assert.deepEqual([entry.event, entry.operatorId, env.events().length], ["enroll-rejected", env.op.id, 1]);
  env.invite();
  assert.throws(() => env.invite(), { code: "INVITE_LIMIT" });

  // A failed audit save does not bring the invitation back.
  env.failSaves();
  env.auth.rejectEnroll(second.id);
  env.allowSaves();
  assert.deepEqual(env.errors.map(error => error.code), ["EIO"]);
  assert.throws(() => env.enroll(second, keyA), INVITE_INVALID);

  // Expired, even without a sweep.
  env.clock += 5 * MINUTE;
  assert.throws(() => env.auth.rejectEnroll(expired.id), NOT_PENDING);
  assert.deepEqual(env.events(), ["enroll-rejected"]);
});

test("cancelled invitations do not count towards the total limit", t => {
  const env = setup(t);
  for (let i = 0; i < 101; i += 1) env.auth.rejectEnroll(env.invite().id);
  assert.ok(env.invite().id);
});

test("any malformed number counts as a wrong one", t => {
  const env = setup(t);
  for (const bad of [undefined, null, 1, "", "é".repeat(6), "é".repeat(3), {}]) {
    const invite = env.invite();
    env.enroll(invite, keyA);
    assert.throws(() => env.auth.confirmEnroll(invite.id, bad), { code: "NUMBER_MISMATCH" });
    assert.throws(() => env.auth.confirmEnroll(invite.id, bad), NOT_PENDING);
  }
});

test("an invitation stops after five failures", t => {
  const env = setup(t);
  const invite = env.invite();
  for (let i = 0; i < 5; i += 1) {
    assert.throws(() => env.enroll(invite, keyA, { code: random(16) }), INVITE_INVALID);
  }
  assert.throws(() => env.enroll(invite, keyA), INVITE_INVALID);
  const other = env.invite();
  for (let i = 0; i < 4; i += 1) assert.throws(() => env.enroll(other, keyA, { code: random(16) }), INVITE_INVALID);
  assert.ok(env.enroll(other, keyA).number);
  assert.deepEqual(env.events(), []);
});

test("every wrong field counts as a failure and gives the same error", t => {
  const env = setup(t);
  const other = env.store.addOperator({ callsign: "EA5BBB" });
  const taken = newKey();
  env.addClient(taken, other);
  const revoked = newKey();
  env.store.revokeClient(env.addClient(revoked).id);
  const compressed = crypto.createECDH("prime256v1");
  compressed.generateKeys();
  const compressedKey = Buffer.concat([
    Buffer.from("3039301306072a8648ce3d020106082a8648ce3d030107032200", "hex"), compressed.getPublicKey(null, "compressed")
  ]).toString("base64url");
  // OpenSSL reads this form (0x06 or 0x07 instead of 0x04), so the signature would be valid.
  const hybrid = bytes(keyA.spki);
  hybrid[26] = 6 + (hybrid.at(-1) & 1);
  // A correctly shaped text whose point is not on the curve.
  const offCurve = bytes(keyA.spki);
  offCurve.fill(1, 27);

  const good = invite => env.request(invite, keyA);
  const replace = (field, value) => invite => ({ ...good(invite), [field]: value });
  const cases = {
    "wrong code": invite => env.request(invite, keyA, { code: random(16) }),
    "wrong signer": invite => env.request(invite, keyA, { signWith: keyB }),
    "another operator's key": invite => env.request(invite, taken),
    "revoked client's key": invite => env.request(invite, revoked),
    "compressed key": invite => env.request(invite, { ...keyA, spki: compressedKey }),
    "hybrid key": invite => env.request(invite, { ...keyA, spki: hybrid.toString("base64url") }),
    "P-384 key": invite => env.request(invite, newKey("secp384r1")),
    "point off the curve": invite => env.request(invite, { ...keyA, spki: offCurve.toString("base64url") }),
    "nonce of 31 bytes": invite => env.request(invite, keyA, { clientNonce: random(31) }),
    "nonce of 33 bytes": invite => env.request(invite, keyA, { clientNonce: random(33) }),
    "padded nonce": invite => env.request(invite, keyA, { clientNonce: `${random(32)}=` }),
    "non-canonical nonce": invite => env.request(invite, keyA, { clientNonce: `${"A".repeat(42)}B` }),
    "nonce with a line break": invite => ({ ...good(invite), clientNonce: `${random(32)}\n` }),
    "long proof": invite => ({ ...good(invite), proof: random(33) }),
    "short proof": invite => ({ ...good(invite), proof: random(31) }),
    "padded proof": invite => { const r = good(invite); return { ...r, proof: `${r.proof}=` }; },
    "padded signature": invite => { const r = good(invite); return { ...r, signature: `${r.signature}=` }; },
    "raw (r, s) signature": invite => {
      const request = good(invite);
      const message = remoteAuth.enrollMessage({ agentId: env.agentId, spki: SPKI, ...request });
      const key = { key: keyA.privateKey, dsaEncoding: "ieee-p1363" };
      return { ...request, signature: crypto.sign("sha256", Buffer.from(message), key).toString("base64url") };
    }
  };
  for (const field of ["publicKey", "clientNonce", "proof", "signature", "label"]) {
    for (const bad of MALFORMED) {
      if (field === "label" && ["x", "__proto__"].includes(bad)) continue;
      cases[`${field}: ${typeof bad} ${String(JSON.stringify(bad)).slice(0, 12)}`] = replace(field, bad);
    }
  }
  for (const [name, build] of Object.entries(cases)) {
    const invite = env.invite();
    assert.throws(() => env.auth.startEnroll(build(invite)), INVITE_INVALID, name);
    for (let i = 0; i < 4; i += 1) assert.throws(() => env.enroll(invite, keyA, { code: random(16) }), INVITE_INVALID);
    assert.throws(() => env.enroll(invite, keyA), INVITE_INVALID, `${name} must count as a failure`);
  }
  assert.deepEqual([env.auth.pending(), env.events(), env.errors], [[], [], []]);
});

test("labels follow the same rule as the access store", t => {
  const env = setup(t);
  const labels = [
    "x", " x ", "x".repeat(40), "x".repeat(41), ` ${"x".repeat(40)} `, "\u{1F4FB}".repeat(40), "\u{1F4FB}".repeat(41),
    "", "  ", "a\nb", "a\tb", "a\u0000", "a‮b", "a b", "a b", "a\uD800", "é中"
  ];
  let accepted = 0;
  for (const label of labels) {
    let stored = null;
    try { stored = env.store.addClient({ operatorId: env.op.id, publicKey: newKey().spki, label }).label; } catch { /* refused */ }
    const invite = env.invite();
    if (stored === null) {
      assert.throws(() => env.enroll(invite, keyA, { label }), INVITE_INVALID, JSON.stringify(label));
      for (let i = 0; i < 4; i += 1) assert.throws(() => env.enroll(invite, keyA, { label }), INVITE_INVALID);
    } else {
      accepted += 1;
      env.enroll(invite, keyA, { label });
      assert.equal(env.auth.pending()[0].label, stored);
      env.auth.rejectEnroll(invite.id);
    }
  }
  assert.ok(accepted > 3 && accepted < labels.length - 3);
});

test("an unknown invitation looks the same as a known one and malformed requests are safe", t => {
  const env = setup(t);
  const invite = env.invite();
  const capture = action => {
    try { action(); } catch (error) { return [error.name, error.code, error.message, Object.keys(error), error.cause]; }
    return null;
  };
  const known = capture(() => env.enroll(invite, keyA, { code: random(16) }));
  assert.equal(known[1], "INVITE_INVALID");
  const unknown = { id: "inv_0000000000000000", code: random(16) };
  assert.deepEqual(capture(() => env.enroll(unknown, keyA)), known);
  for (const bad of MALFORMED) {
    assert.deepEqual(capture(() => env.auth.startEnroll(bad)), known);
    assert.deepEqual(capture(() => env.auth.enrollStatus(bad)), known);
    assert.deepEqual(capture(() => env.auth.startEnroll({ ...env.request(unknown, keyA), inviteId: bad })), known);
    assert.deepEqual(capture(() => env.auth.enrollStatus({ inviteId: bad, signature: random(70) })), known);
  }
  // Only the first request named the invitation.
  assertFailuresUsed(env, invite, 1);
});

test("the proof is computed for unknown invitations too, before any work with the key", t => {
  const env = setup(t);
  const invite = env.invite();
  const calls = [];
  for (const name of ["createHmac", "timingSafeEqual", "verify", "createPublicKey"]) {
    const original = crypto[name];
    t.mock.method(crypto, name, (...args) => { calls.push(name); return original.apply(crypto, args); });
  }
  const record = request => {
    calls.length = 0;
    assert.throws(() => env.auth.startEnroll(request), INVITE_INVALID);
    return [...calls];
  };
  const unknown = { id: "inv_0000000000000000", code: random(16) };
  const expected = ["createHmac", "timingSafeEqual"];
  const requests = [
    env.request(invite, keyA, { code: random(16) }), env.request(unknown, keyA),
    { ...env.request(unknown, keyA), proof: "x" }, { ...env.request(invite, keyA), proof: "x" }
  ];
  for (const request of requests) assert.deepEqual(record(request), expected);
  env.enroll(invite, keyA);
  assert.deepEqual(record(env.request(invite, keyA)), expected);
});

test("the label is not read until the proof is correct", t => {
  const env = setup(t);
  const label = `${" ".repeat(1000)}${"x".repeat(41)}`;
  const unknown = { id: "inv_0000000000000000", code: random(16) };
  const wrongRequests = invite => {
    const request = env.request(invite, keyA, { label });
    return [
      env.request(invite, keyA, { label, code: random(16) }), { ...request, proof: "x" },
      { ...request, publicKey: "x" }, { ...request, clientNonce: "x" }
    ];
  };
  const refuse = request => assert.throws(() => env.auth.startEnroll(request), INVITE_INVALID);
  const invite = env.invite();
  for (const request of [...wrongRequests(invite), ...wrongRequests(unknown)]) {
    assert.equal(countTrims(label, () => refuse(request)), 0);
  }
  // With a correct proof it is read once, and it is the fifth failure.
  const last = env.request(invite, keyA, { label });
  assert.equal(countTrims(label, () => refuse(last)), 1);
  assert.throws(() => env.enroll(invite, keyA), INVITE_INVALID);
});

test("status and login do the same signature work for unknown values", t => {
  const env = withClient(t);
  const invite = env.invite();
  env.enroll(invite, keyB);
  const requests = [
    env.signed(env.a, { signWith: keyB }),
    env.signed(env.a, { challenge: random(32) }),
    env.signed({ id: "cl_0000000000000000", key: keyB })
  ];
  let count = 0;
  const { verify } = crypto;
  t.mock.method(crypto, "verify", (...args) => { count += 1; return verify.apply(crypto, args); });
  for (const request of requests) {
    count = 0;
    assert.throws(() => env.auth.openSession(request), LOGIN_REFUSED);
    assert.equal(count, 1);
  }
  for (const inviteId of [invite.id, "inv_0000000000000000"]) {
    count = 0;
    assert.throws(() => env.auth.enrollStatus({ inviteId, signature: sign(keyA, "x") }), INVITE_INVALID);
    assert.equal(count, 1);
  }
});

test("an invitation in use cannot be started, changed or cancelled by others", t => {
  const env = setup(t);
  const invite = env.invite();
  const started = env.enroll(invite, keyA);
  const before = env.auth.pending();
  for (let i = 0; i < 6; i += 1) {
    assert.throws(() => env.enroll(invite, keyB), INVITE_INVALID);
    assert.throws(() => env.enroll(invite, keyB, { code: random(16) }), INVITE_INVALID);
    assert.throws(() => env.auth.startEnroll(started.request), INVITE_INVALID);
    assert.throws(() => env.auth.startEnroll({ inviteId: invite.id }), INVITE_INVALID);
    assert.throws(() => env.status(started, keyB), INVITE_INVALID);
  }
  assert.deepEqual(env.auth.pending(), before);
  const { clientId } = env.auth.confirmEnroll(invite.id, started.number);
  assert.deepEqual(env.status(started, keyA), { state: "active", clientId });
  assert.throws(() => env.enroll(invite, keyA), INVITE_INVALID);
});

test("the code is erased after a successful start, after five failures and when closing", t => {
  const env = setup(t);
  const secrets = [];
  const auth = env.createAuth({
    randomBytes: size => {
      const value = crypto.randomBytes(size);
      if (size === 16) secrets.push(value);
      return value;
    }
  });
  env.auth = auth;
  const erased = count => secrets.filter(value => value.every(byte => byte === 0)).length === count;
  const [first, second, third, fourth] = [env.invite(), env.invite(), env.invite(), env.invite()];
  assert.ok(erased(0));
  env.enroll(first, keyA);
  assert.ok(erased(1));
  for (let i = 0; i < 5; i += 1) assert.throws(() => env.enroll(second, keyA, { code: random(16) }), INVITE_INVALID);
  assert.ok(erased(2));
  assert.ok(third.id !== fourth.id);
  env.clock += 5 * MINUTE;
  auth.sweep();
  assert.ok(erased(4));
  env.invite();
  assert.ok(erased(4));
  auth.close();
  assert.ok(erased(5));
});

test("a code expires after exactly five minutes", t => {
  const env = setup(t);
  const [first, second] = [env.invite(), env.invite()];
  env.clock += 5 * MINUTE - 1;
  assert.ok(env.enroll(first, keyA).number);
  env.clock += 1;
  assert.throws(() => env.enroll(second, keyB), INVITE_INVALID);
});

test("waiting for confirmation expires with the invitation", t => {
  const env = setup(t);
  const [first, second] = [env.invite(), env.invite()];
  env.clock += 4 * MINUTE;
  const a = env.enroll(first, keyA);
  const b = env.enroll(second, keyB);
  env.clock += MINUTE - 1;
  assert.deepEqual(env.status(a, keyA), { state: "pending" });
  const { clientId } = env.auth.confirmEnroll(first.id, a.number);
  env.clock += 1;
  assert.deepEqual(env.auth.pending(), []);
  assert.throws(() => env.auth.confirmEnroll(second.id, b.number), NOT_PENDING);
  assert.throws(() => env.auth.rejectEnroll(second.id), NOT_PENDING);
  assert.equal(env.store.findClientByKey(keyB.spki), null);
  env.auth.sweep();
  assert.deepEqual(env.status(b, keyB), { state: "expired" });
  assert.deepEqual(env.status(a, keyA), { state: "active", clientId });
  env.clock += MINUTE - 1;
  assert.deepEqual(env.status(b, keyB), { state: "expired" });
  env.clock += 1;
  // Also without a sweep.
  assert.throws(() => env.status(a, keyA), INVITE_INVALID);
  assert.throws(() => env.status(b, keyB), INVITE_INVALID);
});

test("the status needs the client's signature over this exact enrolment", t => {
  const env = setup(t);
  const [first, second, unused] = [env.invite(), env.invite(), env.invite()];
  const a = env.enroll(first, keyA);
  const b = env.enroll(second, keyA);
  const request = env.statusRequest(a, keyA);
  for (const signature of [...MALFORMED, `${request.signature}=`, a.request.signature, env.statusRequest(b, keyA).signature]) {
    assert.throws(() => env.auth.enrollStatus({ ...request, signature }), INVITE_INVALID);
  }
  for (const inviteId of [second.id, unused.id]) {
    assert.throws(() => env.auth.enrollStatus({ ...request, inviteId }), INVITE_INVALID);
  }
  // A started enrolment is never affected, whatever the number of wrong status requests.
  assert.deepEqual(env.auth.enrollStatus(request), { state: "pending" });
});

test("a client that is no longer active is never reported as active", t => {
  for (const stop of ["revokeClient", "suspendAllClients", "revokeOperator", "deleteOperator"]) {
    const env = setup(t);
    const invite = env.invite();
    const started = env.enroll(invite, keyA);
    const { clientId } = env.auth.confirmEnroll(invite.id, started.number);
    env.store[stop](stop.endsWith("Operator") ? env.op.id : clientId);
    assert.deepEqual(env.status(started, keyA), { state: "rejected" }, stop);
  }
});

test("a client of the same operator can enrol again and keeps its ID and label", t => {
  const env = withClient(t);
  for (const suspended of [false, true]) {
    if (suspended) env.store.suspendAllClients();
    const invite = env.invite();
    const started = env.enroll(invite, keyA, { label: "Another label" });
    assert.deepEqual(env.auth.pending(), [{
      inviteId: invite.id, operatorId: env.op.id, label: "Fake PC", number: started.number, existingClient: env.a.id
    }]);
    assert.equal(env.store.findClientByKey(keyA.spki).status, suspended ? "suspended" : "active");
    assert.deepEqual(env.auth.confirmEnroll(invite.id, started.number), { clientId: env.a.id });
    assert.deepEqual(env.status(started, keyA), { state: "active", clientId: env.a.id });
    const { key: _key, ...expected } = env.a;
    assert.deepEqual(env.store.data().clients, [expected]);
  }
  assert.deepEqual(env.events(), ["enroll-confirmed", "enroll-confirmed"]);
});

test("the operator must be active to create, start and confirm an invitation", t => {
  const env = setup(t);
  for (const stop of ["revokeOperator", "deleteOperator"]) {
    const operator = env.store.addOperator({ callsign: "EA5BBB" });
    const [first, second] = [env.invite(operator), env.invite(operator)];
    const started = env.enroll(first, keyA);
    env.store[stop](operator.id);
    assert.throws(() => env.invite(operator), { code: "OPERATOR_NOT_ACTIVE" });
    for (let i = 0; i < 6; i += 1) assert.throws(() => env.enroll(second, keyB), INVITE_INVALID);
    assert.throws(() => env.auth.confirmEnroll(first.id, started.number), { code: "OPERATOR_NOT_ACTIVE" });
    assert.deepEqual(env.status(started, keyA), { state: "rejected" });
    assert.throws(() => env.auth.confirmEnroll(first.id, started.number), NOT_PENDING);
  }
  for (const bad of MALFORMED) {
    assert.throws(() => env.auth.createInvite({ operatorId: bad }), { code: "OPERATOR_NOT_ACTIVE" });
  }
  assert.throws(() => env.auth.createInvite(), { code: "OPERATOR_NOT_ACTIVE" });
  assert.equal(env.store.data().clients.length, 0);
});

test("starts refused because of the operator do not count as failures", t => {
  const env = setup(t);
  let inactive = false;
  env.auth = env.createAuth({
    store: { ...env.store, getOperator: id => (inactive ? null : env.store.getOperator(id)) }
  });
  const invite = env.invite();
  inactive = true;
  for (let i = 0; i < 6; i += 1) assert.throws(() => env.enroll(invite, keyA), INVITE_INVALID);
  inactive = false;
  assertFailuresUsed(env, invite, 0);
});

test("key conflicts are checked again when confirming", t => {
  const env = setup(t);
  const other = env.store.addOperator({ callsign: "EA5BBB" });
  const keys = [newKey(), newKey(), newKey()];
  const invites = keys.map(() => env.invite());
  const started = invites.map((invite, i) => env.enroll(invite, keys[i]));
  const taken = env.addClient(keys[0], other);
  const revoked = env.addClient(keys[1]);
  env.store.revokeClient(revoked.id);
  const existing = env.addClient(keys[2]);
  env.store.suspendAllClients();
  assert.deepEqual(env.auth.pending().map(item => item.existingClient), [null, null, existing.id]);

  assert.throws(() => env.auth.confirmEnroll(invites[0].id, started[0].number), { code: "KEY_IN_USE" });
  assert.throws(() => env.auth.confirmEnroll(invites[1].id, started[1].number), { code: "CLIENT_REVOKED" });
  for (const i of [0, 1]) assert.deepEqual(env.status(started[i], keys[i]), { state: "rejected" });
  assert.deepEqual(env.auth.confirmEnroll(invites[2].id, started[2].number), { clientId: existing.id });
  assert.deepEqual(env.store.data().clients.map(client => [client.id, client.status]),
    [[taken.id, "suspended"], [revoked.id, "revoked"], [existing.id, "active"]]);
});

test("if saving fails nothing becomes active and confirming can be tried again", t => {
  const env = withClient(t);
  env.store.suspendAllClients();
  for (const key of [keyA, keyB]) {
    const invite = env.invite();
    const started = env.enroll(invite, key);
    env.failSaves();
    assert.throws(() => env.auth.confirmEnroll(invite.id, started.number), { code: "ENROLL_NOT_SAVED" });
    assert.notEqual(env.store.findClientByKey(key.spki)?.status, "active");
    assert.deepEqual(env.status(started, key), { state: "pending" });
    env.allowSaves();
    const { clientId } = env.auth.confirmEnroll(invite.id, started.number);
    assert.deepEqual(env.status(started, key), { state: "active", clientId });
  }
  assert.deepEqual(env.events(), ["enroll-confirmed", "enroll-confirmed"]);

  const late = env.invite();
  const started = env.enroll(late, newKey());
  env.failSaves();
  assert.throws(() => env.auth.confirmEnroll(late.id, started.number), { code: "ENROLL_NOT_SAVED" });
  env.allowSaves();
  env.clock += 5 * MINUTE;
  assert.throws(() => env.auth.confirmEnroll(late.id, started.number), NOT_PENDING);
});

test("a store listener that throws does not undo a confirmation", t => {
  const env = withClient(t);
  env.store.suspendAllClients();
  const boom = new Error("listener");
  env.store.onChange(() => { throw boom; });
  for (const key of [keyA, keyB]) {
    const invite = env.invite();
    const started = env.enroll(invite, key);
    const { clientId } = env.auth.confirmEnroll(invite.id, started.number);
    assert.equal(env.store.findClientByKey(key.spki).status, "active");
    assert.deepEqual(env.status(started, key), { state: "active", clientId });
  }
  assert.deepEqual(env.errors, [boom, boom]);
  assert.deepEqual(env.events(), ["enroll-confirmed", "enroll-confirmed"]);
});

test("confirming happens only once even if a store listener calls back or revokes the client", t => {
  const env = setup(t);
  const invite = env.invite();
  const started = env.enroll(invite, keyA);
  const codes = [];
  let once = true;
  env.store.onChange(([clientId]) => {
    if (!once) return;
    once = false;
    for (const action of [() => env.auth.confirmEnroll(invite.id, started.number), () => env.auth.rejectEnroll(invite.id)]) {
      try { action(); codes.push("ok"); } catch (error) { codes.push(error.code); }
    }
    assert.deepEqual(env.status(started, keyA), { state: "pending" });
    env.store.revokeClient(clientId);
    throw new Error("listener");
  });
  const { clientId } = env.auth.confirmEnroll(invite.id, started.number);
  assert.deepEqual(codes, ["ENROLL_NOT_PENDING", "ENROLL_NOT_PENDING"]);
  assert.deepEqual(env.store.data().clients.map(client => [client.id, client.status]), [[clientId, "revoked"]]);
  assert.deepEqual(env.status(started, keyA), { state: "rejected" });
  assert.deepEqual(env.errors.map(error => error.message), ["listener"]);
});

test("a failed audit save does not undo the decision", t => {
  const env = withClient(t);
  // An active client needs no change in the store, so only the audit save fails.
  const [first, second, third] = [env.invite(), env.invite(), env.invite()];
  const a = env.enroll(first, keyA);
  const b = env.enroll(second, keyB);
  const c = env.enroll(third, keyB);
  env.failSaves();
  assert.deepEqual(env.auth.confirmEnroll(first.id, a.number), { clientId: env.a.id });
  env.auth.rejectEnroll(second.id);
  assert.throws(() => env.auth.confirmEnroll(third.id, wrong(c.number)), { code: "NUMBER_MISMATCH" });
  assert.deepEqual(env.status(a, keyA), { state: "active", clientId: env.a.id });
  assert.deepEqual([env.status(b, keyB), env.status(c, keyB)], [{ state: "rejected" }, { state: "rejected" }]);
  assert.deepEqual(env.errors.map(error => error.code), ["EIO", "EIO", "EIO"]);
  assert.deepEqual(env.events(), []);
  // A broken onError callback cannot break the decision either.
  env.auth = env.createAuth({ onError: () => { throw new Error("onError"); } });
  const invite = env.invite();
  const started = env.enroll(invite, keyA);
  assert.deepEqual(env.auth.confirmEnroll(invite.id, started.number), { clientId: env.a.id });
});

test("at most 20 invitations are live, and finished ones are limited too", t => {
  const env = setup(t);
  const invites = Array.from({ length: 20 }, () => env.invite());
  assert.throws(() => env.invite(), { code: "INVITE_LIMIT" });
  const started = env.enroll(invites[0], keyA);
  assert.throws(() => env.invite(), { code: "INVITE_LIMIT" });
  env.auth.rejectEnroll(invites[0].id);
  env.invite();
  assert.throws(() => env.invite(), { code: "INVITE_LIMIT" });
  assert.deepEqual(env.status(started, keyA), { state: "rejected" });
  for (let i = 0; i < 5; i += 1) assert.throws(() => env.enroll(invites[1], keyA, { code: random(16) }), INVITE_INVALID);
  env.invite();
  assert.throws(() => env.invite(), { code: "INVITE_LIMIT" });
  // Expired invitations never count, even without a sweep and while their result can still be read.
  const waiting = env.enroll(invites[2], keyB);
  env.clock += 5 * MINUTE;
  for (let i = 0; i < 20; i += 1) env.invite();
  assert.deepEqual(env.status(waiting, keyB), { state: "expired" });
  assert.throws(() => env.invite(), { code: "INVITE_LIMIT" });

  env.clock += 10 * MINUTE;
  const rejected = [];
  for (let i = 0; i < 100; i += 1) {
    const invite = env.invite();
    rejected.push(env.enroll(invite, keyA));
    env.auth.rejectEnroll(invite.id);
  }
  assert.throws(() => env.invite(), { code: "INVITE_LIMIT" });
  // Results are never dropped early to make room.
  assert.deepEqual(env.status(rejected[0], keyA), { state: "rejected" });
  env.clock += 6 * MINUTE;
  assert.ok(env.invite().id);
});

test("an invitation ID is never reused while it is in memory", t => {
  const env = setup(t);
  env.auth = env.createAuth({ randomBytes: size => Buffer.alloc(size, 1) });
  const invite = env.invite();
  assert.throws(() => env.invite(), { code: "ID_UNAVAILABLE" });
  assert.ok(env.enroll(invite, keyA).number);
});

// ---- Challenges and sessions ----

test("a challenge works once and only for its client, agent and key", t => {
  const env = withClient(t);
  const { a } = env;
  assert.throws(() => env.login(a, { signWith: keyB }), LOGIN_REFUSED);
  assert.throws(() => env.login(a, { agentId: "agt_0000000000000000" }), LOGIN_REFUSED);
  assert.throws(() => env.login(a, { spki: OTHER_SPKI }), LOGIN_REFUSED);
  const request = env.signed(a);
  env.auth.openSession(request);
  assert.throws(() => env.auth.openSession(request), LOGIN_REFUSED);
});

test("the first attempt by its own client uses up a challenge, but another client's does not", t => {
  const env = withClient(t);
  const b = env.addClient(keyB);
  for (const signature of ["x", undefined, sign(keyB, "x")]) {
    const request = env.signed(env.a);
    assert.throws(() => env.auth.openSession({ ...request, signature }), LOGIN_REFUSED);
    assert.throws(() => env.auth.openSession(request), LOGIN_REFUSED);
  }
  const request = env.signed(env.a);
  assert.throws(() => env.login(b, { challenge: request.challenge }), LOGIN_REFUSED);
  for (const clientId of MALFORMED) assert.throws(() => env.auth.openSession({ ...request, clientId }), LOGIN_REFUSED);
  for (const challenge of MALFORMED) assert.throws(() => env.auth.openSession({ ...request, challenge }), LOGIN_REFUSED);
  for (const bad of MALFORMED) assert.throws(() => env.auth.openSession(bad), LOGIN_REFUSED);
  assert.ok(env.auth.openSession(request).token);
});

test("a challenge lasts 30 seconds", t => {
  const env = withClient(t);
  const { challenge, expiresAt } = env.auth.challenge(env.a.id);
  assert.equal(expiresAt, env.clock + 30_000);
  assert.equal(bytes(challenge).length, 32);
  const [first, second] = [env.signed(env.a, { challenge }), env.signed(env.a)];
  env.clock += 29_999;
  assert.ok(env.auth.openSession(first).token);
  env.clock += 1;
  assert.throws(() => env.auth.openSession(second), LOGIN_REFUSED);
});

test("a fourth challenge replaces the oldest one, and expired ones do not count", t => {
  const env = withClient(t);
  const b = env.addClient(keyB);
  const other = env.signed(b);
  const requests = Array.from({ length: 4 }, () => env.signed(env.a));
  assert.throws(() => env.auth.openSession(requests[0]), LOGIN_REFUSED);
  for (const request of [...requests.slice(1), other]) assert.ok(env.auth.openSession(request).token);
});

test("sweep forgets expired challenges and does nothing more when idle", t => {
  const env = withClient(t);
  let reads = 0;
  env.auth = env.createAuth({ store: { ...env.store, getClient: id => { reads += 1; return env.store.getClient(id); } } });
  env.auth.challenge(env.a.id);
  reads = 0;
  env.auth.sweep();
  assert.equal(reads, 1);
  env.clock += 30_000;
  env.auth.sweep();
  assert.equal(reads, 1);
});

test("unknown, suspended, revoked and malformed clients get a fake challenge that is not stored", t => {
  const env = withClient(t);
  const real = env.auth.challenge(env.a.id);
  const suspended = env.addClient(keyB);
  env.store.suspendAllClients();
  const revoked = env.addClient(newKey());
  env.store.revokeClient(revoked.id);
  const unknown = { id: "cl_0000000000000000", key: keyB };
  const requests = [suspended, revoked, unknown].map(client => env.signed(client));
  for (const id of [suspended.id, revoked.id, unknown.id, ...MALFORMED]) {
    const fake = env.auth.challenge(id);
    assert.deepEqual(Object.keys(fake), Object.keys(real));
    assert.equal(bytes(fake.challenge).length, 32);
    assert.equal(fake.expiresAt, env.clock + 30_000);
  }
  for (const request of requests) assert.throws(() => env.auth.openSession(request), LOGIN_REFUSED);
  // If the fake challenge had been stored, it would now work.
  env.store.confirmClient(suspended.id);
  assert.throws(() => env.auth.openSession(requests[0]), LOGIN_REFUSED);
  assert.ok(env.login(suspended).token);
});

test("suspending or revoking a client also removes its challenges", t => {
  const env = withClient(t);
  const request = env.signed(env.a);
  env.store.suspendAllClients();
  assert.throws(() => env.auth.openSession(request), LOGIN_REFUSED);
  const second = env.signed(env.a);
  env.store.confirmClient(env.a.id);
  assert.throws(() => env.auth.openSession(second), LOGIN_REFUSED);
  const third = env.signed(env.a);
  env.store.suspendAllClients();
  env.store.confirmClient(env.a.id);
  assert.throws(() => env.auth.openSession(third), LOGIN_REFUSED);
  env.store.revokeClient(env.a.id);
  assert.throws(() => env.login(env.a), LOGIN_REFUSED);
  assert.deepEqual(env.ended, []);
});

test("sessions end after 10 minutes and at once on revocation", t => {
  const env = withClient(t);
  const { a, auth, ended } = env;
  const s = env.login(a);
  assert.equal(s.expiresAt, env.clock + 10 * MINUTE);
  assert.match(s.token, /^s_[A-Za-z0-9_-]{43}$/);
  env.clock += 599_999;
  assert.equal(auth.authenticate(s.token).clientId, a.id);
  assert.equal(auth.hasSession(a.id), true);
  auth.sweep();
  assert.deepEqual(ended, []);
  env.clock += 1;
  assert.equal(auth.hasSession(a.id), false);
  assert.equal(auth.authenticate(s.token), null);
  auth.sweep();
  auth.sweep();
  assert.deepEqual(ended, [[a.id, "expired"]]);
  const again = env.login(a);
  env.store.revokeClient(a.id);
  assert.equal(auth.authenticate(again.token), null);
  assert.deepEqual(ended.at(-1), [a.id, "revoked"]);
  env.store.revokeClient(a.id);
  auth.sweep();
  assert.equal(ended.length, 2);
});

test("renewing keeps the old session until it expires, without ending the client", t => {
  const env = withClient(t);
  const first = env.login(env.a);
  env.clock += 5 * MINUTE;
  const second = env.login(env.a);
  assert.notEqual(first.token, second.token);
  env.clock += 5 * MINUTE - 1;
  for (const { token } of [first, second]) assert.equal(env.auth.authenticate(token).clientId, env.a.id);
  env.clock += 1;
  env.auth.sweep();
  assert.equal(env.auth.authenticate(first.token), null);
  assert.equal(env.auth.hasSession(env.a.id), true);
  assert.deepEqual(env.ended, []);
  env.clock += 5 * MINUTE;
  env.auth.sweep();
  assert.deepEqual(env.ended, [[env.a.id, "expired"]]);
});

test("logging in after the last session expired still reports that end, before the new session exists", t => {
  const env = withClient(t);
  const sessions = [];
  env.auth.onClientEnd(id => sessions.push(env.auth.hasSession(id)));
  env.auth.onClientEnd(() => { throw new Error("listener"); });
  env.login(env.a);
  env.clock += 10 * MINUTE;
  const { token } = env.login(env.a);
  assert.deepEqual(env.ended, [[env.a.id, "expired"]]);
  assert.deepEqual(sessions, [false]);
  assert.deepEqual(env.errors.map(error => error.message), ["listener"]);
  env.auth.sweep();
  assert.equal(env.ended.length, 1);
  assert.ok(env.auth.authenticate(token));
});

test("a listener that revokes the client or closes everything during login prevents the new session", t => {
  for (const stop of [env => env.store.revokeClient(env.a.id), env => env.auth.close()]) {
    const env = withClient(t);
    env.login(env.a);
    env.clock += 10 * MINUTE;
    env.auth.onClientEnd(() => stop(env));
    assert.throws(() => env.login(env.a), LOGIN_REFUSED);
    assert.equal(env.auth.hasSession(env.a.id), false);
    assert.deepEqual(env.ended, [[env.a.id, "expired"]]);
  }
});

test("revoking a client whose sessions all expired reports one end, as expired", t => {
  const env = withClient(t);
  env.login(env.a);
  env.login(env.a);
  env.clock += 10 * MINUTE;
  env.store.revokeClient(env.a.id);
  env.auth.sweep();
  assert.deepEqual(env.ended, [[env.a.id, "expired"]]);
});

test("a client has at most four sessions and a new one replaces the oldest", t => {
  const env = withClient(t);
  const b = env.addClient(keyB);
  const other = env.login(b);
  const sessions = Array.from({ length: 5 }, () => env.login(env.a));
  assert.equal(env.auth.authenticate(sessions[0].token), null);
  for (const { token } of [...sessions.slice(1), other]) assert.ok(env.auth.authenticate(token));
  assert.deepEqual(env.ended, []);
  env.store.revokeClient(env.a.id);
  for (const { token } of sessions) assert.equal(env.auth.authenticate(token), null);
  assert.deepEqual(env.ended, [[env.a.id, "revoked"]]);
  assert.ok(env.auth.authenticate(other.token));
});

test("only an exact token is accepted, and results are copies", t => {
  const env = withClient(t);
  const { token } = env.login(env.a);
  const changed = `${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`;
  const hash = crypto.createHash("sha256").update(token).digest();
  const bad = [
    ...MALFORMED, changed, `${token}\n`, ` ${token}`, `${token}=`, token.slice(2), token.toUpperCase(), [token],
    { toString: () => token }, hash.toString("base64url"), hash.toString("hex"), `s_${hash.toString("base64url")}`
  ];
  for (const value of bad) assert.equal(env.auth.authenticate(value), null);
  for (const value of MALFORMED) assert.equal(env.auth.hasSession(value), false);
  const identity = env.auth.authenticate(token);
  assert.deepEqual(identity, { clientId: env.a.id, operatorId: env.op.id });
  identity.clientId = "changed";
  assert.deepEqual(env.auth.authenticate(token), { clientId: env.a.id, operatorId: env.op.id });
});

test("memory holds the SHA-256 of the token, never the token", t => {
  const env = withClient(t);
  const request = env.signed(env.a);
  const stored = [];
  const { set } = Map.prototype;
  const mock = t.mock.method(Map.prototype, "set", function (...args) {
    stored.push(args);
    return set.apply(this, args);
  });
  const { token } = env.auth.openSession(request);
  mock.mock.restore();
  const hash = crypto.createHash("sha256").update(token).digest("base64url");
  assert.ok(stored.some(([key]) => key === hash));
  assert.ok(!JSON.stringify(stored).includes(token.slice(2)));
});

test("sessions are only kept in memory", t => {
  const env = withClient(t);
  const file = path.join(env.dir, "remote-access.json");
  const before = fs.readFileSync(file, "utf8");
  const { token } = env.login(env.a);
  assert.equal(fs.readFileSync(file, "utf8"), before);
  assert.deepEqual(fs.readdirSync(env.dir), ["remote-access.json"]);
  assert.equal(env.createAuth().authenticate(token), null);
});

test("every check reads the store, so access ends even if the auth listener is never called", t => {
  for (const stop of ["revokeClient", "suspendAllClients", "revokeOperator", "deleteOperator"]) {
    const env = withClient(t);
    const silent = { ...env.store, onChange: () => () => {} };
    env.auth = env.createAuth({ store: silent });
    const { token } = env.login(env.a);
    const request = env.signed(env.a);
    env.store[stop](stop.endsWith("Operator") ? env.op.id : env.a.id);
    assert.equal(env.auth.authenticate(token), null, stop);
    assert.equal(env.auth.hasSession(env.a.id), false, stop);
    assert.throws(() => env.auth.openSession(request), LOGIN_REFUSED, stop);
    assert.throws(() => env.login(env.a), LOGIN_REFUSED, stop);
    // The sweep also finds it, and reports it once.
    const ended = [];
    env.auth.onClientEnd((id, reason) => ended.push([id, reason]));
    env.auth.sweep();
    env.auth.sweep();
    assert.deepEqual(ended, [[env.a.id, "revoked"]], stop);
  }
});

test("nothing copies the whole store after createAuth has started", t => {
  const env = setup(t);
  let started = false;
  env.auth = env.createAuth({
    store: {
      ...env.store,
      data: () => {
        if (started) throw new Error("data() must not be used");
        return env.store.data();
      }
    }
  });
  started = true;
  const ended = [];
  env.auth.onClientEnd((id, reason) => ended.push([id, reason]));
  const [first, second, third] = [env.invite(), env.invite(), env.invite()];
  assert.throws(() => env.enroll(second, keyA, { code: random(16) }), INVITE_INVALID);
  assert.throws(() => env.enroll({ id: "inv_0000000000000000", code: random(16) }, keyA), INVITE_INVALID);
  const a = env.enroll(first, keyA);
  assert.equal(env.auth.pending().length, 1);
  assert.deepEqual(env.status(a, keyA), { state: "pending" });
  const { clientId } = env.auth.confirmEnroll(first.id, a.number);
  assert.deepEqual(env.status(a, keyA), { state: "active", clientId });

  // Enrolling a suspended client again.
  env.store.suspendAllClients();
  const again = env.enroll(second, keyA);
  assert.equal(env.auth.pending()[0].existingClient, clientId);
  assert.deepEqual(env.auth.confirmEnroll(second.id, again.number), { clientId });
  env.auth.rejectEnroll(third.id);

  const client = { id: clientId, key: keyA };
  assert.equal(bytes(env.auth.challenge("cl_0000000000000000").challenge).length, 32);
  assert.throws(() => env.login({ id: "cl_0000000000000000", key: keyA }), LOGIN_REFUSED);
  assert.throws(() => env.login(client, { signWith: keyB }), LOGIN_REFUSED);
  env.login(client);
  env.clock += 10 * MINUTE;
  const { token } = env.login(client);
  assert.deepEqual(ended, [[clientId, "expired"]]);
  assert.deepEqual(env.auth.authenticate(token), { clientId, operatorId: env.op.id });
  assert.equal(env.auth.hasSession(clientId), true);
  env.auth.sweep();
  env.clock += 10 * MINUTE;
  env.auth.sweep();
  const last = env.login(client);
  env.store.revokeOperator(env.op.id);
  assert.equal(env.auth.authenticate(last.token), null);
  assert.deepEqual(ended, [[clientId, "expired"], [clientId, "expired"], [clientId, "revoked"]]);
  assert.throws(() => env.invite(), { code: "OPERATOR_NOT_ACTIVE" });
  assert.deepEqual(env.errors, []);
});

test("an earlier store listener already sees the access as ended, even if it throws", t => {
  const env = withClient(t);
  const silent = { seen: null };
  env.store.onChange(() => {
    if (!silent.token) return;
    silent.seen = [env.auth.authenticate(silent.token), env.auth.hasSession(env.a.id)];
    throw new Error("listener");
  });
  // Created after that listener, so its own listener runs later.
  env.auth = env.createAuth();
  silent.token = env.login(env.a).token;
  env.failSaves();
  assert.throws(() => env.store.revokeClient(env.a.id), { code: "EIO" });
  env.allowSaves();
  assert.ok(env.auth.authenticate(silent.token));
  assert.throws(() => env.store.revokeClient(env.a.id), /listener/);
  assert.deepEqual(silent.seen, [null, false]);
  assert.equal(env.auth.authenticate(silent.token), null);
});

test("an inactive operator blocks access even if its client is still active", t => {
  const env = withClient(t);
  const normal = operator => operator;
  let change = normal;
  env.auth = env.createAuth({ store: { ...env.store, getOperator: id => change(env.store.getOperator(id)) } });
  const { token } = env.login(env.a);
  const request = env.signed(env.a);
  const revoked = operator => ({ ...operator, status: "revoked" });
  const removed = () => null;
  for (change of [revoked, removed]) {
    assert.equal(env.auth.authenticate(token), null);
    assert.equal(env.auth.hasSession(env.a.id), false);
    const { challenge } = env.auth.challenge(env.a.id);
    const blocked = change;
    change = normal;
    assert.throws(() => env.login(env.a, { challenge }), LOGIN_REFUSED);
    change = blocked;
  }
  assert.throws(() => env.auth.openSession(request), LOGIN_REFUSED);
  change = normal;
  assert.ok(env.auth.authenticate(token));
});

test("revoking an operator ends all its clients once each", t => {
  const env = withClient(t);
  const b = env.addClient(keyB);
  const idle = env.addClient(newKey());
  const other = env.addClient(newKey(), env.store.addOperator({ callsign: "EA5BBB" }));
  const tokens = [env.a, env.a, b].map(client => env.login(client).token);
  const kept = env.login(other).token;
  env.store.revokeOperator(env.op.id);
  for (const token of tokens) assert.equal(env.auth.authenticate(token), null);
  assert.deepEqual(env.ended, [[env.a.id, "revoked"], [b.id, "revoked"]]);
  assert.ok(!env.ended.some(([id]) => id === idle.id));
  assert.ok(env.auth.authenticate(kept));
});

test("permission changes do not end sessions", t => {
  const env = withClient(t);
  const { token } = env.login(env.a);
  const request = env.signed(env.a);
  env.store.setPermission(env.op.id, env.store.data().stations[0].id, { listen: true, radios: ["main"] });
  env.store.setPermission(env.op.id, env.store.data().stations[0].id, {});
  assert.ok(env.auth.authenticate(token));
  assert.ok(env.auth.openSession(request).token);
  assert.deepEqual(env.ended, []);
});

test("a listener error never stops the cleanup or the other listeners", t => {
  const env = withClient(t);
  const b = env.addClient(keyB);
  const tokens = [env.a, b].map(client => env.login(client).token);
  const [first, second] = [new Error("first"), new Error("second")];
  const seen = [];
  const errors = [first, second];
  env.auth.onClientEnd(() => {
    // Everything was already removed before any listener is called.
    seen.push(tokens.map(token => env.auth.authenticate(token)));
    throw errors.shift();
  });
  const late = [];
  const stop = env.auth.onClientEnd((id, reason) => late.push([id, reason]));
  const stopOther = env.auth.onClientEnd(() => assert.fail("this listener was removed"));
  stopOther();
  assert.throws(() => env.store.revokeOperator(env.op.id), error => error === first);
  assert.deepEqual(late, [[env.a.id, "revoked"], [b.id, "revoked"]]);
  assert.deepEqual(env.ended, late);
  assert.deepEqual(seen, [[null, null], [null, null]]);
  env.auth.sweep();
  assert.equal(late.length, 2);
  stop();
  for (const bad of [undefined, null, "x", {}]) assert.throws(() => env.auth.onClientEnd(bad), { code: "FIELD_INVALID" });
});

test("if one client cannot be read after a change, it loses its access and the others are still handled", t => {
  const env = withClient(t);
  const b = env.addClient(keyB);
  let failing = false;
  const boom = new Error("read failed");
  const store = {
    ...env.store,
    getClient: id => {
      if (failing && id === env.a.id) throw boom;
      return env.store.getClient(id);
    }
  };
  env.auth = env.createAuth({ store });
  const ended = [];
  env.auth.onClientEnd((id, reason) => ended.push([id, reason]));
  const tokens = [env.a, b].map(client => env.login(client).token);
  failing = true;
  const setPermission = () => env.store.setPermission(env.op.id, env.store.data().stations[0].id, {});
  assert.throws(setPermission, error => error === boom);
  assert.deepEqual(ended, [[env.a.id, "revoked"]]);
  assert.throws(() => env.store.suspendAllClients(), error => error === boom);
  failing = false;
  assert.deepEqual(ended, [[env.a.id, "revoked"], [b.id, "revoked"]]);
  for (const id of [env.a.id, b.id]) env.store.confirmClient(id);
  for (const token of tokens) assert.equal(env.auth.authenticate(token), null);
});

test("sweep finishes its work and then throws the first listener error", t => {
  const env = withClient(t);
  const b = env.addClient(keyB);
  for (const client of [env.a, b]) env.login(client);
  const boom = new Error("listener");
  env.auth.onClientEnd(() => { throw boom; });
  env.clock += 10 * MINUTE;
  assert.throws(() => env.auth.sweep(), error => error === boom);
  assert.deepEqual(env.ended, [[env.a.id, "expired"], [b.id, "expired"]]);
  env.auth.sweep();
  assert.equal(env.ended.length, 2);
});

// ---- Timer and close ----

test("the timer sweeps every second, never keeps the process alive and reports errors", t => {
  const timers = [];
  t.mock.method(globalThis, "setInterval", (callback, delay) => {
    const timer = { callback, delay, unref() { this.unrefed = true; return this; } };
    timers.push(timer);
    return timer;
  });
  const cleared = [];
  t.mock.method(globalThis, "clearInterval", timer => cleared.push(timer));
  const env = withClient(t);
  assert.equal(timers.length, 0);
  env.auth = env.createAuth({ autoSweep: undefined });
  const [timer] = timers;
  assert.deepEqual([timers.length, timer.delay, timer.unrefed], [1, 1000, true]);
  const boom = new Error("listener");
  env.auth.onClientEnd(() => { throw boom; });
  env.login(env.a);
  env.clock += 10 * MINUTE;
  timer.callback();
  assert.deepEqual(env.errors, [boom]);
  env.login(env.a);
  env.auth.close();
  assert.ok(cleared.includes(timer));

  // Without onError, or if it throws, the timer is also safe.
  for (const onError of [undefined, () => { throw new Error("onError"); }]) {
    env.auth = env.createAuth({ autoSweep: true, onError });
    env.auth.onClientEnd(() => { throw boom; });
    env.login(env.a);
    env.clock += 10 * MINUTE;
    timers.at(-1).callback();
  }
});

test("the default clock is monotonic and independent of the store's clock", t => {
  const env = withClient(t);
  const before = performance.now();
  const { expiresAt } = env.createAuth({ now: undefined }).challenge(env.a.id);
  assert.ok(expiresAt >= before + 30_000 && expiresAt <= performance.now() + 30_000);
});

test("an invalid clock never extends access", t => {
  const env = withClient(t);
  const invite = env.invite();
  const started = env.enroll(invite, keyB);
  const { token } = env.login(env.a);
  const request = env.signed(env.a);
  env.clock = NaN;
  assert.equal(env.auth.authenticate(token), null);
  assert.equal(env.auth.hasSession(env.a.id), false);
  assert.throws(() => env.auth.openSession(request), LOGIN_REFUSED);
  assert.throws(() => env.auth.confirmEnroll(invite.id, started.number), NOT_PENDING);
  assert.throws(() => env.status(started, keyB), INVITE_INVALID);
});

test("close discards everything and later calls fail safely", t => {
  const env = withClient(t);
  const [open, used] = [env.invite(), env.invite()];
  const started = env.enroll(used, keyB);
  const { token } = env.login(env.a);
  const request = env.signed(env.a);
  env.auth.close();
  env.auth.close();
  assert.equal(env.auth.authenticate(token), null);
  assert.equal(env.auth.hasSession(env.a.id), false);
  assert.deepEqual(env.auth.pending(), []);
  assert.throws(() => env.auth.openSession(request), LOGIN_REFUSED);
  assert.throws(() => env.login(env.a), LOGIN_REFUSED);
  assert.equal(bytes(env.auth.challenge(env.a.id).challenge).length, 32);
  assert.throws(() => env.enroll(open, keyB), INVITE_INVALID);
  assert.throws(() => env.status(started, keyB), INVITE_INVALID);
  assert.throws(() => env.invite(), { code: "AUTH_CLOSED" });
  assert.throws(() => env.auth.confirmEnroll(used.id, started.number), NOT_PENDING);
  assert.throws(() => env.auth.rejectEnroll(used.id), NOT_PENDING);
  env.auth.sweep();
  env.store.revokeClient(env.a.id);
  assert.deepEqual([env.ended, env.errors], [[], []]);
});

test("close unsubscribes from the store", t => {
  const env = withClient(t);
  let active = 0;
  const store = {
    ...env.store,
    onChange: listener => {
      active += 1;
      const stop = env.store.onChange(listener);
      return () => { active -= 1; stop(); };
    }
  };
  env.auth = env.createAuth({ store });
  assert.equal(active, 1);
  const invite = env.invite();
  env.auth.confirmEnroll(invite.id, env.enroll(invite, keyB).number);
  assert.equal(active, 1);
  env.auth.close();
  assert.equal(active, 0);
});

test("errors, onError and the audit log contain no secrets or personal data", t => {
  const env = withClient(t);
  const texts = [];
  const capture = action => {
    try { action(); } catch (error) {
      texts.push(error.message, JSON.stringify(error), error.stack.split("\n")[0], String(error.cause?.message));
    }
  };
  const label = "Private label";
  const [first, second] = [env.invite(), env.invite()];
  capture(() => env.enroll(first, keyB, { code: second.code, label }));
  const started = env.enroll(first, keyB, { label });
  capture(() => env.auth.enrollStatus({ ...env.statusRequest(started, keyB), signature: started.request.signature }));
  env.failSaves();
  capture(() => env.auth.confirmEnroll(first.id, started.number));
  env.allowSaves();
  env.auth.confirmEnroll(first.id, started.number);
  const again = env.enroll(second, newKey(), { label });
  capture(() => env.auth.confirmEnroll(second.id, wrong(again.number)));
  const { token } = env.login(env.a);
  const request = env.signed(env.a);
  capture(() => env.auth.openSession({ ...request, signature: started.request.signature }));
  assert.ok(texts.length >= 20);
  texts.push(...env.errors.map(error => error.message));
  for (const { event, at: _at, operatorId, clientId, ...rest } of env.store.data().audit) {
    assert.match(event, /^enroll-(confirmed|rejected)$/);
    assert.deepEqual([operatorId, rest], [env.op.id, {}]);
    assert.ok(clientId === undefined || env.store.data().clients.some(client => client.id === clientId));
  }
  const secrets = [
    first.code, second.code, started.number, again.number, started.serverNonce, started.serverProof, label, "EA5AAA",
    started.request.proof, started.request.signature, started.request.clientNonce, request.challenge, request.signature, token,
    keyB.spki
  ];
  for (const text of texts) for (const secret of secrets) assert.ok(!text.includes(secret));
});
