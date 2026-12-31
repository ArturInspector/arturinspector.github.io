import { t } from './i18n.js';

// Hungry and beaten: any stall that sells food puts him back on his feet. What it sells is what falls out of it when it is run over.
const MENU = {
  fruit: [['персики', 40, 25], ['абрикосы', 35, 25], ['арбуз', 60, 35]], maksym: [['стакан максыма', 35, 30], ['стакан чалапа', 35, 30], ['жарму', 40, 30]], samsa: [['самсу', 70, 55], ['лепёшку', 30, 25]],
  coffee: [['кофе', 120, 35]], kiosk: [['сникерс', 60, 30], ['мороженое', 45, 30], ['пирожок', 35, 30]],
};
const OWN = { 'Семечки и курут': [['семечки', 30, 10], ['курут', 25, 15]], 'Тележка со сладостями': [['мороженое', 45, 30], ['варёную кукурузу', 60, 30]], 'Чужой пикник': null };

export class Snacks {
  constructor(o) { Object.assign(this, o); this.at = null; this.tick = 0; this.wait = 0; this.stats = { eaten: 0 }; }      // player chaos health delivery dialogue audio hud free()

  _find() {
    const P = this.player.position; if (P.y > 1.5 || P.y < -1.2) return null;
    for (let r = 0.6; r < 2.0; r += 0.6) for (let a = 0; a < 6.28; a += 0.785) { const o = this.chaos.breaks.near(P.x + Math.sin(a) * r, P.z + Math.cos(a) * r, 0.5), M = o && (o.kind.name in OWN ? OWN[o.kind.name] : MENU[o.kind.in]); if (M && (o.kind.owner || o.kind.in === 'kiosk')) return { o, dish: M[Math.abs(Math.floor(o.x * 3.7 + o.z * 1.3)) % M.length] }; }
    return null;
  }
  hint() { const s = this.at; return s && this.wait <= 0 ? `E — ${t('купить')} ${t(s.dish[0])}, ${s.dish[1]} ${t('сом')}` : ''; }
  press() {
    const s = this.at; if (!s || this.wait > 0 || !this.free()) return false; const [dish, price, hp] = s.dish; if (this.delivery.money < price) { this.hud.showToast('Не хватает денег', 2); this.wait = 1; return true; }
    this.delivery.spend(price); this.health.hp = Math.min(100, this.health.hp + hp); this.audio.play('coins', -6); this.chaos.sfx.munch?.(); this.wait = 2.4; this.stats.eaten++; this.hud.showToast(`${t('Здоровье')} +${hp}`, 1.8); if (this.stats.eaten % 2) this.dialogue.bark('say_eat', false); return true;
  }
  update(dt) { this.wait -= dt; if ((this.tick -= dt) > 0) return; this.tick = 0.25; this.at = this.free() ? this._find() : null; }
}
