import * as THREE from 'three';
import { TASTE_LABELS, INGREDIENT_MAP } from '../data/ingredients.js';
import { analyzeDish, judgeDish } from '../cooking/Analysis.js';
import { sfx } from '../audio/Sfx.js';
import { saveDish } from '../data/DishBook.js';

// ---------------------------------------------------------------------------
// 完成料理の画面（第6段階）
// ・料理の3D表示：カメラが料理のまわりを回る（ドラッグで回す・ホイール／ピンチで寄る）
// ・味覚分析：6つの味のレーダーグラフ、濃さ、相性、栄養、火の通り（すべて推定値）
// ・ダイニングテーブルに置いた時は、審査員の採点（100点満点）も出す
// ---------------------------------------------------------------------------

/** 料理の見た目の範囲（当たり判定の見えない箱は除く） */
function dishBox(obj) {
  const box = new THREE.Box3();
  obj.updateMatrixWorld(true);
  obj.traverse((o) => { if (o.isMesh && !o.userData.interactable && o.visible) box.expandByObject(o, true); });
  return box;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** 6つの味のレーダーグラフ（SVG） */
export function radarSVG(scores, scores2 = null) {
  const R = 78, cx = 110, cy = 100;
  const pt = (i, v) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 6;
    return [cx + Math.cos(a) * R * v, cy + Math.sin(a) * R * v];
  };
  const ring = (v) => TASTE_LABELS.map((_, i) => pt(i, v).join(',')).join(' ');
  const poly = TASTE_LABELS.map(([k], i) => pt(i, Math.max(0.02, scores[k] / 100)).join(',')).join(' ');
  const labels = TASTE_LABELS.map(([k, l], i) => {
    const [x, y] = pt(i, 1.24);
    return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle">${l}<tspan x="${x}" dy="13" class="v">${scores[k]}</tspan></text>`;
  }).join('');
  return `<svg viewBox="0 0 220 210" class="radar" role="img" aria-label="味のレーダーグラフ">
    ${[0.25, 0.5, 0.75, 1].map((v) => `<polygon points="${ring(v)}" class="grid"/>`).join('')}
    ${TASTE_LABELS.map((_, i) => `<line x1="${cx}" y1="${cy}" x2="${pt(i, 1)[0]}" y2="${pt(i, 1)[1]}" class="grid"/>`).join('')}
    ${scores2 ? `<polygon points="${TASTE_LABELS.map(([k], i) => pt(i, Math.max(0.02, scores2[k] / 100)).join(',')).join(' ')}" class="area area2"/>` : ''}
    <polygon points="${poly}" class="area"/>
    ${TASTE_LABELS.map(([k], i) => { const [x, y] = pt(i, Math.max(0.02, scores[k] / 100)); return `<circle cx="${x}" cy="${y}" r="3" class="dot"/>`; }).join('')}
    ${labels}
  </svg>`;
}

export class DishUI {
  constructor(game) {
    this.game = game;
    this.dish = null;
    const layer = document.createElement('div');
    layer.id = 'dish-layer';
    layer.hidden = true;
    const el = document.createElement('div');
    el.id = 'dish-panel';
    el.hidden = true;
    el.innerHTML = `<div class="dp-head"><h2 id="dp-title"></h2><button id="dp-close" class="icon-btn" aria-label="閉じる">✕</button></div><div id="dp-body"></div>`;
    document.getElementById('app').append(layer, el);
    this.layer = layer;
    this.el = el;
    el.querySelector('#dp-close').addEventListener('click', () => this.close());
    window.addEventListener('keydown', (e) => { if (!this.el.hidden && e.code === 'Escape') this.close(); });

    // 料理のまわりを回して見る
    this.view = { yaw: 0.6, pitch: 0.55, dist: 0.9, auto: true };
    const pts = new Map();
    layer.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { layer.setPointerCapture(e.pointerId); } catch { /* なし */ } this.view.auto = false; });
    layer.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      if (pts.size === 2) {
        // 2本指：つまんで寄る・離れる
        const [a, b] = [...pts.values()];
        const d0 = Math.hypot(a.x - b.x, a.y - b.y);
        p.x = e.clientX; p.y = e.clientY;
        const [c, d] = [...pts.values()];
        const d1 = Math.hypot(c.x - d.x, c.y - d.y);
        if (d0 > 0) this.view.dist = THREE.MathUtils.clamp(this.view.dist * (d0 / d1), 0.35, 2.2);
        return;
      }
      this.view.yaw -= (e.clientX - p.x) * 0.01;
      this.view.pitch = THREE.MathUtils.clamp(this.view.pitch + (e.clientY - p.y) * 0.006, 0.1, 1.35);
      p.x = e.clientX; p.y = e.clientY;
    });
    const up = (e) => pts.delete(e.pointerId);
    layer.addEventListener('pointerup', up);
    layer.addEventListener('pointercancel', up);
    layer.addEventListener('wheel', (e) => { e.preventDefault(); this.view.dist = THREE.MathUtils.clamp(this.view.dist * (1 + e.deltaY * 0.001), 0.35, 2.2); }, { passive: false });
  }

  get isOpen() { return !this.el.hidden; }

  /**
   * @param judge true ならダイニングテーブルでの審査（採点を出す）
   */
  open(dish, { judge = false } = {}) {
    this.dish = dish;
    this.judge = judge;
    this.game.input.keys.clear();
    this.view.auto = true;
    this.view.dist = Math.max(0.55, dish.object.userData.size.x * 1.9);
    this.el.hidden = false;
    this.layer.hidden = false;
    document.body.classList.add('dish-view');
    this._render();
    if (judge) sfx('fanfare');
  }

  close() {
    const d = this.dish, judged = this.judge;
    // 審査した料理は、保存がまだなら先に保存（写真はここで撮る）
    if (judged && d && !d.savedId && !this._saving) this.save(d);
    this.el.hidden = true;
    this.layer.hidden = true;
    document.body.classList.remove('dish-view');
    this.dish = null;
    if (judged && d) {
      // テーブルから料理を下げる
      const items = this.game.items;
      items._detach(d);
      d.object.removeFromParent();
      this.game.pipeline.requestShadowUpdate();
      this.game.ui.toast('審査の終わった料理を下げました（料理図鑑に保存されています）', 2600);
    }
  }

  /** 料理のまわりを回るカメラ（画面を開いている間、毎フレーム） */
  update(dt) {
    if (!this.isOpen || !this.dish) return;
    const v = this.view;
    if (v.auto) v.yaw += dt * 0.25;
    const c = new THREE.Vector3();
    dishBox(this.dish.object).getCenter(c);
    const cam = this.game.camera;
    cam.position.set(c.x + Math.sin(v.yaw) * Math.cos(v.pitch) * v.dist, c.y + Math.sin(v.pitch) * v.dist, c.z + Math.cos(v.yaw) * Math.cos(v.pitch) * v.dist);
    // 右側は画面（パネル）で隠れるので、料理が画面の左寄りに見えるよう、見る点を少し右へずらす
    const right = new THREE.Vector3(Math.cos(v.yaw), 0, -Math.sin(v.yaw));
    const panelShare = Math.min(0.5, this.el.offsetWidth / window.innerWidth);
    cam.lookAt(c.clone().addScaledVector(right, v.dist * panelShare * 0.85));
  }

  _render() {
    const dish = this.dish;
    this.el.querySelector('#dp-title').textContent = dish.name;
    const body = this.el.querySelector('#dp-body');
    if (!dish.foods.length) { body.innerHTML = '<p class="note">お皿が空です。</p>'; return; }
    const J = this.judge ? (dish.judged = judgeDish(dish)) : null;
    const A = J ? J.A : analyzeDish(dish);
    const t = A.taste;
    const judgeHTML = J ? `
      <section class="dp-judge">
        <div class="dp-score"><span class="rank r-${J.rank}">${J.rank}</span><b id="dp-total">0</b><small>/ 100 点</small></div>
        <p class="dp-review"><svg viewBox="0 0 24 24" class="hat" aria-hidden="true"><path fill="currentColor" d="M7 18h10v3H7zM12 3a5 5 0 0 1 4.6 3.1A4 4 0 1 1 17 14v3H7v-3a4 4 0 1 1 .4-7.9A5 5 0 0 1 12 3z"/></svg>${esc(J.review)}</p>
        ${J.parts.map((p) => `<div class="dp-part"><span>${p.name}</span><div class="bar"><i style="width:${(p.score / p.max) * 100}%"></i></div><b>${p.score}<small>/${p.max}</small></b><em>${esc(p.comment)}</em></div>`).join('')}
      </section>` : '<p class="note">ダイニングテーブルに置くと、審査員が採点します。</p>';
    body.innerHTML = `
      ${judgeHTML}
      <section>
        <h4>味覚分析 <small>（0〜100・推定値）</small></h4>
        ${radarSVG(t.scores)}
        <div class="dp-row"><span>濃さ</span><div class="bar"><i style="width:${A.richness}%"></i></div><b>${A.richness}</b><em>${A.richWord}</em></div>
        <div class="dp-row"><span>塩分</span><div class="bar"><i style="width:${Math.min(100, t.saltPct / 2 * 100)}%"></i></div><b>${t.saltPct.toFixed(2)}%</b><em></em></div>
      </section>
      <section>
        <h4>相性 <small>（${A.pairScore} / 100）</small></h4>
        ${A.pairs.length ? `<ul class="dp-pairs">${A.pairs.map((p) => `<li class="${p.score >= 0 ? 'good' : 'bad'}">${p.score >= 0 ? '◎' : '△'} ${esc(p.text)}</li>`).join('')}</ul>` : '<p class="note">特に目立つ組み合わせはありません。</p>'}
      </section>
      <section>
        <h4>栄養 <small>（1皿 約${A.weight}g・推定値）</small></h4>
        <table class="nut">
          <tr><th>エネルギー</th><td>${A.nutrition.kcal} kcal</td></tr>
          <tr><th>たんぱく質</th><td>${A.nutrition.protein} g</td></tr>
          <tr><th>脂質</th><td>${A.nutrition.fat} g</td></tr>
          <tr><th>炭水化物</th><td>${A.nutrition.carbs} g</td></tr>
          <tr><th>食塩相当量</th><td>${A.nutrition.salt} g</td></tr>
        </table>
      </section>
      <section>
        <h4>具と火の通り</h4>
        <ul class="dp-foods">${A.doneness.map((d) => `<li><b>${esc(d.name)}</b>${d.cut ? `<small>${esc(d.cut)}</small>` : ''}<span class="chip state s-${d.state}">${esc(d.label)}</span><em>${d.weight}g${d.core != null ? `・中心 最高 約${d.core}℃` : ''}${d.brown ? `・焼き色 ${d.brown}%` : ''}</em></li>`).join('')}</ul>
        ${dish.seasonings.length ? `<p class="note">味付け：${dish.seasonings.map((s) => `${esc(INGREDIENT_MAP[s.id].name)} 約${Math.round(s.g * 10) / 10}g`).join('・')}</p>` : ''}
      </section>
      <p class="dp-est">※ このゲームの数値（味・塩分・栄養・温度・点数）は、すべて食材のデータから計算した<b>推定値</b>です。実際に作って測った値（<b>実測値</b>）ではありません。</p>
      <p class="dp-hint">${this.game.input.touchMode ? '左側をなぞると料理を回せます・2本指で拡大' : '左側をドラッグで料理を回す・ホイールで拡大'}</p>`;
    if (J) this._countUp(J.total);
    const sv = document.createElement('div');
    sv.className = 'dp-save';
    sv.innerHTML = `<button class="primary" data-a="save">${dish.savedId ? '図鑑に保存済み（もう一度保存＝別バージョン）' : '図鑑に保存'}</button><button data-a="book">図鑑を見る</button>`;
    body.appendChild(sv);
    sv.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.a === 'save') this.save();
      if (b.dataset.a === 'book') { const id = dish.savedId; this.close(); this.game.bookUI.open(id); }
    });
    if (J && !dish.savedId) setTimeout(() => this.save(), 600); // 審査したら自動で保存
  }

  /** 料理の写真を撮って、図鑑に保存する */
  async save(dishArg = null) {
    const dish = dishArg || this.dish;
    if (!dish || this._saving) return;
    this._saving = true;
    try {
      const photo = this.capture(dish);
      const rec = await saveDish(dish, photo);
      dish.savedId = rec.id;
      sfx('take');
      this.game.ui.toast(`図鑑に保存しました：${rec.name}${rec.version > 1 ? `（v${rec.version}・別バージョン）` : ''}`, 2600);
      const b = this.el.querySelector('.dp-save [data-a="save"]');
      if (b) b.textContent = '図鑑に保存済み（もう一度保存＝別バージョン）';
    } catch (e) {
      this.game.ui.toast('保存できませんでした（ブラウザの保存領域がいっぱいかもしれません）', 2600);
    }
    this._saving = false;
  }

  /** 料理を真ん中に写した写真（正方形・360px） */
  capture(dishArg = null) {
    const g = this.game, cam = g.camera, dish = dishArg || this.dish;
    const c = new THREE.Vector3();
    const box = dishBox(dish.object);
    box.getCenter(c);
    const r = box.getSize(new THREE.Vector3()).length() / 2 * 0.8;
    const save = { p: cam.position.clone(), q: cam.quaternion.clone() };
    const d = r / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * 1.05;
    cam.position.set(c.x + Math.sin(0.5) * d * 0.72, c.y + d * 0.69, c.z + Math.cos(0.5) * d * 0.72);
    cam.lookAt(c);
    cam.updateMatrixWorld();
    g.pipeline.render(0);
    const src = g.pipeline.renderer.domElement;
    const s = Math.min(src.width, src.height);
    const out = document.createElement('canvas');
    out.width = out.height = 360;
    out.getContext('2d').drawImage(src, (src.width - s) / 2, (src.height - s) / 2, s, s, 0, 0, 360, 360);
    cam.position.copy(save.p);
    cam.quaternion.copy(save.q);
    return out.toDataURL('image/jpeg', 0.85);
  }

  _countUp(total) {
    const el = this.el.querySelector('#dp-total');
    const t0 = performance.now();
    const step = () => {
      if (!el.isConnected) return;
      const k = Math.min(1, (performance.now() - t0) / 1200);
      el.textContent = Math.round(total * (1 - (1 - k) ** 3));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    setTimeout(() => { if (el.isConnected) el.textContent = total; }, 1400); // 裏のタブでも最後は正しく
  }
}
