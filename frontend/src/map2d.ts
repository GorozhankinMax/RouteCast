import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { MapProps } from "./Map";
import { satelliteTiles, satelliteMaxZoom } from "./basemap";
import { createField } from "./field";
import { palette, type Point } from "./model";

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
  });
  const imagery = L.tileLayer(satelliteTiles, {
    maxNativeZoom: satelliteMaxZoom,
    maxZoom: 19,
    className: "satellite-tiles",
  });
  function updateBasemap(satellite: boolean) {
    map.removeLayer(satellite ? tiles : imagery);
    (satellite ? imagery : tiles).addTo(map);
  }
  imagery.once("tileerror", () =>
    console.warn("[RouteCast map]", { kind: "tile", version: "2d satellite" }),
  );
  tiles.once("tileerror", () =>
    console.warn("[RouteCast map]", { kind: "tile", version: "2d" }),
  );

  const routes = L.layerGroup().addTo(map);
  let field: ReturnType<typeof createField> | undefined;
  function place() {
    if (!field) return;
    const [nw, , se] = field.corners;
    const a = map.latLngToLayerPoint([nw[1], nw[0]]),
      b = map.latLngToLayerPoint([se[1], se[0]]);
    L.DomUtil.setPosition(field.canvas, a);
    field.canvas.style.width = b.x - a.x + "px";
    field.canvas.style.height = b.y - a.y + "px";
  }
  map.on("zoom viewreset moveend", place);
  function release() {
    field?.destroy();
    field?.canvas.remove();
    field = undefined;
    initial.clock.current = null;
  }
  let props = initial;
  let previous: MapProps | undefined;
  const fit = () => {
    const { x, y } = map.getSize();
    const mobile = x <= 800;
    const a = props.analysis;
    const bounds = a
      ? L.geoJSON(a.routes.map((r) => r.geometry)).getBounds()
      : L.latLngBounds([25, -124.7], [49, -67]);
    const animate =
      !!a && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const move = animate ? map.flyToBounds.bind(map) : map.fitBounds.bind(map);
    move(bounds, {
      paddingTopLeft: mobile ? [24, 80] : [425, 88],
      paddingBottomRight: [
        mobile ? (a ? 64 : 27) : 90,
        Math.min(
          y * 0.57,
          mobile ? (a ? Math.min(365, y * 0.44) : 475) : a ? 170 : 55,
        ),
      ],
      maxZoom: 14,
      animate,
      duration: 0.64,
    });
  };
  map.on("click", ({ latlng }) => {
    if (props.picking) props.onPick(latlng.lat, latlng.lng);
  });
  const resize = new ResizeObserver(() => map.invalidateSize());
  resize.observe(host);
  const weatherFocus = (p: MapProps) =>
    !!p.grid && p.opacity > 0 && p.layer !== 0;
  function update(p: MapProps) {
    const old = previous;
    previous = props = p;
    if (!old || old.analysis !== p.analysis) fit();
    if (!old || old.satellite !== p.satellite) updateBasemap(p.satellite);
    host.style.cursor = p.picking ? "crosshair" : "";
    const newGrid = old?.grid !== p.grid;
    if (newGrid) {
      release();
      if (p.grid?.rules) {
        field = createField(p.grid, () => {}, p.areaMode);
        p.clock.current = field.render;
        map.getPanes().overlayPane.prepend(field.canvas);
        place();
      }
    }
    if (
      field &&
      (newGrid ||
        old?.layer !== p.layer ||
        old.hour !== p.hour ||
        old.opacity !== p.opacity)
    ) {
      field.canvas.style.opacity = String(p.opacity / 100);
      field.update({ ...p, flow: p.layer === 1 });
    }
    if (
      old &&
      old.analysis === p.analysis &&
      old.areaMode === p.areaMode &&
      old.id === p.id &&
      old.points === p.points &&
      old.dark === p.dark &&
      old.satellite === p.satellite &&
      weatherFocus(old) === weatherFocus(p) &&
      old.picking === p.picking
    )
      return;
    routes.clearLayers();
    if (p.areaMode) return;
    const current = p.analysis?.routes.find((r) => r.id === p.id);
    if (!current) return;
    const interactive = !p.picking;
    const edge = p.dark ? "#18252b" : "#fff";
    for (const r of p.analysis!.routes) {
      if (r === current) continue;
      L.geoJSON(r.geometry, {
        interactive,
        style: {
          weight: 4,
          color: p.dark || p.satellite ? "#9ca8b6" : "#677586",
          className: "alternative",
        },
      })
        .on("click", () => props.onSelect(r.id))
        .addTo(routes);
    }
    L.geoJSON(current.geometry, {
      interactive: false,
      style: { color: edge, weight: weatherFocus(p) ? 6.5 : 9 },
    }).addTo(routes);
    for (const s of current.segments)
      L.geoJSON(s.geometry, {
        interactive: false,
        style: { weight: weatherFocus(p) ? 3.5 : 5, color: palette[s.risk] },
      }).addTo(routes);
    if (
      !matchMedia("(prefers-reduced-motion: reduce)").matches &&
      old?.analysis !== p.analysis
    ) {
      const paths = host.querySelectorAll<SVGPathElement>(
        "path:not(.alternative)",
      );
      paths.forEach((path, i) => {
        const length = path.getTotalLength();
        path.animate(
          [
            { strokeDasharray: String(length), strokeDashoffset: length },
            { strokeDasharray: String(length), strokeDashoffset: 0 },
          ],
          {
            duration: i === 0 ? 550 : 140,
            delay: i === 0 ? 0 : (450 * i) / paths.length,
            fill: "backwards",
          },
        );
      });
    }
    if (
      old?.analysis === p.analysis &&
      old?.id !== p.id &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      host
        .querySelectorAll(".leaflet-overlay-pane path:not(.alternative)")
        .forEach((el) =>
          el.animate([{ opacity: 0.55 }, { opacity: 1 }], {
            duration: 190,
            easing: "ease-out",
          }),
        );
    }
    current.checkpoints.forEach((c, i) => {
      const end = !i || i === current.checkpoints.length - 1;
      if (!end && !p.points) return;
      const [lng, lat] = c.coordinates;
      const marker = L.circleMarker([lat, lng], {
        interactive,
        radius: end ? 7 : 4,
        color: edge,
        weight: 2.5,
        fillColor: palette[c.final_risk],
        fillOpacity: 1,
        className: "checkpoint",
      }).addTo(routes);
      if (end) {
        marker.bindTooltip(i ? "B" : "A", {
          permanent: true,
          direction: "top",
          offset: [0, -6],
          className: "endpoint",
        });
        marker.on("mouseover", () => {
          const el = document.createElement("span");
          el.textContent = tooltip(c);
          marker.setTooltipContent(el);
        });
        marker.on("mouseout", () => marker.setTooltipContent(i ? "B" : "A"));
      } else
        marker.bindTooltip(() => {
          const node = document.createElement("span");
          node.textContent = tooltip(c);
          return node;
        });
      if (
        old?.analysis !== p.analysis &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches
      )
        marker.getElement()?.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 180,
          delay: 480,
          fill: "backwards",
        });
      marker.on("click", () => props.onPoint(c));
    });
  }
  update(initial);
  return {
    update,
    fit,
    zoomIn: () => map.zoomIn(),
    getBounds: () => map.getBounds(),
    zoomOut: () => map.zoomOut(),
    remove() {
      release();
      resize.disconnect();
      map.remove();
    },
  };
}
