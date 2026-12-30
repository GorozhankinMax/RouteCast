import { useLocale } from "./locale";
import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import { PencilLine, ChevronLeft, ChevronRight, X } from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource-variable/montserrat";
import { satelliteCredit, satelliteSource } from "./basemap";
import { lazy, Suspense } from "react";
const TripMap = lazy(() => import("./Map"));
import { empty, filled, Planner } from "./Planner";
import { Results, Details } from "./Results";
import Forecast from "./Forecast";
import {
  api,
  type Grid,
  type WeatherBounds,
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
  const [areaMode, setAreaMode] = useState(false);
  const [areaGrid, setAreaGrid] = useState<Grid>();
  const [areaLayer, setAreaLayer] = useState(1);
  const [areaHour, setAreaHour] = useState(0);
  const [areaLoading, setAreaLoading] = useState(false);
  const [areaError, setAreaError] = useState("");
  const areaRequest = useRef<AbortController | null>(null);
  const boundsRef = useRef<(() => WeatherBounds | undefined) | null>(null);
  const clock = useRef<((hour: number) => void) | null>(null);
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
      areaRequest.current?.abort();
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
  async function loadArea() {
    const current = boundsRef.current?.();
    if (!current) return;
    const c = new AbortController();
    areaRequest.current?.abort();
    areaRequest.current = c;
    setAreaLoading(true);
    setAreaError("");
    try {
      const g = await api<Grid>("weather/area/", c.signal, {
        west: Math.max(-180, current.west),
        east: Math.min(180, current.east),
        south: Math.max(-80, current.south),
        north: Math.min(80, current.north),
      });
      if (!c.signal.aborted) {
        setAreaGrid(g);
        setAreaHour(0);
      }
    } catch (e) {
      if (!c.signal.aborted) setAreaError((e as Error).message);
    } finally {
      if (!c.signal.aborted) setAreaLoading(false);
    }
  }
  function toggleArea() {
    setShow(false);
    setPoint(undefined);
    setPicking("");
    if (areaMode) {
      areaRequest.current?.abort();
      setAreaMode(false);
      return;
    }
    setAreaGrid(undefined);
    setAreaLayer(layer || 1);
    setAreaHour(0);
    setAreaMode(true);
    void loadArea();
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
    <main className={(dark ? "dark " : "") + (areaMode ? "area-mode" : "")}>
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
            areaMode,
            onAreaMode: toggleArea,
            boundsRef,
            grid: areaMode ? areaGrid : grid,
            layer: areaMode ? areaLayer : layer,
            hour: areaMode ? areaHour : hour,
            clock,
            dark,
            onTheme: () => {
              localStorage.setItem("theme", dark ? "light" : "dark");
              setDark(!dark);
            },
            satellite,
            onSatellite: () => setSatellite(!satellite),
            points,
            picking,
            opacity: areaMode || visible ? opacity : 0,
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
      {areaMode && (
        <div className="area-heading surface">
          <h2>{t("Area forecast")}</h2>
          <button onClick={loadArea} disabled={areaLoading}>
            {t("Update area")}
          </button>
          <button aria-label={t("Close area forecast")} onClick={toggleArea}>
            <X />
          </button>
          {(areaLoading || areaError) && (
            <small role="status">
              {areaLoading ? t("Loading area forecast…") : message(areaError)}
            </small>
          )}
        </div>
      )}
      {areaMode && areaGrid && (
        <Forecast
          key="area"
          areaMode
          hour={areaHour}
          setHour={setAreaHour}
          layer={areaLayer}
          setLayer={setAreaLayer}
          grid={areaGrid}
          clock={clock}
          opacity={opacity}
          setOpacity={setOpacity}
          visible={true}
          setVisible={() => {}}
          show={show}
          setShow={setShow}
          points={false}
          setPoints={() => {}}
        />
      )}
      {!areaMode && analysis && grid && !picking && (
        <Forecast
          {...{
            hour,
            setHour,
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
      {!areaMode && analysis && !grid && !picking && (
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
        hidden={areaMode}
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
          <div className="brand">
            <img src="/truck.png" alt="" />
            <span className="brand-name">RouteCast</span>
          </div>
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
            className="panel-toggle"
            aria-label={t("Toggle trip panel")}
            aria-expanded={open}
            onClick={(e) => {
              if (!swiped.current || !e.detail) setOpen(!open);
            }}
          >
            {open ? <ChevronLeft /> : <ChevronRight />}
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
                  <div className="trip-endpoints">
                    <div className="trip-address">
                      <small>{t("Origin")}</small>
                      <p>{input.origin.label}</p>
                    </div>
                    <button
                      className="trip-reset"
                      aria-label={t("Clear route")}
                      title={t("Clear route")}
                      onClick={reset}
                    >
                      <X />
                    </button>
                    <div className="trip-address">
                      <small>{t("Destination")}</small>
                      <p>{input.destination.label}</p>
                    </div>
                    <button
                      className="trip-edit"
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
          <a href={satelliteSource}>© USGS</a>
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
                <a href={satelliteSource}>{satelliteCredit}</a>
                <span>{t("Satellite and aerial imagery")}</span>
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
