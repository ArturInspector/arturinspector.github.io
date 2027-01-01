// Title pictures: drawn posters of the city and its people, with path-traced frames of the game's own places between them,
// cross-fading behind the loading bar and the start button.
// The first one is the loading poster itself (styles.css); the next is fetched only while the current one is on show.
const FRAMES = ['alley', 'chai', 'garden', 'yard', 'evening', 'poli', 'cart'];
// web-assets/loading/<name>.webp (1920x1080) and <name>_tall.webp (810x1440)
const ART = ['ala_too', 'tsum', 'osh_bazaar', 'chuy_taxi', 'philharmonic_beka', 'opera', 'erkindik', 'dordoi', 'marshrutka', 'samsa', 'white_house', 'victory_wedding',
  'street_racer', 'apa', 'turnik', 'circus', 'coffee', 'winter_smog', 'ala_archa', 'airport', 'cinema', 'kok_boru', 'zhanna', 'roof_night'];
const HOLD = 6000;

// a new order every visit: three drawn posters, then one frame of the game
function order() {
  const mix = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const art = mix(ART).map((n) => `loading/${n}`), frames = mix(FRAMES).map((n) => `poster_${n}`), out = [];
  if (!art.length) return FRAMES.map((n) => `poster_${n}`);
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
  const tall = matchMedia('(max-aspect-ratio: 1/1)'), NAMES = order();
  let i = 0, timer = 0, over = false, shown = null;
  const next = async () => {
    const first = i % (NAMES.length + 1) === NAMES.length;   // full circle: back to the poster below
    const img = new Image();
    if (!first) {
      const got = ready(img);
      img.src = `/web-assets/${NAMES[i % (NAMES.length + 1)]}${tall.matches ? '_tall' : ''}.webp`;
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
      if (i === 1) shown.style.transition = 'opacity 0.3s';   // the first one must not wait out a long fade while the city is being built
      el.append(shown);
      shown.getBoundingClientRect();   // start the fade from zero
      shown.classList.add('on');
    } else old?.classList.remove('on');
    if (old) setTimeout(() => old.remove(), 2000);
    timer = setTimeout(next, HOLD);
  };
  timer = setTimeout(next, 400);   // a drawn poster comes up at once
  return () => { over = true; clearTimeout(timer); };
}
