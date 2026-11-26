// render.js — the custom 3D renderer: dawn sky, painter-sorted terrain mesh,
// volcano skyline, runway, target rings, spray overlays, the duster itself,
// and drifting valley mist. Pure canvas 2D, no engine, no network.

import { WORLD, PALETTE } from './config.js';
import { heightAt, groundColor, isOnRunway, fieldCellRect } from './terrain.js';
import { clamp, lerp, wrapAngle, deg } from './random.js';

const SUN_AZ = 0.25; // sun low in the east (dawn), ahead of the runway heading
const SUN_EL = 0.16;

// Camera basis from the plane's heading and pitch.
function cameraBasis(plane, mode) {
  const dist = mode === 'low' ? 16 : 26;
  const height = mode === 'low' ? 4.5 : 8.5;
  const fwd = [
    Math.cos(plane.heading) * Math.cos(plane.pitch),
    Math.sin(plane.pitch),
    -Math.sin(plane.heading) * Math.cos(plane.pitch),
  ];
  const right = [-Math.sin(plane.heading), 0, -Math.cos(plane.heading)];
  // Camera sits behind and above the plane, looking slightly past it.
  const cam = {
    x: plane.x - fwd[0] * dist,
    y: plane.y + height - fwd[1] * dist * 0.4,
    z: plane.z - fwd[2] * dist,
  };
  const look = {
    x: plane.x + fwd[0] * 60,
    y: plane.y + fwd[1] * 60 + 5,
    z: plane.z + fwd[2] * 60,
  };
  const f = norm([look.x - cam.x, look.y - cam.y, look.z - cam.z]);
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  return { cam, f, r, u, dist };
}

function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

// Project a world point to screen space. Returns null when behind the camera.
function makeProjector(cam, w, h) {
  const focal = h * 1.15;
  const cx = w / 2;
  const cy = h * 0.52;
  return function project(x, y, z) {
    const dx = x - cam.cam.x;
    const dy = y - cam.cam.y;
    const dz = z - cam.cam.z;
    const fwd = dx * cam.f[0] + dy * cam.f[1] + dz * cam.f[2];
    if (fwd < 2) return null;
    const rx = dx * cam.r[0] + dy * cam.r[1] + dz * cam.r[2];
    const ux = dx * cam.u[0] + dy * cam.u[1] + dz * cam.u[2];
    return {
      x: cx + (rx * focal) / fwd,
      y: cy - (ux * focal) / fwd,
      depth: fwd,
      scale: focal / fwd,
    };
  };
}

export function drawSky(ctx, w, h, heading, pitch, time) {
  // Dawn gradient: indigo overhead, violet mid, orange at the horizon.
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, PALETTE.skyTop);
  g.addColorStop(0.42, PALETTE.skyMid);
  g.addColorStop(0.62, PALETTE.skyLow);
  g.addColorStop(0.72, PALETTE.horizon);
  g.addColorStop(1, '#3a2f3d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Sun: low on the horizon in the direction of SUN_AZ, drifting slowly.
  const sunHeading = SUN_AZ + Math.sin(time * 0.01) * 0.02;
  const rel = wrapAngle(sunHeading - heading);
  const sunX = w / 2 + Math.tan(rel) * w * 0.9;
  const sunY = h * 0.60 - SUN_EL * h * 1.4 + Math.sin(pitch) * h * 0.4;
  if (sunX > -120 && sunX < w + 120) {
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 190);
    glow.addColorStop(0, PALETTE.sunCore);
    glow.addColorStop(0.25, PALETTE.sun);
    glow.addColorStop(1, 'rgba(255, 190, 110, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
    ctx.fillStyle = PALETTE.sunCore;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 26, 0, Math.PI * 2);
    ctx.fill();
  }

  // Thin dawn clouds: slow horizontal bands with warm undersides.
  ctx.save();
  for (let i = 0; i < 7; i++) {
    const cx = ((i * 317 + time * 6) % (w + 480)) - 240;
    const cy = 60 + (i % 3) * 52 + Math.sin(i * 2.3) * 18;
    const cw = 220 + (i % 3) * 90;
    ctx.fillStyle = i % 2 ? 'rgba(255, 214, 170, 0.20)' : 'rgba(190, 160, 220, 0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, 13 + (i % 2) * 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Far ridge silhouettes: layered mountain lines on the horizon for depth.
export function drawRidges(ctx, w, h, heading, pitch) {
  const layers = [
    { amp: 46, base: 0.585, color: 'rgba(94, 74, 130, 0.55)', seed: 11 },
    { amp: 34, base: 0.615, color: 'rgba(70, 56, 104, 0.7)', seed: 29 },
  ];
  for (const L of layers) {
    ctx.fillStyle = L.color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let sx = 0; sx <= w; sx += 16) {
      const ang = heading + (sx / w - 0.5) * 1.5;
      const n = Math.sin(ang * 3.1 + L.seed) * 0.6 + Math.sin(ang * 7.7 + L.seed * 2) * 0.4;
      const y = h * L.base - n * L.amp + Math.sin(pitch) * h * 0.3;
      ctx.lineTo(sx, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  }
}

// The volcano skyline: Sindoro and Sumbing as dawn silhouettes with snow caps.
export function drawVolcanoes(ctx, w, h, project, time) {
  for (const v of WORLD.volcanoes) {
    const base = project(v.x, heightAt(v.x, v.z), v.z);
    const peak = project(v.x, heightAt(v.x, v.z) + v.height * 0.62, v.z);
    if (!base || !peak) continue;
    const baseW = (base.scale * v.radius * 2) / 2.4;
    const peakY = peak.y;
    const baseY = base.y + 4;
    // Cone body.
    const grad = ctx.createLinearGradient(0, peakY, 0, baseY);
    grad.addColorStop(0, '#6b5a72');
    grad.addColorStop(0.55, '#54455e');
    grad.addColorStop(1, '#3d3348');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(peak.x, peakY);
    ctx.lineTo(peak.x - baseW, baseY);
    ctx.lineTo(peak.x + baseW, baseY);
    ctx.closePath();
    ctx.fill();
    // Snow cap.
    const capH = (baseY - peakY) * 0.30;
    ctx.fillStyle = 'rgba(244, 237, 224, 0.92)';
    ctx.beginPath();
    ctx.moveTo(peak.x, peakY);
    ctx.lineTo(peak.x - baseW * 0.30, peakY + capH);
    ctx.lineTo(peak.x - baseW * 0.12, peakY + capH * 0.8);
    ctx.lineTo(peak.x + baseW * 0.10, peakY + capH * 0.92);
    ctx.lineTo(peak.x + baseW * 0.30, peakY + capH);
    ctx.closePath();
    ctx.fill();
    // Name label, small and legible.
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 240, 210, 0.85)';
    ctx.fillText(v.name, peak.x, peakY - 10);
  }
}

// Terrain: painter-sorted quads around the camera, near mesh + far coarse mesh.
export function drawTerrain(ctx, w, h, project, cam, plane, fieldStates, time) {
  const sunDir = [Math.cos(SUN_AZ), Math.sin(SUN_AZ)];
  const quads = [];
  const R1 = 1100;
  const step1 = 25;
  const cx = Math.round(cam.cam.x / step1) * step1;
  const cz = Math.round(cam.cam.z / step1) * step1;
  const n1 = Math.ceil(R1 / step1);
  for (let iz = -n1; iz < n1; iz++) {
    for (let ix = -n1; ix < n1; ix++) {
      const x0 = cx + ix * step1;
      const z0 = cz + iz * step1;
      const dx = x0 - cam.cam.x;
      const dz = z0 - cam.cam.z;
      const d = Math.hypot(dx, dz);
      if (d > R1) continue;
      // Only cells roughly in front of the camera.
      const fx = dx * cam.f[0] + dz * cam.f[2];
      if (fx < -80) continue;
      quads.push({ x0, z0, step: step1, depth: d });
    }
  }
  // Far coarse mesh for the horizon.
  const step2 = 200;
  const R2 = 3200;
  const n2 = Math.ceil(R2 / step2);
  for (let iz = -n2; iz < n2; iz++) {
    for (let ix = -n2; ix < n2; ix++) {
      const x0 = ix * step2;
      const z0 = iz * step2;
      const dx = x0 - cam.cam.x;
      const dz = z0 - cam.cam.z;
      const d = Math.hypot(dx, dz);
      if (d < R1 * 0.8 || d > R2) continue;
      const fx = dx * cam.f[0] + dz * cam.f[2];
      if (fx < -200) continue;
      quads.push({ x0, z0, step: step2, depth: d });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);

  for (const q of quads) {
    const { x0, z0, step } = q;
    const x1 = x0 + step;
    const z1 = z0 + step;
    const h00 = heightAt(x0, z0);
    const h10 = heightAt(x1, z0);
    const h01 = heightAt(x0, z1);
    const h11 = heightAt(x1, z1);
    const p00 = project(x0, h00, z0);
    const p10 = project(x1, h10, z0);
    const p01 = project(x0, h01, z1);
    const p11 = project(x1, h11, z1);
    if (!p00 && !p10 && !p01 && !p11) continue;
    const pts = [p00, p10, p11, p01].filter(Boolean);
    if (pts.length < 3) continue;
    // Skip quads entirely off-screen.
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    if (maxX < -20 || minX > w + 20 || maxY < -20 || minY > h + 20) continue;
    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;
    const mh = (h00 + h10 + h01 + h11) / 4;
    ctx.fillStyle = groundColor(mx, mz, mh, q.depth, sunDir);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fill();
  }

  // Sprayed field cells: fresh green tint where the duster has passed.
  for (const fs of fieldStates) {
    for (let iz = 0; iz < fs.rows; iz++) {
      for (let ix = 0; ix < fs.cols; ix++) {
        const c = fs.cells[iz * fs.cols + ix];
        if (c <= 0.02) continue;
        const r = fieldCellRect(fs, ix, iz);
        const y = heightAt(r.x + r.w / 2, r.z + r.d / 2) + 1.2;
        const p00 = project(r.x, y, r.z);
        const p10 = project(r.x + r.w, y, r.z);
        const p11 = project(r.x + r.w, y, r.z + r.d);
        const p01 = project(r.x, y, r.z + r.d);
        const pts = [p00, p10, p11, p01].filter(Boolean);
        if (pts.length < 3) continue;
        ctx.fillStyle = `rgba(120, 220, 90, ${0.28 * c})`;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  drawRunwayOverlay(ctx, project, w, h);
}

function drawRunwayOverlay(ctx, project, w, h) {
  const r = WORLD.runway;
  const y = r.elevation + 0.6;
  const x0 = r.x - r.length / 2;
  const x1 = r.x + r.length / 2;
  const z0 = r.z - r.width / 2;
  const z1 = r.z + r.width / 2;
  const pts = [
    project(x0, y, z0), project(x1, y, z0),
    project(x1, y, z1), project(x0, y, z1),
  ].filter(Boolean);
  if (pts.length < 3) return;
  ctx.fillStyle = 'rgba(190, 160, 110, 0.9)';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fill();
  // Centreline dashes, bright against the dirt.
  ctx.strokeStyle = 'rgba(250, 244, 220, 0.95)';
  ctx.lineWidth = 3;
  for (let d = -180; d < 180; d += 40) {
    const a = project(r.x + d, y + 0.1, r.z);
    const b = project(r.x + d + 22, y + 0.1, r.z);
    if (!a || !b) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
}

// Target rings: glowing circles standing in the air, facing the course.
// Passed rings are not drawn — the pilot looks forward, not back.
export function drawRings(ctx, project, rings, nextIndex, time) {
  rings.forEach((ring, i) => {
    if (ring.passed) return;
    const isNext = i === nextIndex;
    // Only the next ring and the one after it are drawn: a course of distant
    // circles reads as clutter, not as a race line.
    if (i > nextIndex + 1) return;
    const dim = isNext ? 1 : 0.4;
    // Ring plane: perpendicular to course direction, vertical.
    const pts = [];
    const SEG = 28;
    for (let s = 0; s <= SEG; s++) {
      const a = (s / SEG) * Math.PI * 2;
      // Local axes: horizontal across the course, and up.
      const hx = -ring.nz;
      const hz = ring.nx;
      const px = ring.x + hx * Math.cos(a) * ring.radius;
      const pz = ring.z + hz * Math.cos(a) * ring.radius;
      const py = ring.y + Math.sin(a) * ring.radius;
      const p = project(px, py, pz);
      if (p) pts.push(p);
    }
    if (pts.length < 8) return;
    const col = isNext ? 'rgba(255, 190, 80, 0.95)' : `rgba(255, 255, 255, ${0.75 * dim})`;
    const glowCol = isNext ? 'rgba(255, 190, 80, 0.22)' : `rgba(255,255,255,${0.14 * dim})`;
    // Glow halo.
    ctx.strokeStyle = glowCol;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
    ctx.stroke();
    // Core ring.
    ctx.strokeStyle = col;
    ctx.lineWidth = isNext ? 4 : 3;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
    ctx.stroke();
    // Label under the next ring, clear of the centre messages.
    if (isNext) {
      const pulse = 1 + Math.sin(time * 4) * 0.08;
      const c = project(ring.x, ring.y, ring.z);
      if (c) {
        ctx.font = '700 15px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255, 210, 120, 0.95)';
        ctx.fillText(`RING ${i + 1}`, c.x, c.y + c.scale * ring.radius * pulse + 22);
      }
    }
  });
}

// The duster, drawn in chase view: yellow high-wing crop-duster with spray booms.
export function drawPlane(ctx, w, h, plane, spraying, time, mode) {
  const cx = w * 0.5;
  const cy = h * 0.56;
  const S = mode === 'low' ? 0.72 : 1;
  const bank = plane.roll;
  const pitchPx = clamp(-plane.pitch * 90, -26, 26);
  ctx.save();
  ctx.translate(cx, cy + pitchPx);
  ctx.rotate(bank * 0.9);
  ctx.scale(S, S);

  // Soft shadow blob under the plane (its own, drawn on the ground elsewhere).
  // Tail first (drawn behind the fuselage).
  ctx.fillStyle = '#b98a04';
  ctx.beginPath();
  ctx.moveTo(-58, -6);
  ctx.lineTo(-84, -26);
  ctx.lineTo(-80, -2);
  ctx.lineTo(-84, 20);
  ctx.lineTo(-58, 8);
  ctx.closePath();
  ctx.fill();
  // Main wing (high wing, spans the fuselage).
  ctx.fillStyle = PALETTE.planeYellow;
  ctx.beginPath();
  ctx.moveTo(-14, -10);
  ctx.lineTo(-96, -52);
  ctx.lineTo(-104, -40);
  ctx.lineTo(-20, 2);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-14, -10);
  ctx.lineTo(96, -52);
  ctx.lineTo(104, -40);
  ctx.lineTo(20, 2);
  ctx.closePath();
  ctx.fill();
  // Wing struts.
  ctx.strokeStyle = '#8a6a06';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-30, 0); ctx.lineTo(-70, -34);
  ctx.moveTo(30, 0); ctx.lineTo(70, -34);
  ctx.stroke();
  // Fuselage: cream body with a red cheatline.
  ctx.fillStyle = PALETTE.planeCream;
  ctx.beginPath();
  ctx.ellipse(0, 0, 62, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.planeRed;
  ctx.fillRect(-62, 2, 124, 5);
  // Cockpit windows, lit warm from inside.
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath();
  ctx.ellipse(6, -9, 16, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2b2b2b';
  ctx.beginPath();
  ctx.ellipse(6, -9, 16, 8, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  // Nose + spinning prop disc.
  ctx.fillStyle = '#c0392b';
  ctx.beginPath();
  ctx.ellipse(62, 0, 10, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  const propA = time * 40;
  ctx.strokeStyle = 'rgba(40, 40, 40, 0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(72, 0);
  ctx.lineTo(72 + Math.cos(propA) * 26, Math.sin(propA) * 26);
  ctx.moveTo(72, 0);
  ctx.lineTo(72 - Math.cos(propA) * 26, -Math.sin(propA) * 26);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 240, 200, 0.18)';
  ctx.beginPath();
  ctx.ellipse(72, 0, 6, 27, 0, 0, Math.PI * 2);
  ctx.fill();
  // Spray booms under the wings, with droplets when spraying.
  ctx.strokeStyle = '#5d5d5d';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-70, 8); ctx.lineTo(-70, 16);
  ctx.moveTo(70, 8); ctx.lineTo(70, 16);
  ctx.stroke();
  if (spraying) {
    ctx.fillStyle = 'rgba(220, 255, 200, 0.85)';
    for (let i = 0; i < 14; i++) {
      const px = -70 + ((i * 13 + Math.sin(time * 9 + i) * 6) % 140);
      const py = 20 + ((i * 17 + time * 90) % 46);
      ctx.beginPath();
      ctx.arc(px, py, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// Ground shadow of the plane: a soft ellipse that follows it on the terrain,
// sized to the plane's screen size (the plane is drawn at a fixed screen size).
export function drawPlaneShadow(ctx, project, plane) {
  const ground = heightAt(plane.x, plane.z);
  const p = project(plane.x, ground + 1, plane.z);
  if (!p) return;
  const agl = Math.max(0, plane.y - ground);
  const alpha = clamp(0.30 - agl / 1200, 0.04, 0.30);
  const rx = 74 * (1 - clamp(agl / 700, 0, 0.65));
  ctx.fillStyle = `rgba(20, 16, 10, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, rx, rx * 0.30, 0, 0, Math.PI * 2);
  ctx.fill();
}

// Valley mist: soft horizontal bands drifting over the low ground.
export function drawMist(ctx, project, time) {
  const bands = [
    { x: -500, z: -700, y: 150, w: 900 },
    { x: 400, z: -500, y: 145, w: 700 },
    { x: -200, z: 600, y: 140, w: 800 },
    { x: 800, z: 200, y: 150, w: 600 },
  ];
  for (const b of bands) {
    const p = project(b.x + Math.sin(time * 0.05) * 40, b.y, b.z);
    if (!p) continue;
    const bw = p.scale * b.w;
    if (bw < 4) continue;
    const g = ctx.createLinearGradient(p.x - bw / 2, 0, p.x + bw / 2, 0);
    g.addColorStop(0, 'rgba(244, 226, 205, 0)');
    g.addColorStop(0.5, 'rgba(244, 226, 205, 0.18)');
    g.addColorStop(1, 'rgba(244, 226, 205, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, bw / 2, Math.max(4, p.scale * 14), 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Spray particles behind the plane (world-space, updated by the game).
export function drawParticles(ctx, project, particles) {
  for (const pt of particles) {
    const p = project(pt.x, pt.y, pt.z);
    if (!p) continue;
    const r = Math.max(1, p.scale * pt.size);
    ctx.fillStyle = pt.color;
    ctx.globalAlpha = clamp(pt.life, 0, 1) * 0.7;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export { makeProjector, cameraBasis, deg };
