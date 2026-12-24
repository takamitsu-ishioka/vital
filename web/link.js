// The talk with the band: choose it, connect, prove who we are, set it up. What to do with it is the page's business.
// Used by band.html (the patient) and band_dev.html (whoever changes this program).
(function (root) {
"use strict";
const H = root.Huawei, C = root.HiChain, NEAR = "バンドをスマホの近くに置いてください。画面はこのままで";
// What LinkParams' answer means (names from reading Gadgetbridge).
function explainLinkParams(items) {
  const g = (t) => H.tlvGet(items, t);
  const n = (t) => (g(t) ? H.readUint(g(t)) : undefined);
  const nonce = g(5);
  const info = {
    protocolVersion: n(1), sliceSize: n(2), mtu: n(3), interval: n(4),
    authVersion: nonce ? nonce[1] : undefined, serverNonce: nonce ? H.hex(nonce.slice(2, 18)) : undefined,
    deviceSupportType: n(7), authAlgo: n(8), bondState: n(9), encryptMethod: n(0x0c)
  };
  const t = info.deviceSupportType;
  info.authBranch = t === undefined || t === 0 ? "normal（PIN なし、固定の値で認証）"
    : "HiChain（supportType " + t + "。次に SecurityNegotiation で full か Lite かが決まる）";
  return info;
}
// A band chosen once needs no choosing again, where Chrome remembers it. The list itself is Chrome's: we cannot change how it looks.
let forgetful = false; // the remembered one did not answer: next time, choose
const forget = (yes = true) => { forgetful = yes; };
async function known() { try { return (!forgetful && (await navigator.bluetooth.getDevices()).find((d) => /^HUAWEI/.test(d.name) && !/Band HR/i.test(d.name))) || null; } catch (e) { return null; } }
// The heart rate of this moment: the standard Bluetooth service, given only while the band's "broadcast" screen is open.
async function pulse(gatt, use) {
  const hr = await (await gatt.getPrimaryService("heart_rate")).getCharacteristic("heart_rate_measurement");
  hr.addEventListener("characteristicvaluechanged", (ev) => { const v = ev.target.value, n = v.getUint8(0) & 1 ? v.getUint16(1, true) : v.getUint8(1); if (n) use(n); }); await hr.startNotifications();
}
const beating = (gatt, ms = 4000) => Promise.race([new Promise((ok) => pulse(gatt, () => ok(true)).catch(() => ok(false))), new Promise((ok) => setTimeout(() => ok(false), ms))]);
const HOPE = { greet: 8000, listen: 12000, rest: 4000 };
// Wait until the band gives the heart rate of this moment, however long its wearer takes to open that screen. Each try goes the way that is known
// to work: greet the band first; no answer, but a pulse: it is sharing. note(text, why): what the last try found; why: "clock" (it answered: not sharing), "screen" (sharing, but no pulse yet) or "far" (not reached). stop: a promise; when it is kept, we give up.
// -> what open() gives, or null when stopped.
async function live({ log, note = () => {}, stop }) {
  let over = false, again = null; stop.then(() => { over = true; });
  try {
    for (let n = 1; !over; n++) {
      let s = null, found, why;
      try { const p = open({ log, tell: () => {}, again, peek: true }); p.then((x) => { if (over) x.close(); }, () => {}); s = await Promise.race([p, stop.then(() => null)]); if (s && !over) return s; }
      catch (e) { if (!e.device) throw e; again = e.device; why = e.clock ? "clock" : e.screen ? "screen" : "far"; found = e.clock ? "バンドは、まだ送信を始めていません" : e.screen ? "つながりましたが、心拍が来ません" : "バンドにつながりません（" + e.message + "）"; log("見せるのを待つ " + n + " 回目: " + found + "（" + e.message + "）"); }
      if (again) again.gatt.disconnect(); if (over) break;
      note("確かめた " + n + " 回目: " + found, why); await Promise.race([stop, new Promise((ok) => setTimeout(ok, HOPE.rest))]);
    }
    return null;
  } finally { forget(false); }
}
// log(text, class): for the record. tell(kind, text, next, step): for the person. ended(): the link went away while nobody was working.
// -> { gatt, broadcasting, lost, cutOff, io, does, more, ask, put, close() }. broadcasting: the heart rate only, our own talk stays unanswered.
// again: the band of the last try, to go on with it. An error with .screen: the band was reached but did not answer (some other screen is open on it).
async function open({ log, tell, ended = () => {}, again = null, peek = false }) { // peek: only greet; an answer is an error with .clock
  let link0 = null, cut = () => {}; const s = { lost: false, over: false, ready: false, broadcasting: false, cutOff: new Promise((ok) => { cut = () => ok(false); }), close() { s.over = true; if (link0) link0.gatt.disconnect(); } };
  try {
    log("バンドを探しています…"); const kept1 = again || await known();
    if (!kept1) tell("you", "つなぐバンドをタップして、「ペア設定」をタップしてください", "出てこないときは、バンドの画面を点けて少し待ちます", 1);
    const device = kept1 || await navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: "HUAWEI" }, { services: [H.SERVICE] }],
      optionalServices: [H.SERVICE, "heart_rate", "device_information", "battery_service"]
    });
    log("見つけた: " + device.name + (kept1 ? "（前に選んだバンド）" : "")); tell("busy", "バンドにつないでいます", NEAR, 1); link0 = s.device = device;
    addEventListener("pagehide", () => device.gatt.disconnect());
    let gatt;
    for (let n = 1; !gatt; n++) {
      try {
        gatt = await Promise.race([device.gatt.connect(), new Promise((_, ng) => setTimeout(() => ng(new Error("時間内につながらない")), root.AndroidBand ? 25000 : 10000))]);
      } catch (e) {
        device.gatt.disconnect();
        if (n === (kept1 ? 2 : 5)) { forgetful = !!kept1; throw Object.assign(e, { device }); }
        log("つながらない（" + n + " 回目）: " + e.message + "。3 秒おいてやり直す。バンドの画面を点けておいてください", "bad"); tell("busy", "つながらないので、やり直しています（" + (n + 1) + " 回目。" + (kept1 ? 2 : 5) + " 回まで）", "バンドの画面を点けて、スマホに近づけてください", 1);
        await new Promise((ok) => setTimeout(ok, 3000));
      }
    }
    log("つながった", "ok");
    const services = await gatt.getPrimaryServices();
    log("サービス: " + services.map((s) => s.uuid).join(", "));
    const svc = await gatt.getPrimaryService(H.SERVICE);
    const write = await svc.getCharacteristic(H.WRITE), notify = await svc.getCharacteristic(H.NOTIFY);
    // Messages: an answer goes to whoever waits for (service, command); the rest is logged.
    const none = new Uint8Array(0), B = (...x) => Uint8Array.from(x);
    const reader = new H.Reader(), waiting = new Map(), hooks = new Map(), link = { key: null, counter: 0, slice: 0xf4, mtu: 244 };
    const quiet = new Set(["1,28", "1,2c", "7,b", "2c,5", "19,5"]); // pairing secrets and the wearer's records: never print these bodies
    const name = (m) => m.service.toString(16) + "," + m.command.toString(16);
    const SECRET = { "1,1": [9], "1,33": [5, 9], "1,7": [9, 0x1e, 0x22, 0x23, 0x29], "34,1": [5, 6] }; // serial, device id, address, signatures
    const hidden = (n, t) => (SECRET[n] || []).includes(t);
    const show = (items, n) => { for (const [t, v] of items) log("    " + t.toString(16).padStart(2, "0") + " = " + (hidden(n, t) && v.length > 1 ? "（個体の番号は出さない。" + v.length + " バイト）" : H.hex(v) + (v.length > 3 && v.every((x) => x > 31 && x < 127) ? " 「" + new TextDecoder().decode(v) + "」" : ""))); };
    notify.addEventListener("characteristicvaluechanged", async (ev) => {
      try {
        for (const m of reader.push(new Uint8Array(ev.target.value.buffer))) {
          const n = name(m), sealed = !m.raw || (m.body[0] === 0x7c && m.body[1] === 1 && m.body[2] === 1); // a file block may come either way
          const body = link.key && sealed ? await H.open(m.body, link.key, true) : m.body;
          const items = m.raw ? [] : H.tlvDecode(body);
          if (hooks.has(n) && hooks.get(n)(m.raw ? body : items) !== false) continue; // records on their way: too many to print
          log("← " + n + (body !== m.body ? "（暗号）" : "") + (waiting.has(n) ? "" : " バンドから"));
          if (!quiet.has(n)) show(m.raw ? [[0, m.body]] : items, n);
          if (waiting.has(n)) { waiting.get(n)(items); waiting.delete(n); }
          // "Tell me about the phone": the band repeats this until it is answered.
          else if (n === "1,10" && link.key && !items.some(([t]) => t === 0x7f)) await put(1, 0x10, H.tlvEncode(phoneInfo(items.map(([t]) => t))));
        }
      } catch (e) { log("  読み解けない: " + e.message, "bad"); }
    });
    await notify.startNotifications();
    // We name no maker and no model. The app version is one the band accepts (the value Gadgetbridge uses).
    function phoneInfo(tags) {
      const known = { 2: none, 4: none, 8: new TextEncoder().encode("14"), 0x11: H.u32(1600103320), 0x15: none };
      return tags.filter((t) => t !== 0 && t !== 0x0f).map((t) => [t, known[t] || B(0)]);
    }
    // One write at a time: the phone refuses a second one while the first is on its way.
    let line = Promise.resolve();
    const put = (...message) => { const turn = line.then(() => putNow(...message)); line = turn.catch(() => {}); return turn; };
    async function putNow(service, command, body, plain) {
      const b = link.key && !plain ? await H.seal(body, link.key, H.nextIv(link), true) : body;
      for (const f of H.frames(service, command, b, link.slice)) for (let i = 0; i < f.length; i += link.mtu) await write.writeValueWithoutResponse(f.slice(i, i + link.mtu));
      const n = service.toString(16) + "," + command.toString(16);
      if (!quiet.has(n) || service === 1) log("→ " + n + (link.key && !plain ? "（暗号）" : ""));
    }
    const request = (service, command, body, ms) => new Promise((ok, ng) => {
      const n = service.toString(16) + "," + command.toString(16);
      const t = setTimeout(() => { waiting.delete(n); ng(new Error(n + " の返事が " + ms / 1000 + " 秒来ない")); }, ms);
      waiting.set(n, Object.assign((x) => { clearTimeout(t); ok(x); }, { lost() { clearTimeout(t); ng(new Error("バンドとの接続が切れた")); } }));
      put(service, command, body).catch((e) => { clearTimeout(t); waiting.delete(n); ng(e); });
    });
    device.addEventListener("gattserverdisconnected", () => {
      s.lost = true; cut(); if (s.over) return; // we hung up ourselves
      log("切れた", "bad"); if (s.ready) ended();
      for (const [n, w] of waiting) { log("  待っていた返事: " + n); w.lost(); } waiting.clear();
    });

    s.gatt = gatt;
    // While the band's "broadcast" screen is open it calls itself "Band HR", gives the heart rate, and leaves our own talk unanswered.
    // So the band itself says what is wanted: records to send, or the heart rate of this moment to show.
    const broadcasting = () => { s.broadcasting = s.ready = true; return s; };
    if (!again && /Band HR/i.test(device.name)) return broadcasting();
    let hello;
    try { hello = await request(1, 1, H.tlvEncode([[1, none], [2, none], [3, none], [4, none]]), HOPE.greet); }
    catch (e) { if (kept1 && !s.lost && await beating(gatt, peek ? HOPE.listen : 4000)) return broadcasting(); throw Object.assign(e, { screen: true, device }); } // a remembered band keeps its old name
    if (peek) throw Object.assign(new Error("返事をした"), { clock: true, device });
    const lp = explainLinkParams(hello);
    log("認証の版 " + lp.authVersion + "、supportType " + lp.deviceSupportType);
    link.slice = lp.sliceSize || link.slice; link.mtu = Math.min(lp.mtu || link.mtu, 512);
    if (lp.deviceSupportType !== 4) throw Object.assign(new Error("この版は supportType 4 だけを扱う"), { name: "Unsupported" });

    // Who we are, and the key from the first pairing. Both stay in this phone's browser.
    let self = localStorage.getItem("band.self");
    if (!self) { self = C.HEX(H.random(16)); localStorage.setItem("band.self", self); }
    const slot = "band.token." + device.id;
    const way = await C.negotiate(request, self, "Android");
    log("認証の道: " + way.kind + "（" + way.authType + "）");
    if (way.kind !== "hichain") throw Object.assign(new Error("HiChain Lite の道は、まだ書いていない"), { name: "Unsupported" });
    let token = localStorage.getItem(slot) && H.unhex(localStorage.getItem(slot));
    if (!token) {
      const pin = await C.readPin(request, lp.authVersion, lp.encryptMethod);
      log("PIN を受け取った（" + pin.length + " バイト）");
      log("★ バンドの画面に確認が出たら、承認してください（60 秒待ちます）", "ok"); tell("you", "バンドの画面を見て、承認（✓）を押してください", "60 秒まで待ちます。承認すると、自動で先へ進みます", 2);
      const tick = setInterval(() => log("  …バンドの返事を待っています"), 10000);
      try { token = await C.handshake(request, 1, await C.sha256Hex(pin), self, log); } finally { clearInterval(tick); }
      localStorage.setItem(slot, H.hex(token));
    } else log("前回の合鍵を使う");
    tell("busy", "バンドと確かめ合っています", NEAR, 2);
    link.key = await C.handshake(request, 2, token, self, log);
    log("認証できた。ここからは暗号で話す", "ok"); tell("busy", "バンドの設定を整えています", NEAR, 3);

    // The first questions after pairing. One failure does not stop the rest.
    const ask = async (what, s, c, body, use = () => {}) => { try { use(await request(s, c, body, 6000)); log(what + ": 返事あり", "ok"); } catch (e) { log(what + ": " + e.message, "bad"); } };
    await ask("機種と版", 1, 7, H.tlvEncode([1, 2, 7, 9, 10, 0x11, 0x12, 0x16, 0x1a, 0x1d, 0x1e, 0x1f, 0x20, 0x21, 0x22, 0x23].map((t) => [t, none])));
    const off = -new Date().getTimezoneOffset();
    await ask("時計を合わせる", 1, 5, H.tlvEncode([[1, H.u32(Math.floor(Date.now() / 1000))], [2, B(off < 0 ? -Math.trunc(off / 60) + 128 : Math.trunc(off / 60), Math.abs(off) % 60)]]));
    await ask("電池", 1, 8, H.tlvEncode([[1, none]]));
    // What can it do? First the services, then the messages of each service, then the "expanded" bits.
    const kinds = Uint8Array.from([2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,29,32,34,35,36,37,38,39,42,43,45,46,48,50,51,52,53]), can = {};
    const messages = { 0x01: "040708090a0d0e10111213141b1a1d21222324292a2b322e31303536372f", 0x02: "010405060708", 0x03: "010304", 0x04: "01", 0x05: "01", 0x06: "01", 0x07: "0103050708090a0e1013161517181b1c1d1e21222324252829061f", 0x08: "010203", 0x09: "010b0c0d0e0f", 0x0a: "01090a", 0x0b: "0103", 0x0c: "01", 0x0d: "01", 0x0f: "0103050607080a0b0c", 0x10: "01", 0x11: "01", 0x12: "01", 0x13: "01", 0x14: "01", 0x15: "01", 0x16: "010307", 0x17: "010406070b0c10121517", 0x18: "010204050609", 0x19: "0104", 0x1a: "0103070506", 0x1b: "010f191a", 0x1d: "0102030405060708090a", 0x20: "01020304090a", 0x22: "01", 0x23: "020b", 0x24: "0102030405060708090a0b0c", 0x25: "02040e", 0x26: "0203", 0x27: "010e", 0x2a: "0106", 0x2b: "12", 0x2d: "01", 0x2e: "010203", 0x30: "01", 0x32: "01", 0x33: "0102", 0x34: "01", 0x35: "0304" };
    await ask("使える機能の種類", 1, 2, H.tlvEncode([[1, kinds]]), (r) => {
      H.tlvGet(r, 2).forEach((v, i) => { if (v && messages[kinds[i]]) can[kinds[i]] = []; }); can[1] = [];
    });
    const queue = Object.keys(can).map(Number), room = link.slice - 32 - ((link.slice - 32) % 16) - 4;
    while (queue.length) {
      let body = new Uint8Array(0);
      while (queue.length) {
        const more = H.concat(body, H.tlvEncode([[2, B(queue[0])], [3, H.unhex(messages[queue[0]])]]));
        if (more.length + 5 > room) break;
        body = more; queue.shift();
      }
      await ask("使える電文", 1, 3, H.tlvEncode([[0x81, body]]), (r) => {
        let s = 0;
        for (const [t, v] of H.tlvDecode(H.tlvGet(r, 0x81))) {
          if (t === 2) s = v[0];
          if (t === 4) can[s] = [...H.unhex(messages[s])].filter((_, i) => v[i]);
        }
      });
    }
    const does = (s, c) => (can[s] || []).includes(c);
    let extra = new Uint8Array(0);
    if (does(1, 0x37)) await ask("広げた能力", 1, 0x37, H.tlvEncode([[1, none]]), (r) => { extra = H.tlvGet(r, 1) || extra; });
    const more = (n) => ((extra[n >> 3] || 0) >> (n & 7) & 1) === 1;
    log("電文の対応: " + Object.entries(can).map(([s, c]) => Number(s).toString(16) + ":" + H.hex(Uint8Array.from(c))).join(" "));

    // Finish the first set-up, so that the band leaves its QR code.
    // Same order as Gadgetbridge; only what the band says it understands.
    const say = (x) => new TextEncoder().encode(x);
    if (does(0x1a, 5) && does(0x1a, 6)) await ask("アカウントは無い", 0x1a, 5, H.tlvEncode(more(0xac) ? [[1, B(0)], [3, B(1)]] : [[1, B(0)]]));
    else if (does(0x1a, 1)) await ask("アカウントは無い", 0x1a, 1, H.tlvEncode([[1, none]]));
    if (does(1, 0x31)) await ask("設定の状態", 1, 0x31, H.tlvEncode([1, 2, 3, 4, 5, 6].map((t) => [t, none])));
    if (more(182)) await ask("こちらの能力", 1, 0x3f, H.tlvEncode([[1, H.unhex("fdf733fa2937")]]));
    if (more(109)) await put(1, 0x3e, H.tlvEncode([[1, B(1)], [2, say(device.name)], [3, B(0)]])); // "I am the main phone": no answer comes
    if (does(1, 0x12)) await ask("運動の種類", 1, 0x12, H.tlvEncode([[1, none]]));
    if (does(1, 0x35)) await ask("つながった印", 1, 0x35, H.tlvEncode([[1, B(1)]]));
    if (does(1, 0x1a)) await ask("左腕に着ける", 1, 0x1a, H.tlvEncode([[1, B(1)]]));
    if (does(1, 0x32)) await ask("時間帯", 1, 0x32, H.tlvEncode([[1, H.u32(Math.floor(Date.now() / 1000))], [2, B(off < 0 ? -Math.trunc(off / 60) + 128 : Math.trunc(off / 60), Math.abs(off) % 60)], [3, say(Intl.DateTimeFormat().resolvedOptions().timeZone)]]));
    await ask("言葉を日本語に", 0x0c, 1, H.tlvEncode([[1, say("ja-JP")], [2, B(0)]]));
    if (does(1, 4)) await ask("年月日の順と 24 時間", 1, 4, H.tlvEncode([[0x81, H.tlvEncode([[2, B(1)], [3, B(2)]])]]));
    // From now on, let the band measure by itself, day and night (this uses more of its battery).
    for (const [what, c, v] of [["睡眠を詳しく記録する", 0x16, B(1)], ["心拍を自動で測る", 0x17, B(1)], ["SpO2 を自動で測る", 0x24, B(1)], ["安静時の心拍を知らせる", 0x23, H.u32(1)]])
      if (does(7, c)) await ask(what, 7, c, H.tlvEncode([[1, v]]));
    return Object.assign(s, { ready: true, does, more, ask, put, io: { request, put, on: (n, f) => (f ? hooks.set(n, f) : hooks.delete(n)) } });
  } catch (e) { log("失敗: " + e.name + ": " + e.message, "bad"); if (link0) { forgetful = true; e.device = link0; } s.close(); throw e; }
}
root.BandLink = { open, live, HOPE, known, forget, pulse, NEAR };
})(typeof globalThis !== "undefined" ? globalThis : this);
