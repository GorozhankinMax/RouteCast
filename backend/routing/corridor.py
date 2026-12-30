import os
from datetime import timedelta
from math import asinh, atan, cos, degrees, radians, sinh, tan

import numpy as np
import shapely as sh
from pyproj import CRS, Transformer

from .geometry import MILE
from .risk import display_rules, evaluate
from .weather import forecast


def grid(lines):
    limit = max(40, min(320, int(os.getenv("GRID_LIMIT", "180"))))
    shape = sh.MultiLineString(lines)
    c = shape.centroid
    projection = CRS.from_proj4(
        f"+proj=aeqd +lat_0={c.y} +lon_0={c.x} +datum=WGS84 +units=m"
    )
    project = Transformer.from_crs(4326, projection, always_xy=True).transform
    inverse = Transformer.from_crs(projection, 4326, always_xy=True).transform
    area = (
        sh.transform(shape, project, interleaved=False).simplify(250).buffer(25 * MILE)
    )
    sh.prepare(area)
    l, b, r, t = area.bounds
    step = max(8 * MILE, (area.area / limit) ** 0.5)
    while True:
        x, y = np.meshgrid(np.arange(l, r, step), np.arange(b, t, step))
        boxes = sh.box(x.ravel(), y.ravel(), x.ravel() + step, y.ravel() + step)
        cells = boxes[sh.intersects(area, boxes)]
        if len(cells) <= limit:
            break
        step *= 1.14
    result = []
    for cell in sh.intersection(cells, area):
        if cell.area < 1:
            continue
        p = cell.centroid
        if not cell.contains(p):
            p = cell.representative_point()
        result.append(
            {
                "id": len(result),
                "coordinates": inverse(p.x, p.y),
                "geometry": sh.geometry.mapping(
                    sh.transform(cell.simplify(120), inverse, interleaved=False)
                ),
            }
        )
    return result, step / MILE


def corridor(lines, trip, end):
    cells, step = grid(lines)
    return forecast_grid(cells, step, trip, end)


def forecast_grid(cells, step, trip, end):
    demo = trip["mode"] == "demo"
    load = trip["load_weight_lb"]
    start = trip["departure_at"]
    stamps = [start + timedelta(hours=i) for i in range(49)]
    lookup, fetched = forecast(
        [c["coordinates"] for c in cells], start, end, demo, vectors=True
    )
    known = 0
    for cell in cells:
        frames = []
        for t in stamps:
            values = lookup(cell["coordinates"], t)
            risk, _, _ = evaluate(values[:3], load)
            known += None not in values[:3]
            frames.append([risk, *values[:3], *[round(v, 3) for v in values[3:]]])
        cell["frames"] = frames
    coverage = known / (49 * len(cells))
    return {
        "cells": cells,
        "rules": display_rules(load),
        "timestamps": stamps,
        "load_weight_lb": load,
        "coverage": coverage,
        "resolution_miles": step,
        "source": "Illustrative" if demo else "Open-Meteo",
        "fetched_at": fetched,
        "warnings": []
        if coverage == 1
        else ["Incomplete grid. Gray cells indicate missing values."],
    }


def area_forecast(bounds, start):
    """Sample at most 40 points on a regular grid in Web Mercator."""
    west, east = bounds["west"], bounds["east"]
    bottom = asinh(tan(radians(bounds["south"])))
    top = asinh(tan(radians(bounds["north"])))
    cols, rows = 8, 5
    xstep, ystep = (east - west) / cols, (top - bottom) / rows

    def lat(y):
        return degrees(atan(sinh(y)))

    cells = []
    for row in range(rows):
        for col in range(cols):
            x, y = west + col * xstep, bottom + row * ystep
            cells.append(
                {
                    "id": len(cells),
                    "coordinates": (x + xstep / 2, lat(y + ystep / 2)),
                    "geometry": sh.geometry.mapping(
                        sh.box(x, lat(y), x + xstep, lat(y + ystep))
                    ),
                }
            )
    step = 69 * max(xstep, degrees(ystep)) * cos(radians(lat((bottom + top) / 2)))
    trip = {"mode": "live", "load_weight_lb": 0, "departure_at": start}
    return forecast_grid(cells, step, trip, start + timedelta(hours=48))
