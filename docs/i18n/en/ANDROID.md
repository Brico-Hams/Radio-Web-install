# RadiCodex by BricoHams

Version 1.1.0 (versionCode 18): the APK is called RadiCodex by BricoHams (package `org.bricohams.radicodex`). 1.0.2 (versionCode 17) is the previous published release.

Step-by-step guide: [RadiCodex by BricoHams tutorials](TUTORIALES-ANDROID.md).

## Profile and home screen

The first launch opens the **Profile** wizard; afterwards edit it with **Edit profile** on the home screen. The order is always:

1. **Radio**: the radio you connect to (one active radio). Only radios the app already supports are listed.
2. **Callsign**: validated once and reused by APRS chat (the APRS SSID is optional), FT8 and digital modes, the logbook, the RT-950 APRS settings, SSTV/CW and radio announcements.
3. **CAT control**: connection type (USB serial, USB CDC, Bluetooth LE or network, as the radio supports), baud rate and other parameters with each radio's defaults, and the **Test connection** button, which runs the identify path that already exists for that radio.

Home shows **Satellites**, **FT8 / digital modes** and **Station log (logbook)** first, then the tools for your radio (channels, templates, APRS chat, live audio, rotor, diagnostics...). Tools your radio cannot use are greyed out with an explanation for TalkBack; no feature is removed.

## APK scope

The main screen offers **System language**, **Español**, **English (US)**, **Français**,
and **Deutsch**. The choice is saved locally and applies to every screen, including USB
channels, CAT, satellites, and SSTV. Switching languages does not translate callsigns,
channel names, or user files; the branding remains Bricohams.

The [V3/Android comprehensive validation](VALIDACION-INTEGRAL-V3-ANDROID.md) distinguishes
host tests from phone/radio tests and includes the contact, channels-by-slot,
and CAT matrices. The audit is in progress, not certified.

Native Kotlin application for Android 8.0/API 26 or later, with no server
or accounts. Opening Satellites automatically updates TLE and frequencies over
HTTPS if there is no catalog or it is at least 24 h old; this can be disabled in
Settings. It does not send your location to CelesTrak or SatNOGS. It is an
independent implementation: it does not include code or resources from Look4sat,
Robot36, or HAMRS. Version `0.9.0-beta` does not replace their full feature sets.

This revision preserves the 0.8.0 features and prepares new APKs with
versionCode 13. The Android build, lint, and tests of this integration require
JDK 17 and SDK 35; they have not run successfully in the local environment with
Java 8. CI must verify them before the APK is distributed.
When the v0.5.2 tag is published later, Android Beta will attach the debug APK
and the instrumented 0.9.0-beta APK with SHA256SUMS-android to the release
created by the installer workflow. Nothing is published from the local environment.

| Feature | Status |
| --- | --- |
| Logbook contacts | Logbooks by activity (General, POTA, SOTA) with quick entry: callsign, frequency/band, mode and RST, automatic UTC; search, edit, and delete with confirmation; local SQLite |
| Contact exchange | ASCII ADIF per logbook (BAND, STATION_CALLSIGN, MY_POTA_REF/MY_SOTA_REF), import with preview into the current logbook, UTF-8 JSON, and JSON backup restoration |
| LoTW | Export ADIF for TQSL on a computer; no signing or upload from Android |
| ARDF | Persistent sessions, beacons 1-10, history, counters, intervals per beacon, and filtered sum of GPS segments; fox timer, live level (FTX-1, IC-705, FT-817/818/857/897, TH-D75, and QMX; over USB or Bluetooth), triangulation, and optional walked route |
| GPS | After authorization: one-off phone position, with accuracy and fix time, for the observations; continuous GPS only while you record an ARDF route with the tab visible |
| ARDF export | JSON with sessions, observations, contacts, and coordinates when available; triangulation hunts as CSV, JSON, GPX (with the route), and KML; Quansheng statistics as CSV |
| Text Morse | Dots/dashes; spaces between letters and `/` between words |
| Morse from audio file | 8 to 32-bit or float PCM WAV, mono or stereo, experimental; tone and speed automatic or fixed by hand |
| Microphone | Foreground capture: Morse up to 60 s and SSTV in 15 modes, one picture or several in a row until you stop; live level and spectrum |
| USB/CAT RX | CDC ACM and recognized single-port USB-serial adapters, F4HWN v6+ identification, query, confirmed temporary tuning, and STOP; experimental |
| CAT TX (PTT) | SSTV transmission (modes that fit in 110 s) with PTT via a lease armed on the radio (key 9), required callsign, 120 s limit, rejection for TX lock and bands; experimental |
| Satellites | Bricohams screen in the style of Look4sat: TLE from CelesTrak (or from SatNOGS or AMSAT if it fails) and SatNOGS frequencies with optional automatic updating (or an imported TLE), passes of the chosen satellites (24 h by default; it can be extended, up to 7 days after the TLE date) with countdown, polar radar, offline world map with footprints and tracks, RX Doppler over CAT, pass recording to WAV, and search for SSTV pictures in the recording |
| SSTV | 15 modes (Robot, Martin, Scottie, Wraase SC2-180, and PD): WAV/FLAC/MP3 files, microphone, CAT while tuning, and sending a saved, camera, or shared picture through the speaker or PTT, with text over it; experimental |
| Channel, tone, and power writing | F4HWN v6-v8 FM channel editor over USB with full backup and readback; single channels and CSV of the RT-950 Pro over Bluetooth |

The interface uses the original Bricohams PNG and orange accents on a dark
background. The icon retains the original brand rather than inventing a
variant; lint warns that its launcher silhouette is unconventional. The web
palette has not yet been changed: its final migration remains pending.

## Installation and data

Debug APKs are signed with the Android tool's debug key. The release APK
`RadiCodex-1.1.0.apk` is signed with the RadiCodex release key only if the
GitHub release includes it; verify the published SHA-256 alongside it. It is not
distributed through Google Play. Features marked as experimental still have no
validation with a real radio. Android will ask you to
authorize installation from the application that opens the APK. It does not
install drivers or modify the radio. Optional CAT RX commands temporarily
change the receive tuning, not the radio's persistent programming.

Data is stored in the application's private SQLite database. There is no
telemetry, background location service, or automatic data upload. INTERNET
permission is used to download over HTTPS the TLE (CelesTrak, SatNOGS, or AMSAT)
and the SatNOGS frequencies, when you tap the button or automatically if you do
not disable it, and for the network features you choose: app updates, rotor,
remote station, APRS chat over the network, Fox Hunt, and TCP bridge. System
automatic backup and data transfer are disabled in the manifest/extraction rules.
**Export before uninstalling:** uninstalling deletes local data.
When updating from a version without logbooks (SQLite schema 1), the application
first copies the untouched database to `bricohams-v1-backup.db` in its private
folder and then migrates in one transaction: existing contacts move to the
General logbook. If the migration fails, the database stays at version 1 unchanged.
JSON restoration starts from Home and never deletes existing data.

Exports use the Android file picker; general storage access is not required.
The exception is received SSTV pictures, which on Android 10 or later are saved
to the gallery by themselves unless you untick the box.
The selected provider may be remote: choosing a cloud service means sharing
the content with that provider. JSON contains personal data and locations;
check its destination and do not publish it. No LoTW certificate is requested
or stored.

## Logbook

Contacts are grouped in logbooks by activity, in the style of a field notebook:
a General logbook (always present) and the ones you create with a General, POTA,
or SOTA template. This is an independent implementation; it uses no HAMRS code or
resources and does not claim parity with that application.

1. Open Logbook. The current logbook is shown at the top; Switch logbook selects another.
2. For an activation, create a logbook at the end of the section: name,
   template, reference (POTA `EA-0123`, SOTA `EA4/MD-001`; blank for General),
   and your station call, required for POTA/SOTA. It becomes the selected one.
3. Quick entry: callsign, frequency in MHz, mode, and RST. When the mode changes,
   an untouched RST becomes 59 (voice) or 599 (CW/RTTY). Leave UTC blank to use
   the current time when you tap Save, in seconds. After saving, callsign and
   notes are cleared and frequency and mode are kept for the next QSO.
4. The list shows the latest 50 of the logbook with their ADIF band; exporting
   includes the whole logbook. Edit opens the contact with its original ID; saving
   does not create a duplicate. Deleting requires confirmation and cannot be undone.
5. Export this logbook as ADIF for exchange/TQSL/POTA/SOTA, or the full JSON
   to preserve all text. For POTA the proposed file name is
   `INDICATIVO@PARQUE-AAAAMMDD.adi`.

Duplicates: on saving, if the logbook already has the same callsign on the same
ADIF band (or the same frequency outside bands) and the same mode, you are warned
before anything is written. In POTA/SOTA it only counts as a duplicate within the
same UTC day; in General, across the whole logbook. Do not save discards that
record and keeps the form; Save anyway adds it (for example, to repeat a doubtful
contact). The callsign is compared exactly: `EA2XYZ` and `EA2XYZ/P` are different.
ADIF import does not use this rule, but the identical-fields rule described below.

There are no maps, online callsign lookup, or POTA/SOTA upload: the file is
uploaded by hand. Logbooks cannot be renamed or deleted; their contacts can.

The date is interpreted as an ISO instant; ADIF converts it to UTC. The
form's supported frequencies, 0.1-1300 MHz, do not authorize transmission.
The modes in an entry do not assert that the radio supports them. Unsaved
forms are discarded when changing sections. Rotation retains the current
section's fields through Android state.

ADIF includes CALL, QSO_DATE, TIME_ON, BAND, FREQ, MODE, RST_SENT, RST_RCVD, and
COMMENT; in logbooks with a station call, STATION_CALLSIGN, and in POTA or SOTA,
MY_POTA_REF or MY_SOTA_REF. BAND is derived from FREQ with the ADIF 3.1.4 table
and is omitted outside bands (for example 149 MHz).
ASCII export rejects notes with accents, line breaks, or other unsupported
characters: it does not silently remove or replace them. JSON preserves UTF-8.
Export does not certify that LoTW will accept a contact; signing, uploading,
service response, and confirmation are separate steps.

### Search contacts

From Logbook, enter part of a callsign, notes, mode, frequency, or UTC, within the
current logbook, and tap Search contacts. Matching is case-insensitive; it does not
remove accents or interpret ranges/regular expressions. The total number of matches
and the 50 most recent matches are shown. Show all contacts removes the filter. The
applied search survives rotation; tapping Search creates the form again and
discards unsaved edit changes. ADIF export always includes the whole logbook, not
just matches.

### Import ADIF with preview

From Logbook, tap Import ADIF into this logbook (preview); the contacts are added to
the selected logbook. The picker allows any file, but the
app validates text ADIF in ASCII, up to 16 MiB and 50000 contacts. Each header
or record is limited to 512 fields. ADX/XML, UTF-8, and other binary formats
are not supported. Parsing respects declared lengths: text such as `<EOR>`
inside COMMENT does not end a record. A header with EOH or headerless records
are accepted; tags are case-insensitive and ADIF type suffixes are supported.
Each record must end with EOR.

Required fields: CALL, QSO_DATE (YYYYMMDD), TIME_ON (HHMM or HHMMSS),
FREQ in MHz, MODE, RST_SENT, and RST_RCVD. COMMENT is optional. The same
contact limits as manual entry apply; modes such as FT8 are not silently
converted to others. An HHMM time is represented with seconds 00. The format
does not preserve fractions of a second when exporting. Frequency is not
inferred from BAND, and missing reports are not invented. A BAND that matches the
one derived from FREQ counts as preserved; if it contradicts FREQ it is reported as
a field not preserved. MY_POTA_REF, MY_SOTA_REF, and STATION_CALLSIGN are reported
as not preserved: choose the right logbook first.

The preview shows the number of contacts and **fields not preserved**,
for example BAND, SUBMODE, GRIDSQUARE, or LoTW confirmation data. Header
metadata is not added to contacts. Keep the original file: this import is
not a lossless replacement for every ADIF file. Cancel saves nothing. A
malformed file or invalid record cancels everything before import is offered.
Duplicate tags, impossible dates, and truncated lengths are explicit errors.

On acceptance, everything is added in a SQLite transaction. If an insert
fails, the whole set is rolled back. Records whose preserved fields are
identical to an existing record or one in the same file are skipped: logbook,
callsign, UTC instant, normalized numeric frequency, mode, both reports, and notes.
If any field differs, a new contact is added; records are never overwritten
by callsign/time. Internal IDs are generated anew; external ADIF IDs are not
used. Reimporting the same content does not duplicate identical contacts.
Unpreserved fields are not part of the comparison. Export a JSON backup first
and review the result counts.

Keep the screen open until you accept the preview. Rotating/closing before
acceptance discards the preview without saving. An accepted import can finish
in the background even if that screen is closed; check the logbook before
repeating it. There is no persistent import service.

### Restore a JSON backup

From Home, tap Import Bricohams JSON backup and select a version 2 backup (with
logbooks) or a version 1 backup (older; its contacts go to the General logbook)
exported by this application. The current export is version 2. The file supports up
to 16 MiB and 50000 records per table. UTF-8, format, fields, IDs, contacts, dates,
coordinates, and references between sessions/observations are validated. ADIF and
JSON from other applications are not imported.

The import is transactional: any error rolls back all its changes. New IDs
are added; identical records are retained without duplication. An existing
ID with different content cancels the import without overwriting it. Different
sessions are not merged by name. The result shows how many new records were
added. This is not a destructive restore or a complete database replacement.

## ARDF and GPS

1. Create a session or select an existing one.
2. Enter beacon 1-10 and notes.
3. Optionally, tap Get position and accept the privacy notice and Android
   precise location permission. You can continue without GPS if permission is denied.
4. With GPS enabled, wait for a recent fix; the request runs for up to
   180 seconds. A historical provider position is not used.
5. Save the observation. A fix is accepted only if it is no more than
   30 seconds old, using a monotonic clock; its accuracy and GPS UTC are
   stored separately from the observation's recording time.

Saving without a recent fix explicitly creates an observation WITHOUT
coordinates and reports that fact. It does not fabricate a position. Leaving
the screen, hiding/closing the activity, or ending the request cancels updates.
Positions marked as simulated by Android are discarded. Each fix is used at
most once for one observation; request another if you need another measurement.

The coordinate belongs to the phone, not the transmitter. Counters are manual
observations; found beacons are not classified automatically.

The same tab includes:

- Fox timer: number, seconds per fox and Sync. It vibrates before every change,
  with no sound, and proposes the fox on the air.
- Live signal level of the last radio connected in the CAT screen, over USB or
  Bluetooth, uncalibrated. **Choose radio in the CAT screen** changes it. If an FTX-1 is
  connected over USB, it is read before a Bluetooth radio, or when the last radio is not
  found. FTX-1,
  IC-705, FT-817/818/857/897, and QMX give S units; the TH-D75 gives bars from 0 to 5,
  which are not converted to S units. In the FT-817 family, above S9 the radio only
  gives 10 dB steps and that value is not copied as dBm. The (tr)uSDX and the QDX do not
  document this reading: it is typed by hand. The new commands (FT-817, TH-D75, and QMX)
  are **not validated on real radios** from the app.
- Triangulation with bearings (at least two are needed), a local drawing of observers
  and bearings, opening the estimate in a map app, and CSV, JSON, GPX and KML export.
  The drawing has no cartography.
- Walked route: uses the GPS continuously only if you start it and while the tab is
  visible. It stays on the phone until you export the GPX of the hunt.
- USB reading of the ARDF statistics in the RAM of a Quansheng with BricoHams
  firmware, with CSV export.

### ARDF statistics and history

In the selected session, tap Session statistics and observations. The panel
reads the persistent SQLite database and shows:

- Number of observations and how many contain coordinates.
- Interval between the first and last observation, not active time or the
  duration since session creation. Zero or one observation yields 0 s.
- Per beacon: count, first/last UTC, count with coordinates, and mean interval
  between recordings. A single observation has no mean.
- The latest 100 observations with notes, UTC, and coordinates/accuracy/fix
  time, or WITHOUT coordinates. JSON export includes them all.

The sum of GPS segments uses Haversine on a sphere with radius 6371008.8 m,
only between consecutive phone observations. Both must have declared accuracy
<=50 m and a fix 0 to 30 s before recording. Recording and fix times must
increase, with a maximum separation of 120 s. An observation without GPS,
inaccurate, old, or future breaks the chain: points on either side are not
joined by skipping over it. Repeated fixes or identical times do not create
segments. The number of segments is reported.

**This is not a complete track**, actual distance traveled, distance to a
beacon, speed, or race score. There is no GPS noise filter: drift can increase
the sum even without movement. Gaps can reduce it. Segments are not interpolated,
and observing a beacon does not imply it has been found. Imported data retains
its UTC; clock changes and provider accuracy affect results. Statistics are
recomputed without changing the data or JSON format.

## Experimental USB CDC and CAT RX

From Home, open Experimental USB CAT RX and explicitly select a device by
VID, PID, driver, and name. The phone must support USB host/OTG. **Standard CDC
ACM** with one control interface and one bulk data interface is supported, as
are recognized CH34x, CP210x, FTDI, or Prolific adapters with a single port.
Ambiguous/multiport composites are rejected; a port is never guessed.
The application requests Android USB permission before opening the device.
If the system recreates the screen when permission is granted, select it again.
There is no automatic connection when a cable is plugged in.

The USB-serial drivers come from **usb-serial-for-android 3.9.0**, with the MIT
license included in the assets and release. Only its recognized-device table
is used; an unknown VID/PID is not forced onto a driver. The dependency is
pinned and JitPack is restricted to that module. No root or external phone
driver installation is required. A cable that works as COM on Windows is not
proof of Android compatibility. Not all Quansheng USB-C ports expose data.
The implementation does not yet certify the physical UV-K5 V3 cable; OpenGD77
and AnyTone do not use this CAT protocol.

Requires the Bricohams Satellites image with CAT RX v1, based on F4HWN v6+.
Original F4HWN does not include this module because its version is recognized.
Firmware is not installed from this screen:

1. Start SAT RX on the radio and enable CAT physically with F+8 (key 8 on
   the old firmware).
2. Select the correct device and grant Android permission.
3. The application configures CDC to 38400, 8N1, identifies using
   `0x0514/0x0515`, and queries `0x7B00/0x7B01`.
4. Query the status or enter MHz in exact 10 Hz steps:
   136-174 or 400-470 MHz. A queued response does not mean the change was
   applied; the app queries until confirmed, with up to ten attempts.
5. Each SET lasts a **3000 ms** firmware lease. The manual panel does not
   renew it automatically. The pass tracking described below renews only
   during an explicitly started session.
6. STOP requests the nominal frequency. When the screen is hidden, unsent
   SETs are cancelled, STOP is attempted if there is remote/pending state,
   and interfaces/connection are released. USB disconnection invalidates the
   session. Returning requires reconnecting; prior tuning is not resumed.

The status is the firmware's latest response, not an RF measurement. QUERY
does not renew the lease. If the cable is disconnected, STOP delivery cannot
be guaranteed: an error is reported, and the lease restores nominal only if
the radio loop is still running. Check the frequency on the radio. CRC, XOR,
and sequence checks detect protocol failures, but are not encryption or
authentication. CAT RX does not transmit or do PTT (that is separate CAT TX),
nor does it touch firmware, EEPROM, or calibration. Channel editing is separate,
in the channel editor.

USB operations are serialized outside the UI thread, retain leftover bytes
from bulk packets, and verify partial transfers. No background services are
used. These features have simulated USB tests; OTG and RF tests with real
phones/radios are still missing.

## Baofeng DM-32UV channels over USB (Beta)

"DM-32UV channels" screen. Only for the DM-32UV with BricoHams firmware based on
RadioFoundry, with the programming cable (OTG, `115200` baud). It does not work with the
original firmware. The app's code has read a real radio from a PC, and the copy matched
the one made with the reference tool byte for byte; writing has only been tested on a
simulated radio, and the phone with a real radio is still pending.

1. Choose the cable and connect. The CH340 cable has the same USB identifier as the
   Quansheng one, so you choose it yourself. The app checks the protocol, the 16 MB
   flash, and the factory calibration page. If the firmware reports the generic type 6,
   the app cannot tell a DM-32UV from a DM-1801 Pro with the same firmware: it asks you
   to check the model.
2. Full backup of the CPS area: settings, channels, zones, contacts, DMR ID database,
   and voice prompts. It is saved in the app with SHA-256 and can be exported as a ZIP.
   It does not include the calibration, which is never written. The backup may contain
   keys: keep it private.
3. Find a channel by number, name, or frequency and edit name, RX, TX, FM or DMR, power,
   bandwidth, TX permission, and CTCSS/DCS tones. Power is the radio's 1-10 scale, not
   watts. Contact, color code, slot, and the rest are kept but not shown. Channels are
   not added or deleted. Channels in other modes (P25, NXDN, M17…) are read-only.
4. Write: requires the backup of this connection, shows the changes, and asks for
   confirmation. It checks that the radio has not changed, writes only the 4 KB sectors
   that differ, and reads each one back. It stops at the first difference and offers to
   restore the backup. It does not restart the radio or transmit.

If a write is cut short (cable unplugged, app closed), the screen says so until you
restore: connect, make the full backup, and the app offers the earlier one.

The factory calibration (`0x1000`-`0xC8FFF`) and its copy (`0x710000`) are protected: if
a change touched them, the whole write is refused.

## Quansheng USB channel editor (Beta)

Local audit correction: the physical CRC is requested in 512 sectors of
4096 bytes, not in a 2 MiB command that exceeds the `0x073E` limit. The
address, length, status, and CRC of each sector, including the last, are
checked. This correction requires rebuilding and installing the APK; it does
not change an already downloaded version. See the
[validation report](VALIDACION-INTEGRAL-V3-ANDROID.md).

Screen: “Edit Quansheng channels over USB (Beta).” This is the Android port
of the web editor: same F4HWN v6, v7, and v8 commands, same backup, and same write
with readback. It edits, adds, copies, and deletes FM channels. Other versions are
rejected as soon as you connect. The channel records are the same in the firmware
tags v6.1.0, v7.0.0, and v8.0.0; v7 has not been tested on a real radio.

1. Choose the cable (OTG with CDC or a recognized USB-serial adapter) and
   connect. The radio is identified with `0x0514`. F4HWN v6.0 stays read-only.
2. Full backup: 512 bytes of calibration, 2 MiB external Flash in 128-byte
   blocks with `0x0738`, CRC-32 checked by the radio with `0x073E`, and Main
   firmware validated by its `FMB1` header and CRC. It takes 10-20 minutes
   at 38400 baud; the screen stays on. It is saved in the app's private storage
   with `SHA256SUMS`. Requires Labs v6.1+. A block whose reply is lost is
   repeated up to 3 times.
3. Read channels: 41344-byte logical configuration (`0x051B`).
4. Choose a channel and edit name, RX, TX, RX and TX tone (OFF, CTCSS in Hz
   such as `88.5` or DCS such as `D023N` / `D023I`), power (USER, LOW1-LOW5,
   MID, HIGH), narrowband, and TX lock. Frequencies 136-174 and 400-470 MHz
   must be in the same band, as on the web. Other channel bits are preserved.
5. Apply to the local copy: the radio is not written yet. You can also add a
   country template or a CHIRP CSV into free memories (never over an existing
   channel; templates come with TX locked) and restore single channels from a
   backup made with this version.
6. Write: confirm, re-verify the backup by SHA-256, and check that the radio
   is still the same as when read. Hide affected channels, write 8-byte blocks
   (`0x051D`), show them again, and reread the entire configuration. If the
   readback does not match, report it and do not mark it as successful.
   VFO, settings, calibration, and banks are protected.

Disconnecting, leaving the screen, or any radio error closes the session: reconnect
and back up again before writing. The screen's own file picker does not close it.
A backup can be saved outside the app in a ZIP and brought back with its checksums
verified: it contains the calibration of that radio and does not by itself allow
writing. This is not a transaction resilient to power loss. Restart the radio after
writing.

## SGP4 satellites and pass tracking

From Home open SGP4 satellites and passes. The screen follows the Look4sat flow with
its own design and code (it does not reuse its code or resources) and the Bricohams
colors and logo: a header with a countdown to the next AOS or LOS and four tabs,
**Passes**, **Map**, **Catalog**, and **Settings**.

The engine is **satellite.js 6.0.1** (MIT), in its UMD distribution, run through
**Rhino 1.7.15** (MPL 2.0). Licenses, notices, and source links are included. The
engine file has SHA-256
`91fdd46e9523c6b232d24ff69fd5e9cade8471d20624a154df7d9c91dc212639`.
A single Rhino context serves all satellites; it only evaluates fixed code from the
assets, never downloaded content, and the engine has no Java access.

1. **Data.** In Settings, **Update TLE and frequencies** downloads over HTTPS
   the CelesTrak amateur group (up to 256 KiB) and the SatNOGS DB transmitters
   (up to 16 MiB; CC BY-SA 4.0). If CelesTrak fails, the TLE are requested from
   SatNOGS and then from AMSAT. On opening or returning to the screen, it updates
   automatically if the catalog is missing or at least 24 h old. After a failure it
   waits 15 min before another automatic attempt; the button retries immediately,
   without duplicate downloads. You can disable automatic updating in Settings;
   there is no periodic background service. The servers receive the normal HTTPS
   request (including the IP address), never your saved location or the channels.
   Live, active transmitters of catalog satellites are kept. Those with a downlink
   outside 136-174 and 400-470 MHz are only shown; they are not offered to any
   radio. If SatNOGS fails, the new TLE are saved with the previous frequencies and
   you are warned. **Import TLE file** remains available offline. Both are stored in
   private app files with atomic writes. Length 69, checksum, and NORAD are checked;
   Alpha-5 and repeated NORAD numbers are rejected. TLE expire after seven days.
2. **Observer.** Latitude and longitude in degrees and height above WGS84 in
   **km** (-0.5 to 9). **Get phone position** asks for the location permission and
   searches for up to 180 s with GPS and network; **Use last saved position**
   recovers the previous one. Review age and accuracy and tap **Save and calculate
   passes**. Minimum elevation from 0 to 60 degrees. **Hours to calculate**: 1 to
   240, 24 by default. A box shows the pass times in UTC instead of the phone's time.
3. **Catalog.** List with search by name or NORAD, checkboxes, and the shortcuts
   **All**, **With RX** (those with a downlink in the radio's bands), and **None**.
   After the first download, those with an RX downlink are chosen (up to 20 of the
   catalog if there are no frequencies). The saved selection, including **None**, is
   kept when updating or reopening. **Filter by mode** leaves in the list and in the
   passes only the satellites that have a downlink in the chosen modes.
4. **Passes.** The hours chosen in Settings are calculated, day by day and at most
   up to seven days after the epoch of each TLE, and the list fills in satellite by
   satellite. Each card shows NORAD, name, maximum elevation, day and times of AOS
   and LOS in the phone's time zone or in UTC, entry and exit azimuth, SatNOGS modes,
   countdown, and a progress bar during the pass. Sampling is every 5 s, with
   crossings refined to 500 ms; well below the horizon the step grows, bounded so that
   the elevation cannot cross the threshold within one step (below the horizon the
   elevation changes by less than 0.3 degrees/s even at 200 km), and in multiples of
   5 s to preserve the web grid. AOS and LOS refer to the chosen elevation threshold.
5. **Pass detail.** Tapping a card or the header shows: polar radar (north up,
   horizon at the edge, zenith at the center; green AOS, red LOS, orange the current
   position interpolated between 60 SGP4 samples), live azimuth, elevation, range,
   and approximate Doppler, instants with their time zone, and a list of SatNOGS
   downlinks to choose from, or a frequency typed by hand.
   **Connect CAT: Doppler, SSTV and recording** opens CAT with that pass and downlink.
6. **Map.** Offline world map (Natural Earth 1:110m coastlines, public domain),
   visible from the first start without GPS permission or an observer. Satellites
   appear once there are valid TLE; without a network the saved catalog is used while
   its TLE are still valid. Without an observer no fictitious location is drawn and
   no passes are calculated. TLE errors are shown. It shows the chosen satellites,
   their coverage footprint (where they are above 0 degrees), your position, and the
   track of the selected satellite for 45 min before and after. Tap a satellite to
   select it. It updates every 5 s while visible.

The position, the satellite selection, and the last downlink chosen per satellite are
stored in private preferences; field JSON exports do not include them. The Quansheng
CAT corrects the downlink; the uplink only if you type one and the radio has CAT RX v2
with TX armed. The multi-radio CAT also corrects the uplink published by SatNOGS and
lets you move across the band of a linear transponder during tracking, with the uplink
calculated (also if it is inverting). At the start it sets the mode and the uplink tone
on radios whose protocol allows it, tells you what must be set by hand, and at the end
restores what it changed. **Not validated on real radios.**

### Pass chart and Aim mode

Tapping a pass (or **Pass chart and aiming** in CAT) opens its polar chart: the centre is the zenith (90°), the rim is the horizon (0°), with rings at 0°, 30° and 60° and N, E, S, W marks. The whole track from AOS to LOS is drawn (one sample every 10 s) with AOS, LOS and maximum-elevation markers; the part already flown is grey and the rest orange (dashed while the pass has not started). The satellite's current position updates every second. The header shows the countdown to AOS or LOS, current Az and El, altitude and range, and below it every transmitter with its downlink and uplink Doppler-corrected for your position (manual or GPS) and its mode.

Tap **Aim** to use the phone sensors: the chart turns so that the direction the phone's top edge points to (upright or flat) is at the top, a crosshair marks that direction and an arrow leads to the satellite with text such as "Turn 23° right · Raise 12°". Within 5° in azimuth and elevation it shows "On target". Headings are true north (magnetic declination for your position, altitude and date). When sensor accuracy is low it shows "Calibrate compass (move the phone in a figure eight)"; keep the phone away from metal and magnets. Without orientation sensors the north-up chart stays and the reason is shown. Sensors only run while the screen is visible and in Aim mode, and the screen stays on; leaving switches them off. Accuracy still has to be validated on real phones.

### Doppler RX for the selected pass

**Connect CAT: Doppler, SSTV and recording**, below the radar, opens CAT with a snapshot
of the TLE, observer, downlink, and window. It does not connect USB or send commands by
itself. Connect the device, enter SAT RX, and enable CAT with F+8 (8 on the old
firmware) on the radio. Tap **Start Doppler for the selected pass** only when inside
the window. It does not start on a schedule in the background.

The orbit is propagated at the current time and radial velocity is calculated
as a range difference centered on one second. The receive correction is
`f_rx = f_nominal * (1 - velocidad_radial / 299792.458 km/s)`, rounded to
10 Hz. Nonnegative elevation, valid TLE, and an in-band RX frequency are
required. Temporary SETs are sent, never PTT, channels, or EEPROM. If you type an
optional uplink, a radio with CAT RX v2 and TX armed also receives that corrected
frequency; with other firmware or without arming, only reception is corrected.

After each confirmation, the next update waits 750 ms, even if rounding does
not change the frequency; this renews the 3 s lease. No second USB operation
is queued simultaneously. Tracking stops at pass end, TLE expiry, horizon,
disconnection/error, an unapplied response, a confirmation/interval of 2 s
or longer, repeated/backward clock, or a UTC jump relative to monotonic time
of more than 500 ms. Manual controls are locked while tracking; Stop remains
available.

Stopping, hiding the screen, or disconnecting cancels future SETs, attempts
STOP, and closes USB. Returning does not resume: reconnect and start a new
session. If STOP fails, this is reported without claiming restoration. The
lease only helps while the firmware loop continues running. The screen shows
calculations and the latest confirmation, not an RF measurement or verified
actual position. The phone/cable/firmware/radio combination still needs
field validation.

**Two radios.** With **Use another radio for the uplink** the main radio receives only
the downlink and the second one only the uplink, on its VFO A and without split. Each one
can use USB or Bluetooth, and the app does not let you choose the same device for both.
While the uplink radio transmits its frequency is not changed if the radio reports its TX
state (IC-705 and FTX-1); the downlink is still corrected. If one fails, tracking ends on
both and the message says which one it was. The app does not press the PTT of either: you
transmit from the radio. **Not validated on real radios.**

### Record the pass and find SSTV

On the CAT screen of a pass, **Record full pass (WAV until LOS)** records the
microphone (connect the radio speaker) while it follows the Doppler. Audio is
captured at 48 kHz and saved decimated 3:1 (average of three samples) as
**WAV 16 kHz mono** in the app's private storage, about 1.9 MB per minute. It stops
at LOS, after two hours, with **Stop pass recording**, or when you leave the screen;
the WAV header stays valid even if there is an error. It cannot run at the same time
as live SSTV reception.

In Satellites, Settings, **Pass recordings** lists each WAV with its duration and size.
**SSTV** scans the recording in 60 s windows every 23 s for short pictures and in 350 s
windows every 60 s for long ones, in the 15 modes. If a picture appears in several
windows it keeps the copy with the most lines. It saves the PNG pictures next to the WAV.
**Export** copies the WAV wherever you choose, **Save PNG image** copies a picture, and
**Delete** removes the WAV and its PNGs after confirmation. Signal quality is not measured.

### Bricohams AZ/EL rotor

From a pass detail, **AZ/EL rotor: prepare and track this pass** opens the
rotor control of [antenaSatCommrotor](https://github.com/Brico-Hams/antenaSatCommrotor)
over its Wi-Fi (`192.168.4.1`, the only allowed plain HTTP destination) or over
PIN-encrypted BLE. The phone sends UTC time, location, TLE and north/level
calibration from its compass; the app warns about cable-stop crossings, passes
that are too fast or overhead, moves the antenna to AOS and arms automatic
tracking while CAT corrects Doppler. Full guide in [ROTOR.md](ROTOR.md);
firmware patch and low-cost build in
[hardware/rotor](../../../hardware/rotor/README.md). Not tested with a physical rotor.

## Experimental Morse WAV

The picker accepts audio, but the Morse reader requires RIFF/WAVE PCM of 8, 16,
24, or 32 bits or float, mono or stereo, 8-96 kHz, 0.1-60 seconds, and a maximum of
8 MiB. In stereo it uses the channel with the strongest signal. It rejects FLAC, MP3,
truncated data, and inconsistent lengths.

Leave tone and speed empty to detect them. If you know them, fix the tone between
300 and 1200 Hz (it is searched within +-100 Hz) and the speed between 5 and 45 words
per minute (a 25 % difference is accepted). The result states the tone and speed used.
This is not speech recognition or a statistical confidence measure. The output shows
text, dots/dashes, and an uncertainty warning; `?` identifies unrecognized
codes, not every possible error.

Weak recordings, noise, fading, tone shift, irregular timing, or wrongly fixed
values may produce wrong text even when `?` does not appear. Compare the
result with the audio. Keep the screen open during processing: a configuration
change or activity closure can discard the result in progress. The WAV importer
does not capture the microphone or transmit.

## SSTV from an audio file

From Home, open SSTV from audio and tap Decode SSTV audio (WAV, FLAC, MP3). It accepts
RIFF/WAVE PCM of 8, 16, 24, or 32 bits or float, mono or stereo, from 8000 to
96000 Hz; FLAC, MP3, and other formats are read with the phone's codecs. The
limit is 310 s and 32 MiB. In stereo the channel with the strongest signal is used.

Modes: Robot36/72, Martin M1/M2, Scottie S1/S2/DX, Wraase SC2-180, and
PD50/90/120/160/180/240/290. The mode is recognized by the VIS header with
parity or, if it is missing or damaged, by the line sync. It can also be fixed by
hand: headers of other modes are then ignored. The first picture in the file is
decoded.

The implementation is our own: it demodulates the instantaneous frequency, corrects up
to +-100 Hz of tone offset and the clock drift, and marks lost lines.
Robot and PD use the ITU-R BT.601 video levels (luminance 16-235 and
color differences 16-240), like other SSTV programs; Martin, Scottie, and Wraase
use full-range RGB. Technical reference consulted:
[Robot36 by Ahmet Inan, fixed revision](https://github.com/xdsopl/robot36/tree/5860ded4716170b562c3e915c7eebb879742dcd4),
published as CC0. No C code or images from that project are included. This
is not a rebuild or copy of the Android Robot36 application.
Detecting the header or lines does not prove that every pixel is correct.

On Android 10 or later, finished pictures are saved by themselves to the gallery
(`Pictures/RadiCodex`), unless you untick the box, and Share picture sends them from
there. On earlier versions use Save PNG image, which opens the Android picker. The
gallery or the chosen provider may sync with a cloud: keep this in mind if the
content is private.

This screen does not use the microphone, USB audio, or PTT and does not change the
radio frequency. Behavior with RF recordings and physical audio paths still needs
validation; synthetic tests do not replace it.

## SSTV Robot36 over CAT: tuned reception and PTT transmission

The CAT screen has three SSTV actions below the USB connection.

**Receive.** Start pass Doppler or tune manually, connect the radio speaker
to the phone's audio input, and tap *Record SSTV (CAT keeps tuning)*. It recognizes
the 15 modes. Recording uses the same capture as the microphone screen and does not
stop CAT tracking, which runs on another thread. Tap *Stop recording and
decode* when the image is complete. When there is a picture, *Save the received
picture (PNG)* opens the document picker; on this screen the CAT connection closes
while you choose the destination.

**Transmit.** Requires the Bricohams Satellites image with CAT TX v1 (command
`0x7B02`, see `BRICOHAMS-FIRMWARE.md`). Steps:

1. Enter the callsign. **Required**: without a valid one the picker does not open,
   and it is printed at the bottom left, with a black outline and without covering
   the photo.
2. Connect the phone's audio output to the radio's microphone input. The
   radio's USB-C remains dedicated to CAT; the phone needs a 3.5 mm jack or
   an OTG hub with audio.
3. On the radio, in SAT RX, press key 9: `CAT TX ARMED`.
4. Choose the mode (Robot36/72, Martin M2, Scottie S2, or PD50/90), tap *Send SSTV
   via CAT PTT*, choose the image, or tap *Take a photo to send* (it is straightened and cropped to the center), and
   confirm the dialog showing frequency, callsign, and duration, which depends on the
   mode.

The app checks PTT and does not transmit if the radio is not armed, the limit
has been reached, or TX is rejected. It activates PTT, waits for radio
confirmation, and only then plays audio, renewing the lease every 400 ms. If
renewal fails (key pressed on the radio, limit, lock) or the screen enters
the background, audio stops, PTT is released, and this is confirmed by a
readback. If readback fails, the radio releases PTT on its own after 1.5 s.
Audio is limited to 110 s, below the radio's 120 s cutoff.

Transmission uses the radio VFO's TX frequency, without uplink Doppler
correction, and is not allowed during pass tracking. A license and an
authorized SSTV frequency are required. **Not validated on a radio or RF.**

## Morse and SSTV microphone capture

From Home, open Live Morse and SSTV. Select the mode; in Morse the tone and speed
are detected by themselves, or you can fix them between 300 and 1200 Hz and between
5 and 45 wpm. SSTV ignores those two fields. `RECORD_AUDIO` permission is requested only
when tapping Start audio capture. **Granting permission does not record**:
you must tap Start again. Denial does not prevent WAV import or other
features. No capture starts when the application opens.

Input is system AudioRecord/MIC, 16-bit mono PCM at 48 kHz. Android selects
the input device; there is no route selector, radio volume control, or guarantee
of compatibility with a USB audio adapter. A CAT cable does not imply audio transport.
If the hardware does not support this format, opening fails, or the input
disappears, an error is shown and the resource is released; audio is not
fabricated. First test with a known signal and check level, clipping, and route.

In SSTV the picture appears as it arrives and the capture ends by itself with the
last line; it waits up to 30 minutes. If you started late, it recovers from the point
where you began to listen. With *SSTV: keep receiving one picture after another until I
press stop* there is no waiting limit: each finished picture is added to the list and
the capture goes on until you tap stop. The level bar and the waterfall (300-2700 Hz,
with marks at 1200, 1500, and 2300 Hz) show whether audio arrives, is weak, or clips.
The mode can be fixed. Morse ends at **60 seconds**. The audio is kept only in memory;
no WAV of what was received is written or sent over the network.

Pictures are saved to the gallery or as PNG just as on the file screen; Morse shows
text, dots/dashes, and an experimental warning.

To send, choose a picture: it is shown straightened according to its EXIF, cropped to
the center, and with the callsign; it can be rotated by 90 degrees and a text can be
added. From there it is played through the speaker, always after confirming, or the
signal is saved as a 16 kHz mono WAV without transmitting anything.

You can also take the photo with the phone's camera app (*Take a photo to send*; it asks
for the camera permission, and the photo goes to a private file that is deleted once
read) or share a picture from another app with *Send by SSTV*: it is only loaded and
shown, never sent by itself.

The optional text (up to 120 characters, on several lines) goes at the top, in the center,
or at the bottom, in three sizes and in white, yellow, cyan, or black, with a contrasting
outline. If it does not fit it is made smaller; it never covers the callsign. *Show the
picture with these settings* shows it before sending. The text and the camera photo are
also in the Quansheng CAT and multi-radio CAT screens. The app remembers the mode, text,
position, size, and color, but not the picture. Not tested on a real phone.

Cancel and discard audio, leaving, locking the phone, opening another activity, or
rotating stops the capture when the app loses the foreground, releases the microphone,
and discards the pending result. **It does not resume** on return. The image
preview does not survive rotation. There is no service or background recording, and
receiving never activates PTT. A correct synthetic result does not validate real RF
reception or a phone's microphone path.

## Guide by module and CAT radios (1.1.0)

Summary of every RadiCodex 1.1.0 module: purpose, basic steps and the table of radios with CAT over USB OTG. **Never transmit without an antenna or dummy load**: no step in this guide requires it and the diagnostic tests only receive.

### Radios and CAT over OTG

| Radio | USB identifier | Baud | How to enable CAT |
| --- | --- | --- | --- |
| Quansheng UV-K5 with BH Satellite | `0x36B7` | `38400` | Firmware v0.5.7: in SAT RX press F+8 (remote CAT); it works on the VFO and returns to your frequency. Old firmware: SAT RX and key 8. |
| Yaesu FTX-1 | `0x10C4:0xEA70` | `38400` | Enhanced COM port (CAT-1) with the same CAT-1 RATE on the radio; MAIN firmware 1.08 or later. |
| (tr)uSDX | `0x1A86:0x7523` | `115200` | Firmware 2.00t or later; with an older one the app tries `38400`. |
| QRP Labs QMX+ | `0x0483:0xA34C` | `38400` | Virtual USB COM port; the speed does not matter. No antenna: do not transmit with it. |

The other radios in the multi-radio CAT menu (FT-817/818, FT-857/897, IC-705, QDX) are described in the tutorials. A radio that does not answer is not forced: check cable, port and baud rate.

#### Multi-radio CAT over Bluetooth

In **Connection** you choose USB or Bluetooth, and the app remembers it. Classic Bluetooth (SPP serial port) is meant for the IC-705 and the TH-D75 with their own Bluetooth, and for FT-817/818/857/897 with a Bluetooth serial adapter.

- Pair the radio or the adapter first in the phone settings: the app only shows devices that are already paired. On Android 12 or later it asks for the nearby devices permission.
- The adapter speed is set in the adapter itself and must match the radio's CAT speed.
- **Cancel connection** stops an attempt that takes too long.
- If the link is lost, the app does the same as when USB is unplugged: it ends the tracking, closes the connection, and says so. To return, tap **Connect**.
- **The app does not transmit over Bluetooth**: neither the PTT test nor SSTV. If the link dropped during TX, the order to release the PTT would not reach the radio. Use the radio's PTT or connect over USB.

Not validated with real Bluetooth radios or adapters.

### Modules: purpose and steps

| Module | Purpose | Steps |
| --- | --- | --- |
| Logbook | Log General, POTA and SOTA contacts with ADIF and JSON. | Create the log, add contacts, search, import ADIF with preview or export. |
| ARDF | Fox-hunting sessions with GPS, fox timer, live level, triangulation and route. | Start the session, sync the timer, note observations and bearings, review the statistics and export. |
| Morse | Text to Morse and experimental WAV audio. | Type dots and dashes or import a WAV and review the result. |
| SSTV | SSTV pictures from a file, microphone or CAT. | Receive or import (the mode is recognized by itself or fixed) and save or share the picture; for TX use your callsign and a dummy load. |
| Quansheng CAT | Remote receive tuning of the UV-K5. | Connect by OTG, pick the device, enable CAT on the radio (table), tune and press STOP when done. |
| Multi-radio CAT | Control of FTX-1, (tr)uSDX, QMX+ and other radios. | Pick model, USB or Bluetooth, and baud rate, connect, read or change frequency and mode; PTT only over USB with a confirmed dummy load and never with the QMX+. |
| Digital modes | FT8, FT4 and FT2 with our own decoder (OSD and a-priori decoding). | Pick mode and band, listen to USB audio or a WAV and review the decodes. |
| Live receiver | Morse and SSTV with the microphone. | Grant permission, capture and decode; watch the level. |
| Satellites | SGP4 passes from 1 to 240 hours, Doppler and map. | Update the TLEs, set your position, filter by mode if you want, pick a pass and follow the Doppler. |
| Quansheng channel editor | Read, edit, add, copy and delete UV-K5 channels (F4HWN v6, v7 and v8), with templates, CSV and ZIP backups. | Make the full backup, read, edit, write and check the readback. |
| DM-32UV channels | Full backup and channel editing for the DM-32UV with BricoHams firmware (RadioFoundry). | Choose the cable, make the full backup, find a channel, edit, write, and check the read-back. |
| RT-950 Pro over Bluetooth | Full backup, single channels, CSV, zones and APRS of the RT-950 Pro. | Read the full backup, choose a zone, edit a channel or import a CSV into free slots and confirm; the app reads back what it wrote. The backup can be saved in a ZIP and brought back. |
| Ferrite Link | Channels, contacts, clock and APRS of an RT-950 with Ferrite firmware over Bluetooth LE. Shows the radio battery in percent and volts. | Press Scan for radio, connect, type the PIN and look at the status: the battery is updated every minute and it warns you if it is low. |
| OpenGD77 | Screen and UTC clock of an OpenGD77 radio. | Connect, pick the device and use Screen, Clock or Ping. |
| Diagnostics and Bridge | Test radios and modules without transmitting. | Press Search and then Test or Test all. |
| Updates | Update the app (GitHub build only). | Check, review and confirm the installation. |

TLEs are downloaded from CelesTrak and, if that fails, from SatNOGS and then AMSAT; you can also import them offline.

### Diagnostics and Bridge

From Home open USB Bridge / Diagnostics. It detects radios connected by OTG (Quansheng, FTX-1, (tr)uSDX and QMX+) and checks opening USB, identifying, reading the frequency, setting a test receive frequency, reading it back and restoring the original. It does not transmit or write memories.

- Press Scan USB devices and then Test on a radio, or **Test all** for every radio and module.
- On the Quansheng the module test reads link, channels, calibration, slots, presets, ARDF and passes; the radio must be in SAT RX with CAT enabled.
- Share or save the report when finished.
- The TCP bridge is optional: it forwards the chosen radio's CAT to a PC over the local network without authentication. Enable it only on a trusted network and switch it off when done; it only works while the screen is open.

### GPS location

In Satellites, Get phone position asks for location permission, precise or approximate. It searches up to 180 s with GPS, network and fused providers, shows satellites seen and used and refines the accuracy before you review and save. With approximate permission accuracy is several km, enough for passes. If no position arrives, go outdoors, check the phone location setting, use the last saved position or type the coordinates. The position stays on the phone.

### GrapheneOS

The app uses no Google services and ships no native code, so it does not need Google Play. Checked on an Android 16 emulator without Google services, with sensors cut off and no JIT in the web view; not yet tried on a Pixel running GrapheneOS.

- **USB:** by default GrapheneOS blocks new USB connections while the phone is locked. Unlock it, then plug the cable in. The setting is in Settings > Security > Exploit protection > USB-C port.
- **Sensors:** without the Sensors permission the compass delivers no data, so Aim, the rotor and ARDF cannot orient the phone.
- **Network:** without the Network permission the remote station, TLE downloads and updates do not work. CAT, channels and SSTV keep working.
- **Location:** by default there is only GPS, and the first fix can take longer. You can also type the locator.
- **Files:** the app uses the system picker and asks for no storage permission.

### Updates (OTA)

GitHub build only; the F-Droid build has no updater. Home and Updates checks for new versions manually or daily, by default on unmetered networks. Before opening the Android installer the manifest signature, SHA-256, size, package and certificate are verified; Android always asks for your confirmation and there are no silent installs. After updating, the app shows the release notes and also warns when the firmware of a connected radio changes.

## Build

Requirements: JDK 17, Android SDK 35, Build Tools 35.0.0, and access to the
official dependency repositories during the first build. SDKs, JDKs,
certificates, and debug keys are not included in the repository.

```powershell
$env:JAVA_HOME = 'C:\ruta\jdk-17'
$env:ANDROID_HOME = 'C:\ruta\android-sdk'
.\android\gradlew.bat -p android :app:testDebugUnitTest :app:lintDebug :app:assembleDebug :app:assembleDebugAndroidTest
```

The wrapper uses Gradle 9.9.4 with the official SHA-256 pinned. AGP 9.5.3 and
Kotlin 2.5.0 are pinned. The application uses Android views and platform
SQLite, without Compose, Room, or a backend: this reduces runtime dependencies
and allows real storage and permissions to be checked first. Runtime libraries
are usb-serial-for-android 3.9.0 and its AndroidX annotations, Rhino 1.7.15,
and satellite.js 6.0.1 embedded as an asset. JUnit, Robolectric, and AndroidX
Test are test-only. Their licenses do not replace those for Android, Gradle,
or the project.

Outputs:

- `android/app/build/outputs/apk/debug/app-debug.apk`.
- `android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk`.
- Reports in `android/app/build/reports/`.

To deliver a verified set on Windows with the same requirements:

```powershell
.\scripts\build-android.ps1 -OutputDirectory 'C:\ruta\entregas\Android-0.9.0-beta'
```

The destination must be new. The script runs tests/lint, verifies APK
signatures, and includes the application, instrumented APK, guide, licenses,
`build-info.json`, and `SHA256SUMS`. The manifest identifies revision, dirty
state, sources by hash, capabilities, and unavailable features. It always
states that the signature is debug and physical testing is pending; a build
does not become a stable release.

With a test phone/emulator connected and authorized by ADB:

```powershell
.\android\gradlew.bat -p android :app:connectedDebugAndroidTest
```

Use a test device. Each instrumented persistence test remaps `bricohams.db`
to a private `instrumentation-<UUID>.db`; it does not open or clear the real
logbook and deletes only its own database. The test APK is not the everyday
application.

## Validation performed and pending

The initial historical validation covered 84 host tests; the following summary of one
hundred tests corresponds to the upstream 0.8.0 base and does not certify that this
integration and its new tests have been run with Java 8.

One hundred host tests: seven for models/ADIF, four for ADIF import, three for audio,
twelve for storage/UI, eight for CAT protocol, two for CAT screen, five for channel
codec, five for Quansheng memory/backup/write, eight for simulated USB CDC/serial,
four for the Robot36 core (including encoder round trip), two for SSTV screen, four
for SSTV CAT PTT transmission with simulated radio, four for SGP4/TLE and the shared
engine, four for tracking, two for satellite screen, three for the pass list and radar,
two for download and catalog, two for the map, two for pass recording, five for PCM
capture, six for microphone screen, and six for ARDF statistics. They check SQLite after
close/reopen, update/delete, JSON export, null/valid coordinates, screen
startup, saving and activity recreation, UTC ordering with fractions, and
idempotent JSON restore with rollback for conflicts/invalid data. Synthetic
audio is checked at 8/16/44.1/48 kHz and 5/15/30/45 wpm, including silence
and incorrect tone. These are not error measurements on real recordings.
ARDF checks 222.39016 m across the equator's date line (0.01 m tolerance),
UTC ordering, per-beacon averages, sessions isolated after SQLite
close/reopen, and history display. Gaps, accuracy, old/future/repeated fixes,
simultaneous records, and duplicate IDs are tested. These are not field GPS
measurements. Capture checks exactly 2880000 samples at the 60 s limit,
manual stop without padding, cancellation before opening and during a blocking
read, explicit errors, and release. The screen checks permission without
auto-start, known Morse decoding and Robot36 320x240 from simulated input,
recovery after failure, timer, and cancellation on exit without resuming.
These are not AudioRecord tests on real hardware.

CAT checks CRC against a known vector, frames of all lengths, upstream `FFFF`
response CRCs, identification, noise/timeout, sequence and wrap, bands, SET
cancellation, and the difference between queued/applied. CDC checks permissions,
unambiguous selection, configuration, partial writes, one packet read across
multiple calls, failures, and close. Serial adapters check driver selection
by VID/PID, rejection of multiport/unknown devices, 38400 8N1 parameters,
partial reads, error propagation without repeating SET, and close on
configuration failure. The integration test exercises screen, identification,
CAT RX SET, and STOP before closing when the activity is hidden, using a
simulated device. Channels: tone, power, and flag reads; edits changing only
channel bytes; all 50 CTCSS and 104 DCS round trips; rejections without touching
the copy. A simulated F4HWN radio checks full backup (radio CRC, Main,
calibration), SHA-256 on disk, web write order, readback, and locks for
settings, modified radio, v6.0, CRC, and rejected block. The subsequent audit
adds checks for all 512 CRC sectors, incorrect response metadata, physical
reads without identification or with ranges that overflow an integer, and
backup/write cancellation. The editor session is tied to foreground state
and its generation: leaving, disconnecting, or invalidating it prevents the
next USB exchange and discards old tasks that have not started. A command
already sent may have been applied; cancellation does not roll back or make
a write atomic. Keep the backup and repeat identification, read, and verification
before writing again. Screen tests check errors without USB and deletion of
editing copies on exit, with no automatic resume. After an error, the transport
is closed and a new connection is required, not just another tap on Backup.
Current results, separate from published main and physical testing, are in
the [validation matrix](VALIDACION-INTEGRAL-V3-ANDROID.md).
ADIF checks round trip, tags inside comments, optional header, minute-only
times, unpreserved fields, truncated/invalid records, and ASCII. SQLite checks
duplicates and rollback using an injected real insertion failure, migration from a
version 1 database with a prior backup, a failed migration that leaves version 1
intact, contacts separated by logbook, foreign keys, and version 1 and 2 JSON backups.
Logbooks check POTA/SOTA references, BAND, and the activation fields in ADIF; quick
entry checks automatic UTC, RST by mode, preserved frequency, logbook after rotation,
and the duplicate warning with Do not save and Save anyway. The duplicate rule is
checked by callsign, band, mode, UTC day, and logbook. The UI tests
search after rotation and preview cancellation/acceptance. SSTV checks 320x240
geometry, timing, grayscale levels at 8/16/48 kHz, and RGB/CMY bars at 8 kHz:
maximum error of 12 levels per channel at tested interior gray points and 15
at tested color points. It rejects other VIS codes, incorrect parity, silence,
missing lines, and unsupported sample rates/durations. The UI exports a PNG
that is reopened and verified as 320x240, and offers no export after failure.
Error rates and quality on real recordings have not been measured. SGP4 checks
a fixed test TLE against the web: epoch, azimuth/elevation (0.00001 degree
tolerance), range (1 m), AOS/LOS (500 ms), maximum, and Doppler in 10 Hz steps.
Checksum, age, bands, window, renewal with no frequency change, cancellation,
discontinuous clock, late/pending response, and USB errors are checked. The
combined test applies calculated Doppler to a simulated CAT radio and restores
nominal with STOP. The radar checks the polar projection (north, east, zenith, and
below the horizon), azimuth interpolation when crossing north, the sampled track
against SGP4 (0.5 degrees between samples), and the card countdowns. The shared
engine checks two observers in the same Rhino context, the subsatellite position
(altitude and latitude of the ISS), and that passes still match the web after the
adaptive step. The download checks the trimming of CelesTrak names, the SatNOGS
filtering (alive, active, in band, catalog NORAD), broken JSON, HTTPS only, and the
round trip of the private files. The map checks projection, ISS footprint (20.4
degrees of arc at 420 km), the cut at the antimeridian, and the included outline.
Recording uses a simulated PCM source: it stops at LOS, decimates 3:1, leaves a valid
WAV header, and finds a Robot36 picture inserted at 50 s in a 125 s recording; the
windows and a foreign WAV are also checked. The UI downloads a simulated catalog,
calculates passes, opens the detail with radar and SatNOGS downlinks, transmits the
plan to CAT, rejects an out-of-band downlink, shows the map, filters and deselects
satellites, validates the observer, and deletes a recording and its PNGs after
confirmation. CAT rejects an expired pass without SET while closing USB. The tests have
not downloaded from the real servers, and recording has not been tested with a real
AudioRecord.

The APK and instrumented APK build. Lint completes with no errors; it retains
warnings for newer test dependency versions, the original icon shape,
typography, plurals, and words written without accents. These are not suppressed or treated as functional failures.

No Android phone is connected and no emulator has been run in this validation.
Instrumented tests are compiled, **not run**. Installation, usability and
permissions on a phone, real GPS, real audio routes, and all features marked
as unimplemented remain pending.