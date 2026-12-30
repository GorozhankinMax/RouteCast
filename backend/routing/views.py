import hashlib
from datetime import UTC, datetime, timedelta

from django.core.cache import cache
from django.urls import path
from rest_framework.response import Response
from rest_framework.views import APIView

from . import providers
from . import serializers as schema
from .context import bounded, issue, restore
from .corridor import area_forecast, corridor
from .errors import Problem
from .example import example
from .risk import assess, recommend
from .weather import forecast


def validate(kind, data):
    serializer = kind(data=data)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


class Geo(APIView):
    throttle_scope = "search"
    kind = schema.Query

    def get(self, request):
        return Response(providers.search(**validate(self.kind, request.query_params)))


class LimitedPost(APIView):
    limit = 8192

    def initial(self, request, *args, **kwargs):
        if int(request.META.get("CONTENT_LENGTH") or 0) > self.limit:
            raise Problem("Request too large.", 413, "size")
        super().initial(request, *args, **kwargs)


class Analyze(LimitedPost):
    throttle_scope = "trip"

    def post(self, request):
        trip = validate(schema.Trip, request.data)
        start = trip["departure_at"]
        demo = trip["mode"] == "demo"
        routes = providers.routes(trip, list(example()) if demo else None)
        end = max(start + timedelta(hours=48), *(r["eta_end_utc"] for r in routes))
        coords = [p["coordinates"] for r in routes for p in r["checkpoints"]]
        lookup, fetched = forecast(coords, start, end, demo)
        for route in routes:
            assess(route, lookup, trip["load_weight_lb"])
        chosen, reason = recommend(routes)
        warnings = []
        if len(routes) < 3:
            warnings.append(f"Only {len(routes)} distinct truck route(s) available.")
        if any(r["forecast_coverage"] < 1 for r in routes):
            warnings.append(
                "Forecast incomplete. Retry or choose an earlier departure."
            )
        if any(r["warnings"] for r in routes):
            warnings.append("Routes with provider warnings are excluded.")
        token = issue(routes, trip, end)
        return bounded(
            {
                "analysis_id": token,
                "mode": trip["mode"],
                "status": "partial" if warnings else "complete",
                "applied_input": trip,
                "routes": routes,
                "recommended_route_id": chosen,
                "recommendation": reason,
                "warnings": warnings,
                "forecast_fetched_at": fetched,
                "provider_metadata": {
                    "source": "Synthetic" if demo else "TomTom / Open-Meteo"
                },
            }
        )


class Grid(LimitedPost):
    limit = 250000
    throttle_scope = "grid"

    def post(self, request):
        token = validate(schema.Context, request.data)["analysis_id"]
        context = restore(token)
        key = "grid2:" + hashlib.sha256(token.encode()).hexdigest()
        result = cache.get(key)
        if result is None:
            result = corridor(*context)
            if not result["coverage"]:
                raise Problem("Corridor weather unavailable. Retry later.", 503)
            if result["coverage"] == 1:
                cache.set(key, result, 600)
        return bounded(result)


class AreaWeather(LimitedPost):
    throttle_scope = "area_weather"

    def post(self, request):
        bounds = validate(schema.WeatherBounds, request.data)
        start = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)
        key = (
            "area-weather:"
            + str(start.timestamp())
            + ":"
            + ":".join(f"{value:.5f}" for value in bounds.values())
        )
        result = cache.get(key)
        if result is None:
            result = area_forecast(bounds, start)
            if not result["coverage"]:
                raise Problem("Area forecast unavailable. Retry later.", 503)
            cache.set(key, result, 300)
        return bounded(result)


class Health(APIView):
    def get(self, request):
        return Response({"status": "ok"})


urlpatterns = [
    path("api/health/", Health.as_view()),
    path("api/geocode/", Geo.as_view()),
    path("api/reverse-geocode/", Geo.as_view(kind=schema.Position)),
    path("api/trips/analyze/", Analyze.as_view()),
    path("api/weather/corridor/", Grid.as_view()),
    path("api/weather/area/", AreaWeather.as_view()),
]
