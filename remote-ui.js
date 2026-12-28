"use strict";
(() => {
  const TOKEN_KEY = "radicodex.remote.token";
  const CLIENT_KEY = "radicodex.remote.client";
  const V2_AUDIO_PROTOCOL = "radicodex-v2"; // remote-agent.cjs V2_PROTOCOL
  const LOCK_KEY = "bricohams.remote.lock";
  const BAND_KEY = "bricohams.remote.band.";
  const FREQ_MIN = 30_000;
  const FREQ_MAX = 3_000_000_000;
  const DIGITS = 10;
  const DIAL_DEGREES = 10; // One step of the tuning dial.
  const KNOB_DEGREES = 270; // A volume knob from end to end.
  const Front = window.RemoteFront;
  const LOG_MAX = 50;
  // IARU Region 1 SSB/CW calling areas used until a band has a remembered frequency.
  const BANDS = Object.freeze({
    160: { lo: 1_810_000, hi: 2_000_000, freq: 1_843_000, mode: "LSB" },
    80: { lo: 3_500_000, hi: 3_800_000, freq: 3_700_000, mode: "LSB" },
    60: { lo: 5_250_000, hi: 5_450_000, freq: 5_355_000, mode: "USB" },
    40: { lo: 7_000_000, hi: 7_200_000, freq: 7_100_000, mode: "LSB" },
    30: { lo: 10_100_000, hi: 10_150_000, freq: 10_106_000, mode: "CW" },
    20: { lo: 14_000_000, hi: 14_350_000, freq: 14_200_000, mode: "USB" },
    17: { lo: 18_068_000, hi: 18_168_000, freq: 18_130_000, mode: "USB" },
    15: { lo: 21_000_000, hi: 21_450_000, freq: 21_300_000, mode: "USB" },
    12: { lo: 24_890_000, hi: 24_990_000, freq: 24_950_000, mode: "USB" },
    10: { lo: 28_000_000, hi: 29_700_000, freq: 28_500_000, mode: "USB" },
    6: { lo: 50_000_000, hi: 52_000_000, freq: 50_150_000, mode: "USB" },
    2: { lo: 144_000_000, hi: 146_000_000, freq: 144_300_000, mode: "USB" },
    70: { lo: 430_000_000, hi: 440_000_000, freq: 432_200_000, mode: "USB" }
  });
  // Passband (Hz) behind FIL1/FIL2/FIL3 for each mode family.
  const FILTERS = Object.freeze({
    ssb: [3000, 2400, 1800], cw: [1200, 500, 250], am: [9000, 6000, 3000],
    fm: [15000, 12000, 9000], data: [3000, 2400, 500], rtty: [2400, 500, 250]
  });
  const FILTER_GROUP = Object.freeze({
    LSB: "ssb", USB: "ssb", CW: "cw", CWR: "cw", AM: "am", FM: "fm", WFM: "fm", PKTFM: "fm", RTTYR: "rtty", AMN: "am", SAM: "am", SAL: "am", SAH: "am", FMN: "fm", "FM-D": "fm", PKTFMN: "fm",
    PKTUSB: "data", PKTLSB: "data", RTTY: "rtty"
  });
  const MODE_BUTTON = Object.freeze({
    LSB: "LSB", USB: "USB", CW: "CW", CWR: "CWR", AM: "AM", FM: "FM", WFM: "FM", RTTY: "RTTY",
    PKTUSB: "DATA", PKTLSB: "DATA", PKTFM: "DATA"
  });
  const MODE_LABEL = Object.freeze({
    CWR: "CW-R", PKTUSB: "DATA", PKTLSB: "DATA", PKTFM: "DATA-FM", WFM: "WFM", RTTYR: "RTTY-R", "FM-D": "DATA-FM", PKTFMN: "DATA-FM-N", "AM-D": "DATA-AM",
    AMN: "AM-N", FMN: "FM-N", SAL: "SAM-L", SAH: "SAM-U", LSBD1: "D1-L", USBD1: "D1-U", LSBD2: "D2-L", USBD2: "D2-U", LSBD3: "D3-L", USBD3: "D3-U", PSKR: "PSK-R", DPMR: "dPMR", "NXDN-VN": "NXDN", "NXDN-N": "NXDN-N"
  });
  // Hamlib AGC enum values for the OFF/FAST/MID/SLOW cycle, and names for the ones it does not cycle through.
  const AGC_CYCLE = Object.freeze([
    { value: 0, text: "OFF", label: "AGC apagado" }, { value: 2, text: "FAST", label: "AGC rápido" },
    { value: 5, text: "MID", label: "AGC medio" }, { value: 3, text: "SLOW", label: "AGC lento" }
  ]);
  const AGC_NAMES = Object.freeze({ 1: "SUPER", 4: "USER", 6: "AUTO" });
  const LEVEL_KEYS = Object.freeze({
    AF: "af", RF: "rf", RFPOWER: "rfpower", SQL: "sql", IF: "shift", PBT_IN: "pbtin", PBT_OUT: "pbtout", NOTCHF: "notch", NOTCHF_RAW: "notchraw"
  });
  const HERTZ_LEVELS = Object.freeze(["IF", "NOTCHF"]);
  // Filter width by kind of mode: [narrowest, widest, step]. FM widths are fixed steps of each radio.
  const WIDTHS = Object.freeze({ ssb: [200, 4000, 100], data: [200, 4000, 100], cw: [50, 3000, 50], rtty: [50, 3000, 50], am: [3000, 10000, 500] });
  const MEM_KEY = "bricohams.remote.quickmem.";
  const MEM_SLOTS = 6;
  const CHAN_KEY = "bricohams.remote.channels.";
  const CHAN_MAX = 200;
  const MIC_GAIN_KEY = "bricohams.remote.micgain";
  const MIC_GAIN_DEFAULT = 50;
  const TX_ENCODE_QUEUE_LIMIT = 5;
  const MIC_MUTE_GRACE_MS = 500; // a mute this long while transmitting counts as a lost microphone
  const TX_SOCKET_QUEUE_LIMIT = 2048;
  const TABS = Object.freeze(["band", "levels", "digital", "cw", "dx", "log", "qso", "settings"]);
  const CW_KEY = "bricohams.remote.cwmemories";
  // Placeholders {CALL} (their call, typed in the panel), {MYCALL}, {RST}, {NR} are expanded here and validated again by the agent.
  const CW_DEFAULTS = Object.freeze(["CQ CQ DE {MYCALL} {MYCALL} K", "{CALL} DE {MYCALL} K", "{CALL} {RST} {RST} {NR}", "{CALL} TU 73 EE", "QRZ? DE {MYCALL}", "AGN?", "{MYCALL}", "73 TU"]);
  const $ = id => document.getElementById(id);

  const params = new URLSearchParams(location.hash.slice(1));
  // "#v=2" with no token: the Android app hands the v2 session over with window.radicodexSession(). It is kept in
  // memory only, never in the URL or in storage, and replaced in place when Android renews it.
  const desktopProxy = /^\/remote-client\/agt_[0-9a-f]{16}\/$/.test(location.pathname);
  const sessionFromApp = params.get("v") === "2" && !params.has("token") && !desktopProxy;
  if (!desktopProxy && params.get("token")) sessionStorage.setItem(TOKEN_KEY, params.get("token"));
  // "fp" (certificate fingerprint) is only for the Android app; the browser just drops it.
  if (params.has("token") || params.has("fp")) history.replaceState(null, "", location.pathname + location.search);
  let token = sessionFromApp || desktopProxy ? "" : sessionStorage.getItem(TOKEN_KEY) || "";
  // A plain browser with no session signs up (or logs in with its stored key) through remote-signup.js.
  const browserSignup = !desktopProxy && !sessionFromApp && !token && !!window.RadicodexSignup;
  let waitingForSession = null;
  window.radicodexSession = value => {
    if (!sessionFromApp || typeof value !== "string" || !/^[A-Za-z0-9_-]{16,512}$/.test(value)) return false;
    const first = !token;
    token = value;
    if (first && waitingForSession) waitingForSession();
    else if (!first && view.events) connectEvents();
    return true;
  };
  // Read by the Android app for its notification; it says nothing else about the session.
  window.radicodexLink = () => view.linkUp;
  // A WebView cannot save a blob: link by itself. When its download event names one of these, the Android app asks for the text.
  const offered = new Map();
  window.radicodexDownload = url => offered.get(url) || null;
  function saveFile(name, text, type) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type }));
    link.download = name;
    offered.set(link.href, { name, text });
    link.click();
    setTimeout(() => { offered.delete(link.href); URL.revokeObjectURL(link.href); }, 10_000);
  }
  let clientId = sessionStorage.getItem(CLIENT_KEY);
  if (!clientId) {
    clientId = [...crypto.getRandomValues(new Uint8Array(12))].map(byte => byte.toString(16).padStart(2, "0")).join("");
    sessionStorage.setItem(CLIENT_KEY, clientId);
  }
  // v2 agents bind every key press to this page's window; legacy agents refuse the extra fields.
  // The window id is never stored: a reload is a new window.
  const presses = window.RemoteAudioCore.createPressWindow(crypto);
  let windowKeying = false;
  const keyed = body => {
    const key = windowKeying ? presses.key() : null;
    return key ? { ...body, ...key } : body;
  };
  const nextPress = () => { if (windowKeying) presses.next(); };
  const beatBody = () => JSON.stringify(keyed({}));

  const view = {
    state: null, linkUp: false, events: null, aliveAt: null, seenAt: null, ptt: false, wantPtt: false, heartbeat: null, freqLockUntil: 0, freqTarget: null, freqTimer: null,
    locked: false, editing: false, tuneBusy: false, tune: RemoteTuneUI.createTuneTracker(),
    log: [], last: { freq: null, mode: null, ptt: false, txSeconds: 0 }, freqLogTimer: null, bandPending: "", bandTimer: null,
    sliderHold: {}, sliderTimers: {}
  };

  const read = (storage, key) => { try { return storage.getItem(key); } catch { return null; } };
  const write = (storage, key, value) => {
    try { if (value === null) storage.removeItem(key); else storage.setItem(key, value); } catch { /* storage may be denied */ }
  };

  // Text and label writes are cached so the 4 Hz render does not churn the DOM (and the locale observer).
  const written = new WeakMap();
  function cached(node, key, value, apply) {
    let entry = written.get(node);
    if (!entry) { entry = {}; written.set(node, entry); }
    if (entry[key] === value) return;
    entry[key] = value;
    apply();
  }
  const setText = (node, text) => cached(node, "text", text, () => { node.textContent = text; });
  const setAttr = (node, name, value) => cached(node, name, value, () => node.setAttribute(name, value));
  const setPressed = (node, on) => {
    if (node.getAttribute("aria-pressed") !== String(on)) node.setAttribute("aria-pressed", String(on));
  };
  const formatHz = hz => String(hz).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const modeLabel = mode => MODE_LABEL[mode] || mode;
  const stepSize = () => Number($("step").value);

  function notify(message) {
    const node = $("notice");
    node.textContent = message || "";
    node.hidden = !message;
    view.heldNotice = message === "Otro operador tiene el control.";
  }

  // That refusal is only true while somebody else holds the radio.
  function clearHeldNotice(state, live) {
    if (live && view.heldNotice && state.operator !== "other") notify("");
  }

  // The agent sends "alive" every 2 s: three missed ones mean the stream is dead.
  const ALIVE_LIMIT_MS = 6000;
  const LATENCY_TIMEOUT_MS = 2500; // shorter than the 3 s between probes, so they never pile up

  let radioId = new URLSearchParams(location.search).get("radio");

  async function bindRadioSelector() {
    if (!sessionFromApp && !desktopProxy && !browserSignup) return true;
    const { stations } = await api("api/v2/stations");
    const selector = $("console-radio");
    for (const station of stations) {
      const group = document.createElement("optgroup");
      group.label = station.name;
      for (const id of station.radios) {
        const option = document.createElement("option");
        option.value = id;
        option.textContent = id;
        group.append(option);
      }
      selector.append(group);
    }
    if (!selector.options.length) {
      notify("No tienes radios asignadas.");
      return false;
    }
    if (!radioId) {
      radioId = selector.options[0].value;
      history.replaceState(null, "", radioPageUrl(radioId));
    }
    selector.value = radioId;
    $("console-radio-picker").hidden = false;
    selector.addEventListener("change", async () => {
      if (settingsCopy.busy) {
        selector.value = radioId;
        notify("Espera a que termine la copia de ajustes o cancélala antes de cambiar de radio.");
        return;
      }
      if (view.wantPtt || view.ptt || view.state?.tune) {
        selector.value = radioId;
        notify("Detén la transmisión o la sintonización antes de cambiar de radio.");
        return;
      }
      const selected = selector.value;
      selector.disabled = true;
      try {
        if (view.state?.operator === "me") await api("api/v2/control/release", { method: "POST" });
        location.assign(radioPageUrl(selected));
      } catch (error) {
        selector.value = radioId;
        selector.disabled = false;
        notify(error.message);
      }
    });
    return true;
  }

  function radioPageUrl(id) {
    const url = new URL(location.href);
    url.searchParams.set("radio", id);
    if (sessionFromApp) url.hash = "v=2";
    return url.href;
  }
  function radioRoute(path, id = radioId) {
    if (!id || path === "api/v2/stations") return path;
    const url = new URL(path, location.href);
    url.searchParams.set("radio", id);
    return url.href;
  }

  async function api(path, { radio, ...options } = {}) {
    const response = await fetch(radioRoute(path, radio), {
      ...options,
      headers: { Authorization: `Bearer ${token}`, "X-Client-Id": clientId, ...(options.body ? { "Content-Type": "application/json" } : {}) }
    });
    let body = null;
    try { body = await response.json(); } catch { /* empty body */ }
    if (!response.ok) {
      if (body?.code === "CLIENT_REVOKED") {
        markRevoked();
        throw Object.assign(new Error(REVOKED_TEXT), { status: response.status, code: body.code });
      }
      throw Object.assign(new Error(body?.error || `Error ${response.status}`), { status: response.status });
    }
    return body;
  }

  // A revoked client must not keep retrying: the event stream is closed and the polls stop. The operator needs a new invitation.
  const REVOKED_TEXT = "Este equipo ha sido retirado por el titular de la estación. Para volver a conectarte pide una invitación nueva y vuelve a darte de alta.";
  function markRevoked() {
    if (view.revoked) return;
    view.revoked = true;
    stopSecond();
    view.events?.close();
    linkLost();
    notify(REVOKED_TEXT);
  }

  const command = body => api("api/cmd", { method: "POST", body: JSON.stringify(body) });

  async function run(body) {
    try {
      const result = await command(body);
      if (result?.state) render(result.state);
      notify("");
      return true;
    } catch (error) {
      notify(error.message);
      return false;
    }
  }

  // Frequency display: one focusable digit per decade. Tap/Enter edits the value, wheel and arrows nudge that digit.
  function buildFrequency() {
    const container = $("freq");
    for (let position = DIGITS - 1; position >= 0; position -= 1) {
      const digit = document.createElement("span");
      digit.className = "digit";
      digit.tabIndex = 0;
      digit.setAttribute("role", "button");
      digit.dataset.power = String(10 ** position);
      digit.dataset.index = String(DIGITS - 1 - position);
      digit.setAttribute("aria-label", `Dígito de ${(10 ** position).toLocaleString("es")} Hz`);
      digit.textContent = "0";
      container.append(digit);
      if (position > 0 && position % 3 === 0) {
        const sep = document.createElement("span");
        sep.className = "sep";
        sep.dataset.index = digit.dataset.index;
        sep.setAttribute("aria-hidden", "true");
        sep.textContent = ".";
        container.append(sep);
      }
    }
    const nudge = (digit, direction) => changeFreq(direction * Number(digit.dataset.power));
    container.addEventListener("click", event => {
      if (event.target.closest(".digit")) startEdit();
    });
    container.addEventListener("wheel", event => {
      const digit = event.target.closest(".digit");
      if (!digit) return;
      event.preventDefault();
      nudge(digit, event.deltaY < 0 ? 1 : -1);
    }, { passive: false });
    container.addEventListener("keydown", event => {
      const digit = event.target.closest(".digit");
      if (!digit) return;
      if (event.key === "Enter") { event.preventDefault(); startEdit(); return; }
      if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault();
      nudge(digit, event.key === "ArrowUp" ? 1 : -1);
    });
  }

  function showFrequency(freq) {
    const known = Number.isSafeInteger(freq);
    const text = known ? String(freq).padStart(DIGITS, "0") : "".padStart(DIGITS, "-");
    const first = known ? text.search(/[1-9]/) : 0;
    const lead = first < 0 ? DIGITS - 1 : first;
    for (const node of $("freq").children) {
      const index = Number(node.dataset.index);
      node.hidden = index < lead;
      if (node.classList.contains("digit")) node.textContent = text[index];
    }
  }

  // "14.074", "14074", "7100k", "144,3m" ... -> Hz. Bare integers: up to 999 are MHz, larger ones kHz.
  function parseFrequency(text) {
    const match = /^(\d+(?:[.,]\d+)?)\s*(hz|khz|k|mhz|m)?$/i.exec(String(text).trim());
    if (!match) return null;
    const number = Number(match[1].replace(",", "."));
    const unit = (match[2] || "").toLowerCase();
    let hz;
    if (unit === "hz") hz = number;
    else if (unit === "khz" || unit === "k") hz = number * 1e3;
    else if (unit === "mhz" || unit === "m") hz = number * 1e6;
    else if (/[.,]/.test(match[1]) || number < 1000) hz = number * 1e6;
    else hz = number * 1e3;
    hz = Math.round(hz);
    return Number.isSafeInteger(hz) && hz >= FREQ_MIN && hz <= FREQ_MAX ? hz : null;
  }

  function startEdit() {
    const freq = view.state?.freq;
    if (view.editing || view.locked || view.ptt || view.state?.ptt || !Number.isSafeInteger(freq)) return;
    view.editing = true;
    const display = $("freq");
    const input = document.createElement("input");
    input.type = "text";
    input.className = "freq-edit";
    input.inputMode = "decimal";
    input.autocomplete = "off";
    input.setAttribute("aria-label", "Frecuencia en MHz (o con k, m, Hz)");
    input.value = (freq / 1e6).toFixed(6);
    display.hidden = true;
    display.after(input);
    input.focus();
    input.select();
    const finish = commit => {
      if (!view.editing) return;
      view.editing = false;
      const text = input.value;
      input.remove();
      display.hidden = false;
      if (commit) {
        const hz = parseFrequency(text);
        if (hz === null) notify("Frecuencia no válida.");
        else setFrequency(hz);
      }
      if (view.state) showFrequency(view.freqTarget ?? view.state.freq);
    };
    input.addEventListener("keydown", event => {
      if (event.key === "Enter") { event.preventDefault(); finish(true); }
      else if (event.key === "Escape") { event.preventDefault(); finish(false); }
    });
    input.addEventListener("blur", () => finish(false));
  }

  function setFrequency(hz) {
    if (view.locked || view.ptt || view.state?.controlAllowed === false) return;
    const next = Math.min(FREQ_MAX, Math.max(FREQ_MIN, hz));
    view.freqTarget = next;
    view.freqLockUntil = Date.now() + 800;
    showFrequency(next);
    clearTimeout(view.freqTimer);
    // Coalesce bursts (wheel, drag, held buttons) to stay under the agent's command rate limit.
    view.freqTimer = setTimeout(() => {
      const target = view.freqTarget;
      view.freqTarget = null;
      run({ cmd: "freq", value: target });
    }, 80);
  }

  function changeFreq(delta) {
    const base = view.freqTarget ?? view.state?.freq;
    if (!Number.isSafeInteger(base)) return;
    setFrequency(base + delta);
  }

  // Turning with a pointer: calls back with the degrees moved round the centre of the element, clockwise positive.
  function bindTurn(element, onTurn, allowed) {
    let last = null;
    element.addEventListener("pointerdown", event => {
      if (!allowed() || event.button > 0) return;
      element.setPointerCapture?.(event.pointerId);
      last = { x: event.clientX, y: event.clientY };
      element.classList.add("dragging");
      element.focus({ preventScroll: true });
    });
    element.addEventListener("pointermove", event => {
      if (!last) return;
      const box = element.getBoundingClientRect();
      const center = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      const point = { x: event.clientX, y: event.clientY };
      // Next to the centre a tiny movement is a huge angle.
      if (Math.hypot(point.x - center.x, point.y - center.y) > box.width / 10) onTurn(Front.turn(center, last, point));
      last = point;
    });
    const end = () => { last = null; element.classList.remove("dragging"); };
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) element.addEventListener(name, end);
  }

  const KEY_STEPS = Object.freeze({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 });

  // Tuning dial: 10 degrees or one notch of the wheel is one step.
  function bindDial(id, change) {
    const tuner = $(id);
    const steps = Front.stepper(DIAL_DEGREES);
    const movable = () => !tuner.classList.contains("locked");
    let angle = 0;
    const turned = degrees => {
      angle = (angle + degrees) % 360;
      tuner.style.setProperty("--turn", `${angle}deg`);
    };
    const move = count => { if (count && movable()) change(count * stepSize()); };
    bindTurn(tuner, degrees => { if (movable()) { turned(degrees); move(steps.add(degrees)); } }, movable);
    tuner.addEventListener("pointerdown", () => steps.reset());
    tuner.addEventListener("wheel", event => {
      event.preventDefault();
      if (!event.deltaY || !movable()) return;
      const direction = event.deltaY < 0 ? 1 : -1;
      turned(direction * DIAL_DEGREES);
      move(direction);
    }, { passive: false });
    tuner.addEventListener("keydown", event => {
      const count = KEY_STEPS[event.key];
      if (!count) return;
      event.preventDefault();
      if (movable()) turned(Math.sign(count) * DIAL_DEGREES);
      move(count);
    });
  }

  function bindTuner() {
    bindDial("tuner", changeFreq);
    bindDial("tuner-b", changeTxFreq);
  }

  // Dial B moves the transmit frequency; the same coalescing as the main dial.
  function changeTxFreq(delta) {
    const base = view.txTarget ?? view.state?.txFreq;
    if (!Number.isSafeInteger(base)) return;
    view.txTarget = Math.min(FREQ_MAX, Math.max(FREQ_MIN, base + delta));
    setText($("freq-b"), formatHz(view.txTarget));
    clearTimeout(view.txTimer);
    view.txTimer = setTimeout(async () => {
      const sent = view.txTarget;
      await run({ cmd: "txfreq", value: sent });
      if (view.txTarget === sent) view.txTarget = null;
    }, 120);
  }

  // A knob is another way to move an existing slider: it writes the slider and fires its events, so the slider's own limits and sending apply.
  function bindKnobs() {
    for (const knob of document.querySelectorAll("[data-knob-for]")) {
      const input = $(knob.dataset.knobFor);
      // Coarse ranges turn in whole steps of the slider, fine ones in hundredths of the range.
      const span = () => Number(input.max) - Number(input.min);
      const unit = () => Math.max(Number(input.step), Math.round(span() / 100 / Number(input.step)) * Number(input.step));
      const steps = Front.stepper(1);
      const usable = () => !input.disabled;
      const set = (count, done) => {
        if (!usable()) return;
        const before = input.value;
        input.value = String(Math.max(Number(input.min), Math.min(Number(input.max), Number(input.value) + count * unit())));
        if (input.value !== before) input.dispatchEvent(new Event("input", { bubbles: true }));
        if (done) input.dispatchEvent(new Event("change", { bubbles: true }));
        showKnobs();
      };
      bindTurn(knob, degrees => { const count = steps.add(degrees / KNOB_DEGREES * span() / unit()); if (count) set(count, false); }, usable);
      knob.addEventListener("pointerdown", () => steps.reset());
      knob.addEventListener("pointerup", () => set(0, true));
      knob.addEventListener("wheel", event => {
        event.preventDefault();
        if (event.deltaY) set(event.deltaY < 0 ? 2 : -2, true);
      }, { passive: false });
      knob.addEventListener("keydown", event => {
        const count = KEY_STEPS[event.key] ?? { Home: -Infinity, End: Infinity }[event.key];
        if (!count) return;
        event.preventDefault();
        set(count, true);
      });
      input.addEventListener("input", showKnobs);
    }
    showKnobs();
  }

  function showKnobs() {
    for (const knob of document.querySelectorAll("[data-knob-for]")) {
      const input = $(knob.dataset.knobFor);
      const value = Number(input.value), min = Number(input.min), max = Number(input.max);
      const key = input.id.replace("lvl-", "");
      const text = $(`out-${key}`)?.textContent ?? `${value} %`;
      const own = knob.parentElement.querySelector("[data-out]");
      if (own) setText(own, text);
      knob.style.setProperty("--turn", `${((value - min) / (max - min) - 0.5) * KNOB_DEGREES}deg`);
      setAttr(knob, "aria-valuemin", input.min);
      setAttr(knob, "aria-valuemax", input.max);
      setAttr(knob, "aria-valuenow", String(value));
      setAttr(knob, "aria-valuetext", text);
      setAttr(knob, "aria-disabled", String(input.disabled));
    }
  }

  // Cross-needle meter: forward power on the left scale, reflected on the right one; where the needles cross is the SWR.
  const cross = { full: 0, peak: 0 };
  const CROSS_SEGMENTS = 22;

  function drawCrossScale(full) {
    cross.full = full;
    const parts = [];
    const text = (point, label, name = "") => parts.push(`<text x="${point.x.toFixed(1)}" y="${point.y.toFixed(1)}" class="${name}">${label}</text>`);
    const line = (points, name) => parts.push(`<path class="${name}" d="M${points.map(p => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("L")}"/>`);
    for (const [side, max] of [["forward", full], ["reflected", full * Front.REFLECTED_SHARE]]) {
      for (let i = 0; i < CROSS_SEGMENTS; i += 1) {
        const at = (i + 0.5) / CROSS_SEGMENTS;
        line([Front.tip(side, at, Front.NEEDLE - 14), Front.tip(side, at, Front.NEEDLE - 3)], `cross-seg ${side}`);
      }
      for (const share of [0.1, 0.3, 0.6, 1]) text(Front.tip(side, Front.deflection(share, 1), Front.NEEDLE + 9), String(Math.round(share * max * 100) / 100), side);
    }
    for (const swr of [1.5, 2, 3]) {
      const points = Front.swrLine(swr);
      line(points, swr >= 3 ? "cross-swr high" : "cross-swr");
      text(points[Math.floor(points.length * 0.85)], String(swr), swr >= 3 ? "cross-label high" : "cross-label");
    }
    $("cross-scale").innerHTML = parts.join("");
    cross.segments = Object.fromEntries(["forward", "reflected"].map(side => [side, [...$("cross-scale").querySelectorAll(`.cross-seg.${side}`)]]));
  }

  function pointNeedle(id, side, share) {
    const end = Front.tip(side, share);
    const line = $(id);
    for (const [name, value] of [["x1", side === "forward" ? Front.RIGHT : Front.LEFT], ["y1", Front.BASE], ["x2", end.x], ["y2", end.y]]) line.setAttribute(name, String(value));
    cross.segments[side].forEach((segment, i) => segment.classList.toggle("on", i < Math.round(share * CROSS_SEGMENTS)));
  }

  function renderCrossMeter(state) {
    const tx = state?.ptt ? state.tx : null;
    const watts = tx && state.meters?.po?.unit === "W" ? state.meters.po.value : tx?.source === "hamlib" ? tx.po : null;
    const swr = tx ? state.meters?.swr?.text?.startsWith("\u221e") ? Infinity : state.meters?.swr?.unit === "" ? state.meters.swr.value : tx.source === "hamlib" ? tx.swr : null : null;
    if (Number.isFinite(watts)) cross.peak = Math.max(cross.peak, watts);
    const full = cross.peak ? Front.rangeFor(cross.peak) : 100;
    if (full !== cross.full) drawCrossScale(full);
    const shown = Front.reading({ watts, share: tx?.fraction?.po ?? null, swr, full });
    pointNeedle("cross-fwd", "forward", shown.forward);
    pointNeedle("cross-ref", "reflected", shown.reflected);
    $("cross-meter").classList.toggle("tx", Boolean(tx));
    const number = value => (value < 10 ? value.toFixed(1) : String(Math.round(value)));
    setText($("cross-po"), !tx ? "--" : Number.isFinite(watts) ? `${number(watts)} W` : txMeterText("po", tx, state.meters?.po));
    setText($("cross-back"), tx && shown.reflectedWatts !== null ? `${number(shown.reflectedWatts)} W` : "--");
    setText($("cross-roe"), !tx || swr === null ? "--" : swr === Infinity ? "\u221e" : Number.isFinite(swr) ? swr.toFixed(1) : "--");
    $("cross-roe").dataset.level = !tx || !(swr >= 1) ? "" : swr >= 3 ? "bad" : swr >= 2 ? "warn" : "ok";
  }

  function bandOf(freq) {
    return Object.keys(BANDS).find(key => freq >= BANDS[key].lo && freq <= BANDS[key].hi) || null;
  }

  function loadBand(key) {
    try {
      const saved = JSON.parse(read(localStorage, BAND_KEY + key));
      if (Number.isSafeInteger(saved?.freq) && saved.freq >= BANDS[key].lo && saved.freq <= BANDS[key].hi && typeof saved.mode === "string") return saved;
    } catch { /* fall back to the calling area */ }
    return { freq: BANDS[key].freq, mode: BANDS[key].mode };
  }

  // Remembers where the operator settled in each band (stable for 1.5 s) for the next jump.
  function rememberBand(state) {
    const key = Number.isSafeInteger(state.freq) ? bandOf(state.freq) : null;
    if (!key || !state.mode || state.ptt || state.tune) return;
    const pending = `${key}|${state.freq}|${state.mode}`;
    if (pending === view.bandPending) return;
    view.bandPending = pending;
    clearTimeout(view.bandTimer);
    view.bandTimer = setTimeout(() => write(localStorage, BAND_KEY + key, JSON.stringify({ freq: state.freq, mode: state.mode })), 1500);
  }

  async function jumpToBand(key) {
    if (!Object.hasOwn(BANDS, key) || view.locked) return;
    const target = loadBand(key);
    clearTimeout(view.freqTimer);
    view.freqTarget = null;
    if (view.state?.caps?.setMode !== false && view.state?.mode !== target.mode && !(await run({ cmd: "mode", value: target.mode, passband: 0 }))) return;
    await run({ cmd: "freq", value: target.freq });
  }

  // Mode first: some radios move the frequency a little when the mode changes.
  async function recall(item) {
    clearTimeout(view.freqTimer);
    view.freqTarget = null;
    if (view.state?.caps?.setMode !== false && !(await run({ cmd: "mode", value: item.mode, passband: item.passband || 0 }))) return;
    await run({ cmd: "freq", value: item.freq });
  }

  const validChannel = item => Boolean(item) && Number.isSafeInteger(item.freq) && item.freq >= FREQ_MIN && item.freq <= FREQ_MAX && Object.hasOwn(MODE_BUTTON, item.mode);
  const hereNow = () => {
    const { freq, mode, passband } = view.state || {};
    return validChannel({ freq, mode }) ? { freq, mode, passband: Number.isSafeInteger(passband) ? passband : 0 } : null;
  };

  // Saved channels with a name, as many as needed, also for this radio and in this browser.
  function bindChannels() {
    const key = CHAN_KEY + (radioId || "local"), list = $("chan-list");
    let items = [];
    try { items = JSON.parse(localStorage.getItem(key)) || []; } catch { /* unreadable: start empty */ }
    items = (Array.isArray(items) ? items : []).filter(item => validChannel(item) && typeof item.name === "string").slice(0, CHAN_MAX);
    const save = () => { items.sort((a, b) => a.freq - b.freq); write(localStorage, key, JSON.stringify(items)); show(); };
    const show = () => {
      setText($("chan-count"), String(items.length));
      list.replaceChildren(...items.map(item => {
        const row = document.createElement("li"), tune = document.createElement("button"), remove = document.createElement("button");
        const name = document.createElement("b"), text = document.createElement("span");
        tune.type = remove.type = "button";
        tune.dataset.slot = "";
        tune.translate = false;
        tune.disabled = $("chan-save").disabled;
        name.textContent = item.name;
        text.textContent = `${(item.freq / 1e6).toFixed(4)} ${modeLabel(item.mode)}`;
        tune.append(name, text);
        tune.addEventListener("click", () => recall(item));
        remove.textContent = "Borrar";
        remove.addEventListener("click", () => { items = items.filter(other => other !== item); save(); $("chan-name").focus(); });
        row.append(tune, remove);
        return row;
      }));
    };
    $("chan-form").addEventListener("submit", event => {
      event.preventDefault();
      const name = $("chan-name").value.trim(), here = hereNow();
      if (!name || !here) return;
      if (items.length >= CHAN_MAX) { notify("No caben más canales: borra alguno."); return; }
      items.push({ name, ...here });
      $("chan-name").value = "";
      save();
    });
    show();
  }

  // One-touch memories: frequency, mode and filter, for this radio and in this browser.
  function bindQuickMemories() {
    const holder = $("quick-mem"), store = $("mem-store"), key = MEM_KEY + (radioId || "local");
    let slots = [];
    try { slots = JSON.parse(localStorage.getItem(key)) || []; } catch { /* unreadable: start empty */ }
    slots = Array.from({ length: MEM_SLOTS }, (_, i) => (Array.isArray(slots) && validChannel(slots[i]) ? slots[i] : null));
    const buttons = slots.map((_, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.slot = String(index);
      button.disabled = true;
      button.translate = false;
      const name = document.createElement("b"), text = document.createElement("span");
      name.textContent = `M${index + 1}`;
      button.append(name, text);
      button.addEventListener("click", async () => {
        const item = slots[index];
        if (item && store.getAttribute("aria-pressed") !== "true") {
          await recall(item);
          return;
        }
        const here = hereNow();
        if (!here) return;
        slots[index] = here;
        write(localStorage, key, JSON.stringify(slots));
        setPressed(store, false);
        show();
      });
      holder.append(button);
      return button;
    });
    const show = () => buttons.forEach((button, i) => {
      const item = slots[i];
      button.classList.toggle("empty", !item);
      button.lastChild.textContent = item ? `${(item.freq / 1e6).toFixed(3)} ${modeLabel(item.mode)}` : "+";
      setAttr(button, "aria-label", item ? `M${i + 1}: ${(item.freq / 1e6).toFixed(3)} MHz ${modeLabel(item.mode)}` : `M${i + 1}: +`);
    });
    store.addEventListener("click", () => setPressed(store, store.getAttribute("aria-pressed") !== "true"));
    show();
  }

  // Band and mode at hand on the front: the same buttons of the band card, as two lists.
  function bindFrontPicks() {
    for (const [id, group, key] of [["front-band", "bands", "band"], ["front-mode", "modes", "mode"]]) {
      const select = $(id), all = () => [...document.querySelectorAll(`#${group} button`)], buttons = all();
      select.append(new Option("--", ""), ...buttons.map(button => new Option(key === "band" ? (button.dataset.band === "70" ? "70 cm" : `${button.dataset.band} m`) : button.textContent.trim(), button.dataset[key])));
      select.addEventListener("change", () => { all().find(button => button.dataset[key] === select.value)?.click(); });
    }
  }

  // One button per mode the radio declares (USB, LSB, CW, AM, FM, WFM, D-STAR...); the common ones when it declares none.
  const COMMON_MODES = Object.freeze(["LSB", "USB", "CW", "CWR", "AM", "FM", "RTTY", "DATA"]);
  const buttonLabel = mode => ({ PKTUSB: "DATA-U", PKTLSB: "DATA-L" })[mode] || modeLabel(mode);
  function showRadioModes(modes) {
    const list = modes?.length ? modes : COMMON_MODES, wanted = list.join(" ");
    if ((view.radioModes ??= COMMON_MODES.join(" ")) === wanted) return;
    view.radioModes = wanted;
    $("modes").replaceChildren(...list.map(mode => {
      const button = document.createElement("button");
      button.type = "button"; button.disabled = true; button.textContent = buttonLabel(mode); button.translate = false; button.dataset.mode = mode;
      return button;
    }));
    const [empty] = $("front-mode").options;
    $("front-mode").replaceChildren(...(empty?.value === "" ? [empty] : []), ...list.map(mode => new Option(buttonLabel(mode), mode)));
  }

  function pickMode(button) {
    if (view.locked || view.state?.caps?.setMode === false) return;
    let mode = button.dataset.mode;
    if (mode === "DATA") mode = ["LSB", "PKTLSB"].includes(view.state?.mode) ? "PKTLSB" : "PKTUSB";
    run({ cmd: "mode", value: mode, passband: 0 });
  }

  function pickFilter(button) {
    const widths = FILTERS[FILTER_GROUP[view.state?.mode]];
    if (view.locked || !widths || view.state?.caps?.setMode === false) return;
    run({ cmd: "mode", value: view.state.mode, passband: widths[Number(button.dataset.filter)] });
  }

  const smeterPercent = db => Math.max(0, Math.min(100, Math.round(((db + 54) / 114) * 100)));
  function smeterText(db) {
    if (db === null || db === undefined) return "--";
    if (db >= 0) return db < 1 ? "S9" : `S9+${Math.round(db)}`;
    return `S${Math.max(0, Math.round(9 + db / 6))}`;
  }

  function buildSmeterScale() {
    const scale = $("smeter-scale");
    for (const [text, db] of [["S1", -48], ["3", -36], ["5", -24], ["7", -12], ["9", 0], ["+20", 20], ["+40", 40], ["+60", 60]]) {
      const label = document.createElement("span");
      label.textContent = text;
      label.style.left = `${smeterPercent(db)}%`;
      if (db >= 60) label.style.transform = "translateX(-100%)";
      scale.append(label);
    }
  }

  function latencyLevel(ms) {
    if (ms === null) return { cls: "", text: "Latencia: --" };
    if (ms < 150) return { cls: "lat-low", text: `Latencia: Baja (${ms} ms)` };
    if (ms < 400) return { cls: "lat-mid", text: `Latencia: Media (${ms} ms)` };
    return { cls: "lat-high", text: `Latencia: Alta (${ms} ms)` };
  }

  // Round trip of the heartbeat endpoint; any HTTP answer counts, only a network failure shows "--".
  async function measureLatency() {
    if (!token || document.hidden || view.revoked) return;
    const started = performance.now();
    let ms = null;
    try {
      const reply = await fetch(radioRoute("api/heartbeat"), {
        method: "POST", cache: "no-store", body: "{}", signal: AbortSignal.timeout(LATENCY_TIMEOUT_MS),
        headers: { Authorization: `Bearer ${token}`, "X-Client-Id": clientId, "Content-Type": "application/json" }
      });
      if (reply.status === 502 && (await reply.json().catch(() => null))?.code === "CLIENT_REVOKED") { markRevoked(); return; }
      ms = Math.max(1, Math.round(performance.now() - started));
    } catch { /* link down: the event stream shows it */ }
    showLatency(view.linkUp ? ms : null);
  }

  function showLatency(ms) {
    const level = latencyLevel(ms);
    const pill = $("latency");
    for (const name of ["lat-low", "lat-mid", "lat-high"]) pill.classList.toggle(name, name === level.cls);
    setText(pill, level.text);
  }

  function filterText(passband) {
    if (!Number.isFinite(passband) || passband <= 0) return "--";
    return passband >= 1000 ? `${Number((passband / 1000).toFixed(2))} kHz` : `${passband} Hz`;
  }

  const formatClock = date => [date.getHours(), date.getMinutes(), date.getSeconds()].map(part => String(part).padStart(2, "0")).join(":");

  function renderLog() {
    const list = $("log");
    list.textContent = "";
    if (!view.log.length) {
      const empty = document.createElement("li");
      empty.className = "empty";
      empty.textContent = "Sin eventos todavía.";
      list.append(empty);
      return;
    }
    for (const entry of view.log) {
      const item = document.createElement("li");
      const time = document.createElement("time");
      time.textContent = formatClock(entry.time);
      time.dateTime = entry.time.toISOString();
      time.setAttribute("translate", "no");
      const text = document.createElement("span");
      text.textContent = entry.text;
      item.append(time, text);
      list.append(item);
    }
  }

  function addLog(text) {
    view.log.unshift({ time: new Date(), text });
    view.log.length = Math.min(view.log.length, LOG_MAX);
    renderLog();
  }

  // Session log fed by the SSE state: the first state is only the baseline.
  function trackLog(state) {
    const last = view.last;
    // The radio switches to CW-L by itself during an ATAS tune and restores the mode after it: not an operator change.
    if (state.mode && !state.tune) {
      if (last.mode !== null && state.mode !== last.mode) addLog(`Modo cambiado a ${modeLabel(state.mode)}`);
      last.mode = state.mode;
    }
    if (Number.isSafeInteger(state.freq)) {
      if (last.freq !== null && state.freq !== last.freq) {
        const freq = state.freq;
        clearTimeout(view.freqLogTimer);
        view.freqLogTimer = setTimeout(() => addLog(`Sintonizada ${formatHz(freq)} Hz`), 1000);
      }
      last.freq = state.freq;
    }
    if (state.ptt && !last.ptt) addLog(state.tune ? "Sintonía iniciada" : "TX iniciado");
    if (!state.ptt && last.ptt) addLog(`TX terminado (${last.txSeconds} s)`);
    last.ptt = state.ptt;
    last.txSeconds = state.txSeconds;
  }

  const formatTimer = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  // PO / SWR / ALC while transmitting, as normalized by the agent (remote-meters.cjs). Without a normalized
  // value (older agent) the previous raw rendering is used.
  function txMeterText(key, tx, meter) {
    if (meter?.text) return meter.text;
    const value = tx[key];
    if (value === null || value === undefined) return "--";
    if (key === "po") return tx.source === "raw" ? (tx.powerSetW === null ? "--" : `${tx.powerSetW} W`) : `${Math.round(value)} W`;
    if (key === "swr") return tx.source === "raw" ? `${Math.round(value)}/255` : `${value.toFixed(1)}:1`;
    return `${Math.round((tx.fraction?.alc ?? 0) * 100)} %`;
  }

  function renderTuneResult(state) {
    const { status, card } = view.tune.update(state);
    $("tune-status").hidden = !status;
    if (status) {
      setText($("tune-status-text"), status.text);
      setText($("tune-status-note"), status.note);
    }
    $("tune-result").hidden = !card;
    $("tune-live").hidden = !status && !card;
    if (!card) return;
    $("tune-result").dataset.outcome = card.outcome;
    setText($("tune-result-label"), card.label);
    setText($("tune-result-reason"), card.reason);
    $("tune-result-reason").hidden = !card.reason;
    setText($("tune-result-swr"), card.swr);
    setText($("tune-result-tx"), card.txText);
  }

  function renderExtraMeters(state) {
    const parts = ["comp", "id", "vdd"].filter(key => state.meters?.[key]?.text).map(key => `${key.toUpperCase()} ${state.meters[key].text}`);
    const line = $("tx-extra");
    line.hidden = !state.ptt || !parts.length;
    setText(line, parts.join(" · "));
  }

  function renderTxMeters(state) {
    renderCrossMeter(state);
    const active = Boolean(state.ptt);
    $("rx-meters").hidden = active;
    $("tx-meters").hidden = !active;
    const tx = active ? state.tx : null;
    for (const key of ["po", "swr", "alc"]) {
      const fraction = tx?.fraction?.[key];
      const watts = key === "po" && tx?.source === "hamlib" && Number.isFinite(tx.po) ? Math.min(1, tx.po / Front.rangeFor(Math.max(cross.peak, tx.po))) : null; // Same scale as the needles.
      const percent = Math.round((watts ?? fraction ?? 0) * 100);
      const text = tx ? txMeterText(key, tx, state.meters?.[key]) : "--";
      $(`txm-${key}-fill`).style.width = `${percent}%`;
      setAttr($(`txm-${key}`), "aria-valuenow", String(percent));
      setAttr($(`txm-${key}`), "aria-valuetext", text);
      setText($(`txm-${key}-text`), text);
    }
    const tripped = state.txAlert === "swr";
    $("swr-alert").hidden = !tripped;
    if (tripped && view.last.alert !== "swr") addLog("PTT off: ROE alta");
    view.last.alert = state.txAlert || null;
    renderTuneResult(state);
    renderExtraMeters(state);
    if (state.notice && state.notice.id !== view.noticeId) {
      view.noticeId = state.notice.id;
      if (vox.isArmed()) vox.agentCut();
      notify(state.notice.text);
    }
  }

  function renderSlider(name, state, enabled) {
    const key = LEVEL_KEYS[name];
    const input = $(`lvl-${key}`);
    const value = state.levels?.[key];
    const usable = enabled && value !== null && value !== undefined && Boolean(state.caps?.level?.[name]?.set);
    input.disabled = !usable;
    showExtra(key, Boolean(state.caps?.level?.[name]?.set));
    const range = state.caps?.level?.[name]?.range;
    if (range) for (const [index, side] of ["min", "max", "step"].entries()) setAttr(input, side, String(range[index]));
    if (value === null || value === undefined) { setText($(`out-${key}`), "--"); return; }
    if (Date.now() >= (view.sliderHold[name] || 0) && document.activeElement !== input) {
      input.value = String(HERTZ_LEVELS.includes(name) ? value : Math.round(value * 100));
      setText($(`out-${key}`), levelText(name, Number(input.value)));
    }
  }

  // Twin PBT is centred at half its travel: shown as a shift to either side.
  function levelText(name, value) {
    if (HERTZ_LEVELS.includes(name)) return `${name === "IF" && value > 0 ? "+" : ""}${value} Hz`;
    if (name.startsWith("PBT")) return `${value > 50 ? "+" : ""}${(value - 50) * 2} %`;
    return `${value} %`;
  }

  // A control the radio does not have is not shown, neither its slider nor its knob.
  function showExtra(key, shown) {
    const row = document.querySelector(`[data-extra="${key}"]`);
    if (!row) return;
    row.hidden = !shown;
    document.querySelector(`[data-knob-for="lvl-${key}"]`).parentElement.hidden = !shown;
  }

  function renderWidth(state, ready) {
    const input = $("lvl-width");
    const range = WIDTHS[FILTER_GROUP[state.mode]];
    const known = Number.isFinite(state.passband) && state.passband > 0;
    showExtra("width", Boolean(range && known && state.caps?.setMode !== false));
    input.disabled = !(ready && range && known);
    if (range && known && Date.now() >= (view.sliderHold.width || 0) && document.activeElement !== input) {
      const [min, max, step] = range;
      for (const [side, value] of [["min", Math.min(min, state.passband)], ["max", Math.max(max, state.passband)], ["step", step]]) setAttr(input, side, String(value));
      input.value = String(state.passband);
      setText($("out-width"), filterText(state.passband));
    }
    const { levels = {} } = state;
    const twin = [levels.pbtin, levels.pbtout].map(value => (Number.isFinite(value) ? (value - 0.5) * state.passband : 0));
    setAttr($("dsp-path"), "d", known ? Front.filterPath({
      cw: ["cw", "rtty"].includes(FILTER_GROUP[state.mode]), width: state.passband, shift: levels.shift ?? 0, twin, notch: state.funcs?.mn ? levels.notch : null
    }) : "");
  }

  const RX_FILTERS = Object.freeze([["ANF", "anf"], ["MN", "mn"], ["APF", "apf"]]);
  const VFO_OPS = Object.freeze([["btn-vfo-copy", "CPY"], ["btn-vfo-swap", "XCHG"]]);
  const SUB_CONTROLS = Object.freeze({ af: "cat-AG1", squelch: "cat-SQ1" });

  // Main/Sub radios name their two sides that way on the front panel.
  function renderVfo(state, free) {
    const { vfo, split, func } = state.caps || {};
    const idle = free && !state.ptt;
    $("btn-sat").hidden = !func?.SATMODE?.set;
    $("btn-sat").disabled = !idle || typeof state.funcs?.sat !== "boolean";
    setPressed($("btn-sat"), Boolean(state.funcs?.sat));
    $("split-tx").hidden = !state.split;
    setText($("tx-freq"), Number.isSafeInteger(state.txFreq) ? `${formatHz(state.txFreq)} Hz` : "--");
    $("tx-freq-set").hidden = !(split?.freq && split.setFreq);
    $("btn-tx-freq").disabled = !idle;
    for (const [id, op] of VFO_OPS) {
      $(id).hidden = !state.caps?.vfoOps?.includes(op);
      $(id).disabled = !idle;
    }
    for (const [id, names, label] of [["btn-vfo-a", ["VFOA", "Main"], vfo?.sides ? "MAIN" : "VFO A"], ["btn-vfo-b", ["VFOB", "Sub"], vfo?.sides ? "SUB" : "VFO B"]]) {
      const button = $(id);
      button.hidden = !vfo?.set;
      button.disabled = !idle;
      setText(button, label);
      setPressed(button, names.includes(state.vfo));
    }
    const sides = vfo?.sides, onB = ["VFOB", "Sub"].includes(state.vfo);
    setText($("tag-a"), sides ? (onB ? "SUB" : "MAIN") : onB ? "VFO B" : "VFO A");
    setText($("tag-mode"), state.mode ? `${modeLabel(state.mode)} · ${filterText(state.passband)}` : "--");
    setText($("tag-b"), sides || state.sub ? (onB ? "MAIN" : "SUB") : onB ? "VFO A" : "VFO B");
    const other = state.split ? state.txFreq : state.sub?.freq ?? state.otherFreq;
    if (!view.txTarget) setText($("freq-b"), Number.isSafeInteger(other) ? formatHz(other) : "--");
    setText($("note-b"), state.split ? "Transmite aquí" : state.sub ? "Escuchando" : Number.isSafeInteger(other) ? "En espera" : "SPLIT apagado");
    $("front-b").classList.toggle("on", Boolean(state.split || state.sub));
    const dialB = idle && Boolean(state.split && split?.freq && split.setFreq && Number.isSafeInteger(state.txFreq));
    $("tuner-b").classList.toggle("locked", !dialB);
    setAttr($("tuner-b"), "aria-disabled", String(!dialB));
    if (Number.isSafeInteger(state.txFreq)) setAttr($("tuner-b"), "aria-valuenow", String(state.txFreq));
    setAttr($("tuner-b"), "aria-valuetext", Number.isSafeInteger(state.txFreq) ? `${formatHz(state.txFreq)} Hz` : "--");
    setText($("dial-b-note"), dialB ? "Dial VFO B: frecuencia de emisión" : split?.freq && split.setFreq ? "Dial VFO B: activa SPLIT o SAT para usarlo." : "Esta radio no deja mover el VFO B a distancia.");
    $("btn-split").hidden = !split?.set;
    $("btn-split").disabled = !idle;
    setPressed($("btn-split"), Boolean(state.split && !state.funcs?.sat));
  }

  function renderDual(state, free) {
    $("dual").hidden = !state.caps?.func?.DUAL_WATCH?.set;
    setPressed($("btn-dual"), Boolean(state.funcs?.dual));
    $("btn-dual").disabled = !free || state.ptt || typeof state.funcs?.dual !== "boolean";
    const { sub } = state;
    $("dual-sub").hidden = !sub;
    if (!sub) return;
    setText($("sub-freq"), Number.isSafeInteger(sub.freq) ? `${formatHz(sub.freq)} Hz` : "--");
    setText($("sub-mode"), sub.mode || "--");
    const text = sub.smeter?.text ?? "--";
    const percent = Math.round((sub.smeter?.fraction ?? 0) * 100);
    setText($("sub-smeter"), text);
    $("sub-meter-fill").style.width = `${percent}%`;
    setAttr($("sub-meter"), "aria-valuenow", String(percent));
    setAttr($("sub-meter"), "aria-valuetext", text);
    for (const key of Object.keys(SUB_CONTROLS)) {
      const input = $(`sub-${key}`);
      const known = Number.isInteger(sub[key]);
      input.disabled = !free || state.ptt || !known;
      if (known && Date.now() < (view.sliderHold[`sub-${key}`] || 0)) continue;
      if (known) input.value = String(sub[key]);
      setText($(`out-sub-${key}`), known ? `${Math.round(sub[key] / 2.55)} %` : "--");
    }
  }

  // Which controls are usable right now: link, other operator, TX and the lock all matter.
  function refreshControls() {
    const state = view.state;
    const online = view.linkUp && Boolean(state?.connected);
    const other = state?.operator === "other";
    const free = online && !other && state?.controlAllowed !== false;
    const tuning = free && !view.locked && !view.ptt && !state.ptt;
    const txOff = state?.txEnabled === false;
    $("ptt").disabled = !free || view.locked || txOff;
    $("freq").classList.toggle("locked", view.locked);
    $("tuner").classList.toggle("locked", view.locked || !tuning);
    for (const button of document.querySelectorAll("#bands button, #step-up, #step-down")) button.disabled = !tuning;
    const modeReady = tuning && state?.caps?.setMode !== false;
    for (const button of document.querySelectorAll("#modes button")) button.disabled = !modeReady;
    $("front-band").disabled = !tuning;
    $("front-mode").disabled = !modeReady;
    const widths = FILTERS[FILTER_GROUP[state?.mode]];
    for (const button of document.querySelectorAll("#filters button")) button.disabled = !modeReady || !widths;
    const levels = state?.levels || {};
    const caps = state?.caps || { level: {}, func: {} };
    for (const name of Object.keys(LEVEL_KEYS)) renderSlider(name, state || {}, free);
    const settable = (kind, name) => Boolean(caps[kind]?.[name]?.set);
    const stepsReady = (name, key) => free && settable("level", name) && levels[key] !== null && levels[key] !== undefined &&
      (levels[key] > 0 || Boolean(caps.level[name]?.values?.length));
    $("btn-preamp").disabled = !stepsReady("PREAMP", "preamp");
    $("btn-att").disabled = !stepsReady("ATT", "att");
    $("btn-agc").disabled = !(free && settable("level", "AGC") && levels.agc !== null && levels.agc !== undefined);
    const funcReady = (name, key) => free && settable("func", name) && state.funcs?.[key] !== null && state.funcs?.[key] !== undefined;
    renderWidth(state || {}, modeReady);
    showKnobs();
    for (const button of document.querySelectorAll("#quick-mem [data-slot], #chan-list [data-slot], #chan-save")) button.disabled = !tuning;
    renderVfo(state || {}, free && !view.locked);
    renderDual(state || {}, free);
    $("btn-nb").disabled = !funcReady("NB", "nb");
    $("btn-nr").disabled = !funcReady("NR", "nr");
    for (const [name, key] of RX_FILTERS) {
      $(`btn-${key}`).hidden = !settable("func", name);
      $(`btn-${key}`).disabled = !funcReady(name, key);
    }
    $("btn-atu").disabled = !funcReady("TUNER", "tuner");
    $("btn-tune").disabled = !(tuning && caps.tune) || view.tuneBusy || txOff;
    const cwReady = free && !txOff && Boolean(state?.cw?.enabled) && !view.locked && !state.ptt && !state.tune;
    setText($("cw-status"), !state?.cw?.enabled ? "CW remoto: desactivado en el agente" : state.cw.active ? "CW remoto: transmitiendo" : "CW remoto: listo");
    $("cw-send").disabled = !cwReady || Boolean(state.cw.active);
    for (const button of document.querySelectorAll("#cw-memories button")) button.disabled = !cwReady || Boolean(state.cw.active);
    // Presentation only: say why the send actions are off, and keep the stop button calm until CW is being sent.
    const cwActive = Boolean(state?.cw?.enabled && state.cw.active);
    const cwReason = txOff ? "Motivo: la TX está desactivada en la estación."
      : !state?.cw?.enabled ? "Motivo: el CW remoto está desactivado en el agente."
      : cwActive ? "Motivo: ya se está enviando CW. Usa Parar CW."
        : view.locked ? "Motivo: el panel está bloqueado."
          : state.ptt || state.tune ? "Motivo: la radio está transmitiendo o sintonizando."
            : !free ? "Motivo: sin conexión con la radio o con el control de otro operador." : "";
    setText($("cw-reason"), cwReason);
    $("cw-reason").hidden = !cwReason;
    setAttr($("cw-stop"), "data-idle", String(!cwActive));
  }

  // Compact sticky summary: same state as the rig card, shown only while that card is out of view.
  function renderSummary(state) {
    const tx = Boolean(state.ptt);
    setText($("sum-trx"), tx ? "TX" : "RX");
    $("sticky-summary").classList.toggle("tx", tx);
    setText($("sum-freq"), Number.isSafeInteger(state.freq) ? formatHz(state.freq) : "--");
    setText($("sum-mode"), state.mode ? modeLabel(state.mode) : "--");
    setText($("sum-smeter"), smeterText(state.smeter));
  }

  function updateSummaryVisibility() {
    const rig = $("rig");
    const bar = document.querySelector(".topbar");
    $("sticky-summary").hidden = !(rig.getBoundingClientRect().bottom <= bar.offsetHeight);
  }

  function bindSummary() {
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; updateSummaryVisibility(); });
    };
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    updateSummaryVisibility();
  }

  function bindTopbarMenu() {
    const bar = document.querySelector(".topbar");
    const button = $("topbar-menu");
    const setOpen = open => {
      bar.dataset.menu = open ? "open" : "closed";
      button.setAttribute("aria-expanded", String(open));
    };
    button.addEventListener("click", () => setOpen(button.getAttribute("aria-expanded") !== "true"));
    document.addEventListener("keydown", event => { if (event.key === "Escape") setOpen(false); });
    document.addEventListener("click", event => { if (!bar.contains(event.target)) setOpen(false); });
  }

  function renderRelay(relay) {
    const pill = $("relay");
    const configured = Boolean(relay?.configured);
    setText(pill, !configured ? "Rel\u00e9: no configurado" : relay.connected ? "Rel\u00e9: conectado" : "Rel\u00e9: desconectado");
    pill.classList.toggle("on", configured && Boolean(relay.connected));
  }

  // The panel only appears when the agent reports accessories; operate stays disabled without a sourced driver and explicit opt-in.
  function renderAccessories(accessories) {
    $("accessories").hidden = !accessories;
    if (!accessories) return;
    const amp = accessories.amplifier;
    setText($("amp-state"), !amp.supported ? "Amplificador: pendiente de fuente"
      : amp.state === "operate" ? "Amplificador: OPERATE" : amp.state === "fault" ? "Amplificador: FALLO" : "Amplificador: STANDBY");
    const tuner = accessories.tuner;
    setText($("tuner-state"), !tuner.supported ? "Acoplador: pendiente de fuente"
      : tuner.tuning ? "Acoplador: sintonizando" : "Acoplador: en reposo");
    setPressed($("btn-amp-operate"), amp.state === "operate");
    $("btn-amp-operate").disabled = !amp.supported || !amp.operateAllowed || amp.state === "operate" ||
      Boolean(view.state?.ptt || view.state?.tune || tuner.tuning) || view.locked === true;
  }

  // True only while the event stream is live and the agent is connected to the radio.
  const radioKnown = () => view.linkUp && Boolean(view.state?.connected);

  // Without both links nobody knows if the radio is in RX or TX: show that, and mark what is left as old.
  function renderTrust() {
    const known = radioKnown();
    $("rig").classList.toggle("unknown", !known);
    $("sticky-summary").classList.toggle("unknown", !known);
    $("stale-note").hidden = known || !view.seenAt;
    if (known) return;
    if (view.seenAt) {
      setText($("stale-time"), formatClock(view.seenAt));
      setAttr($("stale-time"), "datetime", view.seenAt.toISOString());
    }
    setText($("rig-trx"), "Estado desconocido");
    setText($("sum-trx"), "Sin datos");
    $("rig-trx").classList.remove("tx");
    $("sticky-summary").classList.remove("tx");
    setText($("operator"), "Control sin confirmar");
    $("smeter-fill").style.width = "100%";
    setAttr($("smeter"), "aria-valuenow", "0");
    setAttr($("smeter"), "aria-valuetext", "--");
    setText($("smeter-text"), "--");
    setText($("sum-smeter"), "--");
    $("tx-meters").hidden = true;
    $("rx-meters").hidden = false;
    renderCrossMeter(null);
  }

  // Shown once per transition: only the render where txEnabled turns false while this console is keyed.
  function noteTxWithdrawn(state) {
    const keyed = Boolean(view.wantPtt || view.ptt || view.state?.ptt);
    if (!keyed || view.state?.txEnabled === false || state.txEnabled !== false) return;
    notify(typeof state.txReason === "string" && state.txReason ? state.txReason : "La estación ha desactivado la transmisión.");
  }

  // live: this state came through the event stream. The answer to a command does not prove that stream works.
  function render(state, live = false) {
    clearHeldNotice(state, live);
    noteTxWithdrawn(state);
    view.state = state;
    if (live) view.linkUp = true;
    if (radioKnown()) view.seenAt = new Date();
    const status = $("status");
    if (view.linkUp) setText(status, state.connected ? "Radio conectada" : "Radio sin conexión");
    status.classList.toggle("on", radioKnown());
    renderRelay(state.relay);
    if (Date.now() >= view.freqLockUntil && !view.editing) showFrequency(state.freq);
    const known = Number.isSafeInteger(state.freq);
    $("tuner").setAttribute("aria-valuenow", String(known ? state.freq : FREQ_MIN));
    $("tuner").setAttribute("aria-valuetext", known ? `${formatHz(state.freq)} Hz` : "--");

    const model = state.caps?.model || "Radio";
    setText($("rig-model"), state.firmware ? `${model} · ${state.firmware}` : model);
    const tuning = Boolean(state.tune);
    setText($("rig-mode"), state.mode ? `${modeLabel(state.mode)} \u00b7 ${filterText(state.passband)}` : "-- \u00b7 --");
    $("rig-tune").hidden = !tuning;
    setText($("rig-trx"), state.ptt ? "TX" : "RX");
    $("rig-trx").classList.toggle("tx", Boolean(state.ptt));
    voxSync(state);
    setText($("operator"), state.operator === "me" ? "Tienes el control" : state.operator === "other" ? "Otro operador tiene el control" : "Sin operador");

    showRadioModes(state.caps?.modes);
    const modeButton = tuning ? null : state.caps?.modes?.includes(state.mode) ? state.mode : MODE_BUTTON[state.mode];
    for (const button of document.querySelectorAll("#modes button")) setPressed(button, button.dataset.mode === modeButton);
    if (document.activeElement !== $("front-mode")) $("front-mode").value = modeButton || "";
    const widths = FILTERS[FILTER_GROUP[state.mode]];
    document.querySelectorAll("#filters button").forEach((button, index) => {
      setPressed(button, Boolean(widths) && widths[index] === state.passband);
      button.title = widths ? `${widths[index]} Hz` : "";
    });
    const band = known ? bandOf(state.freq) : null;
    for (const button of document.querySelectorAll("#bands button")) setPressed(button, button.dataset.band === band);
    if (document.activeElement !== $("front-band")) $("front-band").value = band || "";

    const meter = $("smeter");
    const hasSignal = state.smeter !== null && state.smeter !== undefined;
    $("smeter-fill").style.width = `${hasSignal ? 100 - smeterPercent(state.smeter) : 100}%`;
    meter.setAttribute("aria-valuenow", String(hasSignal ? Math.max(0, Math.min(114, Math.round(state.smeter + 54))) : 0));
    meter.setAttribute("aria-valuetext", smeterText(state.smeter));
    setText($("smeter-text"), smeterText(state.smeter));
    renderSummary(state);
    renderTxMeters(state);

    const agc = state.levels?.agc;
    const agcStep = AGC_CYCLE.find(item => item.value === agc);
    setText($("btn-agc"), agcStep ? `AGC ${agcStep.text}` : agc ? `AGC ${AGC_NAMES[agc] || agc}` : "AGC");
    setAttr($("btn-agc"), "aria-label", agcStep ? agcStep.label : agc ? "AGC activo" : "AGC apagado");
    setPressed($("btn-agc"), Boolean(agc));
    setPressed($("btn-preamp"), Boolean(state.levels?.preamp));
    setPressed($("btn-att"), Boolean(state.levels?.att));
    setPressed($("btn-nb"), Boolean(state.funcs?.nb));
    setPressed($("btn-nr"), Boolean(state.funcs?.nr));
    for (const [, key] of RX_FILTERS) setPressed($(`btn-${key}`), Boolean(state.funcs?.[key]));
    setPressed($("btn-atu"), Boolean(state.funcs?.tuner));
    renderAccessories(state.accessories);

    trackLog(state);
    rememberBand(state);
    if (!state.ptt && view.ptt && !view.wantPtt) view.ptt = false;
    updatePttUi();
    refreshControls();
    renderTrust();
  }

  function startTuneBeat() {
    if (view.tuneBeat) return;
    const body = beatBody();
    view.tuneBeat = setInterval(() => { api("api/heartbeat", { method: "POST", body }).catch(() => {}); }, 250);
  }

  function stopTuneBeat() {
    clearInterval(view.tuneBeat);
    view.tuneBeat = null;
  }

  function updatePttUi() {
    const button = $("ptt");
    const tuning = Boolean(view.state?.tune);
    const known = radioKnown();
    const tx = view.ptt || (known && Boolean(view.state.ptt));
    setPressed(button, tx);
    button.classList.toggle("tx", tx);
    setText($("ptt-label"), !known ? "Sin datos de la radio" : tuning ? "Sintonizando..." : tx ? "Transmitiendo..."
      : view.state?.txEnabled === false ? (typeof view.state.txReason === "string" && view.state.txReason ? view.state.txReason : "Solo recepción: TX desactivada") : "Mantener para hablar");
    $("tune-stop").hidden = !tuning;
    if (known && tuning && view.state.operator === "me") startTuneBeat();
    else if (!tuning && !view.tuneBusy) stopTuneBeat();
    const timer = $("tx-timer");
    timer.hidden = !tx;
    if (tx) setText(timer, formatTimer(view.state?.txSeconds || 0));
  }

  function setPttUi(on) {
    view.ptt = on;
    updatePttUi();
    if (view.state) refreshControls();
  }

  // Returns true when the line is keyed. `viaVox` marks the request VOX makes through this very same path.
  async function pttDown(viaVox) {
    // The PTT button pre-empts VOX: it disarms it and releases the line; that press is then consumed.
    if (viaVox !== true && vox.isArmed() && vox.buttonPressed()) return false;
    if (view.wantPtt || $("ptt").disabled || view.locked) return false;
    view.wantPtt = true;
    try {
      nextPress();
      const voice = txAllowed() && audio.txSupported;
      if (voice) {
        audioNote("Permitir micrófono");
        try { await ensureMic(); } catch (error) {
          view.wantPtt = false;
          audioNote(error?.name === "NotFoundError" ? "No se ha encontrado ningún micrófono." : "Para transmitir en voz hace falta un micrófono: permite el acceso al micrófono en el navegador.");
          return false;
        }
        audioNote("");
        if (!view.wantPtt) return false;
      }
      const body = keyed({ cmd: "ptt", value: true });
      if (voice && windowKeying && Core.voiceTx(audio.hello, windowKeying)) body.voice = true;
      await command(body);
      if (!view.wantPtt) { pttSendOff(); return false; }
      view.voicePtt = body.voice === true;
      setPttUi(true);
      startTx();
      notify("");
      clearInterval(view.heartbeat);
      const beat = beatBody();
      view.heartbeat = setInterval(() => {
        api("api/heartbeat", { method: "POST", body: beat }).catch(() => {});
      }, 250);
      return true;
    } catch (error) {
      view.wantPtt = false;
      notify(error.message);
      return false;
    }
  }

  function pttSendOff() {
    clearInterval(view.heartbeat);
    view.heartbeat = null;
    fetch(radioRoute("api/cmd"), {
      method: "POST", keepalive: true,
      headers: { Authorization: `Bearer ${token}`, "X-Client-Id": clientId, "Content-Type": "application/json" },
      body: JSON.stringify(keyed({ cmd: "ptt", value: false }))
    }).catch(() => {});
  }

  function pttUp() {
    if (!view.wantPtt && !view.ptt) return;
    // Any release that VOX did not ask for (blur, hidden page, link loss...) also disarms it.
    if (!view.voxRelease && (vox.isKeyed() || vox.isPending())) { vox.disarm("release"); return; }
    view.wantPtt = false;
    view.voicePtt = false;
    setPttUi(false);
    stopTx(false);
    pttSendOff();
  }

  function bindPtt() {
    const button = $("ptt");
    button.addEventListener("pointerdown", event => {
      event.preventDefault();
      button.setPointerCapture?.(event.pointerId);
      pttDown();
    });
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) button.addEventListener(name, pttUp);
    button.addEventListener("contextmenu", event => event.preventDefault());
    button.addEventListener("keydown", event => {
      if (event.code === "Space" && !event.repeat) { event.preventDefault(); pttDown(); }
    });
    button.addEventListener("keyup", event => { if (event.code === "Space") pttUp(); });
    button.addEventListener("blur", pttUp);
    document.addEventListener("visibilitychange", () => { if (document.hidden) pttUp(); });
    addEventListener("pagehide", pttUp);
    addEventListener("blur", pttUp);
    // Dispatched by the Android shell before it freezes the WebView (background / screen lock).
    addEventListener("radicodex-release", pttUp);
  }

  if (typeof navigator !== "undefined" && navigator.serviceWorker && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});

  // The shack talks to the radio through rigctld, which does not expose scope frames, so the native scope is
  // "pendiente de fuente" here; every radio with an audio path gets the audio-passband waterfall instead.
  const NATIVE_PENDING = "Escala nativa de la radio: pendiente de fuente. Activa el audio para ver la cascada de la banda de paso.";
  const SPECTRUM_TEXT = Object.freeze({
    civ: NATIVE_PENDING,
    smartsdr: NATIVE_PENDING,
    sdr: NATIVE_PENDING,
    audio: "Activa el audio para ver el espectro de la banda de paso.",
    none: "Activa el audio para ver el espectro de la banda de paso."
  });

  function showSpectrumPlaceholder(scope, rxAvailable) {
    audio.scope = scope;
    $("spectrum-audio").disabled = rxAvailable === false;
    setText($("spectrum-note"), rxAvailable === false ? "La radio seleccionada no tiene audio RX configurado." :
      SPECTRUM_TEXT[scope] || SPECTRUM_TEXT.none);
    updateScopeVisibility();
  }

  // ---- Remote audio (RX playback, TX capture, audio-passband waterfall) ----
  const Core = window.RemoteAudioCore;
  const audio = {
    on: false, ctx: null, ws: null, decoder: null, node: null, gain: null, analyser: null, hello: null, scope: "",
    txSupported: false, encoder: null, mic: null, txSeq: 0, txActive: false, micBuffer: new Float32Array(960), micFill: 0,
    micTimestamp: 0, micMeterAt: 0, micGain: MIC_GAIN_DEFAULT / 100, rxSeq: 0, raf: 0, lastDraw: 0, bins: null, fallRow: null, starting: false
  };
  const audioNote = text => {
    setText($("audio-note"), text || "");
    $("audio-panel").hidden = !audio.on && !text;
  };
  const setMeter = (name, percent) => {
    $(`${name}-meter-fill`).style.width = `${percent}%`;
    $(name === "rx" ? "rx-meter" : "mic-meter").setAttribute("aria-valuenow", String(percent));
  };

  function updateAudioButton() {
    const button = $("audio");
    setPressed(button, audio.on);
    const label = audio.on ? "Detener audio de la radio" : "Activar audio de la radio";
    setAttr(button, "aria-label", label);
    setAttr(button, "title", label);
  }

  function updateScopeVisibility() {
    const show = rfScopeReady || (audio.on && Boolean(audio.hello?.rx));
    $("scope").hidden = !show;
    $("spectrum-note").hidden = show;
    // Without audio the card collapses to one short row with its action.
    $("spectrum").classList.toggle("collapsed", !show);
    $("spectrum-audio").hidden = audio.on;
    $("scope-rf-marker").hidden = !rfScopeReady;
    setAttr($("scope-line"), "aria-label", rfScopeReady ? "Espectro de radiofrecuencia" : "Espectro de audio de la banda de paso");
    setAttr($("scope-fall"), "aria-label", rfScopeReady ? "Cascada de radiofrecuencia" : "Cascada de audio de la banda de paso, toca para sintonizar en BLU");
    for (const box of document.querySelectorAll(".fall-box")) setAttr(box, "data-live", String(show));
    if (show && !rfScopeReady) startScope(); else stopScope();
  }

  // The same waterfall on the set's front and beside the digital modes.
  function copyFall() {
    if (scopeView.paused) return;
    for (const canvas of document.querySelectorAll(".fall-copy")) canvas.getContext("2d").drawImage($("scope-fall"), 0, 0, canvas.width, canvas.height);
    const line = $("front-line"), context = line.getContext("2d"), { rf, startHz, endHz } = scopeView.frame || {};
    context.drawImage($("scope-line"), 0, 0, line.width, line.height);
    const { freq, mode, passband } = view.state || {};
    if (!rf || !(freq > startHz && freq < endHz)) return;
    // What the filter lets through, at its place on the frequency scale.
    const at = hz => (hz - startHz) / (endHz - startHz) * line.width, width = passband > 0 ? passband : 0;
    const low = /LSB/.test(mode) ? freq - width : /USB/.test(mode) ? freq : freq - width / 2;
    context.fillStyle = "rgba(127,200,255,.25)";
    context.fillRect(at(low), 0, Math.max(1, at(low + width) - at(low)), line.height);
    context.fillStyle = "#FF6B5E";
    context.fillRect(Math.round(at(freq)) - 1, 0, 2, line.height);
  }

  function clearRfScope() {
    if (!rfScopeReady) return;
    rfScopeReady = false;
    scopeView.frame = null;
    scopeView.markerHz = null;
    scopeView.renderer?.clear();
    setText($("scope-rf-marker"), RF_MARKER_HINT);
  }

  async function pollRfSpectrum(source) {
    const native = source === "smartsdr";
    const label = native ? "SmartSDR" : "SDRangel";
    try {
      if (document.hidden || scopeView.paused) return;
      const { frame } = await api("api/spectrum");
      if (!frame) {
        clearRfScope();
        updateScopeVisibility();
        setText($("spectrum-note"), `Esperando espectro RF de ${label}.`);
        return;
      }
      const line = $("scope-line");
      scopeView.renderer ||= Spectrum.createRenderer(line, $("scope-fall"));
      scopeView.lut ||= Spectrum.colorLut(scopeView.map);
      const axis = { startHz: frame.startHz, endHz: frame.endHz, rf: true };
      const previous = scopeView.frame;
      if (!previous?.rf || previous.startHz !== axis.startHz || previous.endHz !== axis.endHz) {
        scopeView.renderer.clear();
      }
      scopeView.frame = axis;
      rfScopeReady = true;
      updateScopeVisibility();
      scopeView.renderer.draw({
        columnsDb: Spectrum.resampleRow(frame.levels, 1, frame.levels.length, line.width),
        floorDb: scopeView.floorDb, ceilDb: scopeView.ceilDb,
        axis, lut: scopeView.lut, holdPeak: scopeView.holdPeak, markerHz: scopeView.markerHz,
        relativeScale: native, smoothTrace: scopeView.smoothTrace
      });
      copyFall();
      setText($("scope-axis"), native ? "SmartSDR · Espectro RF con escala relativa" : "SDRangel · Espectro RF");
    } catch {
      clearRfScope();
      updateScopeVisibility();
      setText($("spectrum-note"), `Espectro RF de ${label} no disponible.`);
    } finally {
      setTimeout(() => pollRfSpectrum(source), 250);
    }
  }

  function startScope() {
    if (audio.raf || document.hidden) return;
    audio.raf = requestAnimationFrame(drawScope);
  }

  function stopScope() {
    cancelAnimationFrame(audio.raf);
    audio.raf = 0;
  }

  const Spectrum = window.SpectrumCore;
  const RF_MARKER_HINT = "Selecciona un punto de la gráfica RF para marcar su frecuencia.";
  let rfScopeReady = false;
  const scopeView = { paused: false, holdPeak: false, smoothTrace: false, map: "heat", lut: null, renderer: null, floorDb: -100, ceilDb: -20, spanHz: 0, frame: null, markerHz: null };

  // Bounded display: one row every 40 ms (25 fps) at the fixed canvas size; paused keeps the last picture.
  function drawScope(now) {
    audio.raf = 0;
    if (!audio.on || document.hidden || $("scope").hidden) return;
    audio.raf = requestAnimationFrame(drawScope);
    if (scopeView.paused || now - audio.lastDraw < 40 || !audio.analyser) return;
    audio.lastDraw = now;
    const analyser = audio.analyser;
    if (!audio.bins || audio.bins.length !== analyser.frequencyBinCount) audio.bins = new Float32Array(analyser.frequencyBinCount);
    analyser.getFloatFrequencyData(audio.bins);
    const passband = Core.passbandHz(view.state?.mode);
    const span = scopeView.spanHz ? Math.min(scopeView.spanHz, passband) : passband;
    const binHz = analyser.context.sampleRate / analyser.fftSize;
    const line = $("scope-line");
    scopeView.renderer ||= Spectrum.createRenderer(line, $("scope-fall"));
    scopeView.lut ||= Spectrum.colorLut(scopeView.map);
    scopeView.renderer.draw({
      columnsDb: Spectrum.resampleRow(audio.bins, binHz, span, line.width),
      floorDb: scopeView.floorDb, ceilDb: scopeView.ceilDb, axis: { startHz: 0, endHz: span, rf: false }, lut: scopeView.lut, holdPeak: scopeView.holdPeak, smoothTrace: scopeView.smoothTrace
    });
    scopeView.frame = { spanHz: span };
    const freq = view.state?.freq;
    copyFall();
    setText($("scope-axis"), `${Number.isFinite(freq) ? Core.formatKhz(freq) : "--"} | 0 - ${span} Hz | ${scopeView.floorDb}..${scopeView.ceilDb} dB`);
  }

  // RF can belong to a separate receiver or use a transverter. A marker only measures the displayed frequency.
  function bindScopeControls() {
    $("scope-span").addEventListener("change", event => {
      scopeView.spanHz = Number(event.target.value);
    });
    $("scope-peak").addEventListener("click", () => {
      scopeView.holdPeak = !scopeView.holdPeak;
      scopeView.renderer?.resetPeak();
      setPressed($("scope-peak"), scopeView.holdPeak);
    });
    $("scope-pause").addEventListener("click", () => {
      scopeView.paused = !scopeView.paused;
      setPressed($("scope-pause"), scopeView.paused);
    });
    $("scope-smooth").addEventListener("click", () => {
      scopeView.smoothTrace = !scopeView.smoothTrace;
      setPressed($("scope-smooth"), scopeView.smoothTrace);
    });
    $("scope-map").addEventListener("change", event => {
      scopeView.map = Spectrum.COLOR_MAPS.includes(event.target.value) ? event.target.value : "heat";
      scopeView.lut = null;
    });
    const range = (id, key) => $(id).addEventListener("input", event => {
      const value = Number(event.target.value);
      if (Number.isFinite(value)) scopeView[key] = value;
      if (scopeView.ceilDb - scopeView.floorDb < 10) scopeView[key === "floorDb" ? "floorDb" : "ceilDb"] = key === "floorDb" ? scopeView.ceilDb - 10 : scopeView.floorDb + 10;
    });
    range("scope-floor", "floorDb");
    range("scope-ceil", "ceilDb");
    const fall = $("scope-fall");
    const line = $("scope-line");
    const click = event => {
      const state = view.state;
      const frame = scopeView.frame;
      if (!frame) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (!rect.width) return;
      const fraction = (event.clientX - rect.left) / rect.width;
      if (frame.rf) {
        if (scopeView.paused) return;
        const hz = Spectrum.tuneFromScopeClick({ ...frame, fraction });
        if (hz === null) return;
        scopeView.markerHz = hz;
        setText($("scope-rf-marker"), `Marcador RF · ${(hz / 1e6).toFixed(6)} MHz`);
        return;
      }
      if (!state || !Number.isFinite(state.freq)) return;
      const clickHz = fraction * frame.spanHz;
      const next = Spectrum.tuneFromAudioClick({ mode: state.mode, dialHz: view.freqTarget ?? state.freq, clickHz, targetHz: frame.spanHz / 2 });
      if (next !== null) setFrequency(next);
    };
    fall.addEventListener("click", click);
    for (const canvas of [fall, $("front-fall")]) canvas.addEventListener("wheel", event => {
      if (!event.deltaY || $("step-up").disabled) return; // Without control the page scrolls as usual.
      event.preventDefault();
      changeFreq(event.deltaY < 0 ? stepSize() : -stepSize());
    }, { passive: false });
    $("front-fall").addEventListener("click", click);
    // On the digital tab it picks the audio frequency to answer on; it never moves the radio.
    $("ftx-fall").addEventListener("click", event => {
      const box = event.currentTarget.getBoundingClientRect(), span = scopeView.frame?.rf ? null : scopeView.frame?.spanHz;
      if (span && box.width) $("ftx-tx-hz").value = String(Math.round(Math.max(200, Math.min(3000, (event.clientX - box.left) / box.width * span))));
    });
    for (const button of document.querySelectorAll(".fall-start")) button.addEventListener("click", () => { if (!audio.on) startAudio(); });
    line.addEventListener("click", click);
  }

  function audioSocketUrl() {
    const url = new URL(radioRoute("api/audio"), location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return url.href;
  }

  function onRxPacket(data) {
    const frame = Core.parseFrame(data);
    if (!frame || frame.type !== Core.TYPE_RX || !audio.decoder || audio.decoder.state !== "configured") return;
    try {
      audio.decoder.decode(new EncodedAudioChunk({ type: "key", timestamp: audio.rxSeq++ * 20000, data: frame.packet }));
    } catch { /* corrupt packet: skip */ }
  }

  function makeDecoder() {
    const decoder = new AudioDecoder({
      output: data => {
        try {
          const pcm = new Float32Array(data.numberOfFrames);
          data.copyTo(pcm, { planeIndex: 0, format: "f32-planar" });
          digitalFeed(pcm);
          cwDecodeFeed(pcm);
          audio.node?.port.postMessage({ pcm }, [pcm.buffer]);
        } finally { data.close(); }
      },
      error: () => { if (audio.on) { try { audio.decoder?.close(); } catch { /* closed */ } audio.decoder = makeDecoder(); } }
    });
    decoder.configure({ codec: "opus", sampleRate: 48000, numberOfChannels: 1 });
    return decoder;
  }

  let ftxUi = null;
  let stationMap = null;

  function onAudioMessage(event) {
    if (typeof event.data !== "string") { onRxPacket(event.data); return; }
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (message.type === "hello") {
      audio.hello = message;
      if (!message.rx) { stopAudio(); audioNote("Audio no configurado"); return; }
      audioNote("");
      updateScopeVisibility();
      if (!audio.txSupported) audioNote("Este navegador no permite audio de transmisión");
    } else if (message.type === "tx") {
      // The station re-judges this client when control, the TX switch or the permit change.
      if (audio.hello && message.tx && typeof message.tx === "object") {
        audio.hello = { ...audio.hello, tx: message.tx };
        updatePttUi();
        ftxUi?.render?.(ftxUi.state?.info);
      }
    } else if (message.type === "level") {
      setMeter("rx", Core.rmsToPercent(Number(message.rms)));
    } else if (message.type === "tx_refused") {
      vox.agentCut();
      audioNote("La transmisión de audio no está permitida.");
    }
  }

  async function startAudio() {
    if (audio.on || audio.starting) return;
    if (!window.AudioContext || !window.AudioWorkletNode || !window.AudioDecoder) {
      audioNote("Este navegador no permite audio de transmisión");
      return;
    }
    audio.starting = true;
    try {
      audio.txSupported = Boolean(window.AudioEncoder && navigator.mediaDevices?.getUserMedia);
      const ctx = new AudioContext({ sampleRate: 48000, latencyHint: "interactive" });
      audio.ctx = ctx;
      await ctx.resume();
      await ctx.audioWorklet.addModule("remote-audio-worklet.js");
      // 160 ms: with 80, a phone on Wi-Fi ran out of audio 4 times at the start and settled at about 120 ms.
      const node = new AudioWorkletNode(ctx, "radio-rx", { numberOfInputs: 0, outputChannelCount: [1], processorOptions: { targetMs: 160, maxMs: 300 } });
      node.port.onmessage = event => {
        if (event.data && Number.isFinite(event.data.depthMs)) setAttr($("latency"), "title", `Búfer de audio: ${event.data.depthMs} ms, cortes: ${event.data.gaps}, descartado: ${event.data.droppedMs} ms`);
      };
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      const gain = ctx.createGain();
      gain.gain.value = Number($("audio-volume").value) / 100;
      node.connect(analyser);
      analyser.connect(gain);
      gain.connect(ctx.destination);
      Object.assign(audio, { node, analyser, gain, bins: null, hello: null, rxSeq: 0, txSeq: 0 });
      audio.decoder = makeDecoder();
      // v2 takes the token as a subprotocol before the upgrade; the first message names only the window.
      const ws = windowKeying ? new WebSocket(audioSocketUrl(), [V2_AUDIO_PROTOCOL, `auth.${token}`]) : new WebSocket(audioSocketUrl());
      ws.binaryType = "arraybuffer";
      audio.ws = ws;
      ws.onopen = () => ws.send(JSON.stringify(windowKeying ? { type: "auth", window: presses.id } : { type: "auth", token, cid: clientId }));
      ws.onmessage = onAudioMessage;
      ws.onclose = () => { if (audio.ws === ws && audio.on) { stopAudio(); audioNote("No se pudo conectar el audio."); } };
      audio.on = true;
      updateAudioButton();
      $("audio-panel").hidden = false;
      audioNote("");
      renderDigital();
      renderCwDecode();
      if (view.ptt || view.wantPtt) startTx();
    } catch {
      stopAudio();
      audioNote("No se pudo conectar el audio.");
    } finally {
      audio.starting = false;
    }
  }

  // ---- Listening on another radio of the station while this one transmits (QO-100: an SDR down, the IC-9700 up) ----
  const second = { id: null, ws: null, ctx: null, decoder: null, gain: null, seq: 0, state: null, timer: null, offset: null, busy: false };

  async function bindSecond() {
    let stations;
    try { ({ stations } = await api("api/v2/stations")); } catch { return; }
    const others = stations.flatMap(station => station.radios).filter(id => id !== radioId);
    if (!radioId || !others.length) return;
    for (const id of others) $("second-radio").append(new Option(id, id));
    $("second").hidden = false;
    $("second-listen").addEventListener("click", () => { if (second.id) stopSecond(); else startSecond($("second-radio").value); });
    $("second-radio").addEventListener("change", event => { if (second.id) { stopSecond(); startSecond(event.target.value); } });
    $("second-volume").addEventListener("input", event => { if (second.gain) second.gain.gain.value = Number(event.target.value) / 100; });
    $("second-link").addEventListener("click", () => {
      const on = $("second-link").getAttribute("aria-pressed") !== "true";
      if (on && secondOffset() === null) { notify("Todavía no se conocen las dos frecuencias."); return; }
      setPressed($("second-link"), on);
    });
    $("second-down").addEventListener("click", () => tuneSecond(second.state?.freq - stepSize()));
    $("second-up").addEventListener("click", () => tuneSecond(second.state?.freq + stepSize()));
    $("second-tune").addEventListener("submit", async event => {
      event.preventDefault();
      const hz = parseFrequency($("second-freq-new").value);
      if (hz === null) notify("Frecuencia no válida.");
      else if (await tuneSecond(hz)) $("second-freq-new").value = "";
    });
  }

  // Difference between what this radio transmits on and what the other one receives; the last known one while the radio reads it again.
  function secondOffset() {
    const tx = view.state?.split ? view.state.txFreq : view.state?.freq;
    if (Number.isSafeInteger(tx) && Number.isSafeInteger(second.state?.freq)) second.offset = tx - second.state.freq;
    return second.offset;
  }

  async function tuneSecond(hz) {
    if (!Number.isSafeInteger(hz) || second.busy || !second.id) return false;
    second.busy = true;
    try {
      if ($("second-link").getAttribute("aria-pressed") === "true") {
        const offset = secondOffset();
        if (offset === null || !(await run({ cmd: view.state?.split ? "txfreq" : "freq", value: hz + offset }))) return false;
      }
      const radio = second.id;
      const { state } = await api("api/cmd", { radio, method: "POST", body: JSON.stringify({ cmd: "freq", value: hz }) });
      if (second.id === radio && state) renderSecond({ ...second.state, ...state });
      return true;
    } catch (error) {
      notify(error.message);
      return false;
    } finally {
      second.busy = false;
    }
  }

  function renderSecond(state) {
    second.state = state;
    setText($("second-freq"), Number.isSafeInteger(state.freq) ? `${formatHz(state.freq)} Hz` : "--");
    setText($("second-mode"), state.mode || "--");
    // The station lets one operator drive one radio, and beside it only a receiver.
    $("second-tune").hidden = !(state.receiver && state.controlAllowed);
  }

  async function pollSecond() {
    const radio = second.id;
    if (!second.busy) {
      try {
        const state = await api("api/state", { radio });
        if (second.id === radio && !second.busy) renderSecond(state);
      } catch { /* the next reading tells */ }
    }
    if (second.id === radio) second.timer = setTimeout(pollSecond, 1000);
  }

  async function startSecond(id) {
    if (second.id) return;
    if (!window.AudioContext || !window.AudioWorkletNode || !window.AudioDecoder) { setText($("second-note"), "Este navegador no permite recibir audio."); return; }
    Object.assign(second, { id, seq: 0, state: null, offset: null });
    setPressed($("second-listen"), true);
    setText($("second-listen"), "Dejar de escuchar");
    setText($("second-note"), "");
    $("second-on").hidden = false;
    try {
      const ctx = new AudioContext({ sampleRate: 48000, latencyHint: "interactive" });
      second.ctx = ctx;
      await ctx.resume();
      await ctx.audioWorklet.addModule("remote-audio-worklet.js");
      if (second.ctx !== ctx) return;
      const node = new AudioWorkletNode(ctx, "radio-rx", { numberOfInputs: 0, outputChannelCount: [1], processorOptions: { targetMs: 160, maxMs: 300 } });
      second.gain = ctx.createGain();
      second.gain.gain.value = Number($("second-volume").value) / 100;
      node.connect(second.gain).connect(ctx.destination);
      const decoder = new AudioDecoder({
        output: data => {
          const pcm = new Float32Array(data.numberOfFrames);
          try { data.copyTo(pcm, { planeIndex: 0, format: "f32-planar" }); } finally { data.close(); }
          node.port.postMessage({ pcm }, [pcm.buffer]);
        },
        error: () => { if (second.decoder === decoder) stopSecond("Se ha cortado el audio de la otra radio."); }
      });
      decoder.configure({ codec: "opus", sampleRate: 48000, numberOfChannels: 1 });
      second.decoder = decoder;
      const url = new URL(radioRoute("api/audio", id), location.href);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(url.href, [V2_AUDIO_PROTOCOL, `auth.${token}`]);
      ws.binaryType = "arraybuffer";
      second.ws = ws;
      ws.onopen = () => ws.send(JSON.stringify({ type: "auth", window: presses.id }));
      ws.onmessage = event => {
        if (typeof event.data === "string") return;
        const frame = Core.parseFrame(event.data);
        if (frame?.type !== Core.TYPE_RX || decoder.state !== "configured") return;
        try { decoder.decode(new EncodedAudioChunk({ type: "key", timestamp: second.seq++ * 20000, data: frame.packet })); } catch { /* corrupt packet: skip */ }
      };
      ws.onclose = () => { if (second.ws === ws) stopSecond("Se ha cortado el audio de la otra radio."); };
      pollSecond();
    } catch {
      if (second.id === id) stopSecond("No se pudo conectar el audio.");
    }
  }

  function stopSecond(note = "") {
    const { ws, ctx, decoder } = second;
    clearTimeout(second.timer);
    Object.assign(second, { id: null, ws: null, ctx: null, decoder: null, gain: null, state: null, offset: null });
    try { ws?.close(); } catch { /* already closed */ }
    try { if (decoder && decoder.state !== "closed") decoder.close(); } catch { /* closed */ }
    ctx?.close().catch(() => {});
    setPressed($("second-listen"), false);
    setPressed($("second-link"), false);
    setText($("second-listen"), "Escuchar");
    setText($("second-note"), note);
    $("second-on").hidden = true;
  }

  function stopAudio() {
    // Losing the audio link while a voice PTT is held releases the key at once.
    if (view.voicePtt) pttUp();
    stopTx(true);
    stopScope();
    audio.on = false;
    const { ws, decoder, ctx } = audio;
    audio.ws = null;
    audio.decoder = null;
    audio.node = null;
    audio.analyser = null;
    audio.gain = null;
    audio.ctx = null;
    audio.hello = null;
    try { ws?.close(); } catch { /* already closed */ }
    try { if (decoder && decoder.state !== "closed") decoder.close(); } catch { /* closed */ }
    try { ctx?.close(); } catch { /* closed */ }
    setMeter("rx", 0);
    setAttr($("latency"), "title", "");
    updateAudioButton();
    updateScopeVisibility();
    $("audio-panel").hidden = true;
    digital.session?.reset();
    renderDigital();
    cwDecode.session?.reset();
    renderCwDecode();
  }

  const txAllowed = () => Boolean(audio.on && Core.voiceTx(audio.hello, windowKeying) && audio.ws?.readyState === WebSocket.OPEN);

  // Created once per page; every packet passes its gate (held PTT, voice-capable hello, open socket).
  audio.uplink = Core.createUplink({ send: frame => audio.ws.send(frame), ready: () => txAllowed(), windowKeying: () => windowKeying });

  function sendMicBlock(frames) {
    const encoder = audio.encoder;
    if (!encoder || encoder.state !== "configured" || !audio.txActive) return;
    let sum = 0;
    for (let index = 0; index < frames.length; index++) {
      // Gain is applied before the Opus encoder so ALC is not driven into saturation.
      const sample = Math.max(-1, Math.min(1, frames[index] * audio.micGain));
      audio.micBuffer[audio.micFill++] = sample;
      sum += sample * sample;
      if (audio.micFill === audio.micBuffer.length) {
        audio.micFill = 0;
        const timestamp = audio.micTimestamp;
        audio.micTimestamp += 20000;
        // Keep microphone audio live when the encoder or the network stops draining.
        if (encoder.encodeQueueSize >= TX_ENCODE_QUEUE_LIMIT || audio.ws?.bufferedAmount >= TX_SOCKET_QUEUE_LIMIT) continue;
        const pcm = audio.micBuffer.slice();
        // Untouched while the speech processor is off.
        speech.process(pcm);
        const data = new AudioData({ format: "f32-planar", sampleRate: 48000, numberOfFrames: pcm.length, numberOfChannels: 1, timestamp, data: pcm });
        try { encoder.encode(data); } catch { /* encoder closed */ }
        data.close();
      }
    }
    const now = performance.now();
    if (now - audio.micMeterAt > 100) {
      audio.micMeterAt = now;
      const rms = Math.sqrt(sum / Math.max(1, frames.length));
      setMeter("mic", Core.rmsToPercent(20 * Math.log10(rms || 1e-6)));
      renderGainReduction();
    }
  }

  // Gain reduction is shown only while the speech processor is active (0..20 dB over the bar).
  function renderGainReduction() {
    const active = speech.isEnabled() && audio.txActive;
    $("gr-row").hidden = !active;
    const percent = active ? Math.min(100, Math.round(speech.gainReductionDb() * 5)) : 0;
    $("gr-meter-fill").style.width = `${percent}%`;
    $("gr-meter").setAttribute("aria-valuenow", String(percent));
  }

  async function ensureMic() {
    if (audio.mic) return audio.mic;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const source = audio.ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(audio.ctx, "radio-mic", { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1, channelCountMode: "explicit" });
    node.port.onmessage = event => {
      if (vox.isArmed()) voxFeed(event.data);
      if (audio.txActive) sendMicBlock(event.data);
    };
    source.connect(node);
    const mic = { stream, source, node };
    audio.mic = mic;
    for (const track of stream.getAudioTracks()) {
      track.addEventListener("ended", () => micLost(mic));
      track.addEventListener("mute", () => {
        clearTimeout(mic.muteTimer);
        mic.muteTimer = setTimeout(() => micLost(mic), MIC_MUTE_GRACE_MS);
      });
      track.addEventListener("unmute", () => clearTimeout(mic.muteTimer));
    }
    return mic;
  }

  // A dead or persistently muted microphone must never keep the line keyed: key up through the normal path.
  function micLost(mic) {
    clearTimeout(mic.muteTimer);
    if (audio.mic !== mic) return;
    const transmitting = audio.txActive || view.voicePtt;
    if (transmitting) {
      pttUp();
      stopTx(false);
    }
    releaseMic();
    if (transmitting) audioNote("Micrófono desconectado: transmisión detenida.");
  }

  function releaseMic() {
    const mic = audio.mic;
    audio.mic = null;
    if (!mic) return;
    clearTimeout(mic.muteTimer);
    try { mic.node.port.postMessage({ on: false }); mic.source.disconnect(); } catch { /* gone */ }
    for (const track of mic.stream.getTracks()) track.stop();
  }

  async function startTx() {
    if (audio.txActive || !txAllowed()) return;
    if (!audio.txSupported) { audioNote("Este navegador no permite audio de transmisión"); return; }
    audio.txActive = true;
    try {
      const mic = await ensureMic();
      if (!audio.txActive) { releaseMic(); return; }
      const config = { codec: "opus", sampleRate: 48000, numberOfChannels: 1, bitrate: 24000, opus: { frameDuration: 20000 } };
      if (!audio.encoder || audio.encoder.state === "closed") {
        const encoder = new AudioEncoder({
          output: chunk => {
            if (audio.encoder !== encoder || !audio.txActive || audio.ws.bufferedAmount >= TX_SOCKET_QUEUE_LIMIT) return;
            const packet = new Uint8Array(chunk.byteLength);
            chunk.copyTo(packet);
            audio.uplink.push(packet);
          },
          error: () => { if (audio.encoder === encoder) audio.encoder = null; }
        });
        audio.encoder = encoder;
        audio.encoder.configure(config);
      }
      audio.micFill = 0;
      audio.micTimestamp = 0;
      $("mic-row").hidden = false;
      mic.node.port.postMessage({ on: true });
      audio.uplink.start();
      audio.txNote = Boolean(view.ptt || view.wantPtt);
      audioNote(audio.txNote ? "Transmitiendo" : "");
    } catch {
      audio.txActive = false;
      releaseMic();
      audioNote(window.AudioEncoder && navigator.mediaDevices?.getUserMedia ? "No se pudo acceder al micrófono." : "Este navegador no permite audio de transmisión");
    }
  }

  // `release` also closes the microphone (tab hidden, page hidden, audio stopped).
  function stopTx(release) {
    audio.uplink.stop();
    audio.txActive = false;
    if (audio.txNote) { audio.txNote = false; audioNote(""); }
    // While VOX is armed the microphone keeps listening (for level only) between transmissions.
    if (!vox.isArmed() || release) audio.mic?.node.port.postMessage({ on: false });
    audio.micFill = 0;
    $("mic-row").hidden = !vox.isArmed() || release;
    renderGainReduction();
    setMeter("mic", 0);
    if (audio.encoder && audio.encoder.state !== "closed") { try { audio.encoder.close(); } catch { /* closed */ } }
    audio.encoder = null;
    if (release) releaseMic();
  }

  function bindAudio() {
    updateAudioButton();
    let stored = null;
    try { stored = localStorage.getItem(MIC_GAIN_KEY); } catch { /* storage may be denied */ }
    const saved = Number(stored);
    const gain = stored !== null && Number.isFinite(saved) ? Math.max(0, Math.min(100, Math.round(saved))) : MIC_GAIN_DEFAULT;
    $("mic-gain").value = String(gain);
    setText($("out-mic-gain"), `${gain} %`);
    audio.micGain = gain / 100;
    $("mic-gain").addEventListener("input", event => {
      const value = Number(event.target.value);
      setText($("out-mic-gain"), `${value} %`);
      audio.micGain = value / 100;
      try { localStorage.setItem(MIC_GAIN_KEY, String(value)); } catch { /* storage may be denied */ }
    });
    $("audio").addEventListener("click", () => { if (audio.on) stopAudio(); else startAudio(); });
    $("spectrum-audio").addEventListener("click", () => { if (!audio.on) startAudio(); });
    $("audio-volume").addEventListener("input", event => {
      setText($("out-audio-volume"), `${event.target.value} %`);
      if (audio.gain) audio.gain.gain.value = Number(event.target.value) / 100;
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) { vox.disarm("hidden"); stopTx(true); stopScope(); } else if (audio.on) updateScopeVisibility();
    });
    addEventListener("pagehide", () => { vox.disarm("hidden"); stopTx(true); });
    // Dispatched by the Android shell before it freezes the WebView.
    addEventListener("radicodex-release", () => { vox.disarm("hidden"); stopTx(true); });
    bindVoice();
  }

  // Speech processor: local UI preference only (no credentials). It runs on the capture path before the Opus encoder.
  const SpeechProc = window.RadicodexSpeechProc;
  const speech = SpeechProc.createSpeechProcessor(SpeechProc.parseStored(read(localStorage, SpeechProc.STORAGE_KEY)));

  // VOX uses the same PTT request, heartbeat and lease path as the button (pttDown/pttUp). It is never stored: the module
  // is created disarmed on every page load and only an explicit click arms it.
  const voxAdapter = {
    down: () => pttDown(true),
    up: () => { view.voxRelease = true; try { pttUp(); } finally { view.voxRelease = false; } }
  };
  const vox = window.RadicodexVox.createVox({ ptt: voxAdapter, now: () => performance.now(), onChange: onVoxChange });
  const VOX_NOTES = {
    cut: "VOX desactivado: el agente cortó la transmisión.",
    refused: "VOX desactivado: el agente rechazó la transmisión.",
    button: "VOX desactivado: has pulsado PTT.",
    hidden: "VOX desactivado: la página dejó de estar visible.",
    link: "VOX desactivado: se perdió el control o el enlace.",
    context: "VOX desactivado: se perdió el control o el enlace.",
    locked: "VOX desactivado: el panel está bloqueado.",
    release: "VOX desactivado: se cortó la transmisión.",
    mic: "No se pudo acceder al micrófono."
  };

  function voxContext() {
    const state = view.state;
    return {
      guest: Boolean(audio.hello) && !audio.hello.tx?.allowed,
      // Remote VOX is not part of v1 on a v2 station: voice always needs the explicit PTT.
      transmit: !windowKeying && txAllowed() && audio.txSupported,
      linkUp: view.linkUp && Boolean(state?.connected),
      controlLost: state?.operator === "other",
      locked: view.locked,
      hidden: document.hidden
    };
  }

  function onVoxChange(status) {
    const button = $("vox-toggle");
    setPressed(button, status.armed);
    setText(button, status.armed ? "VOX ARMADO" : "Armar VOX");
    if (!status.armed) {
      if (!audio.txActive) {
        audio.mic?.node.port.postMessage({ on: false });
        $("mic-row").hidden = true;
        releaseMic();
      }
      view.voxSeen = false;
      setText($("vox-note"), VOX_NOTES[status.reason] || "");
    } else setText($("vox-note"), "");
  }

  // Re-evaluated on every agent state: lost control or link disarms; a cut after VOX keyed also disarms.
  function voxSync(state) {
    if (vox.isArmed()) {
      vox.check(voxContext());
      if (vox.isArmed() && state.txAlert) vox.agentCut();
      if (vox.isArmed() && vox.isKeyed()) {
        if (state.ptt) view.voxSeen = true;
        else if (view.voxSeen) vox.agentCut();
      } else view.voxSeen = false;
    }
    const button = $("vox-toggle");
    if (!vox.isArmed()) button.disabled = !window.RadicodexVox.allowed(voxContext());
    else button.disabled = false;
  }

  let voxBlock = new Float32Array(128);
  function voxFeed(frames) {
    if (voxBlock.length !== frames.length) voxBlock = new Float32Array(frames.length);
    for (let index = 0; index < frames.length; index++) voxBlock[index] = Math.max(-1, Math.min(1, frames[index] * audio.micGain));
    vox.process(voxBlock);
  }

  async function voxToggle() {
    if (vox.isArmed()) { vox.disarm("operator"); return; }
    if (!audio.on) { setText($("vox-note"), "Activa el audio para usar VOX."); return; }
    if (!vox.arm(voxContext())) { setText($("vox-note"), "VOX no disponible: no tienes permiso de transmisión o el control."); return; }
    try {
      const mic = await ensureMic();
      if (!vox.isArmed()) { if (!audio.txActive) releaseMic(); return; }
      $("mic-row").hidden = false;
      mic.node.port.postMessage({ on: true });
    } catch {
      vox.disarm("mic");
    }
  }

  function bindVoice() {
    const settings = speech.settings();
    const sync = () => {
      speech.configure({ ...speech.settings(), enabled: speech.isEnabled() });
      write(localStorage, SpeechProc.STORAGE_KEY, SpeechProc.serialize(speech.settings()));
      setPressed($("sp-toggle"), speech.isEnabled());
      renderGainReduction();
    };
    $("sp-threshold").value = String(settings.thresholdDb);
    $("sp-ratio").value = String(settings.ratio);
    $("sp-presence").value = String(settings.presenceDb);
    setText($("out-sp-threshold"), `${settings.thresholdDb} dB`);
    setText($("out-sp-ratio"), `${settings.ratio}:1`);
    setText($("out-sp-presence"), `${settings.presenceDb} dB`);
    setPressed($("sp-toggle"), speech.isEnabled());
    $("sp-toggle").addEventListener("click", () => {
      speech.configure({ ...speech.settings(), enabled: !speech.isEnabled() });
      sync();
    });
    const slider = (id, key, out, format) => $(id).addEventListener("input", event => {
      const value = Number(event.target.value);
      speech.configure({ ...speech.settings(), [key]: value });
      const applied = speech.settings()[key];
      setText($(out), format(applied));
      sync();
    });
    slider("sp-threshold", "thresholdDb", "out-sp-threshold", value => `${value} dB`);
    slider("sp-ratio", "ratio", "out-sp-ratio", value => `${value}:1`);
    slider("sp-presence", "presenceDb", "out-sp-presence", value => `${value} dB`);

    const voxSettings = vox.settings();
    $("vox-threshold").value = String(Math.round(voxSettings.threshold * 100));
    $("vox-hold").value = String(voxSettings.holdMs);
    setText($("out-vox-threshold"), `${Math.round(voxSettings.threshold * 100)} %`);
    setText($("out-vox-hold"), `${voxSettings.holdMs} ms`);
    $("vox-threshold").addEventListener("input", event => {
      vox.configure({ threshold: Number(event.target.value) / 100 });
      setText($("out-vox-threshold"), `${Math.round(vox.settings().threshold * 100)} %`);
    });
    $("vox-hold").addEventListener("input", event => {
      vox.configure({ holdMs: Number(event.target.value) });
      setText($("out-vox-hold"), `${vox.settings().holdMs} ms`);
    });
    $("vox-toggle").addEventListener("click", voxToggle);
  }

  // RTTY / BPSK31 receive-only decoding of the RX audio, in this browser. It only reads the decoded PCM: it never keys,
  // never touches the TX path, the operator lock or the heartbeat, and stores no credentials.
  // CW decoder (remote-cw-decode.js): it only reads the audio this browser already plays.
  const cwDecode = { session: null, statusAt: 0 };

  function renderCwDecode() {
    const on = cwDecode.session !== null;
    setPressed($("cw-decode-toggle"), on);
    setText($("cw-decode-toggle"), on ? "Detener decodificador CW" : "Activar decodificador CW");
    const { wpm, toneHz } = on ? cwDecode.session.status() : {};
    setText($("cw-decode-status"), !on ? "Decodificador apagado." : !audio.on ? "Activa el audio de la radio para decodificar." : `Tono ${toneHz} Hz · ${wpm} WPM`);
  }

  function cwDecodeFeed(pcm) {
    if (!cwDecode.session) return;
    if (cwDecode.session.push(pcm)) {
      const text = $("cw-decode-text");
      text.textContent = cwDecode.session.text();
      text.scrollTop = text.scrollHeight;
    }
    const now = Date.now();
    if (now - cwDecode.statusAt > 500) { cwDecode.statusAt = now; renderCwDecode(); }
  }

  function bindCwDecode() {
    $("cw-decode-toggle").addEventListener("click", () => {
      cwDecode.session = cwDecode.session ? null : window.RemoteCwDecode.createCwDecoder();
      renderCwDecode();
    });
    $("cw-decode-clear").addEventListener("click", () => { cwDecode.session?.clear(); $("cw-decode-text").textContent = ""; });
  }

  const Digital = window.RemoteDigital;
  const digital = { on: false, session: null, tables: null, loading: false, error: "", statusAt: 0 };

  function readDigitalConfig() {
    return {
      mode: $("digital-mode").value,
      carrierHz: $("digital-carrier").value,
      rtty: {
        markHz: $("digital-mark").value, baud: $("digital-baud").value, shiftHz: $("digital-shift").value,
        stopBits: $("digital-stop").value, polarity: $("digital-polarity").value
      }
    };
  }

  function renderDigital() {
    const mode = $("digital-mode").value;
    $("digital-psk").hidden = !mode.startsWith("bpsk");
    $("digital-rtty").hidden = mode !== "rtty";
    setPressed($("digital-toggle"), digital.on);
    setText($("digital-toggle"), digital.on ? "Detener decodificador" : "Activar decodificador");
    let message = "Decodificador apagado.";
    if (digital.on) {
      if (digital.error) message = digital.error;
      else if (!audio.on) message = "Activa el audio de la radio para decodificar.";
      else message = digital.session?.status().locked ? "Señal digital detectada." : "Escuchando: sin señal digital detectada.";
    }
    setText($("digital-status"), message);
  }

  function configureDigital() {
    digital.error = "";
    if (!digital.session) return;
    const result = digital.session.configure(readDigitalConfig());
    if (!result.ok) digital.error = result.errors[0];
    renderDigital();
  }

  function digitalFeed(pcm) {
    if (!digital.on || !digital.session) return;
    if (digital.session.push(pcm)) {
      const view = $("digital-text");
      view.textContent = digital.session.text();
      const heard = [...view.textContent.toUpperCase().matchAll(/\bDE\s+([A-Z0-9/]{3,12})\s/g)].at(-1)?.[1];
      if (heard && heard !== digital.heard) { digital.heard = heard; stationMap?.heardCall(heard); }
      view.scrollTop = view.scrollHeight;
    }
    const now = Date.now();
    if (now - digital.statusAt > 300) { digital.statusAt = now; renderDigital(); }
  }

  async function toggleDigital() {
    if (digital.on) {
      digital.on = false;
      digital.session?.configure({ mode: "off" });
      renderDigital();
      return;
    }
    if (!Digital || digital.loading) return;
    digital.loading = true;
    try {
      if (!digital.tables) {
        const response = await fetch("digital-code-tables.json", { cache: "no-store" });
        if (!response.ok) throw new Error("tables");
        digital.tables = await response.json();
      }
      digital.session = Digital.createDigitalSession({ tables: digital.tables, sampleRate: 48000 });
      digital.on = true;
      configureDigital();
    } catch {
      digital.on = true;
      digital.error = "No se pudieron cargar las tablas de códigos.";
      renderDigital();
    } finally {
      digital.loading = false;
    }
  }

  function bindDigital() {
    $("digital-toggle").addEventListener("click", toggleDigital);
    $("digital-clear").addEventListener("click", () => { digital.session?.clear(); $("digital-text").textContent = ""; });
    for (const id of ["digital-mode", "digital-carrier", "digital-mark", "digital-baud", "digital-shift", "digital-stop", "digital-polarity"]) {
      $(id).addEventListener("change", () => { if (digital.on && digital.session) configureDigital(); else renderDigital(); });
    }
    // Editable convenience values without a repo citation; the mark frequency is never preset.
    $("digital-preset").addEventListener("click", () => {
      const preset = Digital?.RTTY_USUAL_PRESET;
      if (!preset) return;
      $("digital-baud").value = String(preset.baud);
      $("digital-shift").value = String(preset.shiftHz);
      $("digital-stop").value = String(preset.stopBits);
      $("digital-polarity").value = preset.polarity;
      if (digital.on && digital.session) configureDigital();
    });
    renderDigital();
  }

  // Remote radio settings (GET/POST api/settings): the agent validates, backs up, writes, reads back and audits; this view only lists and sends.
  const settingsView = { list: [], family: null, radio: null, loaded: false, outputs: new Map(), refreshing: false };
  const SETTINGS_ROWS = 60;
  const SETTINGS_REFRESH_MS = 2000;
  const CLASS_LABEL = Object.freeze({ rx: "Recepción", tx: "Transmisión", power: "Potencia", never: "Bloqueado" });

  function settingValueText(setting, value) {
    if (value === null || value === undefined) return "";
    const option = setting.options?.find(item => item.value === value);
    return option && option.label !== value ? `${value} (${option.label})` : value;
  }

  function settingRange(setting) {
    if (setting.options) return "";
    if (Number.isFinite(setting.min) && Number.isFinite(setting.max)) return `${setting.min}..${setting.max}${setting.unit ? ` ${setting.unit}` : ""}`;
    return "";
  }

  function settingRow(setting) {
    const item = document.createElement("li");
    item.className = "setting";
    item.dataset.id = setting.id;
    const title = document.createElement("strong");
    title.id = `st-${setting.id}`;
    title.textContent = setting.label;
    const group = document.createElement("span");
    group.className = "hint";
    group.textContent = [setting.group, CLASS_LABEL[setting.class], setting.read, setting.unverified ? "sin comprobar en esta radio" : "", setting.freeform ? "sin rango en el manual" : "", setting.unlocked ? `desbloqueado por el titular (${setting.unlocked})` : ""].filter(Boolean).join(" · ");
    const current = document.createElement("output");
    current.className = "setting-value";
    current.setAttribute("aria-live", "polite");
    current.textContent = "--";
    if (setting.hamlib) settingsView.outputs.set(setting.id, { setting, output: current });
    const readButton = document.createElement("button");
    readButton.type = "button";
    readButton.id = `sr-${setting.id}`;
    // "Leer" alone is also German for "empty" and the page translator turned it into "Vacía".
    readButton.textContent = "Leer valor";
    readButton.setAttribute("aria-labelledby", `${readButton.id} ${title.id}`);
    readButton.addEventListener("click", () => readSetting(setting, current));
    item.append(title, group, current, readButton);
    if (setting.writable) {
      let input;
      if (setting.freeform) {
        // No range in the manual: the value must have the same form (length, digits) as the one the radio holds.
        input = document.createElement("input");
        input.type = "text";
        input.maxLength = 32;
        input.spellcheck = false;
        input.placeholder = "misma forma que el valor leído";
      } else if (setting.options) {
        input = document.createElement("select");
        for (const option of setting.options) input.append(new Option(option.label === option.value ? option.value : `${option.value} · ${option.label}`, option.value));
      } else {
        input = document.createElement("input");
        input.type = "number";
        input.step = String(setting.step || (setting.max - setting.min <= 1 ? 0.01 : 1));
        input.min = String(setting.min);
        input.max = String(setting.max);
        input.placeholder = settingRange(setting);
      }
      input.setAttribute("aria-labelledby", title.id);
      const apply = document.createElement("button");
      apply.type = "button";
      apply.id = `sa-${setting.id}`;
      apply.textContent = "Aplicar";
      apply.setAttribute("aria-labelledby", `${apply.id} ${title.id}`);
      apply.addEventListener("click", () => writeSetting(setting, input.value, current));
      item.append(input, apply);
    } else {
      const label = document.createElement("span");
      label.className = "hint setting-reason";
      label.textContent = setting.pending ? "pendiente de fuente" : "Solo lectura";
      const reason = document.createElement("span");
      reason.className = "hint setting-reason";
      reason.textContent = setting.readOnlyReason || "";
      item.append(label, reason);
    }
    return item;
  }

  function renderSettings() {
    const filter = $("settings-filter").value.trim().toLowerCase();
    const matches = settingsView.list.filter(setting => !filter || `${setting.label} ${setting.group || ""} ${setting.read || ""}`.toLowerCase().includes(filter));
    const list = $("settings-list");
    settingsView.outputs.clear();
    list.replaceChildren(...matches.slice(0, SETTINGS_ROWS).map(settingRow));
    const writable = settingsView.list.filter(setting => setting.writable).length;
    setText($("settings-summary"), settingsView.list.length ? `${settingsView.list.length} ajustes · ${writable} editables` : "");
    setText($("settings-note"), matches.length > SETTINGS_ROWS ? `${SETTINGS_ROWS} / ${matches.length}` : "");
  }

  async function loadSettings() {
    try {
      const result = await api("api/settings");
      settingsView.list = result.settings || [];
      settingsView.family = result.family ?? null;
      settingsView.radio = result.radioId ?? null;
      renderCopyButtons();
      settingsView.loaded = true;
      $("settings-filter").disabled = false;
      if (!settingsView.list.length) setText($("settings-note"), "Esta radio no tiene protocolo de ajustes remoto con fuente documentada.");
      renderSettings();
      notify("");
    } catch (error) { if (error.status !== 404) notify(error.message); }
  }

  async function readSetting(setting, output) {
    try {
      const result = await api(`api/settings/value?id=${encodeURIComponent(setting.id)}`);
      output.textContent = result.available === false ? "Valor no disponible (la radio responde ?;)" : settingValueText(setting, result.value);
      notify("");
    } catch (error) { notify(error.message); }
  }

  async function writeSetting(setting, value, output) {
    // Items taken from a CAT manual and never checked on this radio: the operator confirms each write.
    if (setting.unverified && !window.confirm(`Aviso: «${setting.label}» sale del manual CAT y no se ha comprobado en esta radio. Se guarda el valor actual y se restaura si la relectura no coincide. ¿Aplicar ${settingValueText(setting, value)}?`)) return;
    try {
      const result = await api("api/settings", { method: "POST", body: JSON.stringify({ id: setting.id, value }) });
      output.textContent = settingValueText(setting, result.value);
      addLog(`${setting.label}: ${result.backup} → ${result.value}`);
      notify("");
    } catch (error) {
      // The central says why (control, transmit permission, TX off, blocked item); the shown value stays as it was.
      notify(error.message || "Ajuste no aplicado.");
    }
  }

  // Copy of the radio's settings to a file and back. It uses the same calls as "Leer valor" and "Aplicar", so the agent still
  // checks, reads back and audits every change. Power and password settings are never copied.
  const settingsCopy = { busy: false, cancel: false };
  const COPY_FORMAT = "radicodex-settings";
  const COPY_WRITE_GAP_MS = 1100;
  const copyable = setting => setting.writable && setting.class !== "power" && !/pass(word|phrase)|contraseña|wi-?fi|ssid/i.test(`${setting.label} ${setting.group || ""}`);
  const copyKey = setting => JSON.stringify([setting.id, setting.label, setting.group || ""]);
  const pause = ms => new Promise(resolve => { setTimeout(resolve, ms); });

  function renderCopyButtons() {
    const ready = !settingsCopy.busy && settingsView.list.some(copyable);
    $("settings-backup").disabled = !ready;
    $("settings-restore").disabled = !ready || view.state?.controlAllowed === false;
    $("settings-cancel").hidden = !settingsCopy.busy;
  }

  async function settingsCopyRun(work) {
    if (settingsCopy.busy) return;
    Object.assign(settingsCopy, { busy: true, cancel: false });
    renderCopyButtons();
    try { await work(); } catch (error) { notify(error.message); }
    finally { settingsCopy.busy = false; renderCopyButtons(); }
  }

  const copyStopped = () => settingsCopy.cancel || view.state?.ptt || view.state?.tune;
  const settingValue = setting => api(`api/settings/value?id=${encodeURIComponent(setting.id)}`);

  async function backupSettings() {
    const items = settingsView.list.filter(copyable);
    const saved = [];
    for (const [index, setting] of items.entries()) {
      if (copyStopped()) { setText($("settings-note"), "Copia cancelada."); return; }
      setText($("settings-note"), `Leyendo los ajustes: ${index + 1} / ${items.length}`);
      let result = null;
      try { result = await settingValue(setting); } catch (error) { if (!(error.status >= 500)) throw error; }
      if (result && result.available !== false && result.value !== null && result.value !== undefined) saved.push({ id: setting.id, label: setting.label, group: setting.group || "", value: result.value });
    }
    const file = { format: COPY_FORMAT, version: 1, family: settingsView.family, radio: settingsView.radio, savedAt: new Date().toISOString(), settings: saved };
    saveFile(`ajustes-${settingsView.family}-${file.savedAt.slice(0, 10)}.json`, JSON.stringify(file, null, 2), "application/json");
    setText($("settings-note"), `Ajustes guardados: ${saved.length} / ${items.length}`);
  }

  async function restoreSettings(text) {
    let file = null;
    try { file = JSON.parse(text); } catch { /* reported below */ }
    if (file?.format !== COPY_FORMAT || file.version !== 1 || !Array.isArray(file.settings)) throw new Error("Este archivo no es una copia de ajustes.");
    if (file.family !== settingsView.family) throw new Error("Esta copia es de otra familia de radios.");
    // "none" gathers every model without its own menu table: there only the same radio of the station will do.
    if (file.family === "none" && file.radio !== settingsView.radio) throw new Error("Esta copia es de otra radio.");
    // Only settings this radio still lists, with the same name and place, and that can be changed.
    const known = new Map(settingsView.list.filter(copyable).map(setting => [copyKey(setting), setting]));
    const wanted = file.settings.filter(item => {
      const setting = item && known.get(copyKey(item));
      return setting && ["string", "number"].includes(typeof item.value) &&
        (setting.options || setting.freeform || (String(item.value).trim() !== "" && Number.isFinite(Number(item.value))));
    });
    const changes = [];
    for (const [index, item] of wanted.entries()) {
      if (copyStopped()) { setText($("settings-note"), "Restauración cancelada."); return; }
      setText($("settings-note"), `Comparando con la radio: ${index + 1} / ${wanted.length}`);
      let current = null;
      try { current = await settingValue(item); } catch (error) { if (!(error.status >= 500)) throw error; }
      if (current && current.available !== false && String(current.value) !== String(item.value)) changes.push({ setting: known.get(copyKey(item)), from: current.value, to: item.value });
    }
    const skipped = file.settings.length - wanted.length;
    if (!changes.length) { setText($("settings-note"), "La radio ya tiene los ajustes de la copia."); return; }
    const sample = changes.slice(0, 10).map(({ setting, from, to }) => `${setting.label}: ${from} → ${to}`).join("\n");
    if (!window.confirm(`Se van a cambiar ${changes.length} ajustes de la radio. Ajustes de la copia que esta radio no tiene o no deja cambiar: ${skipped}.\n\n${sample}${changes.length > 10 ? "\n…" : ""}`)) { setText($("settings-note"), "Restauración cancelada."); return; }
    let done = 0;
    const failed = [];
    for (const { setting, to } of changes) {
      if (copyStopped()) break;
      setText($("settings-note"), `Restaurando los ajustes: ${done + failed.length + 1} / ${changes.length}`);
      try {
        const result = await api("api/settings", { method: "POST", body: JSON.stringify({ id: setting.id, value: setting.options || setting.freeform ? String(to) : Number(to) }) });
        addLog(`${setting.label}: ${result.backup} → ${result.value}`);
        done += 1;
      } catch (error) {
        // Without the control or the permission nothing else would be accepted either.
        if (error.status === 401 || error.status === 409 || (error.status === 403 && setting.class === "rx")) throw error;
        failed.push(setting.label);
        addLog(`${setting.label}: ${error.message}`);
      }
      await pause(COPY_WRITE_GAP_MS);
    }
    setText($("settings-note"), `Ajustes restaurados: ${done} / ${changes.length}${failed.length ? `. Sin aplicar: ${failed.slice(0, 5).join(", ")}` : ""}`);
  }

  // Live front-panel values: every 2 s while the Radio tab is open, never while transmitting. Only the read-outs change;
  // the inputs the operator is editing are never touched.
  async function refreshSettings() {
    if (settingsCopy.busy || settingsView.refreshing || !settingsView.loaded || $("panel-settings").dataset.active !== "true" || document.hidden) return;
    if (view.state?.ptt || view.state?.tune) return;
    settingsView.refreshing = true;
    try {
      for (const { setting, output } of [...settingsView.outputs.values()]) {
        if (view.state?.ptt || view.state?.tune) break;
        try {
          const result = await api(`api/settings/value?id=${encodeURIComponent(setting.id)}`);
          if (result.available !== false) output.textContent = settingValueText(setting, result.value);
        } catch { break; }
      }
    } finally { settingsView.refreshing = false; }
  }

  function bindSettings() {
    $("settings-load").addEventListener("click", loadSettings);
    $("settings-filter").addEventListener("input", renderSettings);
    $("settings-backup").addEventListener("click", () => settingsCopyRun(backupSettings));
    $("settings-restore").addEventListener("click", () => $("settings-file").click());
    $("settings-file").addEventListener("change", event => {
      const [file] = event.target.files;
      if (file) settingsCopyRun(async () => {
        if (file.size > 1_000_000) throw new Error("Este archivo no es una copia de ajustes.");
        await restoreSettings(await file.text());
      });
      event.target.value = "";
    });
    $("settings-cancel").addEventListener("click", () => { settingsCopy.cancel = true; });
    setInterval(() => { refreshSettings().catch(() => {}); }, SETTINGS_REFRESH_MS);
  }

  function setLocked(on) {
    view.locked = on;
    write(sessionStorage, LOCK_KEY, on ? "1" : null);
    const button = $("lock");
    setPressed(button, on);
    setText(button, on ? "Bloqueado" : "Bloquear");
    if (on) vox.disarm("locked");
    if (on && (view.wantPtt || view.ptt)) pttUp();
    if (view.state) { updatePttUi(); refreshControls(); }
  }

  function selectTab(name, focus, reveal) {
    for (const tab of TABS) {
      const selected = tab === name;
      const button = $(`tab-${tab}`);
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
      $(`panel-${tab}`).dataset.active = String(selected);
      if (selected && focus) button.focus({ preventScroll: Boolean(reveal) });
      // Keep the active tab inside the scrolling tab row without moving the page.
      if (selected && button.scrollIntoView) button.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    if (reveal) revealTabs();
  }

  // Bring the tab row and its panel just under the sticky bars (scroll-margin-top in CSS); only on user action.
  function revealTabs() {
    const tabs = document.querySelector(".tabs");
    if (!tabs || !tabs.scrollIntoView || getComputedStyle(tabs).display === "none") return;
    const calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    tabs.scrollIntoView({ block: "start", inline: "nearest", behavior: calm ? "auto" : "smooth" });
  }

  function bindTabs() {
    for (const tab of TABS) {
      const button = $(`tab-${tab}`);
      button.addEventListener("click", () => selectTab(tab, false, true));
      button.addEventListener("keydown", event => {
        const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (event.key === "Home") selectTab(TABS[0], true, true);
        else if (event.key === "End") selectTab(TABS[TABS.length - 1], true, true);
        else if (move) selectTab(TABS[(TABS.indexOf(tab) + move + TABS.length) % TABS.length], true, true);
        else return;
        event.preventDefault();
      });
    }
  }

  function bindLevels() {
    for (const input of document.querySelectorAll("input[data-level]")) {
      const name = input.dataset.level;
      const key = LEVEL_KEYS[name];
      input.addEventListener("input", () => {
        setText($(`out-${key}`), levelText(name, Number(input.value)));
        view.sliderHold[name] = Date.now() + 1200;
        clearTimeout(view.sliderTimers[name]);
        view.sliderTimers[name] = setTimeout(() => run({ cmd: "level", name, value: HERTZ_LEVELS.includes(name) ? Number(input.value) : Number(input.value) / 100 }), 120);
      });
    }
    $("lvl-width").addEventListener("input", event => {
      const passband = Number(event.target.value);
      setText($("out-width"), filterText(passband));
      view.sliderHold.width = Date.now() + 1200;
      clearTimeout(view.sliderTimers.width);
      view.sliderTimers.width = setTimeout(() => { if (view.state?.mode) run({ cmd: "mode", value: view.state.mode, passband }); }, 200);
    });
    const toggleLevel = (name, key) => () => {
      const state = view.state;
      if (!state) return;
      const on = Boolean(state.levels?.[key]);
      const first = state.caps?.level?.[name]?.values?.[0] ?? 1;
      run({ cmd: "level", name, value: on ? 0 : first });
    };
    $("btn-preamp").addEventListener("click", toggleLevel("PREAMP", "preamp"));
    $("btn-att").addEventListener("click", toggleLevel("ATT", "att"));
    $("btn-agc").addEventListener("click", () => {
      const index = AGC_CYCLE.findIndex(item => item.value === view.state?.levels?.agc);
      run({ cmd: "level", name: "AGC", value: AGC_CYCLE[(index + 1) % AGC_CYCLE.length].value });
    });
    const toggleFunc = (name, key) => () => run({ cmd: "func", name, on: !view.state?.funcs?.[key] });
    $("btn-dual").addEventListener("click", toggleFunc("DUAL_WATCH", "dual"));
    for (const [key, id] of Object.entries(SUB_CONTROLS)) {
      const input = $(`sub-${key}`);
      input.addEventListener("input", () => {
        view.sliderHold[`sub-${key}`] = Date.now() + 4000;
        setText($(`out-sub-${key}`), `${Math.round(Number(input.value) / 2.55)} %`);
      });
      // One write when the slider is released: each one is backed up, read back and logged by the station.
      input.addEventListener("change", async () => {
        try { await api("api/settings", { method: "POST", body: JSON.stringify({ id, value: Number(input.value) }) }); notify(""); }
        catch (error) { view.sliderHold[`sub-${key}`] = 0; notify(error.message); }
      });
    }
    $("btn-nb").addEventListener("click", toggleFunc("NB", "nb"));
    $("btn-nr").addEventListener("click", toggleFunc("NR", "nr"));
    for (const [name, key] of RX_FILTERS) $(`btn-${key}`).addEventListener("click", toggleFunc(name, key));
    $("btn-vfo-a").addEventListener("click", () => run({ cmd: "vfo", value: "A" }));
    $("btn-vfo-b").addEventListener("click", () => run({ cmd: "vfo", value: "B" }));
    $("btn-split").addEventListener("click", () => run({ cmd: "split", value: $("btn-split").getAttribute("aria-pressed") !== "true" }));
    for (const [id, op] of VFO_OPS) $(id).addEventListener("click", () => run({ cmd: "vfoop", value: op }));
    $("btn-sat").addEventListener("click", toggleFunc("SATMODE", "sat"));
    $("split-tx").addEventListener("submit", async event => {
      event.preventDefault();
      const hz = parseFrequency($("tx-freq-new").value);
      if (hz === null) notify("Frecuencia no válida.");
      else if (await run({ cmd: "txfreq", value: hz })) $("tx-freq-new").value = "";
    });
    $("btn-atu").addEventListener("click", toggleFunc("TUNER", "tuner"));
    $("btn-amp-operate").addEventListener("click", () => run({ cmd: "amp", value: "operate" }));
    $("btn-amp-standby").addEventListener("click", () => run({ cmd: "amp", value: "standby" }));
    $("btn-tune").addEventListener("click", async () => {
      if (view.locked || view.tuneBusy) return;
      view.tuneBusy = true;
      refreshControls();
      // The agent aborts a tune whose client stops sending heartbeats, so they start before the request.
      stopTuneBeat();
      nextPress();
      startTuneBeat();
      const started = await run(keyed({ cmd: "tune" }));
      if (!started) stopTuneBeat();
      setTimeout(() => { view.tuneBusy = false; refreshControls(); }, 2000);
    });
    $("tune-stop").addEventListener("click", () => { stopTuneBeat(); pttSendOff(); });
    $("tune-result-close").addEventListener("click", () => { view.tune.dismiss(); $("tune-result").hidden = true; $("tune-live").hidden = !view.state?.tune; });
  }

  function linkLost() {
    view.linkUp = false;
    setText($("status"), "Reconectando...");
    $("status").classList.remove("on");
    vox.disarm("link");
    if (view.wantPtt || view.ptt) pttUp();
    showLatency(null);
    stopTuneBeat(); // the agent ends a tune whose operator cannot see the radio
    updatePttUi();
    if (view.state) refreshControls(); else $("ptt").disabled = true;
    renderTrust();
  }

  function connectEvents() {
    view.events?.close();
    const source = new EventSource(radioRoute(`api/events?token=${encodeURIComponent(token)}&cid=${encodeURIComponent(clientId)}`));
    view.events = source;
    // Stays null until the agent sends a first "alive", so an older agent is never taken for a dead link.
    const alive = () => { if (view.aliveAt !== null) view.aliveAt = performance.now(); };
    alive();
    source.addEventListener("alive", () => { if (source === view.events) view.aliveAt = performance.now(); });
    source.onmessage = event => {
      if (source !== view.events) return;
      alive();
      try { render(JSON.parse(event.data), true); } catch { /* ignore bad frame */ }
    };
    source.onerror = () => { if (source === view.events) linkLost(); };
  }

  // A blocked network can leave the stream open and silent with no error: drop it and open it again.
  function watchLink() {
    if (!view.revoked && view.aliveAt !== null && performance.now() - view.aliveAt > ALIVE_LIMIT_MS) { linkLost(); connectEvents(); }
  }

  // CW goes through the radio's own keyer; the agent refuses it unless the operator enabled it there.
  // F1-F8 memories live in the agent, per operator; the browser keeps nothing.
  async function bindCw(callsign) {
    let memories = [...CW_DEFAULTS];
    let editable = false;
    let slotUpdates = false;
    try {
      const stored = await api("api/cw/memories");
      if (Array.isArray(stored?.memories) && stored.memories.length === 8) {
        memories = stored.memories;
        editable = true;
        slotUpdates = stored.slotUpdates === true;
        callsign = stored.callsign || callsign;
      }
    } catch (error) { if (error.status !== 404) notify(error.message); }
    view.operatorCall = callsign;
    const expand = template => template.replace(/\{(CALL|MYCALL|RST|NR)\}/g, (_, key) => ({
      CALL: $("cw-call").value, MYCALL: callsign, RST: $("cw-rst").value, NR: $("cw-nr").value
    })[key].trim().toUpperCase());
    const send = text => {
      if (view.locked || !text.trim() || !view.state?.cw?.enabled) return;
      nextPress();
      run(keyed({ cmd: "cw", text, wpm: Number($("cw-wpm").value) || 20 }));
    };
    const stop = () => run({ cmd: "cwstop" });
    const holder = $("cw-memories");
    memories.forEach((memory, index) => {
      const row = document.createElement("div");
      row.className = "cw-memory";
      const input = document.createElement("input");
      input.type = "text";
      input.value = memory;
      input.readOnly = !editable;
      input.maxLength = 50;
      input.setAttribute("aria-label", `F${index + 1}`);
      input.addEventListener("change", async () => {
        input.readOnly = true;
        const next = [...memories];
        next[index] = input.value;
        try {
          const body = slotUpdates ? { slot: index + 1, text: input.value } : { memories: next };
          memories = (await api("api/cw/memories", { method: "POST", body: JSON.stringify(body) })).memories;
          input.value = memories[index];
          notify("");
        } catch (error) {
          input.value = memories[index];
          notify(error.message);
        } finally {
          input.readOnly = !editable;
        }
      });
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `F${index + 1}`;
      button.addEventListener("click", () => send(expand(memories[index])));
      row.append(button, input);
      holder.append(row);
    });
    $("cw-send").addEventListener("click", () => { send($("cw-text").value); });
    $("cw-text").addEventListener("keydown", event => {
      if (event.key === "Enter") { event.preventDefault(); send($("cw-text").value); }
    });
    $("cw-stop").addEventListener("click", stop);
    document.addEventListener("keydown", event => {
      if (event.key === "Escape") { stop(); return; }
      const match = /^F([1-8])$/.exec(event.key);
      if (match && $("panel-cw").dataset.active === "true") { event.preventDefault(); send(expand(memories[Number(match[1]) - 1])); }
    });
  }

  // QSO book: entry, ADIF import/export, optional QRZ.com lookup and LoTW upload. Credentials and TQSL stay at the agent;
  // the console only sends the callsign to look up and an explicit click for the upload.
  function bindQso() {
    const status = text => setText($("qso-status"), text);
    let lookedUp = {};
    const fail = error => { status(""); notify(error.message); };

    function renderQso(data) {
      $("qso-lookup").disabled = !data.qrz.enabled;
      $("qso-lotw").disabled = !data.lotw.configured || data.pendingLotw === 0;
      setText($("qso-qrz-hint"), data.qrz.enabled ? "" : "La consulta QRZ.com está desactivada: se activa en el agente con tus credenciales.");
      setText($("qso-lotw-hint"), data.lotw.configured
        ? `Pendientes de subir a LoTW: ${data.pendingLotw}`
        : "Subida a LoTW: pendiente de fuente. Se activa en el agente con la ruta de TQSL y sus argumentos.");
      const { progress } = data;
      setText($("qso-progress"), `Contactos: ${data.total}. DXCC: ${progress.dxcc}. WAS: ${progress.was.worked}/${progress.was.total}. Locators: ${progress.grids}. POTA: ${progress.pota}.`);
      stationMap?.known(data.contacts.map(item => item.call));
      const list = $("qso-list");
      list.replaceChildren();
      if (!data.contacts.length) {
        const empty = document.createElement("li");
        empty.className = "empty";
        empty.textContent = "Sin contactos todavía.";
        list.append(empty);
        return;
      }
      for (const item of data.contacts) {
        const row = document.createElement("li");
        const time = document.createElement("time");
        time.textContent = item.utc.slice(0, 16).replace("T", " ");
        const text = document.createElement("span");
        text.translate = false;
        text.textContent = `${item.call} ${item.frequencyMHz} ${item.submode || item.mode} ${item.sent}/${item.received}${item.lotwSentAt ? " LoTW" : ""}`;
        row.append(time, text);
        list.append(row);
      }
    }

    async function refresh() {
      try { renderQso(await api("api/qso")); }
      catch (error) { if (error.status !== 404) fail(error); }
    }

    $("qso-fill").addEventListener("click", () => {
      const state = view.state;
      if (!state || !Number.isFinite(state.freq)) return;
      $("qso-freq").value = (state.freq / 1e6).toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
      $("qso-mode").value = state.mode || "";
    });
    $("qso-call").addEventListener("input", () => { lookedUp = {}; });
    $("qso-lookup").addEventListener("click", async () => {
      status("");
      try {
        const found = await api(`api/qrz/lookup?call=${encodeURIComponent($("qso-call").value.trim())}`);
        lookedUp = { state: found.state, country: found.country };
        if (found.grid) $("qso-grid").value = found.grid;
        setText($("qso-lookup-result"), [found.fname, found.name, found.qth, found.state, found.country, found.grid].filter(Boolean).join(" · "));
      } catch (error) { fail(error); }
    });
    $("qso-add").addEventListener("click", async () => {
      status("");
      const body = {
        call: $("qso-call").value, frequencyMHz: $("qso-freq").value, mode: $("qso-mode").value, sent: $("qso-sent").value,
        received: $("qso-rcvd").value, notes: $("qso-notes").value, gridsquare: $("qso-grid").value, ...lookedUp
      };
      try {
        const result = await api("api/qso", { method: "POST", body: JSON.stringify(body) });
        stationMap?.logged(body.call, body.gridsquare);
        status(result.dupe ? "QSO guardado. Repetido: ya contactado en esta banda y modo." : "QSO guardado.");
        notify("");
        for (const id of ["qso-call", "qso-notes", "qso-grid"]) $(id).value = "";
        setText($("qso-lookup-result"), "");
        lookedUp = {};
        await refresh();
      } catch (error) { fail(error); }
    });
    $("qso-import").addEventListener("change", async event => {
      const file = event.target.files[0];
      event.target.value = "";
      if (!file) return;
      status("");
      try {
        const result = await api("api/qso/import", { method: "POST", body: JSON.stringify({ adif: await file.text() }) });
        status(`ADIF importado: ${result.added} nuevos, ${result.skipped} ya estaban.`);
        notify("");
        await refresh();
      } catch (error) { fail(error); }
    });
    $("qso-export").addEventListener("click", async () => {
      status("");
      try {
        const response = await fetch("api/qso.adif", { headers: { Authorization: `Bearer ${token}`, "X-Client-Id": clientId } });
        if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || `Error ${response.status}`);
        saveFile("radicodex.adi", await response.text(), response.headers.get("Content-Type") || "text/plain");
        notify("");
      } catch (error) { fail(error); }
    });
    $("qso-lotw").addEventListener("click", async () => {
      if (!confirm("¿Subir a LoTW los contactos pendientes con tu TQSL local? TQSL gestiona tu certificado y su contraseña; esta consola no los ve.")) return;
      status("");
      try {
        const result = await api("api/lotw/upload", { method: "POST", body: JSON.stringify({ confirm: true }) });
        status(`TQSL ha terminado correctamente: ${result.uploaded} QSO.`);
        notify("");
        await refresh();
      } catch (error) { fail(error); }
    });
    return refresh();
  }

  const SIGNUP_MESSAGES = Object.freeze({
    "invalid-link": "Enlace de invitación no válido.",
    "invalid-label": "El nombre debe tener entre 1 y 40 caracteres.",
    expired: "La invitación ha caducado.",
    rejected: "Solicitud rechazada.",
    storage: "Este navegador no permite guardar la clave.",
    network: "No se puede conectar con la estación."
  });
  const signupMessage = error => SIGNUP_MESSAGES[error?.code] || SIGNUP_MESSAGES.network;
  const nextEvent = (node, type) => new Promise(resolve => node.addEventListener(type, resolve, { once: true }));
  const RENEW_MARGIN_MS = 60_000;

  // Resolves true once a session token is in memory (and renewing itself); false when the console must stay stopped.
  async function browserSession() {
    const lib = window.RadicodexSignup;
    if (!crypto.subtle) { notify(SIGNUP_MESSAGES.storage); return false; }
    const signup = lib.createSignup({
      subtle: crypto.subtle,
      fetchJson: async (path, body) => {
        const reply = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        let json = null;
        try { json = await reply.json(); } catch { /* empty body */ }
        return { status: reply.status, json };
      },
      store: lib.idbStore(),
      randomBytes: size => crypto.getRandomValues(new Uint8Array(size))
    });
    const parts = { form: $("signup-form"), wait: $("signup-wait"), forget: $("signup-forget") };
    const show = visible => {
      for (const [name, node] of Object.entries(parts)) node.hidden = !visible.includes(name);
      $("signup").hidden = !visible.length;
    };

    const adopt = value => {
      const first = !token;
      token = value;
      if (!first && view.events) connectEvents();
    };
    const BACKOFF_MIN_MS = 5000;
    const BACKOFF_MAX_MS = 60_000;
    let backoff = BACKOFF_MIN_MS;
    let expiresAt = Infinity;
    let lost = false;
    // Console controls stay hidden after a rejection; only the reload from "forget" restores them.
    // #signup lives inside main.console and holds the "forget" button, so hide its siblings instead of the whole container.
    const hideConsole = () => {
      for (const node of document.querySelector("main.console").children) if (node.id !== "signup") node.hidden = true;
    };
    const renew = async () => {
      try {
        const session = await signup.login();
        adopt(session.token);
        backoff = BACKOFF_MIN_MS;
        expiresAt = Date.now() + session.expiresInMs;
        if (lost) { lost = false; notify(""); }
        setTimeout(renew, Math.max(1000, session.expiresInMs - RENEW_MARGIN_MS));
      } catch (error) {
        if (error.code !== "rejected") {
          if (!lost && Date.now() > expiresAt) {
            lost = true;
            linkLost();
            notify(SIGNUP_MESSAGES.network);
          }
          setTimeout(renew, backoff);
          backoff = Math.min(backoff * 2, BACKOFF_MAX_MS);
          return;
        }
        hideConsole();
        token = "";
        view.events?.close();
        view.events = null;
        view.aliveAt = null;
        linkLost();
        notify(SIGNUP_MESSAGES.rejected);
        show(["forget"]);
        await nextEvent(parts.forget, "click");
        try { await signup.forget(); } catch { /* the reload shows the storage error */ }
        location.reload();
      }
    };

    async function enrolScreen() {
      show(["form"]);
      for (;;) {
        parts.form.querySelector("button").disabled = false;
        await nextEvent(parts.form, "submit");
        parts.form.querySelector("button").disabled = true;
        notify("");
        try {
          const linkValue = $("signup-link").value;
          $("signup-link").value = "";
          const { number, spki, wait } = await signup.enroll(linkValue, $("signup-label").value);
          $("signup-spki").textContent = spki;
          $("signup-number").textContent = number;
          show(["wait"]);
          const result = await wait();
          if (result === "active") return;
          notify(result === "rejected" ? "El administrador ha rechazado el alta." : SIGNUP_MESSAGES.expired);
        } catch (error) {
          notify(signupMessage(error));
        }
        show(["form"]);
      }
    }
    parts.form.addEventListener("submit", event => event.preventDefault());

    for (;;) {
      try {
        const session = await signup.login();
        adopt(session.token);
        expiresAt = Date.now() + session.expiresInMs;
        setTimeout(renew, Math.max(1000, session.expiresInMs - RENEW_MARGIN_MS));
        show([]);
        notify("");
        return true;
      } catch (error) {
        if (error.code === "none") {
          await enrolScreen();
        } else if (error.code === "rejected") {
          hideConsole();
          notify(SIGNUP_MESSAGES.rejected);
          show(["forget"]);
          await nextEvent(parts.forget, "click");
          try { await signup.forget(); } catch (forgetError) { notify(signupMessage(forgetError)); return false; }
          notify("");
        } else {
          notify(signupMessage(error));
          return false;
        }
      }
    }
  }

  async function init() {
    buildFrequency();
    buildSmeterScale();
    showFrequency(null);
    renderLog();
    bindTabs();
    bindSummary();
    $("foxsdr-refresh")?.addEventListener("click", async event => {
      const button = event.currentTarget;
      const output = $("foxsdr-status");
      const values = $("foxsdr-values");
      button.disabled = true;
      output.textContent = "Consultando FoxSDR…";
      values.hidden = true;
      try {
        const status = await api("api/foxsdr/status");
        output.textContent = status.faulted ? "FoxSDR: fallo" : status.running ? "FoxSDR: activo" : "FoxSDR: detenido";
        values.textContent = [status.frequencyHz == null ? null : `${status.frequencyHz} Hz`,
          status.mode, status.signalDb == null ? null : `${status.signalDb} dB`].filter(Boolean).join(" · ");
        values.hidden = !values.textContent;
      } catch {
        output.textContent = "FoxSDR no disponible.";
      } finally {
        button.disabled = false;
      }
    });
    bindTopbarMenu();
    if (desktopProxy && !token) {
      try {
        // desktopProxy pages live exactly at /remote-client/agt_…/, so ../../ reaches the desktop origin root.
        const reply = await fetch("../../api/remote-client/key", { method: "POST", cache: "no-store" });
        if (!reply.ok) throw new Error();
        const local = (await reply.json()).key;
        if (!/^[A-Za-z0-9_-]{43}$/.test(typeof local === "string" ? local : "")) throw new Error();
        token = local;
      } catch {
        notify("No se pudo iniciar el cliente local.");
        return;
      }
    }
    if (!token && sessionFromApp) await new Promise(resolve => { waitingForSession = resolve; });
    if (!token && browserSignup && !(await browserSession())) return;
    if (!token) {
      notify("Falta el token. Abre la dirección completa que muestra el agente (con #token=...).");
      return;
    }
    try {
      if (!(await bindRadioSelector())) return;
    } catch (error) {
      notify(error.message);
      return;
    }
    bindQuickMemories();
    bindFrontPicks();
    bindChannels();
    $("step-up").addEventListener("click", () => changeFreq(stepSize()));
    $("step-down").addEventListener("click", () => changeFreq(-stepSize()));
    $("bands").addEventListener("click", event => {
      const button = event.target.closest("button[data-band]");
      if (button) jumpToBand(button.dataset.band);
    });
    $("modes").addEventListener("click", event => {
      const button = event.target.closest("button[data-mode]");
      if (button) pickMode(button);
    });
    $("filters").addEventListener("click", event => {
      const button = event.target.closest("button[data-filter]");
      if (button) pickFilter(button);
    });
    $("lock").addEventListener("click", () => setLocked(!view.locked));
    bindPtt();
    bindAudio();
    bindScopeControls();
    bindDigital();
    bindCwDecode();
    bindTuner();
    bindKnobs();
    renderCrossMeter(null);
    bindLevels();
    bindSettings();
    bindQso();
    setLocked(read(sessionStorage, LOCK_KEY) === "1");
    try {
      const config = await api("api/config");
      const foxPanel = $("foxsdr-panel");
      if (foxPanel) foxPanel.hidden = config.foxsdr !== true;
      windowKeying = config.keying === "window";
      if (windowKeying) bindSecond();
      if (config.callsign) {
        setText($("callsign"), config.callsign);
        $("callsign").hidden = false;
      }
      await bindCw(config.callsign || "");
      showSpectrumPlaceholder(config.radioScope, config.audio?.rx);
      if (["sdrangel", "smartsdr"].includes(config.rfSpectrum)) void pollRfSpectrum(config.rfSpectrum);
    } catch (error) {
      notify(error.status === 401 ? "Token no válido." : error.message);
      return;
    }
    connectEvents();
    if (globalThis.RemoteRotorUI) globalThis.RemoteRotorUI.mount({ doc: document, api, token: () => token, clientId, notify });
    // Click-to-tune uses the same freq command as the frequency display; the panel can never key the radio.
    // Opens the log with the contact filled in; saving it is still the operator's press.
    const toLog = ({ call, grid, sent, received, freqHz }) => {
      $("qso-call").value = call;
      $("qso-call").dispatchEvent(new Event("input"));
      $("qso-grid").value = grid || "";
      $("qso-fill").click();
      if (freqHz) $("qso-freq").value = String(freqHz / 1e6);
      if (sent) { $("qso-mode").value = $("ftx-mode").value.toUpperCase(); $("qso-sent").value = sent; $("qso-rcvd").value = received || ""; }
      selectTab("qso", false, true);
      $("qso-call").focus();
    };
    let ftxQso = null;
    if (globalThis.RemoteMap) stationMap = globalThis.RemoteMap.mount({
      doc: document, storage: localStorage, onTune: hz => run({ cmd: "freq", value: hz }), onPick: item => ftxQso?.pick(item, $("ftx-mode").value),
      onLog: item => toLog({ call: item.call, grid: item.grid, freqHz: item.freqHz, sent: Number.isFinite(item.snr) ? String(item.snr) : "" })
    });
    if (globalThis.RemoteFtxQso) ftxQso = globalThis.RemoteFtxQso.mount({ doc: document, storage: localStorage, grid: () => stationMap?.grid() || "", gridOf: call => stationMap?.book.get(call)?.grid, callsign: view.operatorCall || "", notify, onLog: toLog });
    $("map-home").addEventListener("change", () => ftxQso?.show());
    if (globalThis.RemoteFtxUI) ftxUi = globalThis.RemoteFtxUI.mount({ doc: document, api, notify, canTransmit: () => Boolean(audio.on && Core.digitalTx(audio.hello, windowKeying) && audio.ws?.readyState === WebSocket.OPEN), txReason: () => audio.hello?.tx?.reason || "", onDecodes: (rows, mode) => { stationMap?.heard(rows, mode); ftxQso?.heard(rows, mode); }, onMode: mode => ftxQso?.setMode(mode), onPick: (row, mode) => ftxQso?.pick(row, mode), rowKind: message => ftxQso?.kind(message) || "", onSent: (message, mode) => stationMap?.sent(message, mode) });
    if (globalThis.RemoteDxUI) globalThis.RemoteDxUI.mount({ doc: document, api, notify, tune: hz => run({ cmd: "freq", value: hz }), onSpots: (spots, status) => stationMap?.spots(spots, status) });
    if (globalThis.RemoteQmxUI) globalThis.RemoteQmxUI.mount({ doc: document, api, run, notify, getState: () => view.state });
    if (globalThis.RemoteDashboard) globalThis.RemoteDashboard.mount({ doc: document, api, notify });
    measureLatency();
    setInterval(measureLatency, 3000);
    setInterval(watchLink, 1000);
  }

  init();
})();
