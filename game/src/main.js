// main.js — Slipstream GP race director. Owns the game state, runs the
// fixed-step simulation (inputs -> physics -> surface/laps -> items ->
// positions), the chase camera, event effects (particles, banners, sound)
// and the ?shot= staging used to photograph the real game for screenshots.

import { TRACKS, RACE } from './config.js';
import { buildTrack, surfaceAt, pointAt, clamp, angleDiff } from './track.js';
import { createGrid, stepKart, resolveKartCollisions, applyBoost } from './karts.js';
import {
  checkItemPickups, updateItemBoxes, useItem, updateOrbs, updateSlicks,
  applyMagnetPull, itemDef,
} from './items.js';
import { aiInput } from './ai.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { prerenderTrack, drawWorld, drawKart, emitParticles, updateParticles } from './render.js';
import { drawHud, drawCountdown, drawPause, drawPodium, buttonAt, ordinal } from './hud.js';
import { detectLapCrossing, assignPositions, applySlipstream } from './race.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const input = createInput(canvas);
const audio = createAudio();
const trackCache = new Map();

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getTrack(index) {
  if (!trackCache.has(index)) {
    const track = buildTrack(TRACKS[index]);
    trackCache.set(index, { track, prerender: prerenderTrack(track) });
  }
  const cached = trackCache.get(index);
  // Fresh item boxes each race; geometry and pre-render are shared.
  cached.track.itemBoxes.forEach((box) => { box.active = true; box.respawn = 0; });
  return cached;
}

function newRace(trackIndex, seed = (Math.random() * 1e9) | 0) {
  const { track, prerender } = getTrack(trackIndex);
  const karts = createGrid(track);
  const state = {
    track, prerender, trackIndex, karts, player: karts[0],
    phase: 'countdown', countdown: RACE.countdownSeconds, lastBeep: 99,
    time: 0, raceTime: 0, paused: false, frozen: false,
    orbs: [], slicks: [], particles: [], banner: null,
    rng: mulberry(seed), autopilot: true, finishAt: 0, shake: 0,
    camX: karts[0].x, camY: karts[0].y, camAngle: -karts[0].heading - Math.PI / 2,
    shortcutAnnouncedLap: 0,
  };
  updatePositions(state);
  return state;
}

let state = newRace(0);
const params = new URLSearchParams(location.search);
if (params.has('shot')) stageShot(params.get('shot'));
else if (params.get('track') === '2') state = newRace(1);

function setBanner(text, color = '#ffcf3f', seconds = 1.9) {
  state.banner = { text, color, until: state.time + seconds };
}

function updatePositions(s) {
  assignPositions(s.karts);
}

function handleEvents(events) {
  for (const ev of events) {
    const isPlayer = ev.kart && ev.kart.isPlayer;
    switch (ev.type) {
      case 'pickup':
        emitParticles(state, ev.x, ev.y, 16, { color: ['#ffe45e', '#ff9d2e', '#ffffff'], speed: 130, size: 4.5 });
        if (isPlayer) {
          audio.pickup();
          const def = itemDef(ev.item);
          setBanner(`${def.glyph} ${def.name.toUpperCase()}!`, def.color, 1.5);
        }
        break;
      case 'boost':
        emitParticles(state, ev.kart.x, ev.kart.y, 22, { color: ['#ffb02e', '#fff3b0', '#ff7a45'], speed: 160, size: 5 });
        if (isPlayer) audio.boost();
        break;
      case 'seeker':
        if (isPlayer) { audio.fire(); setBanner('◎ SEEKER ORB AWAY!', '#ff4d6d', 1.4); }
        break;
      case 'slick':
        emitParticles(state, ev.x, ev.y, 10, { color: ['#7ee63b', '#bfff8c'], speed: 80, size: 4 });
        if (isPlayer) audio.drop();
        break;
      case 'shield':
        if (isPlayer) { audio.shield(); setBanner('◍ AEGIS BUBBLE UP', '#4dc9ff', 1.4); }
        break;
      case 'magnet':
        if (isPlayer) { audio.magnet(); setBanner('∩ MAGNET COIL ON!', '#c792ff', 1.4); }
        break;
      case 'hit':
        emitParticles(state, ev.x, ev.y, 26, { color: ['#ffe45e', '#ff4d6d', '#ffffff'], speed: 190, size: 5 });
        if (isPlayer) { audio.hit(); state.shake = 9; setBanner('💫 SPUN OUT!', '#ff4d6d', 1.6); }
        else if (ev.by === 0) setBanner(`DIRECT HIT ON ${ev.kart.name}!`, '#37e08b', 1.6);
        break;
      case 'blocked':
        emitParticles(state, ev.x, ev.y, 18, { color: ['#4dc9ff', '#ffffff'], speed: 150, size: 4.5 });
        if (isPlayer) { audio.blocked(); setBanner('◍ SHIELD BLOCKED IT!', '#4dc9ff', 1.6); }
        break;
      default:
        break;
    }
  }
}

function updateKartSurface(kart) {
  const prevS = kart.s;
  const surf = surfaceAt(state.track, kart.x, kart.y, kart.index);
  kart.index = surf.index;
  kart.s = surf.s;
  kart.lat = surf.lat;
  kart.onRoad = surf.onRoad;
  kart.onShortcut = surf.onShortcut;
  kart.kerb = surf.kerb;
  const L = state.track.length;
  if (state.phase === 'racing' || state.phase === 'finishing') {
    const crossing = detectLapCrossing(kart, prevS, surf.s, L);
    if (crossing === 'lap' || crossing === 'finish') {
      kart.lap += 1;
      if (crossing === 'finish' && !kart.finished) {
        kart.finished = true;
        kart.finishTime = state.raceTime;
        if (kart.isPlayer) {
          state.phase = 'finishing';
          state.finishAt = state.time + 1.5;
          setBanner('🏁 FINISH!', '#37e08b', 1.6);
          audio.finish(kart.position === 1);
          emitParticles(state, kart.x, kart.y, 60,
            { color: ['#ffcf3f', '#ff5fa2', '#37e0ff', '#37e08b'], speed: 260, size: 5.5, life: 1.1 });
        }
      } else if (kart.isPlayer && kart.lap === RACE.laps) {
        setBanner('🔔 FINAL LAP!', '#ffcf3f', 2.1);
        audio.lap(true);
      } else if (kart.isPlayer && kart.lap > 1) {
        setBanner(`LAP ${kart.lap}/${RACE.laps}`, '#ffffff', 1.5);
        audio.lap(false);
      }
    } else if (crossing === 'back') {
      kart.lap -= 1;
    }
  }
  kart.progress = (kart.lap - 1) * L + surf.s;
  const sample = state.track.samples[surf.index];
  const facing = Math.cos(kart.heading) * sample.tx + Math.sin(kart.heading) * sample.ty;
  kart.wrongWay = facing < -0.35 && Math.abs(kart.speedF) > 70 && !kart.onShortcut;
  if (kart.isPlayer && kart.onShortcut && state.shortcutAnnouncedLap !== kart.lap &&
      state.phase === 'racing') {
    state.shortcutAnnouncedLap = kart.lap;
    setBanner(`↪ ${state.track.shortcut.label}!`, '#ffcf3f', 1.7);
  }
}

function stepRace(dt) {
  const events = [];
  if (state.phase === 'countdown') {
    state.countdown -= dt;
    const beep = Math.ceil(state.countdown);
    if (beep !== state.lastBeep && beep >= 1 && beep <= 3) {
      state.lastBeep = beep;
      audio.countdown(false);
    }
    for (const kart of state.karts) stepKart(kart, { throttle: 0, steer: 0, drift: false }, dt, true);
    if (state.countdown <= 0) {
      state.phase = 'racing';
      setBanner('GO! GO! GO!', '#37e08b', 1.5);
      audio.countdown(true);
    }
    return;
  }
  if (state.phase !== 'racing' && state.phase !== 'finishing') return;
  state.raceTime += dt;
  state.autopilot = !input.anyDriveInput && !state.frozen;

  for (const kart of state.karts) {
    let drive;
    if (kart.isPlayer && !state.autopilot) {
      drive = input.read();
    } else {
      drive = aiInput(state, kart, dt);
      if (drive.useItem) {
        const ev = useItem(state, kart);
        if (ev) events.push(ev);
      }
    }
    applyMagnetPull(state, kart, dt);
    if (applySlipstream(state, kart, dt) && kart.isPlayer && kart.slipstreamPop > 0) {
      kart.slipstreamPop = 0;
      setBanner('💨 SLIPSTREAM BOOST!', '#37e0ff', 1.3);
      audio.boost();
    }
    if (kart.slipstreamPop > 0) kart.slipstreamPop -= dt;
    stepKart(kart, drive, dt, false);
    updateKartSurface(kart);
    checkItemPickups(state, kart, events);
    checkBoostPads(kart, events);
    emitKartEffects(kart, dt);
  }
  resolveKartCollisions(state.karts);
  for (const kart of state.karts) updateKartSurface(kart);
  updateItemBoxes(state, dt);
  updateOrbs(state, dt, events);
  updateSlicks(state, dt, events);
  updatePositions(state);
  handleEvents(events);

  if (state.phase === 'finishing' && state.time >= state.finishAt) {
    state.phase = 'finished';
    updatePositions(state);
  }
}

function checkBoostPads(kart, events) {
  kart.padCooldown = Math.max(0, (kart.padCooldown || 0) - 1 / 60);
  if (kart.padCooldown > 0 || kart.finished) return;
  for (const pad of state.track.boostPads) {
    const dx = kart.x - pad.x, dy = kart.y - pad.y;
    if (dx * dx + dy * dy < 48 * 48) {
      kart.padCooldown = 1.2;
      applyBoost(kart, 0.95, 0.9);
      events.push({ type: 'boost', kart });
      return;
    }
  }
}

function emitKartEffects(kart, dt) {
  const backX = kart.x - Math.cos(kart.heading) * 26;
  const backY = kart.y - Math.sin(kart.heading) * 26;
  if (kart.drifting && Math.random() < 0.85) {
    const color = kart.driftTier === 2 ? ['#ffb02e', '#ff7a45'] :
      kart.driftTier === 1 ? ['#37e0ff', '#bfefff'] : ['#ffffff', '#cfd8ff'];
    emitParticles(state, backX, backY, 2, { color, speed: 70, size: 3.6, life: 0.4 });
  }
  if (kart.boostTimer > 0 && Math.random() < 0.8) {
    emitParticles(state, backX, backY, 2,
      { color: ['#ffb02e', '#fff3b0'], speed: 60, size: 5, life: 0.35 });
  }
  if (!kart.onRoad && Math.abs(kart.speedF) > 120 && Math.random() < 0.6) {
    emitParticles(state, kart.x, kart.y, 2,
      { color: ['#c9a35f', '#8a6f3c'], speed: 80, size: 5, life: 0.6, layer: 'under' });
  }
  if (kart.kerb && Math.abs(kart.speedF) > 200 && kart.isPlayer) state.shake = Math.max(state.shake, 2.2);
  void dt;
}

function handleActions() {
  for (const action of input.takeActions()) {
    audio.unlock();
    if (action === 'item') {
      if (state.phase === 'racing' && !state.paused) {
        const ev = useItem(state, state.player);
        if (ev) handleEvents([ev]);
      }
    } else if (action === 'pause') {
      if (state.phase === 'racing' || state.phase === 'countdown') state.paused = !state.paused;
    } else if (action === 'restart') {
      state = newRace(state.trackIndex);
    } else if (action === 'track1') {
      state = newRace(0);
    } else if (action === 'track2') {
      state = newRace(1);
    } else if (action === 'mute') {
      audio.toggleMute();
    } else if (action && action.type === 'click') {
      const hit = buttonAt(action.x, action.y, window.innerWidth);
      if (hit === 'track1') state = newRace(0);
      else if (hit === 'track2') state = newRace(1);
      else if (hit === 'restart') state = newRace(state.trackIndex);
      else if (hit === 'pause') state.paused = !state.paused;
      else if (state.phase === 'racing' && !state.paused && state.player.item) {
        const ev = useItem(state, state.player);
        if (ev) handleEvents([ev]);
      }
    }
  }
}

// ---------- screenshot staging: real game state, posed for the camera ----------

function placeKart(kart, s, lat, opts = {}) {
  const p = pointAt(state.track, s, lat);
  kart.x = p.x; kart.y = p.y;
  kart.heading = p.angle + (opts.headingOffset || 0);
  kart.index = p.index;
  kart.s = ((s % state.track.length) + state.track.length) % state.track.length;
  kart.lat = lat;
  kart.lap = opts.lap || 1;
  kart.progress = (kart.lap - 1) * state.track.length + kart.s;
  kart.speedF = opts.speed ?? 360;
  kart.vx = Math.cos(kart.heading) * kart.speedF;
  kart.vy = Math.sin(kart.heading) * kart.speedF;
  kart.onRoad = true;
  if (opts.item) kart.item = opts.item;
  if (opts.boost) { kart.boostTimer = 1.2; kart.boostPower = 1; }
  if (opts.shield) kart.shield = true;
}

function stageShot(name) {
  const L = () => state.track.length;
  if (name === 'cover') {
    state = newRace(0, 20261223);
    state.phase = 'racing';
    state.raceTime = 4.2;
    // The whole grid launching together, item crates ahead, GO banner up.
    const slots = [
      { s: 92, lat: -32 }, { s: 196, lat: 34 }, { s: 164, lat: -44 },
      { s: 130, lat: 46 }, { s: 62, lat: 42 }, { s: 38, lat: -50 },
      { s: 14, lat: 34 }, { s: 2, lat: -28 },
    ];
    state.karts.forEach((kart, i) => {
      placeKart(kart, slots[i].s, slots[i].lat, { speed: 330 + i * 9, boost: i % 3 === 0 });
    });
    state.player.item = 'turbo';
    state.player.drafting = true;
    state.player.slipstream = 0.72;
    setBanner('GO! GO! GO!', '#37e08b', 99);
  } else if (name === 'items') {
    state = newRace(0, 777);
    state.phase = 'racing';
    state.raceTime = 31.4;
    const base = 0.255 * L();
    placeKart(state.karts[1], base + 268, -26, { lap: 2, speed: 395, shield: true });
    placeKart(state.karts[2], base + 182, 30, { lap: 2, speed: 380 });
    placeKart(state.player, base + 60, -14, { lap: 2, speed: 520, boost: true, item: 'magnet' });
    placeKart(state.karts[3], base - 55, 42, { lap: 2, speed: 350 });
    state.karts[3].spinTimer = 0.9;
    placeKart(state.karts[4], base - 150, -44, { lap: 2, speed: 365, item: 'slick' });
    placeKart(state.karts[5], base - 265, 18, { lap: 2, speed: 355 });
    placeKart(state.karts[6], base - 380, -20, { lap: 2, speed: 345 });
    placeKart(state.karts[7], base - 500, 36, { lap: 2, speed: 335 });
    // A seeker orb mid-flight and a gum slick waiting behind.
    const orbP = pointAt(state.track, base + 128, 8);
    state.orbs.push({ x: orbP.x, y: orbP.y, heading: orbP.angle, speed: 640,
      owner: 0, targetId: 2, age: 0.3, life: 4, radius: 17 });
    const slickP = pointAt(state.track, base - 105, 6);
    state.slicks.push({ x: slickP.x, y: slickP.y, owner: 4, age: 2, life: 20, radius: 27 });
    emitParticles(state, state.player.x, state.player.y, 26,
      { color: ['#ffb02e', '#fff3b0', '#ff7a45'], speed: 150, size: 5 });
    setBanner('◎ SEEKER ORB AWAY!', '#ff4d6d', 99);
  } else if (name === 'drift') {
    state = newRace(1, 4242);
    state.phase = 'racing';
    state.raceTime = 44.7;
    const base = 0.372 * L();
    placeKart(state.karts[1], 0.492 * L(), 24, { lap: 3, speed: 390 });
    // The player is mid-drift ON the Dockyard Cut shortcut chord, cutting
    // the hairpin the long way round rivals are still driving.
    placeKart(state.player, 0.455 * L(), 0, { lap: 3, speed: 410, item: 'aegis' });
    const cut = state.track.shortcut.pts;
    const cutHere = cut[11], cutAhead = cut[17];
    state.player.x = cutHere.x;
    state.player.y = cutHere.y;
    state.player.heading = Math.atan2(cutAhead.y - cutHere.y, cutAhead.x - cutHere.x);
    state.player.onShortcut = true;
    state.player.drifting = true;
    state.player.driftDir = 1;
    state.player.driftCharge = 1.35;
    state.player.driftTier = 2;
    state.player.steerVis = 0.9;
    placeKart(state.karts[2], 0.447 * L(), 40, { lap: 3, speed: 375, boost: true });
    placeKart(state.karts[3], 0.432 * L(), -36, { lap: 3, speed: 360 });
    placeKart(state.karts[4], 0.417 * L(), 14, { lap: 3, speed: 350 });
    placeKart(state.karts[5], base + 120, -22, { lap: 3, speed: 342 });
    placeKart(state.karts[6], base - 30, 30, { lap: 3, speed: 334 });
    placeKart(state.karts[7], base - 180, -8, { lap: 3, speed: 326 });
    emitParticles(state, state.player.x, state.player.y, 34,
      { color: ['#ffb02e', '#ff7a45', '#fff3b0'], speed: 170, size: 4.5 });
    setBanner('↪ DOCKYARD CUT — FINAL LAP!', '#ffcf3f', 99);
  } else if (name === 'podium') {
    state = newRace(0, 99);
    state.phase = 'finished';
    state.raceTime = 49.6;
    const times = [47.2, 48.6, 49.4, 50.8, 52.1, 53.5, 54.9, 56.8];
    const order = [0, 1, 2, 3, 4, 5, 6, 7];
    order.forEach((kartId, i) => {
      const kart = state.karts[kartId];
      placeKart(kart, 120 - i * 60, i % 2 ? 34 : -34, { lap: 3, speed: 0 });
      kart.finished = true;
      kart.finishTime = times[i];
      kart.progress = 3 * L() - i * 60;
    });
    state.player.finishTime = times[0];
  }
  state.frozen = true;
  state.autopilot = false;
  updatePositions(state);
  snapCamera();
}

function snapCamera() {
  const p = state.player;
  state.camX = p.x + Math.cos(p.heading) * 55;
  state.camY = p.y + Math.sin(p.heading) * 55;
  state.camAngle = -p.heading - Math.PI / 2;
}

// ---------- frame loop ----------

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  canvas.style.width = window.innerWidth + 'px';
  canvas.style.height = window.innerHeight + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();
snapCamera();

let last = performance.now();
let accumulator = 0;
const STEP = 1 / 60;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  handleActions();
  if (!state.paused) {
    state.time += dt;
    if (state.frozen) {
      // Staged screenshot pose: keep drift sparks and boost flames alive.
      for (const kart of state.karts) emitKartEffects(kart, dt);
      updateParticles(state, dt);
    } else {
      accumulator += dt;
      let guard = 0;
      while (accumulator >= STEP && guard < 5) {
        stepRace(STEP);
        accumulator -= STEP;
        guard += 1;
      }
      if (guard >= 5) accumulator = 0;
      updateParticles(state, dt);
    }
  }
  render(dt);
}

function render(dt) {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const p = state.player;
  if (!state.frozen) {
    const lead = clamp(Math.abs(p.speedF) * 0.16, 30, 86);
    const tx = p.x + Math.cos(p.heading) * lead;
    const ty = p.y + Math.sin(p.heading) * lead;
    const k = 1 - Math.exp(-dt * 5.2);
    state.camX += (tx - state.camX) * k;
    state.camY += (ty - state.camY) * k;
    const wantAngle = -p.heading - Math.PI / 2;
    state.camAngle += angleDiff(wantAngle, state.camAngle) * (1 - Math.exp(-dt * 3.4));
  }
  state.shake = Math.max(0, state.shake - dt * 26);
  const shakeX = (Math.random() - 0.5) * state.shake;
  const shakeY = (Math.random() - 0.5) * state.shake;
  const zoom = height / (p.boostTimer > 0 ? 690 : 632);
  drawWorld(ctx, state, {
    camX: state.camX + shakeX, camY: state.camY + shakeY,
    camAngle: state.camAngle, scale: zoom, width, height,
  });
  drawHud(ctx, state, width, height);
  if (state.phase === 'countdown') drawCountdown(ctx, state, width, height);
  if (state.phase === 'finished') {
    drawPodium(ctx, state, width, height, drawKart);
    drawConfetti(width, height);
  }
  if (state.paused) drawPause(ctx, width, height);
  audio.engine(p.speedF, p.boostTimer > 0, state.phase === 'racing' && !state.paused);
  statusEl.textContent =
    `Slipstream GP, ${state.track.def.name}: ${ordinal(p.position)} of 8, lap ${Math.min(p.lap, RACE.laps)} of ${RACE.laps}`;
}

function drawConfetti(width, height) {
  const colors = ['#ffcf3f', '#ff5fa2', '#37e0ff', '#37e08b', '#ff7a45', '#c792ff'];
  for (let i = 0; i < 90; i++) {
    const seed = i * 137.5;
    const x = (seed * 7.3) % width;
    const y = ((seed + state.time * (60 + (i % 5) * 22)) % (height + 30)) - 15;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(state.time * (1 + (i % 4) * 0.6) + seed);
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(-5, -3, 10, 6);
    ctx.restore();
  }
}

requestAnimationFrame(frame);
