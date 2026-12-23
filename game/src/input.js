// input.js — keyboard + mouse driving. WASD/arrows drive, Shift/Space drifts,
// E or a click fires the item; holding the mouse accelerates and steering
// follows the pointer side. One-shot keys (pause, restart, track) are queued
// as actions for main.js to consume.

export function createInput(canvas) {
  const keys = new Set();
  const input = {
    keys,
    pointer: { x: 0, y: 0, down: false, seen: false },
    actions: [],
    anyDriveInput: false,
    read() {
      const left = keys.has('arrowleft') || keys.has('a');
      const right = keys.has('arrowright') || keys.has('d');
      const up = keys.has('arrowup') || keys.has('w');
      const down = keys.has('arrowdown') || keys.has('s');
      let steer = (right ? 1 : 0) - (left ? 1 : 0);
      let throttle = (up ? 1 : 0) - (down ? 1 : 0);
      if (input.pointer.down) {
        throttle = Math.max(throttle, 1);
        const centre = window.innerWidth / 2;
        const offset = (input.pointer.x - centre) / (window.innerWidth * 0.32);
        if (Math.abs(offset) > 0.08) steer = Math.max(-1, Math.min(1, offset));
      }
      if (steer !== 0 || throttle !== 0) input.anyDriveInput = true;
      return {
        throttle, steer,
        drift: keys.has('shift') || keys.has(' '),
      };
    },
    takeActions() {
      const taken = input.actions;
      input.actions = [];
      return taken;
    },
  };

  window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
    if (e.repeat) return;
    keys.add(key);
    if (key === 'e' || key === 'enter') input.actions.push('item');
    if (key === 'p' || key === 'escape') input.actions.push('pause');
    if (key === 'r') input.actions.push('restart');
    if (key === '1') input.actions.push('track1');
    if (key === '2') input.actions.push('track2');
    if (key === 'm') input.actions.push('mute');
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
      input.anyDriveInput = true;
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointermove', (e) => {
    input.pointer.x = e.clientX;
    input.pointer.y = e.clientY;
    input.pointer.seen = true;
  });
  canvas.addEventListener('pointerdown', (e) => {
    input.pointer.x = e.clientX;
    input.pointer.y = e.clientY;
    input.pointer.down = true;
    input.actions.push({ type: 'click', x: e.clientX, y: e.clientY });
  });
  window.addEventListener('pointerup', () => { input.pointer.down = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  return input;
}
