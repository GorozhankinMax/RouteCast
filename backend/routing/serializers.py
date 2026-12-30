from datetime import UTC, datetime, timedelta
from math import isfinite
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from rest_framework import serializers as s

from .example import DEST, ORIGIN


class Strict(s.Serializer):
    def to_internal_value(self, data):
        if isinstance(data, dict) and set(data) - set(self.fields):
            raise s.ValidationError({"request": "Unexpected fields."})
        return super().to_internal_value(data)


class Number(s.FloatField):
    def to_internal_value(self, data):
        if isinstance(data, bool):
            raise s.ValidationError("Enter a number.")
        x = super().to_internal_value(data)
        if not isfinite(x):
            raise s.ValidationError("Enter a finite number.")
        return x


class Position(Strict):
    lat = Number(min_value=18, max_value=72)
    lon = Number(min_value=-180, max_value=-65)


class Place(Position):
    label = s.CharField(max_length=350)
    timezone = s.CharField(max_length=64, required=False, allow_null=True)

    def validate_timezone(self, value):
        if value:
            try:
                ZoneInfo(value)
            except (ValueError, ZoneInfoNotFoundError):
                raise s.ValidationError("Invalid time zone.")
        return value


class Query(Strict):
    q = s.CharField(min_length=3, max_length=170)


class Context(Strict):
    analysis_id = s.CharField(max_length=240000)


class WeatherBounds(Strict):
    west = Number(min_value=-180, max_value=180)
    east = Number(min_value=-180, max_value=180)
    south = Number(min_value=-80, max_value=80)
    north = Number(min_value=-80, max_value=80)

    def validate(self, data):
        if data["east"] - data["west"] < 0.001 or data["north"] - data["south"] < 0.001:
            raise s.ValidationError("Choose a larger forecast area.")
        return data


class Trip(Strict):
    mode = s.ChoiceField(choices=["live", "demo"], default="live")
    origin = Place(required=False)
    destination = Place(required=False)
    departure_at = s.CharField(max_length=45)
    load_weight_lb = Number(min_value=0, max_value=1000000)
    checkpoint_interval_miles = s.ChoiceField(choices=[10, 25, 50])

    def validate_departure_at(self, value):
        try:
            t = datetime.fromisoformat(value)
        except ValueError:
            raise s.ValidationError("Enter an ISO departure time.")
        if not t.tzinfo:
            raise s.ValidationError("Include a UTC offset.")
        now = datetime.now(UTC)
        if not now - timedelta(minutes=2) <= t <= now + timedelta(days=13):
            raise s.ValidationError("Choose a departure within the next 13 days.")
        return t.astimezone(UTC)

    def validate(self, data):
        if data["mode"] == "demo":
            data.update(origin=ORIGIN, destination=DEST)
        if not all(k in data for k in ("origin", "destination")):
            raise s.ValidationError("Select both addresses.")
        if all(data["origin"][k] == data["destination"][k] for k in ("lat", "lon")):
            raise s.ValidationError("Choose different endpoints.")
        return data
