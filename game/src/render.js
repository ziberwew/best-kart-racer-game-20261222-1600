// render.js — everything the camera sees. Terrain, asphalt, kerbs, shortcut
// and scenery are pre-rendered once per track into an offscreen canvas; each
// frame draws that under a chase camera, then item boxes, slicks, orbs,
// karts (distinct colours, stripes, helmets) and particles.

import { clamp } from './track.js';

const PRERENDER_SCALE = 1.15;

function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function prerenderTrack(track) {
  const { def, bounds } = track;
  const pal = def.palette;
  const w = Math.ceil((bounds.maxX - bounds.minX) * PRERENDER_SCALE);
  const h = Math.ceil((bounds.maxY - bounds.minY) * PRERENDER_SCALE);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d');
  c.scale(PRERENDER_SCALE, PRERENDER_SCALE);
  c.translate(-bounds.minX, -bounds.minY);
  const rng = seededRandom(def.id === 'sunset-bay' ? 1234567 : 7654321);

  // Terrain: two-tone mow bands, speckles, a water rim and sand fringe.
  const grad = c.createLinearGradient(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY);
  grad.addColorStop(0, pal.terrainA);
  grad.addColorStop(1, pal.terrainB);
  c.fillStyle = grad;
  c.fillRect(bounds.minX, bounds.minY, bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
  c.save();
  c.globalAlpha = 0.10;
  c.fillStyle = '#ffffff';
  for (let i = 0; i < 14; i++) {
    c.fillRect(bounds.minX + i * ((bounds.maxX - bounds.minX) / 14), bounds.minY,
      (bounds.maxX - bounds.minX) / 28, bounds.maxY - bounds.minY);
  }
  c.restore();
  for (let i = 0; i < 900; i++) {
    c.fillStyle = rng() > 0.5 ? pal.speckle : pal.terrainB;
    c.globalAlpha = 0.25 + rng() * 0.4;
    const r = 3 + rng() * 12;
    c.beginPath();
    c.arc(bounds.minX + rng() * (bounds.maxX - bounds.minX),
      bounds.minY + rng() * (bounds.maxY - bounds.minY), r, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;

  drawShortcut(c, track);
  drawAsphalt(c, track);
  drawStartLine(c, track);
  drawBoostPads(c, track);
  drawScenery(c, track, rng);
  drawTyreStacks(c, track);
  drawLandmarks(c, track);
  drawStartArch(c, track);
  return { canvas, bounds, scale: PRERENDER_SCALE };
}

function drawAsphalt(c, track) {
  const { def, samples } = track;
  const pal = def.palette;
  const hw = def.halfWidth;
  // Sand / glow shoulder, then kerbs, then asphalt, then edge lines.
  strokeRibbon(c, samples, hw + 26, pal.sand);
  drawKerbs(c, track);
  strokeRibbon(c, samples, hw, pal.asphalt);
  // Asphalt texture flecks.
  const rng = seededRandom(4242);
  c.fillStyle = 'rgba(255,255,255,0.06)';
  for (let i = 0; i < samples.length; i += 3) {
    const s = samples[i];
    const lat = (rng() - 0.5) * hw * 1.7;
    c.fillRect(s.x + s.nx * lat, s.y + s.ny * lat, 5, 3);
  }
  for (const side of [-1, 1]) {
    c.beginPath();
    samples.forEach((s, i) => {
      const x = s.x + s.nx * side * (hw - 5), y = s.y + s.ny * side * (hw - 5);
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    });
    c.closePath();
    c.strokeStyle = pal.asphaltEdge;
    c.lineWidth = 5;
    c.globalAlpha = 0.9;
    c.stroke();
    c.globalAlpha = 1;
  }
  // Dashed centre line following the racing line offset.
  c.beginPath();
  samples.forEach((s, i) => {
    const x = s.x + s.nx * s.racingLat * 0.55, y = s.y + s.ny * s.racingLat * 0.55;
    if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
  });
  c.closePath();
  c.strokeStyle = pal.line;
  c.lineWidth = 4;
  c.setLineDash([26, 30]);
  c.stroke();
  c.setLineDash([]);
}

function strokeRibbon(c, samples, halfWidth, color) {
  c.beginPath();
  samples.forEach((s, i) => {
    if (i === 0) c.moveTo(s.x, s.y); else c.lineTo(s.x, s.y);
  });
  c.closePath();
  c.strokeStyle = color;
  c.lineWidth = halfWidth * 2;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.stroke();
}

function drawKerbs(c, track) {
  const { def, samples } = track;
  const pal = def.palette;
  const hw = def.halfWidth;
  for (let i = 0; i < samples.length; i += 4) {
    const a = samples[i], b = samples[(i + 4) % samples.length];
    c.strokeStyle = Math.floor(i / 4) % 2 === 0 ? pal.kerbA : pal.kerbB;
    c.lineWidth = 15;
    c.lineCap = 'butt';
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(a.x + a.nx * side * (hw + 4), a.y + a.ny * side * (hw + 4));
      c.lineTo(b.x + b.nx * side * (hw + 4), b.y + b.ny * side * (hw + 4));
      c.stroke();
    }
  }
}

function drawShortcut(c, track) {
  const pal = track.def.palette;
  const pts = track.shortcut.pts;
  c.beginPath();
  pts.forEach((p, i) => (i === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
  c.strokeStyle = pal.sand;
  c.lineWidth = track.shortcut.halfWidth * 2 + 22;
  c.lineJoin = 'round'; c.lineCap = 'round';
  c.stroke();
  c.beginPath();
  pts.forEach((p, i) => (i === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
  c.strokeStyle = pal.shortcutFill;
  c.lineWidth = track.shortcut.halfWidth * 2;
  c.stroke();
  // Rumble strips down the middle of the cut.
  c.strokeStyle = 'rgba(255,255,255,0.5)';
  c.lineWidth = 5;
  c.setLineDash([16, 20]);
  c.beginPath();
  pts.forEach((p, i) => (i === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
  c.stroke();
  c.setLineDash([]);
  // Sign at the entry.
  const entry = pts[1];
  c.save();
  c.translate(entry.x, entry.y);
  c.fillStyle = '#20242e';
  roundRect(c, -86, -118, 172, 40, 9); c.fill();
  c.fillStyle = '#ffcf3f';
  c.font = '800 21px system-ui, sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('↪ ' + track.shortcut.label, 0, -97);
  c.restore();
}

function drawStartLine(c, track) {
  const s0 = track.samples[0];
  const hw = track.def.halfWidth;
  const cols = 8, rows = 2, cell = (hw * 2) / cols;
  c.save();
  c.translate(s0.x, s0.y);
  c.rotate(Math.atan2(s0.ty, s0.tx));
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      c.fillStyle = (r + col) % 2 === 0 ? '#11141b' : '#ffffff';
      c.fillRect(-cell * 0.9 + r * cell * 0.9, -hw + col * cell, cell * 0.9, cell);
    }
  }
  // Grid slots behind the line.
  c.strokeStyle = 'rgba(255,255,255,0.75)';
  c.lineWidth = 3.5;
  for (let row = 0; row < 4; row++) {
    for (const lat of [-42, 42]) {
      c.strokeRect(-70 - row * 64 - 26, lat - 24, 52, 48);
    }
  }
  c.restore();
}

function drawBoostPads(c, track) {
  for (const pad of track.boostPads) {
    c.save();
    c.translate(pad.x, pad.y);
    c.rotate(pad.angle);
    c.fillStyle = 'rgba(20,30,60,0.55)';
    roundRect(c, -34, -40, 68, 80, 10); c.fill();
    c.strokeStyle = '#37e0ff';
    c.lineWidth = 4;
    roundRect(c, -34, -40, 68, 80, 10); c.stroke();
    c.fillStyle = '#37e0ff';
    for (let i = 0; i < 3; i++) {
      const x = -20 + i * 18;
      c.beginPath();
      c.moveTo(x, -24); c.lineTo(x + 14, 0); c.lineTo(x, 24); c.lineTo(x + 7, 0);
      c.closePath(); c.fill();
    }
    c.restore();
  }
}

function drawScenery(c, track, rng) {
  const pal = track.def.palette;
  const { bounds, samples } = track;
  const farFromTrack = (x, y, min) => {
    for (let i = 0; i < samples.length; i += 6) {
      const dx = x - samples[i].x, dy = y - samples[i].y;
      if (dx * dx + dy * dy < min * min) return false;
    }
    return true;
  };
  // Trees / neon palms.
  for (let i = 0; i < 240; i++) {
    const x = bounds.minX + rng() * (bounds.maxX - bounds.minX);
    const y = bounds.minY + rng() * (bounds.maxY - bounds.minY);
    if (!farFromTrack(x, y, track.def.halfWidth + 58)) continue;
    const r = 17 + rng() * 22;
    c.fillStyle = 'rgba(0,0,0,0.22)';
    c.beginPath(); c.ellipse(x + 6, y + 8, r, r * 0.7, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = pal.tree;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    c.fillStyle = pal.treeTop;
    c.beginPath(); c.arc(x - r * 0.28, y - r * 0.3, r * 0.62, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.beginPath(); c.arc(x - r * 0.4, y - r * 0.45, r * 0.22, 0, Math.PI * 2); c.fill();
  }
  // Rocks and cones of colour (flowers / dock lights).
  for (let i = 0; i < 130; i++) {
    const x = bounds.minX + rng() * (bounds.maxX - bounds.minX);
    const y = bounds.minY + rng() * (bounds.maxY - bounds.minY);
    if (!farFromTrack(x, y, track.def.halfWidth + 34)) continue;
    if (rng() > 0.45) {
      c.fillStyle = pal.rock;
      c.beginPath(); c.arc(x, y, 6 + rng() * 11, 0, Math.PI * 2); c.fill();
    } else {
      c.fillStyle = ['#ff5fa2', '#ffcf3f', '#ffffff', '#ff7a45'][Math.floor(rng() * 4)];
      c.beginPath(); c.arc(x, y, 4.5, 0, Math.PI * 2); c.fill();
    }
  }
  // Grandstand beside the start straight.
  const s0 = samples[10];
  const gx = s0.x + s0.nx * (track.def.halfWidth + 120);
  const gy = s0.y + s0.ny * (track.def.halfWidth + 120);
  c.save();
  c.translate(gx, gy);
  c.rotate(Math.atan2(s0.ty, s0.tx));
  c.fillStyle = 'rgba(0,0,0,0.25)';
  roundRect(c, -118, -38, 248, 92, 12); c.fill();
  c.fillStyle = '#f4f6fb';
  roundRect(c, -124, -46, 248, 92, 12); c.fill();
  const crowd = ['#e63b4e', '#2e7de6', '#ffcf3f', '#22b573', '#ff5fa2', '#8b4de6'];
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i < 22; i++) {
      c.fillStyle = crowd[Math.floor(rng() * crowd.length)];
      c.beginPath();
      c.arc(-108 + i * 10.4, -30 + row * 19, 4.4, 0, Math.PI * 2);
      c.fill();
    }
  }
  c.fillStyle = '#20242e';
  c.font = '900 19px system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillText('SLIPSTREAM GP', 0, 42);
  c.restore();
}

function drawStartArch(c, track) {
  const s0 = track.samples[0];
  const hw = track.def.halfWidth;
  c.save();
  c.translate(s0.x, s0.y);
  c.rotate(Math.atan2(s0.ty, s0.tx));
  for (const side of [-1, 1]) {
    c.fillStyle = '#20242e';
    roundRect(c, -11, side * (hw + 16) - 11, 22, 22, 5); c.fill();
    c.fillStyle = '#ffcf3f';
    c.beginPath(); c.arc(0, side * (hw + 16), 6, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

export function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// ---------- per-frame drawing ----------

export function drawWorld(c, state, view) {
  const { camX, camY, camAngle, scale, width, height } = view;
  c.fillStyle = state.track.def.palette.terrainB;
  c.fillRect(0, 0, width, height);
  c.save();
  c.translate(width / 2, height / 2);
  c.rotate(camAngle);
  c.scale(scale, scale);
  c.translate(-camX, -camY);

  const pre = state.prerender;
  c.drawImage(pre.canvas, pre.bounds.minX, pre.bounds.minY,
    (pre.bounds.maxX - pre.bounds.minX), (pre.bounds.maxY - pre.bounds.minY));

  drawItemBoxes(c, state);
  drawSlicks(c, state);
  drawOrbs(c, state);
  drawParticles(c, state, 'under');
  const sorted = [...state.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(c, kart, state.time, -camAngle);
  drawParticles(c, state, 'over');
  c.restore();

  if (state.player.boostTimer > 0.15 && state.phase === 'racing') drawSpeedLines(c, view, state.time);
}

function drawItemBoxes(c, state) {
  for (const box of state.track.itemBoxes) {
    if (!box.active) continue;
    const bob = Math.sin(state.time * 3 + box.spin) * 4;
    c.save();
    c.translate(box.x, box.y + bob);
    c.rotate(Math.sin(box.spin) * 0.18);
    c.fillStyle = 'rgba(0,0,0,0.28)';
    c.beginPath(); c.ellipse(3, 16 - bob, 21, 8, 0, 0, Math.PI * 2); c.fill();
    const grad = c.createLinearGradient(-20, -20, 20, 20);
    grad.addColorStop(0, '#ffe45e');
    grad.addColorStop(0.55, '#ff9d2e');
    grad.addColorStop(1, '#ff5f8f');
    c.fillStyle = grad;
    roundRect(c, -20, -20, 40, 40, 9); c.fill();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 3.5;
    roundRect(c, -20, -20, 40, 40, 9); c.stroke();
    c.fillStyle = '#ffffff';
    c.font = '900 27px system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('?', 0, 1);
    c.restore();
  }
}

function drawSlicks(c, state) {
  for (const slick of state.slicks) {
    c.save();
    c.translate(slick.x, slick.y);
    c.fillStyle = 'rgba(70,190,40,0.85)';
    c.beginPath();
    c.ellipse(0, 0, slick.radius, slick.radius * 0.78, slick.age, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(190,255,140,0.9)';
    c.beginPath(); c.ellipse(-7, -6, 11, 7, 0.4, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#2c6e14';
    c.font = '900 17px system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('!', 0, 0);
    c.restore();
  }
}

function drawOrbs(c, state) {
  for (const orb of state.orbs) {
    // Readable trajectory: a fading trail and a lock ring on the target.
    for (let i = 1; i <= 5; i++) {
      c.fillStyle = `rgba(255,77,109,${0.34 - i * 0.055})`;
      c.beginPath();
      c.arc(orb.x - Math.cos(orb.heading) * i * 22, orb.y - Math.sin(orb.heading) * i * 22,
        13 - i * 1.8, 0, Math.PI * 2);
      c.fill();
    }
    const target = state.karts[orb.targetId];
    if (target && !target.finished) {
      c.save();
      c.translate(target.x, target.y);
      c.strokeStyle = 'rgba(255,77,109,0.95)';
      c.lineWidth = 3;
      c.setLineDash([9, 7]);
      c.beginPath(); c.arc(0, 0, 44 + Math.sin(state.time * 10) * 3, 0, Math.PI * 2); c.stroke();
      c.restore();
    }
    c.save();
    c.translate(orb.x, orb.y);
    const pulse = 1 + Math.sin(state.time * 18) * 0.14;
    c.fillStyle = 'rgba(255,77,109,0.30)';
    c.beginPath(); c.arc(0, 0, 26 * pulse, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ff4d6d';
    c.beginPath(); c.arc(0, 0, 15 * pulse, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ffffff';
    c.beginPath(); c.arc(-4, -5, 5.5, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#ffd3dd';
    c.lineWidth = 3;
    c.beginPath(); c.arc(0, 0, 15 * pulse, orb.heading - 0.7, orb.heading + 0.7); c.stroke();
    c.restore();
  }
}

export function drawKart(c, kart, time, uprightAngle = 0) {
  c.save();
  c.translate(kart.x, kart.y);
  // Shadow stays with the ground while the body leans into the drift.
  c.fillStyle = 'rgba(0,0,0,0.32)';
  c.beginPath(); c.ellipse(4, 7, 30, 21, kart.heading, 0, Math.PI * 2); c.fill();
  const driftLean = kart.drifting ? kart.driftDir * 0.44 : 0;
  c.rotate(kart.heading + driftLean);

  // Boost flames.
  if (kart.boostTimer > 0) {
    const flame = 26 + Math.sin(time * 42 + kart.id) * 9 + kart.boostPower * 16;
    const grad = c.createLinearGradient(-26, 0, -26 - flame, 0);
    grad.addColorStop(0, '#fff3b0');
    grad.addColorStop(0.45, '#ffb02e');
    grad.addColorStop(1, 'rgba(255,80,40,0)');
    c.fillStyle = grad;
    for (const side of [-9, 9]) {
      c.beginPath();
      c.moveTo(-24, side - 6);
      c.lineTo(-26 - flame, side);
      c.lineTo(-24, side + 6);
      c.closePath(); c.fill();
    }
  }
  // Wheels.
  c.fillStyle = '#14171f';
  for (const [wx, wy] of [[16, -19], [16, 19], [-17, -20], [-17, 20]]) {
    c.save();
    c.translate(wx, wy);
    if (wx > 0) c.rotate(kart.steerVis * 0.42);
    roundRect(c, -9, -5.5, 18, 11, 4); c.fill();
    c.fillStyle = '#39415a';
    c.fillRect(-2, -5.5, 4, 11);
    c.fillStyle = '#14171f';
    c.restore();
  }
  // Body: nose, tub, side pods, spoiler.
  c.fillStyle = kart.hitFlash > 0 ? '#ffffff' : kart.body;
  c.beginPath();
  c.moveTo(34, 0);
  c.quadraticCurveTo(30, -15, 12, -17);
  c.lineTo(-20, -18);
  c.quadraticCurveTo(-30, -18, -30, -9);
  c.lineTo(-30, 9);
  c.quadraticCurveTo(-30, 18, -20, 18);
  c.lineTo(12, 17);
  c.quadraticCurveTo(30, 15, 34, 0);
  c.closePath(); c.fill();
  c.strokeStyle = 'rgba(10,12,20,0.55)';
  c.lineWidth = 2.5;
  c.stroke();
  // Stripes by style.
  c.fillStyle = kart.accent;
  if (kart.stripe === 'twin') { c.fillRect(-26, -11, 52, 5); c.fillRect(-26, 6, 52, 5); }
  else if (kart.stripe === 'single') { c.fillRect(-26, -4, 56, 8); }
  else { for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(-18 + i * 13, i % 2 ? 8 : -8, 4.4, 0, Math.PI * 2); c.fill(); } }
  // Side pods + spoiler.
  c.fillStyle = shade(kart.body, -32);
  roundRect(c, -8, -23, 24, 8, 4); c.fill();
  roundRect(c, -8, 15, 24, 8, 4); c.fill();
  c.fillStyle = '#20242e';
  roundRect(c, -36, -24, 9, 48, 4); c.fill();
  c.fillStyle = kart.accent;
  c.fillRect(-36, -24, 9, 7); c.fillRect(-36, 17, 9, 7);
  // Cockpit + helmet.
  c.fillStyle = '#20242e';
  c.beginPath(); c.ellipse(-3, 0, 15, 11.5, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = kart.accent === '#ffffff' ? kart.body : kart.accent;
  c.beginPath(); c.arc(-4, 0, 9.5, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#14171f';
  c.beginPath(); c.ellipse(1.5, 0, 5.5, 7.5, 0, -Math.PI / 2, Math.PI / 2); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.75)';
  c.beginPath(); c.arc(-7, -4, 3, 0, Math.PI * 2); c.fill();
  // Race number on the nose.
  c.fillStyle = '#ffffff';
  c.beginPath(); c.arc(21, 0, 8.5, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#20242e';
  c.font = '900 12px system-ui, sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(String(kart.id + 1), 21, 0.5);
  c.restore();

  // Shield bubble + magnet arcs + spin stars, in world orientation.
  if (kart.shield) {
    c.save();
    c.translate(kart.x, kart.y);
    c.strokeStyle = 'rgba(77,201,255,0.95)';
    c.lineWidth = 3.5;
    c.fillStyle = 'rgba(77,201,255,0.16)';
    c.beginPath(); c.arc(0, 0, 40 + Math.sin(time * 5) * 2.5, 0, Math.PI * 2);
    c.fill(); c.stroke();
    c.restore();
  }
  if (kart.magnetTimer > 0) {
    c.save();
    c.translate(kart.x, kart.y);
    c.strokeStyle = 'rgba(199,146,255,0.9)';
    c.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const a = time * 7 + i * 2.1;
      c.beginPath(); c.arc(0, 0, 34 + i * 8, a, a + 1.5); c.stroke();
    }
    c.restore();
  }
  if (kart.spinTimer > 0) {
    c.save();
    c.translate(kart.x, kart.y - 34);
    c.fillStyle = '#ffe45e';
    c.font = '900 17px system-ui, sans-serif';
    c.textAlign = 'center';
    for (let i = 0; i < 3; i++) {
      const a = time * 9 + i * 2.09;
      c.fillText('★', Math.cos(a) * 17, Math.sin(a) * 6);
    }
    c.restore();
  }
  // Name plate (player gets a marker arrow instead of just a name).
  // Counter-rotated against the camera so it always reads upright.
  if (kart.hidePlate) return;
  c.save();
  c.translate(kart.x, kart.y);
  c.rotate(uprightAngle);
  c.font = '800 12.5px system-ui, sans-serif';
  c.textAlign = 'center';
  const label = kart.isPlayer ? '▼ YOU' : kart.name;
  const w = c.measureText(label).width + 12;
  c.fillStyle = kart.isPlayer ? 'rgba(255,207,63,0.95)' : 'rgba(16,19,28,0.62)';
  roundRect(c, -w / 2, -54, w, 19, 9); c.fill();
  c.fillStyle = kart.isPlayer ? '#20242e' : '#ffffff';
  c.textBaseline = 'middle';
  c.fillText(label, 0, -44);
  c.restore();
}

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amount, 0, 255);
  const g = clamp(((n >> 8) & 0xff) + amount, 0, 255);
  const b = clamp((n & 0xff) + amount, 0, 255);
  return `rgb(${r},${g},${b})`;
}

// ---------- particles ----------

export function emitParticles(state, x, y, count, opts = {}) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const speed = (opts.speed || 90) * (0.35 + Math.random());
    state.particles.push({
      x, y,
      vx: Math.cos(a) * speed + (opts.vx || 0),
      vy: Math.sin(a) * speed + (opts.vy || 0),
      life: 0, maxLife: (opts.life || 0.55) * (0.6 + Math.random() * 0.8),
      size: (opts.size || 4) * (0.6 + Math.random()),
      color: Array.isArray(opts.color) ? opts.color[Math.floor(Math.random() * opts.color.length)] : (opts.color || '#ffffff'),
      layer: opts.layer || 'over',
      gravity: opts.gravity || 0,
      drag: opts.drag ?? 2.2,
    });
  }
  if (state.particles.length > 900) state.particles.splice(0, state.particles.length - 900);
}

export function updateParticles(state, dt) {
  for (const p of state.particles) {
    p.life += dt;
    p.vy += p.gravity * dt;
    const d = Math.exp(-p.drag * dt);
    p.vx *= d; p.vy *= d;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  state.particles = state.particles.filter((p) => p.life < p.maxLife);
}

function drawParticles(c, state, layer) {
  for (const p of state.particles) {
    if (p.layer !== layer) continue;
    const t = 1 - p.life / p.maxLife;
    c.globalAlpha = Math.min(1, t * 1.6);
    c.fillStyle = p.color;
    c.beginPath();
    c.arc(p.x, p.y, Math.max(0.6, p.size * t), 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;
}

function drawSpeedLines(c, view, time) {
  c.save();
  c.strokeStyle = 'rgba(255,255,255,0.35)';
  c.lineWidth = 3;
  const cx = view.width / 2, cy = view.height / 2;
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + Math.sin(time * 9 + i) * 0.05;
    const r0 = Math.min(view.width, view.height) * 0.42;
    const r1 = r0 + 60 + (i % 4) * 22;
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    c.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    c.stroke();
  }
  c.restore();
}

// One unmistakable landmark per circuit, so corners are learnable by sight:
// a striped lighthouse on Sunset Bay, dock cranes and containers at Neon Harbor.
function drawLandmarks(c, track) {
  const samples = track.samples;
  const at = (frac, lat) => {
    const s = samples[Math.floor(frac * samples.length) % samples.length];
    return { x: s.x + s.nx * lat, y: s.y + s.ny * lat, angle: Math.atan2(s.ty, s.tx) };
  };
  if (track.def.id === 'sunset-bay') {
    const p = at(0.30, -(track.def.halfWidth + 190));
    c.save();
    c.translate(p.x, p.y);
    c.fillStyle = 'rgba(0,0,0,0.22)';
    c.beginPath(); c.ellipse(10, 14, 58, 34, 0, 0, Math.PI * 2); c.fill();
    for (let i = 0; i < 5; i++) {
      c.fillStyle = i % 2 ? '#e63b4e' : '#ffffff';
      const w = 64 - i * 7;
      c.fillRect(-w / 2, 44 - i * 26, w, 26);
    }
    c.fillStyle = '#20242e';
    c.fillRect(-22, -104, 44, 20);
    c.fillStyle = '#ffe45e';
    c.beginPath(); c.arc(0, -94, 13, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,228,94,0.30)';
    c.beginPath();
    c.moveTo(0, -94); c.lineTo(210, -150); c.lineTo(210, -40);
    c.closePath(); c.fill();
    c.fillStyle = '#20242e';
    c.beginPath();
    c.moveTo(-26, -104); c.lineTo(0, -132); c.lineTo(26, -104);
    c.closePath(); c.fill();
    c.restore();
    // Beach umbrellas along the bay side.
    for (const frac of [0.16, 0.20, 0.24]) {
      const u = at(frac, track.def.halfWidth + 120);
      c.save();
      c.translate(u.x, u.y);
      c.fillStyle = ['#ff5fa2', '#ffcf3f', '#37e0ff'][Math.floor(frac * 100) % 3];
      c.beginPath(); c.arc(0, 0, 30, Math.PI, 0); c.closePath(); c.fill();
      c.strokeStyle = '#ffffff'; c.lineWidth = 3; c.stroke();
      c.restore();
    }
  } else {
    for (const [frac, side] of [[0.18, 1], [0.62, -1]]) {
      const p = at(frac, side * (track.def.halfWidth + 200));
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.angle);
      c.strokeStyle = '#37e0ff';
      c.lineWidth = 9;
      c.beginPath();
      c.moveTo(-70, 60); c.lineTo(-70, -90); c.lineTo(110, -90);
      c.moveTo(-70, -30); c.lineTo(30, -90);
      c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.85)';
      c.lineWidth = 3;
      c.beginPath(); c.moveTo(80, -90); c.lineTo(80, -34); c.stroke();
      c.fillStyle = '#ff2e88';
      c.fillRect(52, -34, 56, 30);
      c.restore();
    }
    const stackColors = ['#e63b4e', '#2e7de6', '#22b573', '#ffb02e', '#8b4de6'];
    for (let i = 0; i < 6; i++) {
      const p = at(0.80 + i * 0.012, track.def.halfWidth + 150 + (i % 2) * 46);
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.angle);
      c.fillStyle = stackColors[i % stackColors.length];
      roundRect(c, -52, -20, 104, 40, 5); c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.35)';
      c.lineWidth = 2.5;
      for (let x = -38; x < 50; x += 16) {
        c.beginPath(); c.moveTo(x, -20); c.lineTo(x, 20); c.stroke();
      }
      c.restore();
    }
  }
}

// Tyre stacks guard the outside of the sharpest corners, marking apexes
// a driver can learn and aim for.
function drawTyreStacks(c, track) {
  const samples = track.samples;
  let lastPlaced = -999;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (Math.abs(s.curvature) < 0.0038 || i - lastPlaced < 42) continue;
    lastPlaced = i;
    const side = s.curvature > 0 ? -1 : 1;
    const x = s.x + s.nx * side * (track.def.halfWidth + 30);
    const y = s.y + s.ny * side * (track.def.halfWidth + 30);
    for (let stack = 0; stack < 3; stack++) {
      const tx = x + s.tx * (stack - 1) * 30;
      const ty = y + s.ty * (stack - 1) * 30;
      c.fillStyle = 'rgba(0,0,0,0.25)';
      c.beginPath(); c.ellipse(tx + 3, ty + 5, 16, 11, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = stack === 1 ? '#e63b4e' : '#20242e';
      c.beginPath(); c.arc(tx, ty, 15, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#f4f6fb';
      c.beginPath(); c.arc(tx, ty, 7.5, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#39415a';
      c.beginPath(); c.arc(tx, ty, 3.5, 0, Math.PI * 2); c.fill();
    }
  }
}
