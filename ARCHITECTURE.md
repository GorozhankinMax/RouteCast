# Architecture

```mermaid
flowchart LR
  B[Browser / React] -->|app and assets| V[Vercel Vite project]
  B -->|REST over HTTPS| A[Vercel Django WSGI project]
  B -->|MapLibre styles and tiles| M[OpenFreeMap]
  A --> T[TomTom Orbis + Routing]
  A --> W[Open-Meteo]
  A --> L[Instance memory / TTL]
  A -->|trip and signed continuation| B
  B -->|signed continuation| A
```

Django owns geometry, time, forecast sampling, risk and ranking. React holds the draft, immutable applied analysis, selection and playback state. Only the theme and interface language go into local storage. No trip database or background jobs.

## Contracts

The public browser types are in [model.ts](frontend/src/model.ts). Inputs are defined by [serializers.py](backend/routing/serializers.py). Use JSON, WGS84 positions, UTC ISO 8601 instants and US display units.

| Method and path | Request | Result |
| --- | --- | --- |
| GET /api/health/ | none | status ok, no provider calls |
| GET /api/geocode/ | q, 3–170 characters | array of label, lat, lon and timezone |
| GET /api/reverse-geocode/ | lat, lon | same array, retains the chosen coordinate |
| POST /api/trips/analyze/ | Trip | Analysis, warnings, provider and retrieval metadata |
| POST /api/weather/corridor/ | analysis_id from Analysis | Grid, separate from trip recommendation |

Example live input. Replace the illustrative timestamp with an instant in the next 13 days.

```json
{
  "mode": "live",
  "origin": {"label":"Chicago, IL","lat":41.8781,"lon":-87.6298,"timezone":"America/Chicago"},
  "destination": {"label":"Detroit, MI","lat":42.3314,"lon":-83.0458,"timezone":"America/Detroit"},
  "departure_at":"2027-01-02T15:00:00Z",
  "load_weight_lb":40000,
  "checkpoint_interval_miles":25
}
```

Mode defaults to live. Demo supplies its own endpoints. Validate distinct coordinates, an approximate US bounding range (18–72 latitude, −180 to −65 longitude), an explicit offset, a two-minute clock tolerance and 0–1,000,000 lb. The upper weight limit is technical. Geocoding filters by US country, direct coordinates only receive bounds checks. Scheduled times use Temporal with DST disambiguation set to reject. Local time zones come from tzfpy, with UTC as the display fallback. The routing provider receives an absolute departure. The cargo weight is only used in the weather rules.

Analysis includes an expiring analysis_id, applied_input, mode, complete or partial status, routes, recommended_route_id (nullable), recommendation, warnings, forecast_fetched_at and provider_metadata. Each route contains a LineString in longitude/latitude order, time summaries in seconds, labels, endpoint ETA, checkpoints, segments, risk_miles, forecast_coverage, average_risk, eligibility and warnings. Point IDs are local to the route. Each point includes its coordinates, local zone, eta_utc, distance_miles, weather, factor_risks in wind/rain/snow order, final_risk, weather_status and reasons. For bilingual display, reason_details supplies each triggering factor index, comparison sign, threshold and optional load limit. A missing factor has only its index. The recommendation includes compared_route_id alongside the existing deltas when a runner-up exists. Segments carry both point IDs, their sliced geometry, length_miles, risk and data_status.

## Analysis pipeline

1. [TomTom Calculate Route v1](https://docs.tomtom.com/routing-api/documentation/tomtom-maps/v1/calculate-route) requests truck, fastest, traffic enabled, departAt, two alternatives, polyline, travel mode, traffic and important road sections, computeTravelTimeFor=all and distance/time progress. If fewer than three unique coordinate sequences remain, try shortest once. Keep the first three distinct geometries. Missing alternatives produce a warning. A travelMode of other excludes a route. Orbis Geocode and Reverse Geocode use version 2 headers and GeoJSON order. Search input is debounced 350 ms and superseded requests are cancelled.
2. Normalize each pair of progress offsets to distance and time increments. Within an increment distribute distance and duration in proportion to WGS84 vertex distances. Normalize to the summary totals. When progress is incomplete or there are multiple legs, use per-leg summary duration and mark ETA approximate. Cut the cumulative distance axis every 10, 25 or 50 miles, retaining intermediate vertices and the final remainder. One mile equals 1,609.344 meters. Endpoint tolerance is 1e-8 miles. Cap each route at 4,000 miles and 150,000 vertices. The UI shows max(0, modeled time − no-traffic time) as an estimate, or N/A if absent.
3. [Hourly weather](https://open-meteo.com/en/docs) spans the departure hour through the ceiling of the latest arrival or departure +48 h, capped at the end of UTC day 16 including today. Batch up to 40 positions, deduplicate to five decimal places, map by location_id or ordered full responses. Returned model coordinates may differ. Linearly interpolate 10 m wind between UTC samples. Rain plus showers and snowfall use the preceding hour ending at the ceiling timestamp. At an exact hour take that timestamp. Divide km/h by 1.609344, mm by 25.4 and cm by 2.54. Missing, negative or nonfinite factors stay unknown. Rain excludes snow.
4. Apply the [decision table](README.md#decision-rules). Segment risk is a conservative endpoint maximum. Sum actual distances per category. Compute the mean as the sum of each segment's length times its class divided by total distance. Incomplete routes have no mean. Coverage is the share of miles with complete data at both ends. Eligible routes sort stably by Severe miles, High miles, mean and duration, without rounding. The explanation compares the winner with the runner-up. The fastest route remains visible even if excluded.

## Forecast pipeline

The first response returns a signed, compressed continuation containing only simplified lines, applied load, mode and times. It expires after ten minutes. Signing gives integrity, not confidentiality. The client must treat it as opaque. A cold instance with the same DJANGO_SECRET_KEY can validate it. Geometry is simplified at 0.0005 degrees only for this continuation. Original point and route computations retain all vertices.

Project the lines to local azimuthal equidistant coordinates, simplify at 250 m and buffer the union by 25 miles. Clip a regular square grid to this union. Choose the larger of 8 miles and the area-derived step, increasing by 14% until the clipped cell count meets GRID_LIMIT. Sample an interior point per cell. The width is approximate on long routes. This is a forecast visualization with finite resolution, not a local observation or density estimate.

Grid includes source, fetched_at, coverage, resolution_miles, applied load, warnings, 49 UTC timestamps and cells. Each cell has an id, coordinates, clipped geometry and 49 frames. Frames begin with [risk index, wind mph, liquid in/h, snow in/h], with null for missing values. If a valid direction is available, two more entries contain east and north wind components in mph. The same [Open-Meteo](https://open-meteo.com/en/docs) batch includes wind_direction_10m. Convert meteorological bearings to vectors before time interpolation. Missing direction only suppresses streamlines. Demo frames contain no vectors.

Django exports load-specific decision steps through `rules`. Every factor supplies [boundary, level at boundary, level just above] from the original evaluator. The browser interpolates physical magnitudes, then applies these steps and the same No Travel precedence over Unknown. It never averages risk classes. Color approaches the next threshold within a band. The core of a No Travel sample keeps the original measured values. This visual layer cannot modify checkpoint decisions, route ranking or ETA.

The Canvas field uses a projected Web Mercator footprint, a clipped alpha mask with interior edge fade and a cached compact-support inverse-distance stencil. A missing nearest reading remains unknown for its factor. Neighboring frames are blended during playback. A three-frame cache bounds memory. MapLibre displays the canvas below routes as a raster layer. Leaflet positions the same canvas under SVG paths. Pan and zoom transform the geographic footprint. A new trip or style releases the previous renderer. Playback stops at +48, on a manual seek, on hidden tabs or when the overlay is off. Animated wind uses the vector field with a visual time scale. It does not forecast parcel trajectories.

## Operations

- [Django on Vercel](https://vercel.com/docs/frameworks/full-stack/django) uses wsgi.application with a 90-second function limit. Django caps requests at 8,192 bytes for analysis and 250,000 for the grid. A 240,000-character continuation cap and a 4,000,000-byte pre-compression JSON guard leave headroom below [Vercel's response limit](https://vercel.com/docs/functions/limitations). Oversized trips return 413. No streaming dependency.
- Four concurrent outbound requests per process, three weather workers. HTTPX uses a 4 s connect and 9 s read timeout. At most one delayed retry for transient failures. Long Retry-After values fail fast. Collect weather batches for up to 24 seconds. Missing results yield Unknown. A completely unavailable grid returns an independent retryable error.
- Cache up to 1,200 entries per instance. TomTom responses live for 180 s, hourly weather 900 s, complete grids 600 s. Synthetic weather bypasses live caches. Cold starts discard cache and throttle state. DRF search/trip/grid limits are 45/8/10 per minute per client per process. They provide best-effort load shedding. Public, multi-instance use needs independent provider quota monitoring and stronger shared rate limits.
- Production uses HTTPS, explicit allowed hosts and CORS, no cookies, JSON only and no persistent accounts. Avoid query-string logging at upstream infrastructure. Local application logging suppresses HTTP client and request URLs. Error bodies contain code, message, fields and retryable. Invalid context returns 410 and requires a fresh analysis. Client errors never trigger demo substitution.
