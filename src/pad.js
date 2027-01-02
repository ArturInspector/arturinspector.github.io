// A stick is not a key: it says how far, not only which way. `analog` is what the phone stick (touch.js) and a gamepad say about
// the wheel and the pedals; car.js and bike.js take it when it is there and the keys when it is not (null).
// The gamepad itself is read here, once a frame: the sticks and triggers go to `analog`, the buttons press the same keys the
// keyboard has, so nothing else in the game knows about it.
//   ?pad=0  the gamepad is not read
export const analog = { steer: null, thr: null, brk: null };

// how far the stick is off the middle -> how far the wheel is turned: nothing near the middle, fine in the first half, all of it before the rim
export const curve = (v, dead, full, pow = 1.35) => { const a = Math.abs(v); return a <= dead ? 0 : Math.sign(v) * Math.min(1, (a - dead) / (full - dead)) ** pow; };

const OFF = new URLSearchParams(location.search).get('pad') === '0';
const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
// buttons of the standard layout: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 back, 9 start, 10 and 11 the sticks, 12-15 the cross
const HOLD = { 0: 'Space', 5: 'ShiftLeft' }, TAP = { 3: 'KeyF', 4: 'KeyX', 8: 'Tab', 9: 'KeyP', 12: 'KeyL', 13: 'KeyT', 14: 'BracketLeft', 15: 'BracketRight' };
const MENU = { 0: 'Enter', 1: 'Escape', 4: 'KeyQ', 5: 'KeyE', 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' };
const LOOK = 2.6;      // rad/s of the view with the right stick pushed all the way

let seen = false, was = [], held = new Set(), mine = false, flick = 0, shake = 0;

function pad() {
  if (OFF || !navigator.getGamepads) return null;
  let best = null;
  for (const p of navigator.getGamepads()) if (p && p.connected && p.buttons.length >= 10 && (!best || (p.mapping === 'standard' && best.mapping !== 'standard'))) best = p;
  return best;
}

// a crash is felt in the hands
export function rumble(strong, ms = 160) {
  const p = mine && pad(), now = performance.now(); if (!p?.vibrationActuator?.playEffect || now < shake) return;
  shake = now + ms * 0.6;
  p.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, strong * 0.6) }).catch(() => {});
}

const visible = (b) => b.offsetParent !== null && !b.disabled;
// a menu of plain buttons (the first screen, the pause): the cross walks over them, A presses
function walk(step) {
  const open = [...document.querySelectorAll('#welcome:not(.hidden), #pause:not(.hidden), #ask:not(.hidden)')].pop(); if (!open) return false;
  const list = [...open.querySelectorAll('button')].filter(visible); if (!list.length) return false;
  const i = list.indexOf(document.activeElement);
  if (step) list[(i + step + list.length) % list.length].focus(); else (i >= 0 ? list[i] : list[0]).click();
  return true;
}

// state: { keys, player, playing(), menu(), driving(), biking(), hud }. Called every frame, before the cars are moved.
export function pollPad(dt, s) {
  const p = pad();
  if (!p) { if (mine) { for (const c of held) s.keys.delete(c); held.clear(); analog.steer = analog.thr = analog.brk = null; mine = false; was = []; } return; }
  const B = p.buttons.map((b) => b.pressed || b.value > 0.5), ax = p.axes, lx = ax[0] || 0, ly = ax[1] || 0, rx = ax[2] || 0, ry = ax[3] || 0;
  if (!mine) { if (!(B.some(Boolean) || Math.hypot(lx, ly) > 0.4)) return; mine = true; was = B.map(() => false); }      // a pad that lies on the table says nothing; the first press wakes it
  if (!seen) { seen = true; s.hud?.showToast('Геймпад: RT газ, LT тормоз, A ручник, Y сесть и выйти, B камера', 6); }
  const down = (i) => B[i] && !was[i], up = (i) => !B[i] && was[i], want = new Set();
  const inMenu = s.menu(), go = s.playing() && !inMenu, wheel = go && (s.driving() || s.biking());

  if (inMenu) {
    // the cross and the left stick step through a menu, A chooses, B closes
    flick -= dt; const dir = Math.abs(ly) > 0.6 ? (ly < 0 ? 12 : 13) : Math.abs(lx) > 0.6 ? (lx < 0 ? 14 : 15) : -1;
    for (const i of [12, 13, 14, 15]) if (down(i) || (i === dir && flick <= 0)) { flick = 0.24; if (!walk(i === 12 || i === 14 ? -1 : 1)) { key(MENU[i], true); key(MENU[i], false); } }
    if (dir < 0 && flick > 0.05) flick = 0.05;
    if (down(0) && !walk(0)) { key('Enter', true); key('Enter', false); }
    for (const i of [1, 4, 5]) if (down(i)) { key(MENU[i], true); key(MENU[i], false); }
    if (down(9)) { key('Escape', true); key('Escape', false); }
  } else if (s.playing()) {
    for (const [i, c] of Object.entries(TAP)) if (down(+i)) { key(c, true); key(c, false); }
    for (const [i, c] of Object.entries(HOLD)) if (B[i]) want.add(c);
    if (down(0) && document.body.classList.contains('talking')) { key('Enter', true); key('Enter', false); }
    if (wheel) {
      if (down(2)) { key('KeyH', true); key('KeyH', false); }
      if (B[11]) want.add('KeyQ');      // the right stick pressed in: what is behind
      if (down(1)) { key('KeyZ', true); key('KeyZ', false); }
    } else {
      if (down(2) || down(7)) { key('KeyE', true); key('KeyE', false); }
      if (B[1]) want.add('KeyQ');      // the guard is held
      if (ly < -0.35) want.add('KeyW'); if (ly > 0.35) want.add('KeyS'); if (lx < -0.35) want.add('KeyA'); if (lx > 0.35) want.add('KeyD');
      if (Math.hypot(lx, ly) > 0.92) want.add('ShiftLeft');      // pushed to the rim: he runs
    }
    const vx = curve(rx, 0.14, 1, 1.6), vy = curve(ry, 0.14, 1, 1.6);
    if (vx || vy) s.player.onMouseDelta(vx * LOOK * dt * 420, vy * LOOK * dt * 300);
  }
  // held keys: down and up as events too, so what listens to keydown (the guard, the handbrake light) hears them
  for (const c of held) if (!want.has(c)) { held.delete(c); key(c, false); }
  for (const c of want) if (!held.has(c)) { held.add(c); key(c, true); }

  if (wheel) {
    const st = curve(lx, 0.1, 0.96), t = p.buttons[7]?.value || 0, b = p.buttons[6]?.value || 0;
    analog.steer = st ? -st : (analog.steer ? 0 : null);      // the stick let go: one frame of «straight», then the keys again
    analog.thr = t > 0.03 ? t : null; analog.brk = b > 0.03 ? b : null;
  } else analog.steer = analog.thr = analog.brk = null;
  was = B;
}
