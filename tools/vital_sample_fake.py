"""Write a fake Gadgetbridge database with Huawei band samples.

Only the parts that vital reads are created: DEVICE, USER and
HUAWEI_ACTIVITY_SAMPLE, with the columns Gadgetbridge's GBDaoGenerator.java
defines (addHuaweiActivitySample). One sample a minute. The heart rate
follows the time of day (sleep, rest, walks) and, on purpose, rises too
high once and drops too low once, so the alert has something to find.
Gadgetbridge stores -1 for a value that was not measured.
"""
import math
import random
import sqlite3
import sys
import time

NOT_MEASURED = -1


def schema(db):
    db.executescript("""
        CREATE TABLE DEVICE (_id INTEGER PRIMARY KEY, NAME TEXT NOT NULL, MANUFACTURER TEXT NOT NULL,
            IDENTIFIER TEXT NOT NULL UNIQUE, TYPE INTEGER NOT NULL, TYPE_NAME TEXT NOT NULL,
            MODEL TEXT, ALIAS TEXT, PARENT_FOLDER TEXT);
        CREATE TABLE USER (_id INTEGER PRIMARY KEY, NAME TEXT NOT NULL, BIRTHDAY INTEGER NOT NULL,
            GENDER INTEGER NOT NULL);
        CREATE TABLE HUAWEI_ACTIVITY_SAMPLE (TIMESTAMP INTEGER NOT NULL, DEVICE_ID INTEGER NOT NULL,
            USER_ID INTEGER NOT NULL, OTHER_TIMESTAMP INTEGER NOT NULL, SOURCE INTEGER NOT NULL,
            RAW_KIND INTEGER NOT NULL, RAW_INTENSITY INTEGER NOT NULL, STEPS INTEGER NOT NULL,
            CALORIES INTEGER NOT NULL, DISTANCE INTEGER NOT NULL, SPO INTEGER NOT NULL,
            HEART_RATE INTEGER NOT NULL, RESTING_HEART_RATE INTEGER NOT NULL,
            PRIMARY KEY (TIMESTAMP, DEVICE_ID, OTHER_TIMESTAMP, SOURCE));
    """)
    db.execute("INSERT INTO DEVICE VALUES (1, 'HUAWEI Band 11 (fake)', 'Huawei', '00:00:5E:00:53:01', 0,"
               " 'HUAWEIBAND11', NULL, NULL, NULL)")
    db.execute("INSERT INTO USER VALUES (1, 'demo', 0, 0)")


def heart_rate(t, rng):
    hour = time.localtime(t).tm_hour + time.localtime(t).tm_min / 60
    base = 58 if hour < 6 or hour >= 23 else 72
    walk = 25 if 8 <= hour < 8.5 or 18 <= hour < 18.75 else 0
    return round(base + walk + 4 * math.sin(t / 900) + rng.gauss(0, 2))


def main(argv):
    out_path, days, seed = argv[1], int(argv[2]), int(argv[3])
    rng = random.Random(seed)
    end = int(time.time()) // 60 * 60
    start = end - days * 86400
    high_at = end - 86400 // 2          # one too-high spell, 12 hours ago
    low_at = end - 86400 // 6           # one too-low spell, 4 hours ago
    db = sqlite3.connect(out_path)
    schema(db)
    rows = []
    for t in range(start, end, 60):
        hr = heart_rate(t, rng)
        if 0 <= t - high_at < 600:
            hr = 135 + rng.randint(0, 10)
        if 0 <= t - low_at < 600:
            hr = 38 + rng.randint(0, 3)
        if rng.random() < 0.03:
            hr = NOT_MEASURED
        spo = 96 + rng.randint(0, 3) if t % 3600 == 0 else NOT_MEASURED
        steps = rng.randint(80, 120) if hr > 90 else 0
        rows.append((t, 1, 1, t, 0, 1, 0, steps, 0, 0, spo, hr, 60))
    db.executemany("INSERT INTO HUAWEI_ACTIVITY_SAMPLE VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", rows)
    db.commit()
    print(f"{len(rows)} samples, {days} days, written to {out_path}", file=sys.stderr)


if __name__ == "__main__":
    main(sys.argv)
