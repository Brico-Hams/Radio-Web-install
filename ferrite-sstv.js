(function (root) {
  "use strict";
  // SSTV pictures to send, written into Ferrite's own picture slots over the programming cable (DATA_WRITE: the firmware
  // refuses it on Bluetooth). A slot is a header sector and 320 x 256 RGB565 rows; the header goes last, so a broken
  // upload leaves an empty slot and never half a picture.
  const R = root.RadioWorkspace = root.RadioWorkspace || {};
  const req = name => (typeof module !== "undefined" ? require("./" + name + ".js") : R[{ "ferrite-backup": "FerriteBackup" }[name]]);

  const WIDTH = 320, LINES = 256, START = 0x15d000, SECTOR = 4096, SLOT_LEN = 41 * SECTOR, HEADER_LEN = 64, CHUNK = 64;
  const DATA_WRITE = 0x62, DATA_READ = 0x61, BUSY = 7, INVALID = 9;
  const LAYOUT = 3;

  class SstvError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
  const fail = (code, msg) => { throw new SstvError(code, msg); };
  const p32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  const slotAddr = slot => START + slot * SLOT_LEN;

  /** How many pictures to send this radio holds: one from 0.9.6, two from 0.9.12, none before or on another radio. */
  function sendSlots(hello) {
    const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(hello.version || "");
    if (!m || hello.model !== 1 || !hello.layout || hello.layout.own !== LAYOUT || hello.layout.found !== LAYOUT) return 0;
    const v = Number(m[1]) * 1e6 + Number(m[2]) * 1e3 + Number(m[3]);
    return v >= 9012 ? 2 : v >= 9006 ? 1 : 0;
  }
  function toRgb565(rgba) {
    if (rgba.length !== WIDTH * LINES * 4) fail("bad_picture", "La imagen debe medir 320 x 256.");
    const out = new Uint8Array(WIDTH * LINES * 2);
    for (let i = 0, o = 0; i < rgba.length; i += 4, o += 2) {
      const v = ((rgba[i] >> 3) << 11) | ((rgba[i + 1] >> 2) << 5) | (rgba[i + 2] >> 3);
      out[o] = v & 255; out[o + 1] = v >> 8;
    }
    return out;
  }
  function header(name) {
    const b = new Uint8Array(HEADER_LEN).fill(0xff);
    b.set([0x53, 0x53, 0x54, 0x56, 1, 2, 0, 0xfe, WIDTH & 255, WIDTH >> 8, LINES & 255, LINES >> 8]); // "SSTV", format, to send, no VIS, complete
    b.fill(0, 12, 40);
    const text = String(name || "").normalize("NFD").replace(/[^\x20-\x7e]/g, "").slice(0, 16);
    for (let i = 0; i < text.length; i++) b[20 + i] = text.charCodeAt(i);
    return b;
  }

  /** Writes a picture into slot 0 or 1 through an open LinkSession on the cable and checks it with the radio's own CRC. */
  async function upload(session, { slot = 0, pixels, name = "", onProgress = () => {} }) {
    const B = req("ferrite-backup");
    if (pixels.length !== WIDTH * LINES * 2) fail("bad_picture", "La imagen debe medir 320 x 256.");
    const hello = await session.hello();
    const slots = sendSlots(hello);
    if (!slots) fail("no_slots", `Ferrite ${hello.version || "?"} en esta radio no tiene huecos SSTV conocidos: hace falta un RT-950 Pro con la 0.9.6 o posterior.`);
    if (!Number.isInteger(slot) || slot < 0 || slot >= slots) fail("bad_slot", `Ferrite ${hello.version} solo tiene ${slots} hueco(s) para enviar.`);
    // Erasing again or programming the same bytes again changes nothing, so a lost answer is simply asked again.
    const ask = async (type, payload) => {
      for (let busy = 0, lost = 0; ;) {
        let r;
        try { r = await session.request(type, payload); }
        catch (e) { if (e.code !== "link_timeout" || ++lost > 3) throw e; await session.claim(); continue; }
        if (r.status === 0) return r.data;
        if (r.status === BUSY && ++busy < 1000) { await session.w.sleep(10); continue; }
        const why = r.status === INVALID ? " " + String.fromCharCode(...r.data) : "";
        fail("radio_" + r.status, `La radio no aceptó la imagen (estado ${r.status}${why}).`);
      }
    };
    const program = (addr, bytes) => ask(DATA_WRITE, Uint8Array.from([1, ...p32(addr), ...bytes]));
    const base = slotAddr(slot), total = SLOT_LEN / SECTOR + pixels.length / CHUNK;
    let done = 0;
    for (let a = base; a < base + SLOT_LEN; a += SECTOR) { await ask(DATA_WRITE, Uint8Array.from([0, ...p32(a)])); onProgress(++done, total); }
    for (let o = 0; o < pixels.length; o += CHUNK) {
      const part = pixels.subarray(o, o + CHUNK);
      if (part.some(v => v !== 0xff)) await program(base + SECTOR + o, part); // erased flash already reads 0xFF
      onProgress(++done, total);
    }
    for (let o = 0; o < pixels.length; o += 0x8000) {
      const part = pixels.subarray(o, o + 0x8000);
      const d = await ask(DATA_READ, Uint8Array.from([1, ...p32(base + SECTOR + o), ...p32(part.length)]));
      if (d.length < 4 || ((d[0] | (d[1] << 8) | (d[2] << 16) | (d[3] << 24)) >>> 0) !== B.crc32(0, part)) fail("verify", "La imagen guardada no coincide: el hueco queda vacío. Vuelve a enviarla.");
    }
    const h = header(name);
    await program(base, h);
    const back = await ask(DATA_READ, Uint8Array.from([0, ...p32(base), HEADER_LEN]));
    if (back.length !== HEADER_LEN || back.some((v, i) => v !== h[i])) fail("verify", "La cabecera de la imagen no se guardó bien. Vuelve a enviarla.");
    return { version: hello.version, slot };
  }

  const api = { WIDTH, LINES, SLOT_LEN, SstvError, slotAddr, sendSlots, toRgb565, header, upload };
  Object.assign(R, { FerriteSstv: api });
  if (typeof module !== "undefined") module.exports = api;

  function mountFerriteSstv() {
    const doc = root.document;
    if (!doc.getElementById("fx-sstv")) return;
    const $ = id => doc.getElementById(id);
    const set = text => { $("fx-sstv-status").textContent = text; };
    const canvas = $("fx-sstv-canvas"), send = $("fx-sstv-send");
    let name = "";
    $("fx-sstv-file").addEventListener("change", async e => {
      const file = e.target.files[0];
      send.disabled = true;
      if (!file) return;
      try {
        const img = await root.createImageBitmap(file);
        const scale = Math.max(WIDTH / img.width, LINES / img.height), w = img.width * scale, h = img.height * scale;
        const g = canvas.getContext("2d");
        g.fillStyle = "#000"; g.fillRect(0, 0, WIDTH, LINES);
        g.drawImage(img, (WIDTH - w) / 2, (LINES - h) / 2, w, h);
        name = file.name.replace(/\.[^.]*$/, "");
        send.disabled = false; set("Imagen lista.");
      } catch { set("Error: el navegador no pudo abrir esa imagen."); }
    });
    send.addEventListener("click", async () => {
      let port = null;
      send.disabled = true;
      try {
        const pixels = toRgb565(canvas.getContext("2d").getImageData(0, 0, WIDTH, LINES).data);
        port = await R.FerriteBackupUI.openSerial(root.navigator, { otherAdapter: $("fx-bk-other-adapter").checked });
        const B = R.FerriteBackup, session = new B.LinkSession(new B.Wire(port));
        set("Enviando la imagen. No quites el cable...");
        await session.claim();
        await upload(session, { slot: Number($("fx-sstv-slot").value), pixels, name, onProgress: (d, t) => { $("fx-sstv-progress").max = t; $("fx-sstv-progress").value = d; } });
        set("Imagen guardada y comprobada. En la radio, abre SSTV y búscala con las flechas.");
      } catch (e) { set("Error: " + (e && e.message ? e.message : String(e))); }
      finally { if (port) try { await port.close(); } catch { /* already gone */ } send.disabled = false; }
    });
  }
  R.mountFerriteSstv = mountFerriteSstv;
})(globalThis);
