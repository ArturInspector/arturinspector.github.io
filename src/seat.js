// The eye of the driver in the space of the car: info.seat is the middle of the head; a few models have it too near the wheel.
const SHIFT = { q7: [0.13, -0.16, 0.14], tucson: [0, 0, 0.12], x6m: [0, 0, 0.07] };      // up, along the car, to the left
export const eyeOf = (car, out) => { const [x, y, z] = car.hero.info.seat, [u, f, l] = SHIFT[car.model] || [0, 0, 0]; return out.set(x + l, y + 0.05 + u, z + 0.17 + f); };
// What is inside, where looking does not tell it: 'dash' has a dashboard and no wheel to be seen, 'none' has neither.
export const INSIDE = { nsx: 'none', fit2009: 'dash', w124: 'dash', m2: 'dash', m3gtr: 'dash', mustang: 'dash', amggt: 'dash', p1: 'dash', rx7: 'dash', gtr: 'dash' };
