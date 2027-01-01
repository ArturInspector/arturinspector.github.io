// The title: one flight over the city, through the word between the houses and down behind the Camry, where the game begins (filmed in the
// game itself). The flight is played once, then its last seconds, the Camry waiting on Chuy, go round. The frame under it is the first one of the flight
// (styles.css). Where the browser does not play it (saving data, low battery), pictures of the city change instead.
// On a computer the pictures also come after the flight, for the one who stays in the menu: drawn posters of the city and its people, with
// path-traced frames of the game's own places between them. The flight itself is never covered.
import { LITE } from './phone.js';

const FRAMES = ['alley', 'chai', 'garden', 'yard', 'evening', 'poli', 'cart'];
// web-assets/loading/<name>.webp (1920x1080) and <name>_tall.webp (810x1440)
const ART = ['ala_too', 'tsum', 'osh_bazaar', 'chuy_taxi', 'philharmonic_beka', 'opera', 'erkindik', 'dordoi', 'marshrutka', 'samsa', 'white_house', 'victory_wedding',
  'street_racer', 'apa', 'turnik', 'circus', 'coffee', 'winter_smog', 'ala_archa', 'airport', 'cinema', 'kok_boru', 'zhanna', 'roof_night'];
const HOLD = 6000, WAIT = 11;   // s: here the camera has arrived

// a new order every visit: three drawn posters, then one frame of the game
function order() {
  const mix = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const art = mix(ART).map((n) => `loading/${n}`), frames = mix(FRAMES).map((n) => `poster_${n}`), out = [];
  for (let i = 0, f = 0; i < art.length; i++) { out.push(art[i]); if (i % 3 === 2 && f < frames.length) out.push(frames[f++]); }
  return out;
}

// The file is here once it has loaded. Decoding ahead only spares a hitch in the fade, and while the city is being built
// its promise can hang for the whole load, so it gets half a second and no more.
function ready(img) {
  return new Promise((ok, no) => {
    img.onload = () => Promise.race([img.decode().catch(() => {}), new Promise((r) => setTimeout(r, 500))]).then(ok);
    img.onerror = no;
  });
}

export function startCover(el) {
  if (navigator.connection?.saveData) return () => {};
  const tall = matchMedia('(max-aspect-ratio: 1/1)').matches, v = document.createElement('video');
  let stop = () => {}, over = false, after = false;
  Object.assign(v, { muted: true, playsInline: true, autoplay: true, preload: 'auto', src: tall ? '/web-assets/flight_tall.mp4' : LITE ? '/web-assets/flight_small.mp4' : '/web-assets/flight.mp4' });
  v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.className = 'film';
  const pictures = () => { if (over || !v.isConnected) return; v.remove(); el.classList.remove('film'); if (!LITE) stop = slides(el, tall); };      // on a phone the first picture stays: each of the others is 5 MB just when memory is short
  v.addEventListener('playing', () => { v.classList.add('on'); el.classList.add('film'); }, { once: true });
  v.addEventListener('timeupdate', () => { if (v.currentTime > 6.5) el.classList.remove('film'); });   // the word itself is out of the picture: the name comes back in letters
  v.addEventListener('ended', () => {
    v.currentTime = WAIT; v.play().catch(() => {});
    if (!LITE && !over && !after) { after = true; stop = slides(el, tall, true); }      // the flight has been seen whole: now the posters, over the Camry that waits
  });
  v.addEventListener('error', pictures, { once: true });
  el.append(v);
  v.play().catch(pictures);
  return () => { over = true; stop(); setTimeout(() => { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); }, 1000); };
}

function slides(el, tall, soft = false) {
  const NAMES = order();
  let i = 0, timer = 0, over = false, shown = null;
  const next = async () => {
    const first = i % (NAMES.length + 1) === NAMES.length;   // full circle: back to the picture below
    const img = new Image();
    if (!first) {
      const got = ready(img);
      img.src = `/web-assets/${NAMES[i % (NAMES.length + 1)]}${tall ? '_tall' : ''}.webp`;
      try { await got; } catch { if (!over) timer = setTimeout(next, HOLD); i++; return; }
    }
    if (over) return;
    i++;
    const old = shown;
    shown = null;
    if (!first) {
      shown = document.createElement('div');
      shown.className = 'shot';
      shown.style.backgroundImage = `url(${img.src})`;
      if (i === 1 && !soft) shown.style.transition = 'opacity 0.3s';   // the first one must not wait out a long fade while the city is being built
      el.append(shown);
      shown.getBoundingClientRect();   // start the fade from zero
      shown.classList.add('on');
    } else old?.classList.remove('on');
    if (old) setTimeout(() => old.remove(), 2000);
    timer = setTimeout(next, HOLD);
  };
  timer = setTimeout(next, 400);
  return () => { over = true; clearTimeout(timer); };
}
