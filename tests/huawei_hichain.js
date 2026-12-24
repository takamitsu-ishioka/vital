/* Layer-2 test: our phone side against a pretend band. HKDF is checked against RFC 5869 / Node's own.
 * The pretend band follows the same reading of the protocol, so only the real band can prove the reading.
 * Run: node tests/huawei_hichain.js
 */
"use strict";
const assert = require("node:assert/strict"), nc = require("node:crypto");
const H = require("../web/huawei.js"), C = require("../web/hichain.js");
const u = (b) => new Uint8Array(b), T = (s) => new TextEncoder().encode(s);
const mac = (k, ...d) => u(nc.createHmac("sha256", k).update(Buffer.concat(d.map((x) => Buffer.from(x)))).digest());
function band(pin) {
  const peer = T("BAND-UDID"); let token, s = {};
  const enc = (key, iv, data, aad) => { const c = nc.createCipheriv("aes-256-gcm", key, iv); c.setAAD(aad); return u(Buffer.concat([c.update(data), c.final(), c.getAuthTag()])); };
  const dec = (key, iv, data, aad) => { const c = nc.createDecipheriv("aes-256-gcm", key, iv); c.setAAD(aad); c.setAuthTag(data.slice(-16)); return u(Buffer.concat([c.update(data.slice(0, -16)), c.final()])); };
  const hk = (k, salt, info) => u(nc.hkdfSync("sha256", k, salt, T(info), 32));
  const st = { get key() { return s.final; }, async request(service, command, body) {
    // Through real frames, as on the air.
    const r = new H.Reader(); let m; for (const f of H.frames(service, command, body)) for (const x of r.push(f)) m = x;
    const t = H.tlvDecode(m.body), g = (n) => H.tlvGet(t, n);
    if (command === 0x33) return [[1, u([4])], [2, u([1])]];
    if (command === 0x2c) { const iv = nc.randomBytes(16), c = nc.createCipheriv("aes-128-cbc", C.PIN_KEY[1], iv); return [[1, u(Buffer.concat([c.update(pin), c.final()]))], [2, u(iv)]]; }
    const v = JSON.parse(new TextDecoder().decode(g(1))), p = v.payload, op = g(2)[0], step = v.message & 15;
    assert.equal(v.message >> 4, op === 2 ? 1 : 0);
    const json = (o) => [[1, T(JSON.stringify({ message: v.message | 0x8000, note: "}\\\"{", payload: o }) + "\0")], [4, u([0])]];
    if (step === 1) {
      const key = op === 1 ? u(nc.createHash("sha256").update(Buffer.from(pin).toString("hex").toUpperCase()).digest()) : token;
      s = { rp: H.unhex(p.isoSalt), rs: u(nc.randomBytes(16)), self: H.unhex(p.peerAuthId), psk: mac(key, H.unhex(p.seed)) };
      return json({ isoSalt: H.hex(s.rs), peerAuthId: H.hex(peer), peerUserType: 0, token: H.hex(mac(s.psk, s.rs, s.rp, s.self, peer)) });
    }
    if (step === 2) {
      if (H.hex(mac(s.psk, s.rp, s.rs, peer, s.self)) !== p.token.toLowerCase()) return json({ errorCode: 9 });
      s.salt = H.concat(s.rp, s.rs); s.sess = hk(s.psk, s.salt, "hichain_iso_session_key");
      return json({ returnCodeMac: H.hex(mac(s.psk, new Uint8Array(4))) });
    }
    if (step === 3 && op === 1) {
      const ch = dec(s.sess, H.unhex(p.nonce), H.unhex(p.encData), T("hichain_iso_exchange")), n = nc.randomBytes(12); token = u(nc.randomBytes(32));
      return json({ nonce: H.hex(n), encAuthToken: H.hex(enc(s.sess, n, token, ch)) });
    }
    assert.deepEqual(dec(s.sess, H.unhex(p.nonce), H.unhex(p.encResult), T("hichain_iso_result")), new Uint8Array(4));
    if (op === 2) s.final = hk(s.sess, s.salt, "hichain_return_key");
    return [[1, T("ok")], [4, u([2])]];
  } };
  return st;
}
module.exports = { band };
if (require.main === module) (async () => {
  const key = H.random(32), salt = H.random(32);
  assert.deepEqual(await C.hkdf32(key, salt, "x"), u(nc.hkdfSync("sha256", key, salt, T("x"), 32)));
  assert.deepEqual(C.firstJson('{"a":{"b":"}\\"{"}}\0\0'), [{ a: { b: '}"{' } }, "\0\0"]); assert.throws(() => C.firstJson('{"a":1'), /途中/);
  const b = band(u([1, 2, 3, 0xab, 0xcd, 6])), id = C.HEX(H.random(16)), quiet = () => {};
  const n = await C.negotiate(b.request, id, "test"); assert.deepEqual(n, { kind: "hichain", authType: 5 });
  const pin = await C.readPin(b.request, 1, 0); assert.equal(H.hex(pin), "010203abcd06");
  const token = await C.handshake(b.request, 1, await C.sha256Hex(pin), id, quiet); assert.equal(token.length, 32);
  assert.deepEqual(await C.handshake(b.request, 2, token, id, quiet), b.key);
  assert.deepEqual(await C.handshake(b.request, 2, token, id, quiet), b.key); // reconnect with the stored token
  await assert.rejects(C.handshake(b.request, 2, H.random(32), id, quiet), /証明が合わない/);
  console.log("ok: HKDF, negotiation, PIN, pairing, session, reconnect, wrong key refused");
})().catch((e) => { console.error(e); process.exit(1); });
