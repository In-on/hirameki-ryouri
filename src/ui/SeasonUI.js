import { TASTE_LABELS } from '../data/ingredients.js';
import { SEASONING, amountLabel, spoonLabel, gPerMl, dishTaste, saltWord, recipeAmount } from '../cooking/Taste.js';
import { ingredientPhoto } from '../ingredients/IngredientModels.js';
import { sfx } from '../audio/Sfx.js';
import { logStep } from '../cooking/Recipe.js';

// ---------------------------------------------------------------------------
// 調味料の分量を決める画面（第5段階）
// ・少々 / 小さじ1/2 / 小さじ1 / 大さじ1 / 大さじ2、＋−で細かく調整（g・ml）
// ・入れる前と後で、料理の味（推定）がどう変わるかをその場で見せる
// ---------------------------------------------------------------------------

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class SeasonUI {
  constructor(game) {
    this.game = game;
    const el = document.createElement('div');
    el.id = 'season-panel';
    el.className = 'overlay';
    el.hidden = true;
    el.innerHTML = `
      <div class="panel seasonp">
        <header><h2 id="sz-title"></h2><button id="sz-close" class="icon-btn" aria-label="閉じる">✕</button></header>
        <div class="sz-top">
          <img id="sz-photo" alt="" />
          <div>
            <div class="sz-amount" id="sz-amount"></div>
            <div class="sz-spoon" id="sz-spoon"></div>
          </div>
        </div>
        <div class="sz-presets" id="sz-presets"></div>
        <div class="sz-step">
          <button data-step="-10">−10</button><button data-step="-1">−1</button>
          <input id="sz-input" type="number" inputmode="decimal" min="0" step="0.1" />
          <span id="sz-unit"></span>
          <button data-step="1">＋1</button><button data-step="10">＋10</button>
        </div>
        <h4>味の変化 <small>（推定値・入れる前 → 入れた後）</small></h4>
        <div id="sz-taste" class="sz-taste"></div>
        <p class="note" id="sz-salt"></p>
        <button id="sz-add" class="primary">入れる</button>
      </div>`;
    document.getElementById('app').appendChild(el);
    this.el = el;
    this.$ = (s) => el.querySelector(s);
    this.$('#sz-close').addEventListener('click', () => this.close());
    el.addEventListener('pointerdown', (e) => { if (e.target === el) this.close(); });
    window.addEventListener('keydown', (e) => {
      if (this.el.hidden) return;
      if (e.code === 'Escape') this.close();
      if (e.code === 'Enter') this._add();
    });
    this.$('#sz-presets').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) this._set(parseFloat(b.dataset.g));
    });
    el.querySelector('.sz-step').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      // 1目盛り：液体は 1ml、粉などは 0.5g（コショウ・唐辛子は 0.1g）
      const s = SEASONING[this.id];
      const unitG = s.unit === 'ml' ? gPerMl(this.id) : this.id === 'blackpepper' || this.id === 'chili' ? 0.1 : 0.5;
      this._set(Math.max(0, this.g + parseFloat(b.dataset.step) * unitG));
    });
    this.$('#sz-input').addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      if (!Number.isFinite(v)) return;
      const s = SEASONING[this.id];
      this.g = Math.max(0, s.unit === 'ml' ? v * gPerMl(this.id) : v);
      this._render(false);
    });
    this.$('#sz-add').addEventListener('click', () => this._add());
  }

  get isOpen() { return !this.el.hidden; }

  /** 持っている調味料を、フライパン・鍋に入れる量を決める */
  open(item, cw) {
    this.item = item;
    this.cw = cw;
    this.id = item.ingredient.id;
    const s = SEASONING[this.id];
    this.$('#sz-title').textContent = cw.isDish ? `${item.name}を料理にかける` : `${item.name}を${cw.name}に入れる`;
    const photo = ingredientPhoto(this.id);
    this.$('#sz-photo').src = photo || '';
    this.$('#sz-photo').hidden = !photo;
    const presets = [['少々', s.pinch], ['小さじ1/2', s.tsp / 2], ['小さじ1', s.tsp], ['大さじ1', s.tsp * 3], ['大さじ2', s.tsp * 6]];
    this.$('#sz-presets').innerHTML = presets.map(([l, g]) => `<button data-g="${g}">${l}<small>${amountLabel(this.id, g)}</small></button>`).join('');
    this.$('#sz-unit').textContent = s.unit;
    this.game.input.keys.clear();
    this._set(s.tsp);
    this.el.hidden = false;
  }

  close() { this.el.hidden = true; }

  _set(g) {
    this.g = Math.round(g * 100) / 100;
    this._render(true);
  }

  _render(updateInput) {
    const id = this.id, g = this.g;
    const s = SEASONING[id];
    this.$('#sz-amount').textContent = amountLabel(id, g);
    this.$('#sz-spoon').textContent = `目安：${spoonLabel(id, g)}`;
    if (updateInput) this.$('#sz-input').value = s.unit === 'ml' ? Math.round((g / gPerMl(id)) * 10) / 10 : g;
    for (const b of this.$('#sz-presets').children) b.classList.toggle('on', Math.abs(parseFloat(b.dataset.g) - g) < 0.01);
    // 入れる前と後の味（推定）
    const cw = this.cw;
    // 鍋で煮る時は汁の味、それ以外は具の味で比べる
    const water = cw.liquid === 'water';
    const before = water ? dishTaste([], cw.seasonings, 1, cw.liquidMl) : dishTaste(cw.items, cw.seasonings, cw.absorb);
    const after = water ? dishTaste([], [...cw.seasonings, { id, g }], 1, cw.liquidMl) : dishTaste(cw.items, [...cw.seasonings, { id, g }], cw.absorb);
    this.$('#sz-taste').previousElementSibling.innerHTML = `${water ? '汁の味' : '味'}の変化 <small>（推定値・入れる前 → 入れた後）</small>`;
    const box = this.$('#sz-taste');
    if (!after) { box.innerHTML = ''; return; }
    box.innerHTML = TASTE_LABELS.map(([k, label]) => {
      const a = before ? before.scores[k] : 0, b = after.scores[k];
      const diff = b - a;
      return `<div class="sz-row"><span>${label}</span>
        <div class="bar"><i class="before" style="width:${a}%"></i><i class="after" style="width:${b}%"></i></div>
        <b>${b}</b><em class="${diff > 0 ? 'up' : diff < 0 ? 'down' : ''}">${diff > 0 ? '+' + diff : diff < 0 ? diff : ''}</em></div>`;
    }).join('');
    this.$('#sz-salt').textContent = `塩分 約${after.saltPct.toFixed(2)}%（${saltWord(after.saltPct)}）・${water ? '汁' : '料理全体'} 約${after.weight}g${cw.items.length || water ? '' : '・具が入っていないので、具を入れると味が薄まります'}`;
  }

  _add() {
    if (!this.isOpen || this.g <= 0) return;
    const { cw, id, g } = this;
    if (cw.isDish) logStep(`仕上げに${this.item.name}を${recipeAmount(id, g)}かける`, { items: [cw] });
    cw.addSeasoning(id, g);
    sfx(SEASONING[id].liquid ? 'pour' : 'shake');
    this.game.ui.toast(`${this.item.name}を${amountLabel(id, g)}（${spoonLabel(id, g)}）入れました`, 2200);
    this.close();
  }
}

/** 料理の味のバー（フライパン・鍋の画面で使う） */
export function tasteBarsHTML(t) {
  if (!t) return '<p class="note">まだ何も入っていません。</p>';
  return TASTE_LABELS.map(([k, label]) => `
    <div class="taste-row"><span>${label}</span><div class="bar"><i style="width:${t.scores[k]}%"></i></div><b>${t.scores[k]}</b></div>`).join('')
    + `<p class="note">塩分 約${t.saltPct.toFixed(2)}%（${saltWord(t.saltPct)}）・全体 約${t.weight}g・約${t.kcal}kcal（すべて推定値）</p>`;
}

export { esc };
