import { useLocale } from "./locale";
import { useEffect, useRef, useState } from "react";
import maplibre, { type GeoJSONSource, type Map as GLMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Plus, Minus, Scan, Layers, MapPin } from "lucide-react";
import { color, palette, type Analysis, type Grid, type Point } from "./model";
import type { Feature, FeatureCollection } from "geojson";

export type MapProps = {
  analysis?: Analysis;
  id: string;
  grid?: Grid;
  layer: number;
  hour: number;
  opacity: number;
  dark: boolean;
  points: boolean;
  picking: string;
  onPick: (lat: number, lon: number) => void;
  onSelect: (id: string) => void;
  onPoint: (p: Point) => void;
  onControls: () => void;
  onUnavailable: (value: boolean) => void;
};
const style = (dark: boolean) =>
  dark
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
  const bottom = mobile ? (a ? 210 : 90) : a ? 170 : 55;
  map.fitBounds(bounds, {
    padding: {
      left: mobile ? 24 : 425,
      right: mobile ? 27 : 90,
      top: mobile ? 80 : 88,
      bottom: Math.min(bottom, h * 0.47),
    },
    duration: animate ? 450 : 0,
    maxZoom: 14,
  });
}
function setup(m: GLMap, dark: boolean) {
  if (!dark && m.getLayer("water"))
    m.setPaintProperty("water", "fill-color", "#acd5e6");
  for (const id of ["cells", "others", "selected", "stops"])
    m.addSource(id, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
      tolerance: 0.15,
    });
  m.addLayer({
    id: "grid",
    type: "fill",
    source: "cells",
    paint: {
      "fill-color": ["coalesce", ["feature-state", "shade"], "#87949f"],
      "fill-opacity": 0,
      "fill-antialias": false,
    },
  });
  for (const [id, source, width, paint] of [
    ["alt", "others", 6, dark ? "#9ca8b6" : "#677586"],
    ["outline", "selected", 10, dark ? "#18252b" : "#ffffff"],
    ["road", "selected", 6, ""],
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
      "circle-radius": ["case", ["get", "end"], 8, 5],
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
  const { t, title, miles } = useLocale();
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
  label.current = (c) => miles(c.distance_miles) + " · " + title(c.final_risk);
  useEffect(() => {
    raster.current?.update(props);
  });
  const current = useRef(props);
  current.current = props;
  const [ready, setReady] = useState(0);
  const [error, setError] = useState<Failure | null>(null);
  const [retry, setRetry] = useState(0);
  const last = useRef(dark);
  const waitingForStyle = useRef(true);
  const fitted = useRef<Analysis | undefined>(undefined);
  useEffect(() => {
    const host = container.current!;
    let m: GLMap;
    let disposed = false;
    waitingForStyle.current = true;
    last.current = current.current.dark;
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
        style: style(current.current.dark),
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
        if (!m.getSource("stops")) setup(m, current.current.dark);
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
      if (waitingForStyle.current || last.current !== current.current.dark) {
        waitingForStyle.current = true;
        last.current = current.current.dark;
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
    if (last.current !== dark && ref.current) {
      waitingForStyle.current = true;
      last.current = dark;
      ref.current?.setStyle(style(dark), { diff: false });
    }
  }, [dark]);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    m.getCanvas().setAttribute("aria-label", t("Trip map"));
    m.getCanvas().style.cursor = picking ? "crosshair" : "";
    if (fitted.current !== analysis) {
      fit(m, analysis);
      fitted.current = analysis;
    }
    if (!m.getSource("stops")) return;
    const r = analysis?.routes.find((item) => item.id === id);
    data(
      m,
      "others",
      analysis?.routes
        .filter((item) => item !== r)
        .map((item) => ({
          type: "Feature",
          geometry: item.geometry,
          properties: { route: item.id },
        })) || [],
    );
    data(
      m,
      "selected",
      r?.segments.map((s) => ({
        type: "Feature",
        geometry: s.geometry,
        properties: { route: id, color: palette[s.risk] },
      })) || [],
    );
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
  }, [ready, analysis, id, points, picking, title, miles]);
  useEffect(() => {
    const m = ref.current;
    if (m?.getSource("cells"))
      data(
        m,
        "cells",
        grid?.cells.map((c) => ({
          type: "Feature",
          id: c.id,
          geometry: c.geometry,
          properties: {},
        })) || [],
      );
  }, [ready, grid]);
  useEffect(() => {
    const m = ref.current;
    if (!m?.getSource("cells")) return;
    grid?.cells.forEach((c) =>
      m.setFeatureState(
        { source: "cells", id: c.id },
        { shade: color(c.frames[hour][layer], layer) },
      ),
    );
  }, [ready, grid, hour, layer]);
  useEffect(() => {
    const m = ref.current;
    if (m?.getLayer("grid"))
      m.setPaintProperty("grid", "fill-opacity", opacity / 100);
  }, [ready, opacity]);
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
      <div className="tools" hidden={!!error}>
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
