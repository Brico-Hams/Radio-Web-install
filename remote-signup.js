(function (root) {
  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const encoder = new TextEncoder();

  function b64u(bytes) {
    let out = "";
    for (let i = 0; i < bytes.length; i += 3) {
      const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
      out += ALPHABET[n >> 18] + ALPHABET[(n >> 12) & 63];
      if (i + 1 < bytes.length) out += ALPHABET[(n >> 6) & 63];
      if (i + 2 < bytes.length) out += ALPHABET[n & 63];
    }
    return out;
  }

  // Canonical only: no padding, no stray characters, unused bits zero (checked by re-encoding).
  function fromB64u(text) {
    if (typeof text !== "string" || !/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null;
    const bytes = new Uint8Array(Math.floor(text.length * 3 / 4));
    let bits = 0, acc = 0, at = 0;
    for (const ch of text) {
      acc = (acc << 6) | ALPHABET.indexOf(ch);
      bits += 6;
      if (bits >= 8) { bits -= 8; bytes[at++] = (acc >> bits) & 255; acc &= (1 << bits) - 1; }
    }
    return b64u(bytes) === text ? bytes : null;
  }

  // WebCrypto signs as raw r||s (P1363); the station expects ASN.1 DER.
  function p1363ToDer(sig) {
    const integer = part => {
      let at = 0;
      while (at < part.length - 1 && part[at] === 0) at++;
      const body = part.subarray(at);
      return body[0] & 0x80 ? [0x02, body.length + 1, 0, ...body] : [0x02, body.length, ...body];
    };
    const r = integer(sig.subarray(0, 32));
    const s = integer(sig.subarray(32, 64));
    return Uint8Array.from([0x30, r.length + s.length, ...r, ...s]);
  }

  const FIELD_PATTERNS = {
    spki: /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/,
    agent: /^agt_[0-9a-f]{16}$/,
    invite: /^inv_[0-9a-f]{16}$/,
    code: /^[A-Za-z0-9_-]{22}$/
  };

  function fragmentFields(text) {
    const result = {};
    const keys = Object.keys(FIELD_PATTERNS);
    for (const part of text.split("&")) {
      const at = part.indexOf("=");
      const key = at > 0 ? part.slice(0, at) : null;
      if (!key || !keys.includes(key) || Object.hasOwn(result, key)) return null;
      const value = part.slice(at + 1);
      if (!FIELD_PATTERNS[key].test(value)) return null;
      result[key] = value;
    }
    return Object.keys(result).length === keys.length ? result : null;
  }

  // host and port in the link are ignored on purpose: the page talks to its own origin.
  function parseInvite(text) {
    if (typeof text !== "string") return null;
    const link = text.trim().replace(/\.$/, "");
    const prefix = "radicodex-remote://pair?";
    if (link.length > 1024 || !link.startsWith(prefix)) return null;
    const rest = link.slice(prefix.length);
    const hash = rest.indexOf("#");
    if (hash < 0 || rest.indexOf("#", hash + 1) >= 0) return null;
    if (!/(?:^|&)v=2(?:&|$)/.test(rest.slice(0, hash))) return null;
    const fields = fragmentFields(rest.slice(hash + 1));
    const code = fields && fromB64u(fields.code);
    if (!code || code.length !== 16) return null;
    return { agentId: fields.agent, spki: fields.spki, inviteId: fields.invite, code };
  }

  const enrollMessage = m => ["radicodex-enroll-v2", m.agentId, m.spki, m.inviteId, m.publicKey, m.clientNonce].join("\n");
  const statusMessage = m =>
    ["radicodex-enroll-status-v2", m.inviteId, m.agentId, m.spki, m.clientNonce, m.serverNonce].join("\n");
  const sessionMessage = m => ["radicodex-session-v2", m.challenge, m.clientId, m.agentId, m.spki].join("\n");

  async function hmac(subtle, key, text) {
    const k = await subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return new Uint8Array(await subtle.sign("HMAC", k, encoder.encode(text)));
  }

  async function proofs(subtle, code, enrollMsg, serverNonce) {
    const result = { proof: b64u(await hmac(subtle, code, `client\n${enrollMsg}`)) };
    if (serverNonce !== undefined) {
      result.serverProof = b64u(await hmac(subtle, code, `server\n${enrollMsg}\n${serverNonce}`));
    }
    return result;
  }

  async function compareNumber(subtle, enrollMsg, serverNonce) {
    const digest = new Uint8Array(await subtle.digest("SHA-256", encoder.encode(`number\n${enrollMsg}\n${serverNonce}`)));
    const value = ((digest[0] << 24) | (digest[1] << 16) | (digest[2] << 8) | digest[3]) >>> 0;
    return String(value % 1000000).padStart(6, "0");
  }

  function sameBytes(a, b) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
  }

  class SignupError extends Error {
    constructor(code) {
      super(code);
      this.name = "SignupError";
      this.code = code;
    }
  }

  const POLL_MS = 3000;
  // The agent forgets an unfinished enrolment shortly after its invitation ends; this only stops a page left open.
  const GIVE_UP_MS = 600_000;
  const LABEL = /^[^\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]{1,40}$/u;
  const CLIENT_ID = /^[A-Za-z0-9_-]{1,64}$/;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

  function createSignup({ subtle, fetchJson, store, randomBytes, now = Date.now }) {
    async function post(path, body) {
      try {
        return await fetchJson(path, body);
      } catch {
        throw new SignupError("network");
      }
    }

    const sign = async (privateKey, text) =>
      b64u(p1363ToDer(new Uint8Array(await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, encoder.encode(text)))));

    async function enroll(link, label) {
      const cleanLabel = typeof label === "string" ? label.trim() : "";
      if (!LABEL.test(cleanLabel)) throw new SignupError("invalid-label");
      const invite = parseInvite(link);
      if (!invite) throw new SignupError("invalid-link");
      const { agentId, spki, inviteId, code } = invite;
      try {
        const keyPair = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
        const publicKey = b64u(new Uint8Array(await subtle.exportKey("spki", keyPair.publicKey)));
        const clientNonce = b64u(randomBytes(32));
        const message = enrollMessage({ agentId, spki, inviteId, publicKey, clientNonce });
        const { proof } = await proofs(subtle, code, message);
        const reply = await post("/api/v2/enroll/start", {
          inviteId, publicKey, clientNonce, proof, signature: await sign(keyPair.privateKey, message), label: cleanLabel
        });
        if (reply.status !== 200) throw new SignupError(reply.status === 403 ? "rejected" : "network");
        const { serverNonce, serverProof, number } = reply.json ?? {};
        if (typeof serverNonce !== "string" || typeof serverProof !== "string") throw new SignupError("network");
        // Only an agent that knows the invitation code can answer this; otherwise no number is shown.
        const expected = (await proofs(subtle, code, message, serverNonce)).serverProof;
        const given = fromB64u(serverProof);
        if (!given || !sameBytes(given, fromB64u(expected))) throw new SignupError("rejected");
        const shown = await compareNumber(subtle, message, serverNonce);
        if (number !== shown) throw new SignupError("rejected");

        async function wait() {
          const until = now() + GIVE_UP_MS;
          for (let first = true; ; first = false) {
            if (!first) await sleep(POLL_MS);
            const text = statusMessage({ inviteId, agentId, spki, clientNonce, serverNonce });
            let state = null;
            let clientId = null;
            try {
              const status = await fetchJson("/api/v2/enroll/status", { inviteId, signature: await sign(keyPair.privateKey, text) });
              // Only the agent's uniform refusal ends it; a limit or a server error leaves it waiting.
              if (status.status === 403) return "rejected";
              if (status.status === 200) ({ state, clientId } = status.json ?? {});
            } catch { /* try again */ }
            if (state === "active" && typeof clientId === "string" && CLIENT_ID.test(clientId)) {
              try {
                await store.put({ keyPair, clientId, agentId, spki });
              } catch {
                throw new SignupError("storage");
              }
              return "active";
            }
            if (state === "expired" || state === "rejected") return state;
            if (now() > until) return "expired";
          }
        }
        return { number: shown, spki, wait };
      } finally {
        code.fill(0);
      }
    }

    async function load() {
      let record;
      try {
        record = await store.get();
      } catch {
        throw new SignupError("storage");
      }
      if (!record) throw new SignupError("none");
      return record;
    }

    async function login() {
      const { keyPair, clientId, agentId, spki } = await load();
      const challenged = await post("/api/v2/session/challenge", { clientId });
      if (challenged.status === 403) throw new SignupError("rejected");
      const challenge = challenged.json?.challenge;
      if (challenged.status !== 200 || typeof challenge !== "string") throw new SignupError("network");
      const signature = await sign(keyPair.privateKey, sessionMessage({ challenge, clientId, agentId, spki }));
      const opened = await post("/api/v2/session", { challenge, clientId, signature });
      if (opened.status === 403) throw new SignupError("rejected");
      const { token, expiresInMs } = opened.json ?? {};
      if (opened.status !== 200 || typeof token !== "string" || !Number.isFinite(expiresInMs)) throw new SignupError("network");
      return { token, expiresInMs };
    }

    async function forget() {
      try {
        await store.delete();
      } catch {
        throw new SignupError("storage");
      }
    }

    return { enroll, login, forget };
  }

  // IndexedDB keeps a non-extractable CryptoKey as it is; localStorage could not.
  function idbStore() {
    let opened = null;
    const open = () => opened ??= new Promise((resolve, reject) => {
      try {
        const request = root.indexedDB.open("radicodex-signup", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("keys");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(new SignupError("storage"));
        request.onblocked = () => reject(new SignupError("storage"));
      } catch {
        reject(new SignupError("storage"));
      }
    }).catch(error => { opened = null; throw error; });
    const run = async (mode, action) => {
      const db = await open();
      return new Promise((resolve, reject) => {
        try {
          const transaction = db.transaction("keys", mode);
          const request = action(transaction.objectStore("keys"));
          transaction.oncomplete = () => resolve(request.result);
          transaction.onerror = transaction.onabort = () => reject(new SignupError("storage"));
        } catch {
          reject(new SignupError("storage"));
        }
      });
    };
    return {
      get: async () => (await run("readonly", s => s.get("self"))) ?? null,
      put: async record => { await run("readwrite", s => s.put(record, "self")); },
      delete: async () => { await run("readwrite", s => s.delete("self")); }
    };
  }

  const api = {
    b64u, fromB64u, p1363ToDer, parseInvite, enrollMessage, statusMessage, sessionMessage, proofs, compareNumber, sameBytes,
    createSignup, SignupError, idbStore
  };
  root.RadicodexSignup = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis === "object" ? globalThis : this);
