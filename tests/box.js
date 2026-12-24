/* The box end to end: the real server program, the real encryption. Run: node tests/box.js */
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawn } = require("node:child_process");
globalThis.crypto ??= require("node:crypto").webcrypto;
const kept = require("./memory_inbox.js")(), Inbox = require("../web/inbox.js"); require("../web/clinic.js");
const Box = require("../web/box.js"), PORT = 18787, dir = fs.mkdtempSync(path.join(os.tmpdir(), "vital-box-")), real = globalThis.fetch;
globalThis.fetch = (u, o) => real(`http://127.0.0.1:${PORT}/` + u, o);
const server = spawn("bash", [path.join(__dirname, "../server/vital_box_serve.sh"), dir, String(PORT)], { stdio: "ignore" });
const raw = (id, method, token, body) => globalThis.fetch("box/" + id, { method, body, headers: token ? { "X-Box-Token": token } : {} }).then((r) => r.status);
(async () => {
  for (let i = 0; ; i++) { try { await raw("0".repeat(32), "GET"); break; } catch (e) { if (i > 50) throw e; await new Promise((r) => setTimeout(r, 100)); } }
  const key = await Box.newKey(), other = await Box.newKey(), phone = await Box.invite(key), b = await Box.open(key), o = await Box.open(other), text = JSON.stringify({ hr: 61, word: "ひみつ" });
  assert.match(key, Box.KEY); assert.match(phone, Box.INVITE); assert.deepEqual(await Box.get(key), { state: "none" });
  assert.equal(await Box.put(phone, text), "ok"); assert.deepEqual(await Box.get(key), { state: "ok", text }); assert.equal(await Box.put(phone, text + " "), "ok"); assert.equal((await Box.get(key)).text, text + " ");
  const onDisk = fs.readFileSync(path.join(dir, b.id + ".box")), [secret, pub] = key.split("."), all = onDisk.toString("latin1") + b.id + b.token; // everything the server ever sees
  for (const x of ["ひみつ", "hr", secret, pub]) assert.ok(!all.includes(x) && !onDisk.includes(Buffer.from(x))); for (const x of [secret, pub]) assert.ok(!onDisk.includes(Buffer.from(x, "base64url")) && !all.includes(Buffer.from(x, "base64url").toString("hex")));
  assert.ok(!phone.includes(secret)); assert.ok(!Buffer.from(phone, "base64url").includes(Buffer.from(secret, "base64url"))); await assert.rejects(Box.get(phone)); // the QR code cannot open the box
  assert.equal((await Box.open(phone)).id, b.id); assert.notEqual(b.id, o.id);
  assert.equal(await raw(b.id, "PUT", o.token, "x"), 403); assert.equal(await raw(b.id, "PUT", null, "x"), 403); assert.equal(await raw(b.id, "DELETE", o.token), 403); assert.equal(await raw(b.id, "PUT", b.id, "x"), 403); // knowing where it is does not let you write
  assert.equal(await raw("../../etc/passwd", "GET"), 404); assert.equal(await raw(b.id + "0", "GET"), 404);
  assert.equal(await raw(b.id, "PUT", b.token, Buffer.alloc(2 * 1024 * 1024 + 1)).catch(() => 413), 413); assert.equal((await Box.get(key)).text, text + " ");
  await assert.rejects(Box.unseal(o, new Uint8Array(onDisk))); const bent = new Uint8Array(onDisk); bent[40] ^= 1; await assert.rejects(Box.unseal(b, bent)); // another key, a changed byte
  // The second pair: whose will, from when, until when.
  { const k = await Box.newKey(), inv = await Box.invite(k), id = (await Box.open(k)).id, me = await Box.newSigner(), thief = await Box.newSigner(), T = Math.floor(Date.now() / 60000) * 60000 - 600000;
    const data = (...min) => ({ minutes: Object.fromEntries(min.map((m) => [T + m * 60000, { hr: 60 + m }])), sleep: {}, stress: {}, hrv: {} }), have = async () => Object.values((await Inbox.load("P")).r.minutes).map((x) => x.hr - 60).join(), send = async (who, will, d) => { const l = await Box.letter(who, id, will, d); await Box.put(inv, l.text); return l; };
    const row = { key: k, phone: null }; assert.equal((await Inbox.fetch("P", row)).state, "none");
    const first = await send(me, { since: T + 60000 }, data(0, 1, 2)); let g = await Inbox.fetch("P", row); assert.equal(g.state, "ok"); assert.equal(await have(), "1,2"); row.phone = g.phone; // minute 0 is before the will: not taken
    await send(thief, { since: 0 }, data(5)); assert.equal((await Inbox.fetch("P", row)).state, "other"); assert.equal(await have(), "1,2"); // somebody who copied the QR code
    const l = JSON.parse(first.text), forged = async (change) => { const x = JSON.parse(first.text); change(x); await Box.put(inv, JSON.stringify(x)); return (await Inbox.fetch("P", row)).state; };
    assert.equal(await forged((x) => { x.data.text = x.data.text.replace('"hr":61', '"hr":99'); }), "bad"); assert.equal(await forged((x) => { x.will.text = x.will.text.replace(/"since":\d+/, '"since":0'); }), "bad"); assert.equal(await forged((x) => { x.will = x.data; }), "bad");
    await assert.rejects(Box.readLetter(first.text, "0".repeat(32))); // signed for another box
    await new Promise((r) => setTimeout(r, 5)); await send(me, { since: T + 60000, until: T + 240000 }, data(1, 2, 3, 4, 5)); g = await Inbox.fetch("P", row); assert.equal(g.state, "stopped"); assert.equal(await have(), "1,2,3"); // it works forward only: what came before stays, nothing after
    await Box.put(inv, first.text); assert.equal((await Inbox.fetch("P", row)).state, "stopped"); assert.equal(await have(), "1,2,3"); // an old letter put back
    assert.equal(kept.meta.P.wills.length, 2); assert.match(kept.meta.P.wills[1].text, /"until":\d+/); await Inbox.drop("P"); assert.equal(await have(), ""); }
  // The phone's clock was set back an hour: "no more" is still heard at once, and an older, later-looking letter cannot undo it.
  { const k = await Box.newKey(), inv = await Box.invite(k), id = (await Box.open(k)).id, me = await Box.newSigner(), T = Math.floor(Date.now() / 60000) * 60000 - 600000, row = { key: k, phone: null }, clock = Date.now;
    const put = async (will, n) => { const l = await Box.letter(me, id, will, { minutes: { [T + n * 60000]: { hr: 60 + n } }, sleep: {} }); await Box.put(inv, l.text); return l; }, have = async () => Object.values((await Inbox.load("Q")).r.minutes).map((x) => x.hr - 60).join();
    const one = await put({ since: T }, 1); row.phone = (await Inbox.fetch("Q", row)).phone;
    try { Date.now = () => clock() - 3600000;
      const two = await put({ since: T, sent: one.sent }, 2); assert.ok(two.sent > one.sent); await Inbox.fetch("Q", row); assert.equal(await have(), "1,2"); // the phone knows when it sent last
      await put({ since: T, until: T + 240000 }, 3); assert.equal((await Inbox.fetch("Q", row)).state, "stopped"); assert.equal(await have(), "1,2,3"); // even if it does not
      await Box.put(inv, two.text); assert.equal((await Inbox.fetch("Q", row)).state, "stopped"); assert.ok((await Inbox.load("Q")).meta.until); } finally { Date.now = clock; }
    await Inbox.drop("Q"); }
  // The heart rate of this moment: another box, same rules.
  { const k = await Box.newKey(), inv = await Box.invite(k), me = await Box.newSigner(), thief = await Box.newSigner(), a = await Box.aside(inv), b2 = await Box.aside(k), T = Date.now(), row = { key: k, phone: me.x + "." + me.y };
    assert.equal(a.id, b2.id); assert.notEqual(a.id, (await Box.open(k)).id); assert.equal(await Inbox.live(row), null);
    const say = async (who, will, live) => Box.put(a, (await Box.letter(who, a.id, will, { live })).text), is = Inbox.watcher();
    await say(me, { since: T }, [[T - 1000, 60], [T, 71], [T + 1, 72]]); const l = await Inbox.live(row); assert.deepEqual(l.live, [[T, 71], [T + 1, 72]]); assert.equal(is(l), "on"); // nothing from before "show"
    assert.equal(await Inbox.live({ ...row, phone: null }), null); await say(thief, { since: T }, [[T, 99]]); assert.equal(await Inbox.live(row), null); // another phone
    await say(me, { since: 1, until: Date.now() }, []); const over = await Inbox.live(row); assert.deepEqual(over, { over: true }); assert.equal(is(over), ""); assert.equal((await Inbox.load("P")).meta.sent, undefined); // stopped; nothing kept
    const old = Inbox.watcher(); assert.equal(old({ sent: T - 3600000 }), ""); assert.equal(old({ sent: T - 3599000 }), "on"); { const real = Date.now; Date.now = () => real() + 11000; assert.equal(old({ sent: T - 3599000 }), "cut"); assert.equal(old(null), "cut"); Date.now = () => real() + 700000; assert.equal(old(null), ""); Date.now = real; } // left over from yesterday: not now. A wrong clock, but moving: now
    await Box.end(k); assert.equal(await say(me, { since: T }, [[T, 70]]), "gone"); }
  await Box.end(phone); assert.deepEqual(await Box.get(key), { state: "gone" }); assert.equal(await Box.put(phone, text), "gone"); await Box.end(key); assert.deepEqual(fs.readdirSync(dir).filter((f) => f.startsWith(b.id)), [b.id + ".gone"]); // ended for good
  await Box.end(other); assert.equal(await Box.put(await Box.invite(other), text), "gone"); // ended before anything was sent
  console.log("ok: seals, sends, opens; others can neither write nor read; the server never sees either key; ended means ended; signed letters only, within the will, forward only");
})().then(() => 0, (e) => { console.error(e); return 1; }).then((c) => { server.kill(); fs.rmSync(dir, { recursive: true }); process.exit(c); });
