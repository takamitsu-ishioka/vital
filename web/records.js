// What the band has stored: minutes (heart rate, SpO2, steps), sleep, stress, HRV.
// Asks for it, understands the answers, keeps them in this phone's browser, and shapes them for live.html.
// The formats and numbers come from reading Gadgetbridge's HUAWEI code (AGPL-3.0). Nothing is sent to any server.
(function (root) {
  "use strict";
  const H = root.Huawei || require("./huawei.js");
  const KEY = "band.records", DAY = 86400000, KEEP_DAYS = 30;
  const none = new Uint8Array(0), B = (...x) => Uint8Array.from(x), text = (s) => new TextEncoder().encode(s);
  const u64 = (n) => H.concat(H.u32(Math.floor(n / 2 ** 32)), H.u32(n % 2 ** 32));
  const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
  const num = (items, t) => { const v = H.tlvGet(items, t); return v ? H.readUint(v) : undefined; };
  const STAGE = { 1: "light", 2: "rem", 3: "deep", 4: "awake", 5: "nap" }; // nap: asleep, stage not measured

  // One minute: a bitmap says which values follow. Heart rate and bit 0x20 take one byte, the rest of the first map two.
  function parseMinute(b) {
    let i = 0; const m = {}, first = b[i++], second = first & 0x80 ? b[i++] : 0;
    const take = (n) => { if (i + n > b.length) throw new Error("1 分の記録が短すぎる"); const v = H.readUint(b.slice(i, i + n)); i += n; return v; };
    for (const bit of [1, 2, 4, 8, 0x10, 0x20, 0x40]) if (first & bit) {
      const v = take(bit === 0x20 || bit === 0x40 ? 1 : 2), name = { 2: "steps", 4: "cal", 8: "dist", 0x40: "hr" }[bit] || "u" + bit; // u1, u16, u32: nobody knows what they mean, so they go on as they are
      m[name] = v;
    }
    for (let bit = 1; bit < 0x100; bit <<= 1) if (second & bit) { const v = take(1), name = { 1: "spo2", 2: "rest" }[bit] || "v" + bit; m[name] = v; }
    for (const k of ["hr", "spo2", "rest"]) if (m[k] === 0 || m[k] === 255) delete m[k]; // "not measured"
    return m;
  }
  // One answer to 7,0b: a start time and minutes counted from it. -> [[t_ms, minute]]
  function parseMinutes(items) {
    const box = H.tlvDecode(H.tlvGet(items, 0x81)), start = num(box, 3);
    return H.tlvAll(box, 0x84).map((x) => { const it = H.tlvDecode(x); return [(start + 60 * num(it, 5)) * 1000, parseMinute(H.tlvGet(it, 6))]; });
  }

  // The sleep file: a 32-byte head, then records of 32 bytes + summary (TLV) + stages (little-endian seconds, stage, 3 spare).
  // Beat by beat, for one minute: the time since the beat before (ms) and how well it was seen (0 = not). -> [[ms, quality]]
  const BEATS = { ms: 60000, offer: 120000 };
  async function readBeats(io, cut) {
    const out = [];
    io.on("19,5", (it) => { for (const x of H.tlvAll(H.tlvDecode(H.tlvGet(it, 0x82) || none), 0x83)) { const r = H.tlvDecode(x), ms = num(r, 4); if (ms !== undefined) out.push([ms, num(r, 5) || 0]); } return true; });
    try { await io.put(0x19, 1, H.tlvEncode([[1, B(3)]])); await Promise.race([new Promise((ok) => setTimeout(ok, BEATS.ms)), cut]); }
    finally { io.on("19,5", null); await Promise.race([io.put(0x19, 1, H.tlvEncode([[1, B(4)]])).catch(() => {}), new Promise((ok) => setTimeout(ok, 3000))]); }
    return out;
  }
  // Which beats came early or late: more than a fifth away from the middle one of the ten around it. A count, not a diagnosis.
  // The band also sends empty places (0 ms): they are not beats, and say nothing about how well it saw.
  function rhythm(list) {
    const good = list.filter((x) => x[1] > 0 && x[0] >= 300 && x[0] <= 2500), points = []; let at = 0, off = 0;
    good.forEach(([ms], i) => {
      const near = [...good.slice(Math.max(0, i - 5), i), ...good.slice(i + 1, i + 6)].map((y) => y[0]).sort((a, b) => a - b), odd = near.length >= 4 && Math.abs(ms - near[Math.floor(near.length / 2)]) > near[Math.floor(near.length / 2)] / 5;
      at += ms; if (odd) off++; points.push([at, ms, odd]);
    });
    return { good: good.length, ms: at, off, sure: at >= 45000, points }; // sure: the beats we have fill three quarters of the minute
  }

  const SLEEP = { 700013686: "asleep", 700013298: "bed", 700013973: "rise", 700013156: "wake", 700013786: "valid", 700013245: "score", 700013721: "snore",
    700013436: "hrMin", 700013502: "hrMax", 700013340: "spo2Min", 700013026: "spo2Max", 700013646: "breathMin", 700013492: "breathMax",
    700013878: "hrv", 700013635: "wakes", 700013670: "turns", 700013580: "hrAvg", 700013468: "spo2Avg", 700013886: "breathAvg",
    700013254: "quality", 700013679: "deepPart", 700013713: "latency", 700013232: "efficiency", 700013759: "rdi", 700013824: "hrvDays", 700013355: "hrvHigh", 700013305: "hrvLow", 700013236: "breathDays", 700013225: "breathHigh", 700013839: "breathLow",
    700013718: "spo2Days", 700013227: "spo2High", 700013633: "spo2Low", 700013810: "hrDays", 700013841: "hrHigh", 700013722: "hrLow", 700013821: "prepare", 700013925: "feeling", 700013697: "version" };
  function value(type, b) {
    if (type === 6 && b.length === 8) return view(b).getFloat64(0);
    if (![1, 2, 3, 4].includes(type) || !b.length || H.hex(b) === "bf800000" || b.every((x) => x === 255)) return undefined; // -1 = none
    return H.readUint(b);
  }
  function parseSleep(file, bedTime) {
    const nights = [];
    for (let i = 32; i + 32 <= file.length;) {
      const v = view(file.slice(i, i + 32)), version = v.getUint8(8), kind = v.getUint8(9), nSum = v.getUint16(10), nDet = v.getUint32(12);
      i += 32;
      const sum = version === 1 ? file.slice(i, i + nSum) : none; i += sum.length;
      if (i + nDet > file.length) throw new Error("睡眠の記録が途中で切れている");
      const det = file.slice(i, i + nDet); i += nDet;
      if (version !== 1 || kind !== 2) continue;
      const s = {};
      for (const [t, a] of H.tlvDecode(sum)) if (t & 0x80) for (const [t2, b] of H.tlvDecode(a)) if (t2 & 0x80) {
        const it = H.tlvDecode(b), name = SLEEP[num(it, 3)] || "c" + num(it, 3), x = H.tlvGet(it, 5) && value(num(it, 4), H.tlvGet(it, 5));
        if (x !== undefined && x >= 0) s[name] = x;
      }
      if (!s.asleep) continue;
      if (s.valid === undefined) for (const k of ["bed", "rise", "score", "snore"]) delete s[k]; // the band fills these with noise
      let at = Math.floor((bedTime && s.bed ? s.bed : s.asleep) / 60) * 60000; // seconds -> ms, on the minute
      const start = at, stages = [];
      for (let k = 0; k + 8 <= det.length; k += 8) {
        const sec = view(det).getUint32(k, true), stage = STAGE[det[k + 4]];
        if (!sec || sec % 60 || sec > DAY / 1000 || !stage) continue;
        const last = stages[stages.length - 1], end = at + sec * 1000;
        if (last && last[2] === stage) last[1] = end; else stages.push([at, end, stage]);
        at = end;
      }
      nights.push({ ...s, start, end: Math.max(at, (s.wake || 0) * 1000), stages });
    }
    return nights;
  }
  // The stress file: 48 bytes of head (version at byte 10), then 66 bytes each.
  // -> [[t_ms, score, what else it says]]: how sure and how strong, the flags, and the ten numbers the score was made from (and two empty ones).
  function parseStress(file) {
    if (file.length < 48) return [];
    if (view(file).getUint16(10) !== 3) throw new Error("ストレスの記録の版 " + view(file).getUint16(10) + " は未対応");
    const out = [];
    for (let i = 48; i + 66 <= file.length; i += 66) { const v = view(file.slice(i, i + 66)); if (!v.getUint32(0) || !v.getUint32(4) || !v.getUint8(12)) continue;
      const rest = { stStart: v.getUint32(0) * 1000, stKind: v.getUint32(8), stLevel: v.getUint8(13), stC: v.getUint8(14), stType: v.getUint8(15), stAcc: v.getUint8(16), stPpg: v.getUint8(17) };
      for (let k = 0; k < 12; k++) { const x = v.getFloat32(18 + k * 4); if (Number.isFinite(x)) rest["st" + (k + 1)] = x; }
      out.push([v.getUint32(4) * 1000, v.getUint8(12), rest]); }
    return out;
  }
  // The "dictionary": rows of (start, end, changed) with numbered values.
  const DICT = { hrv: { id: 500044, value: 500044831 }, emotion: { id: 500031, value: 500031195 }, apnea: { id: 500002, value: 500002847 } };
  function parseDict(data, want) {
    const items = H.tlvDecode(data), rows = [], more = []; let last = 0;
    for (const block of H.tlvAll(items, 0x83)) for (const row of H.tlvAll(H.tlvDecode(block), 0x84)) {
      const r = H.tlvDecode(row), t = num(r, 5); last = Math.max(last, t, num(r, 6) || 0, num(r, 0x0c) || 0);
      for (const g of H.tlvAll(r, 0x87)) for (const e of H.tlvAll(H.tlvDecode(g), 0x88)) {
        const it = H.tlvDecode(e), v = H.tlvGet(it, 0x0a);
        if (v && (v.length === 8 || v.length === 4)) { const x = v.length === 8 ? view(v).getFloat64(0) : view(v).getFloat32(0); if (num(it, 9) === want) rows.push([t, x]); else if (Number.isFinite(x)) more.push([t, "c" + num(it, 9), x]); }
      }
    }
    return { id: num(items, 2), rows, more, last };
  }

  // Asking. io: request(service, command, body, ms), put(service, command, body, plain), on(name, fn or null).
  async function readMinutes(io, from, to) {
    const n = num(H.tlvDecode(H.tlvGet(await io.request(7, 0x0a, H.tlvEncode([[0x81, none], [3, H.u32(from)], [4, H.u32(to)]]), 10000), 0x81)), 2) || 0;
    const out = [];
    for (let i = 0; i < n; i++) out.push(...parseMinutes(await io.request(7, 0x0b, H.tlvEncode([[0x81, H.tlvEncode([[2, H.u16(i)]])]]), 10000)));
    return out;
  }
  async function readFile(io, name, type, from, to, dict) {
    const r = await io.request(0x2c, 1, H.tlvEncode([[1, text(name)], [2, B(type)], [5, H.u32(from)], [6, H.u32(to)], ...(dict ? [[0x0c, H.u32(dict)]] : [])]), 10000);
    const id = num(r, 3), size = num(r, 4);
    if (id === undefined || size === undefined || size > 2 ** 27) throw new Error(name + ": バンドが渡さない（" + r.map(([t, v]) => t.toString(16) + "=" + H.hex(v)).join(" ") + "）");
    const file = new Uint8Array(size);
    if (size) {
      const info = await io.request(0x2c, 3, H.tlvEncode([[1, B(id)], [2, none], [3, none], [4, none], [5, none]]), 10000);
      const wait = (num(info, 2) || 10) * 1000, room = num(info, 4) || size, plain = !!num(info, 5), have = new Map();
      let got = 0, wake = () => {};
      io.on("2c,5", (b) => { // file, offset (4), spare, data
        if (b[0] !== id || b.length < 7) return;
        const at = H.readUint(b.slice(1, 5)), d = b.slice(6);
        if (at + d.length > size || have.has(at)) return;
        have.set(at, d.length); file.set(d, at); got += d.length; wake();
      });
      try {
        while (got < size) {
          const start = got, want = Math.min(room, size - got);
          await io.put(0x2c, 4, H.tlvEncode([[1, B(id)], [2, H.u32(start)], [3, H.u32(want)], ...(dict ? [[4, H.u32(dict)]] : [])]), plain);
          while (got < start + want) await new Promise((ok, ng) => { const t = setTimeout(() => ng(new Error(name + ": " + got + "/" + size + " バイトで止まった")), wait); wake = () => { clearTimeout(t); ok(); }; });
        }
      } finally { io.on("2c,5", null); }
    }
    await io.put(0x2c, 6, H.tlvEncode([[1, B(id)], [2, B(1)]]));
    return file;
  }
  // The dictionary is reached by letters between named programs. Commands: 1 ping, 2 data, 3 receipt.
  async function readDict(io, names, from, to, log) {
    const THEIRS = "hw.watch.health.filesync", OURS = "hw.unitedevice.datadictionarysync";
    let seq = 1, take = () => {};
    const str = (it, t) => new TextDecoder().decode(H.tlvGet(it, t) || none).replace(/\0+$/, "");
    io.on("34,1", (it) => {
      const cmd = num(it, 1);
      if (cmd === undefined) return true;            // "received", nothing more
      if (str(it, 3) !== THEIRS) return false;       // somebody else's letter
      if (cmd === 2) io.put(0x34, 1, H.tlvEncode([[1, B(3)], [2, H.tlvGet(it, 2)], [3, H.tlvGet(it, 4)], [4, H.tlvGet(it, 3)], [8, H.u32(0xcf)]])).catch(() => {});
      take(cmd, it); return true;
    });
    const talk = (cmd, from_, more, isIt) => new Promise((ok, ng) => {
      const n = ++seq, t = setTimeout(() => ng(new Error("辞書の返事が 8 秒来ない")), 8000);
      take = (c, it) => { const r = isIt(c, it, n); if (r !== undefined) { clearTimeout(t); take = () => {}; ok(r); } };
      io.put(0x34, 1, H.tlvEncode([[1, B(cmd)], [2, H.u16(n)], [3, text(from_)], [4, text(THEIRS)], ...more])).catch((e) => { clearTimeout(t); ng(e); });
    });
    const out = { more: [] };
    try {
      const code = await talk(1, "com.huawei.health", [], (c, it, n) => (c === 3 && num(it, 2) === n ? num(it, 8) || 0 : undefined));
      if (code !== 0xca) throw new Error("辞書の窓口が開かない（" + code + "）");
      for (const name of names) {
        const { id, value: want } = DICT[name], idBytes = H.u32(id).slice(H.u32(id).findIndex((x) => x)); out[name] = [];
        try {
          for (let since = from, turn = 0; turn < 100; turn++) {
            const ask = H.concat(B(1), H.tlvEncode([[1, B(1)], [2, idBytes], [5, u64(since)], [6, u64(to)], [0x0d, B(1)]]));
            const r = await talk(2, OURS, [[5, text("UniteDeviceManagement")], [6, text("SystemApp")], [7, ask]],
              (c, it) => { const d = H.tlvGet(it, 7); if (c !== 2 || !d || d[0] !== 1) return undefined; const p = parseDict(d.slice(1), want); return p.id === id ? p : undefined; });
            out[name].push(...r.rows); out.more.push(...r.more);
            if (!r.last || r.last + 1000 <= since) break;
            since = r.last + 1000;
          }
        } catch (e) { log(name + ": " + e.message, "bad"); }
      }
    } finally { io.on("34,1", null); }
    return out;
  }

  // Keeping. Keyed by time, so reading the same hours twice changes nothing.
  const blank = () => ({ minutes: {}, sleep: {}, stress: {}, hrv: {}, emotion: {}, apnea: {}, more: {}, beats: {}, read: 0 });
  function load(store) { try { return { ...blank(), ...JSON.parse(store.getItem(KEY) || "{}") }; } catch (e) { return blank(); } }
  function save(store, r, now) {
    for (const k of ["minutes", "sleep", "stress", "hrv", "emotion", "apnea", "more", "beats"]) for (const t of Object.keys(r[k])) if (Number(t) < now - KEEP_DAYS * DAY) delete r[k][t];
    r.read = now; store.setItem(KEY, JSON.stringify(r));
  }
  // Read everything. One kind failing does not stop the others. from: a day before the last reading, or two weeks.
  async function readAll(io, store, able, log, now = Date.now()) {
    const r = load(store), from = Math.floor(Math.max(able.since || 0, r.read ? r.read - DAY : now - 14 * DAY) / 1000), to = Math.floor(now / 1000), counts = {};
    const step = async (what, fn) => { try { const n = await fn(); counts[what] = n; log(what + ": " + n + " 件", "ok"); } catch (e) { log(what + ": " + e.message, "bad"); } save(store, r, now); };
    const put = (k, rows) => { for (const [t, v] of rows) r[k][t] = v; return rows.length; };
    const was = r.read; // "read" moves only when the minutes came in, so that a failed reading leaves no hole
    await step("1 分ごとの記録", async () => put("minutes", await readMinutes(io, from, to)));
    await step("睡眠", async () => {
      const nights = parseSleep(await readFile(io, "sequence_data", 0x16, from, to, 700013), able.bedTime);
      return put("sleep", nights.map((n) => [n.start, n]));
    });
    await step("ストレス", async () => { const l = parseStress(await readFile(io, "rrisqi_data.bin", 0x10, from, to)); for (const [t, , x] of l) r.more[t] = { ...r.more[t], ...x }; return put("stress", l); });
    const names = ["hrv", "emotion", "apnea"].filter((n) => able[n]);
    if (names.length) await step("HRV・気分・呼吸の乱れ", async () => { const d = await readDict(io, names, from * 1000, now, log); for (const [t, c, x] of d.more) r.more[t] = { ...r.more[t], [c]: x }; return names.reduce((n, k) => n + put(k, d[k]), 0); });
    if (counts["1 分ごとの記録"] === undefined || counts["睡眠"] === undefined) { r.read = was; store.setItem(KEY, JSON.stringify(r)); }
    return counts;
  }

  // Everything the band gave, one row for each kind of value, whether we know its meaning or not.
  // Not here: the stages of sleep (drawn elsewhere), "not measured" marks, and the raw parts of the stress file.
  const SAID = { minutes: ["1 分ごと", { hr: "心拍", rest: "安静時の心拍", spo2: "SpO2", steps: "歩数", cal: "活動カロリー（cal）", dist: "距離（m）" }],
    sleep: ["睡眠ごと", { asleep: "眠った時刻", wake: "目が覚めた時刻", bed: "床に入った時刻", rise: "床を出た時刻", score: "点数", valid: "有効の印", quality: "記録の質", deepPart: "深い眠り（deepPart）", prepare: "寝る準備をした時刻", feeling: "目覚めの気分（番号の意味は不明）", version: "記録の版", latency: "寝つくまでの時間", efficiency: "睡眠効率", rdi: "RDI（呼吸障害の指数）",
      wakes: "目覚め", turns: "寝返り", snore: "いびき", hrMin: "心拍 最低", hrMax: "心拍 最高", hrAvg: "心拍 平均", spo2Min: "SpO2 最低", spo2Max: "SpO2 最高", spo2Avg: "SpO2 平均", breathMin: "呼吸数 最低", breathMax: "呼吸数 最高", breathAvg: "呼吸数 平均", hrv: "HRV",
      hrLow: "心拍 普段の下", hrHigh: "心拍 普段の上", hrDays: "心拍 普段が決まるまでの日数", spo2Low: "SpO2 普段の下", spo2High: "SpO2 普段の上", spo2Days: "SpO2 普段が決まるまでの日数", breathLow: "呼吸数 普段の下", breathHigh: "呼吸数 普段の上", breathDays: "呼吸数 普段が決まるまでの日数", hrvLow: "HRV 普段の下", hrvHigh: "HRV 普段の上", hrvDays: "HRV 普段が決まるまでの日数" }],
    hrv: ["ときどき", "HRV（RMSSD）"], stress: ["ときどき", "ストレス"], emotion: ["ときどき", "気分（番号の意味は不明）"], apnea: ["ときどき", "呼吸の乱れ（4 段階）"], more: ["ときどき", { c500031842: "気分の細かい値（覚醒）", c500031347: "気分の細かい値（快・不快）", c500031160: "気分の細かい値（元の状態）",
      stStart: "ストレスを測り始めた時刻", stLevel: "ストレスの段階（1〜4）", stKind: "ストレスの計算の種類", stC: "ストレスの印 c（意味は不明）", stType: "ストレスの測り方（番号の意味は不明）", stAcc: "ストレスの印 acc（動きの印らしい）", stPpg: "ストレスの印 ppg（光の印らしい）",
      st1: "ストレスの元: 一番多い間隔の拍の数", st2: "ストレスの元: 心拍のばらつき", st3: "ストレスの元: 間隔の幅（ms）", st4: "ストレスの元: とても遅いゆれの割合（%）", st5: "ストレスの元: RMSSD（ms）", st6: "ストレスの元: 一番多い間隔（ms）", st7: "ストレスの元: ばらつきの縦横の比", st8: "ストレスの元: 速いゆれの強さ", st9: "ストレスの元: 遅いゆれの強さ", st10: "ストレスの元: 遅いゆれの割合（%）" }], beats: ["押したとき", "1 拍ごとの間隔（届いた数）"] };
  function every(r) {
    const rows = new Map(), add = (kind, key, label, t, v) => { const id = kind + "." + key, x = rows.get(id) || { id, when: SAID[kind][0], label: label || "意味の分からない値（" + key + "）", known: !!label, n: 0, min: Infinity, max: -Infinity, at: 0, last: null }; x.n++; x.min = Math.min(x.min, v); x.max = Math.max(x.max, v); if (t >= x.at) { x.at = t; x.last = v; } rows.set(id, x); };
    for (const [kind, [, names]] of Object.entries(SAID)) for (const [t, v] of Object.entries(r[kind] || {})) {
      if (kind === "beats") add(kind, kind, names, Number(t), v.length);
      else if (typeof names === "string") add(kind, kind, names, Number(t), v);
      else for (const [k, x] of Object.entries(v)) if (typeof x === "number" && !(kind === "sleep" && ["start", "end"].includes(k))) add(kind, k, names[k], Number(t), x);
    }
    return [...rows.values()].map((x) => ({ ...x, clock: ["sleep.asleep", "sleep.wake", "sleep.bed", "sleep.rise", "sleep.prepare", "more.stStart"].includes(x.id) }));
  }

  // Shaping for live.html (the same form as tools/vital_bundle_build.py). Only measured values; what is missing is null or empty.
  function bundle(r, now = Date.now()) {
    const rows = (k) => Object.entries(r[k] || {}).map(([t, v]) => [Number(t), v]).sort((a, b) => a[0] - b[0]);
    const all = rows("minutes"), stress = rows("stress"), hrv = rows("hrv"), apnea = rows("apnea"), nights = rows("sleep").map(([, n]) => n);
    if (!all.length && !nights.length) return null;
    const within = (list, a, b) => list.filter(([t]) => t >= a && t < b), of = (list, k) => list.filter(([, m]) => m[k] !== undefined).map(([t, m]) => [t, m[k]]);
    const group = (list, width, how) => { const g = new Map(); for (const [t, v] of list) { const s = t - t % width; g.set(s, [...(g.get(s) || []), v]); } return [...g].map(([t, vs]) => [t, how === "sum" ? vs.reduce((a, b) => a + b, 0) : Math.round(vs.reduce((a, b) => a + b, 0) / vs.length)]); };
    const total = (list) => list.reduce((a, [, v]) => a + v, 0), latest = (list) => (list.length ? { t: list[list.length - 1][0], v: list[list.length - 1][1] } : null);
    const mins = (n) => n.stages.reduce((a, [x, y, s]) => a + (s === "awake" ? 0 : (y - x) / 60000), 0);
    const low = (list) => (list.length ? Math.min(...list) : null), high = (list) => (list.length ? Math.max(...list) : null);
    // One "night" may be slept in two parts: join records less than 4 hours apart.
    const joined = [];
    for (const n of nights) { const last = joined[joined.length - 1]; if (last && n.start - last.end < 4 * 3600000) { last.parts.push(n); last.end = Math.max(last.end, n.end); } else joined.push({ start: n.start, end: n.end, parts: [n] }); }
    const show = (j) => {
      const p = j.parts, main = p.reduce((a, b) => (mins(b) > mins(a) ? b : a)), pick = (k) => p.map((n) => n[k]).filter((v) => v !== undefined && v > 0), add = (k) => { const l = p.map((n) => n[k]).filter((v) => v !== undefined); return l.length ? l.reduce((a, b) => a + b, 0) : null; };
      const m = within(all, j.start, j.end), hr = of(m, "hr"), o = of(m, "spo2"), stages = p.flatMap((n) => n.stages), minutes = {};
      for (const [a, b, s] of stages) minutes[s] = (minutes[s] || 0) + Math.round((b - a) / 60000);
      return { start: j.start, end: j.end, parts: p.length, sleep_minutes: Math.round(p.reduce((a, n) => a + mins(n), 0)), stages, minutes, score: main.score ?? null,
        hr: [low([...pick("hrMin"), ...hr.map((x) => x[1])]), high([...pick("hrMax"), ...hr.map((x) => x[1])])], spo2: [low([...pick("spo2Min"), ...o.map((x) => x[1])]), high([...pick("spo2Max"), ...o.map((x) => x[1])])],
        breath: [low(pick("breathMin")), high(pick("breathMax"))], hrv: main.hrv || null, hrv_series: within(hrv, j.start, j.end), apnea: high(within(apnea, j.start, j.end + 1).map((x) => x[1])), wake_count: add("wakes"), turn_over: add("turns"), snore: add("snore"), hr_series: group(hr, 300000), spo2_series: o };
    };
    const until = Math.max(all.length ? all[all.length - 1][0] : 0, nights.length ? nights[nights.length - 1].end : 0);
    const d0 = now - DAY, d = within(all, d0, now + 1), rest = of(d, "rest");
    const days = []; for (let back = 6; back >= 0; back--) {
      const at = new Date(now); at.setHours(0, 0, 0, 0); at.setDate(at.getDate() - back); const next = new Date(at); next.setDate(next.getDate() + 1);
      const a = within(all, +at, +next), slept = joined.filter((j) => j.end >= +at && j.end < +next).map(show), main = slept.sort((x, y) => y.sleep_minutes - x.sleep_minutes)[0];
      days.push({ t: +at, steps: a.length ? total(of(a, "steps")) : null, resting_hr: low(of(a, "rest").map((x) => x[1])), sleep_score: main ? main.score : null, sleep_minutes: main ? main.sleep_minutes : null });
    }
    const beats = rows("beats").filter(([t]) => t <= now).map(([t, l]) => ({ t, ...rhythm(l) })), lastBeats = beats.filter((b) => b.t >= d0).pop() || null;
    for (const [i, day] of days.entries()) { const l = beats.filter((b) => b.sure && b.t >= day.t && b.t < (days[i + 1] ? days[i + 1].t : Infinity)); day.off = l.length ? Math.max(...l.map((b) => b.off)) : null; }
    const w0 = now - 7 * DAY, w = within(all, w0, now + 1);
    return { generated: r.read, data_until: until, device: "HUAWEI Band 11（このスマホで読み出し）", none: ["temp"],
      now: { spo2: latest(of(all, "spo2")), stress: latest(stress), temp: null }, night: joined.length ? show(joined[joined.length - 1]) : null,
      day: { start: d0, end: now, hr: group(of(d, "hr"), 300000), steps: group(of(d, "steps"), 3600000, "sum"), steps_total: total(of(d, "steps")), calories: Math.round(total(of(d, "cal")) / 1000),
        resting_hr: rest.length ? rest[rest.length - 1][1] : null, stress: within(stress, d0, now + 1), temp: [], spo2: of(d, "spo2"), hrv: within(hrv, d0, now + 1), beats: lastBeats },
      week: days, timeline: { start: w0, end: now, stages: joined.flatMap((j) => j.parts.flatMap((n) => n.stages)).filter(([a]) => a >= w0), hr: group(of(w, "hr"), 300000), spo2: of(w, "spo2"), steps: group(of(w, "steps"), 3600000, "sum"), stress: within(stress, w0, now + 1), temp: [] } };
  }

  root.BandRecords = { every, BEATS, readBeats, rhythm, parseMinute, parseMinutes, parseSleep, parseStress, parseDict, readMinutes, readFile, readDict, readAll, load, save, bundle, KEY };
  if (typeof module !== "undefined") module.exports = root.BandRecords;
})(typeof globalThis !== "undefined" ? globalThis : this);
