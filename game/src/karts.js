// karts.js — kart state and the arcade driving model: throttle, steering,
// grip, drifting with a chargeable boost, off-road drag, spins and boosts.
// Velocity is split into forward/lateral parts; lateral grip is what makes
// a drift slide and then bite.

import { RACERS, TUNING, RACE } from './config.js';
import { pointAt, clamp } from './track.js';

export function createKart(rosterIndex, track) {
  const r = RACERS[rosterIndex];
  // Two-column starting grid just behind the start line, pole on the inside.
  const row = Math.floor(rosterIndex / 2);
  const col = rosterIndex % 2;
  const s = track.length - 70 - row * 64;
  const lat = col === 0 ? -42 : 42;
  const p = pointAt(track, s, lat);
  return {
    id: rosterIndex, name: r.name, driver: r.driver,
    body: r.body, accent: r.accent, stripe: r.stripe, skill: r.skill,
    isPlayer: rosterIndex === 0,
    x: p.x, y: p.y, heading: p.angle, vx: 0, vy: 0, speedF: 0,
    steerVis: 0, wheelSpin: 0,
    index: p.index, s, lat, lap: 1, progress: s - track.length,
    position: rosterIndex + 1, finished: false, finishTime: 0,
    onRoad: true, onShortcut: false, kerb: false,
    drifting: false, driftDir: 0, driftCharge: 0, driftTier: 0,
    boostTimer: 0, boostPower: 0, spinTimer: 0, spinDir: 1,
    shield: false, item: null, itemHeldFor: 0, magnetTimer: 0,
    hitFlash: 0, bumpCooldown: 0, wrongWay: false,
    ai: { latBias: (rosterIndex % 3 - 1) * 22, itemDelay: 0, wobble: rosterIndex * 1.7 },
  };
}

export function createGrid(track) {
  return RACERS.map((_, i) => createKart(i, track));
}

// input: { throttle: -1..1, steer: -1..1, drift: bool }
export function stepKart(kart, input, dt, locked) {
  const fx = Math.cos(kart.heading), fy = Math.sin(kart.heading);
  const nx = -fy, ny = fx;
  let vf = kart.vx * fx + kart.vy * fy;
  let vl = kart.vx * nx + kart.vy * ny;

  if (kart.spinTimer > 0) {
    kart.spinTimer -= dt;
    kart.heading += kart.spinDir * 9.5 * dt * Math.min(1, kart.spinTimer + 0.35);
    vf *= Math.exp(-2.6 * dt);
    vl *= Math.exp(-2.6 * dt);
    kart.drifting = false; kart.driftCharge = 0; kart.driftTier = 0;
  } else if (!locked) {
    const boosting = kart.boostTimer > 0;
    let top = boosting ? TUNING.boostTopSpeed : TUNING.topSpeed * (kart.isPlayer ? 1 : kart.skill);
    if (!kart.onRoad) top = Math.min(top, TUNING.offroadTopSpeed);
    if (kart.magnetTimer > 0) top = Math.max(top, 500);

    if (input.throttle > 0) {
      const headroom = clamp(1 - vf / (top * 1.12), 0, 1);
      vf += TUNING.engineAccel * input.throttle * (0.35 + 0.65 * headroom) * dt;
    } else if (input.throttle < 0) {
      if (vf > 12) vf += TUNING.brakeAccel * input.throttle * dt;
      else vf = Math.max(vf + TUNING.engineAccel * 0.55 * input.throttle * dt, -TUNING.reverseMaxSpeed);
    }
    if (boosting) {
      kart.boostTimer -= dt;
      const boostHeadroom = clamp(1 - vf / (TUNING.boostTopSpeed * 1.04), 0, 1);
      vf += TUNING.boostAccel * kart.boostPower * boostHeadroom * dt;
      if (vf > TUNING.boostTopSpeed + 30) vf = Math.max(TUNING.boostTopSpeed + 30, vf - 420 * dt);
    }
    const drag = input.throttle === 0 ? TUNING.coastDrag : TUNING.drag;
    vf -= vf * drag * dt * (kart.onRoad ? 1 : 2.1);
    if (vf > top && !boosting) vf = Math.max(top, vf - 260 * dt);
    if (!kart.onRoad && vf > TUNING.offroadTopSpeed) vf = Math.max(TUNING.offroadTopSpeed, vf - 340 * dt);

    // Steering authority grows with speed, then eases off at the very top.
    const speedFactor = clamp(Math.abs(vf) / 190, 0, 1) * (1 - clamp((Math.abs(vf) - 400) / 700, 0, 0.25));
    const wantDrift = input.drift && Math.abs(vf) > TUNING.driftMinSpeed && Math.abs(input.steer) > 0.25;
    if (wantDrift && !kart.drifting) {
      kart.drifting = true;
      kart.driftDir = Math.sign(input.steer);
      kart.driftCharge = 0;
    }
    if (kart.drifting) {
      if (!input.drift || Math.abs(vf) < 150) {
        releaseDriftBoost(kart);
      } else {
        kart.driftCharge += dt;
        kart.driftTier = kart.driftCharge >= TUNING.driftTier2Seconds ? 2
          : kart.driftCharge >= TUNING.driftTier1Seconds ? 1 : 0;
        // Counter-steer keeps the slide alive without spinning out.
        const steer = kart.driftDir * 0.72 + input.steer * 0.55;
        kart.heading += clamp(steer, -1.25, 1.25) * TUNING.steerRate * TUNING.driftSteerBonus *
          speedFactor * Math.sign(vf || 1) * dt;
        vf -= vf * 0.16 * dt;
      }
    }
    if (!kart.drifting) {
      kart.heading += input.steer * TUNING.steerRate * speedFactor * Math.sign(vf || 1) * dt;
    }
    kart.steerVis += (input.steer - kart.steerVis) * Math.min(1, dt * 10);
  }

  const grip = kart.drifting ? TUNING.driftGrip : TUNING.grip;
  vl *= Math.exp(-grip * dt);
  const nfx = Math.cos(kart.heading), nfy = Math.sin(kart.heading);
  kart.vx = nfx * vf - nfy * vl;
  kart.vy = nfy * vf + nfx * vl;
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.speedF = vf;
  kart.wheelSpin += vf * dt * 0.09;
  if (kart.hitFlash > 0) kart.hitFlash -= dt;
  if (kart.immuneTimer > 0) kart.immuneTimer -= dt;
  if (kart.bumpCooldown > 0) kart.bumpCooldown -= dt;
  if (kart.magnetTimer > 0) kart.magnetTimer -= dt;
  if (kart.item) kart.itemHeldFor += dt;
}

function releaseDriftBoost(kart) {
  if (kart.driftTier === 2) applyBoost(kart, 1.15, 1.0);
  else if (kart.driftTier === 1) applyBoost(kart, 0.65, 0.8);
  kart.drifting = false;
  kart.driftCharge = 0;
  kart.driftTier = 0;
}

export function applyBoost(kart, seconds, power = 1) {
  kart.boostTimer = Math.max(kart.boostTimer, seconds);
  kart.boostPower = Math.max(kart.boostPower, power);
}

// A hit spins the kart exactly once — unless the Aegis Bubble eats it.
// After a spin the kart is briefly immune (blinking) so a second item in
// the same pile-up cannot chain-stun it.
// Returns 'spun', 'blocked' or 'ignored' so callers can play the right sound.
export function hitKart(kart, source) {
  if (kart.spinTimer > 0 || kart.finished || (kart.immuneTimer || 0) > 0) return 'ignored';
  if (kart.shield) {
    kart.shield = false;
    kart.hitFlash = 0.25;
    return 'blocked';
  }
  kart.spinTimer = RACE.spinSeconds;
  kart.immuneTimer = RACE.spinSeconds + 1.1;
  kart.spinDir = source && source.x !== undefined
    ? (Math.sign((source.x - kart.x) * Math.sin(kart.heading) -
                 (source.y - kart.y) * Math.cos(kart.heading)) || 1)
    : 1;
  kart.boostTimer = 0;
  kart.hitFlash = 0.3;
  return 'spun';
}

// Kart-to-kart contact: soft circle push-apart with a little speed exchange,
// so a pack jostles instead of stacking.
export function resolveKartCollisions(karts) {
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = TUNING.kartRadius * 2;
      if (dist > 0.01 && dist < minDist) {
        const push = (minDist - dist) / 2;
        const ux = dx / dist, uy = dy / dist;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
        const rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
        if (rel < 0) {
          const impulse = -rel * 0.42;
          a.vx -= ux * impulse; a.vy -= uy * impulse;
          b.vx += ux * impulse; b.vy += uy * impulse;
          if (Math.abs(rel) > 90) { a.bumpCooldown = 0.2; b.bumpCooldown = 0.2; }
        }
      }
    }
  }
}

export function speedKmh(kart) {
  return Math.round(Math.abs(kart.speedF) * 0.32);
}
