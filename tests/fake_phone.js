/* A pretend phone (page elements, storage, Web Bluetooth) with a pretend band behind it. Used by band_page.js and band_dev_page.js. */
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const H = require("../web/huawei.js"); require("../web/hichain.js"); require("../web/records.js"); require("../web/link.js"); require("../web/stress.js");
const { band } = require("./huawei_hichain.js");
const b = band(Uint8Array.of(1, 2, 3, 4, 5, 6)), els = {}, lines = [], asked = [];
const el = () => ({ append(x) { lines.push(x.textContent); }, textContent: "", disabled: false });
const keptBand = require("./band_records.js").store((sv, c, b, raw) => setTimeout(async () => { // file blocks go in the clear, the rest sealed
  for (const f of H.frames(sv, c, raw ? b : await H.seal(b, band_key(), H.random(16), true))) notify.fire(f); }, 1));
const band_key = () => b.key;
window_beats(); function window_beats() { const R = globalThis.BandRecords; R.BEATS.ms = 60; R.BEATS.offer = 30; }
const store = {}; let bandName = "HUAWEI Band 11-TEST";
globalThis.window = globalThis; globalThis.location = { hash: "", pathname: "/band.html" }; globalThis.addEventListener = () => {}; globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
globalThis.document = { body: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false } }, getElementById: (i) => (els[i] ??= el()), createElement: el, documentElement: { scrollHeight: 0, scrollTop: 0, clientHeight: 0 } };
const chr = () => { const l = []; return { l, addEventListener: (_, f) => l.push(f), startNotifications: async () => {}, fire: (u8) => l.forEach((f) => f({ target: { value: new DataView(u8.slice().buffer) } })) }; };
const notify = chr(), hr = chr(), reader = new H.Reader();
const LINK = H.unhex("0101020202 03fe 0302 01ef 0402 0000 0512 000196f4d21cb0169b749040fa68603a6554 070104 090100");
let busy = false;
const write = { async writeValueWithoutResponse(f) {
  if (busy) throw new Error("GATT operation already in progress."); // as the real phone does
  busy = true; await new Promise((r) => setTimeout(r, 3)); busy = false;
  assert.ok(f.length <= 512);
  for (const m of reader.push(f)) {
    let body;
    if (m.command === 1 && m.service === 1) body = LINK;
    else if (m.service === 1 && [0x33, 0x2c, 0x28].includes(m.command)) body = H.tlvEncode([...await b.request(m.service, m.command, m.body), ...(m.command === 0x33 ? [[5, new TextEncoder().encode("SERIAL123")], [9, new TextEncoder().encode("SERIAL123")]] : [])]);
    else {
      assert.ok(H.tlvGet(H.tlvDecode(m.body), 0x7c) || (m.service === 0x2c && m.command === 4), "sent in the clear: " + m.command); // only "give me this block", when the band says so
      const plain = await H.open(m.body, b.key, true); asked.push(m.service + "," + m.command);
      const from = keptBand(m.service, m.command, plain);
      if (from === null) continue;
      if (from) { for (const f of H.frames(m.service, m.command, await H.seal(from, b.key, H.random(16), true))) setTimeout(() => notify.fire(f), 0); continue; }
      if (m.command === 0x10) { assert.deepEqual(H.tlvDecode(await H.open(m.body, b.key, true)).map(([t, v]) => [t, H.hex(v)]), [[2, ""], [8, "3134"], [0x10, "00"], [0x11, "5f5fa398"]]); continue; }
      if (m.command === 0x3e) for (const f of H.frames(1, 0x10, await H.seal(H.tlvEncode([2, 8, 0x0f, 0x10, 0x11].map((t) => [t, new Uint8Array(0)])), b.key, H.random(16), true))) notify.fire(f);
      const said = m.service === 1 ? { 2: () => [[2, H.tlvGet(H.tlvDecode(plain), 1).map(() => 1)]], 0x37: () => [[1, new Uint8Array(43).fill(255)]],
        3: () => [[0x81, H.tlvEncode(H.tlvDecode(H.tlvGet(H.tlvDecode(plain), 0x81)).map(([t, v]) => (t === 2 ? [2, v] : [4, v.map(() => 1)])))]] }[m.command] : null;
      if (m.service === 1 && m.command === 3) assert.ok(m.body.length < 1022 - 7);
      body = await H.seal(H.tlvEncode(said ? said() : m.command === 7 && m.service === 1 ? [7, 9, 0x1e, 0x22, 0x23, 0x29].map((t) => [t, new TextEncoder().encode(t === 7 ? "6.0.0" : "SERIAL123")]) : [[1, Uint8Array.of(76)]]), b.key, H.random(16), true);
    }
    for (const g of H.frames(m.service, m.command, body)) for (let i = 0; i < g.length; i += 100) setTimeout(() => notify.fire(g.slice(i, i + 100)), 0);
  }
} };
const svc = { getCharacteristic: async (u) => (u === H.WRITE ? write : u === H.NOTIFY ? notify : hr), uuid: "x" };
globalThis.addEventListener = () => {};
let refuse = 1; // the first try fails, as the real band did
const gatt = { disconnect() {}, connect: async () => { if (refuse-- > 0) throw new Error("Connection attempt failed."); notify.l.length = 0; return gatt; } /* a new connection has new characteristics */, getPrimaryServices: async () => [svc], getPrimaryService: async () => svc };
Object.defineProperty(globalThis, "navigator", { value: { userAgent: "Android", bluetooth: { requestDevice: async () => ({ name: bandName, id: "d1", gatt, addEventListener() {} }) } }, configurable: true });
// Runs the script of a page, as opening it does.
const open = (file) => (0, eval)(fs.readFileSync(path.join(__dirname, "../web", file), "utf8").match(/<script>([\s\S]*?)<\/script>/)[1]);
module.exports = { H, b, els, lines, asked, el, store, hr, notify, LINK, write, gatt, open, name: (n) => { bandName = n; }, refuse: (n) => { refuse = n; } };
