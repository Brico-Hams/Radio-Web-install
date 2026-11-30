(function (root) {
  "use strict";
  // Ferrite app packages (FPKG v1): strict validator, install gate and app catalog.
  // Port of the reference validator crates/ferrite-package (branch copilot/t2-ferrite-framework, docs/PACKAGE_FORMAT.md):
  // same field rules, same check order and same error names, so every front end reports the same reason. It is
  // checked against the shared vector file tests/fixtures/ferrite-package-vectors.json (verdicts from the Rust crate).
  // Everything fails closed: any doubt rejects the package and nothing is written.
  const R = root.RadioWorkspace = root.RadioWorkspace || {};
  const H = typeof module !== "undefined" ? require("./ferrite-hash.js") : R.FerriteHash;

  const MAGIC = [0x46, 0x50, 0x4b, 0x47];
  const FORMAT = 1, SIG_LEN = 64, HASH_LEN = 32, KEY_ID_LEN = 8, MAX_PACKAGE = 256 * 1024, MAX_RESOURCES = 16;
  const PERM = Object.freeze({ READ_RADIO: 1, STORAGE: 2, GPS: 4, AUDIO_RX: 8 });
  const PERM_ALL = 15;
  const PERM_NAMES = Object.freeze({ 1: "read_radio", 2: "storage", 4: "gps", 8: "audio_rx" });

  class PackageError extends Error {
    constructor(code, debug) {
      super(debug || code);
      this.code = code;
    }
  }
  const err = (code, args = "") => new PackageError(code, code + args);
  const badField = what => err("BadField", `("${what}")`);

  // ---- Ed25519 verification (RFC 8032), strict like ed25519-dalek verify_strict. Public data only: not constant time.
  const P = (1n << 255n) - 19n;
  const L = (1n << 252n) + 27742317777372353535851937790883648493n;
  const mod = (a, m = P) => { const r = a % m; return r < 0n ? r + m : r; };
  function pow(base, exp, m = P) {
    let result = 1n, b = mod(base, m), e = exp;
    while (e > 0n) { if (e & 1n) result = (result * b) % m; b = (b * b) % m; e >>= 1n; }
    return result;
  }
  const inv = a => pow(a, P - 2n);
  const D = mod(-121665n * inv(121666n));
  const D2 = mod(D << 1n);
  const SQRT_M1 = pow(2n, (P - 1n) >> 2n);
  const leToBig = bytes => { let v = 0n; for (let i = bytes.length - 1; i >= 0; i--) v = (v << 8n) | BigInt(bytes[i]); return v; };
  function bigToLe(v, len) {
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) { out[i] = Number(v & 255n); v >>= 8n; }
    return out;
  }
  function recoverX(y, xOdd) {
    const y2 = mod(y * y);
    const x2 = mod((y2 - 1n) * inv(mod(D * y2 + 1n)));
    let x = pow(x2, (P + 3n) >> 3n);
    if (mod(x * x - x2) !== 0n) x = mod(x * SQRT_M1);
    if (mod(x * x - x2) !== 0n) return null;
    if (x === 0n && xOdd) return null;
    if (((x & 1n) === 1n) !== xOdd) x = mod(P - x);
    return [x, y, 1n, mod(x * y)];
  }
  const BASE = recoverX(mod(4n * inv(5n)), false);
  function decode(enc) {
    const xOdd = (enc[31] & 0x80) !== 0;
    const yb = Uint8Array.from(enc);
    yb[31] &= 0x7f;
    const y = leToBig(yb);
    return y >= P ? null : recoverX(y, xOdd);
  }
  function encode(pt) {
    const zi = inv(pt[2]);
    const x = mod(pt[0] * zi), y = mod(pt[1] * zi);
    const out = bigToLe(y, 32);
    if (x & 1n) out[31] |= 0x80;
    return out;
  }
  function add(p, q) {
    const a = mod((p[1] - p[0]) * (q[1] - q[0]));
    const b = mod((p[1] + p[0]) * (q[1] + q[0]));
    const c = mod(p[3] * D2 * q[3]);
    const d = mod((p[2] << 1n) * q[2]);
    const e = b - a, f = d - c, g = d + c, h = b + a;
    return [mod(e * f), mod(g * h), mod(f * g), mod(e * h)];
  }
  function mul(s, p) {
    let q = [0n, 1n, 1n, 0n];
    for (let i = s.toString(2).length - 1; i >= 0; i--) {
      q = add(q, q);
      if ((s >> BigInt(i)) & 1n) q = add(q, p);
    }
    return q;
  }
  function isSmallOrder(p) {
    const e = mul(8n, p);
    return mod(e[0]) === 0n && mod(e[1] - e[2]) === 0n;
  }
  const equalBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  function concat(...parts) {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let off = 0;
    for (const p of parts) { out.set(p, off); off += p.length; }
    return out;
  }
  function isValidPublicKey(publicKey) {
    return publicKey instanceof Uint8Array && publicKey.length === 32 && decode(publicKey) !== null;
  }
  function verifyStrict(publicKey, message, signature) {
    if (publicKey.length !== 32 || signature.length !== 64) return false;
    const s = leToBig(signature.subarray(32, 64));
    if (s >= L) return false;
    const a = decode(publicKey), r = decode(signature.subarray(0, 32));
    if (!a || !r || isSmallOrder(a) || isSmallOrder(r)) return false;
    const k = mod(leToBig(H.sha512(concat(signature.subarray(0, 32), publicKey, message))), L);
    return equalBytes(encode(mul(s, BASE)), encode(add(r, mul(k, a))));
  }

  // ---- FPKG parsing and validation
  const keyId = publicKey => H.sha256(publicKey).subarray(0, KEY_ID_LEN);
  const trustedKey = hexOrBytes => {
    const publicKey = typeof hexOrBytes === "string" ? H.fromHex(hexOrBytes) : Uint8Array.from(hexOrBytes);
    return { publicKey, keyId: keyId(publicKey) };
  };

  class Reader {
    constructor(bytes) { this.b = bytes; this.pos = 0; }
    get remaining() { return this.b.length - this.pos; }
    take(n) {
      if (n > this.remaining) throw err("Truncated");
      const out = this.b.subarray(this.pos, this.pos + n);
      this.pos += n;
      return out;
    }
    u8() { return this.take(1)[0]; }
    u16() { const v = this.take(2); return v[0] | (v[1] << 8); }
    u32() { const v = this.take(4); return (v[0] | (v[1] << 8) | (v[2] << 16) | (v[3] << 24)) >>> 0; }
    text(what, max, identifier) {
      const n = this.u8();
      if (n === 0 || n > max) throw badField(what);
      const s = this.take(n);
      for (const c of s) {
        const ok = identifier ? (c >= 0x61 && c <= 0x7a) || (c >= 0x30 && c <= 0x39) || c === 0x2e || c === 0x2d || c === 0x5f : c >= 0x20 && c < 0x7f;
        if (!ok) throw badField(what);
      }
      return String.fromCharCode(...s);
    }
  }

  function parse(pkg) {
    if (!(pkg instanceof Uint8Array)) throw badField("package");
    if (pkg.length > MAX_PACKAGE) throw err("TooLarge");
    const r = new Reader(pkg);
    if (!equalBytes(r.take(4), MAGIC)) throw err("BadMagic");
    const fmt = r.u8();
    if (fmt !== FORMAT) throw err("BadFormat", `(${fmt})`);
    if (r.u8() !== 0) throw badField("flags");
    const m = { resources: [] };
    m.appId = r.text("app_id", 48, true);
    m.vendor = r.text("vendor", 32, false);
    m.version = [r.u16(), r.u16(), r.u16()];
    m.versionCode = r.u32();
    m.rollbackFloor = r.u32();
    if (m.rollbackFloor > m.versionCode) throw badField("rollback_floor");
    m.model = r.text("model", 32, false);
    m.hwRevMask = r.u16();
    if (m.hwRevMask === 0) throw badField("hw_rev_mask");
    m.abi = r.u16();
    m.minApi = r.u16();
    m.permissions = r.u32();
    if ((m.permissions & ~PERM_ALL) !== 0) throw badField("permissions");
    m.stateBytes = r.u32();
    const count = r.u8();
    if (count > MAX_RESOURCES) throw badField("resources");
    let total = 0;
    for (let i = 0; i < count; i++) {
      const kind = r.u8(), size = r.u32();
      total += size;
      m.resources.push({ kind, size });
    }
    m.payloadLen = r.u32();
    if (total > m.payloadLen) throw err("SizeMismatch");
    m.payloadSha256 = r.take(HASH_LEN);
    m.keyId = r.take(KEY_ID_LEN);
    const headerLen = r.pos;
    const payload = r.take(m.payloadLen);
    const signature = r.take(SIG_LEN);
    if (r.remaining !== 0) throw err("TrailingBytes");
    return { manifest: m, payload, signature, signed: pkg.subarray(0, headerLen + payload.length) };
  }

  /**
   * target = { model, hwRev, abi, api, granted, maxState, maxPayload, trusted:[trustedKey], installed:number|null, floor }.
   * Order: layout, signer, signature, payload hash, fit to the radio, anti-downgrade. Throws PackageError.
   */
  function validate(pkg, target) {
    const p = parse(pkg), m = p.manifest;
    const signer = target.trusted.find(k => equalBytes(k.keyId, m.keyId));
    if (!signer || !isValidPublicKey(signer.publicKey)) throw err("UnknownKey");
    if (!verifyStrict(signer.publicKey, p.signed, p.signature)) throw err("BadSignature");
    if (!H.constantTimeEqual(H.sha256(p.payload), m.payloadSha256)) throw err("HashMismatch");
    if (m.model !== target.model) throw err("WrongModel");
    if (!Number.isInteger(target.hwRev) || target.hwRev < 0 || target.hwRev >= 16 || (m.hwRevMask & (1 << target.hwRev)) === 0) throw err("WrongRevision");
    if (m.abi !== target.abi) throw err("AbiMismatch", ` { package: ${m.abi}, radio: ${target.abi} }`);
    if (m.minApi > target.api) throw err("ApiTooNew", ` { needs: ${m.minApi}, radio: ${target.api} }`);
    const missing = (m.permissions & ~target.granted) >>> 0;
    if (missing !== 0) throw err("PermissionNotGranted", `(${missing})`);
    if (m.stateBytes > target.maxState) throw err("TooMuchState", ` { needs: ${m.stateBytes}, limit: ${target.maxState} }`);
    if (m.payloadLen > target.maxPayload) throw err("PayloadTooBig", ` { size: ${m.payloadLen}, limit: ${target.maxPayload} }`);
    if (m.versionCode < target.floor) throw err("BelowFloor", ` { floor: ${target.floor}, package: ${m.versionCode} }`);
    if (target.installed !== null && target.installed !== undefined && m.versionCode < target.installed)
      throw err("Downgrade", ` { installed: ${target.installed}, package: ${m.versionCode} }`);
    return { manifest: m, payload: p.payload };
  }

  function permissionNames(mask) {
    return Object.entries(PERM_NAMES).filter(([bit]) => mask & Number(bit)).map(([, name]) => name);
  }

  // ---- Install gate
  class InstallState {
    constructor(saved) {
      this.apps = new Map();
      if (saved) {
        if (saved.schema !== 1 || typeof saved.apps !== "object" || saved.apps === null) throw new Error("Estado de instalacion Ferrite no valido.");
        for (const [id, v] of Object.entries(saved.apps)) {
          if (!Number.isSafeInteger(v?.installed) || !Number.isSafeInteger(v?.floor) || v.installed < 0 || v.floor < 0)
            throw new Error("Estado de instalacion Ferrite no valido.");
          this.apps.set(id, { installed: v.installed, floor: v.floor });
        }
      }
    }
    installed(appId) { return this.apps.has(appId) ? this.apps.get(appId).installed : null; }
    floor(appId) { return this.apps.has(appId) ? this.apps.get(appId).floor : 0; }
    record(appId, versionCode, rollbackFloor) {
      this.apps.set(appId, { installed: versionCode, floor: Math.max(rollbackFloor, this.floor(appId)) });
    }
    toJSON() { return { schema: 1, apps: Object.fromEntries(this.apps) }; }
  }

  const identityKnown = id => !!id && typeof id.model === "string" && id.model.length > 0 && Number.isInteger(id.sdkAbi) && id.sdkAbi > 0 &&
    Number.isInteger(id.apiLevel) && id.apiLevel > 0 && Number.isInteger(id.hwRev) && id.hwRev >= 0 &&
    Number.isInteger(id.granted) && Number.isInteger(id.maxState) && Number.isInteger(id.maxPayload);

  class PackageInstaller {
    /** identity = { model, hwRev, sdkAbi, apiLevel, granted, maxState, maxPayload } as reported by the radio (never guessed). */
    constructor(identity, trusted, state = new InstallState()) {
      this.identity = identity; this.trusted = trusted.slice(); this.state = state;
    }
    target(installed, floor) {
      const i = this.identity;
      return { model: i.model, hwRev: i.hwRev, abi: i.sdkAbi, api: i.apiLevel, granted: i.granted, maxState: i.maxState,
        maxPayload: i.maxPayload, trusted: this.trusted, installed, floor };
    }
    preflight(pkg) {
      if (!identityKnown(this.identity)) throw new PackageError("IdentityUnknown", "IdentityUnknown");
      const peek = validate(pkg, this.target(null, 0));
      const id = peek.manifest.appId;
      return validate(pkg, this.target(this.state.installed(id), this.state.floor(id)));
    }
    /** Validate, then write. State changes only after the writer confirms; with no writer nothing is written. */
    async install(pkg, writer) {
      const v = this.preflight(pkg);
      if (typeof writer?.write !== "function") throw new PackageError("WriterUnavailable", "WriterUnavailable");
      await writer.write(v.manifest, v.payload);
      this.state.record(v.manifest.appId, v.manifest.versionCode, v.manifest.rollbackFloor);
      return v.manifest;
    }
  }

  // ---- Catalog (metadata only: it never replaces package validation)
  const APP_ID = /^[a-z0-9._-]{1,48}$/;
  const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}\.fpkg$/;
  function parseCatalog(text) {
    let doc;
    try { doc = JSON.parse(text); } catch { throw new PackageError("CatalogMalformed", "CatalogMalformed"); }
    const bad = why => new PackageError("CatalogMalformed", `CatalogMalformed(${why})`);
    if (!doc || typeof doc !== "object" || doc.schema !== 1 || !Array.isArray(doc.apps) || doc.apps.length > 256) throw bad("schema");
    const seen = new Set();
    const apps = doc.apps.map(a => {
      if (!a || typeof a !== "object") throw bad("entry");
      const { appId, name, version, versionCode, model, size, sha256, file, description } = a;
      if (typeof appId !== "string" || !APP_ID.test(appId)) throw bad("appId");
      if (seen.has(appId)) throw bad("duplicate");
      seen.add(appId);
      if (typeof name !== "string" || name.length < 1 || name.length > 64 || /[\u0000-\u001f<>]/.test(name)) throw bad("name");
      if (typeof version !== "string" || !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version)) throw bad("version");
      if (!Number.isSafeInteger(versionCode) || versionCode < 0 || versionCode > 0xffffffff) throw bad("versionCode");
      if (typeof model !== "string" || model.length < 1 || model.length > 32) throw bad("model");
      if (!Number.isSafeInteger(size) || size < 1 || size > MAX_PACKAGE) throw bad("size");
      if (typeof sha256 !== "string" || !/^[0-9a-f]{64}$/.test(sha256)) throw bad("sha256");
      if (typeof file !== "string" || !FILE_NAME.test(file)) throw bad("file");
      if (description !== undefined && (typeof description !== "string" || description.length > 400 || /[\u0000-\u001f<>]/.test(description))) throw bad("description");
      return { appId, name, version, versionCode, model, size, sha256, file, description: description || "" };
    });
    return { schema: 1, apps };
  }

  /** Checks downloaded bytes against their catalog entry, then runs the full FPKG validation through the installer. */
  function checkCatalogPackage(entry, bytes, installer) {
    if (!(bytes instanceof Uint8Array) || bytes.length !== entry.size) throw new PackageError("CatalogMismatch", "CatalogMismatch(size)");
    if (H.toHex(H.sha256(bytes)) !== entry.sha256) throw new PackageError("CatalogMismatch", "CatalogMismatch(sha256)");
    const v = installer.preflight(bytes);
    if (v.manifest.appId !== entry.appId || v.manifest.versionCode !== entry.versionCode || v.manifest.model !== entry.model)
      throw new PackageError("CatalogMismatch", "CatalogMismatch(manifest)");
    return v;
  }

  const api = { PackageError, PERM, PERM_NAMES, MAX_PACKAGE, validate, parse, trustedKey, keyId, verifyStrict, isValidPublicKey,
    permissionNames, InstallState, PackageInstaller, parseCatalog, checkCatalogPackage };
  Object.assign(R, { FerriteFpkg: api });
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
