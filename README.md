# RouteCast

Compare US truck routes by the weather expected **when the truck reaches each checkpoint**. The map also shows a separate hourly forecast across the corridor. This is a planning exercise for a personal portfolio. Always verify restrictions, closures and driving conditions independently.

[Open RouteCast](https://routecast-web-rho.vercel.app) · [API health](https://routecast-api-two.vercel.app/api/health/) · [Source](https://github.com/GorozhankinMax/RouteCast) · [Architecture and API](ARCHITECTURE.md) · [Code map](CODE_MAP.md) · [Verification](docs/assessment-checklist.md) · [Walkthrough outline](docs/loom-script.md)

![RouteCast showing three illustrative Chicago–Detroit routes and a corridor forecast](docs/after-trip-desktop.png)

[Empty planner](docs/after-desktop.png) · [Dark desktop](docs/after-dark-desktop.png) · [Mobile](docs/after-trip-mobile.png) · [Dark mobile](docs/after-dark-mobile.png)

## Run locally

Use Python 3.12 and Node 24. From a fresh checkout, create a root `.env` from `.env.example`. Set `TOMTOM_API_KEY` for live addresses and truck routes. **Try an example** needs no key. It uses synthetic geometry, timing and weather for Chicago–Detroit, with the same scoring code. The street map still requires internet. Exit demo before entering a live trip.

```powershell
py -3.12 -m venv .venv
.venv/Scripts/python -m pip install -r backend/requirements-dev.txt
.venv/Scripts/python backend/manage.py runserver 127.0.0.1:8000
```

In a second terminal run the following and open [the local planner](http://127.0.0.1:5173).

```powershell
cd frontend
npm ci
npm run dev
```

On Linux or macOS use `python3.12` and `.venv/bin/python`. No database, migrations or login required. The server reads the root dotenv file on startup. Only VITE-prefixed settings are public. Keep credentials out of screenshots, logs and commits.

## Using the planner

Choose **RU** or **EN** beside the theme button. English is the default. Changing the language keeps the draft, route selection and forecast hour. Addresses, map place names and road identifiers retain provider spelling. Both languages use US units.

1. Select both US addresses from the suggestions or use the locator buttons to pick map positions. Scheduled departures use the origin's local time. Re-enter ambiguous or nonexistent daylight-saving times. Depart now reads the clock at submission.
2. Enter cargo pounds and choose 10, 25 or 50 miles. Select **Analyze routes**. Edits mark existing results outdated until the next successful analysis.
3. Compare travel time, local ETA, modeled delay, risk miles and coverage. Select a line or card. Click a colored point or open the keyboard-accessible checkpoint list. On phones, tap the brand or swipe the panel header to reveal the map.
4. Use **Area forecast** on the map toolbar to open Wind, Rain or Snow without route overlays. **Update area** fetches the visible bounds after you pan or zoom. The area forecast uses UTC and a coarse grid of 40 sample points. Close it to resume the trip. Scrub or play the 49 hourly frames. Choose Risk, Wind, Rain or Snow. The layer button controls visibility, checkpoint dots and opacity. The Wind layer shows animated flow when direction data is available and reduced motion is off. The example has no wind direction. The field interpolates the displayed sample spacing and hourly values without increasing forecast resolution. Timeline changes leave trip ETAs, applied weight and ranking intact. Reanalyze to change departure.

## Decision rules

| Risk | 10 m wind, mph | Liquid rain, in/h | Snow, in/h |
| --- | --- | --- | --- |
| Low (0) | <25 | <0.10 | <0.5 |
| Moderate (1) | [25,35) | [0.10,0.25) | [0.5,1) |
| High (2) | [35,45) | [0.25,0.50) | [1,2) |
| Severe (3) | [45,55) | [0.50,1] | [2,3] |
| No Travel (4) | ≥55 | >1 | >3 |

Wind from 35 to under 45 mph becomes Severe above 40,000 lb. Wind from 45 to under 55 becomes No Travel above 30,000 lb. The comparisons use unrounded values. Each point takes the worst factor and each segment takes the worse endpoint. Missing data gives Unknown unless No Travel is already known. Either state or a routing restriction excludes the route. No eligible option means no recommendation.

Compare eligible routes in order of fewest Severe miles, fewest High miles, lowest distance-weighted mean and shortest traffic-aware time. Display percentages use largest remainders. Additional design decisions and API examples are in [ARCHITECTURE.md](ARCHITECTURE.md).

## Verification

```powershell
cd backend
../.venv/Scripts/python manage.py check
../.venv/Scripts/python -m pytest -q
cd ../frontend
npm test
npm run build
npm run e2e
```

Playwright starts isolated test servers on ports 5180 and 8010. Local tests use installed Chrome. CI installs Chromium. The full map suite requires network access and a WebGL-capable test browser. It also checks the 2D fallback with WebGL disabled. The optional commands below consume live provider quota. Run them from the repository root with server credentials configured.

```powershell
.venv/Scripts/python backend/smoke.py
cd frontend
$env:LIVE_TEST='1'
npm run e2e -- live.spec
Remove-Item Env:LIVE_TEST
```

## Two Vercel projects

Import the same GitHub repository twice. Set the production branch to main. Use the Django preset with root `backend` and the Vite preset with root `frontend`. Keep access to files outside each root disabled. Install only the runtime dependencies for Django. The browser build runs `npm run build` and serves `dist`.

| Production setting | Project | Value |
| --- | --- | --- |
| TOMTOM_API_KEY | backend only | Sensitive key with Routing, Geocoding and Reverse Geocoding access |
| DJANGO_SECRET_KEY | backend only | Stable, independently generated random secret shared by invocations |
| ALLOWED_HOSTS | backend | Comma-separated backend hostnames without schemes |
| CORS_ORIGINS | backend | Exact HTTPS frontend origins, comma-separated without trailing slash |
| GRID_LIMIT | backend | Default 180 cells, constrained to 40–320 |
| VITE_API_BASE_URL | frontend | Public HTTPS backend origin without trailing slash |
| VITE_LIGHT_STYLE / VITE_DARK_STYLE | frontend | Optional OpenFreeMap style URLs, defaults in .env.example |

Redeploy after changing variables. Verify GET /api/health/ on the API domain, then run a trip on the web domain. Inspect the two POST responses for routes, coverage and 49 timestamps. Review [Vercel Hobby](https://vercel.com/docs/plans/hobby) eligibility and quotas before making the deployment available. No paid services are required for the local example.

## Data sources and limits

- [TomTom Routing](https://docs.tomtom.com/routing-api/documentation/tomtom-maps/v1/calculate-route) and Orbis geocoding supply live road geometry and addresses. Availability of alternatives varies. The truck model uses available traffic and restrictions. Cargo alone cannot specify truck gross weight, axle loads or dimensions. The app omits HOS, rest stops, hazmat and vehicle-specific compliance. Check [TomTom pricing](https://docs.tomtom.com/pricing) and your account entitlements.
- [Open-Meteo](https://open-meteo.com/en/docs) supplies modeled hourly weather, converted to US units and classified here. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [free API terms](https://open-meteo.com/en/terms) are for non-commercial use only. Forecast uncertainty, provider outages and limited horizons can reduce coverage. Keep the public demo low volume.
- When WebGL is unavailable, the browser loads [Leaflet](https://leafletjs.com/) on demand. The 2D view uses SVG routes and the same Canvas weather field with standard OpenStreetMap raster tiles. Keep attribution visible and follow the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/). Public tiles are best-effort and intended here for interactive assessment use.
- [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/) renders [OpenFreeMap](https://openfreemap.org/), [OpenMapTiles](https://openmaptiles.org/) and [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Coordinates use [tzfpy](https://pypi.org/project/tzfpy/) for approximate time zones. Check local time near zone boundaries. The UI uses [Inter](https://rsms.me/inter/) and Lucide. The satellite control switches to USGS The National Map in both map renderers. Native tiles through zoom 16 provide aerial detail where coverage is available.
