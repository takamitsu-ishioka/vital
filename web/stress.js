// Stress, measured by the band by itself from now on. The band wants a first measurement to start from: a score and ten numbers,
// made from one minute of beats. Which numbers, and what the band accepts, comes from reading Gadgetbridge's HUAWEI code (AGPL-3.0);
// tests/stress.js holds answers that Gadgetbridge's own program gave. The score is the maker's idea of stress, not a diagnosis.
(function (root) {
  "use strict";
  const H = root.Huawei || require("./huawei.js");
  const sum = (l) => l.reduce((a, b) => a + b, 0), mean = (l) => sum(l) / l.length, sq = (x) => x * x;
  const B = (...x) => Uint8Array.from(x), text = (s) => new TextEncoder().encode(s);

  // Beats seen perfectly (quality 100), each with the time it came (ms), without the ones far from the average or from the one before.
  function steady(beats) {
    let at = 0; const seen = beats.filter(([, q]) => q > 0), all = seen.map(([ms, q]) => ({ ms, q, at: (at += ms) })).filter((x) => x.q === 100);
    if (seen.length > 210 || all.length < 30 || all[all.length - 1].at > 65000) return null;
    const possible = all.filter((x) => x.ms > 400 && x.ms < 1400); if (!possible.length) return null;
    const m = mean(possible.map((x) => x.ms)), near = possible.filter((x) => x.ms >= m * 0.8 && x.ms <= m * 1.2);
    return { end: all[all.length - 1].at, good: near.filter((x, i) => !i || (x.ms > near[i - 1].ms * 0.8 && x.ms < near[i - 1].ms * 1.2)) };
  }
  // How the beats spread.
  function spread(good) {
    const ms = good.map((x) => x.ms), hr = ms.map((x) => 60000 / x), steps = ms.slice(1).map((x, i) => x - ms[i]), n = steps.length;
    const m = mean(ms), h = mean(hr), squares = sum(ms.map((x) => sq(x - m))), bin = (x) => Math.floor(x / 20) * 20, first = bin(Math.min(...ms)), last = bin(Math.max(...ms));
    const bins = Array((last - first) / 20 + 1).fill(0); for (const x of ms) bins[(bin(x) - first) / 20]++;
    const top = Math.max(...bins), tied = bins.map((c, i) => (c === top ? i : -1)).filter((i) => i >= 0), middle = Math.floor(mean(tied) + 0.5); // the most common length
    const short = Math.sqrt((sum(steps.map(sq)) - sq(sum(steps)) / n) / n / 2), long = Math.sqrt((squares / n) * 2 - sq(short));
    return { common: bins[middle], sdHR: Math.sqrt(sum(hr.map((x) => sq(x - h))) / ms.length), range: last - first, rmssd: Math.sqrt(sum(steps.map(sq)) / n), usual: first + middle * 20, ratio: short / long };
  }
  // How strongly the length swings slowly (below 0.04 a second), in between, and with the breath (0.15 to 0.4).
  function swing(good, end) {
    const from = good[0].at, most = Math.floor((end - from) / 500) + 1, l = [];
    for (let k = 0, i = 0; k < most; k++) { // two samples a second, on straight lines between the beats
      const t = from + k * 500; while (i < good.length && good[i].at < t) i++;
      if (i === good.length) break;
      const b = good[i], a = good[i - 1]; l.push(a ? a.ms + ((b.ms - a.ms) * (t - a.at)) / (b.at - a.at) : b.ms);
    }
    const n = l.length; if (n < 2 || n > 129) return null;
    const x0 = (n - 1) / 2, y0 = mean(l), slope = sum(l.map((y, i) => (i - x0) * (y - y0))) / sum(l.map((_, i) => sq(i - x0)));
    const w = l.map((y, i) => (y - y0 - slope * (i - x0)) * (1 - Math.cos((2 * Math.PI * (i + 1)) / (n + 1))) / 2).slice(0, 128); // no trend, soft ends
    const power = (f) => { let re = 0, im = 0; w.forEach((y, i) => { const a = (2 * Math.PI * f * i) / 128; re += y * Math.cos(a); im -= y * Math.sin(a); }); return ((sq(re) + sq(im)) * (f ? 2 : 1)) / 64 / 2 / n; }; // times 64 / n / 2, times the step 1 / 64
    const band = (a, b) => sum(Array.from({ length: b - a + 1 }, (_, i) => power(a + i))), slow = band(0, 2), mid = band(3, 9), breath = band(10, 25), all = slow + mid + breath;
    return breath > 0 && all > slow ? { slow: (slow / all) * 100, mid, breath, midPart: (mid / all) * 100 } : null;
  }
  // [average, spread, weight] of each number, in the band's order
  const USUAL = [[19.381044, 9.474176, 0.16605523], [5.5441837, 1.9308523, 0.24399279], [184.17795, 54.48858, 0], [33.487267, 25.893078, 0], [32.97501, 16.267557, -0.07095941],
    [677.911, 130.61485, -0.20609115], [0.43178082, 0.1747625, 0], [147.99915, 170.24158, -0.14579488], [208.32425, 245.64342, -0.09786916], [37.63596, 19.478745, 0]];
  const within = (x, a, b) => Math.max(a, Math.min(x, b));
  // beats: [[ms, quality]] of one minute -> { score (15 to 90), numbers (12) }, or null when they do not tell enough.
  function first(beats) {
    const s = steady(beats); if (!s || s.good.length < 2) return null;
    const t = spread(s.good), f = swing(s.good, s.end);
    if (!f || !(t.ratio >= 0 && t.ratio <= 2) || t.sdHR < 1 || t.sdHR > 20 || t.rmssd > 200) return null;
    const numbers = [t.common, t.sdHR, t.range, f.slow, t.rmssd, t.usual, t.ratio, f.breath, f.mid, f.midPart];
    const raw = within(3.835272 + sum(numbers.map((x, i) => ((x - USUAL[i][0]) / USUAL[i][1]) * USUAL[i][2])), 0, 7);
    return { score: within(Math.floor(raw * 14 + 1.5), 15, 90), numbers: [...numbers, 0, 0] };
  }
  // "From now on, by yourself." The band gives no answer that we know of. Bands that also tell moods want to hear it in a letter, too.
  async function turnOn(s, one, now = Date.now()) {
    if (s.more(206) && s.more(83)) await s.put(0x37, 1, H.tlvEncode([[1, text("hw.health.emotion")], [2, text("hw.watch.health.emotion")],
      [0x83, H.tlvEncode([[0x84, H.tlvEncode([[5, H.u32(900500028)], [6, B(1)], [7, H.tlvEncode([[1, B(1)]])]])]])]]));
    const n = new Uint8Array(48), v = new DataView(n.buffer); one.numbers.forEach((x, i) => v.setFloat32(i * 4, x));
    await s.put(0x20, 9, H.tlvEncode([[1, B(1)], [2, B(one.score)], [3, n], [4, H.u32(Math.floor(now / 1000))]]));
  }
  root.BandStress = { first, turnOn };
  if (typeof module !== "undefined") module.exports = root.BandStress;
})(typeof globalThis !== "undefined" ? globalThis : this);
