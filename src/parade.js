// Places of honour: no stalls, no yard things, no heaps of sand in front of them. [x0, z0, x1, z1]
const RECTS = [[-346, -72, -222, 18], [955, -466, 1106, -194], [838, -524, 888, -482], [664, -218, 700, -166], [836, 236, 918, 266]];
export const parade = (x, z, r = 0) => RECTS.some(([a, b, c, d]) => x > a - r && x < c + r && z > b - r && z < d + r);
