"use strict";
// Browser sign-up logic (remote-signup.js) against a real v2 test agent. The page code runs under Node's WebCrypto.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const { createSignup, SignupError, fromB64u } = require("../remote-signup.js");
const { connectPinned } = require("../remote-client.cjs");
const { pairLink } = require("../remote-admin.cjs");
const { startV2 } = require("./helpers/remote-v2.cjs");

const subtle = globalThis.crypto.subtle;

// Trusts only the test station's own key (pinned), like the desktop client; every body is recorded.
function makeFetch(env, sent) {
  return async (path, body) => {
    const text = JSON.stringify(body);
    sent.push(text);
    const socket = await connectPinned({ host: "127.0.0.1", port: env.port, spki: env.spki });
    return new Promise((resolve, reject) => {
      const request = http.request({
        method: "POST", path, createConnection: () => socket,
        headers: { Host: `127.0.0.1:${env.port}`, "Content-Type": "application/json", "Content-Length": Buffer.byteLength(text), Connection: "close" }
      }, response => {
        const chunks = [];
        response.on("data", chunk => chunks.push(chunk));
        response.on("error", reject);
        response.on("end", () => {
          let json = null;
          try { json = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { /* not JSON */ }
          resolve({ status: response.statusCode, json });
        });
      });
      request.on("error", reject);
      request.end(text);
    });
  };
}

function mapStore() {
  const map = new Map();
  return {
    map,
    get: async () => map.get("self") ?? null,
    put: async record => { map.set("self", record); },
    delete: async () => { map.delete("self"); }
  };
}

async function setup(t, options = {}) {
  const env = await startV2(options.agent);
  t.after(() => env.cleanup());
  const invite = env.agent.auth.createInvite({ operatorId: env.a.operatorId });
  const link = pairLink({ address: { address: "127.0.0.1", port: env.port }, spki: env.spki, agentId: env.agentId, invite });
  const sent = [];
  const store = options.store ?? mapStore();
  const signup = createSignup({
    subtle, fetchJson: makeFetch(env, sent), store, randomBytes: crypto.randomBytes, now: options.now ?? Date.now
  });
  return { env, invite, link, sent, store, signup };
}

test("a browser enrols, the admin confirms the number, and it logs in", async t => {
  const { env, invite, link, signup } = await setup(t);
  const { number, spki, wait } = await signup.enroll(link, "Portátil");
  assert.match(number, /^\d{6}$/);
  assert.equal(spki, env.spki);
  env.agent.auth.confirmEnroll(invite.id, number);
  assert.equal(await wait(), "active");
  const { token, expiresInMs } = await signup.login();
  assert.match(token, /^[A-Za-z0-9_-]{16,512}$/);
  assert.ok(expiresInMs > 0);
  const stations = await env.call("GET", "/api/v2/stations", { token });
  assert.equal(stations.status, 200);
});

test("the invitation code is never sent", async t => {
  const { env, invite, link, sent, signup } = await setup(t);
  const { number, wait } = await signup.enroll(link, "Portátil");
  env.agent.auth.confirmEnroll(invite.id, number);
  assert.equal(await wait(), "active");
  await signup.login();
  assert.ok(sent.length >= 4);
  const hex = Buffer.from(fromB64u(invite.code)).toString("hex");
  for (const body of sent) {
    assert.ok(!body.includes(invite.code));
    assert.ok(!body.toLowerCase().includes(hex));
  }
});

test("the private key cannot be exported", async t => {
  const { env, invite, link, store, signup } = await setup(t);
  const { number, wait } = await signup.enroll(link, "Portátil");
  env.agent.auth.confirmEnroll(invite.id, number);
  assert.equal(await wait(), "active");
  const record = await store.get();
  assert.equal(record.keyPair.privateKey.extractable, false);
  await assert.rejects(subtle.exportKey("pkcs8", record.keyPair.privateKey));
});

test("a wrong serverProof cancels and saves nothing", async t => {
  const { env, link, store } = await setup(t);
  const sent = [];
  const real = makeFetch(env, sent);
  const signup = createSignup({
    subtle, store, randomBytes: crypto.randomBytes,
    fetchJson: async (path, body) => {
      const reply = await real(path, body);
      if (reply.json?.serverProof) {
        const proof = reply.json.serverProof;
        reply.json = { ...reply.json, serverProof: `${proof[0] === "A" ? "B" : "A"}${proof.slice(1)}` };
      }
      return reply;
    }
  });
  await assert.rejects(signup.enroll(link, "Portátil"), { code: "rejected" });
  assert.equal(await store.get(), null);
});

test("an expired invitation saves nothing", async t => {
  let clock = 1_000_000;
  const { link, store, signup } = await setup(t, { agent: { authNow: () => clock } });
  const { wait } = await signup.enroll(link, "Portátil");
  clock += 301_000;
  assert.equal(await wait(), "expired");
  assert.equal(await store.get(), null);
});

test("an admin rejection saves nothing", async t => {
  const { env, invite, link, store, signup } = await setup(t);
  const { wait } = await signup.enroll(link, "Portátil");
  env.agent.auth.rejectEnroll(invite.id);
  assert.equal(await wait(), "rejected");
  assert.equal(await store.get(), null);
});

test("an invitation from another station is refused", async t => {
  const { link, store, signup } = await setup(t);
  const other = link.replace(/agent=agt_[0-9a-f]{16}/, "agent=agt_0123456789abcdef");
  assert.notEqual(other, link);
  await assert.rejects(signup.enroll(other, "Portátil"), { code: "rejected" });
  assert.equal(await store.get(), null);
});

test("a revoked browser cannot log in", async t => {
  const { env, invite, link, store, signup } = await setup(t);
  const { number, wait } = await signup.enroll(link, "Portátil");
  env.agent.auth.confirmEnroll(invite.id, number);
  assert.equal(await wait(), "active");
  await signup.login();
  env.agent.store.revokeClient((await store.get()).clientId);
  await assert.rejects(signup.login(), { code: "rejected" });
});

test("storage failure is reported", async t => {
  const store = { ...mapStore(), put: async () => { throw new Error("blocked"); } };
  const { env, invite, link, signup } = await setup(t, { store });
  const { number, wait } = await signup.enroll(link, "Portátil");
  env.agent.auth.confirmEnroll(invite.id, number);
  await assert.rejects(wait(), error => error instanceof SignupError && error.code === "storage");
});

test("bad labels and missing keys fail without a request; forget clears the record", async t => {
  const { link, sent, store, signup } = await setup(t);
  for (const label of ["", "   ", "x".repeat(41), "a\nb", 7]) {
    await assert.rejects(signup.enroll(link, label), { code: "invalid-label" });
  }
  await assert.rejects(signup.enroll("not a link", "Portátil"), { code: "invalid-link" });
  await assert.rejects(signup.login(), { code: "none" });
  assert.equal(sent.length, 0);
  store.map.set("self", { x: 1 });
  await signup.forget();
  assert.equal(await store.get(), null);
});
