// Places of honour: no stalls, no yard things, no heaps of sand in front of them. [x0, z0, x1, z1]
const RECTS = [[-346, -72, -222, 18], [955, -466, 1106, -194], [838, -524, 888, -482], [664, -218, 700, -166], [836, 236, 918, 266],
  [-46, -456, 104, -204], [676, -756, 756, -640], [-544, -900, -440, -822], [1300, -886, 1440, -760], [-345, -345, -172, -206], [553, -318, 649, -206], [556, -613, 653, -488], [94, 1384, 252, 1412], [388, -152, 458, -80], [1143, 116, 1341, 240]];
export const parade = (x, z, r = 0) => RECTS.some(([a, b, c, d]) => x > a - r && x < c + r && z > b - r && z < d + r);
// Ala-Too, from the museum to the arch: people, flowers and ice cream belong there (dressing.js, busy.js), but no garages, tyre shops, pitches or picnics (lots.js)
export const onSquare = (x, z) => x > -72 && x < 112 && z > -130 && z < 222;
