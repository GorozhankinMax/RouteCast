from concurrent.futures import ThreadPoolExecutor, wait
from datetime import UTC, datetime, timedelta
from math import ceil, cos, isfinite, radians, sin

from django.core.cache import cache

from .errors import Problem
from .providers import fetch

FIELDS = ("wind_speed_10m", "rain", "showers", "snowfall")
EMPTY = (None, None, None)
pool = ThreadPoolExecutor(3)


def convert(x, unit, wind=False):
    if type(x) not in (int, float) or not isfinite(x) or x < 0:
        return None
    scale = (
        {"km/h": 1.609344, "mph": 1} if wind else {"mm": 25.4, "cm": 2.54, "inch": 1}
    ).get(unit)
    return x / scale if scale else None


def parse(data):
    result = {}
    units = data["hourly_units"]
    h = data["hourly"]
    for i, stamp in enumerate(h["time"]):
        values = [
            convert(
                h[k][i] if len(h.get(k, [])) > i else None, units.get(k), k == FIELDS[0]
            )
            for k in FIELDS
        ]
        wind, rain, showers, snow = values
        liquid = None if rain is None or showers is None else rain + showers
        result[datetime.fromisoformat(stamp).replace(tzinfo=UTC)] = (wind, liquid, snow)
        angles = h.get("wind_direction_10m") or []
        angle = angles[i] if isinstance(angles, list) and i < len(angles) else None
        if (
            wind is not None
            and type(angle) in (float, int)
            and 0 <= angle <= 360
            and units.get("wind_direction_10m") == "°"
        ):
            # Meteorological bearings point FROM the source. Store east and north.
            theta = radians(angle)
            result[datetime.fromisoformat(stamp).replace(tzinfo=UTC)] += (
                -wind * sin(theta),
                -wind * cos(theta),
            )
    return result


def at(series, t, vectors=False):
    lower = t.replace(minute=0, second=0, microsecond=0)
    a = series.get(lower, EMPTY)
    if lower == t:
        return a if vectors else a[:3]
    b = series.get(lower + timedelta(hours=1), EMPTY)
    f = (t - lower).total_seconds() / 3600
    values = (
        None if a[0] is None or b[0] is None else a[0] + (b[0] - a[0]) * f,
        b[1],
        b[2],
    )
    if vectors and len(a) == len(b) == 5:
        return values + tuple(a[i] + (b[i] - a[i]) * f for i in (3, 4))
    return values


def batch(points, params):
    try:
        data = fetch(
            "https://api.open-meteo.com/v1/forecast",
            dict(
                params,
                latitude=",".join(str(p[1]) for p in points),
                longitude=",".join(str(p[0]) for p in points),
            ),
        )
        if isinstance(data, dict):
            data = [data]
        records = {}
        for i, item in enumerate(data):
            try:
                idx = item.get(
                    "location_id",
                    i if len(data) == len(points) else (0 if i == 0 else -1),
                )
                if 0 <= idx < len(points):
                    records[points[idx]] = parse(item)
            except (ValueError, TypeError, KeyError, AttributeError, IndexError):
                continue
        return records
    except Problem:
        return {}


def forecast(coords, start, end, demo, vectors=False):
    if demo:
        from .example import synthetic

        return lambda p, t: synthetic(p, (t - start).total_seconds() / 3600), start
    now = datetime.now(UTC)
    first = start.replace(minute=0, second=0, microsecond=0)
    last = min(
        first + timedelta(hours=ceil((end - first).total_seconds() / 3600)),
        now.replace(hour=23, minute=0, second=0, microsecond=0) + timedelta(days=15),
    )
    params = {
        "hourly": ",".join((*FIELDS, "wind_direction_10m")),
        "timezone": "GMT",
        "start_hour": first.strftime("%Y-%m-%dT%H:00"),
        "end_hour": last.strftime("%Y-%m-%dT%H:00"),
    }

    def key(p):
        return f"wx2:{first.timestamp()}:{last.timestamp()}:{p[0]:.5f}:{p[1]:.5f}"

    unique = {key(p): p for p in coords}
    stored = cache.get_many(unique)
    missing = [p for k, p in unique.items() if k not in stored]
    jobs = [
        pool.submit(batch, missing[i : i + 40], params)
        for i in range(0, len(missing), 40)
    ]
    done, pending = wait(jobs, timeout=24)
    for job in pending:
        job.cancel()
    for job in done:
        for p, values in job.result().items():
            if values:
                stored[key(p)] = (values, now)
                cache.set(key(p), stored[key(p)], 900)
    return lambda p, t: at(stored.get(key(p), ({}, None))[0], t, vectors), min(
        (v[1] for v in stored.values()), default=None
    )
