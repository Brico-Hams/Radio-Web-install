# Ferrite RT-950 in RadiCodex web/desktop

TEST BUILD - not validated on hardware.

Page: `ferrite.html` (nav entry "Ferrite RT-950"). Modules (UMD, `globalThis.RadioWorkspace`):

| Module | Purpose |
|---|---|
| `ferrite-hash.js` | sync SHA-256/512, HMAC, constant-time compare |
| `ferrite-fpkg.js` | FPKG parse/validate (Ed25519 verifyStrict), installer state machine, catalog; fail closed |
| `ferrite-link.js` | COBS/CRC frames, channel/contact codecs, verify-after-write client, UTC clock, snapshot |
| `ferrite-aprs.js` | 67-char RT-950 limit, radio-accepted payload vs internal preview, ACK/retry, history |
| `ferrite-remote.js` / `ferrite-remote-net.js` | bricohams-remote-station protocol v2 client, status first, role-gated controls; overlay-only addresses |
| `ferrite-foxhunt.js` | FHE1 lines, durable queue, HTTPS-only sync per SERVER_API.md |
| `ferrite-backup.js` / `ferrite-backup-ui.js` | complete backup over the cable: reader image `fdump` to `.fbin`, data copy via `DATA_READ` (no calibration), bootloader load of the reader and Ferrite reinstall (signed files, explicit confirmation). See `RESPALDO-COMPLETO.md` |
| `ferrite-sstv.js` | SSTV pictures to send, over the programming cable only (header last, CRC checked) |
| `ferrite-ui.js` | page glue, Web Bluetooth (FFE0/FFE1), Web NFC (optional) |

## Known gaps
- Package install writer is not implemented: firmware has no package loader and does not expose its identity (GAP-1/2/3). The UI does preflight only; the install button stays disabled.
- Browsers cannot open raw TCP: the remote panel needs a WebSocket gateway (not shipped) that performs the broker attach. Protocol v2 authenticates with HMAC but does not encrypt; rely on the overlay network.
- `ferrite.html` CSP allows `connect-src 'self' https: wss: ws:`; destination policy is enforced in code (overlay for station, HTTPS for Fox Hunt).
- No Italian UI locale exists in the app (es/en/fr/de only).
- Not implemented: remote pairing tokens, satellite module.
- The Fox Hunt server must already know the node key (registration is out of scope).
- FPKG vectors were generated from the t2 Rust crate; they validate the port, not the rules.
