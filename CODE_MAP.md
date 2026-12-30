# Code map

| Path | Responsibility |
| --- | --- |
| backend/manage.py, settings.py, wsgi.py, vercel.json | Django startup, middleware, WSGI entrypoint, runtime budget |
| backend/routing/views.py, serializers.py, errors.py | DRF endpoints, input validation, error envelope |
| backend/routing/providers.py | TomTom transport, search, route progress adapter, retries and deduplication |
| backend/routing/geometry.py | WGS84 distances, interpolated timing and checkpoint cuts |
| backend/routing/weather.py | Parallel Open-Meteo batches, units, cache and time sampling |
| backend/routing/risk.py | Sole risk engine, segment mileage and recommendation |
| backend/routing/context.py, corridor.py | Signed continuation, payload checks, projection, clipping and weather frames |
| backend/routing/example.py | Explicit synthetic scenario |
| backend/tests, backend/smoke.py | Offline pytest suite and opt-in TomTom probes |
| frontend/src/main.tsx | Request lifecycle, applied vs draft state, theme and mobile panel |
| frontend/src/locale.ts | English and Russian UI, localized messages, time and units |
| frontend/src/model.ts | Shared contracts, time conversion, units and presentation helpers |
| frontend/src/Planner.tsx | Address selection, schedules and validated submission |
| frontend/src/field.ts | Geographic raster mask, numerical interpolation, forecast frame cache and vector flow |
| frontend/src/map2d.ts | Leaflet fallback sharing the raster renderer |
| frontend/src/glass.css | Floating surfaces, timeline ruler and responsive panel layouts |
| frontend/src/Map.tsx | WebGL map, route selection, canvas source and renderer lifecycle |
| frontend/src/Forecast.tsx | Playback, layers, legends and controls |
| frontend/src/Results.tsx | Comparison cards, checkpoint list and details |
| frontend/src/styles.css | Tailwind entry, responsive and theme rules |
| frontend/src/model.test.ts, frontend/e2e | Vitest and Playwright coverage |
| .github/workflows/check.yml | Clean install, automated tests and production build |
