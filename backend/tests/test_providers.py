from datetime import UTC, datetime, timedelta

from routing import providers, weather
from routing.geometry import build
from routing.risk import assess, recommend


def test_tomtom_progress_and_notices():
    start = datetime.now(UTC)
    route = {
        "legs": [
            {"points": [{"longitude": -88 + i, "latitude": 42} for i in range(3)]}
        ],
        "summary": {
            "travelTimeInSeconds": 9000,
            "noTrafficTravelTimeInSeconds": 7200,
            "lengthInMeters": 80467.2,
            "deviationDistance": 900,
        },
        "progress": [
            {"pointIndex": i, "distanceInMeters": i * 40233.6, "travelTimeInSeconds": t}
            for i, t in enumerate([0, 7100, 9000])
        ],
        "sections": [
            {
                "sectionType": "IMPORTANT_ROAD_STRETCH",
                "roadNumbers": [{"text": "I-94 E"}],
            }
        ],
    }
    r = build(providers.normalize(route), 25, start)
    assert r["eta_quality"] == "spans" and r["labels"] == ["I-94 E"]
    assert r["estimated_traffic_delay_seconds"] == 1800
    assert r["checkpoints"][1]["eta_utc"] == start + timedelta(seconds=7100)
    assert not r["warnings"]
    route["sections"].append({"sectionType": "TRAVEL_MODE", "travelMode": "other"})
    r = build(providers.normalize(route), 25, start)
    assess(r, lambda p, t: (0, 0, 0), 0)
    assert recommend([r])[0] is None


def test_partial_batch_uses_location_id(monkeypatch):
    points = [(-89, 42), (-88, 42), (-87, 42)]
    record = {
        "location_id": 2,
        "latitude": 42.01,
        "longitude": -87.02,
        "hourly_units": {
            "wind_speed_10m": "mph",
            "rain": "mm",
            "showers": "mm",
            "snowfall": "cm",
        },
        "hourly": {
            "time": ["2026-10-12T10:00"],
            "rain": [0],
            "showers": [0],
            "snowfall": [0],
            "wind_speed_10m": [15],
        },
    }
    monkeypatch.setattr(weather, "fetch", lambda *args: [record])
    assert list(weather.batch(points, {})) == [points[2]]


def test_reverse_coordinates(monkeypatch):
    def provider(path, params):
        assert path.endswith("/reverseGeocode") and params["position"] == "-87.63,41.88"
        return {
            "results": [
                {
                    "address": {"countryCodeIso2": "US"},
                    "title": "Chicago",
                    "position": {"coordinates": [-87.6, 41.8]},
                }
            ]
        }

    monkeypatch.setattr(providers, "tomtom", provider)
    assert providers.search(lat=41.88, lon=-87.63)[0]["timezone"] == "America/Chicago"
