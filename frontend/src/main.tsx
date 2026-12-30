import { useLocale } from "./locale";
import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import {
  Moon,
  Sun,
  PencilLine,
  ChevronUp,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from "lucide-react";
import "@fontsource-variable/inter";
import { lazy, Suspense } from "react";
const TripMap = lazy(() => import("./Map"));
import { empty, filled, Planner } from "./Planner";
import { Results, Details } from "./Results";
import Forecast from "./Forecast";
import {
  api,
  type Grid,
  type Analysis,
  type Input,
  type Point,
  type Place,
} from "./model";
import "./styles.css";
import "./glass.css";
const mobile = () => window.matchMedia("(max-width:800px)").matches;
import { LanguageContext, type Language } from "./locale";
function Root() {
  const [lang, setLang] = useState<Language>(() =>
    localStorage.getItem("language") === "ru" ? "ru" : "en",
  );
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title =
      lang === "ru"
        ? "RouteCast · Грузовые маршруты с учётом погоды"
        : "RouteCast · Weather-aware truck routing";
    localStorage.setItem("language", lang);
  }, [lang]);
  return (
    <LanguageContext.Provider value={lang}>
      <App switchLanguage={() => setLang(lang === "ru" ? "en" : "ru")} />
    </LanguageContext.Provider>
  );
}
function App({ switchLanguage }: { switchLanguage: () => void }) {
  const { t, ru, message, number, miles, local } = useLocale();
  const [dark, setDark] = useState(localStorage.getItem("theme") === "dark");
  const [satellite, setSatellite] = useState(false);
  const [draft, setDraft] = useState(empty);
  const [analysis, setAnalysis] = useState<Analysis>();
  const [grid, setGrid] = useState<Grid>();
  const clock = useRef<((hour: number) => void) | null>(null);
  const [flow, setFlow] = useState(false);
  const [hour, setHour] = useState(0),
    [layer, setLayer] = useState(0),
    [opacity, setOpacity] = useState(63);
  const [points, setPoints] = useState(true),
    [visible, setVisible] = useState(true),
    [show, setShow] = useState(false);
  const [chosen, setChosen] = useState(""),
    [point, setPoint] = useState<Point>();
  const [mapUnavailable, setMapUnavailable] = useState(false);
  useEffect(() => {
    if (mapUnavailable) {
      setPicking("");
      setShow(false);
    }
  }, [mapUnavailable]);
  const [picking, setPicking] = useState<"origin" | "destination" | "">("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [gridError, setGridError] = useState("");
  const [open, setOpen] = useState(true),
    [editing, setEditing] = useState(true),
    [dirty, setDirty] = useState(false);
  const request = useRef<AbortController | null>(null),
    weather = useRef<AbortController | null>(null);
  const swiped = useRef(false);
  const startY = useRef(0),
    scroll = useRef<HTMLDivElement>(null);
  const input = analysis?.applied_input;
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = panel.current!;
    let previous = node.offsetHeight;
    let motion: Animation | undefined;
    const observer = new ResizeObserver(() => {
      const next = node.offsetHeight;
      if (
        previous !== next &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        const delta = next - previous;
        motion?.cancel();
        motion = mobile()
          ? node.animate(
              [
                { transform: "translateY(" + delta + "px)" },
                {
                  transform: "translateY(" + -delta * 0.028 + "px)",
                  offset: 0.78,
                },
                { transform: "translateY(0)" },
              ],
              { duration: 280, easing: "cubic-bezier(.22,.74,.28,1)" },
            )
          : node.animate(
              [
                {
                  clipPath:
                    "inset(0 0 " + Math.max(0, delta) + "px 0 round 18px)",
                },
                { clipPath: "inset(0 0 0 0 round 18px)" },
              ],
              { duration: 290, easing: "cubic-bezier(.2,.8,.2,1)" },
            );
      }
      previous = next;
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      motion?.cancel();
    };
  }, []);
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setShow(false);
        setPoint(undefined);
        setPicking("");
      }
    }
    window.addEventListener("keydown", escape);
    return () => {
      request.current?.abort();
      weather.current?.abort();
      window.removeEventListener("keydown", escape);
    };
  }, []);
  function edit(v: typeof empty) {
    request.current?.abort();
    setBusy(false);
    setError("");
    setDraft(v);
    setDirty(!!analysis);
  }
  function reset() {
    edit(empty);
    weather.current?.abort();
    setAnalysis(undefined);
    setGrid(undefined);
    setChosen("");
    setPoint(undefined);
    setEditing(true);
    setDirty(false);
    setShow(false);
    setOpen(true);
    setPicking("");
  }
  async function loadGrid(a: Analysis) {
    weather.current?.abort();
    const c = (weather.current = new AbortController());
    setGridError("");
    try {
      const g = await api<Grid>("weather/corridor/", c.signal, {
        analysis_id: a.analysis_id,
      });
      if (!c.signal.aborted) setGrid(g);
    } catch (e) {
      if (!c.signal.aborted) setGridError((e as Error).message);
    }
  }
  async function run(body: Partial<Input>) {
    request.current?.abort();
    const c = (request.current = new AbortController());
    setBusy(true);
    setError("");
    setPicking("");
    setPoint(undefined);
    try {
      const a = await api<Analysis>("trips/analyze/", c.signal, body);
      if (c.signal.aborted) return;
      setDraft(
        filled(
          a.applied_input,
          body.mode === "demo" && !draft.demo ? empty : draft,
        ),
      );
      setAnalysis(a);
      setChosen(a.recommended_route_id || a.routes[0].id);
      setGrid(undefined);
      setHour(0);
      setShow(false);
      setEditing(false);
      setDirty(false);
      setOpen(true);
      scroll.current?.scrollTo(0, 0);
      void loadGrid(a);
    } catch (e) {
      if (!c.signal.aborted) setError((e as Error).message);
    } finally {
      if (!c.signal.aborted) setBusy(false);
    }
  }
  async function pick(lat: number, lon: number) {
    setPicking("");
    setOpen(true);
    if (!picking || !Number.isFinite(lat)) return;
    request.current?.abort();
    const c = (request.current = new AbortController());
    setError("");
    try {
      const places = await api<Place[]>(
        "reverse-geocode/?lat=" + lat + "&lon=" + lon,
        c.signal,
      );
      if (!places.length) throw Error("Choose a point in the United States.");
      if (!c.signal.aborted)
        edit({
          ...draft,
          [picking]: { text: places[0].label, place: places[0] },
        });
    } catch (e) {
      if (!c.signal.aborted) setError((e as Error).message);
    }
  }
  function inspect(p: Point) {
    setPoint(p);
    setShow(false);
    if (mobile()) setOpen(false);
  }
  function select(id: string) {
    setChosen(id);
    setPoint(undefined);
    setEditing(false);
    setPicking("");
  }
  return (
    <main className={dark ? "dark" : ""}>
      <Suspense
        fallback={
          <div role="status" className="mapError surface">
            {t("Loading map…")}
          </div>
        }
      >
        <TripMap
          onUnavailable={setMapUnavailable}
          {...{
            analysis,
            id: chosen,
            grid,
            layer,
            hour,
            flow,
            clock,
            dark,
            satellite,
            onSatellite: () => setSatellite(!satellite),
            points,
            picking,
            opacity: visible ? opacity : 0,
            onPick: pick,
            onSelect: select,
            onPoint: inspect,
            onControls: () => {
              if (mobile()) setOpen(false);
              setShow(!show);
              setPoint(undefined);
            },
          }}
        />
      </Suspense>
      {analysis && grid && !picking && (
        <Forecast
          {...{
            hour,
            setHour,
            flow,
            setFlow,
            clock,
            layer,
            setLayer,
            grid,
            zone: input?.origin.timezone,
            opacity,
            setOpacity,
            visible,
            setVisible,
            show,
            setShow,
            points,
            setPoints,
          }}
        />
      )}
      {analysis && !grid && !picking && (
        <div role="status" className="surface gridstatus">
          {gridError ? (
            <button
              onClick={() => {
                if (gridError.includes("expired")) {
                  setEditing(true);
                  setOpen(true);
                  scroll.current?.scrollTo(0, 0);
                } else void loadGrid(analysis);
              }}
            >
              {message(gridError)}{" "}
              {t(gridError.includes("expired") ? "Edit trip" : "Retry")}
            </button>
          ) : (
            t("Loading corridor forecast…")
          )}
        </div>
      )}
      <section
        ref={panel}
        className={
          "surface panel " +
          (!open ? "closed " : "") +
          (picking ? "picking" : "")
        }
      >
        <header
          className="command-bar"
          onPointerDown={(e) => {
            swiped.current = false;
            startY.current = e.clientY;
            if (e.pointerType === "touch")
              (e.target as Element).setPointerCapture(e.pointerId);
          }}
          onPointerUp={(e) => {
            if (mobile() && Math.abs(e.clientY - startY.current) > 35) {
              swiped.current = true;
              setOpen(e.clientY < startY.current);
            }
          }}
        >
          <button
            className="brand"
            aria-label={t("Toggle trip panel")}
            aria-expanded={open}
            onClick={(e) => {
              if (!swiped.current || !e.detail) setOpen(!open);
            }}
          >
            <img src="/mark.svg" alt="" />
            <span className="brand-name">RouteCast</span>
            <span className="sheet-chevron">
              {open ? <ChevronDown /> : <ChevronUp />}
            </span>
            <span className="rail-chevron">
              {open ? <PanelLeftClose /> : <PanelLeftOpen />}
            </span>
          </button>
          <button
            className="language"
            lang={ru ? "en" : "ru"}
            onClick={switchLanguage}
            title={ru ? "Switch to English" : "Переключить на русский"}
            aria-label={ru ? "Switch to English" : "Переключить на русский"}
          >
            {ru ? "EN" : "RU"}
          </button>
          <button
            aria-label={t(dark ? "Light theme" : "Dark theme")}
            onClick={() => {
              localStorage.setItem("theme", dark ? "light" : "dark");
              setDark(!dark);
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </header>
        <div className="workspace">
          {busy && (
            <div className="loading" aria-label={t("Analyzing routes")} />
          )}
          {draft.demo && (
            <div className="demo">
              {t("Demo data · Not a live forecast")}
              <button onClick={reset}>{t("Exit demo")}</button>
            </div>
          )}
          {dirty && (
            <div className="warning" role="status">
              {t("Results outdated · Analyze again")}
            </div>
          )}
          {open && (
            <div className="scroll" ref={scroll}>
              {analysis && input && (
                <div className="trip">
                  <div className="row">
                    <b>
                      {input.origin.label} → {input.destination.label}
                    </b>
                    <button
                      aria-label={t(editing ? "Hide form" : "Edit trip")}
                      onClick={() => {
                        setEditing(!editing);
                        setPicking("");
                      }}
                    >
                      {editing ? <X /> : <PencilLine />}
                    </button>
                  </div>
                  <small>
                    {local(input.departure_at, input.origin.timezone)} ·{" "}
                    {number(input.load_weight_lb)} {t("lb")} ·{" "}
                    {miles(input.checkpoint_interval_miles)}
                  </small>
                </div>
              )}
              {editing && (
                <Planner
                  mapUnavailable={mapUnavailable}
                  draft={draft}
                  edit={edit}
                  pick={(f) => {
                    setPicking(f);
                    setPoint(undefined);
                    if (mobile()) setOpen(false);
                  }}
                  run={run}
                  busy={busy}
                />
              )}
              {error && (
                <p role="alert" className="warning">
                  {message(error)}
                </p>
              )}
              {analysis && (
                <Results
                  data={analysis}
                  id={chosen}
                  select={select}
                  inspect={inspect}
                />
              )}
            </div>
          )}
        </div>
      </section>
      {point && input && (
        <Details
          point={point}
          load={input.load_weight_lb}
          close={() => setPoint(undefined)}
        />
      )}
      <footer className="map-credit">
        {satellite ? (
          <a href="https://www.earthdata.nasa.gov/data/tools/gibs">NASA GIBS</a>
        ) : (
          <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>
        )}
        <details>
          <summary aria-label={t("Map sources")}>{t("Sources")}</summary>
          <div className="surface source-list">
            {!satellite && (
              <>
                <a className="vector-credit" href="https://openfreemap.org/">
                  OpenFreeMap
                </a>
                <a className="vector-credit" href="https://openmaptiles.org/">
                  © OpenMapTiles
                </a>
                <a href="https://www.openstreetmap.org/copyright">
                  © OpenStreetMap
                </a>
              </>
            )}
            {satellite && (
              <>
                <a href="https://www.earthdata.nasa.gov/data/tools/gibs">
                  NASA GIBS · Blue Marble
                </a>
                <span>{t("Regional satellite imagery")}</span>
              </>
            )}
            {!draft.demo && (
              <>
                <a href="https://www.tomtom.com/">© TomTom</a>
                <a href="https://open-meteo.com/">
                  {t("Weather by Open-Meteo")}
                </a>
              </>
            )}
          </div>
        </details>
      </footer>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Root />);
