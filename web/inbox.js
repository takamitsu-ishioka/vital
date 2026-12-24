// What the clinic has received, kept on the clinic's PC (IndexedDB), and the only door by which it comes in.
// Kept by person and month, so that nothing has to be thrown away and the list reads only the last weeks.
// A letter is taken only if the patient's phone signed it, and only the hours the patient's will covers.
(function (root) {
  "use strict";
  const KINDS = ["minutes", "sleep", "stress", "hrv", "apnea", "emotion", "more", "beats"], DAY = 86400000, month = (t) => new Date(Number(t)).toISOString().slice(0, 7);
  const done = (q) => new Promise((ok, ng) => { q.onsuccess = () => ok(q.result); q.onerror = () => ng(q.error); });
  let opened = null;
  const db = () => (opened ??= new Promise((ok, ng) => { const q = root.indexedDB.open("vital", 1); q.onupgradeneeded = () => { q.result.createObjectStore("months"); q.result.createObjectStore("meta"); }; q.onsuccess = () => ok(q.result); q.onerror = () => ng(q.error); }));
  const range = (id, from = "") => root.IDBKeyRange.bound(id + "/" + from, id + "/\uffff");
  const disk = { // { "id/2026-12": records }, { id: meta }
    async read(id, from) { const s = (await db()).transaction(["months", "meta"]), m = s.objectStore("months"), [meta, keys, rows] = await Promise.all([done(s.objectStore("meta").get(id)), done(m.getAllKeys(range(id, from))), done(m.getAll(range(id, from)))]); return { meta: meta || {}, months: Object.fromEntries(keys.map((k, i) => [k, rows[i]])) }; },
    async write(id, months, meta) { const s = (await db()).transaction(["months", "meta"], "readwrite"); for (const [k, v] of Object.entries(months)) s.objectStore("months").put(v, k); s.objectStore("meta").put(meta, id); await new Promise((ok, ng) => { s.oncomplete = ok; s.onabort = s.onerror = () => ng(s.error); }); },
    async drop(id) { const s = (await db()).transaction(["months", "meta"], "readwrite"); s.objectStore("months").delete(range(id)); s.objectStore("meta").delete(id); await new Promise((ok, ng) => { s.oncomplete = ok; s.onabort = s.onerror = () => ng(s.error); }); },
  };
  let at = disk; const use = (other) => { at = other; }; // tests bring their own
  const alone = (fn) => (root.navigator && root.navigator.locks ? root.navigator.locks.request("vital-inbox", fn) : fn()); // two tabs must not write over each other
  const together = (months) => { const r = Object.fromEntries(KINDS.map((k) => [k, {}])); for (const m of Object.values(months)) for (const k of KINDS) Object.assign(r[k], m[k]); return r; };
  // -> { r, meta }: the last weeks, or everything
  async function load(id, now = Date.now(), all = false) { const x = await at.read(id, all ? "" : month(now - 33 * DAY)); return { r: together(x.months), meta: x.meta }; }
  const keep = (id, r, change = (m) => m) => alone(async () => {
    const x = await at.read(id, ""), out = {};
    for (const k of KINDS) for (const [t, v] of Object.entries(r[k] || {})) { const m = id + "/" + month(t); out[m] ??= Object.fromEntries(KINDS.map((j) => [j, { ...((x.months[m] || {})[j]) }])); out[m][k][t] = v; }
    await at.write(id, out, change(x.meta));
  });
  const drop = (id) => alone(() => at.drop(id));
  // Look into the box of one person. row: the table's { key, phone }. -> { state, phone, sent }
  // state: ok | stopped | none | gone | net (no server) | bad (cannot be read) | other (not this patient's phone)
  async function fetch(id, row) {
    let b; try { b = await root.Box.get(row.key); } catch (e) { return { state: e.name === "OperationError" || /箱の形/.test(e.message) ? "bad" : "net" }; }
    if (b.state !== "ok") return { state: b.state };
    let l, r; try { l = await root.Box.readLetter(b.text, (await root.Box.open(row.key)).id); r = root.Clinic.readFile(l.data, true); } catch (e) { return { state: "bad" }; }
    if (row.phone && row.phone !== l.phone) return { state: "other" };
    const { since, until } = l.will, { meta } = await load(id), state = until ? "stopped" : "ok";
    if (!until && meta.phone === l.phone && (meta.until || meta.sent > l.sent)) return { state: meta.until ? "stopped" : "ok", phone: l.phone, sent: meta.sent }; // an old letter put back: ignored. "No more" is always heard, whatever the phone's clock says, and is final
    if (meta.sent !== l.sent || meta.phone !== l.phone) {
      for (const k of KINDS) for (const t of Object.keys(r[k])) if (Number(t) < since || (until && Number(t) >= until)) delete r[k][t];
      await keep(id, r, (m) => ({ ...m, sent: l.sent, phone: l.phone, since, until, wills: [...(m.wills || []).filter((w) => w.text !== l.paper.text), l.paper] }));
    }
    return { state, phone: l.phone, sent: l.sent };
  }
  // The heart rate of this moment, while the patient shows it. -> { sent, live: [[time, bpm]] }, { over: true } when the patient stopped, or null. Never kept.
  async function live(row) {
    if (!row || !row.key || !row.phone) return null;
    try {
      const box = await root.Box.aside(row.key), b = await root.Box.get(box); if (b.state !== "ok") return null;
      const l = await root.Box.readLetter(b.text, box.id), x = JSON.parse(l.data).live; if (l.phone !== row.phone || !Array.isArray(x)) return null; if (l.will.until) return { over: true };
      const good = x.filter((v) => Array.isArray(v) && v.every(Number.isFinite) && v[0] >= l.will.since && v[1] > 0 && v[1] < 300); return good.length ? { sent: l.sent, live: good } : null;
    } catch (e) { return null; }
  }
  // Is it going on? The phone writes every 2 seconds; its clock may be wrong, so what counts is that something new keeps coming.
  // -> "on", "cut" (it was on, and went silent without a word: the phone's page is behind another, or no signal), or "" (not shown)
  function watcher() {
    let sent = 0, seen = 0;
    return (l) => {
      if (l && l.over) { seen = 0; return ""; }
      if (l && l.sent !== sent) { if (sent || Math.abs(Date.now() - l.sent) < 10000) seen = Date.now(); sent = l.sent; }
      const quiet = Date.now() - seen; return !seen || quiet > 600000 ? "" : quiet < 10000 ? "on" : "cut";
    };
  }
  root.Inbox = { live, watcher, load, keep, drop, fetch, use };
  if (typeof module !== "undefined") module.exports = root.Inbox;
})(typeof globalThis !== "undefined" ? globalThis : this);
