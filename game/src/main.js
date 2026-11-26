// main.js — boot and the frame loop. One rAF loop: read input, step the game,
// render the dawn. Exposes window.__sawah for headless playtests and the
// shot hooks, and reports errors to window.__sawahError for the test harness.

import { Game, STATES } from './game.js';
import { Input } from './input.js';
import { SoundEngine } from './audio.js';
import {
  drawSky, drawRidges, drawVolcanoes, drawTerrain, drawRings, drawPlane,
  drawPlaneShadow, drawMist, drawParticles, makeProjector, cameraBasis,
} from './render.js';
import {
  drawInstruments, drawTopHud, drawMessages, drawTitle, drawPause,
  drawDebrief, drawCampaignEnd,
} from './hud.js';
import { applyShot } from './shots.js';
import { WORLD } from './config.js';
import { heightAt } from './terrain.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const sound = new SoundEngine();
const game = new Game(sound);
const input = new Input(canvas);

let W = 1280;
let H = 720;
let last = performance.now();
let fps = 60;
let frameCount = 0;
let shotMode = null;
let shotSeed = 7;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// Shot hooks: ?shot=start|ring|spray|land&seed=N stages a deterministic frame.
const params = new URLSearchParams(location.search);
shotMode = params.get('shot');
shotSeed = Number(params.get('seed') || 7);
if (shotMode) {
  applyShot(game, shotMode, shotSeed);
  game.state = STATES.FLYING;
}

function render() {
  const p = game.plane;
  const cam = cameraBasis(p, game.cameraMode);
  const project = makeProjector(cam, W, H);

  drawSky(ctx, W, H, p.heading, p.pitch, game.time);
  drawRidges(ctx, W, H, p.heading, p.pitch);
  drawVolcanoes(ctx, W, H, project, game.time);
  drawTerrain(ctx, W, H, project, cam, p, game.fieldState ? [game.fieldState] : [], game.time);
  drawMist(ctx, project, game.time);
  drawPlaneShadow(ctx, project, p);
  drawRings(ctx, project, game.rings, game.rings.findIndex((r) => !r.passed), game.time);
  drawParticles(ctx, project, game.particles);
  drawPlane(ctx, W, H, p, game.spraying, game.time, game.cameraMode);

  // HUD: always on while flying so screenshots show the instruments lit.
  if (game.state !== STATES.TITLE) {
    drawTopHud(ctx, W, H, game);
    drawInstruments(ctx, W, H, p, game.sortie, { gust: p.windGust }, game.time);
    drawMessages(ctx, W, H, game.messages);
  }
  if (game.state === STATES.TITLE) drawTitle(ctx, W, H, game.best, game.time);
  if (game.state === STATES.PAUSED) drawPause(ctx, W, H);
  if (game.state === STATES.DEBRIEF && game.debrief) drawDebrief(ctx, W, H, game.debrief);
  if (game.state === STATES.CAMPAIGN_END) drawCampaignEnd(ctx, W, H, game.score, game.best, game.time);

  // Vignette for the golden-hour mood.
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 0.95);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(20,10,30,0.28)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
}

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  fps = fps * 0.95 + (1 / Math.max(dt, 0.001)) * 0.05;
  frameCount++;
  try {
    if (!shotMode) game.update(input, dt);
    render();
  } catch (err) {
    window.__sawahError = String(err && err.stack || err);
    console.error(err);
  }
  input.endFrame();
  requestAnimationFrame(frame);
}

// Screen-reader status line.
function announce() {
  const p = game.plane;
  statusEl.textContent = `Sawah Dawn, sortie ${game.sortie.n} of 10, score ${game.score}, ` +
    `altitude ${Math.round(p.y)} metres, speed ${Math.round(p.speed * 3.6)} kilometres per hour.`;
}
setInterval(announce, 2000);

// Headless hooks for playtests and screenshots.
window.__sawah = {
  game,
  input,
  sound,
  get state() { return game.state; },
  get score() { return game.score; },
  get fps() { return Math.round(fps); },
  get frames() { return frameCount; },
  get shot() { return shotMode; },
  resize,
};

requestAnimationFrame(frame);
