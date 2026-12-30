import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { MapProps } from "./Map";
import { color, palette, type Point } from "./model";

export function mount2D(
  host: HTMLElement,
  initial: MapProps,
  tooltip: (c: Point) => string,
) {
  const map = L.map(host, {
    zoomControl: false,
    attributionControl: false,
    zoomSnap: 0.1,
    maxZoom: 19,
    renderer: L.svg({ padding: 0.3 }),
  });
  const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    keepBuffer: 1,
    updateWhenIdle: true,
  }).addTo(map);
  tiles.once("tileerror", () =>
    console.warn("[RouteCast map]", { kind: "tile", version: "2d" }),
  );
  const weather = L.layerGroup().addTo(map);
  const routes = L.layerGroup().addTo(map);
  let cells: L.GeoJSON[] = [];
  let props = initial;
  let previous: MapProps | undefined;
  const fit = () => {
    const { x, y } = map.getSize();
    const mobile = x <= 800;
    const a = props.analysis;
    const bounds = a
      ? L.geoJSON(a.routes.map((r) => r.geometry)).getBounds()
      : L.latLngBounds([25, -124.7], [49, -67]);
    map.fitBounds(bounds, {
      paddingTopLeft: mobile ? [24, 80] : [425, 88],
      paddingBottomRight: [
        mobile ? 27 : 90,
        Math.min(y * 0.47, mobile ? (a ? 210 : 90) : a ? 170 : 55),
      ],
      maxZoom: 14,
      animate: false,
    });
  };
  map.on("click", ({ latlng }) => {
    if (props.picking) props.onPick(latlng.lat, latlng.lng);
  });
  const resize = new ResizeObserver(() => map.invalidateSize());
  resize.observe(host);
  function update(p: MapProps) {
    const old = previous;
    previous = props = p;
    if (!old || old.analysis !== p.analysis) fit();
    host.style.cursor = p.picking ? "crosshair" : "";
    const newGrid = old?.grid !== p.grid;
    if (newGrid) {
      weather.clearLayers();
      cells =
        p.grid?.cells.map((c) =>
          L.geoJSON(c.geometry, {
            interactive: false,
            style: { stroke: false, className: "weather-cell" },
          })
            .addTo(weather)
            .bringToBack(),
        ) ?? [];
    }
    if (
      newGrid ||
      old?.layer !== p.layer ||
      old?.hour !== p.hour ||
      old?.opacity !== p.opacity
    ) {
      p.grid?.cells.forEach((c, i) =>
        cells[i].setStyle({
          fillColor: color(c.frames[p.hour][p.layer], p.layer),
          fillOpacity: p.opacity / 100,
        }),
      );
    }
    if (
      old &&
      old.analysis === p.analysis &&
      old.id === p.id &&
      old.points === p.points &&
      old.dark === p.dark &&
      old.picking === p.picking
    )
      return;
    routes.clearLayers();
    const current = p.analysis?.routes.find((r) => r.id === p.id);
    if (!current) return;
    const interactive = !p.picking;
    const edge = p.dark ? "#18252b" : "#fff";
    for (const r of p.analysis!.routes) {
      if (r === current) continue;
      L.geoJSON(r.geometry, {
        interactive,
        style: {
          weight: 6,
          color: p.dark ? "#9ca8b6" : "#677586",
          className: "alternative",
        },
      })
        .on("click", () => props.onSelect(r.id))
        .addTo(routes);
    }
    L.geoJSON(current.geometry, {
      interactive: false,
      style: { color: edge, weight: 10 },
    }).addTo(routes);
    for (const s of current.segments)
      L.geoJSON(s.geometry, {
        interactive: false,
        style: { weight: 6, color: palette[s.risk] },
      }).addTo(routes);
    current.checkpoints.forEach((c, i) => {
      const end = !i || i === current.checkpoints.length - 1;
      if (!end && !p.points) return;
      const [lng, lat] = c.coordinates;
      const marker = L.circleMarker([lat, lng], {
        interactive,
        radius: end ? 8 : 5,
        color: edge,
        weight: 2.5,
        fillColor: palette[c.final_risk],
        fillOpacity: 1,
        className: "checkpoint",
      }).addTo(routes);
      if (end)
        marker.bindTooltip(i ? "B" : "A", {
          permanent: true,
          direction: "top",
          offset: [0, -6],
          className: "endpoint",
        });
      else marker.bindTooltip(() => tooltip(c));
      marker.on("click", () => props.onPoint(c));
    });
  }
  update(initial);
  return {
    update,
    fit,
    zoomIn: () => map.zoomIn(),
    zoomOut: () => map.zoomOut(),
    remove() {
      resize.disconnect();
      map.remove();
    },
  };
}
