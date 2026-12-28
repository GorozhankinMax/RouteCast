from math import exp, sin

import flexpolyline

from .geometry import distances

ORIGIN = {
    "label": "Chicago, IL",
    "lat": 41.8781,
    "lon": -87.6298,
    "timezone": "America/Chicago",
}
DEST = {
    "label": "Detroit, MI",
    "lat": 42.3314,
    "lon": -83.0458,
    "timezone": "America/Detroit",
}


def example():
    common = [
        (-87.6298, 41.8781),
        (-87.63, 41.79),
        (-87.58, 41.73),
        (-87.5, 41.62),
        (-87.32, 41.57),
    ]
    paths = [
        (
            "I-94 E",
            281,
            [
                (-87.15, 41.6),
                (-86.8, 41.71),
                (-86.49, 42.09),
                (-86.32, 42.16),
                (-85.64, 42.23),
                (-85.19, 42.25),
                (-84.42, 42.27),
                (-83.79, 42.24),
                (-83.49, 42.22),
                (-83.24, 42.27),
            ],
        ),
        (
            "I-80 E / I-75 N",
            315,
            [
                (-87, 41.58),
                (-86.73, 41.64),
                (-86.3, 41.73),
                (-85.79, 41.73),
                (-84.91, 41.73),
                (-84.51, 41.6),
                (-83.72, 41.58),
                (-83.53, 41.66),
                (-83.38, 41.93),
                (-83.24, 42.14),
            ],
        ),
        (
            "US-30 E / US-24 E",
            371,
            [
                (-87.32, 41.47),
                (-86.8, 41.46),
                (-86.31, 41.36),
                (-85.86, 41.25),
                (-85.19, 41.13),
                (-84.65, 41.2),
                (-84.35, 41.29),
                (-83.69, 41.52),
                (-83.52, 41.74),
                (-83.31, 42.1),
            ],
        ),
    ]
    for label, minutes, middle in paths:
        points = common + middle + [(-83.0458, 42.3314)]
        yield {
            "routeLabels": [{"name": {"value": label}}],
            "sections": [
                {
                    "polyline": flexpolyline.encode([(y, x) for x, y in points]),
                    "summary": {
                        "duration": minutes * 60,
                        "baseDuration": (minutes - 18) * 60,
                        "length": round(distances(points)[-1]),
                    },
                }
            ],
        }


def synthetic(p, h):
    x, y = p

    def front(a, b):
        return exp(
            -(((x - a - 0.65 * sin((h - 3) / 5)) / 0.61) ** 2)
            - ((y - b - 0.15 * sin((h - 3) / 3)) / 0.31) ** 2
        )

    return (
        14 + 37 * front(-85.22, 42.23) + 26 * front(-85.35, 41.72),
        0.015 + 0.43 * front(-84, 41.65),
        1.25 * front(-86.5, 42.2),
    )
