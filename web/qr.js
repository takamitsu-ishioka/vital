// A QR code from a short text (bytes, error correction M, versions 1 to 7 = up to 122 bytes). -> rows of booleans, or an SVG.
// Own code, no library: the text is a key, and no outside part should see it.
(function (root) {
  "use strict";
  const EC = [0, 10, 16, 26, 18, 24, 16, 18], BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4], DATA = [0, 16, 28, 44, 32, 43, 27, 31]; // per block, by version
  const EXP = [], LOG = []; for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= 0x11d; }
  const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
  function remainder(data, n) {
    let g = [1]; for (let i = 0; i < n; i++) { const h = [...g, 0]; g.forEach((c, j) => { h[j + 1] ^= mul(c, EXP[i]); }); g = h; }
    const r = [...data, ...Array(n).fill(0)]; for (let i = 0; i < data.length; i++) { const c = r[i]; if (c) g.forEach((x, j) => { r[i + j] ^= mul(x, c); }); }
    return r.slice(data.length);
  }
  const MASK = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2, (r, c) => ((r * c) % 2) + ((r * c) % 3), (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2];
  function penalty(m) {
    const n = m.length; let p = 0, dark = 0; const odd = [[1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1]];
    for (const at of [(i, j) => m[i][j], (i, j) => m[j][i]]) for (let i = 0; i < n; i++) {
      for (let j = 0, run = 0; j < n; j++) { run = j && at(i, j) === at(i, j - 1) ? run + 1 : 1; if (run === 5) p += 3; else if (run > 5) p++; }
      for (let j = 0; j + 11 <= n; j++) for (const o of odd) if (o.every((b, k) => at(i, j + k) === !!b)) p += 40;
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { dark += m[i][j]; if (i && j && m[i][j] === m[i - 1][j] && m[i][j] === m[i][j - 1] && m[i][j] === m[i - 1][j - 1]) p += 3; }
    return p + 10 * Math.floor(Math.abs(dark * 20 / (n * n) - 10));
  }
  function matrix(text) {
    const bytes = [...new TextEncoder().encode(text)], v = [1, 2, 3, 4, 5, 6, 7].find((x) => BLOCKS[x] * DATA[x] >= bytes.length + 2); if (!v) throw new Error("QR に入りきらない長さ");
    const bits = []; const put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push((x >> i) & 1); }, room = BLOCKS[v] * DATA[v] * 8;
    put(4, 4); put(bytes.length, 8); bytes.forEach((b) => put(b, 8)); put(0, Math.min(4, room - bits.length)); while (bits.length % 8) bits.push(0);
    const words = []; for (let i = 0; i < bits.length; i += 8) words.push(parseInt(bits.slice(i, i + 8).join(""), 2)); for (let i = 0; words.length < room / 8; i++) words.push(i % 2 ? 17 : 236);
    const d = Array.from({ length: BLOCKS[v] }, (_, i) => words.slice(i * DATA[v], (i + 1) * DATA[v])), e = d.map((x) => remainder(x, EC[v])), out = [];
    for (const part of [d, e]) for (let i = 0; i < part[0].length; i++) for (const b of part) out.push(b[i]);
    const n = 17 + 4 * v, base = Array.from({ length: n }, () => Array(n).fill(null)), set = (r, c, x) => { if (r >= 0 && c >= 0 && r < n && c < n) base[r][c] = !!x; };
    for (const [r, c] of [[3, 3], [3, n - 4], [n - 4, 3]]) for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const k = Math.max(Math.abs(i), Math.abs(j)); set(r + i, c + j, k !== 2 && k !== 4); }
    for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const spots = v === 1 ? [] : v < 7 ? [[n - 7, n - 7]] : [[6, 22], [22, 6], [22, 22], [22, 38], [38, 22], [38, 38]];
    if (v === 7) for (let i = 0; i < 18; i++) { const a = n - 11 + (i % 3), b = Math.floor(i / 3), x = (0x07c94 >> i) & 1; set(a, b, x); set(b, a, x); } // "this is version 7"
    for (const [r, c] of spots) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) set(r + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1);
    const format = (m, mask) => { // error correction M = 00
      let x = mask << 10; for (let i = 4; i >= 0; i--) if (x & (1 << (i + 10))) x ^= 0x537 << i; x = ((mask << 10) | x) ^ 0x5412; const b = (i) => !!((x >> i) & 1);
      for (let i = 0; i < 15; i++) { const r = i < 6 ? i : i < 8 ? i + 1 : n - 15 + i, c = i < 8 ? n - 1 - i : i < 9 ? 7 : 14 - i; m[r][8] = b(i); m[8][c] = b(i); } m[n - 8][8] = true;
    };
    format(base, 0); // marks these cells as taken
    let best = null;
    for (let k = 0; k < 8; k++) {
      const m = base.map((r) => [...r]); let i = 0;
      for (let c = n - 1, up = true; c > 0; c -= 2, up = !up) { if (c === 6) c--; for (let s = 0; s < n; s++) for (const x of [c, c - 1]) { const r = up ? n - 1 - s : s; if (base[r][x] !== null) continue; const bit = i < out.length * 8 ? (out[i >> 3] >> (7 - (i & 7))) & 1 : 0; i++; m[r][x] = !!bit !== (MASK[k](r, x) === 0); } }
      format(m, k); const p = penalty(m); if (!best || p < best.p) best = { p, m };
    }
    return best.m;
  }
  function svg(text) {
    const m = matrix(text), n = m.length + 8; let d = ""; m.forEach((r, i) => r.forEach((x, j) => { if (x) d += `M${j + 4} ${i + 4}h1v1h-1z`; }));
    return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="QR コード"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }
  root.Qr = { matrix, svg };
  if (typeof module !== "undefined") module.exports = root.Qr;
})(typeof globalThis !== "undefined" ? globalThis : this);
