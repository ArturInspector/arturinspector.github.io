// Places of honour: no stalls, no yard things, no heaps of sand in front of them. [x0, z0, x1, z1]
const RECTS = [[-346, -72, -222, 18], [955, -466, 1106, -194], [838, -524, 888, -482], [664, -218, 700, -166], [836, 236, 918, 266], [838, 26, 940, 92], [-44, -132, 80, -78], [700, 88, 800, 130], [286, 24, 376, 58]];
export const parade = (x, z, r = 0) => RECTS.some(([a, b, c, d]) => x > a - r && x < c + r && z > b - r && z < d + r);
// what stands there instead: flower bowls, benches and beds in straight rows, looking along [dx, dz]; a gap in the middle for the way in. [x0, z0, x1, z1, dx, dz]
export const ROWS = [[844, 66.5, 936, 70.5, 0, 1], [704, 105, 796, 105, 0, -1], [290, 43, 372, 43, 0, 1]];
// Ala-Too, from the museum to the arch: people, flowers and ice cream belong there (dressing.js, busy.js), but no garages, tyre shops, pitches or picnics (lots.js)
export const onSquare = (x, z) => x > -72 && x < 112 && z > -130 && z < 222;
