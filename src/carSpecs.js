// What the player's cars are made of: weight, engine, gearbox, which wheels pull, springs. Close to the real ones, rounded.
// m kg with the driver, front share of the weight, cg height; pull: share of the torque on the front axle (1 front, 0 rear);
// tq: [rpm, N·m]; line: the revs it shifts at under full throttle; dct: no torque converter, shifts at once; loose: how far the tail may go before the
// electronics step in (rad/s); grip of its tyres; cda: drag; dive, roll: how far the body leans per m/s²; ride: springs, 1 = the Camry; brake N·m front, rear
const CAMRY = {
  name: 'Toyota Camry 70', m: 1590, front: 0.585, cg: 0.55, pull: 1, gears: [5.25, 3.03, 1.95, 1.457, 1.22, 1.0, 0.808, 0.673], rev: 4.01, final: 2.8, vmax: 214,
  tq: [[700, 130], [1200, 170], [2000, 205], [3000, 225], [4200, 243], [5000, 245], [6000, 232], [6600, 215], [6900, 0]], line: 6350, cruise: 1900, shift: 0.28, inertia: 0.17,
  loose: 0.07, grip: 1, cda: 0.5 * 1.2 * 0.28 * 2.25, dive: 0.0046, roll: 0.0075, ride: 1, brake: [2150, 850], lsd: 0, lamp: [0.68, 0.74, 2.35], paint: [0.70, 0.72, 0.74], tint: 0.45, voice: 1,
};
const car = (o) => ({ ...CAMRY, ...o });
export const SPECS = {
  camry70: CAMRY,
  nexia: car({ name: 'Daewoo Nexia', m: 1070, front: 0.61, cg: 0.54, pull: 1, gears: [3.55, 1.95, 1.28, 0.97, 0.76], rev: 3.33, final: 3.94, vmax: 172, tq: [[700, 60], [1500, 98], [2500, 115], [3400, 123], [4500, 118], [5400, 104], [6000, 88], [6300, 0]], line: 5600, cruise: 2300, shift: 0.42, inertia: 0.11, dct: 1,
    loose: 0.16, grip: 0.92, cda: 0.5 * 1.2 * 0.34 * 1.95, dive: 0.0062, roll: 0.0098, ride: 0.9, brake: [1350, 520], lamp: [0.56, 0.62, 2.1], paint: [0.80, 0.80, 0.78], tint: 0.15, voice: 0.9 }),
  tucson: car({ name: 'Hyundai Tucson', m: 1690, front: 0.58, cg: 0.64, pull: 0.65, gears: [4.64, 2.83, 1.84, 1.39, 1.0, 0.77], rev: 3.39, final: 3.2, vmax: 201, tq: [[700, 130], [1500, 235], [2200, 262], [4500, 262], [5500, 226], [6200, 180], [6500, 0]], line: 5900, cruise: 1800,
    loose: 0.07, cda: 0.5 * 1.2 * 0.33 * 2.6, dive: 0.0056, roll: 0.0094, ride: 0.95, brake: [2300, 950], lamp: [0.66, 0.82, 2.1], paint: [0.10, 0.22, 0.42], tint: 0.6 }),
  w212: car({ name: 'Mercedes-Benz E 350', m: 1810, front: 0.53, cg: 0.55, pull: 0, gears: [4.38, 2.86, 1.92, 1.37, 1.0, 0.82, 0.73], rev: 3.42, final: 3.07, vmax: 250, tq: [[600, 200], [1500, 300], [2500, 345], [3500, 370], [5000, 366], [6000, 345], [6500, 330], [6900, 0]], line: 6400, cruise: 1700, shift: 0.24, inertia: 0.2,
    loose: 0.09, grip: 1.03, cda: 0.5 * 1.2 * 0.26 * 2.31, dive: 0.0042, roll: 0.0066, ride: 0.95, brake: [2700, 1250], lamp: [0.70, 0.70, 2.25], paint: [0.035, 0.037, 0.042], tint: 0.8, voice: 0.95 }),
  e46: car({ name: 'BMW M3 E46', m: 1570, front: 0.51, cg: 0.49, pull: 0, gears: [4.23, 2.53, 1.67, 1.23, 1.0, 0.83], rev: 3.75, final: 3.62, vmax: 250, tq: [[800, 180], [2000, 280], [3000, 320], [4000, 345], [4900, 365], [6000, 350], [7000, 330], [7900, 300], [8150, 0]], line: 7700, cruise: 2200, shift: 0.16, inertia: 0.13, dct: 1,
    loose: 0.5, grip: 1.08, cda: 0.5 * 1.2 * 0.32 * 2.1, dive: 0.0030, roll: 0.0044, ride: 1.5, brake: [2600, 1250], lsd: 900, lamp: [0.62, 0.62, 2.05], paint: [0.36, 0.39, 0.42], tint: 0.4, voice: 1.15 }),
  m2: car({ name: 'BMW M2', m: 1590, front: 0.52, cg: 0.48, pull: 0, gears: [4.81, 2.59, 1.70, 1.28, 1.0, 0.84, 0.67], rev: 4.17, final: 3.46, vmax: 250, tq: [[800, 200], [1400, 440], [2500, 465], [4750, 465], [5600, 440], [6500, 395], [7000, 340], [7150, 0]], line: 6850, cruise: 2000, shift: 0.09, inertia: 0.15, dct: 1,
    loose: 0.46, grip: 1.12, cda: 0.5 * 1.2 * 0.35 * 2.2, dive: 0.0026, roll: 0.0038, ride: 1.65, brake: [2900, 1350], lsd: 1100, lamp: [0.66, 0.64, 2.0], paint: [0.03, 0.21, 0.40], tint: 0.5, voice: 1.1 }),
  amggt: car({ name: 'Mercedes-AMG GT', m: 1650, front: 0.47, cg: 0.45, pull: 0, gears: [3.40, 2.19, 1.63, 1.29, 1.03, 0.84, 0.63], rev: 2.79, final: 3.67, vmax: 304, tq: [[800, 260], [1600, 590], [2000, 600], [5000, 600], [6000, 540], [6700, 460], [7100, 380], [7250, 0]], line: 6900, cruise: 1900, shift: 0.10, inertia: 0.18, dct: 1,
    loose: 0.42, grip: 1.18, cda: 0.5 * 1.2 * 0.36 * 2.2, dive: 0.0022, roll: 0.0032, ride: 1.75, brake: [3100, 1700], lsd: 1300, lamp: [0.68, 0.56, 1.95], paint: [0.86, 0.60, 0.02], tint: 0.5, voice: 0.8 }),
  huracan: car({ name: 'Lamborghini Huracán', m: 1530, front: 0.43, cg: 0.43, pull: 0.30, gears: [3.13, 2.25, 1.72, 1.37, 1.13, 0.95, 0.79], rev: 2.75, final: 3.9, vmax: 325, tq: [[900, 280], [2000, 400], [3500, 470], [5000, 530], [6500, 560], [7500, 548], [8250, 520], [8500, 460], [8650, 0]], line: 8350, cruise: 2300, shift: 0.07, inertia: 0.13, dct: 1,
    loose: 0.24, grip: 1.24, cda: 0.5 * 1.2 * 0.36 * 2.0, dive: 0.0016, roll: 0.0024, ride: 2.0, brake: [3200, 2000], lsd: 1400, lamp: [0.70, 0.52, 1.85], paint: [0.80, 0.24, 0.01], tint: 0.55, voice: 1.4 }),
};
export const GARAGE = Object.keys(SPECS);
