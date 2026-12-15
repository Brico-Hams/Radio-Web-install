# Browser sign-up for station v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An operator with no session can enrol a plain browser with their v2 invitation link, then log in from it, without installing RadiCodex.

**Architecture:** A new classic-script module, `remote-signup.js`, carries the v2 client protocol in browser JavaScript (WebCrypto), mirroring `remote-client.cjs`. It is UMD, so the same code runs under `node --test` with `globalThis.crypto`. `remote-ui.js` uses it when no app or desktop session exists, and passes the session token in through the same in-memory path Android already uses. The station gains no new route: only a static file entry.

**Tech Stack:** Plain browser JS (no bundler), WebCrypto (`crypto.subtle`), IndexedDB, Node 24 `node:test`, Edge headless for the DOM test.

**Spec:** `docs/superpowers/specs/2026-12-13-browser-signup-design.md`

## Global Constraints

- Same v2 protocol and byte formats as `tests/fixtures/remote-auth-v2.json`. Reference client: `remote-client.cjs` (`parseLink` line 99, `enroll` line 238, `enrollState` line 278, `session` line 341).
- Public routes used, unchanged: `POST /api/v2/enroll/start` {inviteId, publicKey, clientNonce, proof, signature, label}, `POST /api/v2/enroll/status` {inviteId, signature}, `POST /api/v2/session/challenge` {clientId}, `POST /api/v2/session` {challenge, clientId, signature}.
- Private key: `generateKey({name:"ECDSA", namedCurve:"P-256"}, false, ["sign","verify"])`. Never extractable; never in `localStorage`, the URL or a log.
- The invitation `code` is used only as the HMAC key. It is never sent, and it is dropped after enrolment.
- `serverProof` is checked in constant time before the number is shown. On mismatch the enrolment is cancelled and nothing is saved.
- Rejection messages stay generic: any 403 shows «Solicitud rechazada.»
- The page always talks to its own origin. The `host` and `port` in the invitation are ignored.
- Every new user-visible text gets an entry in `ui-translations.js` (es, en-US, fr, de).
- CSP is unchanged (`script-src 'self'`): no inline script, no inline handler.
- No change to TX, PTT, lease or permission code.
- Copilot writes the code; Claude reviews and commits. No push without the owner's OK.

## Review Focus

1. A link pasted with spaces, line breaks or a trailing period → trimmed and accepted. A link missing `code`, `invite`, `agent` or `spki` → «Enlace de invitación no válido.» and no request is sent (Task 1).
2. The invitation expires while waiting for the admin → «La invitación ha caducado.»; the key pair is discarded and the sign-up screen comes back (Task 2).
3. The admin rejects the number → «El administrador ha rechazado el alta.»; nothing is saved (Task 2).
4. IndexedDB is unavailable (private window, blocked storage) → «Este navegador no permite guardar la clave.» instead of a crash or an endless spinner (Task 2).
5. The client is revoked while the console is open → the next renewal gets 403, the console stops and shows «Solicitud rechazada.» with «Olvidar este navegador» (Task 2 for the logic, Task 3 for the screen).

---

### Task 1: Protocol core in `remote-signup.js`

**Files:**
- Create: `remote-signup.js`
- Create: `tests/remote-signup.test.cjs`
- Modify: `package.json` (add `node --check remote-signup.js` to `check`; add `tests/remote-signup.test.cjs` to `test` after `tests/remote-client.test.cjs`)

**Interfaces:**
- Produces, as `module.exports` in Node and `window.RadicodexSignup` in the browser (same UMD pattern as the end of `ui-translations.js`):
  - `b64u(bytes: Uint8Array): string` / `fromB64u(text: string): Uint8Array | null`: RFC 4648 §5, no padding, canonical only.
  - `p1363ToDer(sig: Uint8Array /*64 bytes*/): Uint8Array`
  - `parseInvite(text: string): { agentId, spki, inviteId, code: Uint8Array } | null`: accepts the `radicodex-remote://pair?v=2&host=…&port=…#spki=…&agent=…&invite=…&code=…` form, trims whitespace and a trailing `.`, and validates each field with the regexes `remote-client.cjs` `parseLink` uses. <!-- secrets-scan: allow format example, no real values -->
  - `enrollMessage({agentId, spki, inviteId, publicKey, clientNonce}): string`, `statusMessage({inviteId, agentId, spki, clientNonce, serverNonce}): string`, `sessionMessage({challenge, clientId, agentId, spki}): string`: fields joined with `\n`, with no trailing newline.
  - `async proofs(subtle, code: Uint8Array, enrollMsg: string, serverNonce?: string): { proof, serverProof? }`
  - `async compareNumber(subtle, enrollMsg: string, serverNonce: string): string /*6 digits*/`
  - `sameBytes(a: Uint8Array, b: Uint8Array): boolean`: constant time, with no early exit.

- [ ] **Step 1: Write failing tests** in `tests/remote-signup.test.cjs`, loading `require("../remote-signup.js")` and `require("./fixtures/remote-auth-v2.json")`. Pass `globalThis.crypto.subtle` as `subtle`:
  - `fixture messages are rebuilt byte for byte`: `assert.equal(enrollMessage(f.input), f.enrollMessage)`, and the same for `statusMessage(f.statusInput)` and `sessionMessage(f.sessionInput)`.
  - `fixture proof, serverProof and number match`: `(await proofs(subtle, fromB64u(f.code), f.enrollMessage, f.serverNonce))` deep-equals `{ proof: f.proof, serverProof: f.serverProof }`, and `await compareNumber(subtle, f.enrollMessage, f.serverNonce) === f.number`. Repeat for every entry of `f.numbers`, including the one that starts with `0`.
  - `p1363 to DER verifies with node crypto`: generate 200 P-256 keys or signatures with WebCrypto, convert with `p1363ToDer`, and check each with `crypto.verify("sha256", msg, {key, dsaEncoding:"der"}, der)`. Assert at least one case had the high bit set in `r` or `s`, and one had a leading zero byte.
  - `parseInvite trims and validates`: a valid link with `"  " + link + ".\n"` parses. Removing each of `code`, `invite`, `agent` and `spki` in turn returns `null`. `https://example.com/#code=…` returns `null`.
  - `sameBytes`: equal → true; differs in the last byte → false; different length → false.
  - `fromB64u refuses non-canonical input`: padding and non-zero unused bits both return `null`.
- [ ] **Step 2: Run and see it fail**: `node --test tests/remote-signup.test.cjs` → FAIL (`Cannot find module '../remote-signup.js'`).
- [ ] **Step 3: Implement the interfaces above in `remote-signup.js`.** HMAC goes through `subtle.importKey("raw", code, {name:"HMAC", hash:"SHA-256"})` and `subtle.sign`. The texts are exactly the fixture's: `client\n<msg>` for `proof` and `server\n<msg>\n<serverNonce>` for `serverProof`. The number is SHA-256 of `number\n<msg>\n<serverNonce>`, read as a big-endian uint32, mod 1000000, padded to 6 digits.
- [ ] **Step 4: Run and see it pass**: the same command, then `npm run check`.
- [ ] **Step 5: Commit**: `feat(remote): browser v2 protocol core (remote-signup.js)`.

### Task 2: Enrol, login, renewal and storage logic

**Files:**
- Modify: `remote-signup.js`
- Create: `tests/remote-signup-flow.test.cjs` (add it to `package.json` `test` after `tests/remote-signup.test.cjs`)

**Interfaces:**
- Consumes: Task 1 exports.
- Produces `createSignup({ subtle, fetchJson, store, randomBytes, now })`, which returns:
  - `async enroll(link: string, label: string): { number: string, wait(): Promise<"active"|"rejected"|"expired"> }`. On `"active"` it has already saved `{ keyPair, clientId, agentId, spki }` in `store`. On any other result it saves nothing.
  - `async login(): { token: string, expiresInMs: number }`. Throws `SignupError("rejected")` on 403 and `SignupError("none")` when `store` holds nothing.
  - `async forget(): void`: deletes the stored record.
  - `SignupError` codes: `"invalid-link"`, `"invalid-label"`, `"rejected"`, `"expired"`, `"storage"`, `"network"`, `"none"`.
- `fetchJson(path: string, body: object): Promise<{ status: number, json: object|null }>` is injected. In the browser it is `fetch(path, {method:"POST", headers:{"Content-Type":"application/json"}, body})` against the page's origin.
- `store` interface: `get(): Promise<record|null>`, `put(record): Promise<void>`, `delete(): Promise<void>`. The browser uses `idbStore()` (database `radicodex-signup`, store `keys`, single key `"self"`), which throws `SignupError("storage")` when IndexedDB fails to open. Tests use a `Map`-backed store.
- `label`: trimmed, 1 to 40 characters (same rule as `normalizeLabel` in `remote-auth.cjs`); otherwise `SignupError("invalid-label")`, before any request is sent.

- [ ] **Step 1: Write failing integration tests** with `startV2` from `tests/helpers/remote-v2.cjs`, as `tests/remote-client.test.cjs` does.
  - Build the invite with `env.agent.auth.createInvite({ operatorId: env.a.operatorId })` and `pairLink` from `remote-admin.cjs`.
  - `fetchJson` is a test helper: `https.request` to `127.0.0.1:env.port` that trusts only the test station's own certificate, passed as `ca`, or reuses `connectPinned` from `remote-client.cjs` with `env.spki`. Never use `rejectUnauthorized:false`. It records every request body.

  Tests:
  - `a browser enrols, the admin confirms the number, and it logs in`: `const { number, wait } = await s.enroll(link, "Portátil")`, then `env.agent.auth.confirmEnroll(invite.id, number)`, then `await wait() === "active"`. `(await s.login()).token` matches `/^[A-Za-z0-9_-]{16,512}$/`, and `GET /api/v2/stations` with `Authorization: Bearer <token>` returns 200.
  - `the invitation code is never sent`: no recorded body contains the base64url `code` string or its raw bytes as hex.
  - `the private key cannot be exported`: `await assert.rejects(subtle.exportKey("pkcs8", record.keyPair.privateKey))`.
  - `a wrong serverProof cancels and saves nothing`: wrap `fetchJson` so it flips one character of `serverProof`. `enroll` rejects with code `"rejected"`, and `store.get()` is `null`.
  - `an expired invitation saves nothing`: inject `now` and advance it past 300 000 ms (as `remote-client.test.cjs` does), or let the agent's clock run out. `wait()` resolves to `"expired"`; the store stays empty.
  - `an admin rejection saves nothing`: reject the enrolment through the agent's auth (`env.agent.auth` reject path used in `tests/remote-auth.test.cjs`). `wait()` resolves to `"rejected"`; the store stays empty.
  - `an invitation from another station is refused`: tamper the link's `agent` with another valid `agt_…` → `enroll` rejects with `"rejected"`.
  - `a revoked browser cannot log in`: after a successful enrol, call `env.agent.store.revokeClient(clientId)` (`remote-access.cjs` line 420; use the accessor `startV2` exposes). Then `login()` rejects with `"rejected"`.
  - `storage failure is reported`: with a store whose `put` throws, `wait()` rejects with code `"storage"`.
- [ ] **Step 2: Run and see it fail**: `node --test tests/remote-signup-flow.test.cjs` → FAIL (`createSignup is not a function`).
- [ ] **Step 3: Implement `createSignup`, `SignupError` and `idbStore` in `remote-signup.js`.**
  - Follow `remote-client.cjs` `enroll`, `enrollState` and `session` step for step: same field order, same `clientNonce` size (32 random bytes, b64u), and a status poll interval no faster than the reference client's.
  - Sign with `subtle.sign({name:"ECDSA", hash:"SHA-256"}, privateKey, utf8)` and send `b64u(p1363ToDer(sig))`.
  - Zero `code` with `.fill(0)` once enrolment ends, however it ends.
- [ ] **Step 4: Run and see it pass**: the same command, and `node --test tests/remote-signup.test.cjs tests/remote-client.test.cjs tests/remote-auth.test.cjs`.
- [ ] **Step 5: Commit**: `feat(remote): browser enrol, login and key storage`.

### Task 3: Console screens and station wiring

**Files:**
- Modify: `remote-agent.cjs:138-140` (`STATIC_FILES`): add `"/remote-signup.js": ["remote-signup.js", "text/javascript; charset=utf-8"]`.
- Modify: `remote.html`: add `<script src="remote-signup.js" defer></script>` before `remote-ui.js`, plus a hidden `<section id="signup">` with the sign-up form (link textarea, label input, submit), a number panel, and a «Olvidar este navegador» button.
- Modify: `remote-ui.js` around lines 61-80 and 2063-2068.
- Modify: `ui-translations.js` (new entries, 4 languages).
- Create: `tests/remote-signup-dom.test.cjs` (add it to the `test:remote-dom` script next to `tests/remote-spectrum-dom.test.cjs`).

**Interfaces:**
- Consumes: `window.RadicodexSignup.createSignup`, `idbStore`, `SignupError` (Task 2).
- `remote-ui.js` keeps `sessionFromApp` and `desktopProxy` exactly as they are.
- New mode: `browserSignup = !desktopProxy && !sessionFromApp && !params.has("token") && !sessionStorage.getItem(TOKEN_KEY)`.
- In that mode the old «Falta el token…» notify is not reached. Instead:
  - `login()` runs; on success, set `token` and start a renewal timer that calls `login()` again at `expiresInMs - 60_000`, through the same in-place replace as `window.radicodexSession`.
  - On `"none"`, show `#signup`.
  - On `"rejected"`, show «Solicitud rechazada.» with the forget button.
- The legacy `#token=` path is untouched.

Exact Spanish copy (add each to `ui-translations.js` with en-US, fr and de):
- «Darme de alta en esta estación», «Pega el enlace de invitación que te ha dado el administrador.», «Nombre de este dispositivo», «Dar de alta», «Comprueba que el administrador ve este número:», «Esperando la confirmación del administrador…», «Olvidar este navegador», «Enlace de invitación no válido.», «La invitación ha caducado.», «El administrador ha rechazado el alta.», «Este navegador no permite guardar la clave.», «Solicitud rechazada.» (already exists; reuse it), «No se puede conectar con la estación.», «El nombre debe tener entre 1 y 40 caracteres.»

- [ ] **Step 1: Write failing DOM test** in `tests/remote-signup-dom.test.cjs`, copying the browser launch and server pattern of `tests/remote-spectrum-dom.test.cjs`. Serve the real `remote.html`, `remote-ui.js` and `remote-signup.js` from a local HTTPS-less static server, and stub `fetch`:
  - `a page without a session shows the sign-up form, not the token error`: `#signup` is visible; the body text does not contain «Falta el token».
  - `after a stubbed enrol and login the console replaces the form`: stub `enroll/start` with fixture-derived values, `enroll/status` → `{state:"active", clientId}`, `session/challenge` and `session` → token. Fill the link from the fixture input, submit, see the 6-digit number, then the console's radio selector, with `#signup` hidden.
  - `a 403 on login shows the rejection and the forget button`.
  - It skips cleanly when `RADICODEX_DOM_BROWSER` is unset, as the spectrum DOM test does.
- [ ] **Step 2: Run and see it fail**: `RADICODEX_DOM_BROWSER="C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" node --test tests/remote-signup-dom.test.cjs` → FAIL (`#signup` not found).
- [ ] **Step 3: Implement the wiring and the screens above.** Keep event handlers in JS (CSP). Reuse the console's existing CSS classes.
- [ ] **Step 4: Run and see it pass**: the DOM test; `npm run check`; and `node --test tests/remote-ui-buttons.test.cjs tests/remote-console-mobile.test.cjs tests/ui-i18n.test.cjs tests/remote-agent-v2.test.cjs`. The i18n test must find all new strings translated.
- [ ] **Step 5: Commit**: `feat(remote): sign up and log in from a plain browser`.

### Task 4: Docs and full verification

**Files:**
- Modify: `docs/REMOTE_STATION.md`. Add a section «Acceso desde el navegador» covering:
  - the steps;
  - the certificate warning on the LAN;
  - comparing the `spki` fingerprint with the administrator;
  - the recommendation to publish with a real certificate (PR #40);
  - the limitation that a browser cannot pin the certificate;
  - how the administrator revokes a browser.
- Modify: `CHANGELOG.md`. Under a new `## [Unreleased]`, add «Añadido: alta y acceso a la estación v2 desde un navegador.»

- [ ] **Step 1: Write the docs above.**
- [ ] **Step 2: Full verification**:
  - `npm run check`;
  - the full `npm test` file list at `--test-concurrency=2`, expecting 0 failures;
  - `npm run test:remote-dom` with `RADICODEX_DOM_BROWSER` set.
- [ ] **Step 3: Manual check on the bench station.** Run the station from this branch. Open `https://<lan-ip>:8788/` in Edge, accept the certificate, and enrol with an invite from the admin panel. The owner confirms the number in the admin panel. The console loads; reload logs in again; the admin revokes the browser; the next renewal shows «Solicitud rechazada.»
- [ ] **Step 4: Commit**: `docs(remote): browser access to station v2`.
- [ ] **Step 5: Independent security review** of the branch, as the product plan requires for auth changes, before the PR leaves draft.
