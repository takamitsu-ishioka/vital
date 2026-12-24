/* Runs the script of web/band.html against the pretend band, over pretend Web Bluetooth.
 * Checks the whole path: greeting, pairing, encrypted questions, heart rate, and that no secret is logged.
 * Run: node tests/band_page.js
 */
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const H = require("../web/huawei.js"); require("../web/hichain.js"); require("../web/records.js");
const { band } = require("./huawei_hichain.js");
const b = band(Uint8Array.of(1, 2, 3, 4, 5, 6)), els = {}, lines = [], asked = [];
const el = () => ({ append(x) { lines.push(x.textContent); }, textContent: "", disabled: false });
const keptBand = require("./band_records.js").store((sv, c, b, raw) => setTimeout(async () => { // file blocks go in the clear, the rest sealed
  for (const f of H.frames(sv, c, raw ? b : await H.seal(b, band_key(), H.random(16), true))) notify.fire(f); }, 1));
const band_key = () => b.key;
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
const html = fs.readFileSync(path.join(__dirname, "../web/band.html"), "utf8");
(0, eval)(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
(async () => {
  for (const round of [1, 2]) { // the second round reuses the stored token
    lines.length = asked.length = 0; document.getElementById("bpm").textContent = ""; notify.l.length = hr.l.length = 0;
    await els.go.onclick(); await new Promise((r) => setTimeout(r, 50));
    const all = lines.join("\n");
    assert.ok(!/失敗|読み解けない|in progress/.test(all), all); assert.equal(/1 回目/.test(all), round === 1);
    assert.ok(store["band.log"].includes("認証できた"));
    for (const x of ["1,7", "1,5", "1,8", "1,2", "1,3", "1,55", "26,5", "1,49", "1,63", "1,62", "1,18", "1,53", "1,26", "1,50", "12,1", "1,4", "1,16", "7,22", "7,23", "7,36", "7,35", "7,10", "7,11", "44,1", "52,1"]) assert.ok(asked.includes(x), "not sent: " + x);
    assert.ok(!asked.includes("1,48") && !asked.includes("7,2")); // the band may cut in at any time
    const r = window.BandRecords.load(localStorage); assert.equal(Object.keys(r.minutes).length, 4); assert.equal(Object.keys(r.sleep).length, 2); assert.equal(Object.keys(r.hrv).length, 1);
    assert.equal(els.now.className, "done"); assert.match(els.nowText.textContent, /読み終わりました/); assert.ok(/読み終わった/.test(all)); assert.ok(!/423a|c0033a/.test(all)); // counts only, no values
    hr.fire(Uint8Array.of(0, 72)); assert.equal(String(els.bpm.textContent), "72");
    await els.agree.onclick(); assert.equal(asked.pop(), "1,48"); // sent only by the button
    const before = lines.length; globalThis.prompt = () => "１７０、60, 50"; await els.body.onclick(); assert.equal(asked.pop(), "7,2");
    assert.deepEqual(lines.slice(before).filter((l) => /170|aa013c|, 60/.test(l)), []); // what was typed is not in the log
    assert.equal(/前回の合鍵/.test(all), round === 2);
    for (const secret of [store["band.token.d1"], H.hex(b.key), "SERIAL123", H.hex(new TextEncoder().encode("SERIAL123"))]) assert.ok(!all.includes(secret), "secret in the log");
  }
  // Broadcasting the heart rate: another name, and our own talk stays unanswered.
  bandName = "HUAWEI Band HR-TEST"; lines.length = asked.length = 0; hr.l.length = 0; await new Promise((r) => setTimeout(r, 60));
  await els.go.onclick(); hr.fire(Uint8Array.of(1, 88, 0));
  assert.equal(String(els.bpm.textContent), "88"); assert.equal(els.now.className, "bad"); assert.match(els.nowNext.textContent, /時計の画面に戻して/); assert.deepEqual(asked, []);
  // As a patient: every state is told in plain words, and the button works again at the end.
  { const press = async () => { await new Promise((r) => setTimeout(r, 60)); await els.go.onclick(); }; bandName = "HUAWEI Band 11-TEST"; const seen = [], sent = []; let hung = 0; const now = els.now; els.now = new Proxy(now, { set(o, k, v) { o[k] = v; if (k === "className") seen.push(v); return true; } });
    const texts = []; els.nowText = { set textContent(v) { texts.push(v); this.v = v; }, get textContent() { return this.v; } };
    store["vital.clinic"] = JSON.stringify({ key: "k", since: 0, sent: 0, sign: {} }); globalThis.Box = { open: async () => ({ id: "x" }), letter: async () => ({ sent: 5, text: "t" }), put: async () => { sent.push(1); return "ok"; } }; gatt.disconnect = () => { hung++; };
    const was = lines.length; await press(); assert.equal(sent.length, 1); assert.equal(els.go.disabled, false); assert.ok(hung > 0); assert.equal(els.now.className, "done"); assert.equal(els.nowText.textContent, "病院に送りました");
    assert.deepEqual([...new Set(seen)], ["you", "busy", "done"]); for (const x of [/つなぐバンドをタップして/, /つないでいます/, /設定を整えて/, /読んでいます/, /病院に送っています/]) assert.ok(texts.some((t) => x.test(t)), String(x)); assert.ok(!texts.some((t) => /返事|件|0x/.test(t))); assert.ok(!/標準の心拍|購読/.test(lines.slice(was).join()));
    globalThis.Box.put = async () => { throw new Error("offline"); }; await press(); assert.equal(els.now.className, "bad"); assert.equal(els.again.hidden, false); assert.equal(els.go.disabled, false);
    const pick = navigator.bluetooth.requestDevice; navigator.bluetooth.requestDevice = async () => { throw Object.assign(new Error("User cancelled"), { name: "NotFoundError" }); }; await press(); assert.equal(els.now.className, "you"); assert.match(els.nowText.textContent, /選ばれませんでした/); assert.equal(els.go.disabled, false);
    { // The band's broadcast screen is open: the same button shows the heart rate of this moment.
      bandName = "HUAWEI Band HR-TEST"; const put = []; let cutNow; const pick0 = navigator.bluetooth.requestDevice = pick; globalThis.Box = { ...globalThis.Box, aside: async () => ({ id: "live" }), letter: async (_, id, will, data) => ({ sent: 1, text: { id, will, data } }), put: async (box, x) => { put.push(x); return "ok"; } };
      const wait = async (f) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(f(), String(f)); }; hr.l.length = 0; asked.length = 0; els.show = el(); els.unshow = el(); els.show.hidden = els.unshow.hidden = true;
      let run = press(); await wait(() => els.show.hidden === false); hr.fire(Uint8Array.of(0, 70)); assert.equal(put.length, 0); assert.match(els.nowText.textContent, /見せますか/); // nothing goes before "show"
      await new Promise((r) => setTimeout(r, 5)); els.show.onclick(); hr.fire(Uint8Array.of(0, 72)); await wait(() => els.unshow.hidden === false); hr.fire(Uint8Array.of(0, 73)); assert.equal(els.now.className, "show"); assert.equal(els.nowText.textContent, "♥ 73"); await new Promise((r) => setTimeout(r, 2100)); assert.ok(put.length >= 1 && put.every((x) => x.id === "live" && x.data.live.every(([t, v]) => v !== 70 && t >= x.will.since)));
      els.unshow.onclick(); await run; const last = put[put.length - 1]; assert.ok(last.will.until && last.data.live.length === 0); assert.equal(els.now.className, "done"); assert.equal(els.unshow.hidden, true); assert.equal(els.go.disabled, false); assert.deepEqual(asked, []);
      navigator.bluetooth.requestDevice = async () => ({ ...(await pick0()), addEventListener: (_, f) => { cutNow = f; } }); hr.l.length = 0; els.show.hidden = true; run = press(); await wait(() => els.show.hidden === false); els.show.onclick(); await wait(() => els.unshow.hidden === false); cutNow(); await run; assert.equal(els.nowText.textContent, "見せるのを終わりました"); // back to the clock: over
      navigator.bluetooth.requestDevice = pick0; bandName = "HUAWEI Band 11-TEST"; globalThis.Box = { open: async () => ({ id: "x" }), letter: async () => ({ sent: 5, text: "t" }), put: async () => "ok" }; }
    { let asked2 = 0; const kept2 = { ...(await pick()), name: "HUAWEI Band 11-KEPT" }; navigator.bluetooth.requestDevice = async () => { asked2++; return pick(); }; navigator.bluetooth.getDevices = async () => [{ name: "other" }, kept2]; globalThis.Box.put = async () => "ok"; (0, eval)("forgetful = false");
      await press(); assert.equal(asked2, 0); assert.equal(els.nowText.textContent, "病院に送りました"); // chosen before: no list
      kept2.gatt = { disconnect() {}, connect: async () => { throw new Error("out of range"); } }; const slow = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => slow(f, ms === 3000 ? 1 : ms, ...a); await press(); assert.equal(els.now.className, "bad"); assert.equal(asked2, 0); await press(); assert.equal(asked2, 1); assert.equal(els.nowText.textContent, "病院に送りました"); globalThis.setTimeout = slow; delete navigator.bluetooth.getDevices; } // it does not answer: the list comes back
    { const ok = LINK.slice(), at = LINK.findIndex((x, i) => x === 7 && LINK[i + 1] === 1 && LINK[i + 2] === 4); assert.ok(at > 0); LINK[at + 2] = 2; await press(); assert.equal(els.nowText.textContent, "このバンドには対応していません"); LINK.set(ok); } // it says so instead of "try again"
    let cut; navigator.bluetooth.requestDevice = async () => ({ ...(await pick()), addEventListener: (_, f) => { cut = f; } }); const w = write.writeValueWithoutResponse; write.writeValueWithoutResponse = async () => { cut(); }; const t0 = Date.now(); await press(); assert.equal(els.now.className, "bad"); assert.ok(Date.now() - t0 < 1000, "a lost link must be told at once"); assert.equal(els.go.disabled, false);
    write.writeValueWithoutResponse = w; navigator.bluetooth.requestDevice = pick; delete store["vital.clinic"]; gatt.disconnect = () => {}; }
  // A PC does not offer to take the band.
  navigator.userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"; els.go.hidden = false; lines.length = 0;
  // The way out: the file is exactly what is kept.
  { let made = null, file = ""; const old = [document.createElement, URL.createObjectURL, URL.revokeObjectURL], before = lines.length;
    document.createElement = (n) => (n === "a" ? { click() { file = this.download; } } : el()); URL.createObjectURL = (x) => { made = x; return "blob:x"; }; URL.revokeObjectURL = () => {};
    els.out.onclick(); document.createElement = old[0]; URL.createObjectURL = old[1];
    assert.equal(file, "vital_records.json"); assert.equal(await made.text(), store["band.records"]); assert.ok(Object.keys(JSON.parse(await made.text()).minutes).length > 0); assert.equal(lines.length, before + 1); }
  (0, eval)(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
  assert.equal(els.go.hidden, true); assert.ok(/スマホ/.test(lines.join("")));
  process.exitCode = 0; setTimeout(() => process.exit(), 10);
  console.log("ok: page pairs, talks encrypted, shows the heart rate, reconnects, keeps secrets out of the log");
})().catch((e) => { console.error(e); process.exit(1); });
