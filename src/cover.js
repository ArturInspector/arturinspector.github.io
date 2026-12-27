// Title pictures: path-traced frames of the game's own places, cross-fading behind the start button.
// The first one is the loading poster itself (styles.css); the next is fetched only while the current one is on show.
const NAMES = ['alley', 'chai', 'garden', 'yard', 'evening', 'poli', 'cart'];
const HOLD = 7000;

export function startCover(el) {
  if (navigator.connection?.saveData) return () => {};
  const tall = matchMedia('(max-aspect-ratio: 1/1)');
  let i = 0, timer = 0, over = false, shown = null;
  const next = async () => {
    const first = i % (NAMES.length + 1) === NAMES.length;   // full circle: back to the poster below
    const img = new Image();
    if (!first) {
      img.src = `/web-assets/poster_${NAMES[i % (NAMES.length + 1)]}${tall.matches ? '_tall' : ''}.webp`;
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
