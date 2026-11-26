// physics.js — an arcade flight model with real trade-offs: throttle sets
// speed, bank turns the nose, pitch trades speed for altitude, wind gusts
// shove the tail, and a stall below minimum speed sinks the duster.
// Landing only counts on the dirt strip, slow and level.

import { PLANE, WORLD } from './config.js';
import { heightAt, isOnRunway } from './terrain.js';
import { clamp, wrapAngle } from './random.js';

export function makePlane() {
  const r = WORLD.runway;
  return {
    // Start parked at the west end of the strip, facing east down the runway.
    x: r.x - r.length / 2 + 30,
    z: r.z,
    y: r.elevation + 2.2,
    heading: 0,             // radians, 0 = east, -PI/2 = north
    pitch: 0,
    roll: 0,
    speed: 0,
    throttle: 0,
    fuel: PLANE.fuelCapacity,
    spray: PLANE.sprayCapacity,
    flaps: false,
    onGround: true,
    airborne: false,
    windGust: 0,            // current gust strength, -1..1
    gustPhase: 0,
    verticalSpeed: 0,
    crashed: false,
    landed: false,
  };
}

// Wind model: a steady breeze from windDir plus slow gusts.
export function windAt(sortie, t, gustPhase) {
  const base = sortie.wind;
  const gust = Math.sin(t * 0.35 + gustPhase) * 0.5 + Math.sin(t * 0.13 + gustPhase * 2.7) * 0.5;
  const strength = base * (1 + gust * 0.45);
  const dir = sortie.windDir + Math.sin(t * 0.07 + gustPhase) * 0.25;
  return { x: Math.cos(dir) * strength, z: Math.sin(dir) * strength, gust };
}

export function stepPlane(p, input, sortie, dt, t) {
  if (p.crashed) return { event: null };

  // --- throttle ---
  if (input.throttleUp) p.throttle = clamp(p.throttle + dt * 0.9, 0, 1);
  if (input.throttleDown) p.throttle = clamp(p.throttle - dt * 0.9, 0, 1);
  if (input.flaps) p.flaps = !p.flaps;

  // --- wind ---
  const w = windAt(sortie, t, p.gustPhase);
  p.windGust = w.gust;

  // --- pitch: ArrowUp = nose down (stick forward), ArrowDown = nose up ---
  const pitchTarget = (input.pitchUp ? 0.28 : 0) + (input.pitchDown ? -0.22 : 0);
  p.pitch += (pitchTarget - p.pitch) * Math.min(1, dt * 3.2);

  // --- roll and turn: bank steers the heading ---
  const rollTarget = (input.rollLeft ? -PLANE.maxBank : 0) + (input.rollRight ? PLANE.maxBank : 0);
  p.roll += (rollTarget - p.roll) * Math.min(1, dt * 4.0);
  const turnRate = -Math.sin(p.roll) * PLANE.turnRate * clamp(p.speed / PLANE.cruiseSpeed, 0.3, 1.4);
  p.heading = wrapAngle(p.heading + turnRate * dt);
  // Rudder trims the turn and fights the wind.
  if (input.rudderLeft) p.heading = wrapAngle(p.heading + dt * 0.25);
  if (input.rudderRight) p.heading = wrapAngle(p.heading - dt * 0.25);

  // --- speed: throttle pushes, drag and climb pull back, flaps add drag ---
  // Asymmetric response: throttle-up is brisk, but cutting the throttle only
  // lets the duster glide down slowly — a real plane does not brake in the air.
  const targetSpeed = p.throttle * PLANE.maxSpeed;
  const rate = targetSpeed > p.speed ? 0.35 : 0.06;
  let accel = (targetSpeed - p.speed) * rate;
  accel -= Math.sin(p.pitch) * 9.8 * 0.55; // climbing costs speed
  accel -= p.speed * PLANE.drag * 0.35;
  if (p.flaps) accel -= p.speed * 0.06; // flaps add modest drag, not a wall
  p.speed = Math.max(0, p.speed + accel * dt);

  // --- fuel ---
  if (p.throttle > 0.05 && !p.onGround) {
    p.fuel = Math.max(0, p.fuel - PLANE.fuelBurn * (0.4 + p.throttle * 0.6) * dt);
  }
  if (p.fuel <= 0 && p.throttle > 0) p.throttle = Math.max(0, p.throttle - dt * 0.5);

  // --- velocity in world space, plus wind drift ---
  const cp = Math.cos(p.pitch);
  const vx = Math.cos(p.heading) * cp * p.speed + w.x * 0.35;
  const vz = -Math.sin(p.heading) * cp * p.speed + w.z * 0.35;
  let vy = Math.sin(p.pitch) * p.speed;
  // Stall: below minimum speed the wings stop flying and the duster sinks.
  if (p.airborne && p.speed < PLANE.minSpeed) {
    vy -= (PLANE.minSpeed - p.speed) * 0.9;
  }
  // Flaps add a little lift at low speed (and drag, above).
  if (p.flaps && p.airborne) vy += 0.8;
  // Power-off sink: with the throttle closed a glider descends. At full
  // throttle the engine holds the altitude, so the sink fades with power.
  if (p.airborne) vy -= (1 - p.throttle) * 2.2;

  p.x += vx * dt;
  p.z += vz * dt;
  p.y += vy * dt;
  p.verticalSpeed = vy;

  // Keep the flight inside the mapped highlands; the ridges turn you back.
  const m = WORLD.halfSize - 120;
  if (p.x < -m || p.x > m || p.z < -m || p.z > m) {
    p.heading = wrapAngle(p.heading + Math.PI);
    p.x = clamp(p.x, -m, m);
    p.z = clamp(p.z, -m, m);
  }

  // --- ground contact ---
  const ground = heightAt(p.x, p.z);
  const agl = p.y - ground;
  if (agl <= 2.0) {
    const onStrip = isOnRunway(p.x, p.z);
    const level = Math.abs(p.roll) < 0.25 && Math.abs(p.pitch) < 0.18;
    if (p.airborne && onStrip && p.speed < PLANE.crashSpeed && level && vy > -6) {
      // Clean landing on the dirt strip.
      p.y = ground + 2.0;
      p.onGround = true;
      p.airborne = false;
      p.landed = true;
      p.pitch = 0;
      p.roll = 0;
      return { event: 'landed' };
    }
    if (p.airborne) {
      // Hit the ground anywhere else, or too fast / too steep: crash.
      p.crashed = true;
      p.y = ground + 1.2;
      return { event: 'crashed', onStrip };
    }
    // Still rolling on the ground: takeoff when fast enough.
    p.y = ground + 2.0;
    if (p.speed >= PLANE.takeoffSpeed && p.pitch > 0.05) {
      p.airborne = true;
      p.onGround = false;
      return { event: 'takeoff' };
    }
    // Rolling friction on the strip.
    if (!input.throttleUp) p.speed = Math.max(0, p.speed - 6 * dt);
  } else if (!p.airborne && agl > 3 && p.speed > PLANE.takeoffSpeed) {
    p.airborne = true;
    p.onGround = false;
    return { event: 'takeoff' };
  }
  return { event: null };
}

// Refuel + refill spray after a clean landing (the ground crew works fast).
export function refuel(p) {
  p.fuel = PLANE.fuelCapacity;
  p.spray = PLANE.sprayCapacity;
  p.landed = false;
}

export function altitudeAGL(p) {
  return Math.max(0, p.y - heightAt(p.x, p.z));
}
