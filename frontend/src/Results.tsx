import { useLocale } from "./locale";
import { X, Clock3, ShieldCheck } from "lucide-react";
import {
  risks,
  palette,
  percentages,
  type Analysis,
  type Point,
} from "./model";

export function Details({
  point: c,
  load,
  close,
}: {
  point: Point;
  load: number;
  close: () => void;
}) {
  const { t, title, miles, number, local, ru } = useLocale();
  const factors = [t("Wind"), t("Rain"), t("Snow")];
  const reasons =
    ru && c.reason_details
      ? c.reason_details.length
        ? c.reason_details.map((d) => {
            const factor = factors[d.factor];
            if (d.boundary === undefined) return factor + " · " + t("Unknown");
            return (
              factor +
              " " +
              d.sign +
              " " +
              number(d.boundary) +
              " " +
              t(d.factor ? "in/h" : "mph") +
              (d.load_limit
                ? " при грузе свыше " + number(d.load_limit) + " фунтов"
                : "")
            );
          })
        : [t("All factors below moderate thresholds")]
      : c.reasons;
  return (
    <aside className="surface details" aria-label={t("Checkpoint details")}>
      <div className="row">
        <h3>
          {t("Checkpoint")} · {miles(c.distance_miles, 1)}
        </h3>
        <button aria-label={t("Close details")} autoFocus onClick={close}>
          <X />
        </button>
      </div>
      <div className="row">
        <b>
          <i style={{ background: palette[c.final_risk] }} />
          {title(c.final_risk)}
        </b>
        <small>
          {t("ETA")} {local(c.eta_utc, c.timezone)}
        </small>
      </div>
      <dl>
        {[
          c.weather.wind_mph,
          c.weather.rain_in_per_hour,
          c.weather.snow_in_per_hour,
        ].map((v, i) => (
          <div className="row" key={i}>
            <dt>
              {factors[i]} · {title(c.factor_risks[i])}
            </dt>
            <dd>
              {v === null
                ? t("N/A")
                : number(v, i ? 3 : 1) + " " + t(i ? "in/h" : "mph")}
            </dd>
          </div>
        ))}
      </dl>
      <b>
        {ru ? "Вес груза · " : ""}
        {number(load)} {ru ? t("lb") : "lb load"}
      </b>
      {reasons.map((reason) => (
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
  const { t, ru, title, local, duration, number, miles, message } = useLocale();
  const recommendation = data.recommendation;
  function explain() {
    if (!ru) return recommendation.explanation;
    if (!recommendation.delta) return message(recommendation.explanation);
    const [severe, high, average, time] = recommendation.delta;
    const parts = [];
    if (severe >= 0.005)
      parts.push(
        "на " + number(severe, 2) + " миль меньше с критическим риском",
      );
    if (high >= 0.005)
      parts.push("на " + number(high, 2) + " миль меньше с высоким риском");
    if (!parts.length && average >= 0.005)
      parts.push("средний риск ниже на " + number(average, 2));
    if (time)
      parts.push(
        "на " +
          number(Math.abs(time) / 60, 1) +
          " мин " +
          (time > 0 ? "быстрее" : "дольше"),
      );
    return (
      "По сравнению с маршрутом " +
      recommendation.compared_route_id +
      " — " +
      (parts.join(", ") || "сходные риск и время в пути") +
      "."
    );
  }
  const best = data.recommended_route_id;
  const fastest = Math.min(...data.routes.map((r) => r.duration_seconds));
  return (
    <div className="results">
      <div className="row">
        <h2>{t("Route options")}</h2>
        <small>
          {ru ? "Всего " : ""}
          {data.routes.length}
          {ru ? "" : " available"}
        </small>
      </div>
      {data.warnings.map((w) => (
        <p className="warning" key={w}>
          {message(w)}
        </p>
      ))}
      {!best && <p className="warning">{explain()}</p>}
      {[...data.routes]
        .sort((a, b) => Number(b.id === best) - Number(a.id === best))
        .map((r) => {
          const active = r.id === id;
          const pct = percentages(r);
          const peak =
            [...risks].reverse().find((k) => r.risk_miles[k] > 0) ?? "unknown";
          return (
            <article key={r.id} className={active ? "active" : ""}>
              <button
                className="card"
                aria-pressed={active}
                onClick={() => select(r.id)}
              >
                <div className="row">
                  <b>
                    {t("Route")} {r.id}{" "}
                    <span>{r.labels.slice(0, 2).join(" · ")}</span>
                  </b>
                  <strong>{duration(r.duration_seconds)}</strong>
                </div>
                <div className="row">
                  <span>{miles(r.distance_miles)}</span>
                  <span>
                    {t("ETA")}{" "}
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
                  {r.eligible && (
                    <em className="peak">
                      <i style={{ background: palette[peak] }} />
                      {ru ? "Макс. риск" : "Peak risk"} · {title(peak)}
                    </em>
                  )}
                  {r.id === best && (
                    <em>
                      <ShieldCheck />
                      {t("Recommended")}
                    </em>
                  )}
                  {r.duration_seconds === fastest && (
                    <em>
                      <Clock3 />
                      {t(r.eligible ? "Fastest" : "Fastest · excluded")}
                    </em>
                  )}
                  {!!r.risk_miles.no_travel && <em>{t("No Travel")}</em>}
                  {r.forecast_coverage < 1 && <em>{t("Unknown")}</em>}
                  {!!r.warnings.length && <em>{t("Restrictions")}</em>}
                </div>
              </button>
              {active && (
                <div className="breakdown">
                  {r.id === best && <p>{explain()}</p>}
                  {r.warnings.map((w, i) => (
                    <p key={i}>{message(w)}</p>
                  ))}
                  <details className="metrics">
                    <summary>{t("Route details")}</summary>
                    <div className="stats">
                      {risks.map((k, i) =>
                        !r.risk_miles[k] ? null : (
                          <span key={k}>
                            <i style={{ background: palette[k] }} />
                            {title(k)} <b>{miles(r.risk_miles[k], 1)}</b> ·{" "}
                            {pct[i]}%
                          </span>
                        ),
                      )}
                    </div>
                    <dl>
                      <div className="row">
                        <dt>{t("Average risk")}</dt>
                        <dd>
                          {r.average_risk == null
                            ? t("N/A")
                            : number(r.average_risk, 2)}
                        </dd>
                      </div>
                      <div className="row">
                        <dt>{t("Free-flow duration")}</dt>
                        <dd>{duration(r.base_duration_seconds)}</dd>
                      </div>
                      <div className="row">
                        <dt>{t("Est. traffic delay")}</dt>
                        <dd>{duration(r.estimated_traffic_delay_seconds)}</dd>
                      </div>
                      <div className="row">
                        <dt>
                          {t("ETA")} ·{" "}
                          {t(
                            r.eta_quality === "spans"
                              ? "Traffic model"
                              : "Approximate",
                          )}
                        </dt>
                        <dd>
                          {number(r.forecast_coverage * 100, 1)}%{" "}
                          {t("coverage")}
                        </dd>
                      </div>
                    </dl>
                  </details>
                  <details className="stops">
                    <summary>
                      {t("Checkpoints")} ({r.checkpoints.length})
                    </summary>
                    {r.checkpoints.map((c) => (
                      <button
                        key={c.id}
                        className="row w-full"
                        onClick={() => inspect(c)}
                      >
                        {miles(c.distance_miles, 1)} · {title(c.final_risk)}
                        <small>{local(c.eta_utc, c.timezone)}</small>
                      </button>
                    ))}
                  </details>
                </div>
              )}
            </article>
          );
        })}

      <small>
        {data.mode === "demo"
          ? t("Illustrative scenario")
          : data.forecast_fetched_at
            ? t("Forecast retrieved") + " " + local(data.forecast_fetched_at)
            : t("Weather unavailable")}{" "}
        · {t("Planning only. Verify road and truck restrictions.")}
      </small>
    </div>
  );
}
