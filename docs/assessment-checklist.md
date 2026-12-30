# Assessment traceability

| Acceptance condition | Implementation and evidence | Status |
| --- | --- | --- |
| React, TypeScript, Vite and Django REST | frontend/src, backend/routing/views.py, production build and Django checks | Local pass |
| US address search, reverse pick, swap, manual Analyze | Planner.tsx, providers.py, form.spec.ts, smoke.py | Local and provider pass |
| Origin clock, DST, now, weight, interval validation | serializers.py, model.ts, model.test.ts, test_core.py | Pass |
| Three truck options and fewer if necessary | providers.py, test_core.py, test_providers.py, live.spec.ts | Three live alternatives including primary |
| Geometry, 10/25/50 mi, end remainder, traffic progression | geometry.py, test_core.py, test_providers.py | Pass |
| Hourly ETA weather and missing values | weather.py, test_core.py, live.spec.ts | Pass |
| Strict load cutoffs, maximum risk, miles and ordering | risk.py, test_core.py | Pass |
| Map, synchronized comparison, accessible checkpoint details | Map.tsx, Results.tsx, app.spec.ts | Pass |
| Clipped 50-mile corridor, separate forecast request | corridor.py, context.py, test_contract after cache.clear | Local pass |
| 49 frames, 4 layers, controls, no slider fetch | Forecast.tsx, Map.tsx, app.spec.ts, model.test.ts | Local pass |
| Light/dark, reduced motion and responsive controls | styles.css, app.spec.ts, form.spec.ts, screenshots | Chrome pass, no full WCAG audit |
| English and Russian language switching | locale.ts, model.test.ts and app.spec.ts cover persistence, language changes and applied state | Chrome and Vitest |
| Synthetic isolation, edited state, error handling | example.py, main.tsx, app.spec.ts, form.spec.ts | Local pass |
| Serverless response cap, timeout and cold cache | context.py, weather.py, backend/vercel.json | Cold-cache unit test and production browser pass |
| Source, CI and deployment | [GitHub](https://github.com/GorozhankinMax/RouteCast), .github/workflows/check.yml, vercel.json per project | [Production verified](https://routecast-web-rho.vercel.app) |
| Documentation and walkthrough | README, ARCHITECTURE, CODE_MAP, AGENTS, docs/loom-script.md | Candidate records Loom |

## Recorded checks

Local checks on 2026-12-28 used Python 3.12, Node 24 and Chrome on Windows. Pytest passed 64 cases and Vitest passed 8. Five Playwright UI cases passed, including 1440×900, 768×1024, 390×844 and 320×670. The opt-in provider test passed separately. Running it immediately after eight demo analyses once returned the intended per-minute throttle. The test commands in README run the two suites independently.

- TomTom Orbis Geocode and Reverse Geocode returned HTTP 200 and local zones for Chicago and Detroit. Truck routing returned three routes in the first request with distinct road labels, cumulative progress, travel and no-traffic seconds. One sample measured about 285, 305 and 335 miles. The original implementation was switched to TomTom at the owner's request.
- Two-location Open-Meteo probe returned hourly wind in km/h, rain and showers in mm and snowfall in cm. A later real browser run with a 40,000 lb load and 25-mile interval returned 13, 14 and 15 points, 100% coverage on three routes and 164 clipped cells with 49 complete timestamps. These are sample counts, not a future guarantee.
- OpenFreeMap Positron and Dark style documents loaded with 55 and 47 layers respectively. Map screenshots in README use demo data. The 49-position keyboard sweep took 1.21–1.93 s on the local runner, including Playwright assertions. No API requests occurred during playback and slider interaction. The map retained one canvas. This does not measure rendered FPS or rule out long-session memory growth.
- Production build succeeds. Vite warns about the dynamically loaded MapLibre chunk (about 1.04 MB minified, 276 kB compressed).
- [TomTom pricing](https://docs.tomtom.com/pricing) listed 20,000 free monthly requests each for routing, geocoding and reverse geocoding at review. Check account-specific limits. [Open-Meteo terms](https://open-meteo.com/en/terms) require non-commercial use and fewer than 600 calls/minute, 5,000/hour and 10,000/day. Budget for coordinates, not only HTTP batches. No commercial launch or paid plan was authorized.

## Production verification

The [web app](https://routecast-web-rho.vercel.app) and [Django health endpoint](https://routecast-api-two.vercel.app/api/health/) responded with HTTP 200 on 2026-12-28. Both Vercel projects deployed the same [tested revision](https://github.com/GorozhankinMax/RouteCast/commit/c53f24fa8810bdef763b3577435b1d5e640e4f39). [GitHub Actions](https://github.com/GorozhankinMax/RouteCast/actions/runs/52282957079) passed.

A fresh Chrome session submitted the Chicago to Detroit example as a live trip using both address lookups. The analysis returned three distinct truck routes and 42 checkpoints in total. The first route was recommended in this run. The separate corridor request returned 164 cells with complete coverage for all 49 timestamps. The decoded response bodies were 654,500 and 223,997 bytes respectively. Switching to Wind at +48 h issued no extra API requests. No uncaught browser exceptions occurred.

## Map resilience

From `frontend`, with local Chrome and the README dependencies installed, run
`npx playwright install chromium firefox webkit` and `npm run test:map`.
Run separately from `npm run e2e` because both start the same local servers.
The tests use demo routes and real OpenFreeMap resources. Software rendering
flags are confined to test browsers. The manual Safari workflow runs against
the public deployment using SafariDriver on macOS. Playwright WebKit is a
separate check.

For a failed session, collect the browser version and the first
`[RouteCast map]` console warning. No address, token or URL is needed.
The banner exposes the same category in `data-map-error`.

- `webgl` means no usable graphics context. RouteCast automatically loads Leaflet with raster tiles and SVG overlays. The 2D label identifies this mode. The WebGL banner appears only if the fallback cannot start. Address search, route comparison and the checkpoint list remain available.
- `context` means the browser lost an existing context. MapLibre can restore it automatically. Retry replaces the instance if restoration stalls.
- `network` means the style request could not reach the service or was blocked by the browser. `style` indicates a failed style response, validation or layer setup. Check HTTP status when present. `init` covers other constructor failures.
- `tile` and `resource` are console diagnostics only. A missing tile can leave a local gap. It should not disable the entire map.

## Atmospheric Glass verification

| Scenario | Before | After |
| --- | --- | --- |
| Desktop planner | [Original](before-desktop.png) | [Glass](after-desktop.png) |
| Desktop results | [Original](before-trip-desktop.png) | [Glass](after-trip-desktop.png) |
| Mobile planner | [Original](before-mobile.png) | [Glass](after-mobile.png) |
| Mobile results | [Original](before-trip-mobile.png) | [Glass](after-trip-mobile.png) |

[Live wind](after-wind.png) uses real provider data. The demo remains illustrative. Verify optional flow only on Wind. Seek to +48, play from zero, pan, zoom and compare traffic estimates. Check the API request count after the corridor response. Basemap resource requests during navigation are expected. Verify that route IDs and selected checkpoint times stay unchanged across forecast changes. Use `npm run test:map` for WebGL and fallback coverage.

Local Chrome 160 on Windows used Intel WebGL 2.0. The Chicago–Detroit check used TomTom via the public Django backend and the changed local corridor handler with real Open-Meteo data. The test received 164 positions, verified movement in a stationary crop and counted zero additional RouteCast API calls during layer changes, playback, pan, zoom and timeline navigation. One 3.25-second foreground sample during playback with wind enabled averaged 86 requestAnimationFrame callbacks per second with a 28 ms maximum interval. This measures callback cadence, not presented GPU frames. Numerical field updates are capped near 30 Hz. Streamlines target up to 60 Hz with adaptive particle count.
