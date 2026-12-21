"""Read heart rate, SpO2 and steps from a Gadgetbridge database.

Reads HUAWEI_ACTIVITY_SAMPLE (one row a minute). A value Gadgetbridge did
not measure (-1, 0 or 255) is written as an empty field, not as a number,
so that later steps cannot mistake it for a reading.
"""
import json
import sqlite3
import sys
import time

MISSING = (-1, 0, 255)
FIELDS = ["time", "heart_rate", "spo2", "steps"]


def main(argv):
    db_path, hours, fmt = argv[1], int(argv[2]), argv[3]
    since = int(time.time()) - hours * 3600
    db = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    rows = db.execute("SELECT TIMESTAMP, HEART_RATE, SPO, STEPS FROM HUAWEI_ACTIVITY_SAMPLE"
                      " WHERE TIMESTAMP >= ? ORDER BY TIMESTAMP", (since,)).fetchall()
    out = []
    for t, hr, spo, steps in rows:
        out.append({"time": time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(t)),
                    "heart_rate": None if hr in MISSING else hr,
                    "spo2": None if spo in MISSING else spo,
                    "steps": max(steps, 0)})
    if fmt == "json":
        json.dump(out, sys.stdout, ensure_ascii=False)
        print()
    else:
        print("\t".join(FIELDS))
        for r in out:
            print("\t".join("" if r[k] is None else str(r[k]) for k in FIELDS))
    print(f"{len(out)} samples from the last {hours} hours", file=sys.stderr)


if __name__ == "__main__":
    main(sys.argv)
