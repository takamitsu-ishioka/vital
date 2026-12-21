"""Gather what the four screens of web/live.html show into one JSON object.

Reads a Gadgetbridge database (HUAWEI_* tables). Times in the output are
milliseconds since the epoch, as JavaScript wants them. Activity samples
store seconds and the other tables milliseconds; ms() accepts both.
A table the band never filled gives empty lists and nulls, not an error:
which tables a HUAWEI Band 11 fills is only known once it is tried.
"""
import json
import sqlite3
import sys
import time

MISSING = (-1, 0, 255)
# Sleep stage numbers -> names. NOT CONFIRMED for a real band (fake data uses
# these); check against Gadgetbridge's own sleep chart once the band is here.
STAGES = {1: "deep", 2: "light", 3: "rem", 4: "awake"}


def ms(t):
    return t if t > 10 ** 11 else t * 1000


def rows(db, sql, args=()):
    try:
        return db.execute(sql, args).fetchall()
    except sqlite3.OperationalError:          # table not in this export
        return []


def bucket(samples, width_ms, how):
    """samples [(t_ms, v)] -> [[t_ms, v]] per width_ms, by mean or sum."""
    groups = {}
    for t, v in samples:
        groups.setdefault(t - t % width_ms, []).append(v)
    agg = (lambda vs: round(sum(vs) / len(vs))) if how == "mean" else sum
    return [[t, agg(vs)] for t, vs in sorted(groups.items())]


def latest(db, table, column):
    r = rows(db, f"SELECT TIMESTAMP, {column} FROM {table} ORDER BY TIMESTAMP DESC LIMIT 1")
    return {"t": ms(r[0][0]), "v": r[0][1]} if r else None


def series(db, table, column, since_ms):
    return [[ms(t), v] for t, v in rows(db, f"SELECT TIMESTAMP, {column} FROM {table} ORDER BY TIMESTAMP")
            if ms(t) >= since_ms and v not in MISSING]


def night(db):
    stats = rows(db, "SELECT BED_TIME, WAKEUP_TIME, SLEEP_SCORE, MIN_HEART_RATE, MAX_HEART_RATE,"
                     " MIN_OXYGEN_SATURATION, MAX_OXYGEN_SATURATION, MIN_BREATH_RATE, MAX_BREATH_RATE, AVG_HRV,"
                     " WAKE_COUNT, TURN_OVER_COUNT, SNORE_FREQ FROM HUAWEI_SLEEP_STATS_SAMPLE"
                     " ORDER BY TIMESTAMP DESC LIMIT 1")
    if not stats:
        return None
    bed, wake, score, hr_lo, hr_hi, o_lo, o_hi, b_lo, b_hi, hrv, wakes, turns, snore = stats[0]
    bed, wake = ms(bed), ms(wake)
    marks = [(ms(t), STAGES.get(s, "unknown")) for t, s in
             rows(db, "SELECT TIMESTAMP, STAGE FROM HUAWEI_SLEEP_STAGE_SAMPLE ORDER BY TIMESTAMP")
             if bed <= ms(t) <= wake]
    segments = [[t, marks[i + 1][0] if i + 1 < len(marks) else wake, s] for i, (t, s) in enumerate(marks)]
    act = rows(db, "SELECT TIMESTAMP, HEART_RATE, SPO FROM HUAWEI_ACTIVITY_SAMPLE"
                   " WHERE TIMESTAMP BETWEEN ? AND ? ORDER BY TIMESTAMP", (bed // 1000, wake // 1000))
    minutes = {}
    for start, end, s in segments:
        minutes[s] = minutes.get(s, 0) + round((end - start) / 60000)
    return {"start": bed, "end": wake, "stages": segments, "minutes": minutes, "score": score,
            "hr": [hr_lo, hr_hi], "spo2": [o_lo, o_hi], "breath": [b_lo, b_hi], "hrv": hrv,
            "wake_count": wakes, "turn_over": turns, "snore": snore,
            "hr_series": bucket([(t * 1000, h) for t, h, _ in act if h not in MISSING], 300000, "mean"),
            "spo2_series": [[t * 1000, o] for t, _, o in act if o not in MISSING]}


def day(db, now_ms):
    since = now_ms - 86400000
    act = rows(db, "SELECT TIMESTAMP, HEART_RATE, STEPS, CALORIES, RESTING_HEART_RATE FROM HUAWEI_ACTIVITY_SAMPLE"
                   " WHERE TIMESTAMP >= ? ORDER BY TIMESTAMP", (since // 1000,))
    resting = [r for _, _, _, _, r in act if r not in MISSING]
    return {"start": since, "end": now_ms,
            "hr": bucket([(t * 1000, h) for t, h, _, _, _ in act if h not in MISSING], 300000, "mean"),
            "steps": bucket([(t * 1000, max(s, 0)) for t, _, s, _, _ in act], 3600000, "sum"),
            "steps_total": sum(max(s, 0) for _, _, s, _, _ in act),
            "calories": sum(max(c, 0) for _, _, _, c, _ in act),
            "resting_hr": resting[-1] if resting else None,
            "stress": series(db, "HUAWEI_STRESS_SAMPLE", "STRESS", since),
            "temp": series(db, "HUAWEI_TEMPERATURE_SAMPLE", "TEMPERATURE", since),
            "spo2": [[t, v] for t, v in series(db, "HUAWEI_ACTIVITY_SAMPLE", "SPO", since)]}


def week(db, now_ms):
    days = []
    for back in range(6, -1, -1):
        d = time.localtime(now_ms / 1000 - back * 86400)
        start = int(time.mktime(d[:3] + (0, 0, 0, 0, 0, -1)))
        end = start + 86400
        act = rows(db, "SELECT STEPS, RESTING_HEART_RATE FROM HUAWEI_ACTIVITY_SAMPLE"
                       " WHERE TIMESTAMP >= ? AND TIMESTAMP < ?", (start, end))
        sleep = rows(db, "SELECT SLEEP_SCORE, BED_TIME, WAKEUP_TIME FROM HUAWEI_SLEEP_STATS_SAMPLE"
                         " WHERE TIMESTAMP >= ? AND TIMESTAMP < ?", (start * 1000, end * 1000))
        resting = [r for _, r in act if r not in MISSING]
        days.append({"t": start * 1000,
                     "steps": sum(max(s, 0) for s, _ in act) if act else None,
                     "resting_hr": min(resting) if resting else None,
                     "sleep_score": sleep[0][0] if sleep else None,
                     "sleep_minutes": round((ms(sleep[0][2]) - ms(sleep[0][1])) / 60000) if sleep else None})
    return days


def timeline(db, now_ms, days):
    """Everything on one time axis for the chart-recorder screen: the last `days` days."""
    since = now_ms - days * 86400000
    act = rows(db, "SELECT TIMESTAMP, HEART_RATE, SPO, STEPS FROM HUAWEI_ACTIVITY_SAMPLE"
                   " WHERE TIMESTAMP >= ? ORDER BY TIMESTAMP", (since // 1000,))
    marks = [(ms(t), STAGES.get(s, "unknown")) for t, s in
             rows(db, "SELECT TIMESTAMP, STAGE FROM HUAWEI_SLEEP_STAGE_SAMPLE ORDER BY TIMESTAMP") if ms(t) >= since]
    nights = rows(db, "SELECT BED_TIME, WAKEUP_TIME FROM HUAWEI_SLEEP_STATS_SAMPLE ORDER BY TIMESTAMP")
    wakes = sorted(ms(w) for _, w in nights)
    stages = []
    for i, (t, s) in enumerate(marks):
        end = marks[i + 1][0] if i + 1 < len(marks) else t
        wake = next((w for w in wakes if w >= t), None)
        if wake is not None and end > wake:          # a night ends at its wake-up time, not at the next night
            end = wake
        if end > t:
            stages.append([t, end, s])
    return {"start": since, "end": now_ms, "stages": stages,
            "hr": bucket([(t * 1000, h) for t, h, _, _ in act if h not in MISSING], 300000, "mean"),
            "spo2": [[t * 1000, o] for t, _, o, _ in act if o not in MISSING],
            "steps": bucket([(t * 1000, max(st, 0)) for t, _, _, st in act], 3600000, "sum"),
            "stress": series(db, "HUAWEI_STRESS_SAMPLE", "STRESS", since),
            "temp": series(db, "HUAWEI_TEMPERATURE_SAMPLE", "TEMPERATURE", since)}


def main(argv):
    db = sqlite3.connect(f"file:{argv[1]}?mode=ro", uri=True)
    last = rows(db, "SELECT MAX(TIMESTAMP) FROM HUAWEI_ACTIVITY_SAMPLE")
    now_ms = ms(last[0][0]) if last and last[0][0] else int(time.time() * 1000)
    spo = rows(db, "SELECT TIMESTAMP, SPO FROM HUAWEI_ACTIVITY_SAMPLE WHERE SPO NOT IN (-1, 0, 255)"
                   " ORDER BY TIMESTAMP DESC LIMIT 1")
    device = rows(db, "SELECT NAME FROM DEVICE ORDER BY _id LIMIT 1")
    bundle = {"generated": int(time.time() * 1000), "data_until": now_ms, "device": device[0][0] if device else None,
              "now": {"spo2": {"t": ms(spo[0][0]), "v": spo[0][1]} if spo else None,
                      "stress": latest(db, "HUAWEI_STRESS_SAMPLE", "STRESS"),
                      "temp": latest(db, "HUAWEI_TEMPERATURE_SAMPLE", "TEMPERATURE")},
              "night": night(db), "day": day(db, now_ms), "week": week(db, now_ms),
              "timeline": timeline(db, now_ms, 7)}
    json.dump(bundle, sys.stdout, ensure_ascii=False, separators=(",", ":"))
    print()
    print(f"bundle: night {'yes' if bundle['night'] else 'none'}, day {len(bundle['day']['hr'])} hr points,"
          f" week {len(bundle['week'])} days", file=sys.stderr)


if __name__ == "__main__":
    main(sys.argv)
