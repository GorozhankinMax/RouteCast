import { Temporal } from "@js-temporal/polyfill";
import type { Geometry, LineString } from "geojson";
export type Place = {
  label: string;
  lat: number;
  lon: number;
  timezone?: string | null;
};
export type Input = {
  origin: Place;
  destination: Place;
  mode: "demo" | "live";
  load_weight_lb: number;
  departure_at: string;
  checkpoint_interval_miles: number;
};
export const palette = {
  low: "#22b960",
  moderate: "#eab308",
  high: "#f97316",
  severe: "#ef4444",
  no_travel: "#7c3aed",
  unknown: "#87949f",
};
export type Risk = keyof typeof palette;
export const risks = Object.keys(palette) as Risk[];

export type Point = {
  timezone?: string;
  id: number;
  coordinates: [number, number];
  distance_miles: number;
  eta_utc: string;
  final_risk: Risk;
  reasons: string[];
  reason_details?: {
    factor: number;
    sign?: string;
    boundary?: number;
    load_limit?: number | null;
  }[];
  factor_risks: Risk[];
  weather: {
    wind_mph: number | null;
    rain_in_per_hour: number | null;
    snow_in_per_hour: number | null;
  };
};
export type Route = {
  id: string;
  labels: string[];
  distance_miles: number;
  duration_seconds: number;
  base_duration_seconds: number | null;
  estimated_traffic_delay_seconds: number | null;
  eta_end_utc: string;
  eta_quality: string;
  geometry: LineString;
  segments: { geometry: LineString; risk: Risk }[];
  checkpoints: Point[];
  warnings: string[];
  risk_miles: Record<Risk, number>;
  average_risk: number | null;
  forecast_coverage: number;
  eligible: boolean;
};
export type Analysis = {
  analysis_id: string;
  mode: Input["mode"];
  routes: Route[];
  recommended_route_id: string | null;
  recommendation: {
    explanation: string;
    compared_route_id?: string;
    delta?: number[];
  };
  warnings: string[];
  applied_input: Input;
  forecast_fetched_at: string | null;
};
export const forecastHalfWidthMiles = 25;
export type WeatherBounds = {
  west: number;
  east: number;
  south: number;
  north: number;
};
export type Grid = {
  rules: [number, number, number][][];
  cells: {
    coordinates: [number, number];
    id: number;
    geometry: Geometry;
    frames: (number | null)[][];
  }[];
  timestamps: string[];
  coverage: number;
  resolution_miles: number;
  warnings: string[];
};
export const layers = ["Risk", "Wind", "Rain", "Snow"] as const;
export const scales = [
  Object.values(palette),
  ["#bdebd9", "#4fcec4", "#218cc1", "#464cb0", "#722987"],
  ["#cff1ff", "#8acfff", "#3884ec", "#1548bb", "#182d7e"],
  ["#e1e9ff", "#bbbafa", "#9c75f8", "#773ecf", "#431473"],
];
export const stops = [
  [1, 2, 3, 4],
  [10, 25, 40, 55],
  [0.01, 0.1, 0.25, 0.5],
  [0.1, 0.5, 1, 2],
];
export function color(v: number | null, l: number) {
  return v === null
    ? palette.unknown
    : scales[l][stops[l].filter((t) => v >= t).length];
}
export function local(iso: string, zone?: string | null, locale = "en-US") {
  return new Date(iso).toLocaleString(locale, {
    timeZone: zone || "UTC",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}
export function departure(value: string, zone?: string | null) {
  if (!value) return new Date().toISOString();
  if (!zone) throw Error("Choose an origin with a time zone.");
  try {
    return Temporal.PlainDateTime.from(value)
      .toZonedDateTime(zone, { disambiguation: "reject" })
      .toInstant()
      .toString();
  } catch {
    throw Error(
      "Missing or ambiguous local time. Choose a different time outside the DST transition.",
    );
  }
}
export function duration(seconds: number | null) {
  if (seconds == null) return "N/A";
  const m = Math.round(seconds / 60);
  return m < 60 ? m + " min" : Math.floor(m / 60) + "h " + (m % 60) + "m";
}
export function percentages(r: Route) {
  const raw = risks.map((k) => (r.risk_miles[k] * 100) / r.distance_miles);
  const rounded = raw.map(Math.floor);
  const order = raw
    .map((v, i) => ({ i, f: v - rounded[i] }))
    .sort((a, b) => b.f - a.f);
  for (let left = 100 - rounded.reduce((a, b) => a + b, 0); left > 0; left--)
    rounded[order[left - 1].i]++;
  return rounded;
}
export async function api<T>(
  path: string,
  signal: AbortSignal,
  body?: object,
): Promise<T> {
  const res = await fetch(
    (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000") +
      "/api/" +
      path,
    {
      signal,
      ...(body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
    },
  );
  const data = await res.json();
  if (!res.ok)
    throw Error(
      Object.values(data.fields || {})
        .flat()
        .join(" ") ||
        data.message ||
        "Request failed.",
    );
  return data;
}
