/* web/stress.js: the first measurement, and the words that make the band go on by itself.
 * The expected numbers came from running Gadgetbridge's own Java on the same made-up beats
 * (2026-12-24; on 2000 random minutes of beats both gave the same scores and refused the same ones).
 * Run: node tests/stress.js
 */
"use strict";
const assert = require("node:assert/strict"), H = require("../web/huawei.js"), { first, turnOn } = require("../web/stress.js");
const near = (a, b) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) <= 1e-3 * Math.max(1, Math.abs(b[i])), i + ": " + x + " / " + b[i]));
const calm = Array.from({ length: 76 }, (_, i) => [790 + Math.round(45 * Math.sin(i * 1.3) + 30 * Math.sin(i * 0.45)), 100]);
const skip = Array.from({ length: 88 }, (_, i) => [i === 40 ? 1330 : 680 + Math.round(12 * Math.sin(i * 1.1) + 9 * Math.sin(i * 0.3)), i % 20 === 7 ? 50 : 100]); // one beat missed, some seen badly
const a = first(calm), b = first(skip);
assert.equal(a.score, 46); near(a.numbers, [15, 3.6986372, 160, 0.39854446, 39.807705, 780, 0.6021094, 282.51978, 164.18138, 36.607708, 0, 0]);
assert.equal(b.score, 57); near(b.numbers, [43, 1.3424584, 40, 0.58836013, 9.425471, 680, 0.5092574, 19.364822, 14.8930435, 43.217575, 0, 0]);
assert.deepEqual(first(calm.flatMap((x) => [x, [0, 0]])), a); // the band's empty places change nothing
for (const l of [[], calm.slice(0, 29), calm.map(([ms]) => [ms, 50]), calm.map(() => [800, 100]), calm.map(() => [2000, 100])]) assert.equal(first(l), null);
(async () => {
  const sent = [], s = { more: () => true, put: async (...m) => { sent.push(m); } }; await turnOn(s, a, 1766560000500);
  assert.deepEqual(sent.map((m) => m.slice(0, 2)), [[0x37, 1], [0x20, 9]]);
  const it = H.tlvDecode(sent[1][2]), n = H.tlvGet(it, 3); assert.deepEqual([H.hex(H.tlvGet(it, 1)), H.tlvGet(it, 2)[0], H.readUint(H.tlvGet(it, 4)), n.length], ["01", 46, 1766560000, 48]);
  near(Array.from({ length: 12 }, (_, i) => new DataView(n.buffer, n.byteOffset).getFloat32(i * 4)), a.numbers);
  const mood = H.tlvDecode(H.tlvGet(H.tlvDecode(H.tlvGet(H.tlvDecode(sent[0][2]), 0x83)), 0x84)); assert.deepEqual([H.readUint(H.tlvGet(mood, 5)), H.hex(H.tlvGet(mood, 6)), H.hex(H.tlvGet(mood, 7))], [900500028, "01", "010101"]);
  sent.length = 0; await turnOn({ ...s, more: () => false }, a); assert.equal(sent.length, 1); // a band without moods hears only the second
  console.log("ok: the first stress measurement agrees with Gadgetbridge; the band is told to go on");
})().catch((e) => { console.error(e); process.exit(1); });
