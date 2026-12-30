import { useLocale } from "./locale";
import { useEffect, useState, useRef } from "react";
import { Play, Pause, ChevronLeft, ChevronRight, Wind, X } from "lucide-react";
import { type Grid, layers, scales, stops, risks, palette } from "./model";

export function Legend({ layer = 0 }: { layer?: number }) {
  const { t, title, number } = useLocale();
  return (
    <div className="legend">
      {layer === 0 ? (
        risks.map((k) => (
          <span key={k}>
            <i style={{ background: palette[k] }} />
            {title(k)}
          </span>
        ))
      ) : (
        <>
          <b>{t(layer === 1 ? "mph" : "in/h")}</b>
          {[0, ...stops[layer]].map((v, i) => (
            <span key={i}>
              <i style={{ background: scales[layer][i] }} />
              {number(v)}+
            </span>
          ))}
          <span>
            <i style={{ background: palette.unknown }} />
            {t("Unknown")}
          </span>
        </>
      )}
    </div>
  );
}
type Props = {
  flow: boolean;
  setFlow: (v: boolean) => void;
  clock: React.RefObject<((hour: number) => void) | null>;
  hour: number;
  setHour: (n: number) => void;
  layer: number;
  setLayer: (n: number) => void;
  grid: Grid;
  zone?: string | null;
  opacity: number;
  setOpacity: (v: number) => void;
  visible: boolean;
  setVisible: (v: boolean) => void;
  show: boolean;
  setShow: (v: boolean) => void;
  points: boolean;
  setPoints: (v: boolean) => void;
};
export default function Forecast(p: Props) {
  const { hour, setHour, layer, setLayer, grid, show, setShow } = p;
  const { t, local, number, ru } = useLocale();
  const [play, setPlay] = useState(false);
  const ruler = useRef<HTMLDivElement>(null);
  const vectors = grid.cells.some((c) => c.frames[hour][4] != null);
  useEffect(() => {
    if (!play) return;
    if (hour === 48 || !p.visible || !p.opacity) {
      setPlay(false);
      return;
    }
    const start = performance.now();
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0,
      last = 0;
    function frame(now: number) {
      const frac = Math.max(0, Math.min(1, (now - start) / 820));
      if (frac === 1) {
        setHour(hour + 1);
        return;
      }
      if (!reduced) {
        ruler.current?.style.setProperty(
          "--progress",
          ((hour + frac) / 48) * 100 + "%",
        );
        if (now - last > 32) {
          p.clock.current?.(hour + frac);
          last = now;
        }
      }
      raf = requestAnimationFrame(frame);
    }
    function stop() {
      if (document.hidden) setPlay(false);
    }
    document.addEventListener("visibilitychange", stop);
    raf = requestAnimationFrame(frame);
    return () => {
      document.removeEventListener("visibilitychange", stop);
      cancelAnimationFrame(raf);
      ruler.current?.style.removeProperty("--progress");
    };
  }, [hour, play, p.clock, p.visible, p.opacity, setHour]);
  function seek(n: number) {
    setPlay(false);
    setHour(n);
  }
  return (
    <>
      {show && (
        <div className="surface options">
          <div className="row">
            <h3>{t("Map layers")}</h3>
            <button
              aria-label={t("Close layers")}
              onClick={() => setShow(false)}
            >
              <X />
            </button>
          </div>
          <label>
            {t("Checkpoints")}
            <input
              type="checkbox"
              checked={p.points}
              onChange={() => p.setPoints(!p.points)}
            />
          </label>
          <label>
            {t("Forecast overlay")}
            <input
              type="checkbox"
              checked={p.visible}
              onChange={() => p.setVisible(!p.visible)}
            />
          </label>
          <label>
            {t("Opacity")} · {p.opacity}%
            <input
              aria-label={t("Opacity")}
              type="range"
              min="0"
              max="100"
              value={p.opacity}
              onChange={(e) => p.setOpacity(+e.target.value)}
            />
          </label>
          {layer === 1 && (
            <label>
              {t("Wind flow")}
              <input
                type="checkbox"
                disabled={!vectors}
                checked={vectors && p.flow}
                onChange={() => p.setFlow(!p.flow)}
              />
            </label>
          )}
          {layer === 1 && !vectors && (
            <small>{t("Wind direction unavailable")}</small>
          )}
          <small>
            {ru ? "Шаг сетки ≈ " : "~"}
            {number(grid.resolution_miles, 1)} {ru ? "мили" : "mi cells"} ·{" "}
            {number(grid.coverage * 100, 1)}% {t("coverage")}
          </small>
          {grid.warnings.map((w) => (
            <p key={w}>
              {t("Incomplete grid. Gray areas indicate missing values.")}
            </p>
          ))}
        </div>
      )}
      <section className="timeline surface" aria-label={t("Weather forecast")}>
        <div className="row topLine">
          <div className="flex items-center gap-2">
            <b>
              {t("Forecast")} {!p.visible && t("· Off")}
            </b>
          </div>
          <div className="tabs">
            {layers.map((l, i) => (
              <button
                key={t(l)}
                aria-pressed={i === layer}
                onClick={() => {
                  setLayer(i);
                  p.setVisible(true);
                }}
              >
                {t(l)}
              </button>
            ))}
          </div>
        </div>
        <div className="forecast-body">
          <div className="row clock">
            <strong>
              +{hour}
              {t("h")}
            </strong>
            <span>{local(grid.timestamps[hour], p.zone)}</span>
            {layer === 1 && vectors && (
              <button
                className="flow"
                aria-label={t("Wind flow")}
                title={t("Wind flow")}
                aria-pressed={p.flow}
                onClick={() => p.setFlow(!p.flow)}
              >
                <Wind />
              </button>
            )}
          </div>
          <div className="transport flex items-center">
            <button
              className="play"
              disabled={!p.visible || !p.opacity}
              aria-label={t(play ? "Pause" : "Play")}
              onClick={() => {
                if (hour === 48) setHour(0);
                if (play) p.clock.current?.(hour);
                setPlay(!play);
              }}
            >
              {play ? <Pause /> : <Play />}
            </button>
            <button
              aria-label={t("Previous hour")}
              disabled={!hour}
              onClick={() => seek(hour - 1)}
            >
              <ChevronLeft />
            </button>
            <div
              className="grow relative ruler"
              ref={ruler}
              style={
                { "--hour": (hour / 48) * 100 + "%" } as React.CSSProperties
              }
            >
              <div className="track">
                {Array.from({ length: 49 }, (_, i) => (
                  <span key={i} />
                ))}
                <div />
                <b />
              </div>
              <input
                aria-label={t("Forecast hour")}
                type="range"
                min="0"
                max="48"
                value={hour}
                onChange={(e) => seek(+e.target.value)}
              />
              <div className="ticks row">
                {[0, 12, 24, 36, 48].map((n) => (
                  <span key={n}>
                    {n}
                    {t("h")}
                  </span>
                ))}
              </div>
            </div>
            <button
              aria-label={t("Next hour")}
              disabled={hour === 48}
              onClick={() => seek(hour + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        </div>
        <div className="forecast-key">
          <Legend layer={layer} />
          <div className="resolution">
            {t("Interpolated forecast")} · {ru ? "шаг" : "spacing"} ≈{" "}
            {number(grid.resolution_miles, 1)} {ru ? "миль" : "mi"}
          </div>
        </div>
      </section>
    </>
  );
}
