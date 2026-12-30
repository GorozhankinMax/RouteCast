from datetime import timedelta

from django.core.cache import cache


def test_area_forecast_samples_bounds_and_caches(client, monkeypatch):
    from routing import corridor

    calls = []

    def weather(points, start, end, demo, *, vectors):
        assert all(isinstance(point, tuple) for point in points)
        calls.append(points)
        assert not demo and vectors and end - start == timedelta(hours=48)
        return lambda p, t: (12, 0.1, 0, 3, 5), start

    monkeypatch.setattr(corridor, "forecast", weather)
    cache.clear()
    url = "/api/weather/area/"
    bounds = {"west": -108, "east": -102, "south": 37, "north": 42}
    response = client.post(url, bounds, content_type="application/json")
    assert response.status_code == 200
    data = response.json()
    assert data["coverage"] == 1 and len(data["timestamps"]) == 49
    assert len(data["cells"]) == 40
    assert all(len(cell["frames"]) == 49 for cell in data["cells"])
    assert all(-108 < x < -102 and 37 < y < 42 for x, y in calls[0])
    assert client.post(url, bounds, content_type="application/json").status_code == 200
    assert len(calls) == 1
    assert (
        client.post(
            url, {**bounds, "east": -110}, content_type="application/json"
        ).status_code
        == 400
    )
