// race.js — race progression rules, kept apart from rendering and input:
// lap-crossing detection, classification order, finish handling and the
// slipstream draft that rewards following a rival closely.

import { RACE } from './config.js';
import { applyBoost } from './karts.js';

// Did this kart just cross the start line forwards? Returns 'lap' for a
// normal lap, 'finish' when the final lap completes, 'back' for reversing
// back over the line, or null.
export function detectLapCrossing(kart, prevS, s, trackLength) {
  if (prevS > trackLength * 0.82 && s < trackLength * 0.18 && kart.speedF > 0) {
    return kart.lap >= RACE.laps ? 'finish' : 'lap';
  }
  if (prevS < trackLength * 0.18 && s > trackLength * 0.82 && kart.speedF < -10 && kart.lap > 1) {
    return 'back';
  }
  return null;
}

// Classification: finishers first by finish time, then by race progress.
export function classificationOrder(karts) {
  return [...karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
}

export function assignPositions(karts) {
  classificationOrder(karts).forEach((kart, i) => { kart.position = i + 1; });
}

// Slipstream: tuck in behind a rival (ahead, close, roughly aligned) and
// the draft builds; a full charge pops a short boost to slingshot past.
// Returns true while drafting so the HUD and particles can show it.
export function applySlipstream(state, kart, dt) {
  kart.slipstream = Math.max(0, (kart.slipstream || 0) - dt * 0.7);
  if (kart.finished || kart.spinTimer > 0 || kart.speedF < 240) return false;
  const fx = Math.cos(kart.heading), fy = Math.sin(kart.heading);
  for (const other of state.karts) {
    if (other === kart || other.finished) continue;
    const dx = other.x - kart.x, dy = other.y - kart.y;
    const ahead = dx * fx + dy * fy;
    const side = Math.abs(dx * -fy + dy * fx);
    if (ahead > 34 && ahead < 150 && side < 30) {
      kart.slipstream += dt * 1.15;
      kart.drafting = true;
      if (kart.slipstream >= 1) {
        kart.slipstream = 0;
        applyBoost(kart, 0.85, 0.85);
        kart.slipstreamPop = 0.6;
      }
      return true;
    }
  }
  kart.drafting = false;
  return false;
}
