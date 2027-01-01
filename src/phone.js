// Phones (?lite=1, set by index.html) get the light and the small things of the streets as well, in smaller doses: shadows of the whole
// district and of clouds, houses in the reflections, stone and glass of the well-known buildings, sunsets, riders, dogs, birds, the
// lamps of the far traffic, everything that is sold and planted along the pavements. ?rich=0 = the bare phone look as it was.
// What stays off: ambient occlusion, reflections on wet roads and the districts above Chuy with their greenery (memory).
const Q = new URLSearchParams(globalThis.location?.search || '');
export const LITE = Q.get('lite') === '1', RICH = LITE && Q.get('rich') !== '0', BARE = LITE && !RICH;
