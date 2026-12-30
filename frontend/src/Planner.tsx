import { useLocale } from "./locale";
import { useEffect, useState } from "react";
import {
  ArrowDownUp,
  CalendarClock,
  CircleDot,
  MapPin,
  LocateFixed,
  ArrowRight,
  Clock3,
} from "lucide-react";
import { api, departure, type Place, type Input } from "./model";
type Field = "origin" | "destination";
type Address = { text: string; place?: Place };
type Draft = {
  origin: Address;
  destination: Address;
  weight: string;
  interval: number;
  scheduled: boolean;
  time: string;
  demo: boolean;
};
export const empty: Draft = {
  origin: { text: "" },
  destination: { text: "" },
  weight: "",
  interval: 25,
  scheduled: false,
  time: "",
  demo: false,
};
export function filled(input: Input, draft: Draft): Draft {
  const { origin, destination } = input;
  return {
    ...draft,
    demo: input.mode === "demo",
    origin: { text: origin.label, place: origin },
    destination: { text: destination.label, place: destination },
    weight: String(input.load_weight_lb),
    interval: input.checkpoint_interval_miles,
  };
}
function Location({
  name,
  value,
  change,
  pick,
  locked,
}: {
  name: Field;
  value: Address;
  change: (a: Address) => void;
  pick?: () => void;
  locked: boolean;
}) {
  const { t, message } = useLocale();
  const [list, setList] = useState<Place[]>([]);
  const [error, setError] = useState("");
  const [focus, setFocus] = useState(false);
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const label = name === "origin" ? "Origin" : "Destination";
  useEffect(() => {
    setList([]);
    setError("");
    setIndex(0);
    if (!focus || value.place || value.text.trim().length < 3) return;
    const c = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const items = await api<Place[]>(
          "geocode/?q=" + encodeURIComponent(value.text.trim()),
          c.signal,
        );
        if (!c.signal.aborted) {
          setList(items);
          if (!items.length) setError("No matching US address.");
        }
      } catch (e) {
        if (!c.signal.aborted) setError((e as Error).message);
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [focus, value, attempt]);
  function choose(place: Place) {
    change({ text: place.label, place });
  }
  return (
    <div className="location relative">
      <label htmlFor={name}>{t(label)}</label>
      <div className="field">
        {name === "origin" ? <CircleDot /> : <MapPin />}
        <input
          role="combobox"
          aria-controls={name + "-choices"}
          aria-expanded={!!list.length}
          aria-activedescendant={list.length ? name + index : undefined}
          id={name}
          value={value.text}
          placeholder={t(
            name === "origin" ? "Enter starting address" : "Enter destination",
          )}
          autoComplete="off"
          disabled={locked}
          onChange={(e) => {
            setFocus(true);
            change({ text: e.target.value });
          }}
          onFocus={() => setFocus(true)}
          onBlur={(e) => {
            if (!e.relatedTarget?.closest(".choices")) setFocus(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setFocus(false);
            if (
              list.length &&
              ["ArrowDown", "ArrowUp", "Enter"].includes(e.key)
            ) {
              e.preventDefault();
              if (e.key === "Enter") choose(list[index]);
              else
                setIndex(
                  (index + (e.key === "ArrowDown" ? 1 : -1) + list.length) %
                    list.length,
                );
            }
          }}
        />
        {!locked && pick && (
          <button
            type="button"
            aria-label={t(
              name === "origin"
                ? "Pick origin on map"
                : "Pick destination on map",
            )}
            title={t("Pick on map")}
            onClick={pick}
          >
            <LocateFixed />
          </button>
        )}
      </div>
      {!!list.length && (
        <div className="choices surface" role="listbox" id={name + "-choices"}>
          {list.map((p, i) => (
            <button
              type="button"
              role="option"
              aria-selected={index === i}
              id={name + i}
              key={i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(p)}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
      {error && (
        <button
          type="button"
          className="warning choices"
          onClick={() => setAttempt(attempt + 1)}
        >
          {message(error)} {t("Retry")}
        </button>
      )}
    </div>
  );
}
type Props = {
  draft: Draft;
  edit: (v: Draft) => void;
  pick: (f: Field) => void;
  run: (v: Partial<Input>) => void;
  busy: boolean;
  mapUnavailable: boolean;
};
export function Planner({
  draft: d,
  edit,
  pick,
  run,
  busy,
  mapUnavailable,
}: Props) {
  const { t, message, miles } = useLocale();
  const [invalid, setInvalid] = useState("");
  function update(v: Partial<Draft>) {
    setInvalid("");
    edit({ ...d, ...v });
  }
  function submit() {
    try {
      if (!d.origin.place || !d.destination.place)
        throw Error("Select both addresses from suggestions or the map.");
      if (!d.weight) throw Error("Enter the load weight in pounds.");
      if (!Number.isFinite(+d.weight) || +d.weight < 0 || +d.weight > 1000000)
        throw Error("Weight must be between 0 and 1,000,000 lb.");
      if (d.scheduled && !d.time) throw Error("Choose a local departure time.");
      run({
        mode: d.demo ? "demo" : "live",
        origin: d.origin.place,
        destination: d.destination.place,
        load_weight_lb: Number(d.weight),
        checkpoint_interval_miles: d.interval,
        departure_at: departure(
          d.scheduled ? d.time : "",
          d.origin.place.timezone,
        ),
      });
    } catch (e) {
      setInvalid((e as Error).message);
    }
  }
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <h2 className="planner-title">{t("Plan your trip")}</h2>
      <div className="addresses">
        {(["origin", "destination"] as const).map((f) => (
          <Location
            key={f}
            name={f}
            value={d[f]}
            change={(a) => update({ [f]: a })}
            pick={mapUnavailable ? undefined : () => pick(f)}
            locked={d.demo}
          />
        ))}
        {!d.demo && (
          <button
            type="button"
            className="swap"
            aria-label={t("Swap addresses")}
            onClick={() =>
              update({ origin: d.destination, destination: d.origin })
            }
          >
            <ArrowDownUp />
          </button>
        )}
      </div>
      <div className="departure">
        <label>{t("Departure")}</label>
        <div className="tabs">
          {(["Depart now", "Schedule"] as const).map((l, i) => (
            <button
              key={t(l)}
              type="button"
              aria-pressed={d.scheduled === !!i}
              onClick={() => update({ scheduled: !!i })}
            >
              {i ? <CalendarClock /> : <Clock3 />}
              {t(l)}
            </button>
          ))}
        </div>
        {d.scheduled && (
          <input
            className="field w-full mt-2"
            aria-label={t("Local departure")}
            type="datetime-local"
            value={d.time}
            onChange={(e) => update({ time: e.target.value })}
          />
        )}
        {d.origin.place && (
          <small>
            {t("Origin time")} · {d.origin.place.timezone || t("Unavailable")}
          </small>
        )}
      </div>
      <div className="weight">
        <label htmlFor="weight">{t("Load weight")}</label>
        <div className="field">
          <input
            type="number"
            step="any"
            min={0}
            max={1000000}
            placeholder={t("Enter weight")}
            value={d.weight}
            id="weight"
            onChange={(e) => update({ weight: e.target.value })}
          />
          <span>{t("lb")}</span>
        </div>
      </div>
      <div className="interval">
        <label>{t("Checkpoint interval")}</label>
        <div className="tabs">
          {[10, 25, 50].map((n) => (
            <button
              type="button"
              key={n}
              aria-pressed={d.interval === n}
              onClick={() => update({ interval: n })}
            >
              {miles(n)}
            </button>
          ))}
        </div>
      </div>
      {invalid && (
        <p role="alert" className="warning">
          {message(invalid)}
        </p>
      )}
      <div className="planner-actions">
        <button className="primary" disabled={busy}>
          {t(busy ? "Analyzing…" : "Analyze routes")}
          <ArrowRight />
        </button>
        {!d.demo && (
          <button
            type="button"
            className="example"
            disabled={busy}
            onClick={() => {
              setInvalid("");
              run({
                mode: "demo",
                departure_at: departure(""),
                load_weight_lb: 42000,
                checkpoint_interval_miles: 25,
              });
            }}
          >
            {t("Try an example")}
          </button>
        )}
      </div>
    </form>
  );
}
