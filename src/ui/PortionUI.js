import { sfx } from '../audio/Sfx.js';

// ---------------------------------------------------------------------------
// 盛る量を決める画面：お皿にのせる・盛り付ける時に、具ごとに「どれだけ入れるか」を選ぶ。
// 切った具・ご飯は 0〜100%（5%きざみ）、丸ごとの食材は「入れる／入れない」。
// ---------------------------------------------------------------------------

export class PortionUI {
  constructor(game) {
    this.game = game;
    const el = document.createElement('div');
    el.id = 'portion';
    el.className = 'overlay';
    el.hidden = true;
    el.innerHTML = `<div class="panel portion-panel">
      <h2 id="po-title">盛る量</h2>
      <p class="po-note">具ごとに、お皿に入れる量を選んでください。残りはそのまま残ります。</p>
      <div id="po-rows"></div>
      <div class="po-quick"><button data-q="1">すべて</button><button data-q="0.5">半分</button><button data-q="0.25">少し</button></div>
      <div class="buttons"><button id="po-no">やめる</button><button id="po-yes" class="primary">お皿に盛る</button></div>
    </div>`;
    document.getElementById('app').append(el);
    this.el = el;
    el.querySelector('#po-no').addEventListener('click', () => this._close(null));
    el.querySelector('#po-yes').addEventListener('click', () => this._close(this.values.slice()));
    el.addEventListener('pointerdown', (e) => { if (e.target === el) this._close(null); });
    el.querySelectorAll('.po-quick button').forEach((b) => b.addEventListener('click', () => {
      const q = parseFloat(b.dataset.q);
      this.entries.forEach((en, i) => { this.values[i] = en.divisible ? q : (q >= 0.5 ? 1 : 0); });
      this._render();
      sfx('click');
    }));
  }

  get isOpen() { return !this.el.hidden; }

  /**
   * @param entries [{ name, weight(g), divisible }]
   * @param onDone (fractions[] | null) => void   null＝やめる
   */
  open(title, entries, onDone) {
    this.entries = entries;
    this.values = entries.map(() => 1);
    this.onDone = onDone;
    this.el.querySelector('#po-title').textContent = title;
    this.game.input.keys.clear();
    this._render();
    this.el.hidden = false;
  }

  _render() {
    const rows = this.el.querySelector('#po-rows');
    rows.innerHTML = this.entries.map((en, i) => {
      const v = this.values[i];
      const g = Math.round(en.weight * v);
      return en.divisible
        ? `<div class="po-row"><div class="po-name">${en.name}<span>約${g}g / ${Math.round(en.weight)}g</span></div>
             <input type="range" min="0" max="100" step="5" value="${Math.round(v * 100)}" data-i="${i}"><b>${Math.round(v * 100)}%</b></div>`
        : `<div class="po-row"><div class="po-name">${en.name}<span>丸ごと ${Math.round(en.weight)}g</span></div>
             <label class="po-check"><input type="checkbox" data-i="${i}" ${v ? 'checked' : ''}> 入れる</label></div>`;
    }).join('');
    rows.querySelectorAll('input[type=range]').forEach((r) => r.addEventListener('input', () => {
      const i = +r.dataset.i;
      this.values[i] = +r.value / 100;
      const row = r.closest('.po-row');
      row.querySelector('b').textContent = `${r.value}%`;
      row.querySelector('.po-name span').textContent = `約${Math.round(this.entries[i].weight * this.values[i])}g / ${Math.round(this.entries[i].weight)}g`;
    }));
    rows.querySelectorAll('input[type=checkbox]').forEach((c) => c.addEventListener('change', () => { this.values[+c.dataset.i] = c.checked ? 1 : 0; }));
  }

  _close(result) {
    this.el.hidden = true;
    const cb = this.onDone;
    this.onDone = null;
    if (cb) cb(result);
  }
}
