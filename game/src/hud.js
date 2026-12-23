// hud.js — the readable-at-a-thumbnail overlay: huge position and lap,
// item slot, speed, standings, minimap, drift meter, banners, countdown,
// pause and the finish podium. Also owns the clickable button rectangles.

import { RACE, CONTROLS_LINE } from './config.js';
import { itemDef } from './items.js';
import { speedKmh } from './karts.js';
import { roundRect } from './render.js';
import { clamp } from './track.js';

export const BUTTONS = [
  { id: 'track1', label: '1 · Sunset Bay', x: 16, y: 14, w: 150, h: 34 },
  { id: 'track2', label: '2 · Neon Harbor', x: 174, y: 14, w: 162, h: 34 },
  { id: 'pause', label: '❚❚ Pause', x: -196, y: 14, w: 86, h: 34 },
  { id: 'restart', label: '↻ Restart', x: -102, y: 14, w: 86, h: 34 },
];

export function buttonAt(x, y, width) {
  for (const b of BUTTONS) {
    const bx = b.x < 0 ? width + b.x : b.x;
    if (x >= bx && x <= bx + b.w && y >= b.y && y <= b.y + b.h) return b.id;
  }
  return null;
}

const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
export function ordinal(n) { return ORDINALS[n - 1] || n + 'th'; }

function panel(c, x, y, w, h, fill = 'rgba(13,16,26,0.78)') {
  c.fillStyle = fill;
  roundRect(c, x, y, w, h, 14); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.22)';
  c.lineWidth = 1.5;
  roundRect(c, x, y, w, h, 14); c.stroke();
}

function text(c, str, x, y, size, color = '#ffffff', align = 'left', weight = 800) {
  c.fillStyle = color;
  c.font = `${weight} ${size}px system-ui, sans-serif`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillText(str, x, y);
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

export function drawHud(c, state, width, height) {
  const player = state.player;
  drawTopButtons(c, state, width);
  drawStandings(c, state);
  drawMinimap(c, state, width);
  drawPositionAndLap(c, state, width, height);
  drawItemSlot(c, state, width, height);
  drawDriftMeter(c, state, width, height);
  drawBanner(c, state, width);
  // Controls strip.
  c.fillStyle = 'rgba(13,16,26,0.62)';
  c.fillRect(0, height - 30, width, 30);
  text(c, CONTROLS_LINE, width / 2, height - 15, 14.5, 'rgba(255,255,255,0.92)', 'center', 600);
  if (state.autopilot && state.phase === 'racing') {
    panel(c, width / 2 - 210, height - 84, 420, 40, 'rgba(255,207,63,0.94)');
    text(c, 'DEMO LAP — press WASD to take the wheel', width / 2, height - 64, 17, '#20242e', 'center', 900);
  }
  if (player.wrongWay && state.phase === 'racing') {
    panel(c, width / 2 - 150, 108, 300, 46, 'rgba(230,59,78,0.94)');
    text(c, '⚠ WRONG WAY!', width / 2, 132, 24, '#ffffff', 'center', 900);
  }
  // Counterplay warning: a seeker orb is locked onto you — shield or swerve.
  const incoming = state.orbs.some((orb) => orb.targetId === 0 && orb.owner !== 0);
  if (incoming && state.phase === 'racing' && Math.floor(state.time * 4) % 2 === 0) {
    panel(c, width / 2 - 190, 140, 380, 44, 'rgba(230,59,78,0.94)');
    text(c, '⚠ INCOMING SEEKER ORB!', width / 2, 163, 23, '#ffffff', 'center', 900);
  }
  if (player.drafting && state.phase === 'racing') {
    const w = 260;
    panel(c, width / 2 - w / 2 - 10, height - 182, w + 20, 44);
    text(c, '💨 SLIPSTREAM CHARGING', width / 2, height - 168, 15, '#37e0ff', 'center', 900);
    c.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(c, width / 2 - w / 2, height - 156, w, 10, 5); c.fill();
    c.fillStyle = '#37e0ff';
    const frac = Math.min(1, player.slipstream || 0);
    if (frac > 0) { roundRect(c, width / 2 - w / 2, height - 156, w * frac, 10, 5); c.fill(); }
  }
}

function drawTopButtons(c, state, width) {
  for (const b of BUTTONS) {
    const bx = b.x < 0 ? width + b.x : b.x;
    const active = (b.id === 'track1' && state.trackIndex === 0) ||
      (b.id === 'track2' && state.trackIndex === 1);
    panel(c, bx, b.y, b.w, b.h, active ? 'rgba(255,207,63,0.95)' : 'rgba(13,16,26,0.72)');
    text(c, b.label, bx + b.w / 2, b.y + b.h / 2 + 1, 15,
      active ? '#20242e' : '#ffffff', 'center', 800);
  }
  text(c, state.track.def.name.toUpperCase(), width / 2, 32, 21, '#ffffff', 'center', 900);
}

function drawStandings(c, state) {
  const x = 16, y = 60, w = 168;
  panel(c, x, y, w, 30 + state.karts.length * 27);
  text(c, 'STANDINGS', x + 14, y + 16, 13, 'rgba(255,255,255,0.65)', 'left', 800);
  const order = [...state.karts].sort((a, b) => a.position - b.position);
  order.forEach((kart, i) => {
    const ry = y + 42 + i * 27;
    if (kart.isPlayer) {
      c.fillStyle = 'rgba(255,207,63,0.92)';
      roundRect(c, x + 6, ry - 12, w - 12, 24, 7); c.fill();
    }
    c.fillStyle = kart.body;
    c.beginPath(); c.arc(x + 24, ry, 8, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.4)'; c.lineWidth = 1.5; c.stroke();
    const color = kart.isPlayer ? '#20242e' : '#ffffff';
    text(c, `${kart.position}. ${kart.name}`, x + 40, ry + 0.5, 15.5, color, 'left', 800);
    text(c, kart.finished ? 'FIN' : `L${Math.min(kart.lap, RACE.laps)}`,
      x + w - 14, ry + 0.5, 13, kart.isPlayer ? '#20242e' : 'rgba(255,255,255,0.7)', 'right', 700);
  });
}

function drawMinimap(c, state, width) {
  const w = 196, h = 168, x = width - w - 16, y = 60;
  panel(c, x, y, w, h);
  text(c, 'TRACK MAP', x + 14, y + 16, 13, 'rgba(255,255,255,0.65)', 'left', 800);
  const b = state.track.bounds;
  const pad = 16;
  const sx = (w - pad * 2) / (b.maxX - b.minX);
  const sy = (h - 40) / (b.maxY - b.minY);
  const s = Math.min(sx, sy);
  const ox = x + w / 2 - ((b.minX + b.maxX) / 2) * s;
  const oy = y + 30 + (h - 40) / 2 - ((b.minY + b.maxY) / 2) * s;
  const px = (wx) => ox + wx * s;
  const py = (wy) => oy + wy * s;
  // Shortcut first, then the main loop.
  c.beginPath();
  state.track.shortcut.pts.forEach((p, i) => (i === 0 ? c.moveTo(px(p.x), py(p.y)) : c.lineTo(px(p.x), py(p.y))));
  c.strokeStyle = '#ffcf3f';
  c.lineWidth = 3.5;
  c.setLineDash([5, 4]);
  c.stroke();
  c.setLineDash([]);
  c.beginPath();
  state.track.samples.forEach((sm, i) => (i === 0 ? c.moveTo(px(sm.x), py(sm.y)) : c.lineTo(px(sm.x), py(sm.y))));
  c.closePath();
  c.strokeStyle = 'rgba(255,255,255,0.92)';
  c.lineWidth = 6;
  c.lineJoin = 'round';
  c.stroke();
  c.strokeStyle = '#3a4152';
  c.lineWidth = 3.4;
  c.stroke();
  // Start tick.
  const s0 = state.track.samples[0];
  c.fillStyle = '#ffffff';
  c.fillRect(px(s0.x) - 2, py(s0.y) - 7, 4, 14);
  for (const kart of state.karts) {
    c.fillStyle = kart.body;
    c.beginPath(); c.arc(px(kart.x), py(kart.y), kart.isPlayer ? 7 : 5.5, 0, Math.PI * 2); c.fill();
    c.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.55)';
    c.lineWidth = kart.isPlayer ? 2.6 : 1.4;
    c.stroke();
  }
}

function drawPositionAndLap(c, state, width, height) {
  const player = state.player;
  const x = 16, y = height - 182;
  panel(c, x, y, 252, 122);
  text(c, ordinal(player.position), x + 20, y + 44, 62, '#ffcf3f', 'left', 900);
  text(c, `/ ${RACE.racers}`, x + 128, y + 56, 24, 'rgba(255,255,255,0.75)', 'left', 800);
  text(c, `LAP ${Math.min(player.lap, RACE.laps)}/${RACE.laps}`, x + 20, y + 94, 30, '#ffffff', 'left', 900);
  text(c, formatTime(state.raceTime), x + 238, y + 94, 21, 'rgba(255,255,255,0.85)', 'right', 700);
  // Speed, bottom centre-right.
  const sx = width - 268, sy = height - 182;
  panel(c, sx, sy, 252, 54);
  text(c, String(speedKmh(player)), sx + 166, sy + 28, 42, '#ffffff', 'right', 900);
  text(c, 'km/h', sx + 176, sy + 36, 18, 'rgba(255,255,255,0.75)', 'left', 700);
  if (player.boostTimer > 0) text(c, 'BOOST!', sx + 18, sy + 28, 16, '#ffb02e', 'left', 900);
  else if (player.drifting) text(c, 'DRIFT', sx + 18, sy + 28, 16, '#4dc9ff', 'left', 900);
  else if (!player.onRoad) text(c, 'OFF-ROAD', sx + 18, sy + 28, 14, '#ff7a45', 'left', 900);
}

function drawItemSlot(c, state, width, height) {
  const player = state.player;
  const size = 92;
  const x = width - size - 16, y = height - 182 + 62;
  const def = player.item ? itemDef(player.item) : null;
  panel(c, x, y, size, size - 14, def ? 'rgba(13,16,26,0.88)' : 'rgba(13,16,26,0.6)');
  if (def) {
    const pulse = 1 + Math.sin(state.time * 6) * 0.05;
    c.save();
    c.translate(x + size / 2, y + 30);
    c.scale(pulse, pulse);
    c.fillStyle = def.color;
    c.beginPath(); c.arc(0, 0, 25, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#ffffff'; c.lineWidth = 3; c.stroke();
    text(c, def.glyph, 0, 1, 30, '#20242e', 'center', 900);
    c.restore();
    text(c, def.name.toUpperCase(), x + size / 2, y + 66, 12, '#ffffff', 'center', 900);
  } else if (player.shield) {
    text(c, '◍', x + size / 2, y + 30, 38, '#4dc9ff', 'center', 900);
    text(c, 'SHIELD UP', x + size / 2, y + 66, 12, '#4dc9ff', 'center', 900);
  } else {
    text(c, '?', x + size / 2, y + 30, 36, 'rgba(255,255,255,0.4)', 'center', 900);
    text(c, 'NO ITEM', x + size / 2, y + 66, 12, 'rgba(255,255,255,0.55)', 'center', 800);
  }
  text(c, 'E / CLICK', x - 8, y + 39, 13, 'rgba(255,255,255,0.7)', 'right', 700);
}

function drawDriftMeter(c, state, width, height) {
  const player = state.player;
  if (!player.drifting && player.driftCharge <= 0) return;
  const w = 300, x = width / 2 - w / 2, y = height - 128;
  panel(c, x - 10, y - 24, w + 20, 52);
  text(c, player.driftTier === 2 ? 'DRIFT BOOST MAX!' : player.driftTier === 1 ? 'DRIFT BOOST READY' : 'DRIFTING…',
    width / 2, y - 8, 16, player.driftTier === 2 ? '#ffb02e' : '#4dc9ff', 'center', 900);
  c.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(c, x, y + 6, w, 13, 6); c.fill();
  const frac = clamp(player.driftCharge / 1.35, 0, 1);
  c.fillStyle = player.driftTier === 2 ? '#ffb02e' : player.driftTier === 1 ? '#37e0ff' : '#7a8cff';
  if (frac > 0) { roundRect(c, x, y + 6, w * frac, 13, 6); c.fill(); }
}

function drawBanner(c, state, width) {
  if (!state.banner || state.time > state.banner.until) return;
  const t = state.banner.until - state.time;
  const alpha = clamp(Math.min(t, 0.35) / 0.35, 0, 1);
  c.save();
  c.globalAlpha = alpha;
  const label = state.banner.text;
  c.font = '900 37px system-ui, sans-serif';
  const rawW = c.measureText(label).width;
  const size = rawW > width * 0.52 ? Math.floor(37 * (width * 0.52) / rawW) : 37;
  c.font = `900 ${size}px system-ui, sans-serif`;
  const w = c.measureText(label).width + 52;
  panel(c, width / 2 - w / 2, 60, w, 56, 'rgba(13,16,26,0.85)');
  text(c, label, width / 2, 89, size, state.banner.color || '#ffcf3f', 'center', 900);
  c.restore();
}

export function drawCountdown(c, state, width, height) {
  const t = state.countdown;
  const label = t > 0.25 ? String(Math.ceil(t)) : 'GO!';
  const frac = t > 0.25 ? 1 - (t % 1) : 1;
  const scale = 1 + (1 - frac) * 0.45;
  c.save();
  c.translate(width / 2, height / 2 - 60);
  c.scale(scale, scale);
  c.font = '900 150px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineWidth = 16;
  c.strokeStyle = 'rgba(13,16,26,0.9)';
  c.strokeText(label, 0, 0);
  c.fillStyle = label === 'GO!' ? '#37e08b' : '#ffcf3f';
  c.fillText(label, 0, 0);
  c.restore();
  panel(c, width / 2 - 300, height / 2 + 46, 600, 74);
  text(c, `${state.track.def.name} — ${RACE.laps} laps · 8 karts · items on`, width / 2, height / 2 + 70, 22, '#ffffff', 'center', 900);
  text(c, state.track.def.tagline, width / 2, height / 2 + 98, 16.5, 'rgba(255,255,255,0.8)', 'center', 600);
}

export function drawPause(c, width, height) {
  c.fillStyle = 'rgba(8,10,18,0.62)';
  c.fillRect(0, 0, width, height);
  panel(c, width / 2 - 240, height / 2 - 130, 480, 260);
  text(c, '❚❚ PAUSED', width / 2, height / 2 - 78, 46, '#ffcf3f', 'center', 900);
  text(c, 'P resume · R restart race', width / 2, height / 2 - 22, 20, '#ffffff', 'center', 700);
  text(c, '1 Sunset Bay · 2 Neon Harbor', width / 2, height / 2 + 12, 20, '#ffffff', 'center', 700);
  text(c, 'Drift corners to charge a boost.', width / 2, height / 2 + 58, 17, 'rgba(255,255,255,0.8)', 'center', 600);
  text(c, 'The dashed gold line on the map is the shortcut.', width / 2, height / 2 + 86, 17, 'rgba(255,255,255,0.8)', 'center', 600);
}

export function drawPodium(c, state, width, height, drawKartFn) {
  c.fillStyle = 'rgba(8,10,18,0.55)';
  c.fillRect(0, 0, width, height);
  const order = [...state.karts].sort((a, b) => a.position - b.position);
  const player = state.player;
  const won = player.position === 1;
  panel(c, width / 2 - 470, 54, 940, height - 128, 'rgba(13,16,26,0.92)');
  text(c, won ? '🏆 YOU WIN THE GRAND PRIX!' : `🏁 FINISH — ${ordinal(player.position).toUpperCase()} PLACE`,
    width / 2, 102, 44, won ? '#ffcf3f' : '#ffffff', 'center', 900);
  text(c, `${state.track.def.name} · ${RACE.laps} laps · your time ${formatTime(player.finishTime || state.raceTime)}`,
    width / 2, 140, 19, 'rgba(255,255,255,0.85)', 'center', 700);

  // Podium blocks: 2nd left, 1st centre tallest, 3rd right, karts on top.
  const baseY = height - 190;
  const blocks = [
    { kart: order[1], x: width / 2 - 300, h: 108, label: '2' },
    { kart: order[0], x: width / 2 - 110, h: 158, label: '1' },
    { kart: order[2], x: width / 2 + 80, h: 78, label: '3' },
  ];
  for (const b of blocks) {
    if (!b.kart) continue;
    c.fillStyle = b.label === '1' ? '#ffcf3f' : b.label === '2' ? '#c9d4e6' : '#e09a5a';
    roundRect(c, b.x, baseY - b.h, 190, b.h, 10); c.fill();
    text(c, b.label, b.x + 95, baseY - b.h / 2, 64, 'rgba(32,36,46,0.85)', 'center', 900);
    const ghost = { ...b.kart, x: b.x + 95, y: baseY - b.h - 42, heading: -Math.PI / 2,
      boostTimer: 0, shield: false, magnetTimer: 0, spinTimer: 0, drifting: false, hitFlash: 0,
      hidePlate: true };
    drawKartFn(c, ghost, state.time);
    text(c, b.kart.name, b.x + 95, baseY - b.h - 96, 21, '#ffffff', 'center', 900);
  }
  // Full classification on the right side of the panel.
  const tx = width / 2 + 300;
  text(c, 'CLASSIFICATION', tx, 196, 15, 'rgba(255,255,255,0.65)', 'left', 800);
  order.forEach((kart, i) => {
    const ry = 228 + i * 34;
    if (kart.isPlayer) {
      c.fillStyle = 'rgba(255,207,63,0.92)';
      roundRect(c, tx - 10, ry - 15, 196, 30, 8); c.fill();
    }
    c.fillStyle = kart.body;
    c.beginPath(); c.arc(tx + 8, ry, 9, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.4)'; c.lineWidth = 1.5; c.stroke();
    const color = kart.isPlayer ? '#20242e' : '#ffffff';
    text(c, `${kart.position}. ${kart.name}`, tx + 26, ry + 0.5, 18, color, 'left', 800);
    text(c, kart.finished ? formatTime(kart.finishTime) : 'DNF',
      tx + 180, ry + 0.5, 15, kart.isPlayer ? '#20242e' : 'rgba(255,255,255,0.75)', 'right', 700);
  });
  text(c, 'R race again · 1 Sunset Bay · 2 Neon Harbor', width / 2, height - 104, 19, '#ffcf3f', 'center', 800);
}
