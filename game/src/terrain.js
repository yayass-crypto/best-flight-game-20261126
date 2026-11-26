// terrain.js — the Dieng highlands as one analytic height function, so physics,
// rendering and screenshots all agree about the ground. Terraced hillsides,
// a flat dirt strip in the valley, and the Sindoro / Sumbing volcano cones.

import { WORLD, PALETTE } from './config.js';
import { hash2, smoothstep, lerp, clamp } from './random.js';

const SEED = 20261126;

// ---- value noise: smooth hills from a hashed grid ----
function noise2(x, z) {
  const s = 0.004; // ~250 m wavelength
  const gx = Math.floor(x * s);
  const gz = Math.floor(z * s);
  const fx = x * s - gx;
  const fz = z * s - gz;
  const a = hash2(gx, gz, SEED);
  const b = hash2(gx + 1, gz, SEED);
  const c = hash2(gx, gz + 1, SEED);
  const d = hash2(gx + 1, gz + 1, SEED);
  const u = smoothstep(fx);
  const v = smoothstep(fz);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

function ridgeNoise(x, z) {
  // Sharper ridges the plane must avoid: a second, stretched noise field.
  const s = 0.0016;
  const gx = Math.floor(x * s);
  const gz = Math.floor(z * s);
  const fx = x * s - gx;
  const fz = z * s - gz;
  const a = hash2(gx, gz, SEED + 7);
  const b = hash2(gx + 1, gz, SEED + 7);
  const c = hash2(gx, gz + 1, SEED + 7);
  const d = hash2(gx + 1, gz + 1, SEED + 7);
  const u = smoothstep(fx);
  const v = smoothstep(fz);
  const n = lerp(lerp(a, b, u), lerp(c, d, u), v);
  return 1 - Math.abs(n * 2 - 1); // ridged: 0 in valleys, 1 on crests
}

// Distance from a point to the runway centreline segment (along x).
function runwayDistance(x, z) {
  const r = WORLD.runway;
  const dx = Math.max(Math.abs(x - r.x) - r.length / 2, 0);
  const dz = Math.abs(z - r.z);
  return Math.hypot(dx, dz);
}

export function isOnRunway(x, z) {
  const r = WORLD.runway;
  return Math.abs(x - r.x) <= r.length / 2 + 4 && Math.abs(z - r.z) <= r.width / 2 + 4;
}

// Raw (unterraced) height at a point.
function baseHeight(x, z) {
  // Rolling highland base, rising toward the north volcanoes.
  let h = 120;
  h += (noise2(x, z) - 0.5) * 220;
  h += (noise2(x * 2.3 + 900, z * 2.3 - 400) - 0.5) * 90;
  h += (noise2(x * 5.1 + 300, z * 5.1 - 700) - 0.5) * 26; // small undulation
  h += ridgeNoise(x, z) * 150;
  // The land climbs toward the volcanoes in the north (-z).
  h += smoothstep((-z - 1200) / 1800) * 260;
  // Volcano cones.
  for (const v of WORLD.volcanoes) {
    const d = Math.hypot(x - v.x, z - v.z) / v.radius;
    if (d < 1) {
      const cone = Math.pow(Math.max(0, 1 - d), 1.6);
      h += cone * v.height;
    }
  }
  return h;
}

// Terracing: on hillsides the height is stepped into flat paddy shelves.
function terracedHeight(x, z, raw) {
  const step = 7; // metres per terrace shelf
  // Terraces live where the slope is moderate and the land is not too high.
  const slope = Math.abs(baseHeight(x + 12, z) - baseHeight(x - 12, z)) / 24
    + Math.abs(baseHeight(x, z + 12) - baseHeight(x, z - 12)) / 24;
  const terraceZone = smoothstep((slope - 0.25) / 0.35) * (1 - smoothstep((raw - 420) / 120));
  const shelf = Math.floor(raw / step) * step;
  const within = (raw - shelf) / step; // 0..1 across the shelf
  const stepped = shelf + within * 1.2; // nearly flat shelf, small lip
  return lerp(raw, stepped, terraceZone * 0.85);
}

export function heightAt(x, z) {
  // Valley floor: flatten everything near the dirt strip.
  const d = runwayDistance(x, z);
  const flat = 1 - smoothstep((d - 30) / 160);
  const raw = baseHeight(x, z);
  const t = terracedHeight(x, z, raw);
  return lerp(t, WORLD.runway.elevation, flat);
}

// How "terraced" a point is (0..1): used for colour bands and spray targets.
export function terraceFactor(x, z) {
  const raw = baseHeight(x, z);
  const slope = Math.abs(baseHeight(x + 12, z) - baseHeight(x - 12, z)) / 24
    + Math.abs(baseHeight(x, z + 12) - baseHeight(x, z - 12)) / 24;
  return smoothstep((slope - 0.25) / 0.35) * (1 - smoothstep((raw - 420) / 120));
}

// ---- colours ----
function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mixRgb(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
function rgbStr(c, alpha = 1) {
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${alpha})`;
}

const C = {
  terraceLight: hexToRgb(PALETTE.terraceLight),
  terraceMid: hexToRgb(PALETTE.terraceMid),
  terraceDark: hexToRgb(PALETTE.terraceDark),
  terraceWet: hexToRgb(PALETTE.terraceWet),
  dirt: hexToRgb(PALETTE.fieldDirt),
  runway: hexToRgb(PALETTE.runwayDirt),
  forest: hexToRgb(PALETTE.forest),
  rock: hexToRgb(PALETTE.rock),
  snow: hexToRgb(PALETTE.snow),
  haze: hexToRgb(PALETTE.haze),
};

// Ground colour at a point, with terrace banding, slope shading and dawn haze.
export function groundColor(x, z, h, dist, sunDir) {
  const raw = baseHeight(x, z);
  const tf = terraceFactor(x, z);
  let col;
  if (isOnRunway(x, z)) {
    col = C.runway;
  } else if (raw > 700) {
    // Volcano flanks: rock, then snow near the summit.
    col = mixRgb(C.rock, C.snow, smoothstep((raw - 720) / 180));
  } else if (tf > 0.35) {
    // Terrace bands: strong light/dark alternation by shelf index, wet at the lip.
    const shelf = Math.floor(raw / 7);
    const band = shelf % 2 === 0 ? C.terraceLight : C.terraceDark;
    const wet = smoothstep(((raw % 7) - 5.5) / 1.5);
    col = mixRgb(band, C.terraceWet, wet * 0.55);
    // A few plots are freshly flooded: mirror-bright paddies.
    if (hash2(Math.floor(x / 90), Math.floor(z / 90), SEED + 31) > 0.86) {
      col = mixRgb(col, [168, 196, 214], 0.45);
    }
  } else if (raw > 380) {
    col = C.forest;
  } else {
    col = mixRgb(C.terraceDark, C.dirt, smoothstep((raw - 180) / 120) * 0.4);
  }
  // Slope shading: faces toward the low eastern sun are warmer and brighter.
  const gx = heightAt(x + 8, z) - heightAt(x - 8, z);
  const gz = heightAt(x, z + 8) - heightAt(x, z - 8);
  const facing = clamp((gx * sunDir[0] + gz * sunDir[1]) / 16, -1, 1);
  const shade = 0.82 + facing * 0.22;
  col = [col[0] * shade, col[1] * shade, col[2] * shade];
  // Per-quad jitter: breaks up flat slopes into a readable mosaic.
  const jitter = 0.93 + hash2(Math.floor(x / 25), Math.floor(z / 25), SEED + 53) * 0.14;
  col = [col[0] * jitter, col[1] * jitter, col[2] * jitter];
  // Dawn haze with distance.
  const fog = clamp(dist / 2600, 0, 0.72);
  col = mixRgb(col, C.haze, fog);
  return rgbStr(col);
}

// ---- spray fields: coverage grid per field ----
export function makeFieldState(field) {
  const cols = Math.max(4, Math.round(field.w / 30));
  const rows = Math.max(4, Math.round(field.d / 30));
  return { field, cols, rows, cells: new Float32Array(cols * rows) };
}

export function fieldCoverage(state) {
  let sum = 0;
  for (let i = 0; i < state.cells.length; i++) sum += state.cells[i];
  return (sum / state.cells.length) * 100;
}

// Add spray at a world point; returns the coverage gained (0..1 per cell hit).
export function sprayAt(state, x, z, amount) {
  const f = state.field;
  const fx = (x - (f.x - f.w / 2)) / f.w;
  const fz = (z - (f.z - f.d / 2)) / f.d;
  if (fx < 0 || fx > 1 || fz < 0 || fz > 1) return 0;
  const cx = Math.min(state.cols - 1, Math.floor(fx * state.cols));
  const cz = Math.min(state.rows - 1, Math.floor(fz * state.rows));
  let gained = 0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const ix = cx + dx;
      const iz = cz + dz;
      if (ix < 0 || iz < 0 || ix >= state.cols || iz >= state.rows) continue;
      const idx = iz * state.cols + ix;
      const before = state.cells[idx];
      const add = amount * (dx === 0 && dz === 0 ? 1 : 0.45);
      state.cells[idx] = Math.min(1, before + add);
      gained += state.cells[idx] - before;
    }
  }
  return gained;
}

export function fieldCellRect(state, ix, iz) {
  const f = state.field;
  const w = f.w / state.cols;
  const d = f.d / state.rows;
  return { x: f.x - f.w / 2 + ix * w, z: f.z - f.d / 2 + iz * d, w, d };
}

// ---- rings: a sortie's ring course ----
export function buildRings(sortie, seed) {
  const rnd = (function (s) {
    let a = s >>> 0;
    return () => {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  })(seed * 7919 + sortie.n * 131);
  const rings = [];
  const field = WORLD.fields[sortie.field];
  // Course: start above the runway, weave toward the target field, finish low
  // over it so the spray run begins right after the last ring.
  const pts = [];
  pts.push({ x: 0, z: -120, y: 210 });
  for (let i = 0; i < sortie.rings; i++) {
    const t = (i + 1) / (sortie.rings + 1);
    const x = lerp(0, field.x, t) + (rnd() - 0.5) * 320;
    const z = lerp(-120, field.z, t) + (rnd() - 0.5) * 260;
    const y = 170 + rnd() * 90 - t * 40;
    pts.push({ x, z, y: Math.max(150, y) });
  }
  pts.push({ x: field.x, z: field.z, y: 165 });
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    rings.push({
      x: pts[i].x,
      z: pts[i].z,
      y: pts[i].y,
      radius: 20 - Math.min(5, sortie.n * 0.4),
      nx: dx / len, // ring faces along the course
      nz: dz / len,
      passed: false,
    });
  }
  return rings;
}
