import hashlib
import itertools
import os
import time
from threading import BoundedSemaphore

import httpx
from django.core.cache import cache

from .errors import Problem
from .geometry import build

slots = BoundedSemaphore(4)
client = httpx.Client(timeout=httpx.Timeout(9, connect=4))


def fetch(url, params, headers=None):
    for attempt in range(2):
        if not slots.acquire(timeout=3):
            raise Problem("Provider busy. Retry shortly.", 503)
        wait = 0.35
        try:
            response = client.get(url, params=params, headers=headers)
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


def tomtom(path, params):
    key = os.getenv("TOMTOM_API_KEY")
    if not key:
        raise Problem(
            "Live routing requires a TomTom key on the server. Try the example.",
            503,
            "configuration",
        )
    token = "tomtom:" + hashlib.sha256((path + str(params)).encode()).hexdigest()
    result = cache.get(token)
    if result is None:
        headers = {}
        if path.startswith("/maps/"):
            headers = {
                "TomTom-Api-Version": "2",
                "TomTom-Api-Key": key,
                "Attributes": "results",
                "Accept-Language": "en-US",
            }
        else:
            params = {**params, "key": key}
        result = fetch("https://api.tomtom.com" + path, params, headers)
        cache.set(token, result, 180)
    return result


def search(q=None, lat=None, lon=None):
    from tzfpy import get_tz

    path = "geocode" if q else "reverseGeocode"
    params = (
        {"query": q, "countryCodesIso2": "US", "maxResults": 5}
        if q
        else {"position": f"{lon},{lat}"}
    )
    result = tomtom("/maps/orbis/places/" + path, params)
    places = []
    for item in result["results"]:
        if item.get("address", {}).get("countryCodeIso2") != "US":
            continue
        x, y = item["position"]["coordinates"][:2] if q else (lon, lat)
        places.append(
            {
                "label": item["title"],
                "lat": y,
                "lon": x,
                "timezone": get_tz(x, y) or None,
            }
        )
    return places


def normalize(route):
    # TomTom progress uses cumulative, route-wide offsets. Requests have no vias.
    sections = []
    for leg in route["legs"]:
        points = [(p["longitude"], p["latitude"]) for p in leg["points"]]
        summary = route["summary"] if len(route["legs"]) == 1 else leg["summary"]
        spans = []
        progress = (
            route.get("progress", leg.get("progress", []))
            if len(route["legs"]) == 1
            else []
        )
        if (
            progress
            and progress[-1]["pointIndex"] == len(points) - 1
            and all(
                "distanceInMeters" in p and "travelTimeInSeconds" in p for p in progress
            )
        ):
            for a, b in itertools.pairwise(progress):
                spans.append(
                    {
                        "offset": a["pointIndex"],
                        "length": b["distanceInMeters"] - a["distanceInMeters"],
                        "duration": b["travelTimeInSeconds"] - a["travelTimeInSeconds"],
                    }
                )
        sections.append(
            {
                "points": points,
                "spans": spans,
                "summary": {
                    "length": summary["lengthInMeters"],
                    "duration": summary["travelTimeInSeconds"],
                    "baseDuration": summary.get("noTrafficTravelTimeInSeconds"),
                    "typicalDuration": summary.get(
                        "historicTrafficTravelTimeInSeconds"
                    ),
                },
            }
        )
    names = []
    warnings = []
    for s in route.get("sections", []):
        if s["sectionType"] == "IMPORTANT_ROAD_STRETCH":
            names.extend(
                v.get("text") if isinstance(v, dict) else v
                for v in (s.get("roadNumbers") or [s.get("streetName")])
            )
        if (
            s.get("simpleCategory") == "ROAD_CLOSURE"
            or s.get("travelMode") in ("other", "OTHER")
            or s["sectionType"] == "LOW_EMISSION_ZONE"
        ):
            warnings.append({"code": s.get("simpleCategory", s["sectionType"])})
    if route.get("warnings") or route.get("summary", {}).get("significantRoadClosure"):
        warnings.append({"code": "Check truck restrictions"})
    return {
        "sections": sections,
        "labels": list(dict.fromkeys(names)),
        "notices": warnings,
    }


def routes(trip, fixture=None):
    start = trip["departure_at"]

    def point(key):
        p = trip[key]
        return f"{p['lat']},{p['lon']}"

    found = {}
    for mode in ("fastest", "shortest"):
        try:
            items = (
                fixture
                or tomtom(
                    f"/routing/1/calculateRoute/{point('origin')}:{point('destination')}/json",
                    {
                        "travelMode": "truck",
                        "routeType": mode,
                        "maxAlternatives": 2,
                        "traffic": "true",
                        "departAt": start.isoformat(timespec="seconds"),
                        "computeTravelTimeFor": "all",
                        "routeRepresentation": "polyline",
                        "extendedRouteRepresentation": ["distance", "travelTime"],
                        "sectionType": [
                            "importantRoadStretch",
                            "traffic",
                            "travelMode",
                        ],
                    },
                )["routes"]
            )
        except Problem:
            if not found:
                raise
            break
        for item in items:
            try:
                route = build(
                    item if fixture else normalize(item),
                    trip["checkpoint_interval_miles"],
                    start,
                )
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
