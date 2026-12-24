/* Who comes first on web/clinic.html. Run: node tests/clinic_rules.js */
"use strict";
const assert = require("node:assert/strict"), K = require("../web/clinic.js"), NOW = Date.now();
const person = (change = () => {}, last = NOW - 60000) => ({ last, visit: 0, days: Array.from({ length: 30 }, (_, i) => { const d = { rest: 60, spo2: 95, sleep: 420, steps: 6000 }; change(d, 29 - i); return d; }) });
const j = (...a) => K.judge(person(...a), NOW), codes = (x) => x.reasons.map((r) => r.code).join();
assert.equal(j().level, "ok");
assert.equal(j((d, b) => { if (b < 3) d.rest = 70; }).level, "high"); assert.equal(j((d, b) => { if (b < 3) d.rest = 69; }).level, "ok"); assert.equal(j((d, b) => { if (b < 2) d.rest = 90; }).level, "ok"); // three days in a row, 10 or more
assert.equal(codes(j((d, b) => { if (b < 2) d.spo2 = 89; })), "spo2"); assert.equal(j((d, b) => { if (b < 1) d.spo2 = 80; }).level, "ok"); assert.equal(j((d) => { d.spo2 = 90; }).level, "ok");
assert.equal(j((d, b) => { if (b < 3) d.sleep = 330; }).level, "mid"); assert.equal(j((d, b) => { if (b < 7) d.steps = 3000; }).level, "mid");
assert.equal(j(() => {}, NOW - 25 * 3600000).level, "silent"); // silence is never "fine", whatever came before it
assert.equal(j((d, b) => { if (b > 3) d.rest = d.spo2 = d.sleep = d.steps = null; }).level, "few");
assert.equal(j((d, b) => { if (b > 3) d.rest = d.spo2 = d.sleep = d.steps = null; }).reasons[0].text, "この人の普段は、記録が 14 日分たまると分かる（いま 4 日分）"); // why, and how far
assert.match(j((d, b) => { if (b > 3) d.sleep = null; }).reasons[0].text, /、睡眠の記録が 14 日分たまると分かる（いま 4 日分）/);
const two = j((d, b) => { if (b < 3) { d.rest = 80; d.spo2 = 85; } }), one = j((d, b) => { if (b < 3) d.rest = 80; });
assert.ok(K.checked(one, { mark: K.mark(one) })); assert.ok(!K.checked(two, { mark: K.mark(one) })); assert.ok(!K.checked(j(), { mark: "" })); // a new reason undoes the check mark
const dummies = K.patients(NOW).map((p) => ({ ...p, judge: K.judge(p, NOW), done: false })), by = Object.fromEntries(dummies.map((p) => [p.id, p.judge.level]));
assert.deepEqual(by, { "DUMMY-01": "high", "DUMMY-02": "high", "DUMMY-03": "silent", "DUMMY-04": "mid", "DUMMY-05": "mid", "DUMMY-06": "ok", "DUMMY-07": "ok", "DUMMY-08": "few", "DUMMY-09": "mid", "DUMMY-10": "ok" });
assert.deepEqual(K.order(dummies).slice(0, 4).map((p) => p.id), ["DUMMY-02", "DUMMY-01", "DUMMY-03", "DUMMY-05"]); // who needs a look, as the flyer says, whoever shows the heart now; same level: the earlier visit first
{ const quiet = { ...dummies.find((p) => p.judge.level === "ok"), id: "BAND-01", dummy: false }; assert.equal(K.order([...dummies, quiet])[0].id, "BAND-01"); assert.equal(K.order([...dummies, { ...quiet, done: true }])[0].id, "BAND-01"); } // a real person never sinks below the dummies
assert.ok(dummies.every((p) => p.dummy === true));
// The live page shows the same numbers as the list, at any hour of the day.
const R = require("../web/records.js");
for (const h of Array.from({ length: 96 }, (_, i) => i / 4)) { // every quarter of an hour
  const now = new Date(2026, 11, 24, 0, h * 60 + 1).getTime();
  for (const p of K.patients(now)) {
    const b = R.bundle(K.records(p, now), now), d = p.days[29], at = `${p.id} ${h}h`;
    if (p.id === "DUMMY-03") { assert.equal(K.heart(p, now), null); assert.equal(b.day.hr.length, 0, at); continue; }
    assert.equal(b.day.resting_hr, d.rest, at); assert.equal(b.day.steps_total, d.steps, at);
    assert.equal(b.night.sleep_minutes, d.sleep, at); assert.equal(b.night.spo2[0], d.spo2, at); assert.equal(b.night.end, d.t, at);
    assert.ok(b.data_until <= now && Math.abs(K.heart(p, now) - d.rest - 11) <= 8, at);
  }
}
// A real person goes through the same list: give the records of a dummy as if they were read from a band.
{
  const now = new Date(2026, 11, 24, 12).getTime(), p = K.patients(now)[1], me = K.real(K.records(p, now), now, R.bundle, "BAND-01");
  assert.equal(me.dummy, false); assert.equal(me.days.length, 30); assert.equal(K.heart(me, now), null); assert.equal(me.days[0].rest, null);
  assert.deepEqual(me.days.slice(-5), p.days.slice(-5)); assert.equal(K.judge(me, now).level, "high");
  assert.equal(K.real({ minutes: {}, sleep: {} }, now, R.bundle), null);
}
// Who wears which band: only in the browser's table. A band itself knows no name.
{
  const now = new Date(2026, 11, 24, 12).getTime(), box = {}, store = { getItem: (k) => box[k] ?? null }, t = K.table(store, now), bands = K.dummies(now);
  assert.ok(bands.every((b) => !b.name)); assert.equal(Object.keys(t).length, 10);
  assert.deepEqual(K.fromTsv(K.toTsv(t)), t); assert.deepEqual(K.fromTsv("\uFEFF" + K.toTsv(t).replace(/\n/g, "\r\n")), t);
  const line = (o) => K.toTsv({}) + ["band", "name", "age", "why", "visit", "key", "phone"].map((k) => o[k] || "").join("\t") + "\n";
  assert.equal(K.fromTsv(line({ band: "B", name: "A" })).B.name, "A");
  for (const bad of ["", "x\ty\n", K.toTsv(t) + line({ band: "DUMMY-01" }).split("\n")[1] + "\n", line({ band: "B", visit: "2026-02-31" }), line({ band: "<b>" }), line({ band: "B", key: "short" }), line({ band: "B", phone: "<i>" }), line({ band: "B" }) + "B2\n"]) assert.throws(() => K.fromTsv(bad));
  box[K.KEY] = "{broken"; assert.deepEqual(K.table(store, now), t);
  const old = "band\tname\tage\twhy\tvisit\tfrom\nB-1\t名\t61\t\t2027-01-05\t\n"; assert.deepEqual(K.fromTsv(old), { "B-1": { ...K.NOBODY, name: "名", age: 61, visit: "2027-01-05" } }); // files of the version before
  assert.equal(K.join(bands, {})[0].name, "名前なし");
}
console.log("ok: live = list, rules, order, check marks, dummy and real people");

{ // The rhythm: only what was counted, never the name of a disease. Too few good beats: nothing, and never "it is fine".
  const p = K.patients(NOW).find((x) => x.id === "DUMMY-09"), R = require("../web/records.js"), text = (x) => K.judge(x, NOW).reasons.map((r) => r.text).join();
  assert.match(text(p), /7 回、大きくずれた$/); assert.match(text({ ...p, why: "" }), /ずれた$/);
  assert.equal(text({ ...p, beats: { sure: false, off: 9 } }), ""); assert.equal(text({ ...p, beats: { sure: true, off: 2 } }), "");
  const made = R.bundle(K.records(p, NOW), NOW).day.beats; assert.equal(made.off, 7); assert.ok(made.sure);
  const f = { minutes: { [NOW - 60000]: { hr: 70 } }, sleep: {}, beats: { [NOW - 50000]: [[800, 1], [810, 1]] } }; assert.deepEqual(K.readFile(JSON.stringify(f)).beats[NOW - 50000], [[800, 1], [810, 1]]); assert.throws(() => K.readFile(JSON.stringify({ ...f, beats: { [NOW]: ["<b>"] } })));
  console.log("ok: rhythm asks, does not answer"); }

{ // HRV over the night, and the band's own level of disturbed breathing (1 to 4, nothing else gets in).
  const R = require("../web/records.js"), r = K.records(K.patients(NOW)[5], NOW), n = R.bundle(r, NOW).night, t = n.start + 3600000; assert.equal(n.apnea, null); assert.deepEqual(n.hrv_series, []);
  const v = R.bundle({ ...r, hrv: { [t]: 41, [t + 3600000]: 45, [n.end + 60000]: 50 }, apnea: { [n.end]: 2, [t]: 1 } }, NOW).night; assert.deepEqual(v.hrv_series.map((x) => x[1]), [41, 45]); assert.equal(v.apnea, 2);
  const f = (a) => JSON.stringify({ minutes: { [t]: { hr: 70 } }, sleep: {}, apnea: { [t]: a } }); assert.equal(K.readFile(f(3)).apnea[t], 3); assert.throws(() => K.readFile(f(9)));
  console.log("ok: HRV over the night, breathing level"); }

{ // Everything goes through to the clinic, but only numbers under plain names.
  const t = NOW - 60000, x = K.readFile(JSON.stringify({ minutes: { [t]: { hr: 70, u16: 5, "<b>": 1, v4: "x" } }, sleep: {}, emotion: { [t]: 2 }, more: { [t]: { c500031842: 0.5, "a b": 1 } } }));
  assert.deepEqual(x.minutes[t], { hr: 70, u16: 5 }); assert.equal(x.emotion[t], 2); assert.deepEqual(x.more[t], { c500031842: 0.5 }); console.log("ok: nothing dropped, nothing dangerous"); }
