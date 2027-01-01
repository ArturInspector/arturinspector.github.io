// The browser may lose the page at any moment: the video card runs out of memory (the images are freed from RAM, so nothing can be
// refilled in place) or a phone kills the tab. Then the page loads again: the rider is put back where he was, with lighter textures.
const KEY = 'bishkek_ride_v1', FRESH = 30 * 60e3;
let was = null;
try { was = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { /* ignore */ }
if (was && Date.now() - was.at > FRESH) was = null;
const write = (o) => { try { sessionStorage.setItem(KEY, JSON.stringify(o)); } catch { /* ignore */ } };
const params = new URLSearchParams(location.search);

const crashed = Boolean(was && !was.left);             // the page did not say goodbye: it was killed or lost its picture
const crashes = (was?.crashes || 0) + (crashed ? 1 : 0);
export const CRASHES = crashes;                        // of this tab: phoneMem.js asks for less after every one
export const LIGHT = params.get('light') === '1' || crashes > 0;     // smaller textures for the rest of this tab's life
export const TITLE = Boolean(was?.title) || params.get('title') === '1';
export const BACK = params.get('new') === '1' || TITLE || !was?.pos ? null : { ...was, crashed };
// Alive from the first line until the goodbye (pagehide): a tab killed while it loads is a crash as well. It used not to count, so an
// iPhone short of memory loaded the full weight again and again, until Safari gave up: "A problem repeatedly occurred".
let state = { ...(BACK ? { pos: was.pos, car: was.car, work: was.work } : {}), at: Date.now(), crashes, left: false }, lost = false, bye = false;
write(state);
// closed, reloaded or left by the player: not a crash
addEventListener('pagehide', () => { if (!lost) write({ ...state, at: Date.now(), left: true }); });
addEventListener('pageshow', (e) => { if (e.persisted) { bye = false; write(state); } });

export function remember(o) { state = { at: Date.now(), crashes, left: false, ...o }; write(state); }
export function toTitle() { state = { at: Date.now(), crashes, left: true, title: true }; write(state); location.reload(); }

export function guard(canvas) {
  // Safari keeps the pictures of a page that is gone for a while, and the next one finds no room: give them back at once
  addEventListener('pagehide', (e) => { if (!e.persisted) { bye = true; canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); } });
  const again = () => location.reload();
  canvas.addEventListener('webglcontextlost', () => {
    if (bye) return;
    lost = true;
    console.warn('video card reset, coming back');
    write({ ...state, at: Date.now(), left: false });
    setTimeout(again, 2500);                            // the browser does not always give the picture back
  });
  canvas.addEventListener('webglcontextrestored', again);
}
