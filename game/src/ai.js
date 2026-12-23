// ai.js — rival drivers. Each AI aims at a point on the smoothed racing line
// ahead of it, brakes for the curvature it can see coming, drifts the sharp
// corners for boost, dodges slicks, takes the shortcut when it is behind,
// and spends items with intent. Mild rubber-banding keeps the pack honest.

import { TUNING } from './config.js';
import { pointAt, clamp, angleDiff } from './track.js';
import { kartAheadOf, kartBehindOf } from './items.js';

export function aiInput(state, kart, dt) {
  const track = state.track;
  const lookahead = 95 + Math.abs(kart.speedF) * 0.42;
  const here = pointAt(track, kart.s, 0);

  // Racing-line target with a per-driver bias, plus slick avoidance.
  let latTarget = clamp(here.racingLat + kart.ai.latBias, -(track.def.halfWidth - 34), track.def.halfWidth - 34);
  for (const slick of state.slicks) {
    const dx = slick.x - kart.x, dy = slick.y - kart.y;
    const ahead = dx * Math.cos(kart.heading) + dy * Math.sin(kart.heading);
    if (ahead > 0 && ahead < 150 && Math.hypot(dx, dy) < 170) {
      latTarget += (kart.lat >= 0 ? 1 : -1) * 58;
    }
  }
  // Trailing AI sometimes dives for the shortcut; leaders defend the line.
  const sc = track.shortcut;
  const nearShortcutEntry = kart.s > sc.fromS - 260 && kart.s < sc.fromS + 40;
  if (nearShortcutEntry && kart.position >= 5 && (kart.id + kart.lap) % 2 === 0) {
    const entry = sc.pts[2];
    return steerToward(kart, entry.x, entry.y, 1, false);
  }
  if (kart.onShortcut) {
    const exit = sc.pts[sc.pts.length - 3];
    return steerToward(kart, exit.x, exit.y, 1, false);
  }

  const target = pointAt(track, kart.s + lookahead, latTarget);
  const wobble = Math.sin(state.time * 0.7 + kart.ai.wobble) * 0.03;
  const want = Math.atan2(target.y - kart.y, target.x - kart.x) + wobble;
  const diff = angleDiff(want, kart.heading);
  const steer = clamp(diff * 2.3, -1, 1);

  // Corner speed from the sharpest curvature in the next stretch.
  const curve = Math.abs(here.curveAhead);
  let cornerSpeed = clamp(452 - curve * 82000, 205, TUNING.topSpeed);
  cornerSpeed *= kart.skill;
  // Rubber band: far behind the player gains a little, far ahead eases off.
  const gapToPlayer = state.player.progress - kart.progress;
  const band = clamp(gapToPlayer / 2600, -0.045, 0.06);
  cornerSpeed *= 1 + band;
  if (kart.boostTimer > 0) cornerSpeed = TUNING.boostTopSpeed;

  let throttle = 1;
  if (kart.speedF > cornerSpeed + 26) throttle = -0.65;
  else if (kart.speedF > cornerSpeed) throttle = 0;
  if (Math.abs(diff) > 1.15 && kart.speedF > 130) throttle = -0.4; // badly sideways: gather it up
  if (!kart.onRoad) throttle = Math.max(throttle, 0.85);           // power out of the rough

  const sharpCorner = curve > 0.0027 && kart.speedF > 300;
  const drift = sharpCorner && Math.abs(steer) > 0.45;

  return { throttle, steer, drift, useItem: aiWantsItem(state, kart, dt) };
}

function steerToward(kart, x, y, throttle, drift) {
  const want = Math.atan2(y - kart.y, x - kart.x);
  const diff = angleDiff(want, kart.heading);
  return { throttle, steer: clamp(diff * 2.3, -1, 1), drift, useItem: false };
}

function aiWantsItem(state, kart, dt) {
  if (!kart.item || state.phase !== 'racing') return false;
  kart.ai.itemDelay -= dt;
  if (kart.ai.itemDelay > 0) return false;
  switch (kart.item) {
    case 'seeker': return !!kartAheadOf(state, kart, 950);
    case 'slick': return !!kartBehindOf(state, kart, 420) || kart.itemHeldFor > 7;
    case 'magnet': return !!kartAheadOf(state, kart, 800);
    case 'turbo': return kart.onRoad || kart.itemHeldFor > 5;
    case 'aegis': return true;
    default: return true;
  }
}
