import { useLocale } from "./locale";
import { useEffect, useState } from "react";
import {
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  CloudSun,
  X,
} from "lucide-react";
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
  useEffect(() => {
    if (!play) return;
    if (hour === 48) {
      setPlay(false);
      return;
    }
    const timer = setTimeout(() => setHour(hour + 1), 650);
    return () => clearTimeout(timer);
  }, [hour, play, setHour]);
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
          <small>
            {ru ? "Шаг сетки ≈ " : "~"}
            {number(grid.resolution_miles, 1)} {ru ? "мили" : "mi cells"} ·{" "}
            {number(grid.coverage * 100, 1)}% {t("coverage")}
          </small>
          {grid.warnings.map((w) => (
            <p key={w}>
              {t("Incomplete grid. Gray cells indicate missing values.")}
            </p>
          ))}
        </div>
      )}
      <section className="timeline surface" aria-label={t("Weather forecast")}>
        <div className="row topLine">
          <div className="flex items-center gap-2">
            <CloudSun />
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
        <div className="row clock">
          <strong>
            +{hour}
            {t("h")}
          </strong>
          {local(grid.timestamps[hour], p.zone)}
        </div>
        <div className="flex items-center">
          <button
            className="play"
            aria-label={t(play ? "Pause" : "Play")}
            onClick={() => {
              if (hour === 48) setHour(0);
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
          <div className="grow relative">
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
        <Legend layer={layer} />
      </section>
    </>
  );
}
