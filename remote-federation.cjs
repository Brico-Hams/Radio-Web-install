"use strict";
// Federated sign-in of the station's administrators: the settings the owner saves from the panel (remote-federation.json)
// and the SAML 2.0 checks. Google and Microsoft can also come from environment variables; a saved provider wins.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { writeAtomic } = require("./remote-files.cjs");
const { createVault } = require("./remote-secrets.cjs");

const FEDERATION_FILE = "remote-federation.json";
const CLIENT_ID = /^[\w.-]{1,255}$/;
const GUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SECRET = /^[\x21-\x7e]{1,255}$/;
const PRINTABLE = /^[^\s\p{Cc}](?:[^\p{Cc}]{0,1022}[^\s\p{Cc}])?$/u;
const MAX_SAML = 96 * 1024;
// The library searches the answer before it checks the signature, and its cost grows with the square of the number of
// elements. This process also runs the TX safety timers, so an answer is refused before it can hold them up.
const MAX_MARKUP = 1000;

const GOOGLE_SECRET = "google-client-secret";

const invalid = code => Object.assign(new Error(code), { code, status: 400 });

// A certificate as the provider shows it: PEM, or only its base64 text.
function certificateOf(text) {
  if (typeof text !== "string" || text.length > 16_384) throw invalid("SAML_CERTIFICATE_INVALID");
  const base64 = text.replace(/-----(?:BEGIN|END) CERTIFICATE-----/g, "").replace(/\s+/g, "");
  let certificate;
  try {
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new Error();
    certificate = new crypto.X509Certificate(Buffer.from(base64, "base64"));
  } catch { throw invalid("SAML_CERTIFICATE_INVALID"); }
  // The library verifies RSA signatures only.
  const key = certificate.publicKey;
  if (key.asymmetricKeyType !== "rsa" || key.asymmetricKeyDetails.modulusLength < 2048) throw invalid("SAML_CERTIFICATE_INVALID");
  return certificate;
}

const CHECKS = {
  google(body, previous) {
    // The panel never gets the secret back, so an empty field keeps it, but only for the same client.
    const secret = body.secret || (previous?.clientId === body.clientId ? previous?.secret : undefined);
    if (typeof body.clientId !== "string" || !CLIENT_ID.test(body.clientId) || typeof secret !== "string" || !SECRET.test(secret)) throw invalid("GOOGLE_INVALID");
    return { clientId: body.clientId, secret };
  },
  microsoft(body) {
    if (typeof body.clientId !== "string" || !GUID.test(body.clientId)) throw invalid("MICROSOFT_INVALID");
    return { clientId: body.clientId };
  },
  saml(body) {
    let entry;
    try { entry = new URL(body.entryPoint); } catch { throw invalid("SAML_URL_INVALID"); }
    if (typeof body.entryPoint !== "string" || body.entryPoint.length > 2048 || entry.protocol !== "https:" ||
        entry.username || entry.password || entry.hash) throw invalid("SAML_URL_INVALID");
    if (typeof body.idpIssuer !== "string" || !PRINTABLE.test(body.idpIssuer)) throw invalid("SAML_ISSUER_INVALID");
    return { entryPoint: entry.href, idpIssuer: body.idpIssuer, certificate: certificateOf(body.certificate).toString() };
  }
};
const FIELDS = { google: ["clientId", "secret"], microsoft: ["clientId"], saml: ["entryPoint", "idpIssuer", "certificate"] };

function createFederation({ configDir, port, env = process.env }) {
  const file = path.join(configDir, FEDERATION_FILE);
  const vault = createVault({ dir: configDir });
  const origin = `http://localhost:${port}`;
  const acs = `${origin}/api/admin/saml/acs`;
  const entityId = `${origin}/saml`;
  const fromEnv = {
    ...(env.RADICODEX_GOOGLE_CLIENT_ID && env.RADICODEX_GOOGLE_CLIENT_SECRET ?
      { google: { clientId: env.RADICODEX_GOOGLE_CLIENT_ID, secret: env.RADICODEX_GOOGLE_CLIENT_SECRET } } : {}),
    ...(env.RADICODEX_MICROSOFT_CLIENT_ID ? { microsoft: { clientId: env.RADICODEX_MICROSOFT_CLIENT_ID } } : {})
  };

  // Every saved provider is checked again when read: a damaged or edited file only disables that provider, never the PIN.
  function stored() {
    try {
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      return Object.fromEntries(Object.keys(CHECKS).filter(provider => data?.[provider]).map(provider => [provider, data[provider]]));
    } catch { return {}; }
  }
  // In the file the Google secret is sealed.
  const plain = (provider, { sealed, ...entry }) =>
    (provider === "google" ? { clientId: entry.clientId, secret: vault.unseal(GOOGLE_SECRET, sealed) } : entry);
  function saved() {
    const result = {};
    for (const [provider, entry] of Object.entries(stored())) {
      try { result[provider] = CHECKS[provider](plain(provider, entry)); } catch { /* that provider stays off */ }
    }
    return result;
  }
  saved(); // opens the key now, at start-up, and not later while a radio may be transmitting
  const settings = () => ({ ...fromEnv, ...saved() });

  async function save(body) {
    const { provider } = body;
    if (typeof provider !== "string" || !Object.hasOwn(CHECKS, provider)) throw invalid("FEDERATION_INVALID");
    if (provider === "google" && body.remove !== true) await vault.ready();
    // From the file as it is: a provider that cannot be opened now is kept, not lost, when another one is saved.
    const next = stored();
    if (body.remove === true && Object.keys(body).length === 2) delete next[provider];
    else {
      if (Object.keys(body).some(key => key !== "provider" && !FIELDS[provider].includes(key))) throw invalid("FEDERATION_INVALID");
      const entry = CHECKS[provider](body, saved()[provider]);
      next[provider] = provider === "google" ? { clientId: entry.clientId, sealed: vault.seal(GOOGLE_SECRET, entry.secret) } : entry;
    }
    writeAtomic(file, Buffer.from(`${JSON.stringify(next, null, 2)}\n`), fs.renameSync);
  }

  // What the owner's panel shows. The Google secret is never sent, only whether there is one.
  function view() {
    const own = saved();
    const all = settings();
    const kept = stored().google;
    const certificate = all.saml && new crypto.X509Certificate(all.saml.certificate);
    return {
      redirect: `${origin}/api/admin/oidc/callback`, acs, entityId,
      google: { locked: Boolean(kept) && !own.google, source: own.google ? "panel" : all.google ? "env" : null, clientId: (typeof kept?.clientId === "string" ? kept : all.google)?.clientId ?? "", secretSet: Boolean(all.google) },
      microsoft: { source: own.microsoft ? "panel" : all.microsoft ? "env" : null, clientId: all.microsoft?.clientId ?? "" },
      saml: { source: own.saml ? "panel" : null, entryPoint: all.saml?.entryPoint ?? "", idpIssuer: all.saml?.idpIssuer ?? "",
        certificate: all.saml?.certificate ?? "", fingerprint: certificate?.fingerprint256 ?? "",
        validTo: certificate ? new Date(certificate.validTo).toISOString() : "" }
    };
  }

  // One client per sign-in: its private cache holds only this request's id, so a response can answer no other request.
  function samlClient(saml) {
    const { SAML, ValidateInResponseTo } = require("@node-saml/node-saml");
    const requests = new Map();
    return new SAML({
      callbackUrl: acs, entryPoint: saml.entryPoint, issuer: entityId, audience: entityId, idpCert: saml.certificate,
      signatureAlgorithm: "sha256", digestAlgorithm: "sha256", identifierFormat: null, disableRequestedAuthnContext: true,
      wantAssertionsSigned: true, wantAuthnResponseSigned: false, acceptedClockSkewMs: 60_000, maxAssertionAgeMs: 5 * 60_000,
      validateInResponseTo: ValidateInResponseTo.always, requestIdExpirationPeriodMs: 5 * 60_000,
      cacheProvider: {
        saveAsync: async (key, value) => { requests.set(key, value); return { value, createdAt: Date.now() }; },
        getAsync: async key => requests.get(key) ?? null,
        removeAsync: async key => (requests.delete(key) ? key : null)
      }
    });
  }

  async function samlStart(saml, relayState) {
    const client = samlClient(saml);
    return { client, url: await client.getAuthorizeUrlAsync(relayState, undefined, {}) };
  }

  // The stable identity inside a verified response, or an error. The issuer is part of it: another provider that names
  // the same person is another identity and has to be linked again.
  async function samlSubject(saml, client, encoded) {
    if (typeof encoded !== "string" || encoded.length > MAX_SAML) throw new Error("SAML response");
    const base64 = encoded.replace(/\s/g, "");
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new Error("SAML response");
    const xml = Buffer.from(base64, "base64").toString("utf8");
    if (xml.split("<").length > MAX_MARKUP || xml.split("=").length > MAX_MARKUP) throw new Error("SAML size");
    // Neither DTDs nor comments belong in a response, and both have been used to forge one. SHA-1 is not accepted.
    if (/<!/.test(xml) || /xmldsig#(?:rsa-)?sha1\b/.test(xml)) throw new Error("SAML content");
    const { profile } = await client.validatePostResponseAsync({ SAMLResponse: base64 });
    if (!profile || profile.issuer !== saml.idpIssuer) throw new Error("SAML issuer");
    if (typeof profile.nameID !== "string" || !PRINTABLE.test(profile.nameID) || /:transient$/.test(profile.nameIDFormat ?? "")) throw new Error("SAML subject");
    return JSON.stringify([profile.issuer, profile.nameID]);
  }

  return { settings, save, view, samlStart, samlSubject };
}

module.exports = { createFederation, FEDERATION_FILE, MAX_SAML };
