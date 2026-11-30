import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CATEGORIES, INGREDIENTS, INGREDIENT_MAP, TASTE_LABELS, NUTRITION_NOTE, STATES, nutritionFor } from '../data/ingredients.js';
import { createIngredientModel, ingredientPhoto } from '../ingredients/IngredientModels.js';
import { pieceCountLabel } from '../cooking/CutProfiles.js';

/**
 * 食材の3Dモデルから一覧用のサムネイル画像を作る（初回だけ、小さな別レンダラーで描画）。
 */
async function renderThumbnails(onEach, skip = () => false) {
  const size = 256; // 表示は 72px 前後。高解像度の画面でもくっきり見えるよう大きめに描く
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.7;
  // 写真スタジオ風：正面斜め上の主光・反対側の弱い補助光・後ろからの輪郭光
  const key = new THREE.DirectionalLight(0xfff1e0, 2.4);
  key.position.set(1.2, 2, 1.4);
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.6);
  fill.position.set(-1.5, 0.8, 0.6);
  const rim = new THREE.DirectionalLight(0xffffff, 1.4);
  rim.position.set(-0.4, 1.2, -1.8);
  scene.add(key, fill, rim, new THREE.HemisphereLight(0xffffff, 0x3a3028, 0.35));
  // 置いた所の柔らかい影
  const sc = document.createElement('canvas');
  sc.width = sc.height = 128;
  const sctx = sc.getContext('2d');
  const grad = sctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.6, 'rgba(0,0,0,0.18)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 128, 128);
  const shadowTex = new THREE.CanvasTexture(sc);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 10);

  const out = {};
  for (const ing of INGREDIENTS) {
    if (skip(ing.id)) continue; // Blender で描いた写真がある食材は作らない
    const model = createIngredientModel(ing.id);
    scene.add(model);
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    const radius = box.getBoundingSphere(new THREE.Sphere()).radius;
    const sz = box.getSize(new THREE.Vector3());
    shadow.scale.set(sz.x * 1.25, sz.z * 1.25, 1);
    shadow.position.set(center.x, box.min.y + 0.0005, center.z);
    const dist = radius / Math.sin(THREE.MathUtils.degToRad(14)) * 0.98;
    camera.position.copy(center).add(new THREE.Vector3(0.6, 0.62, 1).normalize().multiplyScalar(dist));
    camera.lookAt(center);
    renderer.render(scene, camera);
    out[ing.id] = canvas.toDataURL('image/png');
    scene.remove(model);
    if (onEach) onEach(ing.id, out[ing.id]);
    await new Promise((r) => setTimeout(r, 0)); // 少しずつ（画面を固めない）
  }
  pmrem.dispose();
  renderer.dispose();
  renderer.forceContextLoss?.();
  return out;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// カテゴリーのアイコン（線画）
const CAT_ICONS = {
  all: '<path d="M4 5h16v3H4zM4 10.5h16v3H4zM4 16h16v3H4z"/>',
  meat: '<path d="M15.5 3.5c3 0 5 2.2 5 5.2 0 4.8-5.6 9.8-11 11.6-3.4 1.1-6.3-.6-6.3-3.6 0-2.4 1.6-3.5 3.1-4.7 1.7-1.3 2.4-2.8 3.4-5 1.1-2.4 3.1-3.5 5.8-3.5zm-1.2 4.2a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z"/>',
  seafood: '<path d="M2 12c3-4.5 7.5-6.5 12-5.2 2.2.6 3.8 1.8 5 3.2l3-2.5v9l-3-2.5c-1.2 1.4-2.8 2.6-5 3.2C9.5 18.5 5 16.5 2 12zm13.5-1.2a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z"/>',
  vegetable: '<path d="M14.6 9.4 5 19c-.8.8-2.2-.6-1.4-1.4l9.6-9.6c.4-.4 1-.4 1.4 0s.4 1 0 1.4zM16 2c.3 1.6-.2 3-1.2 4 1.5-.6 3.6-.5 5.2.8-1.6.7-3.4.9-4.8.5l-1.4 1.4-1.6-1.6 1.4-1.4C13.2 4.4 14 3 16 2z"/>',
  other: '<path d="M12 2.5c3.6 0 6.5 5.6 6.5 10.6A6.4 6.4 0 0 1 12 19.5a6.4 6.4 0 0 1-6.5-6.4C5.5 8.1 8.4 2.5 12 2.5z"/>',
  seasoning: '<path d="M8 2h8v3H8zM7 6h10v2l-1 1v11.5a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 8 20.5V9L7 8zm3 6v6h4v-6z"/>',
};
const icon = (id) => `<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor">${CAT_ICONS[id] || CAT_ICONS.all}</g></svg>`;

// 栄養のアイコン（色付きの小さな図形）
const NUT_ICONS = {
  kcal: '<path fill="#f07a3a" d="M12 2c1 3.5 5 5.8 5 10.4A5 5 0 0 1 12 17.5a5 5 0 0 1-5-5.1c0-2.4 1.2-3.6 2.2-4.8.2 1.6.9 2.6 1.9 3.1C11 8 11.8 4.8 12 2z"/>',
  protein: '<path fill="#e9b649" d="M6 14c-2-2-1.5-5.5 1.2-6.8L9 6.3c1-2.8 4.6-3.6 6.6-1.6l1.3 1.3c1.8 1.8 1.4 4.8-.8 6.1l-3 1.7-2.3 4.2c-.9 1.6-3.1 1.9-4.4.6z"/>',
  fat: '<path fill="#5aa8e6" d="M12 3c2.8 4 6 7.4 6 10.8A6 6 0 0 1 12 20a6 6 0 0 1-6-6.2C6 10.4 9.2 7 12 3z"/>',
  carbs: '<path fill="#d9a441" d="M12 21V9M12 9c-2-1-3-3-3-5 2 .5 3 2 3 5zm0 0c2-1 3-3 3-5-2 .5-3 2-3 5zm0 5c-2.4-1-3.6-3-3.6-5 2.4.4 3.6 2 3.6 5zm0 0c2.4-1 3.6-3 3.6-5-2.4.4-3.6 2-3.6 5z" stroke="#d9a441" stroke-width="1.4"/>',
  salt: '<path fill="#cfd6de" d="M9 3h6l1 4H8zM7.5 8h9l-1 12.5a1.5 1.5 0 0 1-1.5 1.5h-4A1.5 1.5 0 0 1 8.5 20.5z"/>',
};
const nutIcon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${NUT_ICONS[k]}</svg>`;

/** 冷蔵庫の一覧の右側：写真・説明・栄養（100gあたり）・味・特徴 */
export function fridgeDetailHTML(ing, photo) {
  const n = nutritionFor(ing, 100);
  const rows = [['kcal', 'カロリー', `${n.kcal} kcal`], ['protein', 'たんぱく質', `${n.protein} g`], ['fat', '脂質', `${n.fat} g`],
    ['carbs', '炭水化物', `${n.carbs} g`], ['salt', '食塩相当量', `${n.salt} g`]];
  const bars = TASTE_LABELS.map(([k, label]) => `
    <div class="taste-row"><span>${label}</span><div class="bar"><i style="width:${ing.taste[k]}%"></i></div><b>${ing.taste[k]}</b></div>`).join('');
  return `
    <h3 class="fd-name">${esc(ing.name)}</h3>
    <div class="fd-photo">${photo ? `<img src="${photo}" alt="" />` : ''}</div>
    <p class="fd-desc">${esc(ing.texture)}。${ing.note ? esc(ing.note) + '。' : ''}</p>
    <h4 class="fd-h">栄養成分 <small>（100gあたり・推定値）</small></h4>
    <ul class="fd-nut">${rows.map(([k, l, v]) => `<li>${nutIcon(k)}<span>${l}</span><b>${v}</b></li>`).join('')}</ul>
    <h4 class="fd-h">味の特徴 <small>（0〜100・目安）</small></h4>
    <div class="fd-taste">${bars}</div>
    <h4 class="fd-h">特徴</h4>
    <p class="fd-desc">香り：${esc(ing.aroma)}<br>1回に取り出す量：${esc(ing.unit)}・${ing.weight}g</p>`;
}

/** 食材の詳細（味・栄養・特徴）を HTML にする */
function cookHTML(cook, weight) {
  if (!cook) return '';
  const method = { grill: '焼く・炒める', boil: '茹でる', fry: '揚げる' }[cook.method] || '加熱';
  const m = Math.floor(cook.time / 60), s = Math.floor(cook.time % 60);
  const brown = Math.round(cook.brown * 100);
  return `
    <section class="cookinfo">
      <h4>加熱 <small>（ゲーム用の推定値）</small></h4>
      <table class="nut">
        <tr><th>加熱方法</th><td>${method}</td></tr>
        <tr><th>中心温度（最高）</th><td>約${Math.round(cook.peakCore)}℃</td></tr>
        ${cook.method === 'boil' ? '' : `<tr><th>焼き色</th><td>${brown < 30 ? '薄い' : brown < 80 ? 'こんがり' : brown < 100 ? '濃い' : '焦げ'}（${brown}%）</td></tr>`}
        <tr><th>加熱時間</th><td>${m}分${String(s).padStart(2, '0')}秒</td></tr>
        <tr><th>重さ</th><td>${cook.w0}g → ${weight}g${cook.oil > 0.5 ? `（吸った油 約${Math.round(cook.oil)}g）` : ''}</td></tr>
      </table>
    </section>`;
}

export function ingredientDetailHTML(ing, { weight = ing.weight, state, cut = null, cook = null } = {}) {
  const nut = nutritionFor(ing, weight);
  const st = state ?? (ing.category === 'seasoning' ? 'fresh' : 'raw');
  const bars = TASTE_LABELS.map(([k, label]) => `
    <div class="taste-row"><span>${label}</span><div class="bar"><i style="width:${ing.taste[k]}%"></i></div><b>${ing.taste[k]}</b></div>`).join('');
  return `
    <div class="detail-head">
      <h3>${esc(ing.name)}</h3>
      <span class="chip">${esc(ing.unit)}・${weight}g</span>
      <span class="chip state">${STATES[st] ?? st}</span>
      ${cut ? `<span class="chip state">${esc(cut.name)}・${pieceCountLabel(cut)}</span>` : ""}
    </div>
    <div class="detail-grid">
      <section>
        <h4>味の特徴 <small>（0〜100・目安）</small></h4>
        ${bars}
      </section>
      <section>
        <h4>栄養成分 <small>（${weight}g あたり・推定値）</small></h4>
        <table class="nut">
          <tr><th>エネルギー</th><td>${nut.kcal} kcal</td></tr>
          <tr><th>たんぱく質</th><td>${nut.protein} g</td></tr>
          <tr><th>脂質</th><td>${nut.fat} g</td></tr>
          <tr><th>炭水化物</th><td>${nut.carbs} g</td></tr>
          <tr><th>食塩相当量</th><td>${nut.salt} g</td></tr>
        </table>
        <p class="tiny">${NUTRITION_NOTE}</p>
      </section>
    </div>
    ${cookHTML(cook, weight)}
    <dl class="traits">
      <dt>食感</dt><dd>${esc(ing.texture)}</dd>
      <dt>香り</dt><dd>${esc(ing.aroma)}</dd>
      ${ing.note ? `<dt>メモ</dt><dd>${esc(ing.note)}</dd>` : ''}
    </dl>`;
}

/**
 * 冷蔵庫の食材一覧パネル＋手に持っている食材のカード＋詳細パネル。
 */
export class IngredientUI {
  constructor({ onTake, onClose }) {
    this.onTake = onTake;
    this.onClose = onClose;
    this.thumbs = null;
    this.category = 'all';
    this.selected = null;

    this.panel = document.getElementById('fridge-panel');
    this.tabs = document.getElementById('fridge-tabs');
    this.grid = document.getElementById('fridge-grid');
    this.detail = document.getElementById('fridge-detail');
    this.takeBtn = document.getElementById('fridge-take');
    this.heldCard = document.getElementById('held-card');
    this.infoPanel = document.getElementById('info-panel');
    this.infoBody = document.getElementById('info-body');

    document.getElementById('fridge-close').addEventListener('click', () => this.close());
    document.getElementById('info-close').addEventListener('click', () => (this.infoPanel.hidden = true));
    // 取り出しても一覧は閉じない（何個でも続けて取り出せる）
    this.takeBtn.addEventListener('click', () => {
      if (!this.selected) return;
      this.onTake(this.selected);
      this.takeBtn.classList.remove('bump');
      void this.takeBtn.offsetWidth;
      this.takeBtn.classList.add('bump');
    });
    // パネルの外側をタップしたら閉じる
    this.panel.addEventListener('pointerdown', (e) => { if (e.target === this.panel) this.close(); });
    this.infoPanel.addEventListener('pointerdown', (e) => { if (e.target === this.infoPanel) this.infoPanel.hidden = true; });
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape') return;
      if (!this.panel.hidden) this.close();
      if (!this.infoPanel.hidden) this.infoPanel.hidden = true;
    });

    this.handCount = document.createElement('p');
    this.handCount.className = 'hand-count';
    this.takeBtn.before(this.handCount);
    this._buildTabs();
    this._buildGrid();
  }

  get isOpen() { return !this.panel.hidden || !this.infoPanel.hidden; }

  _buildTabs() {
    this.tabs.innerHTML = CATEGORIES.map((c) => `<button data-cat="${c.id}" class="${c.id === this.category ? 'on' : ''}">${icon(c.id)}<span>${c.label}</span></button>`).join('');
    this.tabs.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.category = b.dataset.cat;
      for (const x of this.tabs.children) x.classList.toggle('on', x === b);
      this._filter();
    });
  }

  _buildGrid() {
    this.grid.innerHTML = INGREDIENTS.map((i) => `
      <button class="card" data-id="${i.id}" data-cat="${i.category}">
        <span class="thumb"><img alt="" data-thumb="${i.id}" ${ingredientPhoto(i.id) ? `src="${ingredientPhoto(i.id)}" loading="lazy" class="photo"` : ''} /></span>
        <span class="name">${esc(i.name)}</span>
        <span class="amt">${esc(i.unit)}・${i.weight}g</span>
      </button>`).join('');
    this.grid.addEventListener('click', (e) => {
      const card = e.target.closest('.card');
      if (card) this.select(card.dataset.id);
    });
    this.grid.addEventListener('dblclick', (e) => {
      const card = e.target.closest('.card');
      if (card) { this.select(card.dataset.id); this.takeBtn.click(); }
    });
  }

  _filter() {
    for (const c of this.grid.children) c.hidden = this.category !== 'all' && c.dataset.cat !== this.category;
  }

  select(id) {
    this.selected = id;
    for (const c of this.grid.children) c.classList.toggle('on', c.dataset.id === id);
    this.detail.innerHTML = fridgeDetailHTML(INGREDIENT_MAP[id], ingredientPhoto(id) || this.thumbs?.[id]);
    this.takeBtn.disabled = false;
    this.takeBtn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 9h18l-2 11H5zm4-5 2 4m8-4-2 4M8 12v5m4-5v5m4-5v5" stroke="currentColor" stroke-width="1.6"/></svg>${esc(INGREDIENT_MAP[id].name)}を取り出す`;
  }

  async open() {
    this.panel.hidden = false;
    // 最初は先頭の食材を選んでおく（右側がすぐに埋まる）
    if (!this.selected) this.select(INGREDIENTS[0].id);
    if (!this.thumbs) {
      this.thumbs = {};
      await renderThumbnails((id, url) => {
        this.thumbs[id] = url;
        const img = this.grid.querySelector(`img[data-thumb="${id}"]`);
        if (img) img.src = url;
      }, (id) => !!ingredientPhoto(id));
      if (this.selected) this.select(this.selected); // 写真の無い食材の画像ができたら右側も更新
    }
  }

  close() {
    if (this.panel.hidden) return;
    this.panel.hidden = true;
    if (this.onClose) this.onClose();
  }

  /** 手に持っている食材のカード（count = 持っている数） */
  setHeld(item, count = item ? 1 : 0) {
    const c = this.heldCard;
    if (this.handCount) this.handCount.textContent = count ? `手に持っている食材：${count}個` : '';
    if (!item) { c.hidden = true; return; }
    const ing = item.ingredient;
    const img = ingredientPhoto(ing.id) || this.thumbs?.[ing.id];
    c.innerHTML = `
      ${img ? `<img src="${img}" alt="" />` : ''}
      <div><b>${esc(ing.name)}${count > 1 ? `<em class="count">ほか${count - 1}個</em>` : ''}</b><span>${item.weight}g・${STATES[item.state] ?? item.state}${item.cut ? `・${esc(item.cut.name)}` : ""}</span></div>
      <button id="held-info">詳しく</button>`;
    c.hidden = false;
    c.querySelector('#held-info').addEventListener('click', () => this.showInfo(item));
  }

  showInfo(item) {
    const photo = ingredientPhoto(item.ingredient.id) || this.thumbs?.[item.ingredient.id];
    this.infoBody.innerHTML = (photo && !item.cut && !item.cook ? `<div class="fd-photo small"><img src="${photo}" alt="" /></div>` : '') + ingredientDetailHTML(item.ingredient, { weight: item.weight, state: item.state, cut: item.cut, cook: item.cook });
    this.infoPanel.hidden = false;
  }
}
