"""Write a fake Gadgetbridge database with Huawei band samples.

Only the tables vital reads are created, with the names and columns of
Gadgetbridge's GBDaoGenerator.java: DEVICE, USER, HUAWEI_ACTIVITY_SAMPLE
(one row a minute), HUAWEI_SLEEP_STAGE_SAMPLE, HUAWEI_SLEEP_STATS_SAMPLE
(only the columns vital reads), HUAWEI_STRESS_SAMPLE and
HUAWEI_TEMPERATURE_SAMPLE. Activity samples carry seconds; the other
("time sample") tables carry milliseconds. -1 means not measured.

Each night has a sleep from about 23:30 to 6:30 in 90-minute cycles. The
heart rate goes too high once (12 hours ago) and too low once (4 hours
ago), and SpO2 dips once in the last night, so every screen has something.
The meaning of the sleep stage numbers on a real band is not confirmed yet:
STAGES in vital_bundle_build.py is the one place that maps them.
"""
import math
import random
import sqlite3
import sys
import time

NOT_MEASURED = -1
DEEP, LIGHT, REM, AWAKE = 1, 2, 3, 4     # must match STAGES in vital_bundle_build.py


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
        CREATE TABLE HUAWEI_SLEEP_STAGE_SAMPLE (TIMESTAMP INTEGER NOT NULL, DEVICE_ID INTEGER NOT NULL,
            USER_ID INTEGER NOT NULL, STAGE INTEGER NOT NULL, PRIMARY KEY (TIMESTAMP, DEVICE_ID));
        CREATE TABLE HUAWEI_SLEEP_STATS_SAMPLE (TIMESTAMP INTEGER NOT NULL, DEVICE_ID INTEGER NOT NULL,
            USER_ID INTEGER NOT NULL, SLEEP_SCORE INTEGER NOT NULL, BED_TIME INTEGER NOT NULL,
            WAKEUP_TIME INTEGER NOT NULL, MIN_HEART_RATE INTEGER NOT NULL, MAX_HEART_RATE INTEGER NOT NULL,
            MIN_OXYGEN_SATURATION REAL NOT NULL, MAX_OXYGEN_SATURATION REAL NOT NULL,
            MIN_BREATH_RATE REAL NOT NULL, MAX_BREATH_RATE REAL NOT NULL, AVG_HRV INTEGER NOT NULL,
            WAKE_COUNT INTEGER NOT NULL, TURN_OVER_COUNT INTEGER NOT NULL, SNORE_FREQ INTEGER NOT NULL,
            PRIMARY KEY (TIMESTAMP, DEVICE_ID));
        CREATE TABLE HUAWEI_STRESS_SAMPLE (TIMESTAMP INTEGER NOT NULL, DEVICE_ID INTEGER NOT NULL,
            USER_ID INTEGER NOT NULL, STRESS INTEGER NOT NULL, LEVEL INTEGER NOT NULL,
            START_TIME INTEGER NOT NULL, PRIMARY KEY (TIMESTAMP, DEVICE_ID));
        CREATE TABLE HUAWEI_TEMPERATURE_SAMPLE (TIMESTAMP INTEGER NOT NULL, DEVICE_ID INTEGER NOT NULL,
            USER_ID INTEGER NOT NULL, LAST_TIMESTAMP INTEGER NOT NULL, TEMPERATURE REAL NOT NULL,
            TEMPERATURE_TYPE INTEGER NOT NULL, TEMPERATURE_LOCATION INTEGER NOT NULL,
            PRIMARY KEY (TIMESTAMP, DEVICE_ID, TEMPERATURE_TYPE));
    """)
    db.execute("INSERT INTO DEVICE VALUES (1, 'HUAWEI Band 11 (fake)', 'Huawei', '00:00:5E:00:53:01', 0,"
               " 'HUAWEIBAND11', NULL, NULL, NULL)")
    db.execute("INSERT INTO USER VALUES (1, 'demo', 0, 0)")


def nights(start, end, rng):
    """Return [(bed, wake, [(t, stage), ...])] for every night between start and end (seconds)."""
    out = []
    day = time.mktime(time.localtime(start)[:3] + (0, 0, 0, 0, 0, -1))
    while day < end:
        bed = int(day + 23.5 * 3600 + rng.randint(-40, 40) * 60)
        wake = int(bed + 7 * 3600 + rng.randint(-50, 40) * 60)
        if bed >= start and wake <= end:
            stages, t = [], bed
            stages.append((t, LIGHT)); t += rng.randint(10, 20) * 60
            while t < wake - 20 * 60:
                for stage, minutes in ((DEEP, rng.randint(15, 40)), (LIGHT, rng.randint(25, 45)),
                                       (REM, rng.randint(10, 30))):
                    stages.append((t, stage)); t += minutes * 60
                if rng.random() < 0.4:
                    stages.append((t, AWAKE)); t += rng.randint(2, 8) * 60
            stages = [(st, s) for st, s in stages if st < wake] + [(wake, AWAKE)]
            out.append((bed, wake, stages))
        day += 86400
    return out


def stage_at(t, night):
    stage = AWAKE
    for st, s in night[2]:
        if st <= t:
            stage = s
    return stage


def main(argv):
    out_path, days, seed = argv[1], int(argv[2]), int(argv[3])
    rng = random.Random(seed)
    end = int(time.time()) // 60 * 60
    start = end - days * 86400
    high_at, low_at = end - 86400 // 2, end - 86400 // 6
    sleeps = nights(start, end, rng)
    last = sleeps[-1] if sleeps else None
    dip_at = (last[0] + 3 * 3600) if last else -1
    db = sqlite3.connect(out_path)
    schema(db)

    rows = []
    for t in range(start, end, 60):
        night = next((n for n in sleeps if n[0] <= t < n[1]), None)
        hour = time.localtime(t).tm_hour + time.localtime(t).tm_min / 60
        if night:
            stage = stage_at(t, night)
            hr = {DEEP: 52, LIGHT: 56, REM: 62, AWAKE: 66}[stage] + rng.gauss(0, 1.5)
        else:
            walk = 28 if 8 <= hour < 8.5 or 12.2 <= hour < 12.5 or 18 <= hour < 18.75 else 0
            hr = 72 + walk + 4 * math.sin(t / 900) + rng.gauss(0, 2)
        hr = round(hr)
        if 0 <= t - high_at < 600:
            hr = 135 + rng.randint(0, 10)
        if 0 <= t - low_at < 600:
            hr = 38 + rng.randint(0, 3)
        if rng.random() < 0.03:
            hr = NOT_MEASURED
        spo = NOT_MEASURED
        if (night and t % 300 == 0) or t % 3600 == 0:
            spo = 95 + rng.randint(0, 3) - (5 if 0 <= t - dip_at < 1200 else 0)
        steps = rng.randint(90, 125) if hr > 92 and not night else (rng.randint(0, 12) if not night and rng.random() < 0.2 else 0)
        resting = 56 + (t // 86400 * 7919) % 6          # a different resting rate each day
        rows.append((t, 1, 1, t, 0, 1, 0, steps, round(steps * 0.04 + 1), steps * 70, spo, hr, resting))
    db.executemany("INSERT INTO HUAWEI_ACTIVITY_SAMPLE VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", rows)

    for bed, wake, stages in sleeps:
        db.executemany("INSERT INTO HUAWEI_SLEEP_STAGE_SAMPLE VALUES (?,1,1,?)", [(t * 1000, s) for t, s in stages])
        is_last = (bed, wake) == (last[0], last[1])
        db.execute("INSERT INTO HUAWEI_SLEEP_STATS_SAMPLE VALUES (?,1,1,?,?,?,?,?,?,?,?,?,?,?,?,?)", (
            wake * 1000, rng.randint(68, 90), bed * 1000, wake * 1000, rng.randint(49, 53), rng.randint(64, 70),
            90.0 if is_last else float(rng.randint(93, 95)), 98.0, 12.0 + rng.randint(0, 2), 17.0 + rng.randint(0, 3),
            rng.randint(35, 55), sum(1 for _, s in stages if s == AWAKE) - 1, rng.randint(8, 25), rng.randint(0, 30)))
    for t in range(start - start % 1800, end, 1800):
        if not any(b <= t < w for b, w, _ in sleeps):
            v = max(5, min(95, round(35 + 20 * math.sin(t / 7200) + rng.gauss(0, 8))))
            db.execute("INSERT INTO HUAWEI_STRESS_SAMPLE VALUES (?,1,1,?,?,?)", (t * 1000, v, 1 + v // 30, t * 1000))
    for t in range(start - start % 3600, end, 3600):
        asleep = any(b <= t < w for b, w, _ in sleeps)
        v = round((34.6 if asleep else 33.4) + rng.gauss(0, .25), 1)
        db.execute("INSERT INTO HUAWEI_TEMPERATURE_SAMPLE VALUES (?,1,1,?,?,0,0)", (t * 1000, t * 1000, v))
    db.commit()
    print(f"{len(rows)} samples, {len(sleeps)} nights, {days} days, written to {out_path}", file=sys.stderr)


if __name__ == "__main__":
    main(sys.argv)
