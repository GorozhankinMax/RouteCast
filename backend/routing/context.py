"""A signed, expiring grid request works on a different function instance."""

from datetime import datetime

from django.core import signing
from rest_framework.renderers import JSONRenderer
from rest_framework.response import Response
from shapely import LineString

from .errors import Problem

SALT = "routecast.corridor.v1"
MAX_TOKEN = 240000


def issue(routes, trip, end):
    # The corridor already simplifies by 250 m. Preserve more detail in transit.
    lines = [
        list(LineString(r["geometry"]["coordinates"]).simplify(0.0005).coords)
        for r in routes
    ]
    token = signing.dumps(
        [
            lines,
            trip["mode"],
            trip["load_weight_lb"],
            trip["departure_at"].isoformat(),
            end.isoformat(),
        ],
        salt=SALT,
        compress=True,
    )
    if len(token) > MAX_TOKEN:
        raise Problem("Route too complex. Choose a shorter trip.", 413, "size")
    return token


def restore(token):
    try:
        lines, mode, weight, start, end = signing.loads(token, salt=SALT, max_age=600)
    except signing.BadSignature:
        raise Problem(
            "Invalid or expired analysis. Analyze routes again.", 410, "expired"
        )
    return (
        lines,
        {
            "mode": mode,
            "load_weight_lb": weight,
            "departure_at": datetime.fromisoformat(start),
        },
        datetime.fromisoformat(end),
    )


def bounded(data):
    if len(JSONRenderer().render(data)) > 4_000_000:
        raise Problem("Result too large. Choose a shorter trip.", 413, "size")
    return Response(data, headers={"Cache-Control": "private, no-store"})
