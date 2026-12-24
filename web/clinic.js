// The clinic's screen, the part without a screen: dummy people, and the rules that say who to look at first.
// A band has a number and values, and no name. Who wears it is in a table that only the viewer's browser keeps
// (KEY below): it is never sent to the server, and never put in an address.
// Every patient is compared with his or her own usual days, not with other people. Not a diagnosis.
(function (root) {
  "use strict";
  const DAY = 86400000, DAYS = 30;
  const RULE = { rest: 10, restDays: 3, spo2: 90, spo2Nights: 2, sleepLess: 90, stepsRatio: 0.5, silentHours: 24, off: 3, needDays: 7 };
  const LEVEL = { high: 0, silent: 1, mid: 2, unreg: 3, wait: 3, few: 4, ok: 5, stopped: 6 };
  const median = (l) => { const a = [...l].sort((x, y) => x - y), n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null; };
  const mean = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
  const has = (l, k) => l.map((d) => d[k]).filter((v) => v != null);
  const hm = (m) => Math.floor(m / 60) + "時間" + String(Math.round(m % 60)).padStart(2, "0") + "分";

  // The usual: the median of the days before the last week.
  const usual = (p) => { const old = p.days.slice(0, -7), u = {}; for (const k of ["rest", "spo2", "sleep", "steps"]) { const v = has(old, k); u[k] = v.length >= RULE.needDays ? median(v) : null; } return u; };
  // -> { level, reasons: [{ code, text }] }. "Nothing came" is never called "fine".
  function judge(p, now) {
    const u = usual(p), r = [], last3 = p.days.slice(-3), last7 = p.days.slice(-7), silent = (now - p.last) / 3600000;
    if (p.state) return { level: p.level || "silent", usual: u, reasons: [{ code: p.level || "silent", text: p.state }] }; // what the page knows about the way here
    if (silent >= RULE.silentHours) return { level: "silent", usual: u, reasons: [{ code: "silent", text: p.file ? "ファイルの記録が " + Math.max(1, Math.floor(silent / 24)) + " 日前で終わっている（新しいファイルを読み込む）" : (silent < 48 ? "きのうから" : Math.floor(silent / 24) + " 日前から") + "記録が届いていない（外している・電池切れ・送り忘れなど。状態は分からない）" }] };
    const rest = has(last3, "rest"), spo2 = has(last3, "spo2").filter((v) => v < RULE.spo2), sleep = mean(has(last3, "sleep")), steps = mean(has(last7, "steps"));
    if (u.rest != null && rest.length === RULE.restDays && rest.every((v) => v >= u.rest + RULE.rest)) r.push({ code: "rest", high: true, text: "安静時の心拍が 3 日続けて高い（普段 " + Math.round(u.rest) + " → " + Math.round(mean(rest)) + "）" });
    if (spo2.length >= RULE.spo2Nights) r.push({ code: "spo2", high: true, text: "夜の SpO2 が " + RULE.spo2 + "% を下回った（3 晩のうち " + spo2.length + " 晩、最低 " + Math.min(...spo2) + "%）" });
    if (u.sleep != null && sleep != null && sleep <= u.sleep - RULE.sleepLess) r.push({ code: "sleep", text: "睡眠が短い（普段 " + hm(u.sleep) + " → " + hm(sleep) + "）" });
    if (u.steps != null && steps != null && steps <= u.steps * RULE.stepsRatio) r.push({ code: "steps", text: "歩く量が半分以下（普段 " + Math.round(u.steps).toLocaleString("ja-JP") + " → " + Math.round(steps).toLocaleString("ja-JP") + " 歩）" });
    // Only what was counted. The page never names a disease: that is for people to say.
    if (p.beats && p.beats.sure && p.beats.off >= RULE.off) r.push({ code: "beats", text: "脈の間隔が、1 分間に " + p.beats.off + " 回、大きくずれた" });
    if (r.length) return { level: r.some((x) => x.high) ? "high" : "mid", usual: u, reasons: r };
    const short = Object.keys(u).filter((k) => u[k] == null); // the usual needs needDays days from before the last week: two weeks in all. Say so, and how far we are
    if (short.length) { const n = Math.min(...short.map((k) => has(p.days, k).length)), what = short.length === 4 ? "" : short.map((k) => ({ rest: "安静時の心拍", spo2: "夜の SpO2", sleep: "睡眠", steps: "歩数" })[k]).join("・") + "の";
      return { level: "few", usual: u, reasons: [{ code: "few", text: "この人の普段は、" + what + "記録が " + (7 + RULE.needDays) + " 日分たまると分かる（いま " + n + " 日分）" }] }; }
    return { level: "ok", usual: u, reasons: [] };
  }
  // A check mark holds only for the reasons it was given for: a new reason brings the patient back.
  const mark = (j) => j.reasons.map((x) => x.code).join("+");
  const checked = (j, note) => !!(note && note.mark && note.mark === mark(j));
  const order = (list) => [...list].sort((a, b) => !!a.dummy - !!b.dummy || a.done - b.done || LEVEL[a.judge.level] - LEVEL[b.judge.level] || (a.visit ?? Infinity) - (b.visit ?? Infinity) || 0);

  const KEY = "vital.people", COLS = ["band", "name", "age", "why", "visit", "key", "phone"], NOBODY = { name: "", age: null, why: "", visit: null, key: null, phone: null }; // key: the only thing that opens this person's box; phone: the public half of what this person's phone signs with (box.js)
  const ymd = (t) => { const d = new Date(t); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const midnight = (s) => { const [y, m, d] = s.slice(0, 10).split("-").map(Number); return +new Date(y, m - 1, d); };
  // The table: { band number: { name, age, why, visit, key, phone } }.
  const table = (store, now) => { try { const t = JSON.parse(store.getItem(KEY)); if (t && typeof t === "object") return t; } catch (e) { /* broken: start again from the dummies */ } return Object.fromEntries(dummies(now).map((b) => [b.id, b.wearer])); };
  const toTsv = (t) => [COLS, ...Object.entries(t).map(([band, w]) => COLS.map((k) => String((k === "band" ? band : w[k]) ?? "").replace(/[\t\r\n]+/g, " ")))].map((r) => r.join("\t")).join("\n") + "\n";
  function fromTsv(text) {
    const [head, ...rows] = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l !== "").map((l) => l.split("\t")), t = {};
    if (!head || !["band", "name", "age", "why", "visit"].every((k) => head.includes(k))) throw new Error("対応表のファイルではありません");
    rows.forEach((r, i) => {
      const { band, name, age, why, visit, key = "", phone = "" } = Object.fromEntries(head.map((k, n) => [k, r[n]])), day = (v) => v === "" || (/^\d{4}-\d\d-\d\d$/.test(v) && ymd(midnight(v)) === v);
      if (r.length !== head.length || !/^([\w-]{43}\.[\w-]{43})?$/.test(key) || !/^([\w-]{43}\.[\w-]{43})?$/.test(phone) || !/^[A-Za-z0-9-]{1,40}$/.test(band) || Object.hasOwn(t, band) || !/^\d{0,3}$/.test(age) || !day(visit)) throw new Error((i + 2) + " 行目が読めません");
      t[band] = { name, age: age === "" ? null : Number(age), why, visit: visit || null, key: key || null, phone: phone || null };
    });
    return t;
  }
  // The files that band.html and band_dev.html write, carried by hand. FILES: where they were kept before inbox.js (moved from there once).
  const FILES = "vital.bands", KINDS = ["minutes", "sleep", "stress", "hrv", "apnea", "emotion", "more", "beats"], STAGES = ["awake", "rem", "light", "deep", "nap"];
  const files = (store) => { try { const f = JSON.parse(store.getItem(FILES)); if (f && typeof f === "object") return f; } catch (e) { /* broken: none */ } return {}; };
  function readFile(text, empty = false) { // only numbers get in, whatever the file says
    const bad = () => { throw new Error("測った値のファイル（vital_records.json）ではありません"); }, ok = Number.isFinite, obj = (x) => x && typeof x === "object" && !Array.isArray(x);
    let x; try { x = JSON.parse(text); } catch (e) { bad(); } if (!obj(x) || !obj(x.minutes) || !obj(x.sleep)) bad();
    const r = {}, nums = (o) => (obj(o) ? Object.fromEntries(Object.entries(o).filter(([k, v]) => ok(v) && /^[a-z][A-Za-z0-9]{0,15}$/.test(k))) : bad());
    for (const k of KINDS) {
      r[k] = {};
      for (const [t, v] of Object.entries(x[k] || {})) {
        if (!/^\d{12,14}$/.test(t)) bad();
        if (k === "minutes" || k === "more") r[k][t] = nums(v);
        else if (k === "sleep") { const n = nums(v); if (!ok(n.start) || !ok(n.end) || !Array.isArray(v.stages) || !v.stages.every((s) => Array.isArray(s) && ok(s[0]) && ok(s[1]) && STAGES.includes(s[2]))) bad(); r[k][t] = { ...n, stages: v.stages.map((s) => s.slice(0, 3)) }; }
        else if (k === "beats") { if (!Array.isArray(v) || v.length > 400 || !v.every((x) => Array.isArray(x) && ok(x[0]) && ok(x[1]))) bad(); r[k][t] = v.map((x) => x.slice(0, 2)); }
        else if (ok(v) && (k !== "apnea" || [1, 2, 3, 4].includes(v))) r[k][t] = v; else bad();
      }
    }
    if (!empty && !Object.keys(r.minutes).length && !Object.keys(r.sleep).length) throw new Error("ファイルに記録が入っていません");
    return r;
  }
  const nextId = (used) => { let n = 1; while (used.includes("BAND-" + String(n).padStart(2, "0"))) n++; return "BAND-" + String(n).padStart(2, "0"); };
  // bands + table -> the people on the list
  const join = (bands, t) => bands.map((b) => {
    const w = { ...NOBODY, ...t[b.id] };
    return { ...b, ...w, wearer: undefined, name: w.name || "名前なし", visit: w.visit ? midnight(w.visit) : null };
  });
  const patients = (now) => { const d = dummies(now); return join(d, Object.fromEntries(d.map((b) => [b.id, b.wearer]))); };

  // Dummy bands (dummy: true), each with the dummy person who wears it at first. The same every time, apart from the dates.
  function dummies(now) {
    let seed = 20261224; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }, wob = (n) => (rnd() + rnd() - 1) * n;
    const today = new Date(now); today.setHours(0, 0, 0, 0);
    // One "day" is 24 hours counted back from now, named after the morning in it, so that today is never half a day.
    const morning = new Date(now); morning.setHours(6, 30, 0, 0); if (+morning > now) morning.setDate(morning.getDate() - 1);
    const make = (id, name, age, why, visitIn, base, change = () => {}, opt = {}) => {
      const days = Array.from({ length: DAYS }, (_, i) => {
        const back = DAYS - 1 - i, t = new Date(morning); t.setDate(t.getDate() - back);
        const d = { t: +t, rest: Math.round(base[0] + wob(3)), spo2: Math.round(base[1] + wob(1.5)), sleep: Math.round(base[2] + wob(45)), steps: Math.max(0, Math.round(base[3] * (1 + wob(0.35)))) };
        change(d, back);
        if (back >= (opt.days || DAYS) || back < (opt.silent || 0)) d.rest = d.spo2 = d.sleep = d.steps = null;
        return d;
      });
      const visit = new Date(today); visit.setDate(visit.getDate() + visitIn);
      return { id, dummy: true, beats: opt.off ? { sure: true, off: opt.off } : null, live: id === "DUMMY-06", seed: age, pulse: days[DAYS - 1].rest, wearer: { name, age, why, visit: ymd(visit), key: null, phone: null }, days, last: opt.silent ? now - opt.silent * DAY - 5 * 3600000 : Math.max(+morning, now - Math.round(5 + rnd() * 50) * 60000) };
    };
    return [
      make("DUMMY-01", "架空 一郎", 72, "高血圧", 5, [62, 95, 400, 6200], (d, b) => { if (b < 4) { d.rest += 15 - b; d.steps *= 0.6; d.steps = Math.round(d.steps); } }),
      make("DUMMY-02", "架空 二葉", 58, "睡眠の相談", 0, [66, 94, 380, 5400], (d, b) => { if (b < 6 && b !== 1) d.spo2 = 86 + (b % 3); }),
      make("DUMMY-03", "見本 三太", 81, "心不全の経過", 1, [70, 94, 420, 2300], () => {}, { silent: 2 }),
      make("DUMMY-04", "見本 四季", 45, "不眠", 12, [64, 96, 390, 7800], (d, b) => { if (b < 5) d.sleep -= 150; }),
      make("DUMMY-05", "例題 五月", 67, "糖尿病", 0, [68, 96, 410, 6800], (d, b) => { if (b < 8) d.steps = Math.round(d.steps * 0.35); }),
      make("DUMMY-06", "例題 六郎", 76, "高血圧", 3, [60, 95, 430, 4900]),
      make("DUMMY-07", "架空 七海", 39, "健診の後の経過", 20, [58, 97, 400, 9100]),
      make("DUMMY-08", "見本 八雲", 63, "高血圧", 0, [65, 96, 395, 7200], () => {}, { days: 4 }),
      make("DUMMY-09", "例題 九重", 70, "不整脈の経過", 8, [63, 95, 405, 5600], () => {}, { off: 7 }),
      make("DUMMY-10", "架空 十和", 54, "高血圧・糖尿病", 15, [67, 96, 370, 6400]),
    ];
  }
  // A real person's records (records.js), in the same form. null: none.
  function real(r, now, bundle, id) {
    const times = [...Object.keys(r.minutes), ...Object.values(r.sleep).map((n) => n.end)].map(Number); if (!times.length) return null;
    const cut = (o, a, b) => Object.fromEntries(Object.entries(o).filter(([t]) => t >= a && t < b));
    const days = Array.from({ length: DAYS }, (_, i) => {
      const to = now - (DAYS - 1 - i) * DAY, morning = new Date(to); morning.setHours(6, 30, 0, 0); if (+morning > to) morning.setDate(morning.getDate() - 1);
      const b = bundle({ minutes: cut(r.minutes, to - 1.5 * DAY, to), sleep: Object.fromEntries(Object.entries(r.sleep).filter(([, n]) => n.end >= to - DAY && n.end < to)), stress: {}, hrv: {} }, to), n = b && b.night, any = b && b.day.hr.length;
      return { t: +morning, rest: any ? b.day.resting_hr : null, spo2: n ? n.spo2[0] : null, sleep: n ? n.sleep_minutes : null, steps: any ? b.day.steps_total : null };
    });
    const b = bundle(r, now);
    return { id, file: true, dummy: false, beats: b && b.day.beats, days, last: Math.max(...times) };
  }
  // The heart rate at a moment (null: nothing comes).
  function heart(p, t) {
    if (!p.dummy) return null; // the real heart rate is only on live.html, while the band is connected
    if (t - p.last > 6 * 3600000) return null;
    const s = t / 1000 + p.seed * 7, rest = p.pulse;
    return Math.round(rest + 11 + 3 * Math.sin(s / 9) + 2 * Math.sin(s / 3.7) + 3 * Math.sin(s / 41));
  }
  // The last 8 days in the form of the band's own records (records.js), so that live.html draws them as it draws real ones.
  function records(p, now) {
    let seed = p.seed * 7919; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const r = { read: now, minutes: {}, sleep: {}, stress: {}, hrv: {}, beats: {} }, FIVE = 300000, HOUR = 3600000;
    p.days.slice(-8).forEach((d, i, list) => {
      if (d.rest == null) return;
      const to = now - (list.length - 1 - i) * DAY, from = to - DAY, end = d.t, wake = 10, start = end - (d.sleep + wake) * 60000;
      const stages = [], cycle = [["light", 25], ["deep", 30], ["light", 20], ["rem", 15]]; let at = start, left = d.sleep, k = 0, woke = false;
      while (left > 0) {
        if (!woke && left <= d.sleep / 2) { stages.push([at, at + wake * 60000, "awake"]); at += wake * 60000; woke = true; }
        const [s, m] = cycle[k++ % 4], n = Math.min(m, left); stages.push([at, at + n * 60000, s]); at += n * 60000; left -= n;
      }
      if (end <= p.last) r.sleep[start] = { start, end, stages, score: Math.max(30, Math.min(95, Math.round(45 + d.sleep / 10 - (d.spo2 < RULE.spo2 ? 12 : 0)))), wakes: 1 };
      const slots = []; for (let t = Math.ceil(from / FIVE) * FIVE; t < to; t += FIVE) slots.push(t);
      const asleep = (t) => t >= start && t < end, busy = slots.filter((t) => { const h = new Date(t).getHours(); return h >= 8 && h < 21 && !asleep(t) && t <= p.last; }), w = busy.map(() => rnd() ** 4), sum = w.reduce((a, b) => a + b, 0) || 1;
      const steps = new Map(busy.map((t, x) => [t, Math.floor(d.steps * w[x] / sum)])); if (busy.length) steps.set(busy[0], steps.get(busy[0]) + d.steps - [...steps.values()].reduce((a, b) => a + b, 0));
      const night = []; for (let t = Math.ceil(start / FIVE) * FIVE; t < end; t += FIVE) night.push(t);
      const lowest = night[Math.floor(night.length * 0.6)], rest = night[night.length - 2];
      for (const t of new Set([...night, ...slots])) {
        if (t > p.last) continue;
        const n = steps.get(t) || 0, m = { hr: Math.round(asleep(t) ? d.rest - 2 + rnd() * 7 : d.rest + 9 + rnd() * 9 + Math.min(35, n / 12)) };
        if (t === lowest) m.spo2 = d.spo2; else if (asleep(t) ? t % (3 * FIVE) === 0 : t % HOUR === 0) m.spo2 = Math.min(99, Math.max(asleep(t) ? d.spo2 : 94, Math.round((asleep(t) ? d.spo2 + 1 : 95) + rnd() * 3)));
        if (t === rest) m.rest = d.rest;
        if (n) { m.steps = n; m.cal = n * 38; }
        r.minutes[t] = m;
      }
    });
    if (p.beats) { // a beat too early, then a longer wait, every now and then
      const l = [], base = Math.round(60000 / (p.pulse + 8)); for (let i = 0; i < 68; i++) l.push([base + Math.round(rnd() * 40 - 20), 1]);
      const odd = p.beats.off; for (let i = 0; i < odd; i++) l[8 + i * 8][0] = Math.round(base * (i % 2 ? 1.35 : 0.68)); r.beats[Math.min(p.last, now - 60000)] = l;
    }
    return r;
  }
  root.Clinic = { FILES, files, readFile, nextId, KEY, NOBODY, dummies, table, join, toTsv, fromTsv, ymd, real, heart, records, RULE, DAYS, judge, usual, mark, checked, order, patients, hm };
  if (typeof module !== "undefined") module.exports = root.Clinic;
})(typeof globalThis !== "undefined" ? globalThis : this);
