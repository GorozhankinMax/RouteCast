import { describe, it, expect } from "vitest";
import {
  color,
  departure,
  duration,
  local,
  palette,
  percentages,
  type Route,
} from "./model";
describe("origin time", () => {
  it("ignores viewer timezone", () =>
    expect(departure("2027-01-15T08:30", "America/Chicago")).toBe(
      "2027-01-15T14:30:00Z",
    ));
  it.each(["2027-03-14T02:30", "2027-11-07T01:30"])(
    "rejects ambiguous or missing time %s",
    (t) => expect(() => departure(t, "America/Chicago")).toThrow("DST"),
  );
  it("converts an ETA across the Central/Eastern boundary", () =>
    expect(local("2027-01-15T14:30:00Z", "America/Detroit")).toContain("9:30"));
  it("requires a timezone for schedules", () =>
    expect(() => departure("2027-01-15T08:30")).toThrow());
  it("uses the request clock for now", () =>
    expect(Math.abs(Date.parse(departure("")) - Date.now())).toBeLessThan(100));
});
it("keeps mileage shares at 100%", () => {
  const route = {
    distance_miles: 3,
    risk_miles: {
      low: 1,
      high: 0,
      moderate: 1,
      severe: 0,
      unknown: 1,
      no_travel: 0,
    },
  } as Route;
  expect(percentages(route)).toEqual([34, 33, 0, 0, 0, 33]);
});
it("distinguishes missing data and No Travel", () => {
  expect(color(null, 0)).toBe(palette.unknown);
  expect(color(4, 0)).toBe(palette.no_travel);
  expect(color(0, 0)).toBe(palette.low);
  expect(duration(null)).toBe("N/A");
});
