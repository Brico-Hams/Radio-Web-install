"use strict";
// Client enrolment, login challenges and sessions for the multi-operator station (v2). Everything here stays in memory.
// tests/fixtures/remote-auth-v2.json documents the messages for other clients.
const crypto = require("node:crypto");
const { normalizePublicKey } = require("./remote-access.cjs");

const INVITE_MS = 300_000;
// Started enrolments stay readable a little longer, so clients can learn how they ended.
const RESULT_GRACE_MS = 60_000;
const CHALLENGE_MS = 30_000;
const SESSION_MS = 600_000;
const SWEEP_MS = 1000;
const MAX_FAILURES = 5;
const MAX_LIVE_INVITES = 20;
// Includes finished enrolments that are kept for their result.
const MAX_INVITES = 100;
const MAX_CHALLENGES = 3;
const MAX_SESSIONS = 4;

// Fixed texts, without values: errors must never contain secrets or personal data.
const MESSAGES = Object.freeze({
  FIELD_INVALID: "Invalid value",
  INVITE_INVALID: "The invitation is not valid",
  LOGIN_REFUSED: "The login was refused",
  INVITE_LIMIT: "There are too many invitations",
  ID_UNAVAILABLE: "A new identifier could not be created",
  OPERATOR_NOT_ACTIVE: "The operator is not active",
  KEY_IN_USE: "The public key belongs to another operator",
  CLIENT_REVOKED: "The client is revoked",
  ENROLL_NOT_PENDING: "The enrolment is not waiting for confirmation",
  ENROLL_NOT_SAVED: "The client could not be saved",
  NUMBER_MISMATCH: "The numbers do not match, so the enrolment was cancelled",
  AUTH_CLOSED: "Authentication is closed"
});

const authError = (code, cause) => Object.assign(new Error(MESSAGES[code], cause && { cause }), { code });

function check(condition, code = "FIELD_INVALID") {
  if (!condition) throw authError(code);
}

// Every field is printable ASCII without spaces, so a field can never add or change a line.
function buildMessage(name, fields) {
  check(fields.every(field => typeof field === "string" && /^[\x21-\x7e]+$/.test(field)));
  return [name, ...fields].join("\n");
}

const enrollMessage = ({ agentId, spki, inviteId, publicKey, clientNonce }) =>
  buildMessage("radicodex-enroll-v2", [agentId, spki, inviteId, publicKey, clientNonce]);
const sessionMessage = ({ challenge, clientId, agentId, spki }) =>
  buildMessage("radicodex-session-v2", [challenge, clientId, agentId, spki]);
const statusMessage = ({ inviteId, agentId, spki, clientNonce, serverNonce }) =>
  buildMessage("radicodex-enroll-status-v2", [inviteId, agentId, spki, clientNonce, serverNonce]);

// Returns null unless the text is canonical base64url without padding and its size is allowed.
function decode(text, min, max = min) {
  if (typeof text !== "string" || text.length > Math.ceil(max * 4 / 3)) return null;
  const bytes = Buffer.from(text, "base64url");
  return bytes.length >= min && bytes.length <= max && bytes.toString("base64url") === text ? bytes : null;
}

function compareNumber(message, serverNonce) {
  check(typeof message === "string" && message !== "" && decode(serverNonce, 32));
  const hash = crypto.createHash("sha256").update(`number\n${message}\n${serverNonce}`).digest();
  return String(hash.readUInt32BE(0) % 1_000_000).padStart(6, "0");
}

const hmac = (key, text) => crypto.createHmac("sha256", key).update(text).digest();
const hashToken = token => crypto.createHash("sha256").update(token).digest("base64url");
const sameBytes = (a, b) => a.length === b.length && crypto.timingSafeEqual(a, b);

// `publicKey` must come from the store, or be a key that isPublicKey accepts.
function verifySignature(publicKey, message, signature) {
  const bytes = decode(signature, 8, 72);
  if (!bytes) return false;
  try {
    const key = { key: Buffer.from(publicKey, "base64url"), type: "spki", format: "der" };
    return crypto.verify("sha256", Buffer.from(message), key, bytes);
  } catch {
    return false;
  }
}

function isPublicKey(text) {
  try {
    return normalizePublicKey(text) === text;
  } catch {
    return false;
  }
}

// Same rule as normalizeText in remote-access.cjs. Returns null if the label is not valid.
function normalizeLabel(value) {
  const text = typeof value === "string" ? value.trim() : "";
  return /^[^\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]{1,40}$/u.test(text) ? text : null;
}

// These always read the store's current state. A cache updated by store listeners could be out of date inside one.
const isOperatorActive = (store, id) => store.getOperator(id)?.status === "active";

function findActiveClient(store, id) {
  const client = store.getClient(id);
  // The operator is looked up for unknown clients too, so refusals do similar work.
  const operatorActive = isOperatorActive(store, client?.operatorId);
  return client?.status === "active" && operatorActive ? client : null;
}

// Says whether this valid key can be enrolled for this operator now. `client` is the one that already has it, if any.
function findKeyOwner(store, operatorId, publicKey) {
  const client = store.findClientByKey(publicKey);
  if (!isOperatorActive(store, operatorId)) return { client: null, refusal: "OPERATOR_NOT_ACTIVE" };
  if (client && client.operatorId !== operatorId) return { client: null, refusal: "KEY_IN_USE" };
  if (client?.status === "revoked") return { client: null, refusal: "CLIENT_REVOKED" };
  return { client, refusal: null };
}

// `now` is a monotonic clock in ms, not the store's clock. Times are always compared as `time < expiresAt`, so an
// invalid clock (NaN) means expired.
function createAuth({
  store, spki, now = () => performance.now(), randomBytes = crypto.randomBytes, autoSweep = true, onError
}) {
  check(typeof spki === "string" && /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(spki));
  const { agentId } = store.data();
  // Enrolment states: open -> pending -> confirming -> active, or rejected. Dead invitations are deleted.
  const invites = new Map();
  // clientId -> [{ value, expiresAt }], only for active clients.
  const challenges = new Map();
  // SHA-256 of the token -> { clientId, expiresAt }, oldest first.
  const sessions = new Map();
  const endListeners = new Set();
  let closed = false;

  // Stand-ins for values that do not exist, so refusals do similar work. Their results are never used.
  const decoy = {
    id: `inv_${"0".repeat(16)}`, clientId: `cl_${"0".repeat(16)}`, code: crypto.randomBytes(16),
    nonce: crypto.randomBytes(32).toString("base64url"), proof: Buffer.alloc(32),
    publicKey: crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" }).publicKey
      .export({ type: "spki", format: "der" }).toString("base64url")
  };

  function report(error) {
    try { onError?.(error); } catch { /* the callback must not break anything */ }
  }

  function record(event, fields) {
    try { store.record(event, fields); } catch (error) { report(error); }
  }

  function eraseCode(invite) {
    invite.code?.fill(0);
    invite.code = null;
  }

  function dropInvite(invite) {
    eraseCode(invite);
    invites.delete(invite.id);
  }

  function purgeInvites(time) {
    for (const invite of invites.values()) {
      const lifetime = invite.state === "open" ? 0 : RESULT_GRACE_MS;
      if (!(time < invite.expiresAt + lifetime)) dropInvite(invite);
    }
  }

  function findInvite(inviteId, states) {
    const invite = invites.get(inviteId);
    check(states.includes(invite?.state) && now() < invite.expiresAt, "ENROLL_NOT_PENDING");
    return invite;
  }

  function reject(invite) {
    // An invitation that was not started has no result to keep.
    if (invite.state === "open") dropInvite(invite);
    invite.state = "rejected";
    record("enroll-rejected", { operatorId: invite.operatorId });
  }

  // Removes the access of inactive clients and their expired sessions. Everything is removed before any listener is
  // called, and all listeners are called before the first error is thrown.
  function review(clientIds, time) {
    const errors = [];
    // Only the sessions of these clients are collected.
    const byClient = new Map();
    for (const clientId of clientIds) byClient.set(clientId, []);
    for (const entry of sessions) byClient.get(entry[1].clientId)?.push(entry);
    const ended = [];
    for (const [clientId, own] of byClient) {
      let active = false;
      try {
        active = findActiveClient(store, clientId) !== null;
      } catch (error) {
        // A client that cannot be checked is not considered active.
        errors.push(error);
      }
      if (!active) challenges.delete(clientId);
      const live = own.filter(([, session]) => time < session.expiresAt);
      for (const entry of own) {
        if (!active || !live.includes(entry)) sessions.delete(entry[0]);
      }
      if (own.length && !(active && live.length)) ended.push([clientId, live.length ? "revoked" : "expired"]);
    }
    for (const [clientId, reason] of ended) {
      for (const { listener } of [...endListeners]) {
        try {
          listener(clientId, reason);
        } catch (error) {
          errors.push(error);
        }
      }
    }
    if (errors.length) throw errors[0];
  }

  function sweep() {
    const time = now();
    purgeInvites(time);
    for (const [clientId, list] of challenges) {
      const live = list.filter(item => time < item.expiresAt);
      if (live.length) challenges.set(clientId, live);
      else challenges.delete(clientId);
    }
    const clientIds = new Set(challenges.keys());
    for (const { clientId } of sessions.values()) clientIds.add(clientId);
    review(clientIds, time);
  }

  const unsubscribe = store.onChange(clientIds => review(clientIds, now()));
  const timer = autoSweep ? setInterval(() => {
    try { sweep(); } catch (error) { report(error); }
  }, SWEEP_MS) : null;
  timer?.unref();

  return {
    createInvite({ operatorId } = {}) {
      check(!closed, "AUTH_CLOSED");
      const time = now();
      purgeInvites(time);
      check(isOperatorActive(store, operatorId), "OPERATOR_NOT_ACTIVE");
      const live = [...invites.values()].filter(invite =>
        ["open", "pending", "confirming"].includes(invite.state) && time < invite.expiresAt);
      check(live.length < MAX_LIVE_INVITES && invites.size < MAX_INVITES, "INVITE_LIMIT");
      const id = `inv_${randomBytes(8).toString("hex")}`;
      check(!invites.has(id), "ID_UNAVAILABLE");
      const code = randomBytes(16);
      const expiresAt = time + INVITE_MS;
      invites.set(id, { id, operatorId, code, expiresAt, failures: 0, state: "open" });
      return { id, code: code.toString("base64url"), expiresAt };
    },

    startEnroll(request) {
      const { inviteId, publicKey, clientNonce, proof, signature, label } = request ?? {};
      const found = invites.get(inviteId);
      // Looked up for unknown invitations too, so refusals do similar work.
      const operatorActive = isOperatorActive(store, found?.operatorId);
      const invite = found?.state === "open" && now() < found.expiresAt && operatorActive ? found : null;
      const proofBytes = decode(proof, 32);
      const wellFormed = Boolean(proofBytes && decode(publicKey, 91) && decode(clientNonce, 32));
      const message = enrollMessage({
        agentId, spki, inviteId: invite ? invite.id : decoy.id,
        publicKey: wellFormed ? publicKey : decoy.publicKey, clientNonce: wellFormed ? clientNonce : decoy.nonce
      });
      const expected = hmac(invite ? invite.code : decoy.code, `client\n${message}`);
      const proven = sameBytes(expected, proofBytes ?? decoy.proof);
      check(invite, "INVITE_INVALID");

      // Only after the proof: the label has no size limit yet, so reading it would reveal that the invitation exists.
      let cleanLabel = null;
      const valid = wellFormed && proven && (cleanLabel = normalizeLabel(label)) !== null && isPublicKey(publicKey) &&
        verifySignature(publicKey, message, signature) &&
        findKeyOwner(store, invite.operatorId, publicKey).refusal === null;
      if (!valid) {
        invite.failures += 1;
        if (invite.failures >= MAX_FAILURES) dropInvite(invite);
        throw authError("INVITE_INVALID");
      }

      const serverNonce = randomBytes(32).toString("base64url");
      const serverProof = hmac(invite.code, `server\n${message}\n${serverNonce}`).toString("base64url");
      const number = compareNumber(message, serverNonce);
      eraseCode(invite);
      Object.assign(invite, { state: "pending", publicKey, clientNonce, serverNonce, number, label: cleanLabel });
      return { serverNonce, serverProof, number };
    },

    pending() {
      const time = now();
      const waiting = [...invites.values()].filter(invite => invite.state === "pending" && time < invite.expiresAt);
      return waiting.map(({ id, operatorId, publicKey, label, number }) => {
        // An existing client keeps its label, so that is the one to show.
        const { client } = findKeyOwner(store, operatorId, publicKey);
        return { inviteId: id, operatorId, label: client?.label ?? label, number, existingClient: client?.id ?? null };
      });
    },

    confirmEnroll(inviteId, number) {
      const invite = findInvite(inviteId, ["pending", "active"]);
      if (invite.state === "active") {
        // A repeated confirm (double click, lost answer) gets the same answer and changes nothing.
        if (typeof number !== "string" || !sameBytes(Buffer.from(number), Buffer.from(invite.number)) || !findActiveClient(store, invite.clientId)) throw authError("ENROLL_NOT_PENDING");
        return { clientId: invite.clientId };
      }
      if (typeof number !== "string" || !sameBytes(Buffer.from(number), Buffer.from(invite.number))) {
        reject(invite);
        throw authError("NUMBER_MISMATCH");
      }
      const { operatorId, publicKey, label } = invite;
      const { client, refusal } = findKeyOwner(store, operatorId, publicKey);
      if (refusal) {
        // None of these reasons can go away, so it is cancelled.
        invite.state = "rejected";
        throw authError(refusal);
      }

      // The store calls its listeners after saving and then throws their errors, so this tells whether it saved.
      // "confirming" keeps those listeners from confirming or rejecting it again.
      let saved = false;
      invite.state = "confirming";
      const stopWatching = store.onChange(() => { saved = true; });
      try {
        if (!client) store.addClient({ operatorId, publicKey, label });
        else if (client.status === "suspended") store.confirmClient(client.id);
      } catch (error) {
        if (!saved) {
          invite.state = "pending";
          throw authError("ENROLL_NOT_SAVED", error);
        }
        report(error);
      } finally {
        stopWatching();
      }
      const clientId = client?.id ?? store.findClientByKey(publicKey).id;
      Object.assign(invite, { state: "active", clientId });
      record("enroll-confirmed", { operatorId, clientId });
      return { clientId };
    },

    // Also cancels an invitation that has not been started.
    rejectEnroll(inviteId) {
      reject(findInvite(inviteId, ["open", "pending"]));
    },

    enrollStatus(request) {
      const { inviteId, signature } = request ?? {};
      const time = now();
      const found = invites.get(inviteId);
      const invite = found && found.state !== "open" && time < found.expiresAt + RESULT_GRACE_MS ? found : null;
      const message = statusMessage({
        inviteId: invite ? invite.id : decoy.id, agentId, spki,
        clientNonce: invite ? invite.clientNonce : decoy.nonce, serverNonce: invite ? invite.serverNonce : decoy.nonce
      });
      const verified = verifySignature(invite ? invite.publicKey : decoy.publicKey, message, signature);
      check(invite && verified, "INVITE_INVALID");
      if (["pending", "confirming"].includes(invite.state)) {
        return { state: time < invite.expiresAt ? "pending" : "expired" };
      }
      if (invite.state === "active" && findActiveClient(store, invite.clientId)) {
        return { state: "active", clientId: invite.clientId };
      }
      return { state: "rejected" };
    },

    challenge(clientId) {
      const time = now();
      const value = randomBytes(32).toString("base64url");
      const expiresAt = time + CHALLENGE_MS;
      if (findActiveClient(store, clientId) && !closed) {
        const live = (challenges.get(clientId) ?? []).filter(item => time < item.expiresAt);
        challenges.set(clientId, [...live, { value, expiresAt }].slice(-MAX_CHALLENGES));
      }
      return { challenge: value, expiresAt };
    },

    openSession(request) {
      const { challenge, clientId, signature } = request ?? {};
      const time = now();
      const list = challenges.get(clientId) ?? [];
      const item = list.find(entry => entry.value === challenge);
      // Used up here, whether or not the signature is right.
      if (item) challenges.set(clientId, list.filter(entry => entry !== item));
      const found = findActiveClient(store, clientId);
      const client = item && time < item.expiresAt ? found : null;
      const message = sessionMessage({
        challenge: client ? item.value : decoy.nonce, clientId: client ? client.id : decoy.clientId, agentId, spki
      });
      const verified = verifySignature(client ? client.publicKey : decoy.publicKey, message, signature);
      check(client && verified, "LOGIN_REFUSED");

      const ownSessions = () => {
        const own = [];
        for (const entry of sessions) if (entry[1].clientId === clientId) own.push(entry);
        return own;
      };
      if (ownSessions().some(([, session]) => !(time < session.expiresAt))) {
        // An end that was not reported yet must be reported before the new session exists.
        try { review([clientId], time); } catch (error) { report(error); }
        // Its listeners may have revoked the client or closed everything.
        check(!closed && findActiveClient(store, clientId), "LOGIN_REFUSED");
      }
      const token = `s_${randomBytes(32).toString("base64url")}`;
      const expiresAt = time + SESSION_MS;
      for (const [hash] of ownSessions().slice(0, 1 - MAX_SESSIONS)) sessions.delete(hash);
      sessions.set(hashToken(token), { clientId, expiresAt });
      return { token, expiresAt };
    },

    authenticate(token) {
      if (typeof token !== "string" || !/^s_[A-Za-z0-9_-]{43}$/.test(token)) return null;
      const session = sessions.get(hashToken(token));
      if (!session || !(now() < session.expiresAt)) return null;
      const client = findActiveClient(store, session.clientId);
      return client && { clientId: client.id, operatorId: client.operatorId };
    },

    hasSession(clientId) {
      const time = now();
      for (const session of sessions.values()) {
        if (session.clientId === clientId && time < session.expiresAt) return findActiveClient(store, clientId) !== null;
      }
      return false;
    },

    onClientEnd(listener) {
      check(typeof listener === "function");
      const subscription = { listener };
      endListeners.add(subscription);
      return () => { endListeners.delete(subscription); };
    },

    sweep,

    close() {
      closed = true;
      for (const invite of invites.values()) eraseCode(invite);
      invites.clear();
      challenges.clear();
      sessions.clear();
      clearInterval(timer);
      unsubscribe();
    }
  };
}

module.exports = { enrollMessage, sessionMessage, statusMessage, compareNumber, createAuth };
