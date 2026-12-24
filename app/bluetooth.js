// Inside the Android app there is no Web Bluetooth. This gives the pages the part of it that they use, by way of Band.java.
(function (root) {
  "use strict";
  const phone = root.AndroidBand; if (!phone) return;
  const NAMES = { heart_rate: "180d", heart_rate_measurement: "2a37", device_information: "180a", battery_service: "180f" };
  const full = (u) => { const x = NAMES[u] || u; return x.length === 4 ? "0000" + x + "-0000-1000-8000-00805f9b34fb" : x; };
  const waiting = new Map(), devices = new Map(); let count = 0, current = null;
  const call = (what, a = "", b = "", c = "") => new Promise((ok, ng) => { waiting.set(++count, { ok, ng }); phone.call(count, what, a, b, c); });
  const err = (m) => (m === "NotFoundError" ? Object.assign(new Error("選ばれなかった"), { name: m }) : new Error(m));
  let line = Promise.resolve(); // the phone does one thing at a time with a band
  const next = (...x) => { const turn = line.then(() => call(...x)); line = turn.catch(() => {}); return turn; };
  const place = [];
  function device({ id, name }) {
    if (devices.has(id)) { devices.get(id).name = name; return devices.get(id); }
    const gone = []; let seen = new Map();
    const notFound = (u) => { throw Object.assign(new Error("窓口がない: " + u), { name: "NotFoundError" }); };
    const characteristic = (service, uuid) => {
      const key = service + " " + uuid; if (!seen.has(key)) { const l = []; seen.set(key, { uuid, l, addEventListener: (_, f) => l.push(f), startNotifications: () => next("notify", service, uuid), writeValueWithoutResponse: (v) => next("write", service, uuid, btoa(String.fromCharCode(...new Uint8Array(v.buffer ?? v, v.byteOffset ?? 0, v.byteLength)))) }); }
      return seen.get(key);
    };
    let services = [];
    const d = { id, name, addEventListener: (_, f) => gone.push(f), gatt: { connected: false,
      async connect() { current = d; seen = new Map(); const l = await call("connect", id); services = l.map((s) => ({ uuid: s.uuid, getCharacteristic: async (u) => (s.has.includes(full(u)) ? characteristic(s.uuid, full(u)) : notFound(u)) })); d.gatt.connected = true; return d.gatt; },
      disconnect() { if (current === d) call("disconnect").catch(() => {}); },
      getPrimaryServices: async () => services, getPrimaryService: async (u) => services.find((s) => s.uuid === full(u)) || notFound(u) },
      gone() { d.gatt.connected = false; for (const f of gone) f(); }, value(key, v) { const c = seen.get(key); if (c) for (const f of c.l) f({ target: { value: v } }); } };
    devices.set(id, d); return d;
  }
  // Chrome on the same phone has already made friends with the band: go on with its key, and with its clinic, so that the band need
  // not be reset. Any web page could send such a link, so the owner is asked, and what is already here is never replaced.
  const kept = root.localStorage, HANDED = "band.token.handed", CLINIC = "vital.clinic";
  async function takeOver() {
    const text = await call("handover"); if (!text) return;
    let x; try { x = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)))); } catch (e) { return root.alert("引き継ぎの中身を読めませんでした"); }
    const hex = (v) => typeof v === "string" && /^[0-9a-fA-F]{32,128}$/.test(v), c = x && x.clinic;
    if (!x || !hex(x.self) || !hex(x.token) || (c && !(/^[A-Za-z0-9_-]{64}$/.test(c.key) && Number.isFinite(c.since) && c.sign && typeof c.sign === "object"))) return root.alert("引き継ぎの中身が正しくありません");
    if (kept.getItem("band.self") || kept.getItem(CLINIC)) return root.alert("このアプリには、もう登録があります。引き継ぎませんでした");
    if (!root.confirm("Chrome の登録（バンドの合鍵" + (c ? "と、記録を送る病院" : "") + "）を、このアプリに引き継ぎますか？\n\n自分で「アプリに引き継ぐ」を押したときだけ、OK を押してください。")) return;
    kept.setItem("band.self", x.self); kept.setItem(HANDED, x.token); if (c) kept.setItem(CLINIC, JSON.stringify({ key: c.key, since: c.since, sent: c.sent || 0, sign: c.sign }));
    root.location.reload();
  }
  // Chrome knows the band by another name than the phone does: the key goes to the first band chosen here.
  function owned(d) { const t = kept.getItem(HANDED); if (t && /^HUAWEI/.test(d.name) && !/Band HR/i.test(d.name)) { if (!kept.getItem("band.token." + d.id)) kept.setItem("band.token." + d.id, t); kept.removeItem(HANDED); } return device(d); }
  // "Save as a file": a link with a download name does nothing in here, so the phone writes the file.
  if (root.HTMLAnchorElement) { const click = root.HTMLAnchorElement.prototype.click; root.HTMLAnchorElement.prototype.click = function () { if (!this.download || !this.href.startsWith("blob:")) return click.call(this); const name = this.download; fetch(this.href).then((r) => r.text()).then((t) => call("save", name, t)).catch((e) => root.alert("ファイルに出せませんでした: " + e.message)); }; }
  root.__band = {
    done(id, error, value) { const w = waiting.get(id); if (!w) return; waiting.delete(id); if (error === null) w.ok(value); else w.ng(err(error)); },
    event(kind, text) {
      if (kind === "place") for (const f of place) f(text);
      if (kind === "handover") takeOver();
      if (kind === "gone" && current) current.gone();
      if (kind === "value" && current) { const [s, c, v] = text.split(" "); current.value(s + " " + c, new DataView(Uint8Array.from(atob(v), (x) => x.charCodeAt(0)).buffer)); }
    },
    onPlace: (f) => place.push(f), // front | back (another app) | dark (screen off)
  };
  Object.defineProperty(root.navigator, "bluetooth", { configurable: true, value: {
    getDevices: async () => (await call("known")).map(owned),
    async requestDevice({ filters }) { return owned(await call("choose", JSON.stringify(filters.map((f) => f.namePrefix).filter(Boolean)), JSON.stringify(filters.flatMap((f) => f.services || []).map(full)))); },
  } });
  takeOver(); // opened by the link itself
})(typeof globalThis !== "undefined" ? globalThis : this);
