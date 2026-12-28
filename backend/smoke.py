"""Opt-in TomTom checks. Never print provider URLs, credentials or exact addresses."""

import os
from datetime import UTC, datetime, timedelta

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "settings")
import django

django.setup()
from routing import providers
from routing.errors import Problem


def status(response):
    print("HTTP", response.status_code)


providers.client.event_hooks["response"].append(status)
for args in ({"q": "Chicago IL"}, {"lat": 42.33, "lon": -83.04}):
    try:
        result = providers.search(**args)
        print("Locations", len(result), [p["timezone"] for p in result])
    except Problem as e:
        print(e.detail)
try:
    options = providers.routes(
        {
            "origin": {"lat": 41.8781, "lon": -87.6298},
            "destination": {"lat": 42.3314, "lon": -83.0458},
            "departure_at": datetime.now(UTC) + timedelta(hours=1),
            "checkpoint_interval_miles": 25,
        }
    )
    for r in options:
        print(
            r["labels"],
            r["distance_miles"],
            r["duration_seconds"],
            r["base_duration_seconds"],
            r["eta_quality"],
            len(r["geometry"]["coordinates"]),
            r["warnings"],
        )
except Problem as e:
    print(e.detail)
