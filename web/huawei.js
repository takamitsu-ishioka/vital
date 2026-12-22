// HUAWEI band protocol, layer 1: frames, TLV, CRC and the AES wrapping.
// Written from reading Gadgetbridge's HUAWEI code (to understand the protocol,
// not to copy it). No dependencies: the browser's WebCrypto does the AES.
// Works in Chrome (<script src>) and in Node (require) for tests.
(function (root) {
  "use strict";

  const SERVICE = "0000fe86-0000-1000-8000-00805f9b34fb";
  const WRITE = "0000fe01-0000-1000-8000-00805f9b34fb";
  const NOTIFY = "0000fe02-0000-1000-8000-00805f9b34fb";
  const MAGIC = 0x5a;
  const TAG_ENCRYPTION = 0x7c, TAG_IV = 0x7d, TAG_CIPHER = 0x7e;
  // Responses whose body is raw bytes, not TLV (service, command).
  const RAW = new Set(["10,5", "40,6", "44,5", "28,5"]);

  const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  const unhex = (s) => Uint8Array.from(s.replace(/[^0-9a-f]/gi, "").match(/../g) || [], (x) => parseInt(x, 16));
  const concat = (...parts) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let i = 0; for (const p of parts) { out.set(p, i); i += p.length; }
    return out;
  };
  const u16 = (n) => Uint8Array.of((n >> 8) & 0xff, n & 0xff);
  const u32 = (n) => Uint8Array.of((n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
  const readUint = (b) => b.reduce((n, x) => n * 256 + x, 0); // big-endian, any length up to 6

  // CRC-16/XMODEM (poly 0x1021, init 0), computed over everything before it.
  function crc16(data) {
    let crc = 0;
    for (const b of data) {
      crc = ((crc >>> 8) | (crc << 8)) & 0xffff;
      crc ^= b;
      crc ^= (crc & 0xff) >> 4;
      crc ^= (crc << 12) & 0xffff;
      crc ^= ((crc & 0xff) << 5) & 0xffff;
    }
    return crc & 0xffff;
  }

  // Length: big-endian groups of 7 bits, the high bit says "more follows".
  function varint(n) {
    const out = [n & 0x7f];
    while ((n >>>= 7)) out.unshift((n & 0x7f) | 0x80);
    return Uint8Array.from(out);
  }
  function readVarint(b, i) {
    let n = 0;
    for (;;) { const x = b[i++]; n = n * 128 + (x & 0x7f); if (!(x & 0x80)) return [n, i]; }
  }

  // TLV as a list of [tag, value bytes]. A tag may repeat.
  function tlvEncode(items) {
    return concat(...items.flatMap(([tag, v]) => [Uint8Array.of(tag), varint(v.length), v]));
  }
  function tlvDecode(b) {
    const items = [];
    for (let i = 0; i < b.length;) {
      const tag = b[i++];
      if (i === b.length && tag === 0) break; // a trailing zero after decryption
      let len; [len, i] = readVarint(b, i);
      if (i + len > b.length) throw new Error("TLV length " + len + " runs past the end");
      items.push([tag, b.slice(i, i + len)]); i += len;
    }
    return items;
  }
  const tlvGet = (items, tag) => { const it = items.find(([t]) => t === tag); return it ? it[1] : undefined; };
  const tlvAll = (items, tag) => items.filter(([t]) => t === tag).map(([, v]) => v);

  // One message -> one or more frames (sliced when it does not fit in sliceSize).
  function frames(service, command, body, sliceSize = 0xf4) {
    const whole = concat(Uint8Array.of(service, command), body);
    const one = (payload, sliceByte, flag) => {
      const head = sliceByte === 0 ? concat(Uint8Array.of(MAGIC), u16(payload.length + 1), Uint8Array.of(0))
        : concat(Uint8Array.of(MAGIC), u16(payload.length + 2), Uint8Array.of(sliceByte, flag));
      const f = concat(head, payload);
      return concat(f, u16(crc16(f)));
    };
    const room = sliceSize - 5 - 2;
    if (whole.length <= room) return [one(whole, 0, 0)];
    const out = [];
    for (let i = 0, flag = 0; i < whole.length; i += room, flag++) {
      const last = i + room >= whole.length;
      out.push(one(whole.slice(i, i + room), i === 0 ? 1 : last ? 3 : 2, flag));
    }
    return out;
  }

  // Collects notifications into whole messages: {service, command, body}.
  class Reader {
    constructor() { this.buf = new Uint8Array(0); this.slices = null; }
    // Returns the complete messages found so far (possibly none).
    push(chunk) {
      this.buf = concat(this.buf, chunk);
      const done = [];
      while (this.buf.length >= 6) {
        if (this.buf[0] !== MAGIC) throw new Error("bad magic " + this.buf[0]);
        const len = (this.buf[1] << 8) | this.buf[2];
        const total = 3 + len + 2;
        if (this.buf.length < total) break;
        const f = this.buf.slice(0, total); this.buf = this.buf.slice(total);
        const crc = (f[total - 2] << 8) | f[total - 1];
        if (crc16(f.slice(0, total - 2)) !== crc) throw new Error("CRC mismatch");
        const slice = f[3];
        const payload = f.slice(slice >= 1 && slice <= 3 ? 5 : 4, total - 2);
        if (slice >= 1 && slice <= 3) {
          this.slices = concat(this.slices || new Uint8Array(0), payload);
          if (slice !== 3) continue;
          done.push(this.slices); this.slices = null;
        } else done.push(payload);
      }
      return done.map((p) => ({ service: p[0], command: p[1], body: p.slice(2), raw: RAW.has(p[0] + "," + p[1]) }));
    }
  }

  // AES: CBC with PKCS#7 padding, or GCM (encryptMethod 1 / deviceSupportType 4).
  function subtle() { return (root.crypto && root.crypto.subtle) || require("crypto").webcrypto.subtle; }
  function random(n) {
    const b = new Uint8Array(n);
    ((root.crypto && root.crypto.getRandomValues) ? root.crypto : require("crypto").webcrypto).getRandomValues(b);
    return b;
  }
  async function aes(encrypt, gcm, key, iv, data) {
    const name = gcm ? "AES-GCM" : "AES-CBC";
    const k = await subtle().importKey("raw", key, name, false, [encrypt ? "encrypt" : "decrypt"]);
    const params = gcm ? { name, iv, tagLength: 128 } : { name, iv };
    return new Uint8Array(await (encrypt ? subtle().encrypt(params, k, data) : subtle().decrypt(params, k, data)));
  }
  async function hmac(key, data) {
    const k = await subtle().importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return new Uint8Array(await subtle().sign("HMAC", k, data));
  }
  const sha256 = async (data) => new Uint8Array(await subtle().digest("SHA-256", data));

  // Wrap a TLV body: 7C:01, 7D:iv, 7E:ciphertext.
  async function seal(body, key, iv, gcm) {
    return tlvEncode([[TAG_ENCRYPTION, Uint8Array.of(1)], [TAG_IV, iv], [TAG_CIPHER, await aes(true, gcm, key, iv, body)]]);
  }
  // Unwrap if wrapped; a plain TLV body comes back unchanged.
  async function open(body, key, gcm) {
    const items = tlvDecode(body);
    const c = tlvGet(items, TAG_CIPHER);
    if (!c || !tlvGet(items, TAG_ENCRYPTION)) return body;
    return aes(false, gcm, key, tlvGet(items, TAG_IV), c);
  }

  // IV: 12 random bytes, then the 4-byte counter (incremented first, wrapping 0xFFFFFFFF to 1).
  function nextIv(state) {
    state.counter = state.counter >= 0xffffffff ? 1 : state.counter + 1;
    return concat(random(12), u32(state.counter));
  }

  const api = { SERVICE, WRITE, NOTIFY, hex, unhex, concat, u16, u32, readUint, crc16, varint, readVarint,
    tlvEncode, tlvDecode, tlvGet, tlvAll, frames, Reader, aes, hmac, sha256, random, seal, open, nextIv };
  root.Huawei = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
