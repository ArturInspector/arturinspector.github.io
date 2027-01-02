// Phone / tablet controls: a virtual stick on the left half, camera swipe on the right half, action buttons.
// Everything feeds the same `keys` set and keydown/keyup events the keyboard uses, so player, bike and car
// need no touch code of their own. On by default on coarse-pointer devices; ?mobile=1 forces it, ?mobile=0 turns it off.

import { t } from './i18n.js';
import { analog, curve } from './pad.js';

const q = new URLSearchParams(location.search);
export const MOBILE = q.get('mobile') === '1' || (q.get('mobile') !== '0' && matchMedia('(pointer: coarse)').matches);

const STICK_R = 56;     // px, stick travel
const DEAD = 0.28;      // share of STICK_R before a direction key goes down
const LOOK_SENS = 1.6;  // swipe px -> mouse px

function key(code, down) {
  window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
}

export function installTouch({ keys, player, isPlaying }) {
  if (!MOBILE) return null;
  document.body.classList.add('touch');

  const root = document.createElement('div');
  root.id = 'touch';
  root.innerHTML = `
    <div id="touch-look"></div>
    <div id="touch-stick"><div class="ring"></div><div class="knob"></div></div>
    <div class="tbtns tbtns-act">
      <button data-tap="KeyH" class="tb horn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h4l6 4V6L8 10zM18 9q2 3 0 6"/></svg><small>Сигнал</small></button>
      <button data-tap="KeyF" class="tb seat"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v16H7zM14 12h.1"/></svg><small class="seat-off">Слезть</small><small class="seat-on">Сесть</small></button>
      <button data-tap="KeyE" class="tb hit"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 11V8q0-1.500 1.500-1.500T9 8V6.500Q9 5 10.500 5T12 6.500V8 6.500Q12 5 13.500 5T15 6.500V8.500Q15 7 16.500 7T18 8.500V13q0 6-6 6t-6-5zM9 8v3M12 8v3M15 8.500V11"/></svg><small class="w-hit">Удар</small><small class="w-buy">Купить</small></button>
      <button data-tap="KeyZ" class="tb cam"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.500 3.500 0 1 0 0-7a3.500 3.500 0 0 0 0 7"/></svg><small>Вид</small></button>
      <button data-hold="KeyQ" class="tb guard"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v6q0 6-7 9q-7-3-7-9V6z"/></svg><small class="seat-on">Блок</small><small class="seat-off">Назад</small></button>
      <button data-hold="Space" class="tb big brake"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7h10v10H7z" fill="currentColor"/></svg><small>Тормоз</small></button>
      <button data-hold="ShiftLeft" class="tb run"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l7 7-7 7M12 5l7 7-7 7"/></svg><small>Бег</small></button>
    </div>
    <div class="tbtns tbtns-top">
      <button data-tap="Enter" class="tb next"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l9 7-9 7zM18 5v14"/></svg><small>Дальше</small></button>
      <button data-tap="KeyP" class="tb pz"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg><small>Пауза</small></button>
      <button data-tap="Tab" class="tb main"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v18H7zM11 18h2"/></svg><small>Телефон</small></button>
    </div>
    <div id="touch-rotate"><i></i>Поверни телефон</div>`;
  for (const e of root.querySelectorAll('small')) e.textContent = t(e.textContent);
  root.querySelector('#touch-rotate').lastChild.data = t('Поверни телефон');
  document.body.appendChild(root);

  // --- stick: only the direction keys it holds right now are in `keys`
  const stick = root.querySelector('#touch-stick');
  const knob = stick.querySelector('.knob');
  let stickId = null, sx = 0, sy = 0;
  const held = new Set();
  const setDir = (dx, dy) => {
    const want = new Set();
    if (dy < -DEAD) want.add('KeyW');
    if (dy > DEAD) want.add('KeyS');
    if (dx < -DEAD) want.add('KeyA');
    if (dx > DEAD) want.add('KeyD');
    for (const c of held) if (!want.has(c)) { held.delete(c); keys.delete(c); }
    for (const c of want) if (!held.has(c)) { held.add(c); keys.add(c); }
    // the wheel: as far as the thumb is off the middle, all of it at 70 % of the way, so gas and full lock fit on one diagonal
    analog.steer = stickId === null ? null : -curve(dx, 0.07, 0.7);
  };
  const stickEnd = () => {
    stickId = null; setDir(0, 0);
    knob.style.transform = 'translate(-50%,-50%)';
    stick.classList.remove('on');
  };
  root.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || stickId !== null || e.clientX > innerWidth * 0.45) return;
    stickId = e.pointerId; sx = e.clientX; sy = e.clientY;
    stick.style.left = sx + 'px'; stick.style.top = sy + 'px';
    stick.classList.add('on');
  });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - sx, dy = e.clientY - sy;
    const l = Math.hypot(dx, dy);
    if (l > STICK_R) { dx *= STICK_R / l; dy *= STICK_R / l; }
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    setDir(dx / STICK_R, dy / STICK_R);
  });
  for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, (e) => { if (e.pointerId === stickId) stickEnd(); });

  // --- camera swipe on the right part of the screen
  const look = root.querySelector('#touch-look');
  let lookId = null, lx = 0, ly = 0;
  look.addEventListener('pointerdown', (e) => {
    if (e.clientX <= innerWidth * 0.45 || lookId !== null) return;
    lookId = e.pointerId; lx = e.clientX; ly = e.clientY;
  });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookId || !isPlaying()) return;
    player.onMouseDelta((e.clientX - lx) * LOOK_SENS, (e.clientY - ly) * LOOK_SENS);
    lx = e.clientX; ly = e.clientY;
  });
  for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, (e) => { if (e.pointerId === lookId) lookId = null; });

  // --- buttons: hold = key down while pressed, tap = one press
  for (const b of root.querySelectorAll('button')) {
    const hold = b.dataset.hold, tap = b.dataset.tap;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      b.classList.add('down');
      if (tap === 'Tab') return;   // телефон открывает click: иначе тот же палец нажмёт ✕, который появится под ним
      key(hold || tap, true);
      if (tap) setTimeout(() => key(tap, false), 60);
    });
    if (tap === 'Tab') b.addEventListener('click', () => { key(tap, true); key(tap, false); });
    const up = () => { if (b.classList.contains('down')) { b.classList.remove('down'); if (hold) key(hold, false); } };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
  }

  // full screen on the first touch (Android; iOS Safari has no element fullscreen and ignores it)
  const fs = () => {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
  };
  window.addEventListener('pointerdown', fs, { once: true });
  return root;
}
