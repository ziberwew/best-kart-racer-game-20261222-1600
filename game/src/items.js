// items.js — item boxes, the comeback-weighted roll, using each of the five
// items, and the live projectiles / dropped slicks they create.

import { ITEMS, ITEM_WEIGHTS_BY_POSITION, RACE } from './config.js';
import { applyBoost, hitKart } from './karts.js';
import { clamp } from './track.js';

export function rollItem(position, rng = Math.random) {
  const weights = ITEM_WEIGHTS_BY_POSITION[clamp(position - 1, 0, 7)];
  let total = 0;
  for (const id in weights) total += weights[id];
  let pick = rng() * total;
  for (const id in weights) {
    pick -= weights[id];
    if (pick <= 0) return id;
  }
  return 'turbo';
}

// Drive through a glowing crate to collect. One item held at a time.
export function checkItemPickups(state, kart, events) {
  if (kart.item || kart.finished) return;
  for (const box of state.track.itemBoxes) {
    if (!box.active) continue;
    const dx = kart.x - box.x, dy = kart.y - box.y;
    if (dx * dx + dy * dy < 36 * 36) {
      box.active = false;
      box.respawn = RACE.itemBoxRespawnSeconds;
      kart.item = rollItem(kart.position, state.rng);
      kart.itemHeldFor = 0;
      kart.ai.itemDelay = 0.8 + state.rng() * 2.6;
      events.push({ type: 'pickup', kart, item: kart.item, x: box.x, y: box.y });
      return;
    }
  }
}

export function updateItemBoxes(state, dt) {
  for (const box of state.track.itemBoxes) {
    box.spin += dt * 2.4;
    if (!box.active) {
      box.respawn -= dt;
      if (box.respawn <= 0) box.active = true;
    }
  }
}

export function kartAheadOf(state, kart, maxGap = 1400) {
  let best = null, bestGap = Infinity;
  for (const other of state.karts) {
    if (other === kart || other.finished) continue;
    const gap = other.progress - kart.progress;
    if (gap > 4 && gap < maxGap && gap < bestGap) { best = other; bestGap = gap; }
  }
  return best;
}

export function kartBehindOf(state, kart, maxGap = 700) {
  let best = null, bestGap = Infinity;
  for (const other of state.karts) {
    if (other === kart || other.finished) continue;
    const gap = kart.progress - other.progress;
    if (gap > 4 && gap < maxGap && gap < bestGap) { best = other; bestGap = gap; }
  }
  return best;
}

// Fire the held item. Returns an event describing what happened, or null.
export function useItem(state, kart) {
  if (!kart.item || kart.spinTimer > 0 || kart.finished) return null;
  const id = kart.item;
  kart.item = null;
  const fx = Math.cos(kart.heading), fy = Math.sin(kart.heading);
  switch (id) {
    case 'turbo':
      applyBoost(kart, 1.5, 1.0);
      return { type: 'boost', kart, item: id };
    case 'aegis':
      kart.shield = true;
      return { type: 'shield', kart, item: id };
    case 'magnet':
      kart.magnetTimer = 2.4;
      applyBoost(kart, 0.7, 0.55);
      return { type: 'magnet', kart, item: id };
    case 'slick': {
      const slick = {
        x: kart.x - fx * 46, y: kart.y - fy * 46,
        owner: kart.id, age: 0, life: 26, radius: 27,
      };
      state.slicks.push(slick);
      return { type: 'slick', kart, item: id, x: slick.x, y: slick.y };
    }
    case 'seeker': {
      const target = kartAheadOf(state, kart);
      const orb = {
        x: kart.x + fx * 44, y: kart.y + fy * 44,
        heading: kart.heading, speed: 640,
        owner: kart.id, targetId: target ? target.id : -1,
        age: 0, life: 4.2, radius: 17,
      };
      state.orbs.push(orb);
      return { type: 'seeker', kart, item: id, x: orb.x, y: orb.y };
    }
    default:
      return null;
  }
}

// Magnet Coil: while active, pull toward the kart ahead and close the gap.
export function applyMagnetPull(state, kart, dt) {
  if (kart.magnetTimer <= 0) return;
  const target = kartAheadOf(state, kart, 900);
  if (!target) { applyBoost(kart, 0.2, 0.4); return; }
  const dx = target.x - kart.x, dy = target.y - kart.y;
  const dist = Math.hypot(dx, dy) || 1;
  const pull = 430 * clamp(dist / 320, 0.25, 1);
  kart.vx += (dx / dist) * pull * dt;
  kart.vy += (dy / dist) * pull * dt;
}

export function updateOrbs(state, dt, events) {
  for (const orb of state.orbs) {
    orb.age += dt;
    const target = state.karts[orb.targetId];
    if (target && !target.finished) {
      const want = Math.atan2(target.y - orb.y, target.x - orb.x);
      let diff = want - orb.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      orb.heading += clamp(diff, -3.4 * dt, 3.4 * dt);
    }
    orb.x += Math.cos(orb.heading) * orb.speed * dt;
    orb.y += Math.sin(orb.heading) * orb.speed * dt;
    for (const kart of state.karts) {
      if (kart.id === orb.owner && orb.age < 0.45) continue;
      if (kart.finished) continue;
      const dx = kart.x - orb.x, dy = kart.y - orb.y;
      if (dx * dx + dy * dy < (orb.radius + 20) ** 2) {
        const result = hitKart(kart, orb);
        events.push({ type: result === 'blocked' ? 'blocked' : 'hit', kart, x: orb.x, y: orb.y, by: orb.owner });
        orb.life = 0;
        break;
      }
    }
  }
  state.orbs = state.orbs.filter((o) => o.age < o.life);
}

export function updateSlicks(state, dt, events) {
  for (const slick of state.slicks) {
    slick.age += dt;
    for (const kart of state.karts) {
      if (kart.finished || kart.spinTimer > 0) continue;
      if (kart.id === slick.owner && slick.age < 1.1) continue;
      const dx = kart.x - slick.x, dy = kart.y - slick.y;
      if (dx * dx + dy * dy < (slick.radius + 15) ** 2) {
        const result = hitKart(kart, slick);
        events.push({ type: result === 'blocked' ? 'blocked' : 'hit', kart, x: slick.x, y: slick.y, by: slick.owner });
        slick.life = 0;
        break;
      }
    }
  }
  state.slicks = state.slicks.filter((s) => s.age < s.life);
}

export function itemDef(id) { return ITEMS[id] || null; }
