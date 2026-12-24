/* The "connect" part of web/live.html against a pretend band whose first try fails, as the real one's does.
 * Run: node tests/live_connect.js
 */
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const html = fs.readFileSync(path.join(__dirname, "../web/live.html"), "utf8");
const code = html.slice(html.indexOf("const parse = dv"), html.indexOf("function stop()"));
const said = [], got = [], on = {};
const box = { scrollIntoView() {}, childNodes: [], append(x) { this.childNodes.push(x); }, get lastChild() { return this.childNodes.at(-1); }, get firstChild() { return this.childNodes[0]; } };
let refuse = 1, notify, dropped = 0;
const gatt = { disconnect() { dropped++; }, async connect() { if (refuse-- > 0) throw new Error("Connection attempt failed."); return {
  getPrimaryService: async () => ({ getCharacteristic: async () => ({ addEventListener: (_, f) => { notify = f; }, startNotifications: async () => {} }) }) }; } };
const bluetooth = { requestDevice: async () => ({ name: "HUAWEI Band HR-TEST", gatt, addEventListener: (n, f) => { on[n] = f; } }) };
const make = new Function("navigator", "setMode", "add", "addEventListener", "$", "document", "let device = null; function stop() { device = null; }\n" + code + "\nreturn { connect, stop };");
(async () => {
  const page = make({ bluetooth }, (m, t) => said.push(m + "|" + t), (v) => got.push(v), () => {}, () => box, { createElement: () => ({ textContent: "", remove() { box.childNodes.shift(); } }) });
  await page.connect();
  assert.ok(said.some((s) => s.includes("1 回目）。3 秒"))); assert.equal(said.at(-1), "live|つながりました: HUAWEI Band HR-TEST"); assert.equal(dropped, 1);
  notify({ target: { value: new DataView(Uint8Array.of(0, 84).buffer) } }); assert.deepEqual(got, [84]);
  const feed = box.childNodes.map((x) => x.textContent).join("\n"); for (const x of ["FOUND", "TIMEOUT", "LINK UP", "NOTIFY ON", "2A37 ← 00 54   HR 84"]) assert.ok(feed.includes(x), x);
  on.gattserverdisconnected(); assert.ok(said.at(-1).includes("切れました"));
  refuse = 9; const going = page.connect(); await new Promise((r) => setTimeout(r, 100)); page.stop(); await going; // "stop" ends the tries
  assert.equal(refuse, 8);
  console.log("ok: retries, shows the heart rate, reports a lost link, stops when told");
})().catch((e) => { console.error(e); process.exit(1); });
