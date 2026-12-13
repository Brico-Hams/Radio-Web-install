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

  const api = { b64u, fromB64u, p1363ToDer, parseInvite, enrollMessage, statusMessage, sessionMessage, proofs, compareNumber, sameBytes };
  root.RadicodexSignup = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis === "object" ? globalThis : this);
