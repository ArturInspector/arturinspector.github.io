// What the player's cars are made of: weight, engine, gearbox, which wheels pull, springs. Close to the real ones, rounded.
// m kg with the driver, front share of the weight, cg height; pull: share of the torque on the front axle (1 front, 0 rear);
// tq: [rpm, N·m]; line: the revs it shifts at under full throttle; dct: no torque converter, shifts at once; loose: how far the tail may go before the
// electronics step in (rad/s); grip of its tyres; cda: drag; dive, roll: how far the body leans per m/s²; ride: springs, 1 = the Camry; brake N·m front, rear
// df: how hard the wings press it down, N per (m/s)²; off: what its tyres and locks are worth on soft ground, 0..1; colors: [name, sRGB, second colour of the livery]
const P = {
  white: ['Белый', [0.88, 0.88, 0.86]], black: ['Чёрный', [0.035, 0.036, 0.04]], silver: ['Серебро', [0.70, 0.72, 0.74]], graphite: ['Графит', [0.24, 0.26, 0.28]], navy: ['Тёмно-синий', [0.03, 0.10, 0.28]],
  blue: ['Синий', [0.03, 0.21, 0.52]], red: ['Красный', [0.68, 0.03, 0.03]], cherry: ['Вишнёвый', [0.30, 0.02, 0.05]], green: ['Зелёный', [0.03, 0.24, 0.13]], beige: ['Бежевый', [0.72, 0.64, 0.50]], yellow: ['Жёлтый', [0.90, 0.68, 0.02]],
  orange: ['Оранжевый', [0.80, 0.24, 0.01]], lime: ['Лайм', [0.42, 0.72, 0.04]], violet: ['Фиолетовый', [0.26, 0.05, 0.42]], sky: ['Голубой', [0.20, 0.52, 0.72]], matte: ['Хаки', [0.27, 0.29, 0.18]], bronze: ['Бронза', [0.42, 0.28, 0.16]],
};
const as = (k, rgb, two) => [P[k][0], rgb || P[k][1], two];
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
  x6m: car({ name: 'BMW X6 M', m: 2340, front: 0.52, cg: 0.66, pull: 0.40, gears: [5.0, 3.2, 2.14, 1.72, 1.31, 1.0, 0.82, 0.64], rev: 3.48, final: 3.15, vmax: 250, tq: [[700, 260], [1500, 610], [2200, 750], [5000, 750], [6000, 672], [6700, 590], [7050, 0]], line: 6650, cruise: 1800, shift: 0.13, inertia: 0.24,
    loose: 0.26, grip: 1.14, cda: 0.5 * 1.2 * 0.38 * 2.8, dive: 0.0034, roll: 0.0056, ride: 1.4, brake: [4100, 2000], lsd: 1300, off: 0.35, tint: 0.7, voice: 0.72,
    colors: [as('black'), as('white'), as('blue', [0.02, 0.17, 0.45]), as('red', [0.44, 0.02, 0.04]), as('graphite'), as('bronze')] }),
  g63: car({ name: 'Mercedes-Benz G-Class', m: 2575, front: 0.53, cg: 0.80, pull: 0.5, gears: [4.38, 2.86, 1.92, 1.37, 1.0, 0.82, 0.73], rev: 3.42, final: 4.11, vmax: 210, tq: [[600, 260], [1500, 440], [2800, 530], [4800, 530], [6000, 450], [6400, 400], [6700, 0]], line: 6150, cruise: 1700, shift: 0.24, inertia: 0.24,
    loose: 0.08, grip: 0.97, cda: 0.5 * 1.2 * 0.54 * 3.0, dive: 0.0070, roll: 0.0108, ride: 0.8, brake: [3700, 1700], lsd: 2600, off: 1, tint: 0.6, voice: 0.7,
    colors: [as('black'), as('white'), as('silver'), as('matte'), as('red', [0.40, 0.02, 0.03]), as('yellow')] }),
  m3gtr: car({ name: 'BMW M3 GTR', m: 1425, front: 0.51, cg: 0.44, pull: 0, gears: [4.23, 2.53, 1.67, 1.23, 1.0, 0.83], rev: 3.75, final: 3.62, vmax: 300, tq: [[900, 260], [2500, 400], [4000, 470], [5500, 500], [7000, 480], [7800, 440], [8200, 380], [8350, 0]], line: 7950, cruise: 2300, shift: 0.07, inertia: 0.12, dct: 1,
    loose: 0.52, grip: 1.22, cda: 0.5 * 1.2 * 0.36 * 2.1, df: 0.9, dive: 0.0018, roll: 0.0026, ride: 1.95, brake: [3000, 1500], lsd: 1300, tint: 0.35, voice: 1.2,
    colors: [as('silver', [0.66, 0.69, 0.72]), as('white', [0.90, 0.90, 0.89], [0.42, 0.012, 0.012]), as('black', [0.03, 0.03, 0.034], [0.55, 0.30, 0.02]), as('orange', [0.86, 0.30, 0.02], [0.012, 0.012, 0.014])] }),
  p930: car({ name: 'Porsche 911 Turbo', m: 1250, front: 0.39, cg: 0.47, pull: 0, gears: [2.25, 1.30, 0.89, 0.625], rev: 2.44, final: 4.22, vmax: 250, tq: [[900, 110], [2000, 175], [2900, 225], [3600, 335], [4000, 350], [5500, 335], [6500, 285], [6900, 220], [7000, 0]], line: 6600, cruise: 2200, shift: 0.24, inertia: 0.13, dct: 1,
    loose: 0.62, grip: 1.04, cda: 0.5 * 1.2 * 0.39 * 1.85, dive: 0.0030, roll: 0.0044, ride: 1.4, brake: [2000, 1300], lsd: 700, tint: 0.2, voice: 1.12,
    colors: [as('red'), as('silver'), as('black'), as('green'), as('white'), as('sky'), as('orange')] }),
  mustang: car({ name: 'Ford Mustang GT', m: 1670, front: 0.53, cg: 0.52, pull: 0, gears: [3.38, 2.0, 1.32, 1.0, 0.68], rev: 3.38, final: 3.55, vmax: 250, tq: [[700, 330], [2000, 460], [3500, 530], [4500, 540], [5500, 500], [6200, 440], [6500, 0]], line: 6050, cruise: 1700, shift: 0.18, inertia: 0.19, dct: 1,
    loose: 0.56, grip: 1.05, cda: 0.5 * 1.2 * 0.38 * 2.25, dive: 0.0038, roll: 0.0056, ride: 1.25, brake: [2700, 1300], lsd: 1000, tint: 0.5, voice: 0.66,
    colors: [as('red'), as('black'), as('yellow'), as('navy'), as('white'), as('silver')] }),
  veneno: car({ name: 'Lamborghini Veneno', m: 1525, front: 0.43, cg: 0.41, pull: 0.30, gears: [3.91, 2.44, 1.81, 1.46, 1.19, 0.97, 0.84], rev: 2.93, final: 3.0, vmax: 355, tq: [[900, 340], [2000, 500], [3500, 590], [5500, 690], [7000, 672], [8400, 634], [8700, 520], [8850, 0]], line: 8500, cruise: 2300, shift: 0.06, inertia: 0.17, dct: 1,
    loose: 0.24, grip: 1.30, cda: 0.5 * 1.2 * 0.40 * 2.1, df: 1.5, dive: 0.0012, roll: 0.0019, ride: 2.2, brake: [3400, 2200], lsd: 1600, tint: 0.6, voice: 1.45,
    colors: [as('silver', [0.42, 0.44, 0.46]), as('red', [0.62, 0.02, 0.02]), as('white'), as('green', [0.02, 0.30, 0.10]), as('yellow'), as('violet')] }),
  p1: car({ name: 'McLaren P1 GTR', m: 1515, front: 0.43, cg: 0.40, pull: 0, gears: [3.98, 2.61, 1.91, 1.48, 1.16, 0.91, 0.72], rev: 2.8, final: 3.31, vmax: 350, tq: [[900, 420], [2000, 760], [3500, 880], [5500, 900], [7000, 850], [8000, 780], [8300, 640], [8450, 0]], line: 8100, cruise: 2200, shift: 0.05, inertia: 0.15, dct: 1,
    loose: 0.30, grip: 1.40, cda: 0.5 * 1.2 * 0.42 * 2.05, df: 2.2, dive: 0.0010, roll: 0.0016, ride: 2.4, brake: [3600, 2300], lsd: 1700, tint: 0.4, voice: 1.0,
    colors: [as('yellow', [0.92, 0.66, 0.01]), as('orange', [0.92, 0.30, 0.01], [0.012, 0.012, 0.014]), as('white', undefined, [0.45, 0.01, 0.01]), as('black', undefined, [0.62, 0.20, 0.0]), as('sky', undefined, [0.55, 0.12, 0.0])] }),
};
// the first colour is the one each of them comes in
const more = {
  camry70: [as('silver'), as('white'), as('black'), as('graphite'), as('red', [0.42, 0.02, 0.03]), as('navy')], nexia: [as('white', [0.80, 0.80, 0.78]), as('silver'), as('cherry'), as('green'), as('beige'), as('navy')],
  tucson: [as('blue', [0.10, 0.22, 0.42]), as('white'), as('black'), as('silver'), as('red', [0.44, 0.03, 0.03]), as('graphite')], w212: [as('black'), as('white'), as('silver'), as('graphite'), as('navy'), as('cherry')],
  e46: [as('graphite', [0.36, 0.39, 0.42]), as('blue', [0.02, 0.10, 0.50]), as('red', [0.55, 0.02, 0.02]), as('yellow', [0.86, 0.62, 0.03]), as('black'), as('white')], m2: [as('blue', [0.03, 0.21, 0.40]), as('white'), as('black'), as('orange', [0.72, 0.20, 0.02]), as('graphite'), as('violet')],
  amggt: [as('yellow', [0.86, 0.60, 0.02]), as('silver'), as('black'), as('red', [0.55, 0.02, 0.03]), as('green'), as('white')], huracan: [as('orange'), as('lime'), as('yellow'), as('white'), as('black'), as('blue', [0.02, 0.18, 0.58]), as('violet')],
};
for (const [k, c] of Object.entries(more)) SPECS[k].colors = c;
// what else drives about the city: any of them can be taken from the street (theft.js)
Object.assign(SPECS, {
  fit2009: car({ name: 'Honda Fit', m: 1150, front: 0.62, cg: 0.56, pull: 1, gears: [2.996, 1.679, 1.067, 0.761, 0.552], rev: 1.96, final: 4.56, vmax: 180, tq: [[700, 70], [1500, 118], [3000, 134], [4800, 145], [5600, 138], [6600, 122], [6900, 0]], line: 6300, cruise: 2100, shift: 0.3, inertia: 0.10,
    loose: 0.08, grip: 0.96, cda: 0.5 * 1.2 * 0.33 * 2.2, dive: 0.0058, roll: 0.0092, ride: 0.95, brake: [1500, 580], tint: 0.3, voice: 1.1,
    colors: [as('silver'), as('white'), as('blue', [0.04, 0.22, 0.46]), as('red', [0.50, 0.03, 0.04]), as('black'), as('violet')] }),
  marshrutka: car({ name: 'Маршрутка', m: 2900, front: 0.52, cg: 0.92, pull: 0, gears: [5.05, 2.6, 1.52, 1.0, 0.78], rev: 4.76, final: 4.27, vmax: 140, tq: [[700, 120], [1400, 260], [1800, 300], [2600, 290], [3400, 240], [4000, 170], [4300, 0]], line: 3700, cruise: 1700, shift: 0.5, inertia: 0.32, dct: 1,
    loose: 0.05, grip: 0.86, cda: 0.5 * 1.2 * 0.40 * 4.4, dive: 0.0078, roll: 0.0125, ride: 0.8, brake: [3300, 1700], tint: 0.1, voice: 0.55,
    colors: [as('white'), as('yellow', [0.86, 0.66, 0.06]), as('silver')] }),
  damas: car({ name: 'Daewoo Damas', m: 890, front: 0.53, cg: 0.72, pull: 0, gears: [3.43, 2.11, 1.38, 1.0, 0.84], rev: 3.6, final: 5.12, vmax: 115, tq: [[800, 38], [1800, 55], [2800, 61], [3800, 58], [4800, 49], [5400, 40], [5800, 0]], line: 5100, cruise: 2500, shift: 0.45, inertia: 0.07, dct: 1,
    loose: 0.10, grip: 0.84, cda: 0.5 * 1.2 * 0.42 * 2.4, dive: 0.0082, roll: 0.0132, ride: 0.85, brake: [1150, 520], tint: 0.1, voice: 1.0,
    colors: [as('white'), as('silver'), as('beige'), as('blue')] }),
  w124: car({ name: 'Mercedes-Benz W124', m: 1470, front: 0.53, cg: 0.54, pull: 0, gears: [3.87, 2.25, 1.44, 1.0], rev: 5.59, final: 3.27, vmax: 205, tq: [[700, 130], [1500, 185], [2800, 212], [4000, 220], [5000, 205], [5700, 188], [6200, 0]], line: 5700, cruise: 1900, shift: 0.42, inertia: 0.19,
    loose: 0.34, grip: 0.95, cda: 0.5 * 1.2 * 0.30 * 2.1, dive: 0.0062, roll: 0.0096, ride: 0.85, brake: [2000, 1000], tint: 0.2, voice: 0.85,
    colors: [as('navy'), as('silver'), as('black'), as('cherry'), as('beige'), as('white')] }),
  audia4: car({ name: 'Audi A4', m: 1480, front: 0.57, cg: 0.54, pull: 0.5, gears: [3.67, 2.05, 1.37, 1.03, 0.80], rev: 3.45, final: 3.89, vmax: 220, tq: [[700, 120], [1750, 210], [3500, 212], [4600, 208], [5700, 184], [6400, 150], [6700, 0]], line: 6200, cruise: 2000, shift: 0.32, inertia: 0.14, dct: 1,
    loose: 0.12, grip: 1.0, cda: 0.5 * 1.2 * 0.31 * 2.1, dive: 0.0052, roll: 0.0082, ride: 1.05, brake: [2100, 900], off: 0.15, tint: 0.3, voice: 1.0,
    colors: [as('green'), as('silver'), as('black'), as('blue', [0.03, 0.12, 0.36]), as('white'), as('red', [0.50, 0.03, 0.04])] }),
  vaz2104: car({ name: 'ВАЗ-2104', m: 1100, front: 0.50, cg: 0.57, pull: 0, gears: [3.67, 2.10, 1.36, 1.0, 0.82], rev: 3.53, final: 3.9, vmax: 140, tq: [[700, 62], [1800, 94], [3000, 104], [3800, 103], [4800, 92], [5600, 76], [6100, 0]], line: 5500, cruise: 2300, shift: 0.5, inertia: 0.12, dct: 1,
    loose: 0.42, grip: 0.86, cda: 0.5 * 1.2 * 0.53 * 1.9, dive: 0.0074, roll: 0.0118, ride: 0.8, brake: [1350, 700], tint: 0.05, voice: 0.95,
    colors: [as('white', [0.82, 0.82, 0.78]), as('beige'), as('cherry'), as('green'), as('blue', [0.05, 0.16, 0.36]), as('yellow', [0.80, 0.62, 0.12])] }),
  q7: car({ name: 'Audi Q7', m: 2370, front: 0.53, cg: 0.68, pull: 0.42, gears: [4.17, 2.34, 1.52, 1.14, 0.87, 0.69], rev: 3.40, final: 4.0, vmax: 222, tq: [[700, 220], [1500, 440], [1900, 500], [2750, 500], [3600, 420], [4200, 370], [4700, 0]], line: 4350, cruise: 1550, shift: 0.22, inertia: 0.26,
    loose: 0.08, grip: 1.02, cda: 0.5 * 1.2 * 0.37 * 2.85, dive: 0.0054, roll: 0.0086, ride: 1.1, brake: [3700, 1700], off: 0.4, tint: 0.6, voice: 0.6,
    colors: [as('black'), as('white'), as('graphite'), as('silver'), as('navy'), as('bronze')] }),
  r34: car({ name: 'Nissan Skyline R34', m: 1610, front: 0.55, cg: 0.48, pull: 0.12, gears: [3.83, 2.36, 1.69, 1.31, 1.0, 0.79], rev: 3.28, final: 3.55, vmax: 265, tq: [[800, 160], [2500, 270], [3600, 360], [4400, 392], [5500, 380], [6800, 345], [7600, 290], [8000, 240], [8150, 0]], line: 7700, cruise: 2300, shift: 0.15, inertia: 0.13, dct: 1,
    loose: 0.40, grip: 1.12, cda: 0.5 * 1.2 * 0.34 * 2.1, df: 0.4, dive: 0.0026, roll: 0.0038, ride: 1.6, brake: [2800, 1400], lsd: 1200, tint: 0.3, voice: 1.08,
    colors: [as('blue', [0.02, 0.12, 0.56]), as('silver'), as('white'), as('black'), as('violet'), as('orange')] }),
});
// dear and fast ones after the everyday ones
export const GARAGE = ['camry70', 'fit2009', 'nexia', 'vaz2104', 'damas', 'marshrutka', 'w124', 'audia4', 'tucson', 'w212', 'q7', 'g63', 'x6m', 'e46', 'm2', 'r34', 'm3gtr', 'mustang', 'p930', 'amggt', 'huracan', 'veneno', 'p1'];
