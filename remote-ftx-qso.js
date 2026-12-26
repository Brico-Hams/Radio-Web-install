"use strict";
// Standard messages of an FT8/FT4/FT2 contact, written out for the station the operator picks, as WSJT-X does (Tx1 to Tx6).
// It only writes the text: every transmission is one press of the operator (licence rule of data/ftx-ldpc174.json, no unattended contacts).
(function (root) {
  const { parse, gridPlace } = root.RemoteMap || require("./remote-map.js");
  const SLOT_MS = Object.freeze({ ft8: 15_000, ft4: 7_500, ft2: 3_750 });
  const CALL_KEY = "bricohams.remote.ftx.call";
  const CALL = /^[A-Z0-9/]{3,13}$/;

  const signed = db => { const n = Math.max(-30, Math.min(30, Math.round(db))); return `${n < 0 ? "-" : "+"}${String(Math.abs(n)).padStart(2, "0")}`; };

  // Without a station only the CQ can be written; without one's own callsign, nothing.
  function compose({ mine, grid = "", dx = "", report = -10, mode = "ft8" }) {
    const me = String(mine || "").trim().toUpperCase(), you = String(dx || "").trim().toUpperCase();
    if (!CALL.test(me)) return [];
    const square = gridPlace(grid) ? grid.trim().toUpperCase().slice(0, 4) : "";
    // WSPR has one message only: callsign, locator and power in dBm (37 = 5 W), which the operator corrects before sending.
    if (mode === "wspr") return square ? [{ id: "wspr", text: `${me} ${square} 37` }] : [];
    const cq = { id: "tx6", text: ["CQ", me, square].filter(Boolean).join(" ") };
    if (!CALL.test(you)) return [cq];
    const db = signed(Number.isFinite(report) ? report : -10);
    return [
      { id: "tx1", text: [you, me, square].filter(Boolean).join(" ") }, { id: "tx2", text: `${you} ${me} ${db}` }, { id: "tx3", text: `${you} ${me} R${db}` },
      { id: "tx4", text: `${you} ${me} RR73` }, { id: "tx5", text: `${you} ${me} 73` }, cq
    ];
  }

  // Which message follows the one just heard from the station, and the report it carried for us.
  function next(message, mine) {
    const found = parse(message);
    if (!found) return null;
    if (found.to !== String(mine || "").trim().toUpperCase() || !found.to) return { id: "tx1", received: null };
    const last = String(message).trim().toUpperCase().split(/\s+/).pop();
    const report = /^(R?)([+-]\d{2})$/.exec(last);
    if (report) return { id: report[1] ? "tx4" : "tx3", received: report[2] };
    if (["RRR", "RR73"].includes(last)) return { id: "tx5", received: null };
    return last === "73" ? { id: null, received: null } : { id: "tx2", received: null };
  }

  // The window after the one the station transmits in.
  function windowFor(utc, mode) {
    const at = Date.parse(utc), slot = SLOT_MS[mode];
    return slot && Number.isFinite(at) ? (Math.floor(at / slot) % 2 === 0 ? "odd" : "even") : null;
  }

  function mount({ doc, storage, grid, gridOf = () => "", callsign = "", notify = () => {}, onLog = () => {} }) {
    const $ = id => doc.getElementById(id);
    if (!$("ftx-messages")) return null;
    const mine = $("ftx-my-call"), dx = $("ftx-dx"), dxGrid = $("ftx-dx-grid"), report = $("ftx-report"), field = $("ftx-tx-message"), holder = $("ftx-messages");
    const state = { mode: "ft8", id: "tx6", received: "", seen: 0, list: [] };
    // The callsign of the signed-in operator wins: a shared browser must not write the messages of the previous one.
    mine.value = callsign;
    if (!callsign) try { mine.value = storage.getItem(CALL_KEY) || ""; } catch { /* storage may be denied */ }

    // `write`: put the chosen message in the field. A text typed by hand is left alone while the list only refreshes.
    function show(write = false) {
      const own = write || field.value.trim() === "" || state.list.some(item => item.text === field.value.trim());
      state.list = compose({ mine: mine.value, grid: grid(), dx: dx.value, report: Number.parseInt(report.value, 10), mode: state.mode });
      const chosen = state.list.find(item => item.id === state.id) ?? (state.mode === "wspr" ? state.list[0] : undefined);
      if (own && chosen) field.value = chosen.text;
      holder.replaceChildren(...state.list.map(item => {
        const button = doc.createElement("button");
        button.type = "button";
        button.translate = false;
        button.setAttribute("aria-pressed", String(item === chosen));
        const name = doc.createElement("b");
        name.textContent = item.id === "wspr" ? "WSPR" : item.id.replace("tx", "Tx ");
        button.append(name, ` ${item.text}`);
        button.addEventListener("click", () => { if (item.id !== "wspr") state.id = item.id; show(true); [...holder.children][state.list.findIndex(other => other.id === item.id)]?.focus(); });
        return button;
      }));
      $("ftx-qso-note").hidden = state.list.length > 0;
      $("ftx-log").disabled = !CALL.test(dx.value.trim().toUpperCase());
    }

    function follow(row, mode) {
      const step = next(row.message, mine.value);
      if (!step) return;
      if (step.id) state.id = step.id;
      if (step.received) state.received = step.received;
      state.seen = Date.parse(row.utc) || state.seen;
      const slot = windowFor(row.utc, mode);
      if (slot) $("ftx-tx-slot").value = slot;
    }

    // A row of the list or a station of the map.
    function pick(item, mode) {
      const found = item.message ? parse(item.message, mode) : { from: item.call, grid: item.grid };
      if (!found) return;
      if (found.from !== dx.value) { state.received = ""; dxGrid.value = ""; }
      dx.value = found.from;
      const square = found.grid || item.grid || gridOf(found.from);
      if (square) dxGrid.value = square;
      if (Number.isFinite(item.snr)) report.value = signed(item.snr);
      state.id = "tx1";
      if (item.message) follow(item, mode);
      if (Number.isFinite(item.hz) && item.hz >= 200 && item.hz <= 3000) $("ftx-tx-hz").value = String(Math.round(item.hz));
      show(true);
      if (!state.list.length) { notify("Escribe tu indicativo para preparar los mensajes."); mine.focus(); }
    }

    // The chosen station has called back: the message that follows is prepared, never sent.
    function heard(rows, mode) {
      const call = dx.value.trim().toUpperCase();
      if (!call) return;
      const row = rows.find(item => { const found = parse(item.message, mode); return found?.from === call && found.to === mine.value.trim().toUpperCase(); });
      if (!row || !(Date.parse(row.utc) > state.seen)) return;
      follow(row, mode);
      show();
    }

    mine.addEventListener("change", () => { mine.value = mine.value.trim().toUpperCase(); if (!callsign) try { storage.setItem(CALL_KEY, mine.value); } catch { /* storage may be denied */ } show(); });
    for (const input of [dx, dxGrid, report]) input.addEventListener("change", () => { input.value = input.value.trim().toUpperCase(); if (input === dx) { state.id = "tx1"; state.received = ""; } show(input === dx); });
    $("ftx-log").addEventListener("click", () => onLog({ call: dx.value.trim().toUpperCase(), grid: dxGrid.value.trim(), sent: report.value.trim(), received: state.received }));
    show();
    const kind = message => { const found = parse(message); return !found ? "" : found.to && found.to === mine.value.trim().toUpperCase() ? "mine" : found.cq ? "cq" : ""; };
    const setMode = mode => { state.mode = mode; show(state.list.some(item => item.text === field.value.trim())); };
    return { pick, heard, show, setMode, kind, state };
  }

  const api = { compose, next, windowFor, mount };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RemoteFtxQso = api;
})(typeof self !== "undefined" ? self : globalThis);
