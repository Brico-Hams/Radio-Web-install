"use strict";
// Saved v2 stations on this PC (phase 1, task 7). Talks only to the local server; the agent session never reaches
// this page, and the local key is only used for this PC's own routes and the console it opens.
(() => {
  const $ = id => document.getElementById(id);
  let key = "";
  let polling = null;

  const ERRORS = {
    LINK_INVALID: "El enlace no es válido. Pide uno nuevo al administrador.",
    PIN_MISMATCH: "La clave de la estación no coincide con la guardada. No se ha enviado nada.",
    CONNECT_FAILED: "No se puede conectar con la estación.",
    AGENT_REFUSED: "La estación ha rechazado la invitación. Puede haber caducado.",
    SERVER_PROOF_INVALID: "La estación no ha demostrado conocer la invitación. El alta se ha cancelado.",
    ALREADY_ENROLLED: "Esta estación ya está guardada.",
    ADDRESS_INVALID: "La dirección no es válida. Usa una dirección de red local o un nombre .local.",
    SESSION_FAILED: "No se ha podido abrir la sesión con la estación.",
    STATION_NOT_ACTIVE: "La estación todavía no está activa."
  };
  const GENERIC = "No se ha podido completar la acción.";
  const STATES = { pending: "esperando confirmación", active: "activa", rejected: "rechazada", expired: "caducada", damaged: "dañada" };

  function el(tag, text, attrs = {}) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    return node;
  }

  function status(text) { $("client-status").textContent = text || ""; }

  async function api(method, route, body) {
    const headers = { Authorization: `Bearer ${key}` };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" });
    let json = null;
    try { json = await response.json(); } catch { /* empty */ }
    if (!response.ok) throw Object.assign(new Error(ERRORS[json?.code] || GENERIC), { code: json?.code });
    return json;
  }

  async function run(action) {
    status("");
    try { await action(); } catch (error) { status(error.message || GENERIC); }
  }

  function button(text, action, label) {
    const node = el("button", text, { type: "button" });
    if (label) node.setAttribute("aria-label", label);
    node.addEventListener("click", () => run(action));
    return node;
  }

  // The console opens in a new tab with the local key in the fragment, which is never sent to a server.
  function openConsole(agentId, radio) {
    window.open(`remote-client/${agentId}/?radio=${encodeURIComponent(radio)}#token=${encodeURIComponent(key)}&v=2`, "_blank", "noopener");
  }

  async function refresh() {
    const { stations } = await api("GET", "api/remote-client/stations");
    const list = $("stations");
    list.replaceChildren();
    $("list-empty").hidden = stations.length > 0;
    for (const station of stations) {
      const item = el("li");
      const name = station.host ? `${station.host}:${station.port}` : station.agentId;
      item.append(el("span", name, { translate: "no" }), el("span", STATES[station.state] || station.state, { class: "admin-badge" }));
      if (station.state === "active") {
        const choices = el("div");
        item.append(button("Radios", async () => {
          const { stations: available } = await api("GET", `remote-client/${station.agentId}/api/v2/stations`);
          choices.replaceChildren();
          for (const group of available) {
            for (const radio of group.radios) {
              const row = el("div");
              row.append(button(`${group.name} · ${radio}`, () => openConsole(station.agentId, radio)));
              const modes = group.radioStates?.find(state => state.id === radio)?.iq || [];
              for (const [mode, label] of [["rtl0", "I/Q RTL-TCP"], ["sdrpp", "SDR++ Server"]]) {
                if (!modes.includes(mode)) continue;
                row.append(button(label, async () => {
                  const { host, port } = await api("POST", "api/remote-client/iq/start", { agentId: station.agentId, radio, mode });
                  status(`${radio} · ${label} · ${host}:${port}`);
                }));
              }
              choices.append(row);
            }
          }
          if (!choices.childElementCount) choices.textContent = "No tienes radios asignadas.";
          else choices.append(button("Cerrar puente I/Q", async () => {
            await api("POST", "api/remote-client/iq/stop", {});
            status("Puente I/Q cerrado.");
          }));
        }, `Radios de ${name}`), choices);
      }
      if (station.state === "pending") {
        item.append(el("span", station.number, { translate: "no", class: "admin-number" }),
          button("Comprobar alta", async () => {
            const state = await checkEnrolment(station.agentId);
            status(state === "pending" ? "El administrador aún no ha confirmado el alta." : STATE_TEXT(state));
            await refresh();
          }, `Comprobar el alta de ${name}`));
      }
      if (station.state !== "damaged") {
        const host = el("input", undefined, { type: "text", id: `host-${station.agentId}`, value: station.host, autocomplete: "off", spellcheck: "false" });
        const port = el("input", undefined, { type: "number", id: `port-${station.agentId}`, value: String(station.port), min: "1", max: "65535" });
        item.append(el("label", "Dirección", { for: host.id }), host, el("label", "Puerto", { for: port.id }), port,
          button("Guardar dirección", async () => {
            await api("POST", "api/remote-client/address", { agentId: station.agentId, host: host.value.trim(), port: Number(port.value) });
            status("Dirección guardada. La clave de la estación se sigue comprobando.");
            await refresh();
          }, `Guardar dirección de ${name}`));
      }
      item.append(button("Eliminar", async () => {
        await api("POST", "api/remote-client/remove", { agentId: station.agentId });
        status("Estación eliminada de este PC.");
        await refresh();
      }, `Eliminar ${name}`));
      list.append(item);
    }
  }

  const STATE_TEXT = state => (state === "active" ? "Alta confirmada. Ya puedes abrir la estación." : "El alta no se ha completado.");
  const checkEnrolment = async agentId => (await api("POST", "api/remote-client/enroll-state", { agentId })).state;

  // An enrolment left pending when the page was closed: each one is asked once when the page opens.
  async function resumePending() {
    const { stations } = await api("GET", "api/remote-client/stations");
    let changed = false;
    for (const station of stations.filter(item => item.state === "pending")) {
      try { if (await checkEnrolment(station.agentId) !== "pending") changed = true; } catch { /* the button can ask again */ }
    }
    if (changed) await refresh();
  }

  // Asks every few seconds while the administrator confirms; it stops by itself after ten minutes.
  function watch(agentId) {
    clearInterval(polling);
    const until = Date.now() + 600_000;
    polling = setInterval(() => run(async () => {
      const { state } = await api("POST", "api/remote-client/enroll-state", { agentId });
      if (state !== "pending" || Date.now() > until) {
        clearInterval(polling);
        $("add-pending").hidden = true;
        status(STATE_TEXT(state));
        await refresh();
      }
    }), 3000);
  }

  document.addEventListener("DOMContentLoaded", () => run(async () => {
    key = (await (await fetch("api/remote-client/key", { method: "POST", cache: "no-store" })).json()).key;
    $("add-go").addEventListener("click", () => run(async () => {
      const link = $("add-link").value.trim();
      $("add-link").value = "";
      const { agentId, number } = await api("POST", "api/remote-client/enroll", { link, label: $("add-label").value.trim() || undefined });
      $("add-number").textContent = number;
      $("add-pending").hidden = false;
      await refresh();
      watch(agentId);
    }));
    await refresh();
    await resumePending();
  }), { once: true });
})();
