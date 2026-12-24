// HUAWEI band protocol, layer 2: the "HiChain" pairing (LinkParams said deviceSupportType 4).
// Written from reading Gadgetbridge's HUAWEI code (to understand the protocol, not to copy it).
// Pure logic: the caller supplies request(service, command, body, timeoutMs) -> TLV items.
(function (root) {
  "use strict";
  const H = root.Huawei || require("./huawei.js");
  const text = (s) => new TextEncoder().encode(s);
  const HEX = (b) => H.hex(b).toUpperCase(); // the case matters: the PIN is hashed as this text
  const GROUP = "7B0BC0CBCE474F6C238D9661C63400B797B166EA7849B3A370FC73A9A236E989";
  // The band sends its PIN encrypted with a fixed key chosen by authVersion.
  const PIN_KEY = {
    1: H.unhex("70fb6c24035fdb552f38898aeede3f69"), 2: H.unhex("93acdef76acb09857dbfe5261aabcd78"),
    3: H.unhex("9c2763a9cce134766de3ff6118200553")
  };
  PIN_KEY[4] = PIN_KEY[1];
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  // One block of HKDF-SHA256 (all our outputs are 32 bytes).
  async function hkdf32(key, salt, info) {
    return H.hmac(await H.hmac(salt, key), H.concat(text(info), Uint8Array.of(1)));
  }
  function subtle() { return (root.crypto && root.crypto.subtle) || require("crypto").webcrypto.subtle; }
  async function gcm(encrypt, key, iv, data, aad) {
    const k = await subtle().importKey("raw", key, "AES-GCM", false, [encrypt ? "encrypt" : "decrypt"]);
    const p = { name: "AES-GCM", iv, additionalData: aad, tagLength: 128 };
    return new Uint8Array(await (encrypt ? subtle().encrypt(p, k, data) : subtle().decrypt(p, k, data)));
  }

  // The band leaves something after the closing brace: read the first object, return what is left over.
  function firstJson(s) {
    let depth = 0, quoted = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quoted) { if (c === "\\") i++; else if (c === '"') quoted = false; }
      else if (c === '"') quoted = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) return [JSON.parse(s.slice(0, i + 1)), s.slice(i + 1)];
    }
    throw new Error("文が途中で切れている（" + s.length + " 文字）");
  }

  // Which way in does the band want? Returns {kind: "hichain" | "lite", authType}.
  async function negotiate(request, selfId, model) {
    const b = (...x) => Uint8Array.from(x), none = new Uint8Array(0);
    const r = await request(0x01, 0x33, H.tlvEncode([[1, b(4)], [2, b(1)], [5, text(selfId)], [3, b(1)], [4, b(0)], [6, none], [7, text(model)]]), 5000);
    const one = (t) => { const v = H.tlvGet(r, t); return v && v.length ? v[v.length - 1] : undefined; };
    let authType = -1;
    if (one(1) === 1) authType = 0x186a0;
    if (one(2) !== undefined) authType = one(1) === 4 ? one(2) ^ 4 : one(2);
    if (one(0x7f) !== undefined) authType = one(0x7f);
    return { kind: authType === 0x186a0 || authType === 5 || authType === 6 ? "hichain" : "lite", authType };
  }

  async function readPin(request, authVersion, encryptMethod) {
    const r = await request(0x01, 0x2c, H.tlvEncode([[1, new Uint8Array(0)]]), 5000);
    return H.aes(false, encryptMethod === 1, PIN_KEY[authVersion] || PIN_KEY[3], H.tlvGet(r, 2), H.tlvGet(r, 1));
  }

  // One run of the handshake. operation 1 = first pairing (key from the PIN, result: authToken);
  // operation 2 = session (key = authToken, result: the key that encrypts later messages).
  async function handshake(request, operation, key, selfId, log) {
    const self = text(selfId), requestId = Date.now();
    const randSelf = H.random(16), seed = H.random(32);
    const send = async (step, fields, timeout) => {
      const value = {
        authForm: 0, payload: { version: { minVersion: "1.0.0", currentVersion: "2.0.16" }, ...fields },
        groupAndModuleVersion: "2.0.1", message: operation === 2 ? step | 0x10 : step
      };
      if (operation === 1) Object.assign(value, {
        requestId: String(requestId), groupId: GROUP, groupName: "health_group_name", groupOp: 2, groupType: 256,
        peerDeviceId: selfId, connDeviceId: selfId, appId: "com.huawei.health", ownerName: ""
      });
      if (operation === 2 && step < 3) value.isDeviceLevel = false;
      const id = new Uint8Array(8); new DataView(id.buffer).setBigUint64(0, BigInt(requestId));
      const r = await request(0x01, 0x28, H.tlvEncode([[1, text(JSON.stringify(value))], [2, Uint8Array.of(operation)], [3, id]]), timeout);
      const type = H.tlvGet(r, 4), raw = H.tlvGet(r, 1);
      if (!type || type[0] !== 0) { // the last answer is not JSON; earlier it means a refusal, and holds no secret
        if (step < 3) {
          for (const [t, v] of r) log("    " + t.toString(16).padStart(2, "0") + " = " + H.hex(v) + " 「" + new TextDecoder().decode(v).replace(/[^\x20-\x7e]/g, ".") + "」");
          throw new Error("バンドが文ではなく短い返事をした（操作 " + operation + " 段階 " + step + "）。断られたか、時間切れ");
        }
        return {};
      }
      const [answer, extra] = firstJson(new TextDecoder().decode(raw));
      if (extra) log("    文の後ろの余り: " + extra.length + " 文字 " + H.hex(text(extra.slice(0, 8))));
      const payload = answer.payload || {};
      if (payload.errorCode) throw new Error("バンドが断った（操作 " + operation + " 段階 " + step + " errorCode " + payload.errorCode + "）");
      return payload;
    };
    const need = (p, name, step) => { if (typeof p[name] !== "string") throw new Error("操作 " + operation + " 段階 " + step + " の返事に " + name + " が無い: " + JSON.stringify(Object.keys(p))); return H.unhex(p[name]); };

    const first = { isoSalt: HEX(randSelf), peerAuthId: HEX(self), operationCode: operation, seed: HEX(seed), peerUserType: 0 };
    if (operation === 2) Object.assign(first, { pkgName: "com.huawei.devicegroupmanage", serviceType: GROUP, keyLength: 32 });
    const p1 = await send(1, first, operation === 1 ? 60000 : 8000);
    const randPeer = need(p1, "isoSalt", 1), peer = need(p1, "peerAuthId", 1), psk = await H.hmac(key, seed);
    if (!same(need(p1, "token", 1), await H.hmac(psk, H.concat(randPeer, randSelf, self, peer)))) throw new Error("バンドの証明が合わない（操作 " + operation + "）");
    log("操作 " + operation + "-1: バンドの証明が合った");

    const p2 = await send(2, { peerAuthId: HEX(self), token: HEX(await H.hmac(psk, H.concat(randSelf, randPeer, peer, self))) }, operation === 1 ? 60000 : 8000);
    if (!same(need(p2, "returnCodeMac", 2), await H.hmac(psk, new Uint8Array(4)))) throw new Error("バンドの受け入れの印が合わない（操作 " + operation + "）");
    log("操作 " + operation + "-2: バンドがこちらを受け入れた");

    const salt = H.concat(randSelf, randPeer), session = await hkdf32(psk, salt, "hichain_iso_session_key");
    let token;
    if (operation === 1) {
      const nonce = H.random(12), challenge = H.random(16);
      const p3 = await send(3, { nonce: HEX(nonce), encData: HEX(await gcm(true, session, nonce, challenge, text("hichain_iso_exchange"))) }, 10000);
      token = await gcm(false, session, need(p3, "nonce", 3), need(p3, "encAuthToken", 3), challenge);
      log("操作 1-3: 合鍵を受け取った（" + token.length + " バイト。中身は記録に出さない）");
    }
    const nonce = H.random(12);
    await send(operation === 1 ? 4 : 3, { nonce: HEX(nonce), encResult: HEX(await gcm(true, session, nonce, new Uint8Array(4), text("hichain_iso_result"))), operationCode: operation }, 10000);
    log("操作 " + operation + ": 終わった");
    return operation === 1 ? token : hkdf32(session, salt, "hichain_return_key");
  }

  root.HiChain = { firstJson, negotiate, readPin, handshake, hkdf32, gcm, sha256Hex: (b) => H.sha256(text(HEX(b))), PIN_KEY, HEX };
  if (typeof module !== "undefined") module.exports = root.HiChain;
})(typeof globalThis !== "undefined" ? globalThis : this);
