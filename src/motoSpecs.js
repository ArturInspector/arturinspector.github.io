// What the player rides: the courier's scooter and three real motorcycles. m kg with the rider; power W per kg at the wheel, launch m/s²: what the
// first gear can push with; easy, full: m/s without Shift and with it; drag 1/m; grip of the tyres; lean: how quickly it falls into a bend, 1/s, at
// walking pace and flat out; wheelie: [m/s² at which the front gets light, rad per m/s² more, most]; tops: share of the top speed at which each gear ends.
// The place of the rider in metres from the middle of the ground between the wheels: hands, hips, feet; back: how far the chest lies forward, at rest and flat out.
const PAINT = {
  red: ['Красный', [0.62, 0.02, 0.02]], black: ['Чёрный', [0.03, 0.03, 0.034]], white: ['Белый', [0.88, 0.88, 0.86]], blue: ['Синий', [0.03, 0.16, 0.56]], silver: ['Серебро', [0.62, 0.64, 0.66]], yellow: ['Жёлтый', [0.90, 0.66, 0.02]],
  green: ['Зелёный', [0.10, 0.56, 0.06]], orange: ['Оранжевый', [0.86, 0.28, 0.01]], violet: ['Фиолетовый', [0.26, 0.05, 0.42]], graphite: ['Графит', [0.22, 0.24, 0.26]],
};
const as = (...k) => k.map((n) => PAINT[n]);
export const MOTOS = {
  scooter: { name: 'Мопед курьера', m: 185, AF: 0.667, AR: 0.56, power: 54, launch: 5.4, easy: 13.6, full: 19.4, drag: 0.0024, grip: 1, lean: [9.5, 6.4], wheelie: [4.4, 0.12, 0.12], half: 0.56, scale: 1.14, colors: null },
  ybr: { name: 'Yamaha YBR 125', file: 'mo_ybr', lamp: [0, 0.89, 0.50], m: 205, power: 33, launch: 4.2, easy: 17, full: 30.5, drag: 0.0011, grip: 0.98, lean: [8.6, 4.6], wheelie: [4.6, 0.10, 0.10], half: 0.5, tops: [0.29, 0.47, 0.64, 0.82, 1.04], red: 9000, voice: 'thump',
    hand: [0.30, 1.06, 0.17], hips: [0.86, -0.25], foot: [0.17, 0.33, -0.02], knee: 0.30, back: [0.12, 0.44], colors: as('blue', 'red', 'black', 'silver') },
  fz09: { name: 'Yamaha MT-09', file: 'mo_fz09', lamp: [0, 0.91, 0.62], m: 278, power: 262, launch: 9.6, easy: 25, full: 62.5, drag: 0.00100, grip: 1.14, lean: [8.2, 3.4], wheelie: [6.3, 0.10, 0.42], half: 0.52, tops: [0.42, 0.56, 0.69, 0.80, 0.91, 1.05], red: 11200, voice: 'three',
    hand: [0.335, 1.115, 0.255], hips: [0.90, -0.24], foot: [0.21, 0.36, -0.24], knee: 0.26, back: [0.26, 0.66], colors: as('blue', 'graphite', 'red', 'orange', 'black') },
  panigale: { name: 'Ducati Panigale V4', file: 'mo_panigale', lamp: [0, 0.72, 0.76], m: 276, power: 470, launch: 10.6, easy: 30, full: 83, drag: 0.00074, grip: 1.26, lean: [7.6, 2.8], wheelie: [6.9, 0.09, 0.36], half: 0.5, tops: [0.47, 0.60, 0.72, 0.83, 0.93, 1.04], red: 14000, voice: 'four',
    hand: [0.325, 0.89, 0.375], hips: [0.93, -0.33], foot: [0.19, 0.44, -0.33], knee: 0.24, back: [0.68, 1.35], colors: as('red', 'black', 'white', 'yellow', 'green', 'violet') },
};
