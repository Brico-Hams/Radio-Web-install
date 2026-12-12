# Integrated remote station

The original BricoHam Remote Station development is incorporated as
`remote-station/` into **Bricohams Radio Workspace / RadiCodex**.
The component's own code, tests, documents, and mobile projects are kept intact,
without caches, local SDKs, secrets, or build binaries.
The root GPL-3.0-or-later license and the component's MIT notices are preserved;
the licenses of dependencies and third-party assets are not changed.

## When to use each remote implementation

The project contains two independent remote stations:

| Name in the interface | Code | Use when |
| --- | --- | --- |
| **Remote station (Python host/agent)** | `remote-station/`, `station.html` | You need a coordinating HTTPS host, headless Python agents, and web/Android/iOS clients. The Android client only connects. |
| **Remote shack (rigctld, desktop)** | `remote-agent.cjs`, `remote-station.cjs`, `remote-relay.cjs`, `remoto.html` (README: «Remote shack») | You want to control a radio through Hamlib `rigctld` from the desktop/Raspberry Pi app, with its own relay, Opus audio, and the FTX-1 tuner. |

They do not share ports or configuration (the second one uses `~/.radicodex/`). The
radio catalogs and the FTX-1 CAT parsing are duplicated on purpose: they have not
been unified because the formats differ. The TX protections (TX
disabled by default, high-SWR protection, ATAS/tuning time limits,
emergency stop, and PTT watchdogs) are kept in both.

## Integration and limits

- The web navigation links **Remote station (Python host/agent)** only once.
  It prepares a validated HTTPS URL
  and opens the client served by the host; it does not collect or send tokens. The
  **Remote shack (rigctld, desktop)** entry appears only on the desktop.
- RadiCodex Android includes an internal HTTPS screen: no native JavaScript
  bridges, file access, or mixed content. It pins the selected origin,
  rejects invalid certificates, and requests permission only for the microphone.
  When moved to the background it destroys the page/session, with no automatic reconnection.
- The dedicated Android client and the iPhone/iPad project remain in
  `remote-station/apps/web-console/`, with official BricoHams branding, colors, typography, and assets.
  iOS requires a Mac/Xcode to build and sign.
- The coordinating host and the headless agents run separately.
  The [independent USB Android agent](../../../remote-station/docs/agente-android-usb.md)
  has its own APK, an outbound WSS link, and read-only FTX-1 CAT, with
  explicit selection and ES/EN/FR/PT diagnostics. Its physical OTG acceptance,
  audio, PTT, CW, digital modes, and accessories are still pending; it is not confused
  with the client, and those functions are not presented as implemented.
  The local Node firmware server **is not published on the Internet** nor
  turned into a remote proxy. No copies/codeplugs or providers are exposed.
- The existing USB connectors, memory, firmware, and native functions are not
  changed. The station CAT profiles are independent and opt-in.
- Protocol identifiers, `BRICOHAM_*` variables, Python packages,
  and application IDs are kept to avoid breaking existing configuration/clients.
  The aliases `bricohams-station-host` and `bricohams-station-agent` are added.

## Build and run

At the root, with Node 22 and Python 3.12 or later:

```powershell
npm ci
npm --prefix remote-station/apps/web-console ci
npm run build:station-branding
py -3.12 -m venv remote-station\.venv
remote-station\.venv\Scripts\python.exe -m pip install .\remote-station
npm run build:station
```

The host and agent packages are generated in `remote-station/dist/` (a local folder, ignored by git: the artifacts are not versioned).
On POSIX, use `python3` and `remote-station/.venv/bin/python`.
The [secure deployment guide](../../../remote-station/docs/despliegue-seguro.md)
describes TLS/CA/hostname, optional mTLS, and secrets separated by role/link.
The [multilingual help](../../../remote-station/docs/help/README.md) is integrated
into the HTTPS client and the dedicated clients.

The connection URL contains no tokens, paths, or parameters. It must point to the
HTTPS host that serves the built console, not to the agent port.
For RadiCodex WebView, a certificate chain trusted by
Android is required; a TLS error is never bypassed. The dedicated Capacitor client requires
the exact origins documented on the host.

## RF validation and safety

CAT, audio, PTT, rotators, power, and ATU keep their documented interlocks and states.
PTT requires opt-in and independent limits; losing the client
triggers the watchdog, which does not guarantee a physical stop. Check RX on the radio.
USB/RF/mobile acceptance or full compatibility is not claimed just because
a profile exists. Active remote CW, active WSJT-X, native FTX-1 scope, and headless
Android OTG agent are still pending; they are not simulated as real functions.
## Station accessories

The [station accessories](../../../remote-station/docs/accesorios-estacion.md) layer supervises
external tuners and amplifiers in the Node shack and in the Python agent
(`GET/POST /api/v1/accessories`). The amplifier starts in STANDBY and returns to STANDBY on
disconnect, high SWR, fault, lost lease, band change, or emergency stop.
Tuning starts only on explicit request, at 10 W or less and time-limited.
Devices without a protocol source (for example PGXL) are listed as `pendiente de fuente`.

## Diagnostics

All components have minimized technical logging and options to send it
with consent. See [diagnostics and privacy](DIAGNOSTICS.md) for the closed
contract, HTTPS receiver, roles, retention, and differences between clients.

### Shared Android native library

`android/station-core` contains the minimized logging and the HTTPS validator previously
coupled to RadiCodex. It keeps the public Kotlin package so as not to alter existing calls
or screens; it receives component/version explicitly, validates both
against the contract, and rejects identity changes within the same application.
Stored reports from another component or version are not re-enveloped as its own.
The generated contract is incorporated as a library asset into each consuming APK.
Sending remains disabled by default and credentials stay only in memory.
It is not yet an executable Android OTG agent: USB, service, and link to the host
are still pending. The RadiCodex APK keeps its identity and existing HTTPS client.
The library tests and the RadiCodex connection/diagnostics tests pass, along with both
lints and the APK build. The 53 generated resources, the debug v2 signature, and the JSON
contract inside the updated APK are verified. The security review limited to this extraction
finds no confirmed vulnerabilities; it does not certify the complete product.

## Upstream sources and first FTX-1 USB check

Public GitLab sources and links to maintained Hamlib were reviewed, without accessing
private/paid Patreon or running downloaded code. Patreon provided no
verifiable content; the GitLab search is bounded, not a complete inventory.
The [Yaesu bugs](../../../remote-station/docs/hardware/yaesu-cat.md),
[Xiegu risks](../../../remote-station/docs/hardware/xiegu-candidates.md), and
[OpenGD77 restrictions](../../../remote-station/docs/hardware/opengd77-usb.md)
document evidence, licenses, candidates, and limits without copying code/tables.
FTX-1 now requires ID0840 before and after frequency/mode/power adjustments;
a wrong model or lost identity prevents confirming the adjustment, with no retry.
**230 Python tests** pass, along with Ruff and verification of the 53 generated resources.

The [real USB check](../../../remote-station/docs/hardware/ftx1-spa1.md) resolved a
missing driver with an official signed package and verified 15 queries over the
Enhanced interface at 38400/8N1, with no setters or TX. IF returns P10=3, undocumented
in 2508-C: it is rejected and PTT stays blocked when it cannot verify a
safe state. RF acceptance, audio, reconnection, firmware, or the complete product is not claimed.
The updated wheel and ZIPAPP were verified outside the source tree: they reject an
ID from another model without setters and read ID0840 on the real USB unit. The shared
bundle remains identical in the wheel and dedicated APK; the four SHA256 values match.
The security review scoped to the FTX-1 identity guard found no confirmed
vulnerabilities; it is not a global certification.

## Operational desktop

The shared web/Android/iPhone/iPad client presents the agent controls
before catalogs and protocol references. The CAT/PTT/rotator/power/
logbook links scroll the page; they do not issue commands or change permissions or sessions.
The coordinator card does not authorize TX and the demo remains identified.
The components keep their keys, handlers, and shutdown mechanisms.

The [comparative UX study](../../RADIO_UX_RESEARCH.md) documents public sources,
original decisions, and limits. It is not a copy of commercial products,
a user ranking, or a visual/hardware acceptance. The main controls
have a minimum of 44 px; touch and visual checks remain pending.
This step does not finish the redesign of all the native Workspace screens.
The portal organizes radio/agent, host, and operation in three steps, with no network or
credential storage. In RadiCodex, the configuration collapses during
the connection without recreating the WebView; disconnection and status remain visible.
When disconnecting or moving to the background, the configuration returns, without reconnecting.

## Verification of this integration

- Node target: **483 passing tests**, including installers, translations,
  diagnostics contracts, local origin, and real HTTPS delivery.
- Python host/agent: **212 passing tests** and Ruff with no errors.
- Shared client: **61 passing tests**, lint, and TypeScript/Vite build.
- RadiCodex: six focused connection/diagnostics tests, APK build, and lint.
- Dedicated Android client: APK built and linted; Android/iOS projects
  synchronized with the same built client.
- Both APKs are **debug**, with verified APK v2 signature: not a production signature.
- Wheel installed outside the source tree: diagnostics module, CLI, and packaged
  console verified. Headless ZIPAPP run with `--help`.
- Security review limited to diagnostics: no confirmed
  vulnerabilities. It is not a certification of the rest of the product.
- Visual validation with the integrated browser blocked by a CDP timeout.
  The behavior of the Workspace panel is checked through DOM tests,
  without attributing a visual check to them.

Later CAT increment: FTX-1 adds KS/KP/KR/BI reads checked against
the primary manual, with no keying or memory writes. 23 focused Python tests
and ten client tests on connection, navigation, and regenerated profiles pass;
Ruff, lint/build, and verification of the 53 generated resources are correct.
The wheel and ZIPAPP run the packaged decoders; the shared bundle is identical
in the wheel, APK, and Android/iOS assets, checked by SHA256.

The packages are in `remote-station/dist/`: `agent/`
and `host/` subdirectories, plus the two debug APKs. `SHA256SUMS` allows checking integrity.
Physical USB/RF acceptance, tests on mobile devices, iOS build/signing,
and explicitly pending functions are not covered by these results.

## Yaesu, OpenGD77, and new candidates expansion

- Seven Yaesu radios in the catalog have documented read-only CW queries.
  FT-710, FT-991A, FTDX10, FTDX101D/MP, and FTDX3000 incorporate opt-in adjustments of
  frequency, mode, and power setpoint per model. Correct ID, RX, tuner
  not busy, local limit, deduplication, and readback are verified without enabling TX.
  FTDX101MP supports a setpoint of up to 200 W; the other six do not inherit that limit.
  FT-991A and FTDX3000 do not invent MD1: secondary mode null and control disabled.
  [Manuals, pages, and restrictions](../../../remote-station/docs/hardware/yaesu-cat.md).
- 13 experimental profiles of
  [OpenGD77 USB CPS identification](../../../remote-station/docs/hardware/opengd77-usb.md)
  are integrated into the headless agent and the shared console. INFO only, without entering/leaving
  CPS, writing memory, transmitting, or inferring RF CAT. Unknown firmware/models
  are rejected; old builds without R9 are not presented as compatible.
  The original local programming/screen of the Workspace is kept.
- [Researched Xiegu and Lab599](../../../remote-station/docs/hardware/xiegu-candidates.md)
  are added as candidates without transport: the pending addresses, framing, and response
  details are not guessed from Icom, Kenwood, or Hamlib.
  The catalog contains 68 candidates, not 68 certified radios.
- [FlexRadio SmartSDR](../../../remote-station/docs/FLEX-SMARTSDR-API.md): client
  `smartsdr_protocol.py` / `smartsdr-core.cjs` (discovery, TCP 4992 session,
  VITA-49 meters, guarded TX that is off by default). VITA-49 panadapter and
  waterfall: pending source.
- Final verification: **223 Python tests**, **66 client tests**, and **44 focused
  Node tests** pass; Ruff, lint, and build are correct. A transient WinError 10053
  abort in a rotator test was repeated in isolation and the later full suite
  passed, without changing the controller or the HTTP limits.
- The updated ZIPAPP and wheel were run outside the source tree; the two debug
  APKs verify the v2 signature. SHA256SUMS matches the four packages. The current
  bundle matches byte for byte across the wheel, dedicated APK, and Android/iOS assets.
  RadiCodex keeps its APK: it loads the current interface from the HTTPS host,
  and does not incorporate a new CAT engine in the WebView.
- Publication remains blocked: HTTPS has no credentials and SSH rejects
  publickey authentication. The official github.com key was verified in an isolated
  file, without modifying SSH profiles or disabling host checking.

These increments do not finish active CW, active WSJT-X/CAT broker, independent
USB OTG Android agent, iOS/production signing, or cross-platform physical acceptance.

## Languages of the operational controls

Frequency/mode and power/tuner use the ES/EN/FR/PT selector of the shared
client, including errors and safety warnings. Changing language keeps
readings, edited values, limits, and permissions; it does not remount controls or issue
CAT requests. The linked technical references keep their original language.

Verification: **72 client tests**, lint, and TypeScript/Vite pass;
six new cases check language changes with SUB without mode and the
200 W limit of FTDX101MP, without altering restrictions. Wheel reinstalled outside the source
tree and dedicated APK rebuilt with lint and debug v2 signature verified.
The bundle matches by SHA256 in the wheel, APK, and Android/iOS assets; SHA256SUMS
is updated for the two affected packages. ZIPAPP and the RadiCodex APK do not change.
iOS build, physical acceptance, or production signing is not claimed.

## Limited WSJT-X commands

The agent and the host incorporate an authenticated POST for Replay and Halt Tx,
exclusively with local `--enable-wsjtx-safe-commands`. The shared web/Android/iPhone/iPad
console offers both actions in ES/EN/FR/PT. There is no TX start,
Reply, Free Text, or Configure; the CAT broker and full digital operation
remain pending. See [activation and UDP limits](../../../remote-station/docs/agente-cat-wsjtx.md).

The [station devices](../../../remote-station/docs/dispositivos-estacion.md)
(Digital Loggers and Waveshare Modbus relays, DCU-1/Rotor-EZ/RT-21 rotors)
are driven with confirmation, never switch the radio/amplifier while transmitting,
and always allow stop. Signal paths and gear without a public protocol: "pendiente de fuente".

The first loopback Heartbeat/Status origin is pinned until the agent
restarts. A different origin, an expired/closed instance, unsupported fields,
and repeated IDs are rejected; Replay has a limit of one request per second.
This does not authenticate the WSJT-X process. Delivery always declares
`sent_unconfirmed` and does not confirm an RF stop; the UI requires a new query
after an error, with no retries. Keep physical protections and check RX.

Verification: **228 Python tests** and **74 client tests** pass,
including POST over two validated TLS links, CORS, and rejection of a response
claiming to confirm an RF stop. Ruff, lint, TypeScript/Vite, and 53 generated
resources are correct. A Workspace diagnostics timeout in the concurrent
run was repeated in isolation and then in the full suite with two
workers; both passed without changing that test or its limits.

Wheel and ZIPAPP run outside the source tree; dedicated APK with build,
lint, and debug v2 signature correct. Bundle identical in wheel/APK/Android/iOS assets
and SHA256SUMS updated. Security review limited to this increment
and its authentication/TLS helpers: no confirmed vulnerabilities.
It does not certify the whole product, WSJT-X in real operation, or hardware.

## Remote menu settings

The shared model (`radio-settings.cjs`, `data/radio-settings-catalog.json`) lists, per radio,
each setting with id, type, range, read/write command and source. The Node agent exposes
`GET /api/settings`, `GET /api/settings/value?id=` and `POST /api/settings`; only the FTX-1 has
a sourced EX menu map (`ftx1-menu.js`). Every write requires the operator role, reads the current
value as a backup, validates the range, writes, reads back and compares, and restores the backup on mismatch.
It is refused during TX, one write at a time, rate limited and audit logged.
Calibration, reset, region/TX limits, CAT speed/stop bits/timeout and USB ports are never written.
Anything without a source is shown as "pendiente de fuente" and read-only; codeplug-only radios
point to the desktop editor. Never transmit without a matched load or antenna.

The Python agent (`remote-station/bricoham_station_agent/menu_settings.py`) exposes the same model for the
FTX-1 through `POST /api/v1/radio-settings` (`menu_list`, `menu_read`, `menu_write`); writing requires
`menu_write_enabled: true` in `--radio-settings-config` (off by default) and the React panel shows it.
"MAX POWER", REGION/TX LIMITS, CALIBRATION, reset, CAT, USB/TUN-LIN, AUTO POWER OFF and TX timer items
are read-only; a `?;` reply means "not available", not a value. The real bench replies (`EX0104133;`,
`EX030503100;`, `EX050109;` -> `?;`) are test fixtures. IC-705: the Android app (Rig screen, USB CI-V,
button "Radio settings (CI-V)") reads and edits the `1A 05 <sub>` settings of the IC-705 CI-V Reference
Guide rev. 6 (printed pp.2 and 5-8; the guide itself is local and never versioned) through the same safe
write (`RigSettings.kt`, table checked against `data/radio-settings-catalog.json`). TX time-out, PTT lock, tuner
PTT start, SEND/keying outputs, max TX power, band-edge beep, auto power OFF, CI-V/USB link items and REF
adjust are read-only; the composite items 0001 and 0046 are pendiente de fuente. The Node and Python agents
list the IC-705 model read-only because no sourced raw CI-V route exists there. The Android web consoles
reuse the Settings tab of the Node agent.
## Extended remote operation

The Node agent (`remote-agent.cjs` + `remote-ops.cjs`) adds guests with their own token
and per-radio permissions (bands and maximum power enforced in the agent), a TX log with
CSV export, remote power-off only where sourced (FTX-1 `PS0`, with confirmation),
optional public listening (off by default), signed update notifications
(never installs without consent) and an installable PWA. Never transmit without a matched load or antenna.

## Languages without interrupting active controls

PTT, rotator, RX audio, and the CAT/WSJT-X panel share ES/EN/FR/PT, including
safety warnings and local framing errors. The stop and
renewal callbacks keep their identity when changing language; the lease is not restarted,
START/MOVE/STOP is not sent, and the audio graph is not recreated because of that change.
The agent's technical responses and external errors keep their format/language.

**89 client tests**, lint, and TypeScript/Vite pass. The new cases
check active PTT/rotator with renewal and subsequent stop, no
new commands when changing language, preservation of AudioContext/node/request,
translatable framing errors without reopening audio, and preserved CAT selection.
The prepared TX microphone also keeps its instance and session when changing
language; losing focus still closes it and requests RX.
The initial check detected deferred visual translation in the helper; translation
and rendering were separated and the callback made stable before validating the full suite.
Wheel reinstalled outside the source tree and dedicated APK rebuilt with lint
and debug v2 signature checked. The same bundle appears in wheel/APK/Android/iOS
and SHA256SUMS matches the four packages. ZIPAPP and the RadiCodex APK do not change.
Physical/mobile acceptance or iOS build/signing is not claimed.

<!-- remote-parity:start -->
## Remote feature parity per radio

The matrix `data/remote-feature-parity.json` lists every radio of the remote catalogue and every Android profile against the baseline features. A feature marked ✔ or ◐ cites existing source files; ✖ means "pendiente de fuente" (no source) and the consoles show it disabled with the reason. The software never transmits without an explicit operator action, with a time cap, emergency stop and high-SWR trip; never transmit without a matched load or antenna.

✔ available · ◐ partial · ✖ pendiente de fuente (no source) · – not applicable

| Radio | Link | Freq./mode | VFO/split | PTT | S-meter | TX meters | Tune | RX audio | TX audio | Waterfall | Rotor | Tuner/amp. | Settings |
| --- | --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| Icom IC-705 | usb/lan/wifi | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7100 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7200 | usb | ✔ | ◐ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7300 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7300MK2 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Icom IC-7410 | usb | ✔ | ◐ | ✔ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Icom IC-7600 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7610 | usb/lan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7700 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7760 | usb/lan | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Icom IC-7800 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-7850 / IC-7851 | usb/lan | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-905 | usb/lan/wifi | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-9100 | usb | ✔ | ✔ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-9700 | usb/lan | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Icom IC-R8600 | usb/lan | ✔ | ◐ | – | ✔ | – | – | ✔ | – | ✔ | ✔ | – | ✔ |
| FlexRadio FLEX-6400 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-6400M | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-6600 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-6600M | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-6700 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-8400 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-8400M | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-8600 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio FLEX-8600M | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio AURORA-510 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio AURORA-510M | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio AURORA-520 | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| FlexRadio AURORA-520M | lan/wifi | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Kenwood TS-590S | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Kenwood TS-590SG | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Kenwood TS-890S | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Kenwood TS-990S | usb | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Kenwood TH-D75 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-710 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Yaesu FT-991A | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Yaesu FTDX10 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Yaesu FTDX101D | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Yaesu FTDX101MP | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Yaesu FTDX3000 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| Yaesu FT-891 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-991 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-450 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-450D | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-950 | usb | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-2000 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FTDX1200 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FTDX5000 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FTDX9000 | usb | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FTX-1 | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-817 / FT-817ND | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-818ND | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-857 / FT-857D | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-897 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Yaesu FT-897D | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Elecraft K3S | usb | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Elecraft K4 | usb/lan/wifi | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| QRP Labs QMX / QMX+ | usb | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| QRP Labs QCX / QDX | usb | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ✔ |
| DL2MAN (tr)uSDX | usb | ✔ | ◐ | ✔ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Hermes Lite 2 Hermes Lite 2 | lan | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Xiegu G90 / G90S | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Xiegu X6100 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Xiegu X6200 | usb | ◐ | ◐ | ◐ | ◐ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Xiegu X5105 | usb | ◐ | ◐ | ◐ | ✔ | ◐ | ◐ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Xiegu G106 / G106C | usb | ◐ | ✖ | – | ✖ | – | – | ✔ | – | ✔ | ✔ | – | ✖ |
| Quansheng UV-K5 / UV-K1 (BricoHams Satellite, F4HWN) | usb | ◐ | ✖ | – | ✖ | – | – | ✔ | – | ✔ | ✔ | – | ✖ |
| `android-opengd77` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
| `android-rt950` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
| `android-rt950-ferrite` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
| `android-rts10` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
| `android-d878` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
| `android-kiss-tnc` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
<!-- remote-parity:end -->

## Normalized meters and tune check

`remote-meters.cjs` + `data/remote-meter-model.json` are the single meter model
(S, PO, SWR, ALC, COMP, ID, VDD) for the Node shack, the React console (`meterModel.ts`),
Android (`MeterModel.kt`) and Python (`ftx1_cat.py`). FTX-1 scales are cited from the CAT manual 2508-C
(RM/SM) and bg7nzl-ftx1ctl; they are uncalibrated estimates. PO is only scaled with the field head
(`PC1`); with the SPA-1 (`PC2`) it stays "pendiente de fuente". Temperature has no source.

Tune (internal AC 20 s, ATAS 45 s) uses a state machine: operator request, readback confirmation,
time-capped wait, final SWR and TX0 verified by readback. The result (success/fail/timeout/unverified) is shown
in the console. On ATAS, if the radio did not indicate that the tuner worked (`evidence(false)`) and SWR is not high, the result is `unverified`
(reason `no-tune-evidence`, text “Tune unverified”), never a success. If TX0 is not confirmed
by readback the result becomes a failure (`tx-stuck`). `bricoham_remote_station/tune_check.py` is
the Python mirror of `TuneCheck`; today only its test (`test_tune_check.py`) exercises it. It is refused if the configured power exceeds 10 W (`TUNE_POWER_MAX_W`): the operator
must lower it; it is never lowered automatically. Hamlib G TUNE is also time-capped.
Never transmit without a matched load or a connected antenna.
Tests of this extension were not run in this environment.

## TX safety of the Remote shack (Node)

Layer documented in [ARCHITECTURE.md](ARCHITECTURE.md#remote-station-and-tx-safety) and
[MAPA-TECNICO-PROYECTO.md](../../MAPA-TECNICO-PROYECTO.md#mapa-de-módulos-diagrama-de-dependencias).
The software never transmits by itself; PTT off pre-empts any other action.

- **TX off by default** (`txEnabled`): the agent refuses PTT, tune and CW (HTTP 403,
  `tx-disabled`) before sending them to the radio. It can only be turned on at the station computer, with
  `"txEnabled": true` in `remote-agent.json` or with `--allow-tx`; no client can change it. Turning PTT off is always
  allowed. On an existing installation, TX stays off until the owner turns it on. It does not affect the radio's own
  PTT or VOX. The Python agent is independent and has its own settings.
- **Out of band** (`remote-txsafety.cjs`, `txRanges` in `~/.radicodex/remote-agent.json`, a list of
  `{ startHz, endHz }`): the occupied spectrum (`occupiedSpan`, the radio's bandwidth or a default one depending on
  the mode) must fall inside a range. Without configured ranges it does not act (`not-configured`). An unknown frequency or
  mode rejects a new switch to TX (HTTP 409, `tx-range-unknown`/`tx-out-of-band`); leaving the
  band cuts an agent transmission. During a tune the mode reported by the radio is not evaluated.
  The Python agent has its equivalent in `bricoham_station_agent/txsafety.py` (`tx_ranges`, used by `ptt.py`).
- **Orphan TX**: `OrphanWatch` releases an agent transmission without a lease holder after two
  consecutive observations, in addition to the heartbeat (1 s) and the TX and tune caps.
- **VOX** (`remote-vox.js`): armed only by an explicit action in the session, uses the same
  PTT, heartbeat, and lease path as the button, and disarms on rejection, drop, loss of control or link, lock, or
  hidden page. It is not saved. Threshold and delay are bounded (0.02-0.5 and 250-2000 ms).
- **Speech processor** (`remote-speech-proc.js`, `txProcessing.ts` in the React console): off by
  default, bounded settings, and a fixed −1 dBFS ceiling; settings are saved only as a local preference.
- **Amplifiers** (`station-amplifier-drivers.cjs`, mirror `amplifier_drivers.py`): KPA, Expert, ACOM, and
  Gemini implemented from source and not tested on hardware. They never transmit or power the equipment off; each
  step to STANDBY is read back and, if unconfirmed, OPERATE stays blocked.
- **Agent close**: `close()` waits (cap `stopStepMs * 5 + 500` ms) for an in-flight stop and repeats
  the full stop sequence once before releasing `rigctld`.

Software guards do not replace physical interlocks. Always check RX on the radio.

## Remote waterfall of the received signal

`spectrum-core.js` (Node remote shack UI, and so the Android WebView) and `spectrum.ts` (React web console, and so the Android remote station client) compute an FFT of the RX audio that already arrives over the authenticated `/api/audio` or `/api/v1/audio` channel; no second audio listener is opened and no new network traffic exists. They draw at most 25 rows/s on a fixed 640 px canvas, with dB scale, colour map, pause and adjustable range. The radio's native scope is used only where a source exists: `drivers/icom_scope.py` and `SpectrumCore.createScopeAssembler` implement the `27 00` frame per `third_party/ftx1/rigplane-rigplane-core/docs/api/scope.md` (MIT, which cites the IC-705/7300/7610/9700 CI-V guides), and `SerialCat.scope_stream` (Python agent) reads it live only on IC-705, IC-7300, IC-7300MK2, IC-7610, IC-905 and IC-9700 (the six with `27 00`/`27 10`/`27 11` in the rigplane profiles; IC-705 CI-V guide pp. 27-28; main receiver only): it enables the scope with `27 10 01` and the output with `27 11 01`, reassembles `27 00` at up to 10 frames/s for at most 30 s and always disables it with `27 11 00` (commands from `commands/scope.py`, `scope_data_output`; receive only, never PTT) and serves it on `GET /api/v1/cat/scope?seconds=&fps=` (NDJSON, authenticated). The Node agent talks to rigctld, which delivers no unsolicited frames: it stays "pending a source" there and uses the audio waterfall. Clicking the waterfall tunes only in USB/LSB/PKTUSB/PKTLSB through the existing frequency path (RF = dial ± tone); there is no new TX path. Do not transmit without an antenna or matched load.

| Radio | Link · source | Native scope over CAT | Audio waterfall | Click to tune |
| --- | --- | --- | --- | --- |
| Icom IC-705 | usb/lan/wifi · catalog + `icom_civ.py` + `Profile.kt` | ok (Python agent); Node pending a source | ok (with audio) | SSB |
| Icom IC-7100 | usb · catalog + `icom_civ.py` | pending a source | ok (with audio) | SSB |
| Icom IC-7200 | usb · catalog + `icom_civ.py` | pending a source | ok (with audio) | SSB |
| Icom IC-7300 | usb · catalog + `icom_civ.py` | ok (Python agent); Node pending a source | ok (with audio) | SSB |
| Icom IC-7300MK2 | usb · catalog + `icom_civ.py` | ok (Python agent); Node pending a source | ok (with audio) | SSB |
| Icom IC-7410 | usb · catalog + `icom_civ.py` | pending a source | ok (with audio) | SSB |
| Icom IC-7600 | usb · catalog + `icom_civ.py` | pending a source | ok (with audio) | SSB |
| Icom IC-7610 | usb/lan · catalog + `icom_civ.py` | ok (Python agent); Node pending a source | ok (with audio) | SSB |
| Icom IC-7700 | usb · catalog + `icom_civ.py` | pending a source | ok (with audio) | SSB |
| Icom IC-7760 | usb/lan · catalog + `icom_civ.py` | pending a source | ok (with audio) | SSB |
| Icom IC-7800 | usb · catalog | pending a source | ok (with audio) | SSB |
| Icom IC-7850 | usb/lan · catalog + `icom_civ.py` | pending a source | ok (with audio) | SSB |
| Icom IC-7851 | usb/lan · catalog + `icom_civ.py` | pending a source | ok (with audio) | SSB |
| Icom IC-905 | usb/lan/wifi · catalog + `icom_civ.py` | ok (Python agent); Node pending a source | ok (with audio) | SSB |
| Icom IC-9100 | usb · catalog + `icom_civ.py` | pending a source | ok (with audio) | SSB |
| Icom IC-9700 | usb/lan · catalog + `icom_civ.py` | ok (Python agent); Node pending a source | ok (with audio) | SSB |
| Icom IC-R8600 | usb/lan · catalog + `icom_civ.py` | pending a source | ok (with audio) | SSB |
| FlexRadio FLEX-6400 | lan/wifi · catalog | pending a source | ok (with audio) | SSB |
| FlexRadio FLEX-6400M | lan/wifi · catalog | pending a source | ok (with audio) | SSB |
| FlexRadio FLEX-6600 | lan/wifi · catalog | pending a source | ok (with audio) | SSB |
| FlexRadio FLEX-6600M | lan/wifi · catalog | pending a source | ok (with audio) | SSB |
| FlexRadio FLEX-6700 | lan/wifi · catalog | pending a source | ok (with audio) | SSB |
| FlexRadio FLEX-8400 | lan/wifi · catalog | pending a source | ok (with audio) | SSB |
| FlexRadio FLEX-8400M | lan/wifi · catalog | pending a source | ok (with audio) | SSB |
| FlexRadio FLEX-8600 | lan/wifi · catalog | pending a source | ok (with audio) | SSB |
| FlexRadio FLEX-8600M | lan/wifi · catalog | pending a source | ok (with audio) | SSB |
| FlexRadio AURORA-510 | lan/wifi · catalog | pending a source | ok (with audio) | SSB |
| FlexRadio AURORA-510M | lan/wifi · catalog | pending a source | ok (with audio) | SSB |
| FlexRadio AURORA-520 | lan/wifi · catalog | pending a source | ok (with audio) | SSB |
| FlexRadio AURORA-520M | lan/wifi · catalog | pending a source | ok (with audio) | SSB |
| Kenwood TS-590S | usb · catalog + `kenwood_cat.py` | pending a source | ok (with audio) | SSB |
| Kenwood TS-590SG | usb · catalog + `kenwood_cat.py` | pending a source | ok (with audio) | SSB |
| Kenwood TS-890S | usb · catalog + `kenwood_cat.py` | pending a source | ok (with audio) | SSB |
| Kenwood TS-990S | usb · catalog + `kenwood_cat.py` | pending a source | ok (with audio) | SSB |
| Yaesu FT-710 | usb · catalog + `yaesu_cat.py` | pending a source | ok (with audio) | SSB |
| Yaesu FT-991A | usb · catalog + `yaesu_cat.py` | pending a source | ok (with audio) | SSB |
| Yaesu FTDX10 | usb · catalog + `yaesu_cat.py` | pending a source | ok (with audio) | SSB |
| Yaesu FTDX101D | usb · catalog + `yaesu_cat.py` | pending a source | ok (with audio) | SSB |
| Yaesu FTDX101MP | usb · catalog + `yaesu_cat.py` | pending a source | ok (with audio) | SSB |
| Yaesu FTDX3000 | usb · catalog + `yaesu_cat.py` | pending a source | ok (with audio) | SSB |
| Yaesu FT-891 | usb · catalog | pending a source | ok (with audio) | SSB |
| Yaesu FT-991 | usb · catalog | pending a source | ok (with audio) | SSB |
| Yaesu FT-450 | usb · catalog | pending a source | ok (with audio) | SSB |
| Yaesu FT-450D | usb · catalog | pending a source | ok (with audio) | SSB |
| Yaesu FT-950 | usb · catalog | pending a source | ok (with audio) | SSB |
| Yaesu FT-2000 | usb · catalog | pending a source | ok (with audio) | SSB |
| Yaesu FTDX1200 | usb · catalog | pending a source | ok (with audio) | SSB |
| Yaesu FTDX5000 | usb · catalog | pending a source | ok (with audio) | SSB |
| Yaesu FTDX9000 | usb · catalog | pending a source | ok (with audio) | SSB |
| Yaesu FTX-1 | usb · catalog + `ftx1_cat.py` + `Profile.kt` | pending a source (`SS` are settings, not samples) | ok (with audio) | SSB |
| Elecraft K3 | driver `elecraft_k3s_cat.py` | pending a source | ok (with audio) | SSB |
| Elecraft KX3 | driver `elecraft_k3s_cat.py` | pending a source | ok (with audio) | SSB |
| Elecraft KX2 | driver `elecraft_k3s_cat.py` | pending a source | ok (with audio) | SSB |
| Elecraft K3S | usb · catalog + `elecraft_k3s_cat.py` | pending a source | ok (with audio) | SSB |
| Elecraft K4 | usb/lan/wifi · catalog + `elecraft_k4_cat.py` | pending a source (dB/bin over Ethernet, protocol not published) | ok (with audio) | SSB |
| QRP Labs QMX | usb · catalog + `qmx_cat.py` + `Profile.kt` | pending a source | ok (with audio) | SSB |
| QRP Labs QMX+ | usb · catalog + `qmx_cat.py` | pending a source | ok (with audio) | SSB |
| QRP Labs QCX | usb · catalog | pending a source | ok (with audio) | SSB |
| QRP Labs QDX | usb · catalog + `Profile.kt` | pending a source | ok (with audio) | SSB |
| (tr)uSDX | usb · catalog + `trusdx_cat.py` + `Profile.kt` | pending a source | ok (with audio) | SSB |
| Hermes Lite 2 | lan · catalog + `hermes_lite_protocol.py` | pending a source (IQ, not audio) | ok (with audio) | SSB |
| OpenGD77 GD-77 | usb · `opengd77_usb.py` + `Profile.kt` | pending a source | no audio path | no |
| OpenGD77 GD-77S | usb · `opengd77_usb.py` | pending a source | no audio path | no |
| OpenGD77 DM-1801 | usb · `opengd77_usb.py` | pending a source | no audio path | no |
| OpenGD77 RD-5R | usb · `opengd77_usb.py` | pending a source | no audio path | no |
| OpenGD77 DM-1801A | usb · `opengd77_usb.py` | pending a source | no audio path | no |
| OpenGD77 MD-9600 | usb · `opengd77_usb.py` | pending a source | no audio path | no |
| OpenGD77 MD-UV380 | usb · `opengd77_usb.py` | pending a source | no audio path | no |
| OpenGD77 MD-380 | usb · `opengd77_usb.py` | pending a source | no audio path | no |
| OpenGD77 DM-1701 | usb · `opengd77_usb.py` | pending a source | no audio path | no |
| OpenGD77 MD-2017 | usb · `opengd77_usb.py` | pending a source | no audio path | no |
| OpenGD77 DM-32 | usb · `opengd77_usb.py` | pending a source | no audio path | no |
| OpenGD77 UV008 | usb · `opengd77_usb.py` | pending a source | no audio path | no |
| Yaesu FT-817 | usb · `Profile.kt` | pending a source | no audio path | no |
| Yaesu FT-818 | usb · `Profile.kt` | pending a source | no audio path | no |
| Yaesu FT-857 | usb · `Profile.kt` | pending a source | no audio path | no |
| Yaesu FT-897 | usb · `Profile.kt` | pending a source | no audio path | no |
| Kenwood TH-D75 | usb · `Profile.kt` | pending a source | no audio path | no |
| Quansheng UV-K5 (BricoHams Satellite) | usb · `Profile.kt` | pending a source (`firmware/bricohams/spectrum.c` exports no samples over UART) | no audio path | no |
| Radtel RT-950 Pro | ble · `Profile.kt` | pending a source | no audio path | no |
| Radtel RT-S10 | ble · `Profile.kt` | pending a source | no audio path | no |
| AnyTone D878 | no connection · `Profile.kt` | pending a source | no audio path | no |
| KISS TNC | network · `Profile.kt` | pending a source | no audio path | no |
## Multi-operator v2 mode (phase 1, receive only)

v2 mode lets several operators, each with their own clients (browser, desktop or Android), listen to one or more
stations. **In phase 1 TX is always off**, even if TX permissions are given or an option is turned on: the agent refuses it
("TX no disponible en este modo."). Stops (PTT, rotor, accessories) are always accepted from any valid session.

- **Activation.** Done on the station PC, on the local admin page, with an administrator PIN. Activation saves a backup,
  creates the station with the current radio and leaves TX off.
- **Current clients lose access.** The owner token and the guest links of the old mode stop working. Each client enrolls
  again with a one-time link (it expires in 5 minutes) and the administrator checks on the PC that the 6-digit number
  matches the client's.
- **Backups.** They are encrypted with a password. By default they do not include the agent's private key.
- **Restore.** Only on the PC and with the agent stopped. Every client stays suspended until the administrator confirms
  it, TX stays off, and an old backup does not give access back to a revoked client.
- **Going back to the old mode.** Restore on the PC the backup made when v2 mode was activated, with TX off. A new
  owner token is created (the old one is not in the backup) and guests do not come back: invite them again.
- **Key protection.** Each client has one key per agent that never leaves the device: on Windows it is protected with
  DPAPI; on Linux and macOS it is in a file only the user can read (0600); on Android it is in the Android Keystore (not
  exportable). Removing a station deletes its key.
- **Address change.** The client recognizes the agent by its key, not by its IP. If the address changes, fix it in the
  client and the enrollment is kept. A device with another key on the old address receives no data.
- **Warning.** The agent only accepts connections from the subnet of the chosen LAN, but **it does not detect forwarding
  from another device on that LAN** (for example a router or a PC forwarding ports from the Internet). Do not expose the
  agent's port outside the LAN.

## Multi-operator mode v2: multiple radios (phase 2a, TX still cannot be enabled)

From phase 2a, a v2 station can have **multiple radios** and the PC can serve **multiple stations**. One
central process serves the clients, and each radio runs in its own internal process, with its own `rigctld` on a free
`127.0.0.1` port. **TX still cannot be enabled:** the central process always rejects it during normal use, even if the
operator has transmit permission. Stops (PTT, CW, rotor, accessories) are always accepted.

- **Radios.** They are declared in `remote-station.json` with `radios: [{ id, model, path, baud, setConf }]`. Without
  that list, the configured radio with id `main` is used. Icom radios over LAN work through an external `rigctld`
  (for example, wfview’s) at `netAddress`: the station connects to it and does not start or stop it. **FlexRadio
  (SmartSDR) is not supported in multi-operator mode.**
- **States of each radio.** `unknown` at startup, `rx` only after confirming reception with two fresh PTT readings,
  `rx-only` if the PTT cannot be read reliably, `tx`, `offline` if its process or its `rigctld` does not respond, and
  `blocked` if a stop could not be confirmed. A `blocked` radio is unlocked only by the administrator, and only after
  confirming reception.
- **Control.** Each radio has at most one operator in control, and each client controls at most one radio. Control is
  kept as long as the client remains connected, even if it is only listening; with no connection for 30 s it is removed.
  When releasing it, reception is confirmed first.
- **Resource groups.** Radios that share an antenna, amplifier, tuner, power supply, or other resource form a group, and
  in a group no two transmit at once. If it is not known what a radio shares, it goes into the common group. Only the
  administrator can declare a radio isolated. An `offline`, `unknown`, `rx-only`, or `blocked` radio blocks TX for its
  whole group.
- **On-site use.** If someone transmits from the physical radio, the system **never cuts them off**: remote TX is blocked
  for the whole group, any remote TX on another radio in the group is stopped, and when it ends, the group waits for each
  radio to confirm reception. Radio protections (high SWR, `rigctld` hung) always cut off.
- **What the administrator does** (local page, only on the station PC, with the PIN): remove control from a radio
  (releasing PTT first), unlock a radio after confirming reception, mark or unmark a radio as «physically disconnected»
  (memory only), and set the resources for each radio. None of this enables TX.
- **First PIN.** To create it, a one-time code is needed; it appears in the PC console and in the `admin-setup-code.txt`
  file in the configuration folder (only your user can read it). Five wrong codes invalidate it and a new one is
  generated.
- **Audio.** Each client receives only one audio stream at a time, from the radio they choose and only if they have
  listen permission.
- **Clients.** From the desktop, open **Radios** on the paired station and choose one of the assigned radios.
  This selection was checked with the emulated desktop client. Android requires its own verification.
- **Assignment.** In **Administration → Operators**, choose per station and radio among **No access**, **Listen**, and
  **RX control**, and save. The local administrator manages roles with their PIN. Each operator applies the same policy
  on all their clients. Added radios require an explicit assignment. Existing permissions are kept.
  The agent filters radios before showing them and checks the role before running CAT commands.
  See the [QA matrix and request status](../../QA-RADICODEX-2026-12-09.md).

### CAT bridge for G106 and Quansheng

For the G106 and the UV-K5/UV-K1 with CAT v1/v2, run the bridge on the same computer as the agent. Install the Node dependency with `npm install --no-save --package-lock=false serialport` if it is missing in your copy.

```powershell
node scripts/native-rigctld.cjs xiegu-g106 COM5 4542
node scripts/native-rigctld.cjs quansheng-uv-k5 COM6 4543 --usb-cdc
```

Run each command in its own console if you want to use both radios at the same time. Use `--usb-cdc` with the Quansheng's USB CDC port. With a conventional serial adapter, omit that option.

In Administration → Radios, choose the radio and select **LAN / rigctld bridge**. Enter `127.0.0.1:4542` for the G106 or `127.0.0.1:4543` for the Quansheng. Save the configuration and restart the agent. The bridge supports receive tuning, PTT query and, on the G106, mode selection. Remote PTT remains disabled. The G106C variant is pending physical verification.

The QMX/QMX+ profile queries the firmware identifier with the read CAT command `VN` on connection. If the radio answers, the identifier appears next to the model in the console. The query is listed in the [QRP Labs CAT manual](https://www.qrp-labs.com/images/qmx/manuals/cat_1_03_000.pdf).

For the TH-D75, check that `rigctl -l` lists model 2059. Hamlib 4.7.2 does not include it. Builds of the Hamlib-4.7 branch that already incorporate the driver do list it.

### Hamlib CAT inventory

In **Administration → Radios**, filter by manufacturer and family and choose the model. For serial, use **Detect ports** to choose the COM port or type its path. Adjust the CAT speed to match the radio. For LAN, give the IPv4 address and the TCP port of an rigctld-compatible bridge. A radio's native IP requires a bridge that speaks its protocol.

Entries imported from Hamlib show the capabilities declared by the binary. Simulators, devices with transports that require an additional adapter, and models without confirmed CAT reading appear in the inventory with enrollment disabled. Transmit permission is managed separately.

The distributed inventory is generated with the following commands from the project root. Replace the path to the binary according to your installation. The audit lists models and queries their capabilities, without opening the CAT port.

```powershell
node scripts/audit-wsjtx-radios.cjs 'C:\HamRadio\wsjtx\bin\rigctl-wsjtx.exe' > docs/WSJTX-3.0.2-RadiCodex.csv
node scripts/import-local-hamlib-radios.cjs
```

### Private pairing over Tor

Requirement of the remote station. The agent must create and supervise a v3 onion service with X25519 client authorization and generate a QR invitation for that address. The Android client must import the invitation and connect over Tor. The invitation must expire and the authorization must be revocable per client.

The delivery test must be done from a client outside the LAN. The Tor QR must only be shown when the onion service is ready. The current LAN invitation belongs to a different flow and does not satisfy this test.

## Voice audio stability

The console applies 2 ms ramps when playback resumes or old audio is discarded. It limits the microphone encoder queue and stops adding packets to the WebSocket while sending is congested. Digital decoding receives PCM before playback ramps.

Opus over WebSocket is the available transport. Mumble integration is pending. To compare transports, use the same radio, USB input and gain, and record gaps, discarded audio and latency over LAN and Tor.
