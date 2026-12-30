import { type Grid, scales, stops, forecastHalfWidthMiles } from "./model";

type XY = [number, number];
const rad = Math.PI / 180;
const mercator = (lat: number) => Math.asinh(Math.tan(lat * rad)) / rad;
const latitude = (y: number) => Math.atan(Math.sinh(y * rad)) / rad;
const rgb = scales.map((row) => row.map((hex) => parseInt(hex.slice(1), 16)));
const clamp = (v: number) => Math.min(1, Math.max(0, v));

// Exact and upper-side levels come from Django, including load escalations.
export function classify(v: number, steps: Grid["rules"][number]) {
  if (!Number.isFinite(v)) return NaN;
  let level = 0;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    if (v < step[0]) break;
    level = v === step[0] ? step[1] : step[2];
  }
  return level;
}
export function risk(w: number, r: number, s: number, rules: Grid["rules"]) {
  const a = classify(w, rules[0]),
    b = classify(r, rules[1]),
    c = classify(s, rules[2]);
  return a === 4 || b === 4 || c === 4 ? 4 : Math.max(a, b, c);
}
export function mix(a: number, b: number, t: number) {
  return t === 0 ? a : t === 1 ? b : a + (b - a) * t;
}
function blend(a: number, b: number, f: number) {
  return (
    (Math.round(mix(a >> 16, b >> 16, f)) << 16) |
    (Math.round(mix((a >> 8) & 255, (b >> 8) & 255, f)) << 8) |
    Math.round(mix(a & 255, b & 255, f))
  );
}

// Keep No Travel and missing data explicit. For known, traversable values,
// interpolate pigment using distance to the physical boundaries.
function hazardColor(w: number, r: number, s: number, rules: Grid["rules"]) {
  const level = risk(w, r, s, rules);
  const colors = rgb[0];
  if (!Number.isFinite(level)) return colors[5];
  if (level === 4) return colors[4];

  let severity = 0;
  for (let factor = 0; factor < rules.length; factor++) {
    const value = factor === 0 ? w : factor === 1 ? r : s;
    const steps = rules[factor];
    let score = 0;
    for (let i = 0; i < steps.length; i++) {
      const [boundary, , above] = steps[i];
      const lower = steps[i - 1]?.[0] ?? 0;
      const upper = steps[i + 1]?.[0] ?? boundary + (boundary - lower);
      const width = Math.min(boundary - lower, upper - boundary) * 0.32;
      const next = Math.min(above, 3);
      if (value < boundary - width) break;
      if (value < boundary + width) {
        score = mix(
          score,
          next,
          smoothstep((value - boundary + width) / (2 * width)),
        );
        break;
      }
      score = next;
    }
    severity = Math.max(severity, score);
  }
  const band = Math.floor(severity);
  return blend(colors[band], colors[Math.min(3, band + 1)], severity - band);
}

function smoothstep(fraction: number) {
  return fraction * fraction * (3 - 2 * fraction);
}

// Two distance sweeps give the feather a rounded contour, including at creases.
function distanceToEdge(
  mask: Uint8ClampedArray,
  width: number,
  height: number,
) {
  const distance = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (mask[p * 4 + 3] < 128) continue;
      distance[p] = Math.min(
        distance[p - 1] + 1,
        distance[p - width] + 1,
        distance[p - width - 1] + Math.SQRT2,
        distance[p - width + 1] + Math.SQRT2,
      );
    }
  for (let y = height - 2; y > 0; y--)
    for (let x = width - 2; x > 0; x--) {
      const p = y * width + x;
      distance[p] = Math.min(
        distance[p],
        distance[p + 1] + 1,
        distance[p + width] + 1,
        distance[p + width + 1] + Math.SQRT2,
        distance[p + width - 1] + Math.SQRT2,
      );
    }
  return distance;
}

function shade(value: number, layer: number) {
  if (!Number.isFinite(value)) return rgb[0][5];
  const row = rgb[layer];

  let lo = 0;
  for (let i = 0; i < 4; i++) {
    const hi = stops[layer][i];
    if (value < hi) {
      const f = (value - lo) / (hi - lo),
        a = row[i],
        b = row[i + 1];
      return blend(a, b, f);
    }
    lo = hi;
  }
  return row[4];
}

export type FieldState = {
  layer: number;
  hour: number;
  opacity: number;
  flow: boolean;
};
export function createField(grid: Grid, refresh: () => void, areaMode = false) {
  const { cells } = grid;
  const rings = cells.flatMap((c) =>
    c.geometry.type === "Polygon"
      ? c.geometry.coordinates
      : c.geometry.type === "MultiPolygon"
        ? c.geometry.coordinates.flat()
        : [],
  );
  let west = Infinity,
    east = -Infinity,
    north = -Infinity,
    south = Infinity;
  for (const ring of rings)
    for (const [lon, lat] of ring) {
      west = Math.min(west, lon);
      east = Math.max(east, lon);
      north = Math.max(north, mercator(lat));
      south = Math.min(south, mercator(lat));
    }
  const corners: [XY, XY, XY, XY] = [
    [west, latitude(north)],
    [east, latitude(north)],
    [east, latitude(south)],
    [west, latitude(south)],
  ];
  const span = Math.max(east - west, north - south);
  const compact = innerWidth < 800 || navigator.hardwareConcurrency <= 4;
  const scale =
    Math.min(compact ? 320 : 464, Math.max(260, innerWidth * 0.38)) / span;
  const width = Math.ceil((east - west) * scale),
    height = Math.ceil((north - south) * scale),
    size = width * height;
  const project = ([x, y]: number[]): XY => [
    ((x - west) * width) / (east - west),
    ((north - mercator(y)) * height) / (north - south),
  ];
  function surface() {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    return c;
  }
  const canvas = surface(),
    base = surface(),
    ctx = canvas.getContext("2d")!,
    paint = base.getContext("2d")!;
  canvas.className = "forecast-field";
  // Rasterize the clipped footprint once. Blur only its alpha, inside the mask.
  const mask = new Path2D();
  for (const ring of rings) {
    ring.forEach((p, i) => {
      const [x, y] = project(p);
      if (i) mask.lineTo(x, y);
      else mask.moveTo(x, y);
    });
    mask.closePath();
  }
  ctx.fill(mask);
  const valid = ctx.getImageData(0, 0, width, height).data;
  const distance = distanceToEdge(valid, width, height);
  const image = paint.createImageData(width, height),
    pixels = image.data;
  const samples = cells.map((c) => project(c.coordinates));
  const radius =
    (grid.resolution_miles /
      69 /
      Math.cos(latitude((north + south) / 2) * rad)) *
    scale;
  const reach = Math.max(3, radius * 2.55);
  // The forecast footprint stays 25 miles either side of a route. On longer
  // trips the sample grid gets coarser, so tying the fade to sample spacing
  // alone would dim the entire corridor into a glow around the road.
  const halfWidth = (radius * forecastHalfWidthMiles) / grid.resolution_miles;
  const feather = Math.max(1, Math.min(12, halfWidth * 0.4, radius * 0.8));
  const core: number[] = [];
  const indices: number[] = [],
    weights: number[] = [],
    offsets = [0],
    inside: number[] = [];
  // Compact support modified Shepard interpolation. Cache the spatial stencil.
  const buckets = new Map<number, number[]>();
  samples.forEach(([x, y], i) => {
    for (let j = Math.floor(y / reach) - 1; j <= Math.floor(y / reach) + 1; j++)
      for (
        let k = Math.floor(x / reach) - 1;
        k <= Math.floor(x / reach) + 1;
        k++
      ) {
        const key = j * 1024 + k;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key)!.push(i);
      }
  });
  for (let p = 0; p < size; p++) {
    if (!valid[p * 4 + 3]) continue;
    const x = (p % width) + 0.5,
      y = Math.floor(p / width) + 0.5;
    const candidates =
      buckets.get(Math.floor(y / reach) * 1024 + Math.floor(x / reach)) || [];
    let nearest = Infinity,
      first = indices.length,
      nearestIndex = first;
    for (const i of candidates) {
      const dx = samples[i][0] - x,
        dy = samples[i][1] - y,
        d = dx * dx + dy * dy;
      if (d >= reach * reach) continue;
      if (d < nearest) {
        nearest = d;
        nearestIndex = indices.length;
      }
      indices.push(i);
      weights.push((1 - d / (reach * reach)) ** 3 / (d + (radius * 0.22) ** 2));
    }
    if (indices.length === first) continue;
    // Nearest missing sample masks a hole. Never fill it from adjacent data.
    for (const list of [indices, weights])
      [list[first], list[nearestIndex]] = [list[nearestIndex], list[first]];
    core.push(nearest < Math.max(1, radius * 0.14) ** 2 ? indices[first] : -1);
    inside.push(p);
    offsets.push(indices.length);
    pixels[4 * p + 3] =
      valid[4 * p + 3] *
      (areaMode ? 1 : smoothstep(clamp(distance[p] / feather)));
  }
  // The trip geometry stays fixed. Pack source samples once so the hot
  // loop never traverses JSON or allocates per pixel during playback.
  const source = grid.timestamps.map((_, hour) => {
    const data = new Float64Array(cells.length * 5);
    for (let i = 0; i < cells.length; i++) {
      const values = cells[i].frames[hour];
      for (let k = 0; k < 5; k++) data[i * 5 + k] = values[1 + k] ?? NaN;
    }
    return data;
  });
  const neighbor = Uint16Array.from(indices, (i) => 5 * i);
  const kernel = Float32Array.from(weights);
  indices.length = weights.length = 0;
  const cache = new Map<number, Float64Array>();
  function frame(h: number) {
    const hit = cache.get(h);
    if (hit) {
      cache.delete(h);
      cache.set(h, hit);
      return hit;
    }
    const oldest = cache.keys().next().value;
    const recycle = oldest !== undefined && cache.size >= 3;
    const out = recycle
      ? cache.get(oldest)!
      : new Float64Array(inside.length * 5);
    if (recycle) cache.delete(oldest);
    const input = source[h];
    for (let j = 0; j < inside.length; j++) {
      const start = offsets[j],
        end = offsets[j + 1],
        center = neighbor[start];
      const protect = core[j] >= 0 && cells[core[j]].frames[h][0] === 4;
      for (let k = 0; k < 5; k++) {
        const v = input[center + k];
        let value = v;
        if (Number.isFinite(v) && !(protect && k < 3)) {
          let sum = 0,
            total = kernel[start];
          for (let index = start + 1; index < end; index++) {
            const n = input[neighbor[index] + k];
            if (Number.isFinite(n)) {
              sum += (n - v) * kernel[index];
              total += kernel[index];
            }
          }
          value += sum / total;
        }
        out[j * 5 + k] = value;
      }
    }
    cache.set(h, out);
    return out;
  }
  const lookup = new Int32Array(size).fill(-1);
  inside.forEach((p, i) => (lookup[p] = i * 5));
  let state: FieldState = { hour: 0, layer: 0, opacity: 0, flow: false };
  let a: Float64Array,
    b: Float64Array,
    t = 0;
  function render(hour: number) {
    if (!state.opacity || document.hidden) return;
    const h = Math.floor(hour);
    a = frame(h);
    b = hour === h ? a : frame(h + 1);
    t = hour - h;
    const l = state.layer;
    for (let i = 0; i < inside.length; i++) {
      const j = i * 5,
        p = inside[i] * 4;
      const value = l ? mix(a[j + l - 1], b[j + l - 1], t) : NaN;
      const c = l
        ? shade(value, l)
        : hazardColor(
            mix(a[j], b[j], t),
            mix(a[j + 1], b[j + 1], t),
            mix(a[j + 2], b[j + 2], t),
            grid.rules,
          );

      pixels[p] = c >> 16;
      pixels[p + 1] = (c >> 8) & 255;
      pixels[p + 2] = c & 255;
      if (areaMode)
        pixels[p + 3] =
          l >= 2 && Number.isFinite(value)
            ? 255 * Math.sqrt(clamp(value / stops[l][0]))
            : 255;
    }
    paint.putImageData(image, 0, 0);
    if (!raf) draw(0);
  }
  const particles = Array.from(
    { length: Math.min(compact ? 100 : 340, Math.ceil(inside.length / 125)) },
    () => ({ x: 0, y: 0, age: 0 }),
  );
  let raf = 0,
    last = 0,
    limit = particles.length;
  function draw(dt: number) {
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(base, 0, 0);
    if (dt) {
      ctx.beginPath();
      for (let i = 0; i < limit; i++) {
        const p = particles[i];
        if (p.age <= 0) {
          const pos = inside[Math.floor(Math.random() * inside.length)];
          p.x = pos % width;
          p.y = Math.floor(pos / width);
          p.age = 0.35 + Math.random() * 1.7;
        }
        const idx = lookup[Math.floor(p.y) * width + Math.floor(p.x)];
        const u = mix(a[idx + 3], b[idx + 3], t),
          v = mix(a[idx + 4], b[idx + 4], t);
        if (idx < 0 || !Number.isFinite(u + v)) {
          p.age = 0;
          continue;
        }
        const x = p.x + u * 0.44,
          y = p.y - v * 0.44;
        if (
          x < 0 ||
          x >= width ||
          y < 0 ||
          y >= height ||
          lookup[Math.floor(y) * width + Math.floor(x)] < 0
        ) {
          p.age = 0;
          continue;
        }
        const end = lookup[Math.floor(y) * width + Math.floor(x)];
        if (!Number.isFinite(mix(a[end + 3], b[end + 3], t))) {
          p.age = 0;
          continue;
        }
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(x, y);
        p.x += u * dt * 0.22;
        p.y -= v * dt * 0.22;
        p.age -= dt * 0.22;
      }
      ctx.lineWidth = 1.15;
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(255,255,255,.92)";
      ctx.stroke();
    }
    refresh();
  }
  function tick(now: number) {
    const delta = now - last;
    if (delta >= (compact ? 30 : 15)) {
      if (delta > 65 && last)
        limit = Math.min(
          particles.length,
          Math.max(12, Math.floor(limit * 0.8)),
        );
      draw(Math.min(delta, 55) / 220);
      last = now;
    }
    raf = requestAnimationFrame(tick);
  }
  function resume() {
    cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
    if (document.hidden || !state.opacity) return;
    render(state.hour);
    if (
      state.flow &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches &&
      state.layer === 1 &&
      cells.some((c) => c.frames[state.hour][4] != null)
    )
      raf = requestAnimationFrame(tick);
  }
  document.addEventListener("visibilitychange", resume);
  return {
    canvas,
    corners,
    update(s: FieldState) {
      state = s;
      resume();
    },
    render,
    destroy() {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", resume);
      cache.clear();
    },
  };
}
