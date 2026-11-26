// game.js — the state machine: title → flying → debrief → next sortie → done.
// Owns sorties, ring detection, spray coverage, scoring, particles, messages
// and the three save slots (localStorage).

import { WORLD, SORTIES, SCORE, PLANE, SAVE_KEY, BEST_KEY } from './config.js';
import { makePlane, stepPlane, refuel, altitudeAGL } from './physics.js';
import { buildRings, makeFieldState, fieldCoverage, sprayAt, heightAt } from './terrain.js';
import { clamp } from './random.js';

export const STATES = {
  TITLE: 'title',
  FLYING: 'flying',
  PAUSED: 'paused',
  DEBRIEF: 'debrief',
  CAMPAIGN_END: 'campaignEnd',
};

export class Game {
  constructor(sound) {
    this.sound = sound;
    this.state = STATES.TITLE;
    this.time = 0;
    this.sortieIndex = 0;
    this.sortie = SORTIES[0];
    this.plane = makePlane();
    this.rings = [];
    this.fieldState = null;
    this.score = 0;
    this.best = this.loadBest();
    this.saves = this.loadSaves();
    this.messages = [];
    this.particles = [];
    this.spraying = false;
    this.debrief = null;
    this.ringCombo = 0;
    this.ringsPassed = 0;
    this.crashed = false;
    this.landedClean = false;
    this.fuelWarningShown = false;
    this.sortieTime = 0;
    this.cameraMode = 'chase';
    this.startSortie(0);
  }

  // ---- persistence ----
  loadBest() {
    try { return Number(localStorage.getItem(BEST_KEY) || 0) || 0; } catch { return 0; }
  }
  saveBest() {
    if (this.score > this.best) {
      this.best = this.score;
      try { localStorage.setItem(BEST_KEY, String(this.best)); } catch { /* private mode */ }
    }
  }
  loadSaves() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return [null, null, null];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [null, null, null];
    } catch { return [null, null, null]; }
  }
  saveSlot(slot, data) {
    this.saves[slot] = data;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.saves)); } catch { /* ignore */ }
  }

  // ---- sortie lifecycle ----
  startSortie(index) {
    this.sortieIndex = index;
    this.sortie = SORTIES[index];
    this.plane = makePlane();
    this.plane.gustPhase = index * 1.7 + 0.6;
    this.rings = buildRings(this.sortie, 1000 + index * 37);
    this.fieldState = makeFieldState(WORLD.fields[this.sortie.field]);
    this.messages = [];
    this.particles = [];
    this.spraying = false;
    this.ringCombo = 0;
    this.ringsPassed = 0;
    this.crashed = false;
    this.landedClean = false;
    this.fuelWarningShown = false;
    this.sortieTime = 0;
    this.debrief = null;
    this.addMessage(`SORTIE ${this.sortie.n} — ${this.sortie.name.toUpperCase()}`, '#ffe9b0', 30);
    this.addMessage(this.sortie.brief, 'rgba(255,240,210,0.9)', 16);
  }

  addMessage(text, color = '#ffe9b0', size = 22) {
    this.messages.push({ text, color, size, life: 3.2 });
    if (this.messages.length > 4) this.messages.shift();
  }

  // ---- per-frame update ----
  update(input, dt) {
    this.time += dt;
    for (const m of this.messages) m.life -= dt;
    this.messages = this.messages.filter((m) => m.life > 0);
    this.updateParticles(dt);

    if (this.state === STATES.TITLE) {
      if (input.confirm || input.anyGesture) {
        this.sound.ensure();
        this.state = STATES.FLYING;
      }
      return;
    }
    if (this.state === STATES.DEBRIEF) {
      if (input.confirm) this.nextAfterDebrief();
      return;
    }
    if (this.state === STATES.CAMPAIGN_END) {
      if (input.restart) {
        this.score = 0;
        this.startSortie(0);
        this.state = STATES.FLYING;
      }
      return;
    }
    if (this.state === STATES.PAUSED) {
      if (input.pause || input.confirm) this.state = STATES.FLYING;
      if (input.restart) { this.startSortie(this.sortieIndex); this.state = STATES.FLYING; }
      return;
    }
    // FLYING
    if (input.pause) { this.state = STATES.PAUSED; return; }
    if (input.restart) { this.startSortie(this.sortieIndex); return; }
    if (input.camera) this.cameraMode = this.cameraMode === 'chase' ? 'low' : 'chase';
    if (input.mute) this.sound.toggleMute();
    if (input.anyGesture) this.sound.ensure();

    this.sortieTime += dt;
    const p = this.plane;
    const res = stepPlane(p, input, this.sortie, dt, this.time);
    if (res.event === 'takeoff') this.addMessage('AIRBORNE — GEAR UP, EYES ON THE RINGS', '#8dff6e');
    if (res.event === 'landed') this.onLanded();
    if (res.event === 'crashed') this.onCrashed(res.onStrip);

    // Ring detection: crossing the ring's plane within its radius.
    const next = this.rings.find((r) => !r.passed);
    if (next && p.airborne) {
      const relBefore = this._ringRel;
      const relNow = (p.x - next.x) * next.nx + (p.z - next.z) * next.nz;
      if (relBefore !== undefined && relBefore < 0 && relNow >= 0) {
        const dy = p.y - next.y;
        const perp = Math.abs((p.x - next.x) * -next.nz + (p.z - next.z) * next.nx);
        const dist = Math.hypot(dy, perp);
        if (dist < next.radius) {
          next.passed = true;
          this.ringsPassed++;
          this.ringCombo++;
          const pts = SCORE.ring + SCORE.ringCombo * (this.ringCombo - 1);
          this.score += pts;
          this.sound.chime();
          this.addMessage(`RING ${this.ringsPassed}/${this.rings.length}  +${pts}`, '#8dff6e', 26);
          this.burstParticles(next.x, next.y, next.z, 26, 'rgba(255, 200, 90, 0.9)');
        } else {
          this.ringCombo = 0;
        }
      }
      this._ringRel = relNow;
    }

    // Spraying: hold SPACE low over the target field.
    const agl = altitudeAGL(p);
    const overField = this.fieldState && this._overField(p.x, p.z);
    const wantSpray = input.spray && p.airborne && p.spray > 0 && agl < PLANE.sprayCeiling;
    this.spraying = wantSpray && overField;
    if (wantSpray && p.spray > 0) {
      p.spray = Math.max(0, p.spray - PLANE.sprayRate * dt);
      if (overField) {
        const gained = sprayAt(this.fieldState, p.x, p.z, PLANE.sprayRate * dt * 0.12);
        if (gained > 0 && Math.random() < 0.5) this.sprayParticles(p);
      }
    }
    if (p.spray <= 0 && input.spray && !this._sprayEmptyWarned) {
      this._sprayEmptyWarned = true;
      this.addMessage('SPRAY TANK EMPTY — LAND TO REFILL', '#ff6b5e');
    }
    if (p.spray > 5) this._sprayEmptyWarned = false;

    // Low fuel warning.
    if (p.fuel < 20 && !this.fuelWarningShown) {
      this.fuelWarningShown = true;
      this.addMessage('LOW FUEL — HEAD FOR THE DIRT STRIP', '#ff6b5e', 24);
    }
    if (p.fuel <= 0 && p.airborne) {
      this.addMessage('OUT OF FUEL — GLIDE HER DOWN', '#ff6b5e', 24);
    }

    // Sortie complete: all rings + target coverage, then land (or auto-end on
    // crash / fuel-out on the ground).
    const coverage = fieldCoverage(this.fieldState);
    if (this.ringsPassed === this.rings.length && coverage >= this.sortie.target && !this._sortieDone) {
      this._sortieDone = true;
      this.addMessage('TARGET COVERED — BRING HER HOME TO THE STRIP', '#8dff6e', 24);
    }

    // Audio follows the flight.
    this.sound.update({
      throttle: p.throttle,
      speed: p.speed,
      spraying: this.spraying,
      flying: p.airborne || p.speed > 2,
    });
  }

  _overField(x, z) {
    const f = WORLD.fields[this.sortie.field];
    return x >= f.x - f.w / 2 && x <= f.x + f.w / 2 && z >= f.z - f.d / 2 && z <= f.z + f.d / 2;
  }

  onLanded() {
    this.landedClean = true;
    this.sound.thud();
    refuel(this.plane);
    this.addMessage('CLEAN LANDING — REFUELLED & RESPRAYED', '#8dff6e', 24);
    // Landing ends the sortie once the objectives are met.
    const coverage = fieldCoverage(this.fieldState);
    if (this.ringsPassed === this.rings.length && coverage >= this.sortie.target) {
      this.endSortie(false);
    } else if (this.ringsPassed === this.rings.length && coverage < this.sortie.target) {
      this.addMessage(`NOT DONE YET — SPRAY ${Math.round(coverage)}% / ${this.sortie.target}%`, '#ffd27a', 22);
    }
  }

  onCrashed(onStrip) {
    this.crashed = true;
    this.sound.thud();
    this.addMessage(onStrip ? 'HARD LANDING — THE DUSTER IS DOWN' : 'CRASHED INTO THE HILLSIDE', '#ff6b5e', 26);
    this.burstParticles(this.plane.x, this.plane.y + 2, this.plane.z, 40, 'rgba(90, 70, 50, 0.9)');
    setTimeout(() => this.endSortie(true), 1400);
  }

  endSortie(crashed) {
    if (this.state !== STATES.FLYING) return;
    const coverage = Math.round(fieldCoverage(this.fieldState));
    const ringScore = this.ringsPassed * SCORE.ring;
    const coverageScore = Math.round(coverage * SCORE.coveragePoint * (crashed ? 0.5 : 1));
    const landingScore = this.landedClean && !crashed ? SCORE.landing : 0;
    const fuelBonus = this.landedClean && !crashed ? Math.round(this.plane.fuel * SCORE.landingBonusPerFuel) : 0;
    const perfectBonus = coverage >= 95 && !crashed ? SCORE.perfectSpray : 0;
    const crashPenalty = crashed ? SCORE.crashPenalty : 0;
    const sortieScore = ringScore + coverageScore + landingScore + fuelBonus + perfectBonus + crashPenalty;
    this.score += coverageScore + landingScore + fuelBonus + perfectBonus + crashPenalty;
    this.saveBest();
    this.saveSlot(this.sortieIndex % 3, {
      sortie: this.sortie.n,
      score: this.score,
      coverage,
      rings: this.ringsPassed,
      time: new Date().toISOString(),
    });
    this.debrief = {
      title: crashed ? 'SORTIE LOST' : `SORTIE ${this.sortie.n} COMPLETE`,
      ringsPassed: this.ringsPassed,
      ringsTotal: this.rings.length,
      ringScore,
      coverage,
      coverageScore,
      landed: this.landedClean && !crashed,
      landingScore,
      fuelLeft: Math.round(this.plane.fuel),
      fuelBonus,
      crashed,
      crashPenalty,
      sortieScore,
      totalScore: this.score,
      lastSortie: this.sortieIndex >= SORTIES.length - 1,
    };
    this.state = STATES.DEBRIEF;
  }

  nextAfterDebrief() {
    if (this.sortieIndex >= SORTIES.length - 1) {
      this.state = STATES.CAMPAIGN_END;
      return;
    }
    this.startSortie(this.sortieIndex + 1);
    this.state = STATES.FLYING;
  }

  // ---- particles ----
  burstParticles(x, y, z, n, color) {
    for (let i = 0; i < n; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 12,
        y: y + (Math.random() - 0.5) * 12,
        z: z + (Math.random() - 0.5) * 12,
        vx: (Math.random() - 0.5) * 8,
        vy: (Math.random() - 0.5) * 8,
        vz: (Math.random() - 0.5) * 8,
        life: 1,
        size: 2 + Math.random() * 3,
        color,
      });
    }
  }

  sprayParticles(p) {
    for (let i = 0; i < 3; i++) {
      this.particles.push({
        x: p.x - Math.cos(p.heading) * 8 + (Math.random() - 0.5) * 10,
        y: p.y - 3 - Math.random() * 2,
        z: p.z + Math.sin(p.heading) * 8 + (Math.random() - 0.5) * 10,
        vx: 0, vy: -6, vz: 0,
        life: 1,
        size: 1.5 + Math.random() * 2,
        color: 'rgba(210, 245, 190, 0.9)',
      });
    }
  }

  updateParticles(dt) {
    for (const pt of this.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      pt.life -= dt * 0.9;
      if (pt.y < heightAt(pt.x, pt.z)) pt.life = 0;
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);
    if (this.particles.length > 400) this.particles.splice(0, this.particles.length - 400);
  }
}
