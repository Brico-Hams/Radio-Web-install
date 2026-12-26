"use strict";
// FT8 list of the "digital" tab of the remote shack console (remote.html). It reads and toggles /api/ftx (remote-ftx.cjs).
// Picking a row only writes the messages of that contact (remote-ftx-qso.js). There is no auto-sequence. The only transmit control is one button: each click asks the central
// for exactly one transmission in the next slot (POST api/ftx/tx); nothing is queued, repeated or answered automatically.
(function (root) {
  const POLL_MS = 3000;
  const TX_INVALID = "Mensaje FT8 no válido";
  const TX_SCHEDULED = "Transmisión programada para la próxima ventana.";
  const NEEDS_CONTROL = "Hace falta ser el cliente activo con el control.";
  // Recent decodes judged for the clock warning, and the least number of them needed to trust the median.
  const RECENT_DECODES = 20;
  const MIN_DECODES = 3;
  const DT_WARN_SECONDS = 1;
  const CLOCK_WARNING = "Aviso: el reloj del PC de la estación probablemente está desajustado (la mediana del DT absoluto supera 1 s). Sincronizalo con un servidor de hora; el decodificador no corrige el DT ni el reloj.";

  const clock = utc => String(utc || "").slice(11, 19);

  // Median |DT| (s) of the most recent decodes, or null with too few of them.
  function medianAbsDt(decodes) {
    const values = (Array.isArray(decodes) ? decodes : []).slice(0, RECENT_DECODES)
      .map(item => Math.abs(Number(item && item.dt))).filter(Number.isFinite).sort((a, b) => a - b);
    if (values.length < MIN_DECODES) return null;
    const mid = values.length >> 1;
    return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
  }

  // Warning text when the median |DT| is above 1 s (PC clock probably off); warning only, nothing is corrected.
  function clockWarning(decodes) {
    const median = medianAbsDt(decodes);
    return median !== null && median > DT_WARN_SECONDS ? CLOCK_WARNING : "";
  }

  function statusText(info) {
    if (!info) return "No se pudo consultar el decodificador FT8.";
    if (info.available === false) return "FT8 no disponible: el agente no tiene audio de recepción.";
    const mode = (info.mode || "ft8").toUpperCase();
    if (!info.enabled) return mode + " apagado.";
    return info.stats && info.stats.slots > 0 ? mode + " activo: escuchando." : mode + " activo: esperando la primera ranura completa de " + (info.slotSeconds || 15) + " s.";
  }

  function mount({ doc, api, notify, canTransmit, txReason, onDecodes = () => {}, onSent = () => {}, onMode = () => {}, onPick = null, rowKind = () => "" }) {
    const toggle = doc.getElementById("ftx-toggle");
    const status = doc.getElementById("ftx-status");
    const modeSelect = doc.getElementById("ftx-mode");
    const list = doc.getElementById("ftx-list");
    if (!toggle || !status || !list) return null;
    const slots = doc.getElementById("ftx-slots");
    const dropped = doc.getElementById("ftx-dropped");
    const warning = doc.getElementById("ftx-clock-warning");
    const sendButton = doc.getElementById("ftx-tx");
    const sendMessage = doc.getElementById("ftx-tx-message");
    const sendSlot = doc.getElementById("ftx-tx-slot");
    const sendHz = doc.getElementById("ftx-tx-hz");
    const sendReason = doc.getElementById("ftx-tx-reason");
    const wsprHint = doc.getElementById("ftx-wspr-hint");
    const quick = modeSelect ? [...doc.querySelectorAll("#ftx-quick button")] : [];
    const state = { info: null, timer: null, sending: false };

    // Enabled while the audio link says this operator may transmit and the radio has an audio output (tx.allowed and tx.voice).
    // Without the control it stays enabled too: the send is an order and the central gives the control to its sender. Any other refusal is shown.
    function renderSend() {
      if (!sendButton) return;
      const mode = (modeSelect ? modeSelect.value : "ft8");
      const allowed = typeof canTransmit === "function" && canTransmit();
      const reason = !allowed && typeof txReason === "function" ? String(txReason() || "") : "";
      const needsControl = reason === NEEDS_CONTROL;
      sendButton.disabled = state.sending || !(allowed || needsControl) || !["ft8", "ft4", "ft2", "wspr"].includes(mode);
      if (sendSlot) sendSlot.disabled = mode === "wspr";
      if (sendMessage) sendMessage.placeholder = mode === "wspr" ? "EA5XXX IM98 37" : "CQ EA5XXX IN80";
      if (wsprHint) wsprHint.hidden = mode !== "wspr";
      if (sendReason) {
        const shown = sendButton.disabled && !state.sending && reason !== "" ? reason : "";
        sendReason.textContent = shown;
        sendReason.hidden = shown === "";
      }
    }

    async function transmit() {
      if (!sendButton || sendButton.disabled) return;
      const message = String(sendMessage ? sendMessage.value : "").trim();
      if (!message) { notify(TX_INVALID); return; }
      state.sending = true;
      renderSend();
      try {
        await api("api/ftx/tx", { method: "POST", body: JSON.stringify({ mode: (modeSelect ? modeSelect.value : "ft8").toUpperCase(), message, slot: sendSlot && sendSlot.value === "odd" ? "odd" : "even", audioHz: Number(sendHz ? sendHz.value : 1500) }) });
        notify(TX_SCHEDULED);
        onSent(message, modeSelect ? modeSelect.value : "ft8");
      } catch (error) { notify(error && error.message ? error.message : TX_INVALID); }
      finally { state.sending = false; renderSend(); }
    }

    function cell(text) {
      const td = doc.createElement("td");
      td.textContent = text;
      return td;
    }

    function row(item) {
      const tr = doc.createElement("tr");
      const text = cell(onPick ? "" : item.message);
      if (onPick) {
        const button = doc.createElement("button");
        button.type = "button";
        button.className = "ftx-pick";
        button.textContent = item.message;
        button.addEventListener("click", () => onPick(item, state.info?.mode || "ft8"));
        text.append(button);
      }
      tr.className = rowKind(item.message);
      tr.append(cell(clock(item.utc)), cell(String(item.snr)), cell(String(item.dt)), cell(String(item.hz)), text);
      return tr;
    }

    function render(info) {
      state.info = info;
      const on = Boolean(info && info.enabled);
      toggle.setAttribute("aria-pressed", String(on));
      if (modeSelect) {
        for (const option of modeSelect.options) option.disabled = info?.modes?.[option.value] === false;
        if (modeSelect.selectedOptions[0]?.disabled) modeSelect.value = info?.mode || "ft8";
        modeSelect.disabled = !info || info.available === false || info.controlAllowed === false || on;
        if (on || !modeSelect.value) modeSelect.value = info?.mode || "ft8";
      }
      // These also switch while receiving: only a mode the station lacks, or no control at all, turns one off.
      const blocked = !info || info.available === false || info.controlAllowed === false;
      for (const button of quick) {
        button.setAttribute("aria-pressed", String(modeSelect.value === button.dataset.ftx));
        button.disabled = blocked || info.modes?.[button.dataset.ftx] === false;
      }
      const mode = (on ? info?.mode || "ft8" : modeSelect?.value || "ft8").toUpperCase();
      toggle.textContent = (on ? "Detener " : "Activar ") + mode;
      toggle.disabled = !info || info.available === false || info.controlAllowed === false || (!on && modeSelect !== null && info.modes?.[modeSelect.value] === false);
      renderSend();
      status.textContent = statusText(info);
      if (slots) slots.textContent = String(info?.stats?.slots ?? 0);
      if (dropped) dropped.textContent = String((info?.stats?.dropped ?? 0) + (info?.stats?.skipped ?? 0));
      const decodes = Array.isArray(info?.decodes) ? info.decodes : [];
      if (warning) {
        const text = clockWarning(decodes);
        warning.textContent = text;
        warning.hidden = !text;
      }
      onDecodes(decodes, info?.mode || "ft8");
      if (decodes.length) list.replaceChildren(...decodes.map(row));
      else {
        const tr = doc.createElement("tr");
        const td = cell("Sin decodificaciones " + mode + " todavía.");
        td.colSpan = 5;
        tr.append(td);
        list.replaceChildren(tr);
      }
    }

    async function poll() {
      try { render(await api("api/ftx")); } catch { render(null); }
    }

    async function flip() {
      try {
        render(await api("api/ftx", { method: "POST", body: JSON.stringify({ enabled: !(state.info && state.info.enabled), ...(modeSelect ? { mode: modeSelect.value } : {}) }) }));
        notify("");
      } catch (error) { notify(error.message); }
    }

    modeSelect?.addEventListener("change", () => { render(state.info); onMode(modeSelect.value); });
    async function choose(mode) {
      if (!state.info?.enabled) { modeSelect.value = mode; render(state.info); onMode(mode); return; }
      if (state.info.mode === mode) return;
      try {
        render(await api("api/ftx", { method: "POST", body: JSON.stringify({ enabled: true, mode }) }));
        onMode(modeSelect.value);
        notify("");
      } catch (error) { notify(error.message); }
    }
    for (const button of quick) button.addEventListener("click", () => choose(button.dataset.ftx));
    toggle.addEventListener("click", flip);
    sendButton?.addEventListener("click", transmit);
    poll();
    state.timer = root.setInterval(poll, POLL_MS);
    return { poll, flip, render, transmit, state };
  }

  const exported = { mount, statusText, clock, medianAbsDt, clockWarning, CLOCK_WARNING, POLL_MS, TX_INVALID };
  root.RemoteFtxUI = exported;
  if (typeof module === "object" && module.exports) module.exports = exported;
})(typeof globalThis !== "undefined" ? globalThis : this);
