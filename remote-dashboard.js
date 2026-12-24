"use strict";
// Station board of the remote console (WEB-06): state, operator, turn and reservations of every radio this client may
// listen to. It only calls /api/v2/turns; nothing here can key a radio or take the control.
(function (root) {
  const POLL_MS = 5000; // well under the 30 s after which the station drops a silent client from the queue
  const STATE = Object.freeze({ rx: "Recibiendo", "rx-only": "Solo recepción", tx: "Transmitiendo", blocked: "Bloqueado", offline: "Sin conexión", maintenance: "En mantenimiento", unknown: "Estado desconocido" });
  const HOLDER = Object.freeze({ me: "Tienes el control", other: "Otro operador tiene el control" });

  function turnText(radio) {
    if (radio.offerMs !== null && radio.offerMs !== undefined) return "Es tu turno. Toma el control antes de un minuto.";
    if (radio.position > 0) return "Estás en la cola de turnos.";
    return "";
  }

  // The start typed as local time and the minutes, as the two instants the station expects; null when not valid.
  function reservationTimes(start, minutes) {
    const from = new Date(start).getTime();
    const length = Number(minutes);
    return start && Number.isFinite(from) && Number.isInteger(length) && length > 0 ? { start: from, end: from + length * 60_000 } : null;
  }

  function mount({ doc, api, notify }) {
    const board = doc.getElementById("station-board");
    const list = doc.getElementById("board-list");
    const form = doc.getElementById("board-form");
    if (!board || !list || !form) return null;
    const pick = doc.getElementById("board-radio");
    const state = { timer: null, offered: new Set(), text: "" };
    const node = (tag, text, props = {}) => Object.assign(doc.createElement(tag), { textContent: text, ...props });

    async function act(body) {
      try { await api("api/v2/turns", { method: "POST", body: JSON.stringify(body) }); } catch (error) { notify(error.message); }
      await poll();
    }
    function button(text, body, key) {
      const item = node("button", text, { type: "button" });
      item.dataset.key = key;
      item.addEventListener("click", () => { item.disabled = true; void act(body); });
      return item;
    }

    function row(radio, lan) {
      const item = node("li", "", { className: "board-radio" });
      const title = node("strong", radio.id);
      title.translate = false;
      item.append(title, node("span", STATE[radio.transmitting ? "tx" : radio.state] || STATE.unknown), node("span", HOLDER[radio.holder] || "Sin operador"));
      const turn = turnText(radio);
      if (turn) item.append(node("span", turn, { className: "board-turn" }));
      if (radio.waiting) {
        const waiting = node("span", "");
        waiting.append(node("span", "En espera:"), ` ${radio.waiting}`);
        item.append(waiting);
      }
      if (radio.control && radio.position > 0) item.append(button("Dejar el turno", { action: "leave", radio: radio.id }, `leave ${radio.id}`));
      else if (radio.control && lan && radio.holder === "other") item.append(button("Pedir turno", { action: "join", radio: radio.id }, `join ${radio.id}`));
      if (radio.reservations.length) {
        const slots = doc.createElement("ul");
        for (const slot of radio.reservations) {
          const line = doc.createElement("li");
          const time = node("span", `${new Date(slot.start).toLocaleString()} – ${new Date(slot.end).toLocaleTimeString()} `);
          time.translate = false;
          line.append(time, node("span", slot.mine ? "Tu reserva" : "Reservado"));
          if (slot.mine) line.append(button("Anular", { action: "cancel", radio: radio.id, id: slot.id }, `cancel ${slot.id}`));
          slots.append(line);
        }
        item.append(slots);
      }
      return item;
    }

    function render(info) {
      // The offer counts down in every reply: without it an unchanged board keeps its nodes and the keyboard focus.
      const text = JSON.stringify(info, (key, value) => (key === "offerMs" && value !== null ? 1 : value));
      if (text === state.text) return;
      state.text = text;
      const focused = list.contains(doc.activeElement) ? doc.activeElement.dataset.key : null;
      list.replaceChildren(...info.radios.map(radio => row(radio, info.lan)));
      if (focused) [...list.querySelectorAll("button")].find(item => item.dataset.key === focused)?.focus();
      const allowed = info.radios.filter(radio => radio.control).map(radio => radio.id);
      form.hidden = allowed.length === 0;
      if ([...pick.options].map(option => option.value).join() !== allowed.join()) {
        pick.replaceChildren(...allowed.map(id => { const option = node("option", id, { value: id }); option.translate = false; return option; }));
      }
    }

    async function poll() {
      let info;
      try { info = await api("api/v2/turns"); } catch (error) {
        // A single-radio agent has no turns: the board stays hidden and the question is not repeated.
        if (error.status === 404) { board.hidden = true; root.clearInterval(state.timer); state.timer = null; }
        return;
      }
      if (!Array.isArray(info?.radios)) return;
      board.hidden = false;
      render(info);
      for (const radio of info.radios) {
        if (radio.offerMs === null) state.offered.delete(radio.id);
        else if (!state.offered.has(radio.id)) { state.offered.add(radio.id); notify("Es tu turno. Toma el control antes de un minuto."); }
      }
    }

    form.addEventListener("submit", event => {
      event.preventDefault();
      const times = reservationTimes(doc.getElementById("board-start").value, doc.getElementById("board-minutes").value);
      if (!times) { notify("Indica el inicio y la duración de la reserva."); return; }
      void act({ action: "reserve", radio: pick.value, ...times });
    });
    state.timer = root.setInterval(poll, POLL_MS);
    void poll();
    return { poll, state };
  }

  const exported = { mount, turnText, reservationTimes, STATE, HOLDER, POLL_MS };
  root.RemoteDashboard = exported;
  if (typeof module === "object" && module.exports) module.exports = exported;
})(typeof globalThis !== "undefined" ? globalThis : this);
