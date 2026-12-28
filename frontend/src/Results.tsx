import { X, Clock3, ShieldCheck } from "lucide-react";
import {
  duration,
  local,
  risks,
  palette,
  title,
  percentages,
  type Analysis,
  type Point,
} from "./model";
import { Legend } from "./Forecast";
export function Details({
  point: c,
  load,
  close,
}: {
  point: Point;
  load: number;
  close: () => void;
}) {
  return (
    <aside className="surface details" aria-label="Checkpoint details">
      <div className="row">
        <h3>Checkpoint · {c.distance_miles.toFixed(1)} mi</h3>
        <button aria-label="Close details" autoFocus onClick={close}>
          <X />
        </button>
      </div>
      <div className="row">
        <b>
          <i style={{ background: palette[c.final_risk] }} />
          {title(c.final_risk)}
        </b>
        <small>ETA {local(c.eta_utc, c.timezone)}</small>
      </div>
      <dl>
        {[
          c.weather.wind_mph,
          c.weather.rain_in_per_hour,
          c.weather.snow_in_per_hour,
        ].map((v, i) => (
          <div className="row" key={i}>
            <dt>
              {["Wind", "Rain", "Snow"][i]} · {title(c.factor_risks[i])}
            </dt>
            <dd>
              {v === null
                ? "N/A"
                : v.toFixed(i ? 3 : 1) + (i ? " in/h" : " mph")}
            </dd>
          </div>
        ))}
      </dl>
      <b>{load.toLocaleString("en-US")} lb load</b>
      {c.reasons.map((reason) => (
        <p key={reason}>{reason}</p>
      ))}
    </aside>
  );
}
export function Results({
  data,
  id,
  select,
  inspect,
}: {
  data: Analysis;
  id: string;
  select: (id: string) => void;
  inspect: (p: Point) => void;
}) {
  const best = data.recommended_route_id;
  const fastest = Math.min(...data.routes.map((r) => r.duration_seconds));
  return (
    <div className="results">
      <div className="row">
        <h2>Route options</h2>
        <small>{data.routes.length} available</small>
      </div>
      {data.warnings.map((w) => (
        <p className="warning" key={w}>
          {w}
        </p>
      ))}
      {!best && <p className="warning">{data.recommendation.explanation}</p>}
      {data.routes.map((r) => {
        const active = r.id === id;
        const pct = percentages(r);
        return (
          <article key={r.id} className={active ? "active" : ""}>
            <button
              className="card"
              aria-pressed={active}
              onClick={() => select(r.id)}
            >
              <div className="row">
                <b>
                  Route {r.id} <span>{r.labels.slice(0, 2).join(" · ")}</span>
                </b>
                <strong>{duration(r.duration_seconds)}</strong>
              </div>
              <div className="row">
                <span>{Math.round(r.distance_miles)} mi</span>
                <span>
                  ETA{" "}
                  {local(
                    r.eta_end_utc,
                    data.applied_input.destination.timezone,
                  )}
                </span>
              </div>
              <div className="bar">
                {risks.map((k, i) => (
                  <span
                    key={k}
                    title={title(k) + " " + pct[i] + "%"}
                    style={{
                      background: palette[k],
                      width: (r.risk_miles[k] / r.distance_miles) * 100 + "%",
                    }}
                  />
                ))}
              </div>
              <div className="tags">
                {r.id === best && (
                  <em>
                    <ShieldCheck />
                    Recommended
                  </em>
                )}
                {r.duration_seconds === fastest && (
                  <em>
                    <Clock3 />
                    {r.eligible ? "Fastest" : "Fastest · excluded"}
                  </em>
                )}
                {!!r.risk_miles.no_travel && <em>No Travel</em>}
                {r.forecast_coverage < 1 && <em>Unknown</em>}
                {!!r.warnings.length && <em>Restrictions</em>}
              </div>
            </button>
            {active && (
              <div className="breakdown">
                {r.id === best && <p>{data.recommendation.explanation}</p>}
                {r.warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
                <div className="stats">
                  {risks.map((k, i) => (
                    <span key={k}>
                      <i style={{ background: palette[k] }} />
                      {title(k)} <b>{r.risk_miles[k].toFixed(1)} mi</b> ·{" "}
                      {pct[i]}%
                    </span>
                  ))}
                </div>
                <dl>
                  <div className="row">
                    <dt>Average risk</dt>
                    <dd>{r.average_risk?.toFixed(2) ?? "N/A"}</dd>
                  </div>
                  <div className="row">
                    <dt>Free-flow duration</dt>
                    <dd>{duration(r.base_duration_seconds)}</dd>
                  </div>
                  <div className="row">
                    <dt>Est. traffic delay</dt>
                    <dd>{duration(r.estimated_traffic_delay_seconds)}</dd>
                  </div>
                  <div className="row">
                    <dt>
                      ETA ·{" "}
                      {r.eta_quality === "spans"
                        ? "Traffic model"
                        : "Approximate"}
                    </dt>
                    <dd>{(r.forecast_coverage * 100).toFixed(1)}% coverage</dd>
                  </div>
                </dl>
                <details>
                  <summary>Checkpoints ({r.checkpoints.length})</summary>
                  {r.checkpoints.map((c) => (
                    <button
                      key={c.id}
                      className="row w-full"
                      onClick={() => inspect(c)}
                    >
                      {c.distance_miles.toFixed(1)} mi · {title(c.final_risk)}
                      <small>{local(c.eta_utc, c.timezone)}</small>
                    </button>
                  ))}
                </details>
              </div>
            )}
          </article>
        );
      })}
      <Legend />
      <small>
        {data.mode === "demo"
          ? "Illustrative scenario"
          : data.forecast_fetched_at
            ? "Forecast retrieved " + local(data.forecast_fetched_at)
            : "Weather unavailable"}{" "}
        · Planning only. Verify road and truck restrictions.
      </small>
    </div>
  );
}
