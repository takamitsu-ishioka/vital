/* web/records.js against a pretend band that stores two short sleeps, minutes, stress and HRV.
 * Run: node tests/band_records.js   (tests/band_page.js uses the same pretend store)
 */
"use strict";
const assert = require("node:assert/strict");
const H = require("../web/huawei.js"), R = require("../web/records.js");
const B = (...x) => Uint8Array.from(x), T = H.tlvEncode, s = (x) => new TextEncoder().encode(x), none = new Uint8Array(0);
const f64 = (n) => { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, n); return b; };
const u64 = (n) => H.concat(H.u32(Math.floor(n / 2 ** 32)), H.u32(n % 2 ** 32));
const NOW = Date.now(), M0 = Math.floor(NOW / 60000) * 60 - 8 * 3600; // seconds, 8 hours ago on the minute
// sleep(start, [[minutes, stage]...], extra summary values)
function sleep(start, parts, extra) {
  const secs = parts.reduce((a, [m]) => a + m * 60, 0);
  const item = ([id, type, v]) => [0x82, T([[3, H.u32(id)], [4, B(type)], [5, v]])];
  const sum = T([[0x81, T([[700013686, 1, H.u32(start + 20)], [700013156, 1, H.u32(start + secs)], ...extra].map(item))]]);
  const det = H.concat(...parts.map(([m, st]) => { const b = new Uint8Array(8); new DataView(b.buffer).setUint32(0, m * 60, true); b[4] = st; return b; }));
  return H.concat(H.u32(start), H.u32(start + secs), B(1, 2), H.u16(sum.length), H.u32(det.length), new Uint8Array(16), sum, det);
}
const files = {
  sequence_data: H.concat(new Uint8Array(32),
    sleep(M0, [[30, 1], [40, 3], [20, 2], [0, 1]], [[700013786, 1, H.u32(1)], [700013245, 1, H.u32(81)], [700013340, 6, f64(91)], [700013878, 1, H.u32(42)], [700013436, 1, H.unhex("bf800000")]]),
    sleep(M0 + 3 * 3600, [[60, 1], [5, 4], [50, 3]], [[700013786, 1, H.u32(1)], [700013245, 1, H.u32(77)], [700013635, 1, H.u32(1)]])),
  "rrisqi_data.bin": (() => { const b = new Uint8Array(48 + 66), v = new DataView(b.buffer); v.setUint16(10, 3); v.setUint32(48, M0); v.setUint32(52, M0 + 60); b[60] = 37; b[61] = 2; v.setFloat32(66 + 4 * 4, 32.5); return b; })(),
};
const minutes = [ // each: seconds from M0, body
  [[0, "42 0010 3c"], [1, "c0 03 3a 61 37"], [2, "0e 0064 1388 0046"]], // steps 16 + hr 60; hr 58 + SpO2 97 + resting 55; steps, calories, metres
  [[0, "40 ff"]]];                                                      // 255 = not measured
// Answers one decoded request; sends extra messages through send(service, command, body, raw).
function store(send, room = 100) {
  return (service, command, body) => {
    const it = H.tlvDecode(body), g = (t) => H.tlvGet(it, t);
    if (service === 7 && command === 0x0a) return T([[0x81, T([[2, H.u16(minutes.length)]])]]);
    if (service === 7 && command === 0x0b) {
      const n = H.readUint(H.tlvGet(H.tlvDecode(g(0x81)), 2));
      return T([[0x81, T([[2, H.u16(n)], [3, H.u32(M0 + n * 3600)], ...minutes[n].map(([k, x]) => [0x84, T([[5, B(k)], [6, H.unhex(x)]])])])]]);
    }
    if (service === 0x19 && command === 1) { if (g(1)[0] === 3) for (const l of store.beats || [[[800, 1], [810, 1]], [[1200, 2], [0, 0]]]) send(0x19, 5, T([[0x82, T(l.map(([ms, q]) => [0x83, T([[4, H.u16(ms)], [5, B(q)]])]))]])); return null; }
    if (service === 0x2c && command === 1) { const n = new TextDecoder().decode(g(1)); return T([[1, g(1)], [2, g(2)], [3, B(7)], [4, H.u32((store.now = files[n]).length)]]); }
    if (service === 0x2c && command === 3) return T([[1, B(7)], [2, B(3)], [3, H.u16(40)], [4, H.u32(room)], [5, B(1)]]);
    if (service === 0x2c && command === 4) { const at = H.readUint(g(2)), n = H.readUint(g(3)); assert.ok(n <= room); for (let i = at; i < at + n; i += 40) send(0x2c, 5, H.concat(B(7), H.u32(i), B(0), store.now.slice(i, Math.min(i + 40, at + n))), true); return null; }
    if (service === 0x2c && command === 6) { assert.equal(g(2)[0], 1); return null; }
    if (service === 0x34 && command === 1) {
      const cmd = g(1)[0];
      if (cmd === 1) send(0x34, 1, T([[1, B(3)], [2, g(2)], [3, g(4)], [4, g(3)], [8, B(0xca)]]));
      if (cmd === 2) {
        const q = H.tlvDecode(g(7).slice(1)), id = H.readUint(H.tlvGet(q, 2)), since = H.readUint(H.tlvGet(q, 5));
        const rows = id === 500044 && since < M0 * 1000 ? [[0x83, T([[0x84, T([[5, u64(M0 * 1000)], [6, u64(M0 * 1000)], [0x87, T([[0x88, T([[9, H.u32(500044831)], [0x0a, f64(44)]])]])]])]])]] : [];
        send(0x34, 1, T([[1, B(3)], [2, g(2)], [3, g(4)], [4, g(3)], [8, B(0xcf)]]));
        send(0x34, 1, T([[1, B(2)], [2, H.u16(9)], [3, g(4)], [4, g(3)], [7, H.concat(B(1), T([[1, B(1)], [2, H.tlvGet(q, 2)], ...rows]))]]));
      }
      return null;
    }
    return undefined;
  };
}
module.exports = { store, M0 };
if (require.main === module) (async () => {
  const hooks = {}, kept = {}, said = [], answers = store((sv, c, b, raw) => setTimeout(() => { const f = hooks[sv.toString(16) + "," + c.toString(16)]; if (f) f(raw ? b : H.tlvDecode(b)); }, 1));
  const io = { on: (n, f) => { hooks[n] = f; }, put: async (sv, c, b) => { answers(sv, c, b); }, request: async (sv, c, b) => { const r = answers(sv, c, b); if (!r) throw new Error("no answer"); return H.tlvDecode(r); } };
  const ls = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }, able = { bedTime: true, hrv: true, emotion: true, apnea: true };
  assert.equal(R.bundle(R.load(ls)), null); // nothing read yet
  const counts = await R.readAll(io, ls, able, (t, c) => said.push([c, t]), NOW);
  assert.deepEqual(said.filter(([c]) => c === "bad"), []); assert.deepEqual(Object.values(counts), [4, 2, 1, 1]);
  const first = kept[R.KEY]; await R.readAll(io, ls, able, () => {}, NOW); assert.equal(kept[R.KEY], first); // reading twice adds nothing
  const r = R.load(ls), b = R.bundle(r, NOW);
  assert.deepEqual(r.minutes[(M0 + 60) * 1000], { hr: 58, spo2: 97, rest: 55 }); assert.deepEqual(r.minutes[(M0 + 3600) * 1000], {});
  assert.equal(b.night.parts, 2); assert.equal(b.night.sleep_minutes, 200); assert.deepEqual(b.night.minutes, { light: 90, deep: 90, rem: 20, awake: 5 }); // both halves of a night in two parts
  assert.equal(b.night.score, 77); assert.deepEqual(b.night.hr, [58, 60]); assert.deepEqual(b.night.spo2, [91, 97]); assert.deepEqual(b.night.breath, [null, null]);
  assert.equal(b.night.stages[0][0], M0 * 1000);
  assert.equal(b.day.steps_total, 116); assert.equal(b.day.calories, 5); assert.equal(b.day.resting_hr, 55); assert.deepEqual(b.day.stress, [[(M0 + 60) * 1000, 37]]);
  { const m = r.more[(M0 + 60) * 1000]; assert.deepEqual([m.stStart, m.stLevel, m.st5, m.st12], [M0 * 1000, 2, 32.5, 0]); assert.ok(R.every(r).filter((x) => x.id.startsWith("more.st")).every((x) => x.known || /1[12]$/.test(x.id))); assert.equal(Object.keys(m).length, 19); }
  assert.equal(b.week.length, 7); assert.equal(b.now.temp, null);
  { // A nap: asleep, but no stage and no score. It must not pass for light sleep, and the clinic must accept it.
    const n = R.parseSleep(H.concat(new Uint8Array(32), sleep(M0, [[30, 5]], []), sleep(M0 + 1920, [[63, 5]], [])), true), sl = Object.fromEntries(n.map((x) => [x.start, x])), day = { minutes: { [M0 * 1000]: { hr: 70 } }, sleep: sl, stress: {}, hrv: {} }, v = R.bundle({ ...R.load(ls), ...day }, NOW).night;
    assert.deepEqual(v.minutes, { nap: 93 }); assert.equal(v.sleep_minutes, 93); assert.equal(v.score, null); assert.equal(v.parts, 2);
require("../web/clinic.js"); assert.deepEqual(Object.values(globalThis.Clinic.readFile(JSON.stringify(day)).sleep).map((x) => x.stages[0][2]), ["nap", "nap"]); }
  { // Nothing is dropped in silence: what we cannot name goes on under its number.
    const m = R.parseMinute(H.unhex("f30500070010090a3c610b0c")); assert.deepEqual(m, { u1: 7, steps: 16, u16: 0x090a, u32: 0x3c, hr: 0x61, spo2: 0x0b, v4: 0x0c });
    const n = R.parseSleep(H.concat(new Uint8Array(32), sleep(M0, [[30, 1]], [[700013759, 1, H.u32(3)], [700013999, 1, H.u32(9)]])), true)[0]; assert.equal(n.rdi, 3); assert.equal(n.c700013999, 9);
    const row = (id, v) => [0x84, T([[5, u64(NOW)], [0x87, T(v.map(([c, x]) => [0x88, T([[9, H.u32(c)], [0x0a, f64(x)]])]))]])], d = R.parseDict(T([[1, B(1)], [2, H.u32(500031)], [0x83, T([row(0, [[500031195, 2], [500031842, 0.5]])])]]), 500031195);
    assert.deepEqual(d.rows, [[NOW, 2]]); assert.deepEqual(d.more, [[NOW, "c500031842", 0.5]]);
    const all = R.every({ minutes: { [NOW - 60000]: { hr: 60, u1: 7 }, [NOW]: { hr: 70 } }, sleep: { 1: { ...n } }, emotion: { [NOW]: 2 }, more: { [NOW]: { c500031842: 0.5, c9: 1 } }, beats: { [NOW]: [[800, 1], [0, 0]] } }), at = (id) => all.find((x) => x.id === id);
    assert.deepEqual([at("minutes.hr").n, at("minutes.hr").min, at("minutes.hr").max, at("minutes.hr").last], [2, 60, 70, 70]); assert.equal(at("minutes.u1").known, false); assert.equal(at("sleep.rdi").known, true); assert.ok(at("sleep.c700013999") && at("more.c9") && at("emotion.emotion")); assert.equal(at("beats.beats").last, 2); }
  { // Beat by beat.
    R.BEATS.ms = 60; assert.deepEqual(await R.readBeats(io, new Promise(() => {})), [[800, 1], [810, 1], [1200, 2], [0, 0]]); assert.equal(hooks["19,5"], null);
    const even = Array.from({ length: 60 }, (_, i) => [800 + (i % 3) * 20, 1]), at = (l, i, v) => l.map((x, k) => (k === i ? v : x));
    assert.equal(R.rhythm(even).off, 0); assert.ok(R.rhythm(even).sure); const odd = R.rhythm(at(at(even, 20, [520, 1]), 21, [1100, 1])); assert.equal(odd.off, 2); assert.deepEqual(odd.points.filter((x) => x[2]).map((x) => x[1]), [520, 1100]);
    assert.equal(R.rhythm(at(even, 20, [520, 0])).off, 0); assert.equal(R.rhythm(even.slice(0, 20)).sure, false); assert.equal(R.rhythm(even.map((x, i) => [x[0], i % 2])).sure, false); assert.equal(R.rhythm([]).good, 0); // badly seen beats are not counted as odd ones
    { // As the real band did: more empty places than beats. They change nothing; a far-off beat among them is still odd.
      const l = even.flatMap((x, i) => [i === 30 ? [1360, 1] : x, [0, 0], [0, 0]]), x = R.rhythm(l); assert.equal(x.off, 1); assert.ok(x.sure); assert.equal(x.good, 60); }
    const v = R.bundle({ ...R.load(ls), beats: { [NOW - 1000]: even, [NOW - 3 * 86400000]: at(even, 9, [500, 1]) } }, NOW); assert.equal(v.day.beats.off, 0); assert.deepEqual(v.week.map((x) => x.off).filter((x) => x != null), [1, 0]); assert.equal(b.day.beats, null); }
  // The band refuses a file: the rest is still read, and the same hours are asked for again next time.
  const kept2 = {}, ls2 = { getItem: (k) => kept2[k] ?? null, setItem: (k, v) => { kept2[k] = v; } }, bad = [];
  await R.readAll({ ...io, request: async (sv, c, x) => (sv === 0x2c ? H.tlvDecode(T([[0x7f, H.u32(100007)]])) : io.request(sv, c, x)) }, ls2, able, (t, c) => c === "bad" && bad.push(t), NOW);
  assert.equal(bad.length, 2); assert.equal(R.load(ls2).read, 0); assert.equal(Object.keys(R.load(ls2).minutes).length, 4); assert.equal(Object.keys(R.load(ls2).hrv).length, 1);
  console.log("ok: reads minutes, sleep, stress, HRV; joins a night slept in two parts; survives a refusal; never adds twice");
})().catch((e) => { console.error(e); process.exit(1); });
