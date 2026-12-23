// audio.js — all sound is synthesised with WebAudio: a little engine hum
// that follows speed, countdown beeps, item chimes, boost whoosh and the
// spin wobble. Everything is guarded so a blocked AudioContext stays silent.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;

  function ensure() {
    if (ctx || muted) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 720;
      engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
      engineOsc.start();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function tone(freq, seconds, type = 'sine', volume = 0.16, slideTo = null, delay = 0) {
    if (!ensure() || muted) return;
    try {
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + seconds);
      gain.gain.setValueAtTime(volume, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + seconds + 0.02);
    } catch { /* silent */ }
  }

  return {
    unlock() { ensure(); if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      return muted;
    },
    get muted() { return muted; },
    engine(speedF, boosting, racing) {
      if (!ctx || !engineOsc) return;
      const target = muted || !racing ? 0 : 0.028 + Math.min(0.05, Math.abs(speedF) / 9000);
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      engineOsc.frequency.setTargetAtTime(
        62 + Math.abs(speedF) * 0.34 + (boosting ? 46 : 0), ctx.currentTime, 0.06);
    },
    countdown(final) { tone(final ? 880 : 440, final ? 0.42 : 0.16, 'square', 0.13); },
    pickup() { tone(660, 0.09, 'sine', 0.14); tone(990, 0.12, 'sine', 0.14, null, 0.07); },
    boost() { tone(220, 0.4, 'sawtooth', 0.1, 720); },
    fire() { tone(980, 0.22, 'square', 0.08, 320); },
    drop() { tone(300, 0.16, 'sine', 0.12, 140); },
    shield() { tone(520, 0.25, 'triangle', 0.14, 780); },
    magnet() { tone(180, 0.5, 'sine', 0.13, 540); },
    hit() { tone(160, 0.45, 'square', 0.13, 60); },
    blocked() { tone(740, 0.18, 'triangle', 0.15, 980); },
    lap(final) { tone(587, 0.12, 'square', 0.11); tone(final ? 1175 : 880, 0.2, 'square', 0.11, null, 0.11); },
    finish(win) {
      const notes = win ? [523, 659, 784, 1047] : [392, 330, 262];
      notes.forEach((f, i) => tone(f, 0.24, 'triangle', 0.16, null, i * 0.14));
    },
    bump() { tone(110, 0.09, 'square', 0.07, 70); },
  };
}
