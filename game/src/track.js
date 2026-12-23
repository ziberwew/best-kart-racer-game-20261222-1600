// track.js — turns a layout from config.js into a sampled closed ribbon:
// centreline samples with tangents, normals, curvature and a smoothed racing
// line, plus the shortcut chord, item-box rows and boost pads. Also answers
// "where am I on the lap, and am I on the road?" for any kart.

const SAMPLES_PER_SEGMENT = 64;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return {
    x: 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    y: 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  };
}

export function buildTrack(def) {
  const scale = def.scale || 1;
  const pts = def.points.map(([x, y]) => [x * scale, y * scale]);
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SEGMENT; j++) raw.push(catmullRom(p0, p1, p2, p3, j / SAMPLES_PER_SEGMENT));
  }
  const count = raw.length;
  const samples = [];
  let length = 0;
  for (let i = 0; i < count; i++) {
    const a = raw[i], b = raw[(i + 1) % count];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    samples.push({ x: a.x, y: a.y, s: length, segLen });
    length += segLen;
  }
  for (let i = 0; i < count; i++) {
    const prev = samples[(i - 1 + count) % count];
    const next = samples[(i + 1) % count];
    const cur = samples[i];
    let tx = next.x - prev.x, ty = next.y - prev.y;
    const m = Math.hypot(tx, ty) || 1;
    tx /= m; ty /= m;
    cur.tx = tx; cur.ty = ty;
    cur.nx = -ty; cur.ny = tx;              // left normal
    cur.halfWidth = def.halfWidth;
  }
  // Signed curvature from heading change, then a smoothed racing-line offset:
  // hug the inside of the bend that is coming, not the one you are in.
  for (let i = 0; i < count; i++) {
    const a = samples[i], b = samples[(i + 6) % count];
    const cross = a.tx * b.ty - a.ty * b.tx;
    const dot = a.tx * b.tx + a.ty * b.ty;
    a.curvature = Math.atan2(cross, dot) / Math.max(1, b.s - a.s + (b.s < a.s ? length : 0));
  }
  for (let i = 0; i < count; i++) {
    let sum = 0, wsum = 0;
    for (let k = 0; k < 46; k++) {
      const w = 1 - k / 46;
      sum += samples[(i + k) % count].curvature * w;
      wsum += w;
    }
    const ahead = sum / wsum;
    const limit = def.halfWidth - 44;
    samples[i].racingLat = clamp(ahead * 40000, -limit, limit);
    samples[i].curveAhead = ahead;
  }

  const track = {
    def, samples, length, count,
    bounds: boundsOf(samples, 340),
    shortcut: null, itemBoxes: [], boostPads: [],
  };
  track.shortcut = buildShortcut(track, def);
  track.itemBoxes = buildItemBoxes(track, def);
  track.boostPads = def.boostPads.map((pad) => {
    const p = pointAt(track, pad.at * length, pad.lat * def.halfWidth);
    return { ...p, s: pad.at * length, lat: pad.lat * def.halfWidth, angle: Math.atan2(p.ty, p.tx) };
  });
  return track;
}

function boundsOf(samples, pad) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of samples) {
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
    minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
  }
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

// The shortcut is a straight-ish chord between two centreline points, bowed
// slightly toward the inside. Riding it is legal road, just narrower.
function buildShortcut(track, def) {
  const a = pointAt(track, def.shortcut.from * track.length, 0);
  const b = pointAt(track, def.shortcut.to * track.length, 0);
  const midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2;
  const pts = [];
  const steps = 26;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const bow = Math.sin(t * Math.PI) * 26;
    const dx = b.x - a.x, dy = b.y - a.y;
    const m = Math.hypot(dx, dy) || 1;
    pts.push({
      x: a.x + dx * t + (-dy / m) * bow * 0.4 + (midX - (a.x + dx * t)) * 0.06,
      y: a.y + dy * t + (dx / m) * bow * 0.4 + (midY - (a.y + dy * t)) * 0.06,
    });
  }
  return { pts, halfWidth: def.shortcut.halfWidth, label: def.shortcut.label,
           fromS: def.shortcut.from * track.length, toS: def.shortcut.to * track.length };
}

function buildItemBoxes(track, def) {
  const boxes = [];
  for (const frac of def.itemRows) {
    for (const latFrac of [-0.48, 0, 0.48]) {
      const s = frac * track.length;
      const p = pointAt(track, s, latFrac * def.halfWidth);
      boxes.push({ x: p.x, y: p.y, s, lat: latFrac * def.halfWidth, active: true, respawn: 0, spin: Math.random() * 6 });
    }
  }
  return boxes;
}

// Position (and heading frame) at arc length s, offset laterally by lat.
export function pointAt(track, s, lat = 0) {
  const L = track.length;
  const wrapped = ((s % L) + L) % L;
  const samples = track.samples;
  let lo = 0, hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= wrapped) lo = mid; else hi = mid - 1;
  }
  const a = samples[lo];
  const b = samples[(lo + 1) % samples.length];
  const t = a.segLen > 0 ? clamp((wrapped - a.s) / a.segLen, 0, 1) : 0;
  const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
  return {
    x: x + a.nx * lat, y: y + a.ny * lat,
    tx: a.tx, ty: a.ty, nx: a.nx, ny: a.ny,
    angle: Math.atan2(a.ty, a.tx), index: lo,
    curvature: a.curvature, curveAhead: a.curveAhead, racingLat: a.racingLat,
  };
}

// Nearest centreline sample to (x, y). Searches a window around the hint
// index first (karts move continuously), falling back to a full scan.
export function nearestSample(track, x, y, hint = -1) {
  const samples = track.samples, count = track.count;
  let best = -1, bestD2 = Infinity;
  const scan = (from, to) => {
    for (let k = from; k <= to; k++) {
      const i = ((k % count) + count) % count;
      const dx = x - samples[i].x, dy = y - samples[i].y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) { bestD2 = d2; best = i; }
    }
  };
  if (hint >= 0) {
    scan(hint - 60, hint + 60);
    if (bestD2 > 420 * 420) { best = -1; bestD2 = Infinity; scan(0, count - 1); }
  } else scan(0, count - 1);
  return best;
}

function distanceToPolyline(pts, x, y) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1;
    const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / len2, 0, 1);
    const px = a.x + dx * t, py = a.y + dy * t;
    best = Math.min(best, Math.hypot(x - px, y - py));
  }
  return best;
}

// Full surface answer for a kart: lap arc length, lateral offset, road state.
export function surfaceAt(track, x, y, hint = -1) {
  const idx = nearestSample(track, x, y, hint);
  const sm = track.samples[idx];
  const dx = x - sm.x, dy = y - sm.y;
  const lat = dx * sm.nx + dy * sm.ny;
  const along = dx * sm.tx + dy * sm.ty;
  const s = ((sm.s + along) % track.length + track.length) % track.length;
  const onMainRoad = Math.abs(lat) <= sm.halfWidth;
  const shortcutDist = distanceToPolyline(track.shortcut.pts, x, y);
  const onShortcut = shortcutDist <= track.shortcut.halfWidth;
  return {
    index: idx, s, lat, onRoad: onMainRoad || onShortcut,
    onShortcut: onShortcut && !onMainRoad,
    kerb: Math.abs(lat) > sm.halfWidth - 13 && Math.abs(lat) <= sm.halfWidth + 6,
    curvature: sm.curvature, curveAhead: sm.curveAhead, racingLat: sm.racingLat,
  };
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function angleDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
