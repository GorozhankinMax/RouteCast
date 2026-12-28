from bisect import bisect_right
from datetime import timedelta
from itertools import accumulate, pairwise

import flexpolyline
from pyproj import Geod

from .errors import Problem

EARTH = Geod(ellps="WGS84")
MILE = 1609.344


def distances(points):
    x, y = zip(*points)
    return list(accumulate(EARTH.inv(x[:-1], y[:-1], x[1:], y[1:])[2], initial=0.0))


def section(section):
    points = [(lon, lat) for lat, lon, *_ in flexpolyline.decode(section["polyline"])]
    summary = section["summary"]
    length, duration = summary["length"], summary["duration"]
    if len(points) < 2 or length <= 0 or duration < 0:
        raise ValueError()
    spans = section.get("spans", [])
    offsets = [s["offset"] for s in spans] + [len(points) - 1]
    detailed = bool(
        spans
        and offsets[0] == 0
        and all(i < j for i, j in pairwise(offsets))
        and all(
            (s.get("length") or 0) > 0 and s.get("duration", -1) >= 0 for s in spans
        )
        and sum(s["duration"] for s in spans) > 0
    )
    if not detailed:
        spans = [summary]
        offsets = [0, len(points) - 1]
    scale = length / sum(s["length"] for s in spans)
    pre = sum(a.get("duration", 0) for a in section.get("preActions", []))
    post = sum(a.get("duration", 0) for a in section.get("postActions", []))
    if pre + post > duration:
        raise ValueError()
    speed_scale = (duration - pre - post) / (sum(s["duration"] for s in spans) or 1)
    rows = []
    distance = 0
    elapsed = pre
    cumulative = distances(points)
    for span, (i, j) in zip(spans, pairwise(offsets)):
        extent = cumulative[j] - cumulative[i]
        if not extent:
            raise ValueError()
        size = span["length"] * scale / MILE
        seconds = span["duration"] * speed_scale
        for k in range(i, j):
            f = (cumulative[k] - cumulative[i]) / extent
            rows.append((distance + size * f, elapsed + seconds * f, points[k]))
        distance += size
        elapsed += seconds
    rows.append((length / MILE, duration - post, points[-1]))
    return rows, detailed


def build(raw, interval, start):
    rows = []
    miles = seconds = 0
    detailed = True
    warnings = []
    sections = raw["sections"]
    for part in sections:
        data, precise = section(part)
        detailed &= precise
        if rows and rows[-1][2] != data[0][2]:
            raise ValueError("Disconnected sections")
        rows.extend((m + miles, t + seconds, p) for m, t, p in data)
        miles += part["summary"]["length"] / MILE
        seconds += part["summary"]["duration"]
    if miles > 4000 or not miles:
        raise Problem("Choose a trip up to 4,000 miles.", 400, "distance")
    if len(rows) > 150000:
        raise Problem("Route geometry too complex.", 400, "size")
    for obj in [raw, *sections]:
        warnings.extend(
            n.get("code", "Route restriction")
            for n in obj.get("notices", [])
            if n.get("severity") != "info"
        )
    axis = [r[0] for r in rows]

    def sample(m):
        if not m:
            return rows[0][2], 0
        if m == miles:
            return rows[-1][2], seconds
        k = bisect_right(axis, m)
        d, t, a = rows[k - 1]
        e, u, b = rows[k]
        f = (m - d) / (e - d)
        return tuple(x + (y - x) * f for x, y in zip(a, b)), t + (u - t) * f

    checkpoints = []
    segments = []
    for m in [
        0,
        *[i for i in range(interval, int(miles) + 1, interval) if i < miles - 1e-8],
        miles,
    ]:
        p, t = sample(m)
        idx = len(checkpoints)
        if idx:
            prev = checkpoints[-1]
            a = prev["distance_miles"]
            coords = [
                prev["coordinates"],
                *[
                    v
                    for d, _, v in rows[bisect_right(axis, a) : bisect_right(axis, m)]
                    if d < m
                ],
                p,
            ]
            segments.append(
                {
                    "start_checkpoint_id": idx - 1,
                    "end_checkpoint_id": idx,
                    "length_miles": m - a,
                    "geometry": {"type": "LineString", "coordinates": coords},
                }
            )
        checkpoints.append(
            {
                "id": idx,
                "coordinates": p,
                "distance_miles": m,
                "eta_utc": start + timedelta(seconds=t),
            }
        )

    def total(key):
        if all(s["summary"].get(key) != None for s in sections):
            return sum(s["summary"][key] for s in sections)

    base = total("baseDuration")
    labels = [
        s.get("name", {}).get("value") or s.get("routeNumber", {}).get("value")
        for s in raw.get("routeLabels", [])
    ]
    return {
        "labels": list(filter(None, labels)),
        "geometry": {"type": "LineString", "coordinates": [p for _, _, p in rows]},
        "distance_miles": miles,
        "duration_seconds": seconds,
        "base_duration_seconds": base,
        "typical_duration_seconds": total("typicalDuration"),
        "estimated_traffic_delay_seconds": None
        if base is None
        else max(0, seconds - base),
        "eta_end_utc": checkpoints[-1]["eta_utc"],
        "eta_quality": "spans" if detailed else "approximate",
        "warnings": warnings,
        "checkpoints": checkpoints,
        "segments": segments,
    }
