from bisect import bisect_right
from itertools import pairwise
from math import isfinite

NAMES = ["low", "moderate", "high", "severe", "no_travel", "unknown"]
LIMITS = ((25, 35, 45, 55), (0.1, 0.25, 0.5, 1), (0.5, 1, 2, 3))
FACTORS = ("Wind", "Rain", "Snow")


def worst(values):
    return 4 if 4 in values else None if None in values else max(values)


def evaluate(values, load, *, details=None):
    levels = []
    reasons = []
    for i, (v, thresholds) in enumerate(zip(values, LIMITS)):
        if type(v) not in (int, float) or not isfinite(v) or v < 0:
            levels.append(None)
            if details is not None:
                details.append({"factor": i})
            reasons.append(FACTORS[i] + " unavailable")
            continue
        level = bisect_right(thresholds, v)
        if i and v == thresholds[-1]:
            level = 3
        load_limit = None
        if i == 0 and ((level == 2 and load > 40000) or (level == 3 and load > 30000)):
            load_limit = 40000 if level == 2 else 30000
            level += 1
        if level:
            boundary = thresholds[level - 1 - bool(load_limit)]
            sign = ">" if i and level == 4 else "≥"
            if details is not None:
                details.append(
                    {
                        "factor": i,
                        "sign": sign,
                        "boundary": boundary,
                        "load_limit": load_limit,
                    }
                )
            reasons.append(
                f"{FACTORS[i]} {sign} {boundary:g}"
                + (" mph" if not i else " in/h")
                + (f" with load over {load_limit:,} lb" if load_limit else "")
            )
        levels.append(level)
    return worst(levels), levels, reasons or ["All factors below moderate thresholds"]


def display_rules(load):
    """Export the exact per-factor decision steps for interpolated pixels."""
    from math import inf, nextafter

    rules = []
    for i, thresholds in enumerate(LIMITS):
        steps = []
        for threshold in thresholds:
            values = [0, 0, 0]
            values[i] = threshold
            exact = evaluate(values, load)[0]
            values[i] = nextafter(threshold, inf)
            above = evaluate(values, load)[0]
            steps.append((threshold, exact, above))
        rules.append(steps)
    return rules


def name(level):
    return NAMES[-1 if level is None else level]


def assess(route, lookup, load):
    points = route["checkpoints"]
    for cp in points:
        values = lookup(cp["coordinates"], cp["eta_utc"])
        details = []
        level, factors, reasons = evaluate(values, load, details=details)
        cp.update(
            weather=dict(
                zip(("wind_mph", "rain_in_per_hour", "snow_in_per_hour"), values)
            ),
            factor_risks=list(map(name, factors)),
            final_risk=name(level),
            reasons=reasons,
            reason_details=details,
            weather_status="partial" if None in factors else "complete",
        )
    miles = dict.fromkeys(NAMES, 0.0)
    covered = 0
    for s, (a, b) in zip(route["segments"], pairwise(points)):
        risk = name(
            worst(
                [
                    None
                    if c["final_risk"] == "unknown"
                    else NAMES.index(c["final_risk"])
                    for c in (a, b)
                ]
            )
        )
        complete = a["weather_status"] == b["weather_status"] == "complete"
        s.update(risk=risk, data_status="complete" if complete else "partial")
        miles[risk] += s["length_miles"]
        if complete:
            covered += s["length_miles"]
    full = all(p["weather_status"] == "complete" for p in points)
    route.update(
        risk_miles=miles,
        forecast_coverage=1 if full else min(1, covered / route["distance_miles"]),
        average_risk=sum(i * miles[k] for i, k in enumerate(NAMES))
        / route["distance_miles"]
        if full
        else None,
        eligible=full and not miles["no_travel"] and not route["warnings"],
    )


def rank(route):
    m = route["risk_miles"]
    return m["severe"], m["high"], route["average_risk"], route["duration_seconds"]


def recommend(routes):
    options = sorted((r for r in routes if r["eligible"]), key=rank)
    if not options:
        return None, {
            "code": "none",
            "explanation": "No eligible route. Check restrictions or change departure time.",
        }
    winner = options[0]
    if len(options) == 1:
        return winner["id"], {
            "code": "only",
            "explanation": "Only this route has full coverage and no travel exclusions.",
        }
    other = options[1]
    delta = [b - a for a, b in zip(rank(winner), rank(other))]
    differences = [
        f"{d:.2f} fewer {label} miles"
        for d, label in zip(delta, ["severe", "high"])
        if d >= 0.005
    ]
    if not differences and delta[2] >= 0.005:
        differences.append(f"{delta[2]:.2f} lower average risk")
    if delta[3]:
        differences.append(
            f"{abs(delta[3]) / 60:.1f} min " + ("faster" if delta[3] > 0 else "slower")
        )
    return winner["id"], {
        "code": "comparison",
        "delta": delta,
        "compared_route_id": other["id"],
        "explanation": f"Compared with route {other['id']}, "
        + (", ".join(differences) or "similar risk and time")
        + ".",
    }
