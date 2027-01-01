// The title: one flight over the city, through the word between the houses and down behind the Camry, where the game begins (filmed in the
// game itself). The flight is played once, then its last seconds, the Camry waiting on Chuy, go round. The frame under it is the first one of the flight
// (styles.css). Where the browser does not play it (saving data, low battery), pictures of the city change instead.
import { LITE } from './phone.js';

const NAMES = ['alley', 'chai', 'garden', 'yard', 'evening', 'poli', 'cart'];
const HOLD = 7000, WAIT = 11;   // s: here the camera has arrived

export function startCover(el) {
  if (navigator.connection?.saveData) return () => {};
  const tall = matchMedia('(max-aspect-ratio: 1/1)').matches, v = document.createElement('video');
  let stop = () => {}, over = false;
  Object.assign(v, { muted: true, playsInline: true, autoplay: true, preload: 'auto', src: tall ? '/web-assets/flight_tall.mp4' : LITE ? '/web-assets/flight_small.mp4' : '/web-assets/flight.mp4' });
  v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.className = 'film';
  const pictures = () => { if (over || !v.isConnected) return; v.remove(); el.classList.remove('film'); if (!LITE) stop = slides(el, tall); };      // on a phone the first picture stays: each of the others is 5 MB just when memory is short
  v.addEventListener('playing', () => { v.classList.add('on'); el.classList.add('film'); }, { once: true });
  v.addEventListener('timeupdate', () => { if (v.currentTime > 6.5) el.classList.remove('film'); });   // the word itself is out of the picture: the name comes back in letters
  v.addEventListener('ended', () => { v.currentTime = WAIT; v.play().catch(() => {}); });
  v.addEventListener('error', pictures, { once: true });
  el.append(v);
  v.play().catch(pictures);
  return () => { over = true; stop(); setTimeout(() => { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); }, 1000); };
}

function slides(el, tall) {
  let i = 0, timer = 0, over = false, shown = null;
  const next = async () => {
    const first = i % (NAMES.length + 1) === NAMES.length;   // full circle: back to the picture below
    const img = new Image();
    if (!first) {
      img.src = `/web-assets/poster_${NAMES[i % (NAMES.length + 1)]}${tall ? '_tall' : ''}.webp`;
      try { await img.decode(); } catch { if (!over) timer = setTimeout(next, HOLD); i++; return; }
    }
    if (over) return;
    i++;
    const old = shown;
    shown = null;
    if (!first) {
      shown = document.createElement('div');
      shown.className = 'shot';
      shown.style.backgroundImage = `url(${img.src})`;
      el.append(shown);
      shown.getBoundingClientRect();   // start the fade from zero
      shown.classList.add('on');
    } else old?.classList.remove('on');
    if (old) setTimeout(() => old.remove(), 2000);
    timer = setTimeout(next, HOLD);
  };
  timer = setTimeout(next, HOLD * 0.6);
  return () => { over = true; clearTimeout(timer); };
}
