/* Runs the script of web/band.html (the patient's page) against the pretend band, over pretend Web Bluetooth.
 * Run: node tests/band_page.js
 */
"use strict";
const assert = require("node:assert/strict"), { H, b, els, lines, asked, el, store, hr, notify, LINK, write, gatt, open, name, refuse } = require("./fake_phone.js");
const said = () => (store["band.log"] || "").split("\n"); // the page shows no log: it keeps one
refuse(0); open("band.html");
(async () => {
  assert.match(els.nowText.textContent, /QR コード/); assert.equal(els.go.hidden, true); // nobody has invited this phone: no button, only how to begin
  // As a patient: every state is told in plain words, and the button works again at the end.
  { const press = async () => { await new Promise((r) => setTimeout(r, 60)); await els.go.onclick(); }; name("HUAWEI Band 11-TEST"); const seen = [], sent = []; let hung = 0; const now = els.now; els.now = new Proxy(now, { set(o, k, v) { o[k] = v; if (k === "className") seen.push(v); return true; } });
    const texts = []; els.nowText = { set textContent(v) { texts.push(v); this.v = v; }, get textContent() { return this.v; } };
    store["vital.clinic"] = JSON.stringify({ key: "k", since: 0, sent: 0, sign: {} }); globalThis.Box = { open: async () => ({ id: "x" }), letter: async () => ({ sent: 5, text: "t" }), put: async () => { sent.push(1); return "ok"; } }; gatt.disconnect = () => { hung++; };
    const was = said().length; await press(); assert.equal(sent.length, 1); assert.equal(els.go.disabled, false); assert.ok(hung > 0); assert.equal(els.now.className, "done"); assert.equal(els.nowText.textContent, "病院に送りました");
    assert.deepEqual([...new Set(seen)], ["you", "busy", "done"]); for (const x of [/つなぐバンドをタップして/, /つないでいます/, /設定を整えて/, /読んでいます/, /病院に送っています/]) assert.ok(texts.some((t) => x.test(t)), String(x)); assert.ok(!texts.some((t) => /返事|件|0x/.test(t))); assert.ok(!/標準の心拍|購読/.test(said().slice(was).join()));
    globalThis.Box.put = async () => { throw new Error("offline"); }; await press(); assert.equal(els.now.className, "bad"); assert.equal(els.again.hidden, false); assert.equal(els.go.disabled, false);
    const pick = navigator.bluetooth.requestDevice; navigator.bluetooth.requestDevice = async () => { throw Object.assign(new Error("User cancelled"), { name: "NotFoundError" }); }; await press(); assert.equal(els.now.className, "you"); assert.match(els.nowText.textContent, /選ばれませんでした/); assert.equal(els.go.disabled, false);
    { // The band's broadcast screen is open: the same button shows the heart rate of this moment.
      name("HUAWEI Band HR-TEST"); const put = []; let cutNow; const pick0 = navigator.bluetooth.requestDevice = pick; globalThis.Box = { ...globalThis.Box, aside: async () => ({ id: "live" }), letter: async (_, id, will, data) => ({ sent: 1, text: { id, will, data } }), put: async (box, x) => { put.push(x); return "ok"; } };
      const wait = async (f) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(f(), String(f)); }; hr.l.length = 0; asked.length = 0; els.show = el(); els.unshow = el(); els.show.hidden = els.unshow.hidden = true;
      let run = press(); await wait(() => els.show.hidden === false); hr.fire(Uint8Array.of(0, 70)); assert.equal(put.length, 0); assert.match(els.nowText.textContent, /見せますか/); // nothing goes before "show"
      await new Promise((r) => setTimeout(r, 5)); els.show.onclick(); hr.fire(Uint8Array.of(0, 72)); await wait(() => els.unshow.hidden === false); hr.fire(Uint8Array.of(0, 73)); assert.equal(els.now.className, "show"); assert.equal(els.nowText.textContent, "♥ 73"); await new Promise((r) => setTimeout(r, 2100)); assert.ok(put.length >= 1 && put.every((x) => x.id === "live" && x.data.live.every(([t, v]) => v !== 70 && t >= x.will.since)));
      els.unshow.onclick(); await run; const last = put[put.length - 1]; assert.ok(last.will.until && last.data.live.length === 0); assert.equal(els.now.className, "done"); assert.equal(els.unshow.hidden, true); assert.equal(els.go.disabled, false); assert.deepEqual(asked, []);
      navigator.bluetooth.requestDevice = async () => ({ ...(await pick0()), addEventListener: (_, f) => { cutNow = f; } }); hr.l.length = 0; els.show.hidden = true; run = press(); await wait(() => els.show.hidden === false); els.show.onclick(); await wait(() => els.unshow.hidden === false); cutNow(); await run; assert.equal(els.nowText.textContent, "見せるのを終わりました"); // back to the clock: over
      navigator.bluetooth.requestDevice = pick0; name("HUAWEI Band 11-TEST"); globalThis.Box = { open: async () => ({ id: "x" }), letter: async () => ({ sent: 5, text: "t" }), put: async () => "ok" }; }
    { // After the records: the rhythm, only if pressed. Its values stay out of the log.
      const R = window.BandRecords, sent = []; R.BEATS.offer = 3000; globalThis.Box.letter = async (_, id, will, data) => { sent.push(data); return { sent: 5, text: "t" }; }; els.beat = el(); els.beat.hidden = true; const from = said().length, run = press();
      for (let i = 0; i < 300 && els.beat.hidden !== false; i++) await new Promise((r) => setTimeout(r, 10)); assert.equal(els.beat.hidden, false); assert.equal(els.nowText.textContent, "病院に送りました"); assert.ok(!asked.includes("25,1")); els.beat.onclick(); await run;
      assert.equal(els.nowText.textContent, "脈のリズムも、病院に送りました"); assert.equal(els.beat.hidden, false); assert.equal(els.go.hidden, true); assert.deepEqual(Object.values(sent.at(-1).beats)[0], [[800, 1], [810, 1], [1200, 2], [0, 0]]); assert.equal(asked.filter((x) => x === "25,1").length, 2);
      const log = said().slice(from).join("\n"); assert.match(log, /1 拍ごとの間隔: 4 件（使える 3 件/); assert.ok(!/040204b0|0402032a|[^0-9a-f](1200|810)[^0-9a-f]/.test(log), "beats in the log"); R.BEATS.offer = 30;
      // Away for longer than we stay connected: the button is still there, and one press connects and measures.
      els.go.hidden = false; await press(); assert.equal(els.beat.hidden, false); assert.equal(els.go.hidden, true); assert.equal(els.nowText.textContent, "病院に送りました"); let n = asked.filter((x) => x === "25,1").length;
      await els.beat.onclick(); assert.equal(asked.filter((x) => x === "25,1").length, n + 2); assert.equal(els.nowText.textContent, "脈のリズムも、病院に送りました"); assert.equal(els.beat.hidden, false);
      // It cannot connect again: only "connect" is left, as the words say.
      const pickOld = navigator.bluetooth.requestDevice; navigator.bluetooth.requestDevice = async () => { throw Object.assign(new Error("x"), { name: "NotFoundError" }); }; await els.beat.onclick(); assert.equal(els.beat.hidden, true); assert.equal(els.go.hidden, false); assert.equal(els.go.disabled, false); navigator.bluetooth.requestDevice = pickOld; }
    { let asked2 = 0; const kept2 = { ...(await pick()), name: "HUAWEI Band 11-KEPT" }; navigator.bluetooth.requestDevice = async () => { asked2++; return pick(); }; navigator.bluetooth.getDevices = async () => [{ name: "other" }, kept2]; globalThis.Box.put = async () => "ok"; BandLink.forget(false);
      await press(); assert.equal(asked2, 0); assert.equal(els.nowText.textContent, "病院に送りました"); // chosen before: no list
      kept2.gatt = { disconnect() {}, connect: async () => { throw new Error("out of range"); } }; const slow = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => slow(f, ms === 3000 ? 1 : ms, ...a); await press(); assert.equal(els.now.className, "bad"); assert.equal(asked2, 0); await press(); assert.equal(asked2, 1); assert.equal(els.nowText.textContent, "病院に送りました"); globalThis.setTimeout = slow; delete navigator.bluetooth.getDevices; } // it does not answer: the list comes back
    { const ok = LINK.slice(), at = LINK.findIndex((x, i) => x === 7 && LINK[i + 1] === 1 && LINK[i + 2] === 4); assert.ok(at > 0); LINK[at + 2] = 2; await press(); assert.equal(els.nowText.textContent, "このバンドには対応していません"); LINK.set(ok); } // it says so instead of "try again"
    let cut; navigator.bluetooth.requestDevice = async () => ({ ...(await pick()), addEventListener: (_, f) => { cut = f; } }); const w = write.writeValueWithoutResponse; write.writeValueWithoutResponse = async () => { cut(); }; const t0 = Date.now(); await press(); assert.equal(els.now.className, "bad"); assert.ok(Date.now() - t0 < 1000, "a lost link must be told at once"); assert.equal(els.go.disabled, false);
    write.writeValueWithoutResponse = w; navigator.bluetooth.requestDevice = pick; delete store["vital.clinic"]; gatt.disconnect = () => {}; }
  { const all = store["band.log"]; for (const secret of [store["band.token.d1"], H.hex(b.key), "SERIAL123"]) assert.ok(!all.includes(secret), "secret in the log"); }
  // The way out: the file is exactly what is kept.
  { let made = null, file = ""; const old = [document.createElement, URL.createObjectURL, URL.revokeObjectURL], before = said().length;
    document.createElement = (n) => (n === "a" ? { click() { file = this.download; } } : el()); URL.createObjectURL = (x) => { made = x; return "blob:x"; }; URL.revokeObjectURL = () => {};
    els.out.onclick(); document.createElement = old[0]; URL.createObjectURL = old[1];
    assert.equal(file, "vital_records.json"); assert.equal(await made.text(), store["band.records"]); assert.ok(Object.keys(JSON.parse(await made.text()).minutes).length > 0); assert.equal(said().length, before + 1); }
  // A PC does not offer to take the band.
  navigator.userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"; els.go.hidden = false; open("band.html"); assert.equal(els.go.hidden, true); assert.match(els.nowText.textContent, /スマホ/);
  process.exitCode = 0; setTimeout(() => process.exit(), 10);
  console.log("ok: patient page says whose turn it is, reads, sends, shows, measures the rhythm, reconnects");
})().catch((e) => { console.error(e); process.exit(1); });
