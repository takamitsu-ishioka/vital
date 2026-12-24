// A sealed box on the server between a patient's phone and the clinic's PC.
//   The clinic's key ("secret.public", X25519) is made on the clinic's PC and stays there. Only it opens the box.
//   The invitation (in the QR code) is the public key + a token: with it a phone can fill or end the box, not read it.
//   id = where the box is (a hash of the token).
// Two purposes, two pairs of keys:
//   1. so that nobody else can read:   the clinic holds the secret half (X25519). The one who reads.
//   2. so that it is clear who decided: the patient's phone holds the secret half (ECDSA). The one who decides.
// The server sees the id, the token and sealed bytes: neither key, no value, no name.
(function (root) {
  "use strict";
  const enc = new TextEncoder(), hex = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join(""), S = () => root.crypto.subtle;
  const b64 = (u) => btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, ""), un64 = (t) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const KEY = /^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/, INVITE = /^[A-Za-z0-9_-]{64}$/, X = { name: "X25519" };
  const hkdf = async (raw, salt, info, bits) => new Uint8Array(await S().deriveBits({ name: "HKDF", hash: "SHA-256", salt, info: enc.encode(info) }, await S().importKey("raw", raw, "HKDF", false, ["deriveBits"]), bits));
  async function newKey() {
    let pair; try { pair = await S().generateKey(X, true, ["deriveBits"]); } catch (e) { throw new Error("このブラウザーは古くて、鍵を作れません。Chrome を更新してください"); }
    const k = await S().exportKey("jwk", pair.privateKey); return k.d + "." + k.x;
  }
  async function open(key) { // the clinic's key or an invitation
    let pub, secret = null, token;
    if (KEY.test(key)) { const [d, x] = key.split("."); pub = un64(x); secret = await S().importKey("jwk", { kty: "OKP", crv: "X25519", d, x }, X, false, ["deriveBits"]); token = await hkdf(un64(d), new Uint8Array(32), "vital box token v2", 128); }
    else if (INVITE.test(key)) { const raw = un64(key); pub = raw.slice(0, 32); token = raw.slice(32); }
    else throw new Error("鍵の形が違います");
    return { id: hex(await S().digest("SHA-256", token)).slice(0, 32), token: hex(token), pub, secret, invite: b64([...pub, ...token]) };
  }
  const invite = async (key) => (await open(key)).invite;
  // One message, one throw-away key pair: even the phone cannot open again what it has sealed.
  async function lock(mine, theirs, once, box, use) {
    const both = new Uint8Array(await S().deriveBits({ name: "X25519", public: await S().importKey("raw", theirs, X, false, []) }, mine, 256));
    return S().importKey("raw", await hkdf(both, new Uint8Array([...once, ...box.pub]), "vital box seal v2 " + box.id, 256), "AES-GCM", false, [use]);
  }
  const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  async function seal(box, text) { // version 2 | throw-away public key (32) | 12 random bytes | AES-GCM(gzip(text))
    const pair = await S().generateKey(X, false, ["deriveBits"]), once = new Uint8Array(await S().exportKey("raw", pair.publicKey)), iv = root.crypto.getRandomValues(new Uint8Array(12));
    const body = await S().encrypt({ name: "AES-GCM", iv }, await lock(pair.privateKey, box.pub, once, box, "encrypt"), await through(enc.encode(text), new CompressionStream("gzip")));
    return new Uint8Array([2, ...once, ...iv, ...new Uint8Array(body)]);
  }
  async function unseal(box, bytes) {
    if (!box.secret) throw new Error("この鍵では開けません"); if (bytes[0] !== 2 || bytes.length < 62) throw new Error("箱の形が違います");
    const once = bytes.slice(1, 33); return new TextDecoder().decode(await through(new Uint8Array(await S().decrypt({ name: "AES-GCM", iv: bytes.slice(33, 45) }, await lock(box.secret, once, once, box, "decrypt"), bytes.slice(45))), new DecompressionStream("gzip")));
  }
  // The second pair, made on the phone when the patient presses "send".
  const E = { name: "ECDSA", namedCurve: "P-256" }, HOW = { name: "ECDSA", hash: "SHA-256" };
  const newSigner = async () => { const { kty, crv, x, y, d } = await S().exportKey("jwk", (await S().generateKey(E, true, ["sign"])).privateKey); return { kty, crv, x, y, d }; };
  const phoneOf = (k) => k.x + "." + k.y; // the public half
  const sign = async (signer, text) => b64(await S().sign(HOW, await S().importKey("jwk", signer, E, false, ["sign"]), enc.encode(text)));
  // will: { since, until } = "from then on" / "until then, no longer". It works forward only: until is the moment it was decided.
  async function letter(signer, id, will, data) {
    const w = "vital will v1\n" + JSON.stringify({ box: id, since: will.since, until: will.until || null }), sent = Math.max(Date.now(), (will.sent || 0) + 1), d = "vital data v1\n" + JSON.stringify({ box: id, sent, ...data });
    return { sent, text: JSON.stringify({ phone: phoneOf(signer), will: { text: w, sig: await sign(signer, w) }, data: { text: d, sig: await sign(signer, d) } }) };
  }
  async function readLetter(text, id) { // throws unless both are signed by the phone named in it, for this very box
    const l = JSON.parse(text), [x, y] = l.phone.split("."), pub = await S().importKey("jwk", { kty: "EC", crv: "P-256", x, y }, E, false, ["verify"]), bad = () => { throw new Error("署名が合いません"); };
    const read = async (part, head) => { if (!part.text.startsWith(head + "\n") || !(await S().verify(HOW, pub, un64(part.sig), enc.encode(part.text)))) bad(); const o = JSON.parse(part.text.slice(head.length + 1)); if (o.box !== id) bad(); return o; };
    const will = await read(l.will, "vital will v1"), data = await read(l.data, "vital data v1");
    if (![will.since, data.sent].every(Number.isFinite) || !(will.until === null || Number.isFinite(will.until))) bad();
    return { phone: phoneOf({ x, y }), will, sent: data.sent, data: JSON.stringify(data), paper: { text: l.will.text, sig: l.will.sig, phone: l.phone } };
  }
  const call = (box, method, body) => root.fetch("box/" + box.id, { method, body, cache: "no-store", headers: method === "GET" ? {} : { "X-Box-Token": box.token }, signal: AbortSignal.timeout(20000) });
  // The box beside it, for the heart rate of this moment: from the same token, so both sides find it without a new QR code.
  async function aside(key) { const b = await open(key), t = await hkdf(Uint8Array.from(b.token.match(/../g), (x) => parseInt(x, 16)), new Uint8Array(32), "vital box live v1", 128); return { ...b, token: hex(t), id: hex(await S().digest("SHA-256", t)).slice(0, 32) }; }
  const at = (key) => (typeof key === "string" ? open(key) : key); // put, get: a key, or a box already opened
  // -> "ok", or "gone" (one side has ended it). Anything else is an error.
  async function put(key, text) { const box = await at(key), r = await call(box, "PUT", await seal(box, text)); if (r.status === 410) return "gone"; if (!r.ok) throw new Error("サーバーが受け取らなかった（" + r.status + "）"); return "ok"; }
  // -> { state: "ok", text } | { state: "none" } (nothing yet) | { state: "gone" }
  async function get(key) { const box = await at(key), r = await call(box, "GET"); if (r.status === 404) return { state: "none" }; if (r.status === 410) return { state: "gone" }; if (!r.ok) throw new Error("サーバー: " + r.status); return { state: "ok", text: await unseal(box, new Uint8Array(await r.arrayBuffer())) }; }
  async function end(key) { for (const box of [await open(key), await aside(key)]) { const r = await call(box, "DELETE"); if (!r.ok) throw new Error("サーバー: " + r.status); } }
  root.Box = { KEY, INVITE, newKey, invite, newSigner, letter, readLetter, open, aside, seal, unseal, put, get, end };
  if (typeof module !== "undefined") module.exports = root.Box;
})(typeof globalThis !== "undefined" ? globalThis : this);
