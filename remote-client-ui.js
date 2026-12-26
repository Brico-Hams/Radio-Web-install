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
    CONNECT_FAILED: "No se puede conectar con la estación. Si estás fuera de su red local, la estación necesita un relé: el titular lo configura en el panel y después hay que abrirla una vez desde su red.",
    CERT_INVALID: "El certificado de la estación está caducado o todavía no es válido.",
    AGENT_REFUSED: "La estación ha rechazado la invitación. Puede haber caducado.",
    SERVER_PROOF_INVALID: "La estación no ha demostrado conocer la invitación. El alta se ha cancelado.",
    ALREADY_ENROLLED: "Esta estación ya está guardada.",
    ADDRESS_INVALID: "La dirección no es válida. Usa una dirección de red local o un nombre .local.",
    SESSION_FAILED: "No se ha podido abrir la sesión con la estación.",
    CLIENT_REVOKED: "Este equipo ha sido retirado por el titular de la estación. Para volver a conectarte pide una invitación nueva y vuelve a darte de alta.",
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

  let consoleTrigger = null;
  function releaseConsole() {
    const frame = $("client-console-frame");
    try { frame.contentWindow?.dispatchEvent(new Event("radicodex-release")); } catch { /* Frame already closed. */ }
    frame.removeAttribute("src");
    $("client-console").hidden = true;
  }

  function openConsole(agentId, radio, trigger) {
    if (!/^agt_[0-9a-f]{16}$/.test(agentId) || !/^[A-Za-z0-9_-]{1,64}$/.test(radio)) return;
    releaseConsole();
    consoleTrigger = trigger;
    const url = `remote-client/${agentId}/?radio=${encodeURIComponent(radio)}`;
    $("client-console-tab").href = url;
    $("client-console").hidden = false;
    $("client-console-frame").src = url;
    $("client-console-close").focus();
    $("client-console").scrollIntoView({ block: "start" });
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
      if (station.spki) {
        const identity = el("details");
        identity.append(el("summary", "Huella SHA-256 de la clave del agente"),
          el("code", station.spki, { translate: "no" }));
        item.append(identity);
      }
      if (station.state === "active") {
        const choices = el("div", undefined, { id: `radios-${station.agentId}`, hidden: "" });
        const radios = button("Radios", async () => {
          if (radios.getAttribute("aria-disabled") === "true") return;
          if (!choices.hidden) {
            choices.hidden = true;
            radios.setAttribute("aria-expanded", "false");
            return;
          }
          radios.setAttribute("aria-disabled", "true");
          let available;
          try {
            ({ stations: available } = await api("GET", `remote-client/${station.agentId}/api/v2/stations`));
          } finally {
            radios.removeAttribute("aria-disabled");
          }
          choices.replaceChildren();
          let hasIq = false;
          for (const group of available) {
            for (const radio of group.radios) {
              const row = el("div");
              const open = button(`${group.name} · ${radio}`, () => openConsole(station.agentId, radio, open));
              row.append(open);
              const modes = group.radioStates?.find(state => state.id === radio)?.iq || [];
              for (const [mode, label] of [["rtl0", "I/Q RTL-TCP"], ["sdrpp", "SDR++ Server"]]) {
                if (!modes.includes(mode)) continue;
                hasIq = true;
                row.append(button(label, async () => {
                  const { host, port } = await api("POST", "api/remote-client/iq/start", { agentId: station.agentId, radio, mode });
                  status(`${radio} · ${label} · ${host}:${port}`);
                }));
              }
              choices.append(row);
            }
          }
          if (!choices.childElementCount) choices.textContent = "No tienes radios asignadas.";
          if (hasIq) choices.append(button("Cerrar puente I/Q", async () => {
            await api("POST", "api/remote-client/iq/stop", {});
            status("Puente I/Q cerrado.");
          }));
          choices.hidden = false;
          radios.setAttribute("aria-expanded", "true");
        }, `Radios de ${name}`);
        radios.setAttribute("aria-controls", choices.id);
        radios.setAttribute("aria-expanded", "false");
        item.append(radios, choices);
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
        if ($("client-console-frame").getAttribute("src")?.startsWith(`remote-client/${station.agentId}/`)) releaseConsole();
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
    $("foxsdr-url").addEventListener("input", event => {
      const link = $("foxsdr-open");
      link.hidden = true;
      link.removeAttribute("href");
      try {
        const url = new URL(event.target.value);
        const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
        if (!(localHttp || url.protocol === "https:") || url.username || url.password) return;
        link.href = url.href;
        link.hidden = false;
      } catch {
        // The link stays hidden while the URL is incomplete.
      }
    });
    $("client-console-close").addEventListener("click", () => {
      releaseConsole();
      if (consoleTrigger?.isConnected) consoleTrigger.focus();
      else $("list-title").scrollIntoView({ block: "start" });
    });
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
