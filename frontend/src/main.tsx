import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import { Moon, Sun, PencilLine, ChevronUp, ChevronDown, X } from "lucide-react";
import "@fontsource-variable/geist";
import { lazy, Suspense } from "react";
const TripMap = lazy(() => import("./Map"));
import { empty, filled, Planner } from "./Planner";
import { Results, Details } from "./Results";
import Forecast from "./Forecast";
import {
  api,
  local,
  type Grid,
  type Analysis,
  type Input,
  type Point,
  type Place,
} from "./model";
import "./styles.css";
const mobile = () => window.matchMedia("(max-width:800px)").matches;
function App() {
  const [dark, setDark] = useState(localStorage.getItem("theme") === "dark");
  const [draft, setDraft] = useState(empty);
  const [analysis, setAnalysis] = useState<Analysis>();
  const [grid, setGrid] = useState<Grid>();
  const [hour, setHour] = useState(0),
    [layer, setLayer] = useState(0),
    [opacity, setOpacity] = useState(70);
  const [points, setPoints] = useState(true),
    [visible, setVisible] = useState(true),
    [show, setShow] = useState(false);
  const [chosen, setChosen] = useState(""),
    [point, setPoint] = useState<Point>();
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
            Loading map…
          </div>
        }
      >
        <TripMap
          {...{
            analysis,
            id: chosen,
            grid,
            layer,
            hour,
            dark,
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
              {gridError}{" "}
              {gridError.includes("expired") ? "Edit trip" : "Retry"}
            </button>
          ) : (
            "Loading corridor forecast…"
          )}
        </div>
      )}
      <section
        className={
          "surface panel " +
          (!open ? "closed " : "") +
          (picking ? "picking" : "")
        }
      >
        <header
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
            aria-label="Toggle trip panel"
            aria-expanded={open}
            onClick={(e) => {
              if (!swiped.current || !e.detail) setOpen(!open);
            }}
          >
            <img src="/mark.svg" alt="" />
            routecast<span>.</span>
            {open ? <ChevronDown /> : <ChevronUp />}
          </button>
          <button
            aria-label={dark ? "Light theme" : "Dark theme"}
            onClick={() => {
              localStorage.setItem("theme", dark ? "light" : "dark");
              setDark(!dark);
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </header>
        {busy && <div className="loading" aria-label="Analyzing routes" />}
        {draft.demo && (
          <div className="demo">
            Demo data · Not a live forecast
            <button onClick={reset}>Exit demo</button>
          </div>
        )}
        {dirty && (
          <div className="warning" role="status">
            Results outdated · Analyze again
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
                    aria-label={editing ? "Hide form" : "Edit trip"}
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
                  {input.load_weight_lb.toLocaleString("en-US")} lb ·{" "}
                  {input.checkpoint_interval_miles} mi
                </small>
              </div>
            )}
            {editing && (
              <Planner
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
                {error}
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
      </section>
      {point && input && (
        <Details
          point={point}
          load={input.load_weight_lb}
          close={() => setPoint(undefined)}
        />
      )}
      <footer>
        {!draft.demo && (
          <>
            <a href="https://www.tomtom.com/">© TomTom</a> ·{" "}
            <a href="https://open-meteo.com/">Weather by Open-Meteo</a> ·{" "}
          </>
        )}
        <a href="https://openfreemap.org/">OpenFreeMap</a> ·{" "}
        <a href="https://openmaptiles.org/">© OpenMapTiles</a> ·{" "}
        <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>
      </footer>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
