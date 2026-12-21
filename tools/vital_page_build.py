"""Build one self-contained HTML page: the heart rate as an SVG line, the
normal range as a band, and spells outside it in red. SpO2 and steps are
summarised in a line of text. No script, no external file, so the page
works anywhere a browser does.
"""
import html
import sys
from datetime import datetime

W, H, L, R, T, B = 960, 320, 48, 12, 16, 32


def main(argv):
    title, low, high = argv[1], int(argv[2]), int(argv[3])
    lines = sys.stdin.read().splitlines()
    head = lines[0].split("\t")
    idx = {k: head.index(k) for k in ("time", "heart_rate", "spo2", "steps")}
    pts, spo, steps = [], [], 0
    for line in lines[1:]:
        f = line.split("\t")
        t = datetime.fromisoformat(f[idx["time"]])
        if f[idx["heart_rate"]]:
            pts.append((t, int(f[idx["heart_rate"]])))
        if f[idx["spo2"]]:
            spo.append(int(f[idx["spo2"]]))
        steps += int(f[idx["steps"]] or 0)
    if not pts:
        print("no heart rate in the input", file=sys.stderr)
        sys.exit(1)
    t0, t1 = pts[0][0], pts[-1][0]
    span = max((t1 - t0).total_seconds(), 60)
    lo, hi = min(30, min(v for _, v in pts)), max(160, max(v for _, v in pts))
    x = lambda t: L + (W - L - R) * (t - t0).total_seconds() / span
    y = lambda v: T + (H - T - B) * (hi - v) / (hi - lo)

    svg = [f'<svg viewBox="0 0 {W} {H}" role="img" aria-label="heart rate">',
           f'<rect x="{L}" y="{y(high):.1f}" width="{W-L-R}" height="{y(low)-y(high):.1f}" fill="#e8f3ea"/>']
    for v in range(40, hi + 1, 20):
        svg.append(f'<line x1="{L}" x2="{W-R}" y1="{y(v):.1f}" y2="{y(v):.1f}" stroke="#ddd"/>'
                   f'<text x="{L-6}" y="{y(v)+4:.1f}" text-anchor="end">{v}</text>')
    hour = t0.replace(minute=0, second=0)
    while hour <= t1:
        if hour >= t0 and hour.hour % 6 == 0:
            svg.append(f'<text x="{x(hour):.1f}" y="{H-10}" text-anchor="middle">{hour:%m/%d %H時}</text>')
        hour = datetime.fromtimestamp(hour.timestamp() + 3600)
    path, prev = [], None
    for t, v in pts:
        gap = prev is None or (t - prev).total_seconds() > 300
        path.append(f'{"M" if gap else "L"}{x(t):.1f},{y(v):.1f}')
        prev = t
    svg.append(f'<path d="{" ".join(path)}" fill="none" stroke="#335" stroke-width="1"/>')
    for t, v in pts:
        if v < low or v > high:
            svg.append(f'<circle cx="{x(t):.1f}" cy="{y(v):.1f}" r="2.5" fill="#c00"/>')
    svg.append("</svg>")

    last_t, last_v = pts[-1]
    spo_text = f"{min(spo)}〜{max(spo)}%" if spo else "記録なし"
    print(f"""<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)}</title>
<style>
body {{ font-family: sans-serif; margin: 1rem; color: #222; }}
.now {{ font-size: 2.4rem; margin: .2rem 0; }}
svg {{ width: 100%; height: auto; font-size: 11px; fill: #555; }}
.note {{ color: #666; font-size: .85rem; }}
</style></head><body>
<h1>{html.escape(title)}</h1>
<p class="now">心拍 {last_v} <small>bpm（{last_t:%m/%d %H:%M}）</small></p>
<p>SpO2 {spo_text}　歩数 {steps:,} 歩　緑の帯: {low}〜{high} bpm　赤: 帯の外</p>
{"".join(svg)}
<p class="note">{t0:%Y-%m-%d %H:%M} 〜 {t1:%Y-%m-%d %H:%M}　この頁は {datetime.now():%Y-%m-%d %H:%M} に作りました。</p>
</body></html>""")
    print(f"page built from {len(pts)} heart-rate samples", file=sys.stderr)


if __name__ == "__main__":
    main(sys.argv)
