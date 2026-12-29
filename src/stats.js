// How many people come, wait for the city, play and come back. No names, ids or cookies leave the browser: it remembers its own first day
// here (localStorage) and says each thing once a day; the receiver (server/stats) keeps only sums. Counted on the live site only.
//   visit  the page opened (new = this browser's first day)     load   the city is ready, s = seconds of waiting
//   play   3 minutes of real play today                         back   here again on the day after the first one
// from = where the browser first came from: ?f=ig|tt|yt|tg in the link, else the page or app it was opened in, else '' (typed by hand).
// ?me=1 this browser is not counted any more (the makers), ?me=0 counted again. ?stats=http://127.0.0.1:PORT on a local page: a test receiver.
const KEY = 'bishkek_stats_v1', DAY = 864e5, PLAY_S = 180, IDLE_MS = 30e3;
const q = new URLSearchParams(location.search), local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const test = local && /^http:\/\/127\.0\.0\.1:\d+$/.test(q.get('stats') || '') ? q.get('stats') : '';
const today = () => Math.floor((Date.now() + 6 * 36e5) / DAY);        // days by Bishkek time
let me = null;
try { me = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* ignore */ }
if (!me || !Number.isFinite(me.first)) me = { first: today(), off: Boolean(me?.off) };
const FROM = { ig: /instagram/i, tt: /tiktok|musical_ly|bytedance/i, yt: /youtube|youtu\.be/i, tg: /\/\/(\w+\.)?t\.me|telegram/i };
if (!('from' in me)) me.from = q.get('f') in FROM ? q.get('f') : Object.keys(FROM).find((k) => FROM[k].test(document.referrer + ' ' + navigator.userAgent)) || '';
if (q.has('me')) me.off = q.get('me') !== '0';
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch { /* private window: counted as new every time */ } };
const TO = test || (location.hostname === 'play.carpal.kg' && !navigator.webdriver && !q.has('cam') ? 'https://stats.carpal.kg' : '');
const on = Boolean(TO) && !me.off, kind = matchMedia('(pointer: coarse)').matches ? 'phone' : 'desk';

const newDay = () => { if (me.day !== today()) Object.assign(me, { day: today(), sent: [], sec: 0 }); };
function say(e, more) {
  if (!on || me.sent.includes(e)) return;
  me.sent.push(e); save();
  try { navigator.sendBeacon(TO + '/e', JSON.stringify({ e, k: kind, f: me.from, ...more })); } catch { /* the game does not depend on it */ }
}

newDay(); save();
say('visit', { new: me.first === me.day });
if (me.day === me.first + 1) say('back');

export const loaded = () => say('load', { s: Math.round(performance.now() / 1000) });

// the city starts by itself, so an open tab is not play: only seconds in sight, without the pause and with a key or a touch lately
let clock = 0;
export function playing(live) {
  if (!on || clock || me.sent.includes('play')) return;
  let hand = -Infinity;
  for (const ev of ['keydown', 'pointerdown', 'pointermove', 'touchstart', 'touchmove']) addEventListener(ev, () => { hand = performance.now(); }, { passive: true, capture: true });
  clock = setInterval(() => {
    if (document.hidden || !live() || performance.now() - hand > IDLE_MS) return;
    newDay(); me.sec++;
    if (me.sec >= PLAY_S) { say('play'); clearInterval(clock); } else if (me.sec % 5 === 0) save();
  }, 1000);
}
