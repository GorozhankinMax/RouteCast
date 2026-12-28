import hashlib
import os
import time
from threading import BoundedSemaphore

import httpx
from django.core.cache import cache

from .errors import Problem
from .geometry import build

slots = BoundedSemaphore(4)
client = httpx.Client(timeout=httpx.Timeout(9, connect=4))


def fetch(url, params):
    for attempt in range(2):
        if not slots.acquire(timeout=3):
            raise Problem("Provider busy. Retry shortly.", 503)
        wait = 0.35
        try:
            response = client.get(url, params=params)
            if response.status_code == 200:
                return response.json()
            if response.status_code == 429:
                wait = (
                    float(response.headers.get("Retry-After", "1"))
                    if response.headers.get("Retry-After", "1").isdigit()
                    else 60
                )
                if wait > 2 or attempt:
                    raise Problem(
                        "Provider rate limit reached. Retry later.", 429, "quota"
                    )
            elif response.status_code < 500 and response.status_code != 408:
                raise Problem(
                    "Provider rejected the request. Check API access and inputs."
                )
        except httpx.TransportError:
            pass
        except ValueError:
            raise Problem("Malformed provider response.")
        finally:
            slots.release()
        if not attempt:
            time.sleep(wait)
    raise Problem("Provider unavailable. Retry shortly.", 503)


def here(url, params, ttl=180):
    key = os.getenv("HERE_API_KEY")
    if not key:
        raise Problem(
            "Live routing requires a HERE key on the server. Try the example.",
            503,
            "configuration",
        )
    token = "here:" + hashlib.sha256((url + str(params)).encode()).hexdigest()
    result = cache.get(token)
    if result is None:
        result = fetch(url, dict(params, apiKey=key))
        cache.set(token, result, ttl)
    return result


def search(q=None, lat=None, lon=None):
    name = "geocode" if q else "revgeocode"
    params = (
        {"q": q, "in": "countryCode:USA", "limit": 5}
        if q
        else {"at": f"{lat},{lon}", "limit": 1}
    )
    data = here(
        f"https://{name}.search.hereapi.com/v1/{name}",
        dict(params, show="tz", lang="en-US"),
    )
    return [
        {
            "label": i["address"]["label"],
            "lat": i["position"]["lat"] if q else lat,
            "lon": i["position"]["lng"] if q else lon,
            "timezone": i.get("timeZone", {}).get("name"),
        }
        for i in data["items"]
        if i.get("address", {}).get("countryCode") == "USA" and "position" in i
    ]


def routes(trip, fixture=None):
    start = trip["departure_at"]

    def point(key):
        p = trip[key]
        return f"{p['lat']},{p['lon']}"

    found = {}
    for mode in ("fast", "short"):
        try:
            items = (
                fixture
                or here(
                    "https://router.hereapi.com/v8/routes",
                    {
                        "origin": point("origin"),
                        "destination": point("destination"),
                        "transportMode": "truck",
                        "routingMode": mode,
                        "alternatives": 2,
                        "departureTime": start.isoformat(),
                        "return": "polyline,summary,routeLabels,actions,typicalDuration",
                        "spans": "length,duration,maxSpeed",
                        "lang": "en-US",
                    },
                )["routes"]
            )
        except Problem:
            if not found:
                raise
            break
        for item in items:
            try:
                route = build(item, trip["checkpoint_interval_miles"], start)
            except (ValueError, TypeError, IndexError, KeyError):
                continue
            key = tuple(route["geometry"]["coordinates"])
            if key not in found:
                route["id"] = str(len(found) + 1)
                found[key] = route
            if len(found) == 3:
                break
        if len(found) == 3 or fixture:
            break
    if not found:
        raise Problem("No usable truck route. Change the endpoints.", 422, "no_route")
    return list(found.values())
