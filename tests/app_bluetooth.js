/* app/bluetooth.js: the patient's page, inside the Android app, against the pretend band. Band.java is played by "phone" below.
 * Run: node tests/app_bluetooth.js
 */
"use strict";
const assert = require("node:assert/strict"), { H, els, asked, store, hr, notify, write, gatt, open, name, refuse } = require("./fake_phone.js");
const chrome = navigator.bluetooth, HR = "0000180d-0000-1000-8000-00805f9b34fb", BPM = "00002a37-0000-1000-8000-00805f9b34fb"; let handed = null, linked = false, busy = 0, picked = null, choose = true, stops = 0;
const say = (f, ...a) => setTimeout(() => __band[f](...a.map((x) => JSON.parse(JSON.stringify(x)))), 0), gone = () => { if (linked) { linked = false; say("event", "gone", "x"); } };
globalThis.AndroidBand = { async call(id, what, a, b, c) {
  assert.ok([a, b, c].every((x) => typeof x === "string") && typeof id === "number"); // only these pass into Java
  const one = async (f) => { assert.equal(busy, 0, "two at a time"); assert.ok(linked); busy++; try { await f(); } finally { busy--; } };
  try {
    let v = null;
    if (what === "known") v = picked ? [picked] : [];
    else if (what === "choose") { assert.deepEqual(JSON.parse(a), ["HUAWEI"]); assert.ok(JSON.parse(b).every((x) => x === H.SERVICE)); if (!choose) throw new Error("NotFoundError"); const d = await chrome.requestDevice(); v = picked = { id: "AA", name: d.name }; }
    else if (what === "connect") { assert.equal(a, "AA"); gone(); await gatt.connect(); linked = true; hr.l.length = 0; v = [{ uuid: H.SERVICE, has: [H.WRITE, H.NOTIFY] }, { uuid: HR, has: [BPM] }]; }
    else if (what === "handover") { v = handed; handed = null; }
    else if (what === "disconnect") { stops++; gone(); }
    else if (what === "notify") await one(async () => { const from = b === BPM ? hr : notify; assert.ok(b === BPM || b === H.NOTIFY); from.addEventListener("", (e) => { const d = Buffer.from(new Uint8Array(e.target.value.buffer)).toString("base64"); say("event", "value", a + " " + b + " " + d); }); });
    else if (what === "write") await one(() => { assert.equal(b, H.WRITE); return write.writeValueWithoutResponse(new Uint8Array(Buffer.from(c, "base64"))); });
    else throw new Error("unknown: " + what);
    say("done", id, null, v);
  } catch (e) { say("done", id, e.message, null); }
} };
const told = []; let agree = true, reloads = 0; globalThis.alert = (x) => told.push(x); globalThis.confirm = (x) => { told.push(x); return agree; }; location.reload = () => { reloads++; };
require("../app/bluetooth.js"); assert.notEqual(navigator.bluetooth, chrome);
(async () => {
  { // What Chrome hands over: made by the real button of band_dev.html, taken only if it is whole, agreed to, and nothing is here yet.
    const S = "AB".repeat(16), T = "cd".repeat(32), clinic = { key: "k".repeat(64), since: 5, sent: 7, sign: { kty: "EC", x: "x", y: "y", d: "d" } }, keep = { ...store };
    Object.assign(store, { "band.self": S, "band.token.chrome": T, "vital.clinic": JSON.stringify(clinic) }); const keys = Object.keys; Object.keys = (o) => keys(o === localStorage ? store : o); localStorage.removeItem = (k) => { delete store[k]; };
    open("band_dev.html"); await els.hand.onclick(); Object.keys = keys; const m = /^intent:\/\/handover\/([A-Za-z0-9_-]+)#Intent;scheme=vital;package=jp\.starship\.jibundevvital;end$/.exec(location.href); assert.ok(m, location.href);
    for (const k of keys(store)) delete store[k]; const offer = async (x) => { handed = x; told.length = 0; __band.event("handover", ""); await new Promise((r) => setTimeout(r, 20)); }, pack = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
    for (const bad of ["***", pack({}), pack({ self: S, token: "<b>" }), pack({ self: S, token: T, clinic: { ...clinic, key: "x" } })]) { await offer(bad); assert.match(told[0], /読めません|正しくありません/); assert.deepEqual(store, {}); }
    agree = false; await offer(m[1]); assert.match(told[0], /病院/); assert.deepEqual(store, {}); assert.equal(reloads, 0);
    agree = true; await offer(m[1]); assert.equal(reloads, 1); assert.deepEqual(JSON.parse(store["vital.clinic"]), clinic); assert.equal(store["band.self"], S); assert.equal(store["band.token.handed"], T);
    await offer(m[1]); assert.match(told[0], /もう登録があります/); assert.equal(reloads, 1);
    const real = picked; picked = { id: "HR", name: "HUAWEI Band HR-TEST" }; await navigator.bluetooth.getDevices(); assert.equal(store["band.token.handed"], T); // not for the broadcast name
    picked = { id: "ZZ", name: "HUAWEI Band 11-TEST" }; await navigator.bluetooth.getDevices(); assert.equal(store["band.token.ZZ"], T); assert.ok(!("band.token.handed" in store)); picked = real;
    for (const k of keys(store)) delete store[k]; Object.assign(store, keep); }
  const sent = []; globalThis.Box = { open: async () => ({ id: "x" }), aside: async () => ({ id: "live" }), letter: async (_, id, will, data) => { sent.push([id, will, data]); return { sent: 5, text: "t" }; }, put: async () => "ok" };
  store["vital.clinic"] = JSON.stringify({ key: "k", since: 0, sent: 0, sign: {} }); refuse(0); open("band.html"); const wait = async (f) => { for (let i = 0; i < 300 && !f(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(f(), String(f)); };
  choose = false; await els.go.onclick(); assert.match(els.nowText.textContent, /選ばれませんでした/); choose = true;
  await els.go.onclick(); assert.equal(els.nowText.textContent, "病院に送りました", store["band.log"]); assert.ok(Object.keys(sent.at(-1)[2].minutes).length > 0); assert.ok(asked.includes("44,1")); assert.ok(stops > 0); assert.equal(linked, false); // read, sent, hung up
  await els.go.onclick(); assert.equal(els.nowText.textContent, "病院に送りました"); assert.match(store["band.log"], /前に選んだバンド/); // the second time without choosing
  // Showing the heart rate, then the link goes away.
  picked = null; name("HUAWEI Band HR-TEST"); els.unshow = { hidden: true }; Object.assign(BandLink.HOPE, { greet: 60, listen: 2000, rest: 5 }); const w0 = write.writeValueWithoutResponse; write.writeValueWithoutResponse = async () => {}; const run = els.want.onclick();
  await wait(() => { hr.fire(Uint8Array.of(0, 73)); return els.nowText.textContent === "♥ 73"; }); gone(); await run; assert.equal(els.nowText.textContent, "見せるのを終わりました");
  console.log("ok: the patient page works through the app's Bluetooth: chooses, pairs, reads, sends, shows, notices a lost link"); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
