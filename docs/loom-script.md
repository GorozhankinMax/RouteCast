# Candidate walkthrough · about seven minutes

Record this in your own voice. Show only the app and selected code. Close account settings and hide environment files, network headers and addresses unrelated to the example.

**0:00–0:40 · Goal.** Open the planner. Explain the decision a driver needs to make. Mention that the comparison follows the assessment rules and cannot certify a particular truck or road.

**0:40–1:45 · Live route.** Select Chicago, IL and Detroit, MI. Show schedule in Central time and switch back to Depart now. Enter 40,000 lb and choose 25 miles. Analyze once. Show how many distinct truck routes actually arrived. Explain the fallback if fewer than three are available.

**1:45–2:45 · Read the map.** Select another route by clicking its line and card. Compare miles, time, local arrival and estimated traffic delay. Open a checkpoint and explain why its forecast is sampled at its own arrival time. Point out the Central to Eastern transition.

**2:45–4:00 · Risk comparison.** Use Try an example for reproducible adverse weather. Call out the synthetic banner. Find a wind-driven No Travel point on route 1. Change 42,000 to 30,000 lb, show the outdated flag and reanalyze. Explain strict thresholds, worst endpoint and why the fewest Severe miles come first. Unknown or No Travel can remove every candidate.

**4:00–5:00 · Forecast.** Play the timeline, pause and seek +48. Switch Wind, Rain and Snow. Adjust opacity. Contrast the fixed ETA colors on the road with the simultaneous forecast across all routes. Show no additional weather requests on slider movement. Change theme and briefly show the collapsed mobile panel.

**5:00–6:20 · Code.** Trace Planner to Django Analyze, TomTom progress, WGS84 cuts, Open-Meteo batches and risk.py. Open context.py and corridor.py. Explain why a signed request survives a different Vercel instance and why the route union avoids double counting.

**6:20–7:00 · Evidence and limits.** Show passing checks and actual deployment status. Explain model resolution, forecast horizon, quota limits and omitted rest stops. If any provider is unavailable, state that explicitly. Finish with the repository and a verified public URL only.
