import { useLocale } from "./locale";
import { useEffect, useRef, useState } from "react";
import maplibre, { type GeoJSONSource, type Map as GLMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  Plus,
  Minus,
  Scan,
  Layers,
  MapPin,
  Satellite,
  CloudSun,
  Moon,
  Sun,
} from "lucide-react";
import { satelliteTiles, satelliteMaxZoom } from "./basemap";
import { createField } from "./field";
import {
  palette,
  type Analysis,
  type Grid,
  type Point,
  type WeatherBounds,
} from "./model";
import type { Feature, FeatureCollection } from "geojson";

export type MapProps = {
  analysis?: Analysis;
  areaMode: boolean;
  onAreaMode: () => void;
  boundsRef: React.RefObject<(() => WeatherBounds | undefined) | null>;
  id: string;
  grid?: Grid;
  layer: number;
  hour: number;
  clock: React.RefObject<((hour: number) => void) | null>;
  opacity: number;
  dark: boolean;
  onTheme: () => void;
  satellite: boolean;
  onSatellite: () => void;
  points: boolean;
  picking: string;
  onPick: (lat: number, lon: number) => void;
  onSelect: (id: string) => void;
  onPoint: (p: Point) => void;
  onControls: () => void;
  onUnavailable: (value: boolean) => void;
};
const styleKey = (p: MapProps) =>
  p.satellite ? "satellite" : p.dark ? "dark" : "light";
const style = (
  key: ReturnType<typeof styleKey>,
): string | maplibre.StyleSpecification =>
  key === "satellite"
    ? {
        version: 8,
        glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
        sources: {
          imagery: {
            type: "raster",
            tiles: [satelliteTiles],
            maxzoom: satelliteMaxZoom,
            tileSize: 256,
          },
        },
        layers: [{ id: "imagery", type: "raster", source: "imagery" }],
      }
    : key === "dark"
      ? import.meta.env.VITE_DARK_STYLE ||
        "https://tiles.openfreemap.org/styles/dark"
      : import.meta.env.VITE_LIGHT_STYLE ||
        "https://tiles.openfreemap.org/styles/positron";
const messages = {
  webgl:
    "WebGL is unavailable. Enable graphics acceleration or try another browser.",
  context: "Graphics context lost. Waiting for the browser to restore the map.",
  network: "Cannot reach the map service. Check your connection.",
  style: "The map style could not be loaded.",
  init: "Map initialization failed.",
} as const;
type Failure = keyof typeof messages;

// MapLibre registers shared resources before requesting a context. Avoid
// constructing an instance we cannot remove if the browser blocks WebGL.
function supportedContext() {
  const options = { stencil: true, failIfMajorPerformanceCaveat: false };
  for (const version of ["webgl2", "webgl"] as const) {
    const gl = document.createElement("canvas").getContext(version, options);
    if (!gl || !("getExtension" in gl)) continue;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return version;
  }
  return null;
}
function fit(map: GLMap, a?: Analysis, animate = true) {
  const bounds = new maplibre.LngLatBounds();
  if (a)
    a.routes.forEach((r) =>
      r.geometry.coordinates.forEach((p) => bounds.extend([p[0], p[1]])),
    );
  else bounds.extend([-124.7, 25]).extend([-67, 49]);
  const { clientWidth: w, clientHeight: h } = map.getContainer();
  const mobile = w <= 800;
  const bottom = mobile ? (a ? Math.min(365, h * 0.44) : 475) : a ? 170 : 55;
  map.fitBounds(bounds, {
    padding: {
      left: mobile ? 24 : 425,
      right: mobile ? (a ? 64 : 27) : 90,
      top: mobile ? 80 : 88,
      bottom: Math.min(bottom, h * 0.57),
    },
    duration:
      animate && !matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 720
        : 0,
    maxZoom: 14,
  });
}
function setup(m: GLMap, dark: boolean) {
  if (!dark && m.getLayer("water"))
    m.setPaintProperty("water", "fill-color", "#b7c8c0");
  for (const id of ["others", "selected", "stops"])
    m.addSource(id, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
      tolerance: 0.15,
    });
  for (const [id, source, width, paint] of [
    ["alt", "others", 4, dark ? "#9ca8b6" : "#677586"],
    ["outline", "selected", 9, dark ? "#18252b" : "#ffffff"],
    ["road", "selected", 5, ""],
  ] as const) {
    m.addLayer({
      id,
      type: "line",
      source,
      layout: { "line-join": "round", "line-cap": "round" },
      paint: { "line-color": paint || ["get", "color"], "line-width": width },
    });
  }
  m.addLayer({
    id: "points",
    type: "circle",
    source: "stops",
    paint: {
      "circle-radius": ["case", ["get", "end"], 7, 4],
      "circle-color": ["get", "color"],
      "circle-stroke-width": 2.5,
      "circle-stroke-color": dark ? "#101416" : "#fff",
    },
  });
  m.addLayer({
    id: "caps",
    type: "symbol",
    source: "stops",
    filter: ["get", "end"],
    layout: {
      "text-field": ["get", "label"],
      "text-font": ["Noto Sans Regular"],
      "text-size": 13,
      "text-offset": [0, -1.7],
      "text-allow-overlap": true,
    },
    paint: {
      "text-color": dark ? "#fff" : "#10262d",
      "text-halo-color": dark ? "#101416" : "#fff",
      "text-halo-width": 2,
    },
  });
}
function data(m: GLMap, id: string, features: Feature[]) {
  const collection: FeatureCollection = { type: "FeatureCollection", features };
  m.getSource<GeoJSONSource>(id)?.setData(collection);
}
export default function TripMap(props: MapProps) {
  const { t, title, miles, local, number, ru } = useLocale();
  const { analysis, id, dark, points, picking, grid, layer, hour, opacity } =
    props;
  const container = useRef<HTMLDivElement>(null);
  const ref = useRef<GLMap | null>(null);
  const raster = useRef<ReturnType<typeof import("./map2d").mount2D> | null>(
    null,
  );
  const label = useRef(
    (c: Point) => miles(c.distance_miles) + " · " + title(c.final_risk),
  );
  label.current = (c) => {
    const values = [
      c.weather.wind_mph,
      c.weather.rain_in_per_hour,
      c.weather.snow_in_per_hour,
    ];
    const reason = ru
      ? c.reason_details
          ?.map(
            (d) =>
              [t("Wind"), t("Rain"), t("Snow")][d.factor] +
              " " +
              (d.sign ?? "") +
              " " +
              (d.boundary === undefined ? t("Unknown") : number(d.boundary)) +
              (d.load_limit
                ? " · > " + number(d.load_limit) + " " + t("lb")
                : ""),
          )
          .join(", ") || t("All factors below moderate thresholds")
      : c.reasons.join(", ");
    return [
      miles(c.distance_miles) + " · " + title(c.final_risk),
      t("ETA") + " " + local(c.eta_utc, c.timezone),
      values
        .map(
          (v, i) =>
            [t("Wind"), t("Rain"), t("Snow")][i] +
            " " +
            (v == null
              ? "—"
              : number(v, i ? 3 : 1) + " " + t(i ? "in/h" : "mph")),
        )
        .join(" · "),
      reason,
    ].join("\n");
  };
  useEffect(() => {
    raster.current?.update(props);
  });
  const field = useRef<ReturnType<typeof createField> | null>(null);
  useEffect(() => {
    const boundsRef = props.boundsRef;
    boundsRef.current = () => {
      const bounds = raster.current?.getBounds() ?? ref.current?.getBounds();
      return (
        bounds && {
          west: bounds.getWest(),
          south: bounds.getSouth(),
          east: bounds.getEast(),
          north: bounds.getNorth(),
        }
      );
    };
    return () => {
      boundsRef.current = null;
    };
  }, [props.boundsRef]);
  const current = useRef(props);
  current.current = props;
  const [ready, setReady] = useState(0);
  const [error, setError] = useState<Failure | null>(null);
  const [retry, setRetry] = useState(0);
  const last = useRef<ReturnType<typeof styleKey>>(styleKey(props));
  const waitingForStyle = useRef(true);
  const selected = useRef("");
  const fitted = useRef<Analysis | undefined>(undefined);
  useEffect(() => {
    const host = container.current!;
    let m: GLMap;
    let disposed = false;
    waitingForStyle.current = true;
    last.current = styleKey(current.current);
    let lost = false;
    let tileWarnings = 0;
    let version: ReturnType<typeof supportedContext> = null;
    function fail(kind: Failure, status?: number) {
      if (disposed) return;
      console.warn("[RouteCast map]", { kind, version, status });
      if (kind === "webgl") {
        import("./map2d")
          .then(({ mount2D }) => {
            if (disposed) return;
            raster.current = mount2D(host, current.current, (c) =>
              label.current(c),
            );
          })
          .catch(() => {
            if (!disposed) setError("webgl");
          });
        return () => {
          disposed = true;
          raster.current?.remove();
          raster.current = null;
        };
      }
      setError(kind);
    }
    try {
      version = supportedContext();
      if (!version) {
        return fail("webgl");
      }
      m = new maplibre.Map({
        container: host,
        style: style(last.current),
        center: [-98, 39],
        zoom: 3,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
      });
    } catch (cause) {
      // A constructor failure can leave a canvas without a Map handle.
      host.replaceChildren();
      host.classList.remove("maplibregl-map");
      return fail(
        !version || (cause instanceof Error && /webgl/i.test(cause.message))
          ? "webgl"
          : "init",
      );
    }
    ref.current = m;
    fit(m, current.current.analysis, false);
    const hover = new maplibre.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 12,
    });
    m.on("styleimagemissing", (e) => {
      if (e.id === "circle-11" && !m.hasImage(e.id)) {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 11;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#84919a";
        ctx.beginPath();
        ctx.arc(5, 5, 2, 0, Math.PI * 2);
        ctx.fill();
        m.addImage(e.id, ctx.getImageData(0, 0, 11, 11));
      }
    });
    m.on("style.load", () => {
      if (disposed || lost) return;
      waitingForStyle.current = false;
      try {
        // A restored style already contains our sources and layers.
        if (!m.getSource("stops"))
          setup(m, current.current.dark || current.current.satellite);
        setReady((v) => v + 1);
        setError(null);
      } catch {
        fail("style");
      }
    });
    m.on("webglcontextlost", () => {
      if (disposed) return;
      lost = true;
      ref.current = null;
      hover.remove();
      fail("context");
    });
    m.on("webglcontextrestored", () => {
      if (disposed) return;
      lost = false;
      ref.current = m;

      // MapLibre restores its style asynchronously, unless it was still loading.
      if (
        waitingForStyle.current ||
        last.current !== styleKey(current.current)
      ) {
        waitingForStyle.current = true;
        last.current = styleKey(current.current);
        m.setStyle(style(last.current), { diff: false });
      }
    });
    m.on("error", (e) => {
      if (disposed || lost) return;
      const status =
        "status" in e.error && typeof e.error.status === "number"
          ? e.error.status
          : undefined;
      if ("tile" in e) {
        if (!tileWarnings++)
          console.warn("[RouteCast map]", { kind: "tile", status });
        return;
      }
      if (!waitingForStyle.current || "sourceId" in e || "source" in e) {
        console.warn("[RouteCast map]", { kind: "resource", status });
        return;
      }
      fail(
        status === 0 || navigator.onLine === false ? "network" : "style",
        status,
      );
    });
    m.on("click", (e) => {
      if (lost || disposed) return;
      const p = current.current;
      if (p.picking) return p.onPick(e.lngLat.lat, e.lngLat.lng);
      if (!m.getLayer("points")) return;
      const { x, y } = e.point;
      const hits = m.queryRenderedFeatures(
        [
          [x - 8, y - 8],
          [x + 8, y + 8],
        ],
        { layers: ["points", "alt", "road"] },
      );
      const stop = hits.find((f) => f.layer.id === "points");
      hover.remove();
      if (stop) {
        const cp = p.analysis?.routes.find((r) => r.id === p.id)?.checkpoints[
          stop.properties.idx
        ];
        if (cp) p.onPoint(cp);
      } else if (hits.length) p.onSelect(hits[0].properties.route);
    });
    m.on("mousemove", (e) => {
      if (lost || disposed || !m.getLayer("points") || current.current.picking)
        return;
      const hit = m.queryRenderedFeatures(e.point, {
        layers: ["points", "alt", "road"],
      })[0];
      m.getCanvas().style.cursor = hit ? "pointer" : "";
      if (hit?.layer.id === "points")
        hover.setLngLat(e.lngLat).setText(hit.properties.tooltip).addTo(m);
      else hover.remove();
    });
    m.on("mouseout", () => hover.remove());
    return () => {
      disposed = true;
      ref.current = null;
      hover.remove();
      m.remove();
    };
  }, [retry]);
  useEffect(() => {
    props.onUnavailable(!!error);
  }, [error, props.onUnavailable]);

  useEffect(() => {
    if (last.current !== styleKey(props) && ref.current) {
      waitingForStyle.current = true;
      last.current = styleKey(props);
      ref.current?.setStyle(style(last.current), { diff: false });
    }
  }, [dark, props.satellite]);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    m.getCanvas().setAttribute("aria-label", t("Trip map"));
    m.getCanvas().style.cursor = picking ? "crosshair" : "";
    const entering = !!analysis && fitted.current !== analysis;
    if (fitted.current !== analysis) {
      fit(m, analysis);
      fitted.current = analysis;
    }
    if (!m.getSource("stops")) return;
    const routes = props.areaMode ? [] : analysis?.routes;
    const r = routes?.find((item) => item.id === id);
    data(
      m,
      "others",
      routes
        ?.filter((item) => item !== r)
        .map((item) => ({
          type: "Feature",
          geometry: item.geometry,
          properties: { route: item.id },
        })) || [],
    );
    const segments: Feature[] =
      r?.segments.map((s) => ({
        type: "Feature",
        geometry: s.geometry,
        properties: { route: id, color: palette[s.risk] },
      })) || [];
    const motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const reveal = entering && motion;
    const changing = motion && !entering && selected.current !== id && !!r;
    selected.current = id;
    if (changing) {
      m.setPaintProperty("road", "line-opacity-transition", { duration: 0 });
      m.setPaintProperty("road", "line-opacity", 0.58);
    } else m.setPaintProperty("road", "line-opacity", 1);
    if (!reveal) data(m, "selected", segments);
    else data(m, "selected", []);
    data(
      m,
      "stops",
      r?.checkpoints
        .map((c, i) => ({
          type: "Feature" as const,
          geometry: { type: "Point" as const, coordinates: c.coordinates },
          properties: {
            end: !i || i === r.checkpoints.length - 1,
            idx: i,
            label: i ? "B" : "A",
            tooltip: label.current(c),
            color: palette[c.final_risk],
          },
        }))
        .filter((c) => points || c.properties.end) || [],
    );
    let raf = 0;
    const start = performance.now();
    let lastStep = -1;
    function trace(now: number) {
      if (!m || m !== ref.current || !m.getSource("selected")) return;
      const step = Math.max(0, Math.min(24, Math.floor((now - start) / 26)));
      if (step !== lastStep) {
        lastStep = step;
        const pos = (step * segments.length) / 24;
        const visible = segments.slice(0, Math.floor(pos));
        const edge = segments[visible.length];
        if (edge?.geometry.type === "LineString") {
          const coords = edge.geometry.coordinates;
          const part = coords.slice(
            0,
            1 + Math.ceil((pos % 1) * (coords.length - 1)),
          );
          if (part.length > 1)
            visible.push({
              ...edge,
              geometry: { type: "LineString", coordinates: part },
            });
        }
        data(m, "selected", visible);
      }
      if (step < 24) raf = requestAnimationFrame(trace);
    }
    for (const prop of ["circle-opacity", "circle-stroke-opacity"] as const) {
      m.setPaintProperty("points", prop + "-transition", {
        duration: reveal ? 220 : 0,
      });
      m.setPaintProperty("points", prop, reveal ? 0 : 1);
    }
    if (changing) {
      const finish = setTimeout(() => {
        if (ref.current === m && m.getLayer("road")) {
          m.setPaintProperty("road", "line-opacity-transition", {
            duration: 170,
          });
          m.setPaintProperty("road", "line-opacity", 1);
        }
      }, 45);
      return () => clearTimeout(finish);
    }
    if (!reveal) return;
    raf = requestAnimationFrame(trace);
    const timer = setTimeout(() => {
      if (ref.current === m && m.getLayer("points")) {
        m.setPaintProperty("points", "circle-opacity", 1);
        m.setPaintProperty("points", "circle-stroke-opacity", 1);
      }
    }, 430);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [ready, analysis, id, points, picking, title, miles, props.areaMode]);
  useEffect(() => {
    const m = ref.current;
    if (!m || !m.getLayer("alt")) return;
    if (m.getLayer("grid")) m.removeLayer("grid");
    if (m.getSource("field")) m.removeSource("field");
    if (!grid || !grid.rules) return;
    const weather = createField(
      grid,
      () => {
        if (ref.current !== m) return;
        const source = m.getSource<maplibre.CanvasSource>("field");
        if (source) {
          source.play();
          source.pause();
        }
      },
      props.areaMode,
    );
    field.current = weather;
    props.clock.current = weather.render;
    m.addSource("field", {
      type: "canvas",
      canvas: weather.canvas,
      coordinates: weather.corners,
      animate: false,
    });
    m.addLayer(
      {
        id: "grid",
        type: "raster",
        source: "field",
        paint: {
          "raster-opacity": 0,
          "raster-fade-duration": 0,
          "raster-resampling": "linear",
          "raster-opacity-transition": {
            duration: matchMedia("(prefers-reduced-motion: reduce)").matches
              ? 0
              : 240,
          },
        },
      },
      "alt",
    );
    return () => {
      props.clock.current = null;
      field.current = null;
      weather.destroy();
    };
  }, [grid, ready, error, props.clock, props.areaMode]);
  useEffect(() => {
    const m = ref.current;
    if (!m?.getLayer("grid")) return;
    if (m.getPaintProperty("grid", "raster-opacity") !== opacity / 100)
      m.setPaintProperty("grid", "raster-opacity", opacity / 100);
    field.current?.update({ layer, hour, opacity, flow: layer === 1 });
  }, [ready, error, grid, layer, hour, opacity]);
  useEffect(() => {
    const m = ref.current;
    if (!m?.getLayer("road")) return;
    const weatherFocused = !!grid && opacity > 0 && layer !== 0;
    m.setPaintProperty("road", "line-width", weatherFocused ? 3.5 : 5);
    m.setPaintProperty("outline", "line-width", weatherFocused ? 6.5 : 9);
  }, [ready, grid, opacity, layer]);
  return (
    <>
      <div
        key={retry}
        className="absolute inset-0"
        ref={container}
        aria-label={t("Trip map")}
      />
      {error && (
        <div className="mapError surface" role="status" data-map-error={error}>
          <div>
            {t(messages[error])}
            <small>{t("You can still calculate and compare routes.")}</small>
          </div>
          <button
            onClick={() => {
              setError(null);
              setRetry((v) => v + 1);
            }}
          >
            {t("Retry")}
          </button>
        </div>
      )}
      <div className="tools" data-map-unavailable={!!error}>
        <button
          className="surface theme-control"
          aria-label={t(props.dark ? "Light theme" : "Dark theme")}
          onClick={props.onTheme}
        >
          {props.dark ? <Sun /> : <Moon />}
        </button>
        <button
          className="surface"
          aria-label={t("Satellite imagery")}
          title={t("Satellite imagery")}
          aria-pressed={props.satellite}
          onClick={props.onSatellite}
        >
          <Satellite />
        </button>
        <button
          className="surface"
          aria-label={t("Area forecast")}
          title={t("Area forecast")}
          aria-pressed={props.areaMode}
          onClick={props.onAreaMode}
        >
          <CloudSun />
        </button>
        {grid && !picking && (
          <button
            aria-label={t("Map layers")}
            className="surface"
            onClick={props.onControls}
          >
            <Layers />
          </button>
        )}
        <div className="surface">
          <button
            aria-label={t("Zoom in")}
            onClick={() => (raster.current ?? ref.current)?.zoomIn()}
          >
            <Plus />
          </button>
          <button
            aria-label={t("Zoom out")}
            onClick={() => (raster.current ?? ref.current)?.zoomOut()}
          >
            <Minus />
          </button>
        </div>
        <button
          aria-label={t("Fit routes")}
          hidden={props.areaMode}
          className="surface"
          onClick={() =>
            raster.current
              ? raster.current.fit()
              : ref.current && fit(ref.current, analysis)
          }
        >
          <Scan />
        </button>
      </div>
      {picking && (
        <button className="notice surface" onClick={() => props.onPick(NaN, 0)}>
          <MapPin />
          {t(
            picking === "origin"
              ? "Choose origin on map · Cancel"
              : "Choose destination on map · Cancel",
          )}
        </button>
      )}
    </>
  );
}
