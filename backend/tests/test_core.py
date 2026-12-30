from datetime import UTC, datetime, timedelta

import httpx
import pytest
from django.core.cache import cache
from routing.errors import Problem
from routing.example import DEST, ORIGIN, example
from routing.geometry import MILE, build
from routing.providers import fetch, routes
from routing.risk import assess, evaluate, recommend, worst
from routing.weather import at, convert, parse


@pytest.fixture(autouse=True)
def reset():
    cache.clear()


@pytest.mark.parametrize(
    "factor,limits",
    list(enumerate([(25, 35, 45, 55), (0.1, 0.25, 0.5, 1), (0.5, 1, 2, 3)])),
)
@pytest.mark.parametrize("j", range(4))
@pytest.mark.parametrize("offset", [-0.00001, 0, 0.00001])
def test_threshold(factor, limits, j, offset):
    values = [0.0, 0.0, 0.0]
    values[factor] = limits[j] + offset
    assert evaluate(values, 0)[0] == j + int(
        offset >= 0 and not (factor and j == 3 and offset == 0)
    )


@pytest.mark.parametrize(
    "wind,weight,out",
    [
        (45, 30000, 3),
        (45, 30001, 4),
        (35, 40000, 2),
        (35, 40001, 3),
        (55, 0, 4),
        (44.9, 40000.1, 3),
    ],
)
def test_weight(wind, weight, out):
    assert evaluate((wind, 0, 0), weight)[0] == out


def test_missing():
    for invalid in [None, -1, float("nan")]:
        assert evaluate([55, 0, invalid], 0)[0] == 4
        assert evaluate([0, invalid, 3], 0)[0] is None
    assert worst([4, None]) == 4
    assert evaluate([26, 0.4, 2], 0)[0] == 3
    assert (
        convert(25.4, "mm")
        == convert(2.54, "cm")
        == convert(1, "mph", True)
        == convert(1.609344, "km/h", True)
        == 1
    )
    assert convert(1, "feet") is None


now = datetime.now(UTC).replace(microsecond=0)
hour = now.replace(minute=0, second=0)


def test_weather():
    d = parse(
        {
            "hourly_units": {
                "wind_speed_10m": "mph",
                "rain": "mm",
                "showers": "mm",
                "snowfall": "cm",
            },
            "hourly": {
                "time": [hour.isoformat()],
                "wind_speed_10m": [10],
                "rain": [12.7],
                "showers": [12.7],
                "snowfall": [2.54],
            },
        }
    )
    d[hour + timedelta(hours=1)] = (40, 0, 0)
    assert at(d, hour) == (10, 1, 1)
    assert at(d, hour + timedelta(minutes=30)) == (25, 0, 0)
    assert at(d, hour + timedelta(hours=2)) == (None, None, None)


@pytest.mark.parametrize("length,count", [(0.1, 2), (50, 3), (51, 4)])
def test_geometry(length, count):
    raw = next(example())
    raw["sections"][0]["summary"]["length"] = length * MILE
    r = build(raw, 25, hour)
    points = r["checkpoints"]
    assert len(points) == count
    assert sum(s["length_miles"] for s in r["segments"]) == pytest.approx(length)
    assert sum(len(s["geometry"]["coordinates"]) for s in r["segments"]) >= len(
        r["geometry"]["coordinates"]
    )
    assert points[-1]["eta_utc"] == hour + timedelta(seconds=r["duration_seconds"])
    assert [p["eta_utc"] for p in points] == sorted({p["eta_utc"] for p in points})


def test_sections_traffic():

    def timed(seconds):
        a = {
            "points": [(-90, 40), (-90, 41), (-89, 41)],
            "summary": {"length": 50 * MILE, "duration": seconds + 100},
            "spans": [
                {"offset": 0, "length": 25 * MILE, "duration": seconds},
                {"offset": 1, "length": 25 * MILE, "duration": 100},
            ],
        }
        b = {
            "points": [(-89, 41), (-88, 41)],
            "summary": {"length": 5 * MILE, "duration": 600},
        }
        route = build({"sections": [a, b]}, 25, hour)
        assert route["checkpoints"][1]["coordinates"] == (-90, 41)
        assert route["eta_end_utc"] == hour + timedelta(seconds=seconds + 700)
        return route["checkpoints"][1]["eta_utc"]

    series = {hour: (5, 0, 0), hour + timedelta(hours=1): (45, 0, 0)}
    assert at(series, timed(3600)) != at(series, timed(900))


def test_weighted():
    r = build(next(example()), 25, hour)
    assess(r, lambda p, t: (40 if t == hour else 0, 0, 0), 0)
    assert r["average_risk"] == pytest.approx(50 / r["distance_miles"])
    for w in [None, 55]:
        assess(r, lambda p, t, w=w: (w, 0, 0), 0)
        assert recommend([r])[0] is None


def test_order():
    def option(i, s, h, a, t):
        return {
            "id": i,
            "eligible": True,
            "risk_miles": {"severe": s, "high": h},
            "average_risk": a,
            "duration_seconds": t,
        }

    options = [
        option(0, 1, 0, 0.1, 1),
        option(1, 0, 1, 0.2, 2),
        option(2, 0, 0, 0.5, 3),
        option(3, 0, 0, 0.4, 5),
        option(4, 0, 0, 0.4, 4),
    ]
    for winner in [4, 3, 2, 1, 0]:
        assert recommend(options)[0] == winner
        options.pop()


@pytest.mark.parametrize("n", [1, 2, 3])
def test_tomtom(n, monkeypatch):
    items = [
        {
            "legs": [
                {
                    "points": [
                        {"longitude": x, "latitude": y}
                        for x, y in raw["sections"][0]["points"]
                    ]
                }
            ],
            "summary": {"lengthInMeters": 400000, "travelTimeInSeconds": 14000},
        }
        for raw in list(example())[:n]
    ]
    calls = []

    def fake(url, params):
        calls.append(params)
        return {"routes": items + items}

    monkeypatch.setattr("routing.providers.tomtom", fake)
    assert (
        len(
            routes(
                {
                    "origin": ORIGIN,
                    "destination": DEST,
                    "departure_at": now,
                    "checkpoint_interval_miles": 10,
                }
            )
        )
        == n
    )
    assert len(calls) == (2 if n < 3 else 1)
    assert calls[0]["travelMode"] == "truck"


def test_retry(monkeypatch):
    def fail(*a, **kw):
        raise httpx.ReadTimeout("timeout")

    monkeypatch.setattr("routing.providers.client.get", fail)
    with pytest.raises(Problem):
        fetch("test", {})
    monkeypatch.setattr(
        "routing.providers.client.get",
        lambda *a, **kw: httpx.Response(429, headers={"Retry-After": "60"}),
    )
    with pytest.raises(Problem) as e:
        fetch("test", {})
    assert e.value.status_code == 429


trip = {
    "mode": "demo",
    "departure_at": now.isoformat(),
    "load_weight_lb": 42000,
    "checkpoint_interval_miles": 25,
}


def post(client, body, path="trips/analyze"):
    return client.post("/api/" + path + "/", body, content_type="application/json")


def test_contract(client):
    result = post(client, trip).json()
    assert len(result["routes"]) == 3 and result["recommended_route_id"]
    assert result["routes"][0]["risk_miles"]["no_travel"] > 0
    cache.clear()
    response = post(
        client, {"analysis_id": result["analysis_id"]}, "weather/corridor"
    ).json()
    assert len(response["timestamps"]) == len(response["cells"][0]["frames"]) == 49
    assert 0 < len(response["cells"]) <= 180
    assert (
        post(client, {"analysis_id": "a" * 32}, "weather/corridor").status_code == 410
    )


@pytest.mark.parametrize(
    "changes",
    [
        {"mode": "live"},
        {"departure_at": "2026-02-01"},
        {"load_weight_lb": -1},
        {"load_weight_lb": "NaN"},
        {"checkpoint_interval_miles": 11},
        {"extra": 1},
    ],
)
def test_invalid(client, changes):
    assert post(client, trip | changes).status_code == 400


def test_risk_reason_metadata():
    details = []
    level, _, _ = evaluate([45, None, 0], 30001, details=details)
    assert level == 4
    assert details == [
        {"factor": 0, "sign": "≥", "boundary": 45, "load_limit": 30000},
        {"factor": 1},
    ]
