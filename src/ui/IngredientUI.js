import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CATEGORIES, INGREDIENTS, INGREDIENT_MAP, TASTE_LABELS, NUTRITION_NOTE, STATES, nutritionFor } from '../data/ingredients.js';
import { createIngredientModel } from '../ingredients/IngredientModels.js';
import { pieceCountLabel } from '../cooking/CutProfiles.js';

/**
 * 食材の3Dモデルから一覧用のサムネイル画像を作る（初回だけ、小さな別レンダラーで描画）。
 */
async function renderThumbnails(onEach) {
  const size = 160;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.8;
  const key = new THREE.DirectionalLight(0xfff1e0, 2.2);
  key.position.set(1, 2, 1.5);
  scene.add(key, new THREE.HemisphereLight(0xffffff, 0x444444, 0.6));
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10);

  const out = {};
  for (const ing of INGREDIENTS) {
    const model = createIngredientModel(ing.id);
    scene.add(model);
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    const radius = box.getBoundingSphere(new THREE.Sphere()).radius;
    const dist = radius / Math.sin(THREE.MathUtils.degToRad(15)) * 1.05;
    camera.position.copy(center).add(new THREE.Vector3(0.75, 0.75, 1).normalize().multiplyScalar(dist));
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

/** 食材の詳細（味・栄養・特徴）を HTML にする */
export function ingredientDetailHTML(ing, { weight = ing.weight, state, cut = null } = {}) {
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
    this.takeBtn.addEventListener('click', () => {
      if (!this.selected) return;
      const id = this.selected;
      this.close();
      this.onTake(id);
    });
    // パネルの外側をタップしたら閉じる
    this.panel.addEventListener('pointerdown', (e) => { if (e.target === this.panel) this.close(); });
    this.infoPanel.addEventListener('pointerdown', (e) => { if (e.target === this.infoPanel) this.infoPanel.hidden = true; });
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape') return;
      if (!this.panel.hidden) this.close();
      if (!this.infoPanel.hidden) this.infoPanel.hidden = true;
    });

    this._buildTabs();
    this._buildGrid();
  }

  get isOpen() { return !this.panel.hidden || !this.infoPanel.hidden; }

  _buildTabs() {
    this.tabs.innerHTML = CATEGORIES.map((c) => `<button data-cat="${c.id}" class="${c.id === this.category ? 'on' : ''}">${c.label}</button>`).join('');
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
        <span class="thumb"><img alt="" data-thumb="${i.id}" /></span>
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
    this.detail.innerHTML = ingredientDetailHTML(INGREDIENT_MAP[id]);
    this.takeBtn.disabled = false;
    this.takeBtn.textContent = `${INGREDIENT_MAP[id].name}を取り出す`;
  }

  async open() {
    this.panel.hidden = false;
    if (!this.selected) {
      this.detail.innerHTML = '<p class="hint">食材を選ぶと、味や栄養が表示されます。</p>';
      this.takeBtn.disabled = true;
      this.takeBtn.textContent = '取り出す';
    }
    if (!this.thumbs) {
      this.thumbs = {};
      await renderThumbnails((id, url) => {
        this.thumbs[id] = url;
        const img = this.grid.querySelector(`img[data-thumb="${id}"]`);
        if (img) img.src = url;
      });
    }
  }

  close() {
    if (this.panel.hidden) return;
    this.panel.hidden = true;
    if (this.onClose) this.onClose();
  }

  /** 手に持っている食材のカード */
  setHeld(item) {
    const c = this.heldCard;
    if (!item) { c.hidden = true; return; }
    const ing = item.ingredient;
    const img = this.thumbs?.[ing.id];
    c.innerHTML = `
      ${img ? `<img src="${img}" alt="" />` : ''}
      <div><b>${esc(ing.name)}</b><span>${item.weight}g・${STATES[item.state] ?? item.state}${item.cut ? `・${esc(item.cut.name)}` : ""}</span></div>
      <button id="held-info">詳しく</button>`;
    c.hidden = false;
    c.querySelector('#held-info').addEventListener('click', () => this.showInfo(item));
  }

  showInfo(item) {
    this.infoBody.innerHTML = ingredientDetailHTML(item.ingredient, { weight: item.weight, state: item.state, cut: item.cut });
    this.infoPanel.hidden = false;
  }
}
