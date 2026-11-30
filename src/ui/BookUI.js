import { TASTE_LABELS, INGREDIENT_MAP } from '../data/ingredients.js';
import { allDishes, putDish, deleteDish, rebuildDish } from '../data/DishBook.js';
import { amountLabel, spoonLabel, SEASONING } from '../cooking/Taste.js';
import { radarSVG } from './DishUI.js';
import { sfx } from '../audio/Sfx.js';

// ---------------------------------------------------------------------------
// 料理図鑑（第7段階）
// ・保存した料理の一覧（写真・名前・点数・バージョン）
// ・詳しく：作った手順（レシピ）、材料と分量、味、栄養、審査の講評、実験メモ、ほかのバージョン
// ・比較：2つの料理を並べて、味・点数・分量・手順の違いを見る
// ・実験：保存した料理の調味料の量を変えたら、味と点数がどう変わるかを予想する（推定値）
// ---------------------------------------------------------------------------

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const date = (iso) => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
const ver = (r) => (r.version > 1 ? `<span class="ver">v${r.version}</span>` : '');
const rankBadge = (r) => (r.judge ? `<span class="rank r-${r.judge.rank}">${r.judge.rank}</span>` : '<span class="rank r-none">—</span>');
const BOOK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 3h11a3 3 0 0 1 3 3v15H7a2 2 0 0 1-2-2zm2 14h10V6a1 1 0 0 0-1-1H7zM8 7h7v2H8zm0 3h5v2H8z"/></svg>';

export class BookUI {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.sel = null;
    this.compare = [];
    const el = document.createElement('div');
    el.id = 'book-panel';
    el.className = 'overlay sheet';
    el.hidden = true;
    el.innerHTML = `
      <div class="sheet-body">
        <header><h2>${BOOK_ICON}料理図鑑 <small id="bk-count"></small></h2><button id="bk-close" class="icon-btn" aria-label="閉じる">✕</button></header>
        <nav id="bk-tray"></nav>
        <div class="sheet-main">
          <div id="bk-grid"></div>
          <aside id="bk-detail"></aside>
        </div>
      </div>
      <div id="bk-sub" class="overlay" hidden><div class="panel bk-subp"><div id="bk-sub-body"></div></div></div>`;
    document.getElementById('app').appendChild(el);
    this.el = el;
    this.$ = (s) => el.querySelector(s);
    this.$('#bk-close').addEventListener('click', () => this.close());
    el.addEventListener('pointerdown', (e) => { if (e.target === el) this.close(); });
    this.$('#bk-sub').addEventListener('pointerdown', (e) => { if (e.target.id === 'bk-sub') this._closeSub(); });
    window.addEventListener('keydown', (e) => {
      if (this.el.hidden) return;
      if (e.code === 'Escape') { if (!this.$('#bk-sub').hidden) this._closeSub(); else this.close(); }
    });
    this.$('#bk-grid').addEventListener('click', (e) => {
      const c = e.target.closest('.card');
      if (c) this.select(c.dataset.id);
    });
    // 詳しく画面のボタン
    this.$('#bk-detail').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const a = b.dataset.a;
      if (a === 'cmp') this._toggleCompare(this.sel);
      if (a === 'exp') this._openExperiment(this.sel);
      if (a === 'del') this._delete(this.sel);
      if (a === 'ver') this.select(b.dataset.id);
    });
    this.$('#bk-detail').addEventListener('change', async (e) => {
      if (e.target.id !== 'bk-note' || !this.sel) return;
      const r = this.list.find((x) => x.id === this.sel);
      r.note = e.target.value;
      await putDish(r);
      this.game.ui.toast('実験メモを保存しました', 1400);
    });
    this.$('#bk-tray').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.a === 'show') this._openCompare();
      if (b.dataset.a === 'clear') { this.compare = []; this._renderTray(); this._renderGrid(); }
    });
  }

  get isOpen() { return !this.el.hidden; }

  async open(selectId = null) {
    this.game.input.keys.clear();
    this.el.hidden = false;
    this.list = await allDishes();
    this.$('#bk-count').textContent = `${this.list.length}品`;
    this._renderGrid();
    this._renderTray();
    const id = selectId || this.sel || this.list[0]?.id;
    if (id) this.select(id);
    else this.$('#bk-detail').innerHTML = '<p class="note">まだ料理がありません。<br>料理をお皿に盛り付けて、ダイニングテーブルに置くと、採点されて図鑑に保存されます。</p>';
  }

  close() { this.el.hidden = true; this._closeSub(); }

  _renderGrid() {
    this.$('#bk-grid').innerHTML = this.list.map((r) => `
      <button class="card ${r.id === this.sel ? 'on' : ''} ${this.compare.includes(r.id) ? 'cmp' : ''}" data-id="${r.id}">
        <span class="thumb">${r.photo ? `<img src="${r.photo}" alt="" />` : ''}</span>
        <span class="name">${esc(r.name)}${ver(r)}</span>
        <span class="amt">${rankBadge(r)}${r.judge ? `${r.judge.total}点` : '採点なし'}・${date(r.savedAt)}</span>
      </button>`).join('');
  }

  _renderTray() {
    const t = this.$('#bk-tray');
    if (!this.compare.length) { t.innerHTML = '<span class="note">料理を選んで「比較に入れる」を押すと、2つの料理を並べて比べられます。</span>'; return; }
    const names = this.compare.map((id) => this.list.find((r) => r.id === id)).filter(Boolean).map((r) => `<span class="chip">${esc(r.name)} ${r.version > 1 ? `v${r.version}` : ''}</span>`).join('');
    t.innerHTML = `<b>比較：</b>${names}${this.compare.length === 2 ? '<button data-a="show" class="primary small">並べて比べる</button>' : '<span class="note">もう1品選んでください</span>'}<button data-a="clear">やめる</button>`;
  }

  select(id) {
    const r = this.list.find((x) => x.id === id);
    if (!r) return;
    this.sel = id;
    for (const c of this.$('#bk-grid').children) c.classList.toggle('on', c.dataset.id === id);
    const versions = this.list.filter((x) => x.baseName === r.baseName).sort((a, b) => a.version - b.version);
    const n = r.analysis.nutrition;
    this.$('#bk-detail').innerHTML = `
      <h3 class="fd-name">${esc(r.name)}${ver(r)}</h3>
      <div class="fd-photo">${r.photo ? `<img src="${r.photo}" alt="" />` : ''}</div>
      ${r.judge ? `<div class="bk-score">${rankBadge(r)}<b>${r.judge.total}</b><small>/ 100 点</small></div><p class="fd-desc">${esc(r.judge.review)}</p>` : '<p class="note">採点なし（ダイニングテーブルに置くと採点されます）</p>'}
      <p class="note">${date(r.savedAt)} 保存・約${r.weight}g</p>
      ${versions.length > 1 ? `<div class="bk-vers"><b>バージョン</b>${versions.map((v) => `<button data-a="ver" data-id="${v.id}" class="${v.id === r.id ? 'on' : ''}">v${v.version}${v.judge ? `（${v.judge.total}点）` : ''}</button>`).join('')}</div>` : ''}
      <h4 class="fd-h">作り方（レシピ）</h4>
      <ol class="bk-recipe">${r.recipe.length ? r.recipe.map((s) => `<li>${esc(s)}</li>`).join('') : '<li>（手順の記録がありません）</li>'}</ol>
      <h4 class="fd-h">材料</h4>
      <ul class="bk-mat">${r.foods.map((f) => `<li><span>${esc(f.name)}${f.cut ? `（${esc(f.cut)}）` : ''}</span><b>${f.weight}g</b></li>`).join('')}
        ${r.seasonings.map((s) => `<li><span>${esc(INGREDIENT_MAP[s.id].name)}</span><b>${amountLabel(s.id, s.g)}・${spoonLabel(s.id, s.g)}</b></li>`).join('')}</ul>
      <h4 class="fd-h">味 <small>（推定値）</small></h4>
      ${radarSVG(r.taste.scores)}
      <p class="note">塩分 約${r.taste.saltPct.toFixed(2)}%・濃さ ${r.analysis.richness}（${r.analysis.richWord}）・相性 ${r.analysis.pairScore}</p>
      <h4 class="fd-h">栄養 <small>（1皿・推定値）</small></h4>
      <p class="note">${n.kcal}kcal・たんぱく質 ${n.protein}g・脂質 ${n.fat}g・炭水化物 ${n.carbs}g・食塩相当量 ${n.salt}g</p>
      <h4 class="fd-h">実験メモ</h4>
      <textarea id="bk-note" rows="3" placeholder="例：醤油を少し減らしてみる、強火で短く焼いてみる…">${esc(r.note)}</textarea>
      <div class="bk-btns">
        <button data-a="cmp">${this.compare.includes(r.id) ? '比較から外す' : '比較に入れる'}</button>
        <button data-a="exp">実験する（分量を変えて予想）</button>
        <button data-a="del" class="danger">削除</button>
      </div>`;
  }

  _toggleCompare(id) {
    if (this.compare.includes(id)) this.compare = this.compare.filter((x) => x !== id);
    else { this.compare.push(id); if (this.compare.length > 2) this.compare.shift(); }
    this._renderTray();
    this._renderGrid();
    this.select(id);
    sfx('click');
  }

  async _delete(id) {
    const r = this.list.find((x) => x.id === id);
    if (!r || !window.confirm(`「${r.name}${r.version > 1 ? ` v${r.version}` : ''}」を図鑑から削除しますか？（元に戻せません）`)) return;
    await deleteDish(id);
    this.compare = this.compare.filter((x) => x !== id);
    this.sel = null;
    await this.open();
  }

  _closeSub() { this.$('#bk-sub').hidden = true; }

  /** 2つの料理を並べて比べる */
  _openCompare() {
    const [a, b] = this.compare.map((id) => this.list.find((r) => r.id === id));
    if (!a || !b) return;
    const diff = (x, y) => { const d = Math.round((y - x) * 10) / 10; return d > 0 ? `<em class="up">+${d}</em>` : d < 0 ? `<em class="down">${d}</em>` : '<em>±0</em>'; };
    const seasonIds = [...new Set([...a.seasonings, ...b.seasonings].map((s) => s.id))];
    const g = (r, id) => r.seasonings.find((s) => s.id === id)?.g ?? 0;
    const row = (label, x, y, unit = '') => `<tr><th>${label}</th><td>${x}${unit}</td><td>${y}${unit}</td><td>${diff(x, y)}</td></tr>`;
    this.$('#bk-sub-body').innerHTML = `
      <header class="bk-subh"><h2>料理の比較</h2><button class="icon-btn" data-close>✕</button></header>
      <div class="bk-cmp-head">
        ${[a, b].map((r, i) => `<div class="c${i}">${r.photo ? `<img src="${r.photo}" alt="" />` : ''}<b>${esc(r.name)}${ver(r)}</b><span>${rankBadge(r)}${r.judge ? r.judge.total + '点' : '採点なし'}</span></div>`).join('')}
      </div>
      ${radarSVG(a.taste.scores, b.taste.scores)}
      <p class="note center"><span class="lg c0">■</span> ${esc(a.name)}　<span class="lg c1">■</span> ${esc(b.name)}</p>
      <table class="bk-cmp">
        <tr><th></th><td>左</td><td>右</td><td>差</td></tr>
        ${row('点数', a.judge?.total ?? 0, b.judge?.total ?? 0)}
        ${TASTE_LABELS.map(([k, l]) => row(l, a.taste.scores[k], b.taste.scores[k])).join('')}
        ${row('塩分', Math.round(a.taste.saltPct * 100) / 100, Math.round(b.taste.saltPct * 100) / 100, '%')}
        ${row('カロリー', a.analysis.nutrition.kcal, b.analysis.nutrition.kcal, 'kcal')}
        ${row('重さ', a.weight, b.weight, 'g')}
        ${seasonIds.map((id) => row(INGREDIENT_MAP[id].name, g(a, id), g(b, id), 'g')).join('')}
      </table>
      <div class="bk-cmp-recipe">
        ${[a, b].map((r) => `<div><b>作り方</b><ol>${r.recipe.map((s) => `<li>${esc(s)}</li>`).join('')}</ol></div>`).join('')}
      </div>
      <p class="note">数値はすべて推定値です。</p>`;
    this.$('#bk-sub-body').querySelector('[data-close]').addEventListener('click', () => this._closeSub());
    this.$('#bk-sub').hidden = false;
  }

  /** 実験：調味料の量を変えたら、味と点数はどう変わる？（予想・推定値） */
  _openExperiment(id) {
    const r = this.list.find((x) => x.id === id);
    if (!r) return;
    const seas = r.seasonings.map((s) => ({ ...s }));
    const base = rebuildDish(r).judge;
    const body = this.$('#bk-sub-body');
    const render = () => {
      const { dish, judge } = rebuildDish(r, seas);
      const t = dish.taste();
      body.querySelector('#ex-result').innerHTML = `
        <div class="bk-score"><span class="rank r-${judge.rank}">${judge.rank}</span><b>${judge.total}</b><small>点（予想）</small>
          <span class="${judge.total > base.total ? 'up' : judge.total < base.total ? 'down' : ''}">元 ${base.total}点 → ${judge.total - base.total >= 0 ? '+' : ''}${judge.total - base.total}</span></div>
        ${radarSVG(base.A.taste.scores, t.scores)}
        <p class="note center"><span class="lg c0">■</span> 元の料理　<span class="lg c1">■</span> 実験（予想）・塩分 約${t.saltPct.toFixed(2)}%</p>
        <p class="fd-desc">${esc(judge.review)}</p>`;
    };
    const options = Object.keys(SEASONING).filter((k) => k !== 'oil').map((k) => `<option value="${k}">${INGREDIENT_MAP[k].name}</option>`).join('');
    body.innerHTML = `
      <header class="bk-subh"><h2>実験：${esc(r.name)}${ver(r)}</h2><button class="icon-btn" data-close>✕</button></header>
      <p class="note">調味料の量を変えると、味と点数がどう変わるかを予想します（具の加熱の具合は保存した時のまま）。実際に作った結果ではなく、計算による<b>推定値</b>です。</p>
      <div id="ex-list"></div>
      <div class="ex-add"><select id="ex-new">${options}</select><button data-a="add">調味料を足す</button></div>
      <div id="ex-result"></div>
      <div class="bk-btns"><button data-a="memo" class="primary">この実験をメモに残す</button></div>`;
    const list = body.querySelector('#ex-list');
    const renderList = () => {
      list.innerHTML = seas.length ? seas.map((s, i) => `
        <div class="ex-row"><span>${esc(INGREDIENT_MAP[s.id].name)}</span>
          <input type="range" min="0" max="${Math.max(30, Math.ceil(s.g * 3))}" step="0.5" value="${s.g}" data-i="${i}" />
          <b>${amountLabel(s.id, s.g)}</b><small>${spoonLabel(s.id, s.g)}</small></div>`).join('') : '<p class="note">調味料が入っていません。下から足せます。</p>';
    };
    renderList();
    render();
    list.addEventListener('input', (e) => {
      const i = e.target.dataset.i;
      if (i == null) return;
      seas[i].g = parseFloat(e.target.value);
      e.target.parentElement.querySelector('b').textContent = amountLabel(seas[i].id, seas[i].g);
      e.target.parentElement.querySelector('small').textContent = spoonLabel(seas[i].id, seas[i].g);
      render();
    });
    body.onclick = async (e) => { // 開くたびに付け直す（重ならないように onclick）
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.close != null) this._closeSub();
      if (b.dataset.a === 'add') {
        const id2 = body.querySelector('#ex-new').value;
        if (!seas.find((s) => s.id === id2)) seas.push({ id: id2, g: SEASONING[id2].tsp });
        renderList();
        render();
      }
      if (b.dataset.a === 'memo') {
        const { judge } = rebuildDish(r, seas);
        const changes = seas.map((s) => {
          const o = r.seasonings.find((x) => x.id === s.id)?.g ?? 0;
          return Math.abs(o - s.g) > 0.05 ? `${INGREDIENT_MAP[s.id].name} ${o}g→${s.g}g` : null;
        }).filter(Boolean);
        r.note = `${r.note ? r.note + '\n' : ''}実験：${changes.join('、') || '変更なし'} → 予想 ${judge.total}点（元 ${base.total}点）`;
        await putDish(r);
        this._closeSub();
        this.select(r.id);
        this.game.ui.toast('実験の結果をメモに残しました', 1600);
      }
    };
    this.$('#bk-sub').hidden = false;
  }
}

export { BOOK_ICON };
