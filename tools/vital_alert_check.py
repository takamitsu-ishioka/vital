"""Find spells where the heart rate stays outside a range.

A spell is a run of minutes whose readings are all below <low> or all
above <high>, lasting at least <minutes>. Missing readings (empty fields)
neither start nor break a spell. Output: one TSV line per spell.
"""
import sys
from datetime import datetime


def spells(rows, low, high, minutes):
    found, cur = [], None
    for t, hr in rows:
        kind = "low" if hr < low else "high" if hr > high else None
        if cur and kind == cur["kind"]:
            cur["end"], cur["peak"] = t, (min if kind == "low" else max)(cur["peak"], hr)
            continue
        if cur:
            found.append(cur)
        cur = {"kind": kind, "start": t, "end": t, "peak": hr} if kind else None
    if cur:
        found.append(cur)
    return [s for s in found if (s["end"] - s["start"]).total_seconds() / 60 + 1 >= minutes]


def main(argv):
    low, high, minutes = int(argv[1]), int(argv[2]), int(argv[3])
    lines = sys.stdin.read().splitlines()
    head = lines[0].split("\t")
    i_t, i_hr = head.index("time"), head.index("heart_rate")
    rows = []
    for line in lines[1:]:
        f = line.split("\t")
        if f[i_hr]:
            rows.append((datetime.fromisoformat(f[i_t]), int(f[i_hr])))
    found = spells(rows, low, high, minutes)
    print("start\tend\tkind\tpeak")
    for s in found:
        print(f"{s['start'].isoformat()}\t{s['end'].isoformat()}\t{s['kind']}\t{s['peak']}")
    print(f"{len(found)} spells outside {low}-{high} bpm for {minutes}+ minutes", file=sys.stderr)


if __name__ == "__main__":
    main(sys.argv)
