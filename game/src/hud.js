// hud.js — the cockpit: HUD bars, the lit instrument panel (attitude, altitude,
// speed, heading, fuel, spray, throttle, wind), and the title / pause /
// debrief screens. Everything is drawn on the canvas so it reads in screenshots.

import { PALETTE, SCORE } from './config.js';
import { clamp, deg } from './random.js';
import { altitudeAGL } from './physics.js';
import { fieldCoverage } from './terrain.js';

function panel(ctx, x, y, w, h, r = 10) {
  ctx.fillStyle = 'rgba(18, 16, 14, 0.82)';
  ctx.strokeStyle = 'rgba(255, 179, 71, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.stroke();
}

function label(ctx, text, x, y, color = 'rgba(255, 220, 160, 0.75)') {
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function bigNum(ctx, text, x, y, size = 26, color = '#ffe9b0') {
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillStyle = color;
  ctx.shadowColor = 'rgba(255, 150, 50, 0.55)';
  ctx.shadowBlur = 8;
  ctx.fillText(text, x, y);
  ctx.shadowBlur = 0;
}

// ---- the instrument panel (bottom strip) ----
export function drawInstruments(ctx, w, h, plane, sortie, wind, time) {
  const pw = Math.min(1060, w - 40);
  const px = (w - pw) / 2;
  const py = h - 118;
  const ph = 104;
  panel(ctx, px, py, pw, ph, 12);

  // Attitude indicator (artificial horizon).
  const ax = px + 58;
  const ay = py + ph / 2;
  const ar = 34;
  ctx.save();
  ctx.beginPath();
  ctx.arc(ax, ay, ar, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(ax, ay);
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch * 60, -ar, ar);
  ctx.fillStyle = '#7fb2e5';
  ctx.fillRect(-ar, -ar - pitchPx, ar * 2, ar + pitchPx);
  ctx.fillStyle = '#8a6b46';
  ctx.fillRect(-ar, -pitchPx, ar * 2, ar + pitchPx);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-ar, -pitchPx);
  ctx.lineTo(ar, -pitchPx);
  ctx.stroke();
  ctx.restore();
  // Fixed wings marker + bezel.
  ctx.strokeStyle = '#ffb347';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(ax, ay, ar, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(ax - 26, ay); ctx.lineTo(ax - 8, ay);
  ctx.moveTo(ax + 8, ay); ctx.lineTo(ax + 26, ay);
  ctx.moveTo(ax, ay - 4); ctx.lineTo(ax, ay + 4);
  ctx.stroke();
  label(ctx, 'ATTITUDE', ax - 30, py + ph - 8);

  const agl = altitudeAGL(plane);
  const msl = plane.y;
  const speedKmh = Math.round(plane.speed * 3.6);
  // Compass degrees clockwise from north: heading 0 = east = 090, +PI/2 = north = 000.
  const headingDeg = Math.round((((90 - deg(plane.heading)) % 360) + 360) % 360);

  // Altitude.
  bigNum(ctx, `${Math.round(agl)}`, px + 130, py + 44, 30);
  label(ctx, 'ALT AGL m', px + 130, py + 62);
  label(ctx, `MSL ${Math.round(msl)} m`, px + 130, py + 80);
  // Vertical speed arrow.
  const vs = plane.verticalSpeed;
  ctx.fillStyle = vs > 0.5 ? '#8dff6e' : vs < -0.5 ? '#ff6b5e' : 'rgba(255,220,160,0.6)';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(vs > 0.5 ? '▲ +' + vs.toFixed(1) : vs < -0.5 ? '▼ ' + vs.toFixed(1) : '— 0.0', px + 210, py + 44);

  // Airspeed.
  bigNum(ctx, `${speedKmh}`, px + 320, py + 44, 30);
  label(ctx, 'SPEED km/h', px + 320, py + 62);
  label(ctx, plane.speed < 16 && plane.airborne ? 'STALL!' : plane.flaps ? 'FLAPS DOWN' : 'CRUISE', px + 320, py + 80,
    plane.speed < 16 && plane.airborne ? '#ff6b5e' : 'rgba(255, 220, 160, 0.75)');

  // Heading compass strip.
  const hx = px + 460;
  const hy = py + 34;
  ctx.save();
  ctx.beginPath();
  ctx.rect(hx, hy - 14, 200, 44);
  ctx.clip();
  for (let d = -60; d <= 60; d += 5) {
    const hd = Math.round(((headingDeg + d) % 360 + 360) % 360);
    const sx = hx + 100 + d * (200 / 120);
    const major = hd % 30 === 0;
    ctx.strokeStyle = major ? '#ffb347' : 'rgba(255,220,160,0.5)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(sx, hy + 8);
    ctx.lineTo(sx, hy + (major ? 18 : 13));
    ctx.stroke();
    if (major && sx > hx + 14 && sx < hx + 186) {
      const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffe9b0';
      ctx.fillText(names[hd] || String(hd), sx, hy + 30);
    }
  }
  ctx.restore();
  ctx.strokeStyle = '#ffb347';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(hx + 100, hy - 14); ctx.lineTo(hx + 100, hy + 2);
  ctx.stroke();
  bigNum(ctx, `${String(headingDeg).padStart(3, '0')}°`, hx + 60, py + 84, 20);
  label(ctx, 'HEADING', hx + 130, py + 80);

  // Throttle + RPM.
  const tx = px + 700;
  label(ctx, 'THROTTLE', tx, py + 18);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(tx, py + 26, 120, 12);
  ctx.fillStyle = '#ffb347';
  ctx.fillRect(tx, py + 26, 120 * plane.throttle, 12);
  label(ctx, 'RPM', tx, py + 58);
  const rpm = Math.round(600 + plane.throttle * 1800 + plane.speed * 4);
  bigNum(ctx, `${rpm}`, tx, py + 82, 20);

  // Fuel gauge.
  const fx = px + 860;
  label(ctx, 'FUEL', fx, py + 18);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(fx, py + 26, 90, 12);
  ctx.fillStyle = plane.fuel < 20 ? '#ff6b5e' : '#8dff6e';
  ctx.fillRect(fx, py + 26, 90 * (plane.fuel / 100), 12);
  bigNum(ctx, `${Math.round(plane.fuel)}%`, fx, py + 62, 18, plane.fuel < 20 ? '#ff6b5e' : '#ffe9b0');
  if (plane.fuel < 20) {
    ctx.fillStyle = Math.sin(time * 6) > 0 ? '#ff6b5e' : 'rgba(255,107,94,0.4)';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('LOW FUEL', fx, py + 82);
  }

  // Spray tank.
  const sx = px + 970 > w - 60 ? px + 940 : px + 970;
  label(ctx, 'SPRAY', sx, py + 18);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(sx, py + 26, 60, 12);
  ctx.fillStyle = '#7ddc5a';
  ctx.fillRect(sx, py + 26, 60 * (plane.spray / 100), 12);
  bigNum(ctx, `${Math.round(plane.spray)}%`, sx, py + 62, 18);
  label(ctx, `WIND ${wind.gust > 0.3 ? '▲' : wind.gust < -0.3 ? '▼' : '—'} ${sortie.wind.toFixed(1)} m/s`, sx, py + 82);
}

// ---- top HUD ----
export function drawTopHud(ctx, w, h, game) {
  const { sortie, score, rings, fieldState, plane } = game;
  const passed = rings.filter((r) => r.passed).length;
  const coverage = fieldState ? Math.round(fieldCoverage(fieldState)) : 0;

  // Left: sortie + objective.
  panel(ctx, 16, 14, 420, 64, 10);
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe9b0';
  ctx.fillText(`SORTIE ${sortie.n}/10 — ${sortie.name.toUpperCase()}`, 30, 38);
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 235, 200, 0.85)';
  ctx.fillText(`Rings ${passed}/${rings.length}   •   Spray ${coverage}% (target ${sortie.target}%)`, 30, 60);

  // Right: score + best.
  panel(ctx, w - 236, 14, 220, 64, 10);
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffe9b0';
  ctx.fillText(`SCORE ${score}`, w - 30, 40);
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 235, 200, 0.8)';
  ctx.fillText(`BEST ${game.best}`, w - 30, 60);

  // Centre: next-ring guidance.
  const next = rings.find((r) => !r.passed);
  if (next && plane.airborne) {
    const dx = next.x - plane.x;
    const dz = next.z - plane.z;
    const dist = Math.round(Math.hypot(dx, dz));
    const bearing = Math.atan2(-dz, dx); // world bearing of the ring
    const rel = ((bearing - plane.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const arrow = rel > 0.35 ? '⟲' : rel < -0.35 ? '⟳' : '▲';
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd27a';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 6;
    ctx.fillText(`${arrow}  NEXT RING ${dist} m`, w / 2, 46);
    ctx.shadowBlur = 0;
  }

  // Spraying banner.
  if (game.spraying) {
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#b8ff9e';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 6;
    ctx.fillText('SPRAYING — COVERING TERRACES', w / 2, 78);
    ctx.shadowBlur = 0;
  }
}

// ---- floating messages ----
export function drawMessages(ctx, w, h, messages) {
  ctx.textAlign = 'center';
  messages.forEach((m, i) => {
    const alpha = clamp(m.life / 1.2, 0, 1);
    ctx.font = `700 ${m.size || 22}px system-ui, sans-serif`;
    ctx.fillStyle = m.color || '#ffe9b0';
    ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 8;
    ctx.fillText(m.text, w / 2, h * 0.30 + i * 34);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  });
}

// ---- title screen ----
export function drawTitle(ctx, w, h, best, time) {
  ctx.fillStyle = 'rgba(20, 14, 32, 0.45)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff3c4';
  ctx.shadowColor = 'rgba(255, 150, 50, 0.7)';
  ctx.shadowBlur = 26;
  ctx.font = '800 84px system-ui, sans-serif';
  ctx.fillText('SAWAH DAWN', w / 2, h * 0.30);
  ctx.shadowBlur = 0;
  ctx.font = '600 26px system-ui, sans-serif';
  ctx.fillStyle = '#ffd98a';
  ctx.fillText('Terrace Crop-Duster Run — Dieng Highlands, Central Java', w / 2, h * 0.30 + 44);
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 240, 210, 0.92)';
  const lines = [
    'Fly 10 dawn sorties over the rice terraces. Thread the rings, spray the fields,',
    'mind the wind — and bring her home to the dirt strip to refuel.',
    '',
    'W / S  throttle      ← →  bank & turn      ↑ ↓  pitch      A / D  rudder',
    'SPACE  spray (hold, low over terraces)      F  flaps      C  camera      P  pause',
  ];
  lines.forEach((ln, i) => ctx.fillText(ln, w / 2, h * 0.46 + i * 26));
  if (best > 0) {
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.fillStyle = '#8dff6e';
    ctx.fillText(`BEST SCORE ${best}`, w / 2, h * 0.46 + 6 * 26);
  }
  const blink = Math.sin(time * 3) > -0.2;
  if (blink) {
    ctx.font = '800 24px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('— PRESS ENTER TO FLY —', w / 2, h * 0.78);
  }
}

// ---- pause overlay ----
export function drawPause(ctx, w, h) {
  ctx.fillStyle = 'rgba(10, 8, 20, 0.55)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9b0';
  ctx.font = '800 44px system-ui, sans-serif';
  ctx.fillText('PAUSED', w / 2, h / 2 - 10);
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 240, 210, 0.9)';
  ctx.fillText('P to resume   •   R to restart the sortie   •   M to mute', w / 2, h / 2 + 30);
}

// ---- sortie debrief ----
export function drawDebrief(ctx, w, h, debrief) {
  ctx.fillStyle = 'rgba(12, 10, 24, 0.72)';
  ctx.fillRect(0, 0, w, h);
  const bw = 620;
  const bh = 430;
  const bx = (w - bw) / 2;
  const by = (h - bh) / 2;
  panel(ctx, bx, by, bw, bh, 16);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff3c4';
  ctx.font = '800 34px system-ui, sans-serif';
  ctx.fillText(debrief.title, w / 2, by + 52);
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 240, 210, 0.9)';
  const rows = [
    ['Rings passed', `${debrief.ringsPassed} / ${debrief.ringsTotal}  (+${debrief.ringScore})`],
    ['Terrace coverage', `${debrief.coverage}%  (+${debrief.coverageScore})`],
    ['Landing', debrief.landed ? `Clean  (+${debrief.landingScore})` : '—'],
    ['Fuel left', `${debrief.fuelLeft}%  (+${debrief.fuelBonus})`],
    ['Crash penalty', debrief.crashed ? `-${-debrief.crashPenalty}` : '—'],
    ['SORTIE SCORE', `${debrief.sortieScore}`],
    ['TOTAL SCORE', `${debrief.totalScore}`],
  ];
  rows.forEach((r, i) => {
    const y = by + 100 + i * 38;
    ctx.textAlign = 'left';
    ctx.font = i >= 5 ? '800 19px system-ui, sans-serif' : '600 17px system-ui, sans-serif';
    ctx.fillStyle = i >= 5 ? '#8dff6e' : 'rgba(255, 240, 210, 0.92)';
    ctx.fillText(r[0], bx + 60, y);
    ctx.textAlign = 'right';
    ctx.fillText(r[1], bx + bw - 60, y);
  });
  ctx.textAlign = 'center';
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  const next = debrief.lastSortie
    ? 'PRESS ENTER — SEE YOUR FINAL RESULT'
    : 'PRESS ENTER — NEXT SORTIE';
  if (Math.sin(Date.now() / 300) > -0.2) ctx.fillText(next, w / 2, by + bh - 28);
}

// ---- game over / campaign complete ----
export function drawCampaignEnd(ctx, w, h, total, best, time) {
  ctx.fillStyle = 'rgba(12, 10, 24, 0.78)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff3c4';
  ctx.shadowColor = 'rgba(255, 150, 50, 0.7)';
  ctx.shadowBlur = 24;
  ctx.font = '800 56px system-ui, sans-serif';
  ctx.fillText('DAWN COMPLETE', w / 2, h * 0.34);
  ctx.shadowBlur = 0;
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillStyle = '#ffd98a';
  ctx.fillText('Ten sorties over Dieng. The terraces are green, the strip is quiet.', w / 2, h * 0.34 + 44);
  ctx.font = '800 44px system-ui, sans-serif';
  ctx.fillStyle = '#8dff6e';
  ctx.fillText(`FINAL SCORE ${total}`, w / 2, h * 0.52);
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 240, 210, 0.92)';
  ctx.fillText(`Best score ${best}   •   Press R to fly the dawn again`, w / 2, h * 0.52 + 44);
}
