// Лица тех, кто звонит и пишет. Рисованные, без картинок.
const F = {
  Апа: { bg: '#f5c828', skin: '#e9ae7c', brow: 'M38 48L54 54M82 48L66 54', mouth: '<ellipse cx="60" cy="82" rx="10" ry="6" fill="#7c1c17"/>',
    back: '<path d="M60 6C24 6 16 38 20 66Q24 98 60 104Q96 98 100 66C104 38 96 6 60 6Z" fill="#d92b1c"/><path d="M60 6C96 6 104 38 100 66Q96 98 60 104Q88 80 84 44Q80 18 60 6Z" fill="#ab1d11"/><path d="M48 100L36 118L58 110L62 119L72 101Z" fill="#d92b1c"/>',
    top: '<path d="M34 46Q60 18 86 46Q60 34 34 46Z" fill="#2a1c17"/><g fill="#f5c828"><circle cx="38" cy="22" r="4"/><circle cx="60" cy="15" r="4"/><circle cx="82" cy="22" r="4"/><circle cx="25" cy="48" r="4"/><circle cx="95" cy="48" r="4"/><circle cx="28" cy="74" r="4"/><circle cx="92" cy="74" r="4"/></g>', body: '#256b72' },
  Бека: { bg: '#c8281c', skin: '#dc9d6c', wide: 5, brow: 'M37 50L54 53M83 50L66 53', mouth: '<path d="M46 83Q60 77 74 83" stroke="#5e1712" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M44 74Q60 66 76 74Q60 79 44 74Z" fill="#231a17"/>',
    back: '', top: '<path d="M27 48Q26 16 60 16T93 48Q84 32 60 32T27 48Z" fill="#231a17"/>', body: '#17181b', extra: '<path d="M48 100L60 116L72 100" fill="#fff"/><path d="M42 98Q60 122 78 98" stroke="#f5c828" stroke-width="5" fill="none"/>' },
  Таалай: { bg: '#3f7fc4', skin: '#e2a878', brow: 'M39 49Q47 45 54 49M81 49Q73 45 66 49', mouth: '<path d="M46 78Q60 94 74 78Z" fill="#fff" stroke="#7c1c17" stroke-width="3"/>',
    back: '', top: '<path d="M28 46Q24 12 58 14Q96 12 92 46L86 34H34Z" fill="#231a17"/>', body: '#e0632b' },
  Жанна: { bg: '#fffaf0', skin: '#f0bd93', brow: 'M39 48H54M81 48H66', mouth: '<path d="M50 81H70" stroke="#b3261d" stroke-width="6" stroke-linecap="round"/>',
    back: '<path d="M24 98Q16 14 60 12T96 98Z" fill="#191a1d"/>', top: '<path d="M32 50Q34 24 60 24T88 50Q78 32 60 34T32 50Z" fill="#191a1d"/><path d="M27 58Q24 12 60 12T93 58" stroke="#f5c828" stroke-width="6" fill="none"/><path d="M27 62V74Q30 86 46 84" stroke="#f5c828" stroke-width="5" fill="none"/>', body: '#f5c828' },
  Нурик: { bg: '#8d939e', skin: '#dda371', brow: 'M39 47L53 50M81 47L67 50', mouth: '<path d="M52 82Q60 78 68 82" stroke="#7c1c17" stroke-width="4" fill="none" stroke-linecap="round"/>',
    back: '', top: '<path d="M29 44Q28 16 60 16T91 44Z" fill="#1d3fae"/><rect x="25" y="40" width="70" height="9" rx="4" fill="#142e84"/>', body: '#1d3fae' },
  Кассир: { bg: '#4b8a43', skin: '#dda371', brow: 'M39 49H54M81 49H66', mouth: '<path d="M50 80Q60 86 70 80" stroke="#7c1c17" stroke-width="4" fill="none"/>', back: '',
    top: '<path d="M30 44V22Q44 8 60 16Q78 8 90 22V44Z" fill="#fff"/>', body: '#fff' },
};
const OTHER = { bg: '#8d939e', skin: '#dda371', brow: 'M39 49H54M81 49H66', mouth: '<path d="M50 81H70" stroke="#7c1c17" stroke-width="4"/>', back: '', top: '<path d="M28 46Q26 14 60 14T92 46Q78 32 60 34T28 46Z" fill="#231a17"/>', body: '#5a5f69' };

export function face(who) {
  const f = F[who] || OTHER, w = 29 + (f.wide || 0);
  return `<svg viewBox="0 0 120 120" aria-hidden="true"><rect width="120" height="120" fill="${f.bg}"/><path d="M6 124Q12 90 60 90T114 124Z" fill="${f.body}"/>${f.back}`
    + `<ellipse cx="60" cy="60" rx="${w}" ry="34" fill="${f.skin}"/><path d="M60 26Q${60 + w * 1.05} 28 ${60 + w} 62Q${58 + w} 90 60 94Q78 74 74 50Q72 34 60 26Z" fill="#000" opacity=".09"/>${f.top}`
    + `<path d="${f.brow}" stroke="#2a1c17" stroke-width="5" stroke-linecap="round" fill="none"/><circle cx="48" cy="61" r="4" fill="#2a1c17"/><circle cx="72" cy="61" r="4" fill="#2a1c17"/>`
    + `<path d="M60 60L56 72H63" fill="none" stroke="#000" stroke-opacity=".28" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${f.mouth}${f.extra || ''}</svg>`;
}
