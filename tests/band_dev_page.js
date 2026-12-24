/* Runs the script of web/band_dev.html against the pretend band.
 * Checks the whole path: greeting, pairing, encrypted questions, heart rate, that no secret is logged, and that nothing is sent anywhere.
 * Run: node tests/band_dev_page.js
 */
"use strict";
const assert = require("node:assert/strict"), { H, b, els, lines, asked, el, store, hr, notify, LINK, write, gatt, open, name, refuse } = require("./fake_phone.js");
globalThis.Box = new Proxy({}, { get() { throw new Error("the developer page must not send"); } }); // even with a clinic registered on this phone
store["vital.clinic"] = JSON.stringify({ key: "k", since: 0, sent: 0, sign: {} });
open("band_dev.html");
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
    assert.ok(/読み終わった/.test(all)); assert.ok(!/423a|c0033a/.test(all)); // counts only, no values
    hr.fire(Uint8Array.of(0, 72)); assert.equal(String(els.bpm.textContent), "72");
    await els.agree.onclick(); assert.equal(asked.pop(), "1,48"); // sent only by the button
    const before = lines.length; globalThis.prompt = () => "１７０、60, 50"; await els.body.onclick(); assert.equal(asked.pop(), "7,2");
    assert.deepEqual(lines.slice(before).filter((l) => /170|aa013c|, 60/.test(l)), []); // what was typed is not in the log
    assert.equal(/前回の合鍵/.test(all), round === 2);
    for (const secret of [store["band.token.d1"], H.hex(b.key), "SERIAL123", H.hex(new TextEncoder().encode("SERIAL123"))]) assert.ok(!all.includes(secret), "secret in the log");
  }
  // Broadcasting the heart rate: another name, and our own talk stays unanswered.
  name("HUAWEI Band HR-TEST"); lines.length = asked.length = 0; hr.l.length = 0; await new Promise((r) => setTimeout(r, 60));
  await els.go.onclick(); hr.fire(Uint8Array.of(1, 88, 0));
  assert.equal(String(els.bpm.textContent), "88"); assert.match(lines.join("\n"), /時計の画面に戻して/); assert.deepEqual(asked, []);
  // A PC does not offer to take the band.
  navigator.userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"; els.go.hidden = false; lines.length = 0;
  // The way out: the file is exactly what is kept.
  { let made = null, file = ""; const old = [document.createElement, URL.createObjectURL, URL.revokeObjectURL], before = lines.length;
    document.createElement = (n) => (n === "a" ? { click() { file = this.download; } } : el()); URL.createObjectURL = (x) => { made = x; return "blob:x"; }; URL.revokeObjectURL = () => {};
    els.out.onclick(); document.createElement = old[0]; URL.createObjectURL = old[1];
    assert.equal(file, "vital_records.json"); assert.equal(await made.text(), store["band.records"]); assert.ok(Object.keys(JSON.parse(await made.text()).minutes).length > 0); assert.equal(lines.length, before + 1); }
  open("band_dev.html");
  assert.equal(els.go.hidden, true); assert.ok(/スマホ/.test(lines.join("")));
  process.exitCode = 0; setTimeout(() => process.exit(), 10);
  console.log("ok: developer page pairs, talks encrypted, shows the heart rate, reconnects, keeps secrets out of the log, sends nothing");
})().catch((e) => { console.error(e); process.exit(1); });
