import { HEAT_LEVELS } from '../cooking/Cookware.js';
import { STATES } from '../data/ingredients.js';
import { SIM_SPEED, cookInfo } from '../cooking/Heating.js';
import { sfx } from '../audio/Sfx.js';
import { tasteBarsHTML } from './SeasonUI.js';
import { amountLabel, spoonLabel } from '../cooking/Taste.js';
import { INGREDIENT_MAP } from '../data/ingredients.js';
import { logStep } from '../cooking/Recipe.js';

// ---------------------------------------------------------------------------
// フライパン・鍋の画面（第4段階）：火力・油/水・中に入っている食材の様子
// 温度・時間はすべてゲーム用の目安（推定値）。
// ---------------------------------------------------------------------------

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mmss = (sec) => `${Math.floor(sec / 60)}分${String(Math.floor(sec % 60)).padStart(2, '0')}秒`;

export class CookwareUI {
  constructor(game) {
    this.game = game;
    this.cw = null;
    const el = document.createElement('div');
    el.id = 'cook-panel';
    el.className = 'overlay';
    el.hidden = true;
    el.innerHTML = `
      <div class="panel cookp">
        <header><h2 id="cook-title"></h2><button id="cook-close" class="icon-btn" aria-label="閉じる">✕</button></header>
        <div class="temp"><span id="cook-temp">--</span><small id="cook-temp-note"></small></div>
        <div class="heat" id="cook-heat">${HEAT_LEVELS.map((h, i) => `<button data-heat="${i}">${h}</button>`).join('')}</div>
        <div class="liquid" id="cook-liquid"></div>
        <div class="actions" id="cook-actions"></div>
        <ul class="foods" id="cook-foods"></ul>
        <div class="seasonings" id="cook-seasonings"></div>
        <h4 class="cook-h">いまの味 <small>（推定値・0〜100）</small></h4>
        <div class="cook-taste" id="cook-taste"></div>
        <p class="note">温度・時間はゲーム用の目安（推定値）です。ゲーム内の時間は実際の${SIM_SPEED}倍の速さで進みます。</p>
      </div>`;
    document.getElementById('app').appendChild(el);
    this.el = el;
    this.$ = (id) => el.querySelector(id);
    this.$('#cook-close').addEventListener('click', () => this.close());
    el.addEventListener('pointerdown', (e) => { if (e.target === el) this.close(); });
    window.addEventListener('keydown', (e) => {
      if (this.el.hidden) return;
      if (e.code === 'Escape') this.close();
      const n = parseInt(e.key, 10);
      if (n >= 0 && n <= 3) this._setHeat(n); // 0=切 1=弱 2=中 3=強
    });
    this.$('#cook-heat').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) this._setHeat(parseInt(b.dataset.heat, 10));
    });
    this.$('#cook-liquid').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !this.cw) return;
      const t = b.dataset.liquid;
      this.cw.setLiquid(t === 'none' ? null : t);
      logStep({ oil: `${this.cw.name}に油を大さじ1ひく`, deepOil: `${this.cw.name}に揚げ油を500ml入れる`, water: `${this.cw.name}に水を1.5L入れる`, none: `${this.cw.name}の油・水を捨てる` }[t], { cw: this.cw });
      sfx(t === 'none' ? 'trash' : 'take');
      const msg = { oil: '油を大さじ1（約12g）ひきました', deepOil: '揚げ油を500ml入れました', water: '水を1.5L入れました', none: '中の液体を捨てました' }[t];
      this.game.ui.toast(msg, 1800);
      this._render(true);
    });
    // 混ぜる・炒め続ける・ふた
    this.$('#cook-actions').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !this.cw) return;
      const a = b.dataset.a;
      if (a === 'stir') this.cw.stir();
      if (a === 'auto') {
        this.cw.autoStir = !this.cw.autoStir;
        if (this.cw.autoStir) logStep('炒め続ける（混ぜながら加熱）', { cw: this.cw });
        this.game.ui.toast(this.cw.autoStir ? '炒め続けます（自動で混ぜる）' : '炒めるのをやめました', 1500);
      }
      if (a === 'lid') {
        this.cw.setLid(!this.cw.lid);
        this.game.ui.toast(this.cw.lid ? 'ふたをしました。弱火にすると「煮込む」になります' : 'ふたを取りました', 1800);
      }
      this._render(true);
    });
    this._t = 0;
  }

  get isOpen() { return !this.el.hidden; }

  open(cw) {
    this.cw = cw;
    this.game.input.keys.clear();
    this.el.hidden = false;
    this._render(true);
  }

  close() {
    this.el.hidden = true;
    this.cw = null;
  }

  _setHeat(level) {
    if (!this.cw) return;
    this.cw.setHeat(level);
    sfx(level ? 'take' : 'click');
    if (level > 0 && this.cw.kind === 'pot' && this.cw.liquid !== 'water' && !this.cw.items.length) {
      this.game.ui.toast('鍋が空です。水を入れてから火にかけましょう（空焚き注意）', 2200);
    }
    this._render(true);
  }

  /** 毎フレーム呼ぶ（4回/秒だけ書き直す） */
  update(dt) {
    if (!this.isOpen) return;
    this._t += dt;
    if (this._t > 0.25) { this._t = 0; this._render(false); }
  }

  _render(full) {
    const cw = this.cw;
    if (!cw) return;
    if (full) {
      this.$('#cook-title').textContent = cw.name;
      for (const b of this.$('#cook-heat').children) b.classList.toggle('on', parseInt(b.dataset.heat, 10) === cw.heat);
      const L = cw.liquid;
      const opts = cw.kind === 'pan'
        ? [['oil', '油をひく（大さじ1）', L === 'oil'], ['deepOil', '揚げ油を入れる（500ml）', L === 'deepOil'], ['none', '油を捨てる', !L]]
        : [['water', '水を入れる（1.5L）', L === 'water'], ['none', '水を捨てる', !L]];
      this.$('#cook-liquid').innerHTML = opts.map(([v, label, off]) => `<button data-liquid="${v}" ${off ? 'disabled' : ''}>${label}</button>`).join('');
      const acts = [['stir', '混ぜる', false]];
      if (cw.kind === 'pan') acts.push(['auto', cw.autoStir ? '炒め続ける：オン' : '炒め続ける：オフ', cw.autoStir]);
      else acts.push(['lid', cw.lid ? 'ふた：している' : 'ふたをする（煮込む）', cw.lid]);
      this.$('#cook-actions').innerHTML = acts.map(([a, l, on]) => `<button data-a="${a}" class="${on ? 'on' : ''}">${l}</button>`).join('');
    }
    // 入れた調味料・いまの味（推定）
    this.$('#cook-seasonings').innerHTML = cw.seasonings.length
      ? `<b>入れた調味料</b>${cw.seasonings.map((s) => `<span class="chip">${esc(INGREDIENT_MAP[s.id].name)} ${amountLabel(s.id, s.g)}・${spoonLabel(s.id, s.g)}</span>`).join('')}
         <small>からみ・しみこみ 約${Math.round(cw.absorb * 100)}%${cw.liquid === 'water' ? '（煮込むほどしみる）' : '（混ぜるとからむ）'}</small>`
      : '<small>調味料を持って、この鍋を狙うと入れられます（分量を決められます）</small>';
    const soup = cw.soupTaste();
    this.$('#cook-taste').innerHTML = (soup ? '<b class="sub-h">具の味</b>' : '') + tasteBarsHTML(cw.taste())
      + (soup && cw.seasonings.length ? `<b class="sub-h">汁の味</b>${tasteBarsHTML(soup)}` : '');
    const liquidName = { oil: '油', deepOil: '揚げ油', water: 'お湯' }[cw.liquid] || '';
    this.$('#cook-temp').textContent = `約${Math.round(cw.temp)}℃`;
    let note = cw.liquid === 'water' ? (cw.temp > 97 ? '沸騰中' : cw.temp > 85 ? 'もうすぐ沸騰' : '') : '';
    if (cw.liquid !== 'water' && cw.temp > 225) note = '高温：焦げやすい';
    this.$('#cook-temp-note').textContent = `${liquidName ? `${liquidName}の温度` : '鍋肌の温度'}（目安）${note ? `・${note}` : ''}　火を付けてから ${mmss(cw.time)}`;
    const foods = this.$('#cook-foods');
    if (!cw.items.length) {
      foods.innerHTML = `<li class="empty">${esc(cw.name)}は空です。食材を持って${esc(cw.name)}を狙うと入れられます。</li>`;
      return;
    }
    foods.innerHTML = cw.items.map((it) => {
      const c = it.cook || { peakCore: 20, core: 20, brown: 0, time: 0 };
      const done = cookInfo(it.ingredient.id).done;
      const pct = Math.min(100, Math.round((Math.max(0, c.core - 20) / Math.max(1, done - 20)) * 100));
      const brown = Math.min(100, Math.round(c.brown * 100));
      return `<li>
        <div class="row"><b>${esc(it.name)}</b>${it.cut ? `<span class="cut">${esc(it.cut.name)}</span>` : ''}<span class="chip state s-${it.state}">${STATES[it.state] ?? it.state}</span></div>
        <div class="meter"><span>中心</span><div class="bar core"><i style="width:${pct}%"></i></div><em>約${Math.round(c.core)}℃ / ${done}℃</em></div>
        ${cw.liquid === 'water' ? '' : `<div class="meter"><span>焼き色</span><div class="bar brown"><i style="width:${brown}%"></i></div><em>${brown < 30 ? '薄い' : brown < 80 ? 'こんがり' : brown < 100 ? '濃い' : '焦げ'}</em></div>`}
        <div class="small">${it.weight}g・加熱 ${mmss(c.time)}</div>
      </li>`;
    }).join('');
  }
}
