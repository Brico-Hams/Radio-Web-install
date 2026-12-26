"use strict";
// QMX / QMX+ front panel of the remote shack console (GET api/qmx, commands "rit" and "clock").
// The idea and the set of readings come from QMX Manager (https://qmx-manager.com/, netVD, HB9HPG, GPL-3.0). Nothing here keys the radio.
(function (root) {
  const POLL_MS = 1000;

  const signed = value => (value > 0 ? `+${value}` : String(value));
  const ritText = rit => (rit ? (rit.on ? `${signed(rit.hz)} Hz` : "Apagado") : "--");
  const swrText = locked => (locked === true ? "Activada: la radio no transmite hasta quitarla en la propia radio." : locked === false ? "Sin activar" : "--");
  const gpsText = gps => (gps ? `${gps.locator} (${gps.lat.toFixed(4)}, ${gps.lon.toFixed(4)})` : "Sin posición");
  const clockText = clock => (clock ? `${clock.time} (${signed(clock.driftSeconds)} s)` : "--");

  function mount({ doc, api, run, notify, getState }) {
    const $ = id => doc.getElementById(id);
    const panel = $("qmx-panel");
    if (!panel) return null;
    let busy = false;
    const set = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };

    function render(info) {
      set("qmx-lcd", info.lcd ? `${info.lcd.slice(0, 16)}\n${info.lcd.slice(16)}` : "");
      const text = $("qmx-decoded");
      if (text.textContent !== info.decoded) { text.textContent = info.decoded; text.scrollTop = text.scrollHeight; }
      set("qmx-agc", info.agcDb === null ? "--" : `${info.agcDb} dB`);
      set("qmx-swr", swrText(info.swrLocked));
      set("qmx-rit-now", ritText(info.rit));
      set("qmx-gps", gpsText(info.gps));
      set("qmx-clock", clockText(info.clock));
    }

    async function poll() {
      const state = getState();
      panel.hidden = state?.panel !== "qmx";
      if (busy || panel.hidden || doc.hidden || state.ptt || $("panel-settings").dataset.active !== "true") return;
      busy = true;
      try { render(await api("api/qmx")); } catch { /* the console already shows a lost link */ } finally { busy = false; }
    }

    $("qmx-rit-set").addEventListener("click", () => {
      const hz = Number($("qmx-rit").value);
      if ($("qmx-rit").value.trim() === "" || !Number.isInteger(hz) || Math.abs(hz) > 9999) { notify("RIT no válido."); return; }
      run({ cmd: "rit", value: hz });
    });
    $("qmx-rit-off").addEventListener("click", () => run({ cmd: "rit", value: 0 }));
    $("qmx-clock-set").addEventListener("click", () => run({ cmd: "clock" }));
    root.setInterval(poll, POLL_MS);
    return { poll, render };
  }

  const exported = { mount, ritText, swrText, gpsText, clockText };
  root.RemoteQmxUI = exported;
  if (typeof module === "object" && module.exports) module.exports = exported;
})(typeof globalThis !== "undefined" ? globalThis : this);
