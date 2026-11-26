// shots.js — deterministic staging for screenshots: ?shot=start|ring|spray|land
// with an optional &seed=. Each shot puts the duster, the rings, the terraces
// and the volcanoes in frame with the HUD lit, using the game's own code —
// nothing here is a mock render, it only chooses a moment in the real game.

import { STATES } from './game.js';
import { SORTIES, WORLD } from './config.js';
import { buildRings, makeFieldState, sprayAt, fieldCoverage, heightAt } from './terrain.js';
import { mulberry32 } from './random.js';

export function applyShot(game, shot, seed) {
  const rnd = mulberry32(seed || 7);
  const p = game.plane;
  const sortie = SORTIES[2]; // Sortie 3 "South Terraces": rings + a big field.
  game.sortieIndex = 2;
  game.sortie = sortie;
  game.rings = buildRings(sortie, 1000 + 2 * 37);
  game.fieldState = makeFieldState(WORLD.fields[sortie.field]);
  game.state = STATES.FLYING;
  game.score = 1240 + Math.floor(rnd() * 300);
  game.best = 4860;
  game.messages = []; // shot mode never ticks messages down, so start clean
  game._ringRel = undefined;

  if (shot === 'start') {
    // On the dirt strip at dawn: throttle up, volcanoes ahead, HUD lit.
    p.x = WORLD.runway.x - WORLD.runway.length / 2 + 60;
    p.z = WORLD.runway.z;
    p.y = WORLD.runway.elevation + 2.2;
    p.heading = 0;
    p.pitch = 0.02;
    p.roll = 0;
    p.speed = 34;
    p.throttle = 0.85;
    p.onGround = true;
    p.airborne = false;
    p.fuel = 96;
    p.spray = 100;
    game.addMessage('SORTIE 3 — SOUTH TERRACES', '#ffe9b0', 30);
    game.addMessage('Throttle up — the dawn is waiting', 'rgba(255,240,210,0.9)', 16);
    return;
  }

  if (shot === 'ring') {
    // Mid-course, banking through the next ring with the field below.
    const ring = game.rings[1];
    const back = 150;
    p.x = ring.x - ring.nx * back;
    p.z = ring.z - ring.nz * back;
    p.y = ring.y + 6;
    p.heading = Math.atan2(-ring.nz, ring.nx);
    p.pitch = 0.04;
    p.roll = -0.35;
    p.speed = 46;
    p.throttle = 0.8;
    p.airborne = true;
    p.onGround = false;
    p.fuel = 78;
    p.spray = 92;
    game.rings[0].passed = true;
    game.ringsPassed = 1;
    game.score += 150;
    game.addMessage('RING 2/4 — THREAD IT CLEAN', '#8dff6e', 24);
    return;
  }

  if (shot === 'spray') {
    // Low over the south terraces, spray on, coverage already half done.
    // Fly south along the field so the terraces and the valley read ahead.
    const f = WORLD.fields[sortie.field];
    for (let i = 0; i < 260; i++) {
      sprayAt(game.fieldState, f.x - f.w / 2 + rnd() * f.w * 0.62, f.z - f.d / 2 + rnd() * f.d, 0.5);
    }
    p.x = f.x - 100;
    p.z = f.z - 80;
    p.y = heightAt(p.x, p.z) + 48;
    p.heading = -Math.PI / 2; // south, down the field
    p.pitch = 0.02;
    p.roll = 0.12;
    p.speed = 38;
    p.throttle = 0.62;
    p.airborne = true;
    p.onGround = false;
    p.fuel = 61;
    p.spray = 58;
    game.rings.forEach((r) => { r.passed = true; });
    game.ringsPassed = game.rings.length;
    game.score += 600;
    game.spraying = true;
    game.addMessage(`SPRAYING — ${Math.round(fieldCoverage(game.fieldState))}% COVERED`, '#b8ff9e', 24);
    for (let i = 0; i < 26; i++) game.sprayParticles(p);
    return;
  }

  // 'land' — final approach to the dirt strip, flaps down, sun ahead.
  // Over the west ridge (275 m) and down into the valley: the strip reads
  // clearly ahead, with the dawn glow beyond it.
  p.x = WORLD.runway.x - WORLD.runway.length / 2 - 380;
  p.z = WORLD.runway.z + 6;
  p.y = 292;
  p.heading = 0;
  p.pitch = -0.06;
  p.roll = 0;
  p.speed = 26;
  p.throttle = 0.3;
  p.flaps = true;
  p.airborne = true;
  p.onGround = false;
  p.fuel = 22;
  p.spray = 12;
  // The sortie is done: rings threaded, terraces sprayed.
  const f2 = WORLD.fields[sortie.field];
  for (let i = 0; i < 260; i++) {
    sprayAt(game.fieldState, f2.x - f2.w / 2 + rnd() * f2.w * 0.62, f2.z - f2.d / 2 + rnd() * f2.d, 0.5);
  }
  game.rings.forEach((r) => { r.passed = true; });
  game.ringsPassed = game.rings.length;
  game.score += 600;
  game.addMessage('FINAL APPROACH — FLAPS DOWN, EASY NOW', '#ffd27a', 24);
}
