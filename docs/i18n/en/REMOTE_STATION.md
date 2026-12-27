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

### Writing every menu and owner unlocks

Every supported menu can be written. Where the manual gives a range it is checked; where it does not,
the value must have the same form as the one the radio holds now (same length, digits where there were
digits, no `;` or `\`). Every write without a range is marked "not checked on this radio": backup,
write, read-back and restore on a mismatch. On Elecraft (K3/K3S/KX3/KX2) the radio does not check the
`MP` range: the agent allows 000-255 only and never writes while the menu is open at the radio.

Risky settings stay closed, by group: `tx-region` (TX limits and bands), `tx-safety` (TOT, PTT,
linear, transverter, test tones), `link-serial` (CAT/USB/IP speed and ports), `auto-off` (automatic
power-off), `calibration-reset` (calibration, reset, options), `power` (output power) and `keying`
(keying, VOX, break-in, tuner). Only the station owner opens them, by editing the local
`remote-agent.json`, for example `"menuUnlocks": ["link-serial"]`; no API changes it. An unlocked group
is treated as TX: it needs the transmit permission and the write still keeps backup and restore. The
agent's TX limits (ranges, inhibit, TX-52, emergency) do not change with `menuUnlocks`.

The Icom IC-7100, IC-7300MK2, IC-7410, IC-7600, IC-7610, IC-7700, IC-7760, IC-7850/7851, IC-905, IC-9100,
IC-9700 and IC-R8600 have a `1A 05` menu map in `data/icom-civ-menus/`, taken from the CI-V command
table of each manual (`scripts/build-icom-civ-menus.cjs`; the manuals stay local). Rows with a
multi-field value stay read-only. They are locked by the same groups plus: TX delay (protects the
amplifier), CI-V/transceive/echo (`link-serial`), GPS/DV data automatic TX and memory sending
(`keying`), and any item with a "TX Limit" option (`tx-region`). The IC-7200 has no table.

**CI-V broker (USB).** To write these menus the v2 agent puts a CI-V broker in front of Hamlib: the broker
opens the COM port (DTR and RTS low unless `dtr_state`/`rts_state=ON`) and Hamlib connects through
`rigctld -r 127.0.0.1:<port>`. One queue, one command on the wire at a time; TX end jumps ahead of
everything, and a Hamlib TX start waits at most 1 s for a menu write to finish (otherwise the write is
abandoned without a blind restore and logged). Before writing, the radio must answer `1C 00` that it is
receiving; the value is then read back and restored on mismatch. Only `1A 05` frames from the map are sent.
It is used for Icom over USB with a map, PTT through CAT (not `ptt_type=RTS/DTR`) and the `serialport`
module installed; otherwise startup is unchanged, the menus stay read-only and the log gives the reason
(`ptt-line`, `no-serialport`, `no-map`...). `civaddr=0x..` in `setConf` changes the CI-V address.
What Hamlib does (frequency, mode, PTT) counts as validated; `1A 05` writes stay "not checked on a real
radio" until an owner-present run:
`RADICODEX_HIL_ICOM=COMn RADICODEX_HIL_ICOM_RADIO=icom-ic-7610 node --test tests/icom-civ-hil.test.cjs`
(reads 3 settings and changes one and back; never transmits). The installers ship `serialport` (Windows, macOS and Linux; there is no FreeBSD build, so Hamlib still opens the port there).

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

## SDRangel inside the station

Connect the SDR receiver to the station computer, sign in to the panel with the PIN and open **Settings → SDRangel: receiver and spectrum**. Choose the radio and press **Install and enable SDRangel**. It recognises RTL-SDR, HackRF, Airspy and Airspy HF+. An SDRplay first needs the API from sdrplay.com.

| System | What the agent does | Window |
|---|---|---|
| Windows | Downloads the official version 8.4.0 (424 MB), checks its SHA-256 digest, installs it and adds the receiver's WinUSB driver | Yes |
| Ubuntu 22.04, 24.04 and 26.04 with a desktop (PC); Ubuntu 26.04 (64-bit ARM) | Downloads the official 8.4.0 package, checks its digest, installs it and gives access to the receiver | Yes |
| Debian testing, Kali and others with `sdrangel` in their repository | Installs the system's own package and gives access to the receiver | No |
| macOS 15 or later with an Apple processor | Downloads the official 8.4.0 application (542 MB), checks its digest and copies it to your user's applications. It needs no driver | Yes |
| Other Linux systems, stable Raspberry Pi OS, FreeBSD and Intel Macs | Installs nothing. Install SDRangel yourself and press the button: the agent opens it and sets it up | Depends on the package |

Windows and Linux ask once for administrator permission on the computer's screen. A Linux without a screen has nowhere to accept it: install `sdrangel` from its terminal and then press the button. The `radicodex-station` package already gives access to the receivers; unplug the receiver and plug it in again after installing it.

From then on SDRangel opens and closes with the station. The agent opens the receiver, follows the radio frequency and shows the spectrum on the operators' console. The SDRangel API and spectrum listen only on `127.0.0.1`.

SDRangel and FoxSDR cannot use the same receiver at the same time. The agent only opens receivers: anything you transmit from the SDRangel window is outside the station limits. Do not connect an unprotected receiver to the antenna you transmit with.

### The receiver as one more radio

In **Radios**, press **Add the SDR receiver**, restart the agent and give the operators permission in **Operators**. Then choose `rtl-sdr` in **Settings → SDRangel** and enable it; if SDRangel was already enabled for another radio, disable it first. Operators change the frequency and mode (LSB, USB, CW, AM, FM and broadcast FM) and hear the receiver from the console. It only receives: the agent refuses any attempt to transmit with it.

SDRangel needs a sound output on the computer. The agent never chooses a radio's sound card, so that sound does not go on the air, and it never uses a USB card either, because it could belong to one; if there is no other, the receiver works without sound. To silence it on the computer, turn SDRangel down in the volume mixer.

## FoxSDR access

### FoxSDR managed by the RadiCodex agent

On Windows, sign in to the panel with the PIN, open **Settings → FoxSDR**, choose the radio, accept the licence and press **Install and enable FoxSDR**. The agent downloads the official version, checks its SHA-256 digest, installs it for your user, turns on its web only on `127.0.0.1` and starts it. From then on FoxSDR opens with the station and closes with it. FoxSDR is free for noncommercial use only and needs an SDR receiver, connected to the PC or over the network.

On Linux, or if you prefer to do it by hand, install the official FoxSDR executable and open FoxSDR once with the agent's account. Under **EXTEND → Web access**, enable HTTP on `127.0.0.1` and choose its port. Close FoxSDR and register the executable from the RadiCodex folder:

```sh
node remote-foxsdr.cjs "<directorio-configuración-agente>" "<ruta-ejecutable-foxsdr>" 8080 "<id-radio>"
```

Replace the port with the one selected in FoxSDR. The integration installer saves `foxsdr-service.json` in the agent configuration. On the next start, the core agent launches FoxSDR if the radio belongs to the station and stops its process on shutdown. The LAN web console and Desktop query the receiver under **Settings → FoxSDR** through their RadiCodex session. The current panel shows status, frequency, mode and signal.

This mode requires a graphical session for the FoxSDR executable. On Windows, start the agent from the user's session. On Linux, the session running the agent must have access to the graphical server and the SDR. The module registers a separately installed executable. [Official FoxSDR distributions](https://github.com/wonderingStars/foxsdr/releases).

### Hosting the RadiCodex agent inside FoxSDR

The [native RadiCodex module](../../../integrations/foxsdr/README.md) is loaded into FoxSDR and adds its own panel. The core agent is started and stopped from FoxSDR. The agent keeps its separate Node process, linked to the module through a control pipe that requests shutdown when FoxSDR unloads it.

### Native receive panel

1. On the multi-operator core agent's computer, start FoxSDR and enable **EXTEND → Web access** on `127.0.0.1`. Use a dedicated port.
2. Set `RADICODEX_FOXSDR_PORT` to that port and `RADICODEX_FOXSDR_RADIO` to the identifier of the radio that should enable the reading. Restart the agent with those variables in its environment.
3. In Desktop or in the agent's web client on the LAN, pair the station and open that radio. Under **Settings → FoxSDR → Query FoxSDR**, status, frequency, mode and level are shown. The agent queries the local endpoint and the client keeps the authenticated RadiCodex transport. Listening permission is required for the assigned radio.

The panel uses FoxSDR's `GET /api/status` contract and shows receive telemetry. Audio, spectrum, tuning and packaging of the FoxSDR executable are outside this implementation. [Endpoint source code](https://github.com/wonderingStars/foxsdr/blob/f605895b3175f90659a42c088c0642efa15e253b/src/net/web_server.cpp).

In FoxSDR, enable **EXTEND → Web access** and copy the URL it shows. Paste it into **FoxSDR** in the agent panel or the desktop client. Both accept HTTP for a loopback service on the PC where the page is opened, or HTTPS for access from another computer. FoxSDR keeps its own session and presents its controls, audio and spectrum in another tab. [FoxSDR manual](https://github.com/wonderingStars/foxsdr/blob/main/docs/MANUAL.md).

In OpenWebRX+, set `foxsdrUrl` in the RadiCodex plugin to show the same HTTPS access. OpenWebRX+ keeps its own SDR source. Sharing I/Q, synchronizing tuning and applying RadiCodex permissions to FoxSDR's internal actions require an additional integration.

### Requirements for embedding FoxSDR

FoxSDR's web interface publishes `X-Frame-Options: DENY` and `frame-ancestors 'none'` on its main document. These headers prevent mounting the original interface in an agent, desktop or OpenWebRX+ panel. FoxSDR also uses a `SameSite=Strict` session cookie, so a panel hosted on another site needs to verify the login in addition to loading the document. [FoxSDR web server, revision consulted](https://github.com/wonderingStars/foxsdr/blob/f605895b3175f90659a42c088c0642efa15e253b/src/net/web_server.cpp).

| Component | Embedded integration design |
| --- | --- |
| RadiCodex agent | Run FoxSDR on the computer that has the SDR. Serve its interface on a dedicated HTTPS origin. To embed it, use a FoxSDR build with an explicit list of parent origins and authorize only that origin in the agent's `frame-src`. |
| RadiCodex Desktop | Use an isolated native view, with FoxSDR as the main document of that view and its own session. The current client serves its interface in the local browser, so this option requires a desktop container. It can also consume the agent-hosted FoxSDR from macOS. Upstream documents FoxSDR builds for Windows and Linux. |
| OpenWebRX+ | Mount a receiver module that loads the FoxSDR panel when both services are on the same HTTPS site, with distinct origins, and FoxSDR expressly authorizes the OpenWebRX+ origin. Test access with the real cookie. OpenWebRX+'s interface module and I/Q source are distinct components. |

To accept the embedded panel, you must test login and logout inside the panel, audio after user interaction, tuning permissions, reconnection and blocking when the panel is loaded from a foreign origin. For the desktop, these flows must be checked with the packaged application on Windows, Linux and macOS. [FoxSDR build](https://github.com/wonderingStars/foxsdr/blob/main/docs/BUILDING.md).

For Hermes‑Lite 2 with an N2ADR board, the [LDG AT-1000 Pro II tuner guide](../../../remote-station/docs/hardware/network-radio-protocols.md#acoplador-ldg-at-1000-pro-ii-con-hl2-io-board) describes the wiring, the proposed Thetis bridge and validation of remote tuning.

## (tr)uSDX: audio over the same USB cable

The (tr)uSDX has no sound card, but since firmware 2.00t it can send and receive audio over its CAT port. **It has been tested with a real (tr)uSDX and a dummy load: control, received sound, a 12.6-second tone and the stop. A real signal from an antenna, voice and an FT8 message decoded by another station are still to be tested.**

1. In the panel, add the radio "DL2MAN (tr)uSDX" over USB at 115200 baud.
2. `cat:usb` appears in "Agent RX audio input". Leave it: it covers both receive and transmit.
3. Save and restart the agent. ffmpeg is needed, as with any other radio.

- **One owner of the port.** The agent opens the COM port with DTR and RTS low, and Hamlib goes through it. Do not open another program on that port at the same time.
- **Speaker.** While somebody listens through the station, the radio's speaker is muted. It comes back when they stop.
- **Modes.** Voice, FT8 and FT4 go out with the radio in USB or LSB; it has no DATA mode. The quality is 8 bits.
- **End of transmission.** The agent repeats the receive order until sound arrives from the radio again, which it only sends while receiving, also after the cable is unplugged and plugged in again. **If the cable comes off while transmitting, the radio may keep transmitting: switch it off.** Its CAT documents no time limit.
- **No SWR reading.** The radio does not report it over CAT, so the agent cannot cut on high SWR. Test with a dummy load or an antenna that is already matched.
- **If there is no audio**, look at the log: `no-serialport` (the `serialport` module is missing), `baud` (the speed is not 115200) or `ptt-line` (PTT is set to RTS or DTR).

The ideas in this section come from [truSDX-Linux](https://github.com/miltonics/truSDX-Linux) (MIT, SQ3SWF, PE1NNZ and contributors) and the [DL2MAN documentation](https://dl2man.de/5-trusdx-details/).

## QMX and QMX+: their own panel, tones and CW

Part of this code comes from [QMX Manager](https://qmx-manager.com/) (netVD, HB9HPG, GPL-3.0). Reading is checked on a real QMX with firmware 1_04_010 (frequency, mode, S-meter, display, clock and menus); **FT8 and FT4 have also been transmitted with that radio (up to 3.7 W on 14.200 MHz, into a dummy load); voice and CW are only tested with a simulated radio**.

- **Mode and meters.** The agent reads mode, S-meter, power, SWR, volume and RF gain from the radio itself, because Hamlib does not give them for this radio. SWR protection now works with the QMX.
- **QMX panel** (Radio tab): the radio's display, the CW it decodes, AGC attenuation, SWR protection, RIT, GPS position and clock. "Apply RIT" and "Set the clock to UTC" need the control. SWR protection is only shown: clear it on the radio itself, after checking the antenna.
- **CW.** The text goes out through the radio's keyer (`KS` and `KY`), with the radio in CW. It works with the "KY TS480" setting on or off: the agent detects it and uses the right format. Remote CW is off by default: in **Transmisión**, tick **Permitir CW remota** (Allow remote CW) and press **Activar TX**.
- **FT8 and WSPR without an audio cable.** In DATA mode the QMX makes the tones over CAT. FT4 needs an audio output, because its tones are too short; the QMX sound card must be unmuted and at 100 % on the PC, because below 80 % the radio gives no power (an "E" flashes on its display). The preflight switches to CW or DATA for each test by itself and returns to the previous mode at the end. The QMX does not report its power setting, so the station counts the rated power: the limit of the preflight and of the operator must be equal or higher.
- **Safety cut-off.** While transmitting, the agent turns on the radio's CAT timeout: if the PC or the USB link stops answering, the QMX goes back to receive by itself after 5 seconds. It needs firmware 1_02_006 or later.
- **Voice over USB.** In the radio's menu, **SSB → Input** must be **Auto** or **USB**. With "Ext. mic" the radio transmits the microphone and ignores the PC's sound.
- **SWR lock.** If the QMX measures an SWR above its limit, it locks itself and gives no power. While it lasts, the station does not transmit and says so. Check the antenna or the load and clear the lock on the radio: switch it off and on, or enter its menu and leave it.

With any radio:

- **WSPR** (Digital tab): type callsign, 4-character locator and power in dBm, for example `EA5XXX IM98 37`. Each press transmits once, for about 110 seconds without a break. There is no automatic beacon. It uses the FT8 validation of the preflight.
- **CW decoder** (CW tab): reads the CW of the received audio in the browser.
- **Settings copy** (Radio tab): saves the settings that can be changed to a file and restores them later. Before writing it shows the changes and asks for confirmation. Power and password or Wi-Fi settings are not included.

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
| Kenwood TH-D7A / TH-D7E (D7G variants unverified) | usb | ◐ | ◐ | – | ◐ | – | – | ✔ | – | ✔ | ✔ | – | ◐ |
| Kenwood TH-D74A / TH-D74E | usb | ◐ | ◐ | – | ◐ | – | – | ✔ | – | ✔ | ✔ | – | ◐ |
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
| Elecraft KX3 | usb | ◐ | ✔ | ◐ | ✔ | ◐ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
| Elecraft KX2 | usb | ◐ | ✔ | ◐ | ✔ | ◐ | ✔ | ✔ | ✔ | ✔ | ✔ | ◐ | ◐ |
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
| `android-dm32uv` | Android | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✖ | ✔ | ✖ | ✖ |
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
stations. **TX is off by default**: it only works if the station owner has enabled it on that radio and has given the operator permission to transmit; otherwise the agent refuses it ("TX no disponible en este modo."). Stops (PTT, rotor, accessories) are always accepted from any valid session.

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

> Note: this section describes phase 2a. TX can now be enabled per radio from the panel; see "Remote TX (v2)".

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
node scripts/audit-wsjtx-radios.cjs 'C:\Program Files\wsjtx\bin\rigctl-wsjtx.exe' > docs/WSJTX-3.0.2-RadiCodex.csv
node scripts/import-local-hamlib-radios.cjs
```

### Private pairing over Tor

Requirement of the remote station. The agent must create and supervise a v3 onion service with X25519 client authorization and generate a QR invitation for that address. The Android client must import the invitation and connect over Tor. The invitation must expire and the authorization must be revocable per client.

The delivery test must be done from a client outside the LAN. The Tor QR must only be shown when the onion service is ready. The current LAN invitation belongs to a different flow and does not satisfy this test.

### Turns, bookings and guides

The console includes the **Station and turns** card (waiting list and bookings per radio). Short guides, in Spanish:
[sharing the station](../../MULTIOPERADOR.md), [backups, recovery and key renewal](../../RECUPERACION.md),
[troubleshooting](../../TROUBLESHOOTING.md), [bench tests](../../pruebas/BANCO.md) and [RF tests](../../pruebas/RF.md).

## Remote TX (v2)

From this version, the owner can enable TX per radio on a v2 station, and operators with permission can transmit from the LAN or through the own relay. TX stays off by default and only the owner opens it, from the panel on the station PC. Stops (PTT, rotator, accessories) are always accepted. Software guards do not replace a time limit or a physical cut-off in the radio itself.

### Enabling TX on a radio (step by step)

1. On the station PC, open the local administration panel (`http://127.0.0.1:8789`) and sign in with your administrator PIN. The session expires after 10 minutes of inactivity (it renews while you use the panel) and, in total, after 60 minutes; then you must sign in again.
2. In **Radios**, choose the radio and open the **Transmission** tab. The **Status** page shows live the frequency, the mode, whether it transmits, the power, the SWR and who is using each radio.
3. Enter the **Rated power (W)** (1 to 10000). This is the radio's real maximum power, not what you want to allow each operator.
4. Tick the confirmations that apply to you (see the table below). They are never pre-ticked: you must tick them at every activation.
5. Press **Activate TX**. The section changes to "TX enabled." and shows who is transmitting at any moment.
6. In **Administration → Operators**, give each operator the transmit permission (see "Operator permissions" below).

**Deactivate TX** turns it off immediately. TX turns itself off, and must be confirmed again, if the radio's configuration changes (model, port, resource group or accessories), if a backup is restored, if the radio is deleted, or if the relay is changed or removed (this affects all radios). Changing a radio's shared resources with **Save resources** turns off TX on the radios whose group changes. TX settings are stored encrypted in the access store, never in `remote-agent.json`, and no file or command-line option can open them.

### Confirmations and what each one means

| Confirmation | When required | What you declare |
| --- | --- | --- |
| Time limit (TOT) | Always | The radio has its own TX time limit or a physical cut-off independent of the PC. If the PC or the network fails, the radio must stop transmitting by itself. |
| Physical interlock | Only if the radio shares an antenna or amplifier with another | A physical interlock prevents two radios of the group from transmitting at the same time. Without it, the panel refuses to enable TX on a grouped radio. |
| No more remote access | Always | There is no remote access to that network other than the RadiCodex relay (**"no more remote access"**). Without this declaration TX is not enabled. |

Each confirmation is saved with its date and appears in the audit log. They are your declarations: RadiCodex cannot verify them.

### Time limit (TOT) per radio

Set the TOT in each radio, in its menu, or install a physical cut-off independent of the PC. This is the protection that acts if the PC hangs. In addition, each radio's agent cuts any transmission at 180 s by default (`txLimitSeconds`) and releases PTT if control is lost. Set the radio's TOT below the maximum transmission time you want to allow.

### Operator permissions

In **Administration → Operators**, per station and radio:

- To transmit, the operator needs the transmit permission, the allowed **bands** (for example, `20m, 40m`) and the **maximum allowed power (W)** (`maxPowerW`). The permission cannot be saved without a maximum power.
- From the LAN, that permission is enough. Through the relay, **Transmit from outside (relay)** (`transmitRemote`) is also needed; it is off by default.
- If the operator loses the permission or the owner deactivates the radio's TX, the next TX command is rejected.

### Power, voice and digital modes

- **Power.** On the FTX-1 the set power is read with the CAT command `PC` (taking the SPA-1 amplifier into account) and compared with the operator's permission and the rated power; it is also written to the TX log. **Power is never changed remotely.**
- **Voice.** The operator transmits with the console microphone and the PTT. If the microphone is lost, or no audio arrives for 1 s with PTT pressed, PTT is released.
- **FT8 and FT4.** The tones are generated at the station, with its own clock, not in the client.
- Each transmission is recorded in the operations log: operator, entry (`lan` or `relay`), radio, band, mode, start and end. Cuts (for example, due to loss of audio or control) are recorded with their reason.

### Deploying your own relay on a VPS

The relay is a small Node program (`remote-relay.cjs`) for stations behind CG-NAT or without open ports. **It only moves bytes**: it does not terminate TLS. The client and the station do the v2 TLS end to end with the pinned fingerprint, so the relay cannot see the traffic or impersonate the station.

1. On a VPS with Node.js, copy the project and register the station with its agent identifier (`agt_…`, the `agent=` value of an invitation link). The command prints a secret **only once**; the relay stores only its hash:

   ```bash
   node remote-relay.cjs add-station agt_example
   node remote-relay.cjs list-stations
   node remote-relay.cjs remove-station agt_example
   ```

   Data is kept in `~/.radicodex/relay.json` by default; change it with `--data relay.json`.
2. Start the relay behind TLS. With your own certificate:

   ```bash
   node remote-relay.cjs serve --port 8443 --listen 0.0.0.0 --cert fullchain.pem --key privkey.pem
   ```

   Or behind a reverse proxy (Caddy or nginx) that already terminates TLS for `relay.example.org`; in that case the relay only listens on `127.0.0.1`:

   ```bash
   node remote-relay.cjs serve --port 8443 --behind-proxy
   ```

   Run it as a service (for example, with systemd) and open only the proxy or relay port in the firewall.
3. In the PC panel, **Relé** (Relay) section, enter the address (`relay.example.org:443`) and the station secret, and press **Save relay**. The secret is stored encrypted in the store. The panel shows "Relay connected." when the station keeps its outgoing connection. Saving or removing the relay turns off TX on all radios: enable it again.

### Signing up from outside with the QR

- With the relay configured, the invitation link and QR include `relay=` in addition to the fingerprint and the agent identifier. They add no secret: the one-time code (5 minutes) and the fingerprint still protect the sign-up.
- The desktop client and Android store the LAN address and the relay address. When connecting, they try the LAN first for 1.5 s and, if they do not see the station, use the relay.
- **If you enrolled the device before setting up the relay**, open the station once from its local network: the client then learns the relay address. The same applies if you change relay.
- **Without a relay there is no connection from outside.** The LAN address only works on the network of the station.
- You can sign up a client away from home with that QR; the administrator confirms the 6-digit number on the PC as usual.
- The Android console uses a local bridge inside the app itself to reach the station through the relay.

### Browser limitation

Browsers (the `remote-client.html` page served by the station) **do not use the relay**: they cannot pin the station's fingerprint through it. Away from home only the desktop client and Android connect. On the LAN, the browser works as usual.

### Bench tests

Test TX only with a **dummy load**, with the owner present and for **2 s at most** per test.

### Troubleshooting

- **Blocked radio.** If PTT release could not be confirmed, the radio becomes `blocked` and its TX, and its group's, does not work. Check physically that it is receiving and press **Desbloquear** (Unlock) in its panel section.
- **"The session has expired".** The panel session expires after 10 minutes of inactivity and always after 60 minutes. Sign in again with your PIN.
- **"This device has been removed by the station owner" ("equipo retirado").** The owner revoked that client. Ask for a new invitation and sign the device up again.
- **"No relay configured" or "Relay configured, not connected".** Check that the relay is running, the address, the secret, and that the station identifier is registered with `add-station`.
- **I cannot transmit from outside.** Check that the operator has **Transmit from outside (relay)**, bands and maximum power, and that the radio's TX is still enabled after any change.

## Voice audio stability

The console applies 2 ms ramps when playback resumes or old audio is discarded. It limits the microphone encoder queue and stops adding packets to the WebSocket while sending is congested. Digital decoding receives PCM before playback ramps.

Opus over WebSocket is the available transport. Mumble integration is pending. To compare transports, use the same radio, USB input and gain, and record gaps, discarded audio and latency over LAN and Tor.

## Embedded web console

Under **Saved remote stations**, press **Radios** and select a radio to open the embedded console. The portal uses the same control page as the desktop client. The visible controls depend on the radio, its capabilities and your permissions. You can also open the console in another tab. This flow uses the local RadiCodex server and the existing pairing.

The agent panel embeds that portal under **Web client → Show web client**. The portal is served from the same local port as the panel and has its own station registry in the agent's configuration directory. Paste an invitation under **Add a station**, confirm the number under **Invitations** and select a radio. The client opens an operator session and verifies the remote agent's HTTPS certificate using the fingerprint recorded in the link.

In multi-operator mode, the **CW → F1–F8** fields store personal templates. The console retrieves the same templates from the radios and devices associated with that operator. Each edit saves a single slot. The agent uses the operator's callsign for `{MYCALL}`. These routes edit text and CW sending remains subject to the radio's features and permissions. On the FTX-1, the speed field (WPM) also changes the radio's keyer speed when you send.

**Dual receive.** The **Dual watch** button appears below the S-meter only if the radio supports it. On the FTX-1, turning it on shows the frequency, mode and signal of the SUB receiver and lets you set its volume and squelch. In multi-operator mode, those two settings need the owner to have passed the menu preflight. Remote audio is a single channel: depending on the radio, SUB may be heard mixed with MAIN or not at all. If SUB is chosen as the transmitter or split is turned on at the FTX-1, the station does not know the transmit frequency and refuses TX when transmit ranges or operator bands are configured.

### Radio front panel

The console looks like the front of a transceiver. Only the controls the connected radio supports are shown; the list per model is in [Features per radio](CARACTERISTICAS-POR-RADIO.md).

![Front of the remote console with a simulated radio: frequency, dual-needle meter, spectrum and waterfall](../../atlas/remota-frontal.jpg)

The screenshots in this section use a simulated radio. The controls change depending on the equipment.

- **Band and mode.** Two lists next to the dial. Each band remembers its last frequency. The modes are the ones declared by the radio driver: LSB, USB, CW, AM, FM, WFM, RTTY, DATA and, where present, D-STAR, C4FM, PSK and others.
- **Spectrum and waterfall.** If the station receives the radio spectrum from an SDR or from the radio itself, the front panel shows its frequency scale and marks in blue what the filter lets through. Scroll the mouse wheel over the waterfall to tune.
- **Dials.** The large dial moves VFO A with the mouse, a finger, the wheel or the arrow keys. The VFO B dial works with **SPLIT** or **SAT** and moves the transmit frequency. There are knobs for volume, RF gain and squelch.
- **Quick access.** VFO A, VFO B, SPLIT, SAT, A = B, A ⇄ B, preamplifier, attenuator, AGC, NB and NR.
- **Receive on one frequency and transmit on another.** Turn on **SPLIT** and set the transmit frequency. On the IC-9700, SPLIT works inside one band; between bands, as on QO-100, use **SAT**: MAIN receives and SUB transmits. Transmit ranges and operator bands are checked against the transmit frequency. If it is unknown, the station does not transmit.
- **Listen on another radio.** Receive with another radio or SDR of the station and transmit with this one.
- **VFO B on standby.** Shown when Hamlib can read it without switching the radio's VFO.
- **Cross-needle meter.** Shows forward power, reflected power and SWR. Reflected power is calculated from the power and SWR the radio reports.
- **Waterfall.** Uses the radio's own spectrum when available. On other radios, turn the audio on.
- **Filters.** Width, shift, PBT, notch, ANF, MN and APF, depending on the radio.
- **Quick memories and saved channels.** They keep frequency and mode in this browser, up to 200 named channels per radio.

![Console transmitting with a simulated radio: 62 W, 4.2 W reflected and SWR 1.7](../../atlas/remota-tx.jpg)

![The same console on a phone](../../atlas/remota-movil.jpg)

### Digital modes: map and messages

![Map of received stations and prepared contact messages](../../atlas/remota-digitales.jpg)

The map lights up the stations decoded in the last 30 minutes by their locator. It also marks the station you chose, the ones you log and the DX cluster spots.

Tap a station in the list or on the map. The console prepares the messages of the contact like WSJT-X: reply with locator, report, R with report, RR73 and 73. It picks the next one from what the other station answered, and the opposite time slot. **You press transmit for every message.** There is no automatic reply or repetition. The log button saves the contact in your own book.

**FT8, FT4, FT2 and WSPR.** Choose them with their buttons. FT8 and WSPR can go out over CAT on the QMX; FT4 and FT2 need an audio output. FT2 uses 3.75-second slots and the FT4 validation of the preflight. WSPR is received without installing anything else and prepares a single message: callsign, locator and power in dBm. Correct the power before transmitting. FT2 and WSPR reception were tested with simulated signals, not on the air.

### DX cluster

![DX cluster section of the administration panel](../../atlas/remota-cluster.jpg)

The owner sets it in the panel, in the **DX cluster** section of the settings, with server, port and callsign. The callsign travels unencrypted, as in any cluster program. Operators see the spots in the **DX** tab and on the map, and tune with one tap. "New" or "worked" comes from each operator's own book. The station does not accept this same computer as the server.

### Rotator map

![Rotator map centred on the station, with the antenna pointing at 125 degrees](../../atlas/remota-rotor.jpg)

Enter the station locator in the rotator tab. The world map is centred on it and the needle shows where the antenna points. Tap a place to see its bearing and distance. The rotator only turns when you press the move button.

## Publishing the station over HTTPS on the LAN

1. Configure the station for the local network and enable multi-operator mode.
2. From the agent's computer, open the administration panel and choose **Network and access → HTTPS publishing → Publish on the local network**. If the station is already active, the panel shows its URL and the SHA-256 fingerprint of its key.
3. Press **Verify HTTPS connection**. The panel opens a connection to the agent, checks the fingerprint and shows the TLS version and the expiry date of the served certificate.
4. Create an invitation under **Invitations**. The operator pastes the link under **Saved remote stations → Add a station**, or imports the QR on Android. Confirm their enrollment number from **Invitations**.

The URL corresponds to the configured LAN interface. The administration panel remains on the agent's computer. The self-signed certificate is checked using the fingerprint included in the pairing link. The panel's check is performed from the agent's computer, and connectivity from another computer is verified by completing the enrollment there.

## Access from the browser

An operator can enroll and sign in to the v2 station from a browser, without the app.

1. Open `https://<estación>:8788/` in the browser. On the LAN, accept the self-signed certificate warning.
2. Paste the invitation link the administrator gave you.
3. Enter a name for the device and click **Sign up**.
4. Compare the 6-digit number **and** the station fingerprint shown on the page with the administrator. Both must match.
5. Wait for the administrator to confirm the enrollment.

On later visits the browser signs in on its own. **Forget this browser** deletes the stored key and requires a new enrollment. The administrator revokes a browser like any other client.

Away from home, publish the station with a real certificate. A browser cannot pin the certificate the way the app does, so accept the warning only on a trusted network.

## Preflight of each radio (owner present)

Before a radio is offered remotely, its owner tests all of it from the local panel (`http://127.0.0.1:8789`), in **Radios**, on the **Full test** tab of each radio. The test goes through the same path remote operators use (permission, band, power, PTT and RX confirmation), so it validates what will be used later.

1. First switch on TX for the radio (**Transmission** section).
2. Connect a dummy load or a suitable antenna and set the power **on the radio itself**: the preflight only reads power, it never changes it.
3. Enter the frequency (inside a band), the test power limit (W), the maximum SWR (1.5 to 3; 2 by default) and the modes. FT8 and FT4 transmit "DE &lt;callsign&gt;", so they ask for your callsign.
4. Tick "I am at the station" and the load declaration. They start unticked and are cleared after each test.
5. Press **Start preflight**. In order, it checks: identification, RX frequency and mode, RX audio, a real read of up to 20 menu settings (if none can be read that step fails, but the TX tests go on), a real write of one receive menu setting (it changes it, reads it back and puts the old value back; if it fails, the TX tests go on) and each TX mode (voice: 1 kHz tone for 3 s, 5 s at most; CW: "TEST", 10 s at most; FT8/FT4: one slot). After each TX the radio must be back in RX within 2 s. If a TX exceeds the power or SWR limit, it is cut and the remaining ones are skipped. **Stop**, or the panel session ending or expiring, cuts the test at once.
6. With a **complete** report without failures, press **Validate**. Only the validated modes become available remotely.

Card states:

| State | Meaning |
|---|---|
| Validated | There is a validated preflight and the configuration has not changed. Only the modes that passed are allowed. |
| No preflight (warning) | A radio that already existed when this version was installed: it stays available, with a warning, until you validate it or change its configuration. |
| Pending | A new radio: it is not offered remotely until a preflight is validated. |
| Configuration changed | The connection, the model or the shared resources changed: run the preflight again. Changing the rated power does not invalidate it. |

Reports (the last 20 per radio) are kept only on this PC, in `preflight/` inside the agent configuration. **JSON** and **Markdown** download them to your browser; nothing is sent out unless you do it. If you tick **Quiero compartir informes con BricoHams**, each report's **Compartir** button downloads a copy without your callsign and opens your mail program with a summary for support@bricohams.org: you attach the file and decide whether to send it. These reports help us add tests from real radios to the code.

Remote menu writes are enabled per radio only by validating a preflight whose menu-write step passed, and they close again if the configuration changes or you validate another report without that step. Radios without a preflight (warning) do not get them. Panel levels (Hamlib) and power keep their own rules. Preflight transmissions are logged as `preflight-tx-start`/`preflight-tx-end`, without an operator.

## Administrative identities and audit

The agent's initial configuration generates `remote-agent-identity.pem`, with a P-256 private key and a self-signed certificate. Enabling multi-operator mode reuses that identity. Renewing the certificate or changing the IP keeps the public key fingerprint. A multi-operator installation that loses its identity must recover it from its protected backup.

The link and QR of **Add station** include the SHA-256 fingerprint of the agent's public key. Desktop and Android store that fingerprint and authenticate the TLS connection with it. The client also creates its own device key during enrollment. The invitation code and the number confirmed by the administrator bind that device to its operator. The desktop client also rejects certificates that are outside their validity period.

The encrypted connection covers the segment between the agent and the desktop or Android client. The desktop embedded console uses a local proxy on the same computer. The link contains a temporary enrollment code and is shared over a trusted channel. The agent's private key stays on the computer that generated it.

In the local panel, sign in with the station PIN and open **Settings → Users**. Create an individual account with a lowercase username and a password of at least 15 characters. The person can sign in with their account and administer the station. The recovery PIN manages the creation and removal of local accounts. Revoking an account closes its active sessions. The operator console continues to use the existing device enrollment and per-radio permissions.

The agent stores administrative accounts in `remote-identities.sqlite` inside the configuration directory. Passwords are stored as scrypt hashes with an individual salt. The lockout after five failures lasts 15 minutes and persists across restarts. The panel requires a Node version with `node:sqlite`. On Windows it protects the directory with ACLs for the agent's user, and on Unix with owner permissions. The identities database requires a protected backup separate from the existing backups.

The `audit/admin-AAAA-MM-DD.jsonl` files record, in UTC, the panel's HTTP writes, the result and, when known, an actor identifier. Creation and revocation of local accounts include the identifier of the affected account. The audit keeps passwords, PINs, tokens and request bodies out. The panel warns if writing fails. Define retention and export the records to restricted-access storage if you need evidence protected against changes by system users.

The administration panel supports Google and personal Microsoft accounts, such as Outlook.com and Hotmail, through OpenID Connect. The federated account inherits the authorization of the local administrator it is linked to. Radio operators continue to use device enrollment and per-radio permissions. For company or club accounts, such as Microsoft Entra, Okta or Keycloak, use SAML 2.0. Google Workspace requires an `https` reply URL for SAML, so its accounts sign in with Google (OAuth 2.0). Federated access from the remote clients is outside this flow.

Everything is set up in the panel, under **Settings → Sign in with Google, Microsoft or SAML**. Only someone signed in with the station PIN sees it. The data is saved in `remote-federation.json`, in the configuration directory. The Google secret is saved encrypted and the panel does not show it again.

The Google and relay secrets are encrypted with AES-256-GCM. The key is in `relay.key`, in the same directory. On Windows, DPAPI protects that key for the account that runs the station: copying the folder to another PC or opening it with another account does not reveal the secrets. On Linux and macOS it is a file only its owner can read (0600): anyone who copies the whole folder can read them. A program running under the same account can read them too. If you change PC or Windows account, stop the station, delete `relay.key` and enter both secrets again in the panel. The station's private key (`remote-agent-identity.pem`) and any credentials you type by hand in `remote-agent.json` are not encrypted: protect that folder.

The guide [Signing in to the panel with Google, Microsoft or SAML](AYUDA-CUENTAS-PANEL.md) explains step by step how to register the application with each provider, with every address, and how to link the account and test it.

### Setting up the providers with environment variables

You can also set up Google and Microsoft with environment variables, useful for a service. If a provider is saved in the panel, the saved data wins. The variables must reach the agent process. In a development installation, set them in the terminal that will start it. The examples enable both providers. Omit the variables of the provider you do not use.

**Windows, PowerShell**

```powershell
$env:RADICODEX_GOOGLE_CLIENT_ID = Read-Host "ID de Google"
$env:RADICODEX_GOOGLE_CLIENT_SECRET = Read-Host "Secreto de Google" -MaskInput
$env:RADICODEX_MICROSOFT_CLIENT_ID = Read-Host "ID de Microsoft"
node remote-station.cjs --headless --admin
```

**Linux and macOS, Bash**

```bash
read -r -p "ID de Google: " RADICODEX_GOOGLE_CLIENT_ID
read -r -s -p "Secreto de Google: " RADICODEX_GOOGLE_CLIENT_SECRET
printf '\n'
read -r -p "ID de Microsoft: " RADICODEX_MICROSOFT_CLIENT_ID
export RADICODEX_GOOGLE_CLIENT_ID RADICODEX_GOOGLE_CLIENT_SECRET RADICODEX_MICROSOFT_CLIENT_ID
node remote-station.cjs --headless --admin
```

If your usual startup includes `--config-dir`, keep that directory to use the existing station's accounts. For service installations, set the environment in the service manager and restart the process from there.

If you use variables, restart the agent so it reads them; what you save in the panel takes effect at once. Then [link the account and test it](AYUDA-CUENTAS-PANEL.md#link-the-account-and-test).

The agent uses the authorization code flow with PKCE S256, single-use state and nonce, and validates the signature, issuer, audience and validity of the ID token. The audit keeps the result of the return and the internal identifiers of accepted links. The provider's tokens are used during validation and discarded. For SAML it requires an assertion signed with the saved certificate, addressed to this station, recent and answering a request from that same browser; each response works only once.

These controls provide records and access management for an ISO/IEC 27001 management system. Compliance requires organizational processes, risk assessment and operational evidence. The status of each control is in [ISO/IEC 27001 technical controls](CONTROLES-ISO27001.md).
