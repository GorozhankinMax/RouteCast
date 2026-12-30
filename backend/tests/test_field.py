from datetime import UTC, datetime, timedelta

import pytest
from routing.risk import LIMITS, display_rules, evaluate
from routing.weather import at, parse


def test_vectors_cross_north_and_missing_direction_does_not_change_speed():
    hour = datetime(2026, 1, 1, tzinfo=UTC)
    series = parse(
        {
            "hourly_units": {"wind_speed_10m": "mph", "wind_direction_10m": "°"},
            "hourly": {
                "time": [(hour + timedelta(hours=i)).isoformat() for i in range(3)],
                "wind_speed_10m": [20, 20, 20],
                "wind_direction_10m": [350, 10, None],
            },
        }
    )
    midpoint = at(series, hour + timedelta(minutes=30), True)
    assert midpoint[3] == pytest.approx(0)
    assert midpoint[4] < -19
    assert at(series, hour) == (20, None, None)
    assert at(series, hour + timedelta(minutes=90), True) == (20, None, None)


@pytest.mark.parametrize("load", [0, 30000, 30001, 40000, 40001])
def test_exported_rules_match_checkpoint_decisions(load):
    rules = display_rules(load)
    for i, limits in enumerate(LIMITS):
        for j, value in enumerate(limits):
            boundary, exact, above = rules[i][j]
            assert boundary == value
            values = [0, 0, 0]
            values[i] = value
            assert evaluate(values, load)[0] == exact
            values[i] += 1e-8
            assert evaluate(values, load)[0] == above
