/* Runs the script of web/clinic.html on a pretend page: the list, one person, and the table of people and bands.
 * Run: node tests/clinic_page.js */
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
globalThis.crypto ??= require("node:crypto").webcrypto; globalThis.fetch = async () => { throw new Error("no server in this test"); }; // tests/box.js and tests/box_chrome.sh have one
const R = require("../web/records.js"), K = require("../web/clinic.js"); require("../web/box.js"); require("../web/qr.js"); let kept = require("./memory_inbox.js")();
const code = fs.readFileSync(path.join(__dirname, "../web/clinic.html"), "utf8").match(/<script>\n([\s\S]*?)<\/script>/)[1];
function open(hash, box = {}) {
  const el = () => ({ innerHTML: "", textContent: "", dataset: {}, hidden: false, onclose: null, addEventListener() {}, setAttribute() {}, focus() {}, querySelectorAll: () => [], querySelector: () => el() }), els = {}, on = {};
  const store = { getItem: (k) => box[k] ?? null, setItem: (k, v) => { box[k] = v; }, removeItem: (k) => { delete box[k]; } };
  const doc = { title: "", getElementById: (i) => (els[i] ??= el()) };
  new Function("document", "localStorage", "location", "addEventListener", "setInterval", "scrollTo", "window", code)(doc, store, { hash, href: "https://example.test/clinic.html" }, (e, f) => { on[e] = f; }, () => {}, () => {}, { name: "" });
  return { html: els.main.innerHTML, title: doc.title, box, els };
}
// In a browser there is no require(): each page has to load the parts in this order.
for (const f of ["clinic.html", "live.html"]) assert.deepEqual([...fs.readFileSync(path.join(__dirname, "../web", f), "utf8").matchAll(/<script src="(\w+)\.js/g)].map((m) => m[1]), ["huawei", "records", "clinic", "box", "inbox", ...(f === "clinic.html" ? ["qr"] : [])], f);
const count = (s, x) => s.split(x).length - 1;
let p = open("");
assert.match(p.html, /確認が要る患者さんは 6 人です/); assert.equal(count(p.html, "<tr data-id"), 10); assert.equal(count(p.html, 'class="dummy">見本'), 10); assert.equal(count(p.html, "live.html?band=DUMMY-"), 10);
for (let i = 1; i <= 10; i++) assert.match(open("#DUMMY-" + String(i).padStart(2, "0")).html, /<h1>.+<\/h1> <span class="dummy">見本/);
// A real person: on the same list, without the tag; a name is shown as text, never run as HTML, and never put in an address.
const now = Date.now(), t = K.table({ getItem: () => null }, now); t["BAND-07"] = { ...K.NOBODY, name: "<i>名</i>" }; t["DUMMY-01"].name = "改名";
const box = { [K.KEY]: JSON.stringify(t) };
p = open("", box); assert.equal(count(p.html, "<tr data-id"), 11); assert.equal(count(p.html, 'class="dummy">見本'), 10); // renaming does not take a dummy's tag away
assert.match(p.html, /<a href="clinic\.html#BAND-07" target="vital-BAND-07">&lt;i&gt;名&lt;\/i&gt;<\/a>/); assert.ok(!p.html.includes("<i>名")); assert.match(p.html, /href="live\.html\?band=DUMMY-01" target="vital-DUMMY-01">改名/);
assert.ok(!/<h1>[^\n]*dummy/.test(open("#BAND-07", box).html));
// The list is the table. A band that this browser has read by itself adds nobody, and every row can be deleted.
p = open("", { ...box, [R.KEY]: JSON.stringify(K.records(K.patients(now)[1], now)) }); assert.equal(count(p.html, "<tr data-id"), 11); assert.equal(count(p.html, "data-del="), 11); assert.ok(!/data-del="[^"]+" *disabled/.test(p.html));
// Create, update, delete on the list, with the buttons themselves.
(async () => {
  const tick = () => new Promise((r) => setTimeout(r, 60)), press = { preventDefault() {}, target: { form: { reportValidity: () => true } } };
  const doing = async (box, answer = true, hash = "") => { // a page whose buttons can be found again
    const made = {}, el = (k) => (made[k] ??= { innerHTML: "", textContent: "", value: "", dataset: {}, onclose: null, addEventListener() {}, setAttribute() {}, focus() {}, click() {}, close() {}, showModal() {}, scrollIntoView() {}, querySelector: (q) => el("q" + q), querySelectorAll(q) {
      const m = /^\[(data-(see|edit|del))\]$/.exec(q); return m ? [...this.innerHTML.matchAll(new RegExp(m[1] + '="([^"]+)"', "g"))].map((x) => { const e = el(m[2] + x[1]); e.dataset[m[2]] = x[1]; return e; }) : []; } });
    const store = { getItem: (k) => box[k] ?? null, setItem: (k, v) => { box[k] = v; }, removeItem: (k) => { delete box[k]; } };
    new Function("document", "localStorage", "location", "addEventListener", "setInterval", "scrollTo", "window", "confirm", code)({ title: "", getElementById: el }, store, { hash, href: "https://example.test/clinic.html" }, () => {}, () => {}, () => {}, { name: "" }, () => answer);
    await tick(); return { el, html: () => el("main").innerHTML, load: async (button, text) => { el(button).onclick(); el("file").files = [{ text: async () => text }]; await el("file").onchange(); } };
  };
  const fill = (d, o) => { for (const k of ["name", "age", "why", "visit"]) d.el("e-" + k).value = o[k] || ""; };
  const now = Date.now(), box = {}, file = JSON.stringify(K.records(K.patients(now)[1], now)), row = (b) => JSON.parse(box[K.KEY])[b], n = (b) => Object.entries(kept.months).filter(([k]) => k.startsWith(b + "/")).reduce((a, [, m]) => a + Object.keys(m.minutes).length, 0);
  let d = await doing(box); const add = async (name) => { d.el("add").onclick(); fill(d, { name }); await d.el("e-ok").onclick(press); assert.match(d.el("qrbox").innerHTML, /<svg[\s\S]*写して/); await tick(); d.el("q-end").onclick(); d.el("qrbox").onclose?.(); };
  await add("一人目"); const k1 = row("BAND-01").key; assert.match(k1, Box.KEY); assert.match(d.html(), /控えがまだです（1 人分）/);
  d.el("editBAND-01").onclick(); await d.load("e-more", file); assert.ok(n("BAND-01") > 100);
  let html = d.html(); assert.deepEqual([...html.matchAll(/data-bpm="([^"]+)"/g)].map((m) => m[1]), ["DUMMY-06"]); assert.match(html, /DUMMY-01[\s\S]*分前/); /* a heart rate only for who is showing it now */ assert.equal(count(html, "<tr data-id"), 11); assert.equal(count(html, 'class="dummy">見本'), 10); assert.match(html, /live\.html\?band=BAND-01/); assert.match(html, /サーバーにつながらない/); // no server here: it says so, and still shows what it has
  const was = n("BAND-01"); for (const bad of ["x", "[]", "{}", '{"minutes":{"a":{}},"sleep":{}}', '{"minutes":{},"sleep":{}}', JSON.stringify({ minutes: {}, sleep: { [now]: { start: 1, end: 2, stages: [[1, 2, "<b>"]] } } })]) { d.el("editBAND-01").onclick(); await d.load("e-more", bad); assert.match(d.html(), /読み込めませんでした/); }
  d.el("editBAND-01").onclick(); await d.load("e-more", file); assert.equal(n("BAND-01"), was); // the same file twice changes nothing
  fill(d, { name: "新しい名前", age: "61", visit: "2027-01-05" }); d.el("e-no").onclick(); assert.equal(row("BAND-01").name, "一人目"); await d.el("e-ok").onclick(press);
  assert.deepEqual(row("BAND-01"), { name: "新しい名前", age: 61, why: "", visit: "2027-01-05", key: k1, phone: null }); // only "save" saves
  await add("二人目"); assert.notEqual(row("BAND-02").key, k1);
  { const t = JSON.parse(box[K.KEY]); t["BAND-02"].phone = "p".repeat(43) + "." + "q".repeat(43); box[K.KEY] = JSON.stringify(t); const old = row("BAND-02").key; d.el("editBAND-02").onclick(); await d.el("e-qr").onclick(); d.el("q-end").onclick(); assert.notEqual(row("BAND-02").key, old); assert.equal(row("BAND-02").phone, null); } // another phone: new keys
  box["clinic.notes"] = JSON.stringify({ "BAND-01": { memo: "m" }, "DUMMY-01": { memo: "d" } });
  await (await doing(box, false)).el("delBAND-01").onclick(); assert.ok(row("BAND-01") && n("BAND-01") === was); // "cancel" deletes nothing
  d = await doing(box); assert.match(d.html(), /新しい名前/); await d.el("delBAND-01").onclick(); await d.el("delDUMMY-01").onclick();
  assert.equal(n("BAND-01"), 0); assert.deepEqual(JSON.parse(box["clinic.notes"]), {}); assert.ok(!/data-id="(BAND-01|DUMMY-01)"/.test(d.html())); assert.equal(count(d.html(), "<tr data-id"), 10);
  d.el("dummies").onclick(); assert.match(d.html(), /DUMMY-01/);
  box[K.FILES] = JSON.stringify({ "BAND-09": JSON.parse(file) }); { const t = JSON.parse(box[K.KEY]); t["BAND-09"] = { ...K.NOBODY, name: "前の版の人" }; box[K.KEY] = JSON.stringify(t); }
  d = await doing(box); assert.equal(box[K.FILES], undefined); assert.ok(n("BAND-09") > 100); assert.match(d.html(), /前の版の人/); // moved out of the small store
  console.log("ok: add, add from a file, edit, register again, delete, bring the dummies back; refuses other files; moves the old store");
})().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
