/* Layer-1 tests against byte vectors from Gadgetbridge's own tests (TestHuaweiPacket.java).
 * Run: node tests/huawei_layer1.js
 */
"use strict";
const assert = require("node:assert/strict");
const H = require("../web/huawei.js");
const B = (...x) => Uint8Array.from(x);
(async () => {
  // Unsliced frame, service 0x01 command 0x02, body 03..08.
  assert.deepEqual(H.frames(0x01, 0x02, B(3, 4, 5, 6, 7, 8))[0], B(0x5a, 0x00, 0x09, 0x00, 0x01, 0x02, 3, 4, 5, 6, 7, 8, 0xa4, 0xf0));
  // Earphones set request: TLV 01:{02:01} etc. -> exact frame.
  assert.deepEqual(H.frames(0x2b, 0xb4, H.tlvEncode([[1, B(2)], [2, B(1)]]))[0], B(0x5a, 0, 9, 0, 0x2b, 0xb4, 1, 1, 2, 2, 1, 1, 0x03, 0xc0));
  // Parse: 7f/7f with TLV 01:0304.
  const r = new H.Reader();
  const [m] = r.push(B(0x5a, 0x00, 0x07, 0x00, 0x7f, 0x7f, 0x01, 0x02, 0x03, 0x04, 0x40, 0xb6));
  assert.equal(m.service, 0x7f); assert.equal(m.command, 0x7f);
  assert.deepEqual(H.tlvDecode(m.body), [[1, B(3, 4)]]);
  // Encrypted (AES-CBC, zero key, zero IV): the same TLV 01:0304.
  const enc = H.unhex("5a002a007f7f7c01017d10" + "00".repeat(16) + "7e109e40e1ea15f650808c4519d52abb29b8d524");
  const rr = new H.Reader(); assert.equal(rr.push(enc.slice(0, 20)).length, 0);
  const [em] = rr.push(enc.slice(20));
  const plain = await H.open(em.body, new Uint8Array(16), false);
  assert.deepEqual(H.tlvDecode(plain), [[1, B(3, 4)]]);
  // seal() with the same key/IV gives the same bytes back.
  const sealed = await H.seal(H.tlvEncode([[1, B(3, 4)]]), new Uint8Array(16), new Uint8Array(16), false);
  assert.deepEqual(H.frames(0x7f, 0x7f, sealed)[0], enc);
  // GCM round trip.
  const k = H.random(32), iv = H.random(16), msg = H.tlvEncode([[5, B(9, 9, 9)]]);
  assert.deepEqual(await H.open(await H.seal(msg, k, iv, true), k, true), msg);
  // Varint: 0x7f -> 7f, 0x80 -> 81 00, 300 -> 82 2c.
  assert.deepEqual(H.varint(0x7f), B(0x7f)); assert.deepEqual(H.varint(0x80), B(0x81, 0)); assert.deepEqual(H.varint(300), B(0x82, 0x2c));
  assert.deepEqual(H.readVarint(B(0x82, 0x2c), 0), [300, 2]);
  // Slicing: a long body splits and reassembles.
  const body = H.random(600);
  const fs = H.frames(0x07, 0x0b, body);
  assert.ok(fs.length > 1 && fs.every((f) => f.length <= 0xf4));
  assert.deepEqual([fs[0][3], fs.at(-1)[3]], [1, 3]);
  const rs = new H.Reader(); let got = [];
  for (const f of fs) got = got.concat(rs.push(f));
  assert.equal(got.length, 1); assert.deepEqual(got[0].body, body); assert.equal(got[0].service, 7);
  // IV counter.
  const st = { counter: 0xffffffff }; const iv1 = H.nextIv(st);
  assert.equal(iv1.length, 16); assert.equal(st.counter, 1); assert.deepEqual(iv1.slice(12), B(0, 0, 0, 1));
  console.log("HUAWEI layer 1 OK: frames, slices, CRC, TLV, varint, AES-CBC/GCM wrap (Gadgetbridge vectors).");
})().catch((e) => { console.error(e); process.exit(1); });
