// ---------------------------------------------------------------------------
// 切り方を選ぶ画面（第3段階）
// ---------------------------------------------------------------------------

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** 切り方のアイコン（簡単な図） */
const ICONS = {
  ring: '<svg viewBox="0 0 64 40"><g fill="none" stroke="currentColor" stroke-width="2.2"><ellipse cx="14" cy="20" rx="8" ry="13"/><ellipse cx="30" cy="20" rx="8" ry="13"/><ellipse cx="46" cy="20" rx="8" ry="13"/></g><g fill="currentColor" opacity=".35"><circle cx="14" cy="20" r="3"/><circle cx="30" cy="20" r="3"/><circle cx="46" cy="20" r="3"/></g></svg>',
  slice: '<svg viewBox="0 0 64 40"><g fill="none" stroke="currentColor" stroke-width="2"><path d="M8 32 A14 14 0 0 1 22 8"/><path d="M16 32 A14 14 0 0 1 30 8"/><path d="M24 32 A14 14 0 0 1 38 8"/><path d="M32 32 A14 14 0 0 1 46 8"/><path d="M40 32 A14 14 0 0 1 54 8"/></g></svg>',
  julienne: '<svg viewBox="0 0 64 40"><g stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 10 L56 14"/><path d="M6 16 L54 18"/><path d="M10 22 L58 21"/><path d="M8 27 L52 30"/><path d="M12 33 L56 34"/><path d="M14 13 L50 26"/></g></svg>',
  mince: '<svg viewBox="0 0 64 40"><g fill="currentColor">' + Array.from({ length: 40 }, (_, i) => {
    const a = i * 2.4, r = Math.sqrt(i) * 3.4;
    return `<rect x="${(32 + Math.cos(a) * r * 1.4 - 1.5).toFixed(1)}" y="${(22 + Math.sin(a) * r * 0.8 - 1.5).toFixed(1)}" width="3" height="3" rx=".6"/>`;
  }).join('') + '</g></svg>',
  rangiri: '<svg viewBox="0 0 64 40"><g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M6 26 L14 10 L24 14 L20 30 Z"/><path d="M26 12 L38 8 L42 24 L30 30 Z"/><path d="M44 14 L58 18 L52 32 L42 28 Z"/></g></svg>',
  bite: '<svg viewBox="0 0 64 40"><g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><rect x="6" y="8" width="14" height="13" rx="3"/><rect x="25" y="6" width="14" height="14" rx="3"/><rect x="44" y="9" width="14" height="13" rx="3"/><rect x="14" y="24" width="14" height="12" rx="3"/><rect x="34" y="24" width="14" height="12" rx="3"/></g></svg>',
};

export class CutUI {
  constructor() {
    const el = document.createElement('div');
    el.id = 'cut-panel';
    el.className = 'overlay';
    el.hidden = true;
    el.innerHTML = `
      <div class="panel cut">
        <header><h2 id="cut-title">切り方を選ぶ</h2><button id="cut-close" class="icon-btn" aria-label="閉じる">✕</button></header>
        <p id="cut-sub" class="note"></p>
        <div id="cut-grid"></div>
      </div>`;
    document.getElementById('app').appendChild(el);
    this.el = el;
    this.grid = el.querySelector('#cut-grid');
    this.onPick = null;
    el.querySelector('#cut-close').addEventListener('click', () => this.close());
    el.addEventListener('pointerdown', (e) => { if (e.target === el) this.close(); });
    window.addEventListener('keydown', (e) => {
      if (this.el.hidden) return;
      if (e.code === 'Escape') this.close();
      // 数字キー 1〜6 でも選べる
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= 6) this.grid.children[n - 1]?.click();
    });
    this.grid.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      const pick = this.onPick;
      this.close();
      if (pick) pick(b.dataset.cut);
    });
  }

  get isOpen() { return !this.el.hidden; }

  open(item, options, onPick) {
    this.onPick = onPick;
    this.el.querySelector('#cut-title').textContent = `${item.name}を切る`;
    const now = item.cut ? `いまは${item.cut.name}・` : '';
    this.el.querySelector('#cut-sub').textContent = `${now}${item.weight}g　切った1切れずつが別々の物になります`;
    this.grid.innerHTML = options.map((o, i) => `
      <button data-cut="${o.cut.id}" ${o.ok ? '' : 'disabled'}>
        <span class="ico">${ICONS[o.cut.id]}</span>
        <b><kbd>${i + 1}</kbd>${esc(o.cut.name)}</b>
        <small>${esc(o.ok ? o.cut.desc : o.reason)}</small>
      </button>`).join('');
    this.el.hidden = false;
  }

  close() {
    this.el.hidden = true;
    this.onPick = null;
  }
}
