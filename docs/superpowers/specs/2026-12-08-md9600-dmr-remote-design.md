# MD-9600 (RadioFoundry) in the remote station v2: listen over the USB network

Short design, 2026-12-08. Status: waiting for the owner's approval.

## Intent

The owner wants to use the TYT MD-9600 remotely, DMR included, from the v2 station and the Android app. The radio
runs the RadioFoundry firmware. In its USB network mode, which the owner turns on at the radio, it offers two
services over the USB link:

- **Its own rigctld** on TCP 4532.
- **Receive audio** as USRP frames on UDP. The radio decodes DMR itself, so the frames are plain PCM.

Bench check, 2026-12-08, with ProtonVPN off:

- The host gets 13.32.206.151 and the radio is 12.32.206.151.
- rigctld answers:
  - `\get_info` = `RadioFoundry MD-9600`;
  - `f` = 430325000, `m` = FM 25000;
  - `t` = 0, `s` = 0, `\get_dcd` and `l STRENGTH`.
- Audio: 2545 USRP frames in 165 s reached UDP 32001 on the host's link address, from radio port 34001. Each frame
  was 352 bytes (a 32-byte header and 160 samples of 16-bit PCM at 8 kHz), peak 23068, −26.8 dBFS RMS.

## Goals

- The MD-9600 shows in the v2 console like any other radio: frequency, mode (FM, since Hamlib has no DMR mode), the
  S-meter and receive audio. Control (frequency, mode) needs the control permission, as with the other radios.
- No audio cable and no sound card: the station takes the radio's USRP stream.

## Non-goals and anti-goals

- **No transmit.** v2 stays receive-only. The station never sends a USRP frame to the radio: a frame with keyup 1
  keys the transmitter (RadioFoundry `usb-audio.md` 9.1). The USRP receiver is receive-only by construction: it
  binds, listens and never calls `send`. A test checks that.
- PTT stays as it is today: refused by the central for every radio. The radio's rigctld also refuses PTT from
  anywhere but the PC it is plugged into.
- No changes to the radio, its codeplug or its firmware. No flashing. The owner turns on the USB network mode at
  the radio.
- No changing channels or talkgroups by codeplug, TFTP or CPS: that writes the radio's memory. Frequency and mode
  go through rigctld only.
- Not changing the owner's VPN. The station reports clearly when the link is blocked. The ProtonVPN exclusion for
  12.0.0.0/8 and 13.0.0.0/8 is the owner's to set.

## Approaches considered

1. **USB network: rigctld plus USRP (picked by the owner).** No cable, with control and S-meter. It needs the radio
   in USB network mode and the VPN to let 12.x/13.x through.
2. **Fixed channel and a sound card.** No control and no S-meter, and it needs an audio interface the owner does
   not have. Dropped.

## Design

1. **Control: the existing external rigctld.**
   - A v2 radio entry gains an alternative to `model` + `path`: `rigctldExternal: "host:port"`, mutually exclusive
     with `model`, `path`, `baud` and `setConf`.
   - The supervisor starts that radio's agent with `--rigctld-external` instead of spawning rigctld. The agent
     already supports this.
   - `EXTERNAL_HOST_ERROR` today only accepts loopback and private ranges. It also gains **12.0.0.0/8**, the
     RadioFoundry radio net, and only that public range. The error text names it.
2. **Audio: a USRP source in `remote-audio.cjs`.**
   - `audioInput` takes `usrp:<bind address>:<port>`, for example `usrp:13.32.206.151:32001`.
   - A Node UDP socket bound there takes frames that start with `USRP` and are 352 bytes long (header words big
     endian, samples little endian). Everything else is dropped and counted.
   - Accepted frames are written as raw s16le 8 kHz mono to the stdin of the same ffmpeg capture process, using
     `-f s16le -ar 8000 -ac 1 -i pipe:0` in place of dshow. Opus, levels and the PCM output for the FT8 decoder
     stay as they are.
   - The radio sends nothing while its squelch is closed. A 20 ms timer feeds silence between transmissions so the
     Opus stream does not stall.
   - Frames from any source other than the configured radio address are dropped.
3. **Console.** No change expected: the MD-9600 reports FM and its frequency like any rig. If the link is down, the
   agent's existing "radio not connected" state applies.
4. **Registering the radio.** Today v2 only uses radios registered when multi-operator mode was activated, and there
   is no admin action to add one. For the MD-9600 this design adds **"Añadir radio"** to the local admin page (PIN
   session, CSRF, 127.0.0.1). It registers a new radio id in the station's `remote-access.json`, with no permissions
   for anyone until the owner grants them.

## Tests

- Validation: `rigctldExternal` alone is accepted; mixed with `model` or `path` it is rejected; 12.x is accepted,
  other public addresses are rejected.
- The supervisor passes `--rigctld-external` and does not spawn rigctld for that radio.
- USRP: a fake sender delivers good, short, wrong-magic and wrong-source frames, and only the good ones reach the
  ffmpeg stdin. Silence is fed when frames stop. The socket never sends.
- Admin: "add radio" needs a session and CSRF, rejects duplicates and bad ids, and grants no permissions.

## Calls made by Claude (to check)

- 12.0.0.0/8 is allowed only for `--rigctld-external`, as the RadioFoundry radio net.
- The USRP source goes in front of ffmpeg instead of replacing the capture, so Opus, levels and FT8 PCM are reused.
- "Add radio" is part of this work, because the MD-9600 cannot be used in v2 without it.

## Left to the builder

The names of internal functions, where in the admin page the button goes, and the error texts (Spanish for the
user, English in code).
