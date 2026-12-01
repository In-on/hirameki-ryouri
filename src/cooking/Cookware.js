import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Interactable, hitBox } from '../interaction/Interactable.js';
import { heatItem, cookState, applyCookLook, SIM_SPEED } from './Heating.js';
import { cookLoop, sfx } from '../audio/Sfx.js';
import { dishTaste, SEASONING, recipeAmount } from './Taste.js';
import { logStep, mark } from './Recipe.js';
import { INGREDIENT_MAP } from '../data/ingredients.js';
import { pileItem, piecesOf } from './Pile.js';

// ---------------------------------------------------------------------------
// 調理器具（第4段階）：フライパン・鍋。IH の上にのっていて、火力を変えて加熱する。
// 温度はすべてゲーム用の目安（推定値）。
// ---------------------------------------------------------------------------

export const HEAT_LEVELS = ['切', '弱', '中', '強'];
/** フライパン・鍋の表示倍率（食材を2倍で表示するので、入るように大きくする） */
export const COOKWARE_SCALE = 2;
// 鍋肌がめざす温度（℃）と、そこへ近づく速さ（時定数：ゲーム内の秒）
const PAN_TARGET = [22, 150, 190, 240];
const DEEP_TARGET = [22, 150, 170, 185];
const WATER_TARGET = [22, 92, 100, 100];
const TAU = { pan: [90, 45, 40, 35], deepOil: [300, 260, 200, 160], water: [500, 600, 350, 220] };

const lathe = (pts, seg = 40) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

function panModel() {
  const g = new THREE.Group();
  const coat = new THREE.MeshStandardMaterial({ color: 0x2b2a2a, roughness: 0.42, metalness: 0.35 });
  const body = new THREE.Mesh(lathe([[0.0001, 0], [0.1, 0], [0.108, 0.003], [0.126, 0.042], [0.13, 0.047], [0.127, 0.048],
    [0.123, 0.044], [0.106, 0.008], [0.098, 0.0062], [0.0001, 0.0062]], 48), coat);
  g.add(body);
  const wood = new THREE.MeshStandardMaterial({ color: 0x3b2516, roughness: 0.5 });
  const handle = new THREE.Mesh(new RoundedBoxGeometry(0.19, 0.026, 0.032, 3, 0.011), wood);
  handle.position.set(0.23, 0.055, 0);
  handle.rotation.z = 0.16;
  g.add(handle);
  const steel = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.3, metalness: 1 });
  const bracket = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.018, 0.024, 2, 0.006), steel);
  bracket.position.set(0.145, 0.043, 0);
  bracket.rotation.z = 0.16;
  g.add(bracket);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

function potModel() {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0xc9cdd1, roughness: 0.22, metalness: 1 });
  const body = new THREE.Mesh(lathe([[0.0001, 0], [0.098, 0], [0.104, 0.004], [0.105, 0.128], [0.109, 0.132], [0.105, 0.134],
    [0.1, 0.131], [0.099, 0.009], [0.0001, 0.009]], 48), steel);
  body.material.side = THREE.DoubleSide;
  g.add(body);
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0045, 8, 20, Math.PI), steel);
    h.position.set(s * 0.112, 0.105, 0);
    h.rotation.set(Math.PI / 2, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2);
    g.add(h);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/** 湯気・煙の粒 */
function makeParticles(count = 28) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
  const mat = new THREE.PointsMaterial({ size: 0.07, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, vertexColors: true, sizeAttenuation: true });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.userData.life = new Float32Array(count).fill(-1);
  pts.userData.vel = new Float32Array(count * 3);
  return pts;
}

const _wp = new THREE.Vector3();

class CookwareInteractable extends Interactable {
  constructor(cw) {
    const w = cw.kind === 'pan' ? 0.27 : 0.23;
    const h = cw.kind === 'pan' ? 0.06 : 0.14;
    // 本体と取っ手（具でいっぱいでも、取っ手を狙えばフライパンを持てる）
    const hits = [hitBox(cw.object, w, h, w, 0, h / 2, 0)];
    if (cw.kind === 'pan') hits.push(hitBox(cw.object, 0.22, 0.06, 0.06, 0.25, 0.055, 0));
    else for (const s of [-1, 1]) hits.push(hitBox(cw.object, 0.06, 0.05, 0.05, s * 0.115, 0.105, 0));
    super({ name: cw.name, verb: '調べる', hitMeshes: hits });
    this.cw = cw;
    this.kind = 'cookware';
  }

  get prompt() {
    if (this.cw.burner == null) return '調べる（コンロの上に置くと火を付けられます）・「持つ」で運ぶ';
    return `調べる（火加減：${HEAT_LEVELS[this.cw.heat]}）・「持つ」で運ぶ`;
  }

  interact(game) { game.cookwareUI.open(this.cw); }
}

export class Cookware {
  /**
   * @param kind 'pan' | 'pot'
   * @param burner ワールド座標（IH のガラス面）
   */
  constructor(game, kind, burner, yaw = 0, burnerIndex = null) {
    this.game = game;
    this.kind = kind;
    this.id = kind;           // レシピの記録用
    this.sessionStart = 0;    // 前に盛り付けた時の記録の位置
    this.name = kind === 'pan' ? 'フライパン' : '鍋';
    this.object = kind === 'pan' ? panModel() : potModel();
    this.object.position.copy(burner);
    this.object.rotation.y = yaw;
    this.homeYaw = yaw;
    this.home = burnerIndex;   // 元の口（リセットで戻す）
    this.burner = burnerIndex; // 今のっている口（null＝コンロの外）
    this.carried = false;      // 手に持っている
    this.object.scale.setScalar(COOKWARE_SCALE);
    this.S = COOKWARE_SCALE;
    game.scene.add(this.object);
    this.bottomY = kind === 'pan' ? 0.0065 : 0.0095;   // 食材を置く内側の底（ローカル）
    this.innerR = kind === 'pan' ? 0.1 : 0.095;
    this.heat = 0;
    this.temp = 22;
    this.liquid = null;      // 'oil'（油をひく）| 'deepOil'（揚げ油）| 'water'
    this.liquidMl = 0;
    this.items = [];
    this.time = 0;           // 火を付けてからのゲーム内の時間
    // ---- 第5段階：味付け ----
    this.seasonings = [];    // 入れた調味料 [{ id, g }]
    this.stirCount = 0;      // 混ぜた回数（調味料が具にからむ）
    this.lastStir = -99;     // 最後に混ぜた時刻（実時間・秒）
    this.autoStir = false;   // 炒め続ける（フライパン）
    this._stirTimer = 0;
    this.lid = false;        // ふた（鍋で煮込む）
    this.simmer = 0;         // 煮込んだ時間（ゲーム内・秒）。味がしみる

    // 液体の表面
    const liq = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, roughness: 0.05, depthWrite: false }));
    liq.rotation.x = -Math.PI / 2;
    liq.visible = false;
    liq.renderOrder = 2;
    this.object.add(liq);
    this.liquidMesh = liq;

    // IH の光の輪（火力の目安。実際の IH は炎が出ないので、縁の光で表す）
    const ring = new THREE.Mesh(new THREE.TorusGeometry((this.kind === 'pan' ? 0.112 : 0.108) * COOKWARE_SCALE, 0.0045, 6, 48),
      new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0 }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(burner).add(new THREE.Vector3(0, 0.001, 0));
    game.scene.add(ring);
    this.ring = ring;

    if (kind === 'pot') {
      const lid = new THREE.Group();
      const glassMat = new THREE.MeshStandardMaterial({ color: 0xdfe8ea, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35, depthWrite: false });
      const disc = new THREE.Mesh(new THREE.SphereGeometry(0.108, 32, 8, 0, Math.PI * 2, 0, 0.45), glassMat);
      disc.scale.y = 0.35;
      disc.position.y = 0.118;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.106, 0.0035, 6, 40), new THREE.MeshStandardMaterial({ color: 0xc9cdd1, roughness: 0.22, metalness: 1 }));
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.135;
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.012, 16, 10), new THREE.MeshStandardMaterial({ color: 0x1c1a18, roughness: 0.4 }));
      knob.position.y = 0.158;
      lid.add(disc, rim, knob);
      lid.visible = false;
      this.object.add(lid);
      this.lidMesh = lid;
    }

    this.particles = makeParticles();
    game.scene.add(this.particles);
    this.sound = null;

    this.interactable = new CookwareInteractable(this);
    game.interaction.add(this.interactable);
  }

  get heatName() { return HEAT_LEVELS[this.heat]; }

  setHeat(level) {
    if (level > 0 && !this.overStove) {
      this.game.ui.toast(`${this.name}をIHコンロの上に置くと火を付けられます`, 2000);
      return;
    }
    if (level !== this.heat) {
      logStep(level ? `${this.name}の火加減を${HEAT_LEVELS[level]}火にする` : `${this.name}の火を止める`, { cw: this, merge: 'heat' });
    }
    this.heat = level;
    if (level > 0 && !this.sound) this.sound = cookLoop(this.kind === 'pot' ? 'boil' : 'sizzle');
  }

  /** 油・水を入れる。type=null で捨てる */
  setLiquid(type) {
    this.liquid = type;
    this.liquidMl = type === 'oil' ? 15 : type === 'deepOil' ? 500 : type === 'water' ? 1500 : 0;
    const m = this.liquidMesh;
    m.visible = !!type;
    if (!type) return;
    const mat = m.material;
    if (type === 'water') { mat.color.setHex(0xa9c2c8); mat.opacity = 0.42; }
    else if (type === 'deepOil') { mat.color.setHex(0xc58d22); mat.opacity = 0.62; }
    else { mat.color.setHex(0xd9a531); mat.opacity = 0.28; }
    // 体積から液面の高さを出す（円柱として）
    const area = Math.PI * (this.innerR * this.S) ** 2;
    const h = type === 'oil' ? 0.0008 : (this.liquidMl * 1e-6) / area / this.S; // 鍋の中（ローカル）の高さ
    m.position.y = this.bottomY + h;
    const r = this.kind === 'pan' ? Math.min(0.123, this.innerR + h * 0.45) : this.innerR + 0.003;
    m.scale.setScalar(r);
    // 冷たい液体を入れると温度が下がる
    this.temp = THREE.MathUtils.lerp(this.temp, 22, type === 'oil' ? 0.1 : 0.85);
  }

  /** みじん切りの下地の山は鍋では使わない（切れだけを鍋に広げる） */
  _gather(o) {
    if (!o.userData.cutModel || o.userData.gathered) return;
    o.userData.gathered = true;
    const holder = o.userData.inner || o;
    const meshes = holder.children.filter((c) => c.isMesh && !c.isInstancedMesh && !c.userData.interactable);
    if (meshes.length === 1 && holder.children.length > 1) meshes[0].visible = false;
  }

  /** 鍋の底の中心（ワールド） */
  _bottomCenter(out = new THREE.Vector3()) {
    return this.object.localToWorld(out.set(0, this.bottomY, 0));
  }

  /** 切った具を鍋の中に低い山に広げる（seed を変えると並びが変わる） */
  _pile(item, seed = 0) {
    return pileItem(item, this.object, new THREE.Vector3(0, 0, 0), this.innerR * 0.78, this.bottomY, { seed, maxHeight: 0.025 });
  }

  /** 食材を入れる位置（底の上、他と重ならないよう少しずらす） */
  placeItem(item) {
    const o = item.object;
    o.rotation.set(0, 0, 0);
    o.position.set(0, 0, 0);
    o.updateMatrixWorld(true);
    this._gather(o);
    if (piecesOf(item).length > 1) {
      // 切った具：食材の中心を鍋の真ん中に置き、切れを鍋いっぱいに低く広げる
      const c = this._bottomCenter();
      o.position.set(c.x, c.y - (o.userData.bottom || 0), c.z);
      o.rotation.set(0, Math.random() * Math.PI * 2, 0);
      o.updateMatrixWorld(true);
      this._pile(item, Math.random() * 10);
      const mass = this.liquid === 'water' ? 1500 : this.liquid === 'deepOil' ? 900 : 700;
      this.temp -= (this.temp - 20) * Math.min(0.5, item.weight / (mass + item.weight));
      this.items.push(item);
      return;
    }
    const size = o.userData.size;
    const r = Math.max(size.x, size.z) / 2;
    const maxR = Math.max(0, this.innerR * this.S - r * 0.7);
    let best = new THREE.Vector2(), bestScore = -1;
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * maxR;
      const p = new THREE.Vector2(Math.cos(a) * rr, Math.sin(a) * rr);
      let score = 1;
      for (const other of this.items) {
        const op = other.object.position;
        const d = Math.hypot(this.object.position.x + p.x - op.x, this.object.position.z + p.y - op.z);
        score = Math.min(score, d);
      }
      if (score > bestScore) { bestScore = score; best = p; }
    }
    o.position.set(this.object.position.x + best.x, this.object.position.y + this.bottomY * this.S - (o.userData.bottom || 0), this.object.position.z + best.y);
    // 冷たい食材を入れると鍋の温度が下がる（重さに応じて）
    const mass = this.liquid === 'water' ? 1500 : this.liquid === 'deepOil' ? 900 : 700;
    this.temp -= (this.temp - 20) * Math.min(0.5, item.weight / (mass + item.weight));
    this.items.push(item);
  }

  removeItem(item) {
    this.items = this.items.filter((i) => i !== item);
  }

  /** 空にして最初の状態へ（料理リセット） */
  reset() {
    for (const it of this.items) { this.game.items._detach(it); it.object.removeFromParent(); }
    this.items = [];
    this.seasonings = [];
    this.setHeat(0);
    this.setLiquid(null);
    this.autoStir = false;
    if (this.lid) this.setLid(false);
    this.temp = 22;
    this.time = 0;
    this.simmer = 0;
    this.stirCount = 0;
    this.sauce = null;
    this.liquidMesh.visible = false;
    this.returnHome();
  }

  // ---------------------------------------------------------------- 持ち運び
  /** 持ち上げる：中の具も一緒に動く。コンロから離すので火は止める */
  pickUp(hand) {
    this.liftedFrom = this.burner; // 持ち上げた口（この近くにいる間は火にかけたまま）
    this.autoStir = false;
    this.game.interaction.remove(this.interactable);
    for (const it of this.items) {
      if (it.interactable) this.game.interaction.remove(it.interactable);
      it.object.userData.carryScale = it.object.scale.clone();
      this.object.attach(it.object);
    }
    this.burner = null;
    this.carried = true;
    hand.add(this.object);
    // 手元では小さめに（画面をふさがないように）。取っ手を右手側に
    // フライパンは持ち手を手前（自分の方）に向けて持つ
    if (this.kind === 'pan') { this.object.position.set(-0.14, 0.0, -0.2); this.object.rotation.set(0.6, -Math.PI / 2 + 0.35, 0); }
    else { this.object.position.set(-0.06, -0.02, -0.1); this.object.rotation.set(0.75, 0, 0); }
    this.object.scale.setScalar(0.8);
    this.object.traverse((c) => { if (c.isMesh) c.castShadow = false; });
  }

  /** 置く。p＝置く場所（ワールド）、burner＝IH の口の番号（コンロの外なら null） */
  putDown(p, yaw, burner = null) {
    this.object.removeFromParent();
    this.object.position.copy(p);
    this.object.rotation.set(0, yaw, 0);
    this.object.scale.setScalar(COOKWARE_SCALE);
    this.object.traverse((c) => { if (c.isMesh && !c.userData.interactable) c.castShadow = true; });
    this.game.scene.add(this.object);
    this.object.updateMatrixWorld(true);
    for (const it of this.items) {
      this.game.scene.attach(it.object);
      this._restoreScale(it);
      if (it.interactable) this.game.interaction.add(it.interactable);
    }
    this.carried = false;
    this._tossAnim = null;
    this.burner = burner;
    this.liftedFrom = null;
    if (burner == null && this.heat) this.setHeat(0); // コンロの外に置いたら火を止める
    if (burner != null) this.ring.position.copy(this.game.kitchen.burners[burner]).add(new THREE.Vector3(0, 0.001, 0));
    this.game.interaction.add(this.interactable);
    this.game.pipeline.requestShadowUpdate();
  }

  _restoreScale(it) {
    const s = it.object.userData.carryScale;
    if (s) { it.object.scale.copy(s); delete it.object.userData.carryScale; }
  }

  /** 持ったまま盛り付ける前に、中の具を鍋から外して元の大きさに戻す */
  releaseItems() {
    for (const it of this.items) { it.object.removeFromParent(); this._restoreScale(it); }
  }

  /** 元の口に戻す（料理リセット） */
  returnHome() {
    if (this.home == null) return;
    if (this.carried) {
      if (this.game.items.cwHeld === this) { this.game.items.cwHeld = null; this.game.items._notifyTool(); }
      this.putDown(this.game.kitchen.burners[this.home], this.homeYaw, this.home);
    } else {
      this.object.position.copy(this.game.kitchen.burners[this.home]);
      this.object.rotation.set(0, this.homeYaw, 0);
      this.burner = this.home;
      this.ring.position.copy(this.game.kitchen.burners[this.home]).add(new THREE.Vector3(0, 0.001, 0));
      this.game.pipeline.requestShadowUpdate();
    }
  }

  // ---------------------------------------------------------------- 第5段階：味付け
  /** 調味料を入れる（g） */
  addSeasoning(id, g) {
    logStep(`${INGREDIENT_MAP[id].name}を${recipeAmount(id, g)}${this.name}に入れる`, { cw: this });
    const s = this.seasonings.find((x) => x.id === id);
    if (s) s.g += g;
    else this.seasonings.push({ id, g });
    if (id === 'oil' && this.kind === 'pan' && !this.liquid) this.setLiquid('oil');
    this._updateSauce();
  }

  /** 調味料が具にからんだ・しみた割合（0〜1） */
  get absorb() {
    if (this.liquid === 'water') return 0.25 + 0.6 * (1 - Math.exp(-this.simmer / 600)); // 煮込むほどしみる
    return 0.5 + 0.5 * Math.min(1, this.stirCount / 2);                                // 混ぜるとからむ
  }

  /**
   * いまの具の味（推定）。
   * 水で煮る時は、調味料は汁全体に溶けるので、具に入るのは「具の重さの分の割合」だけ
   */
  taste() {
    if (this.liquid !== 'water') return dishTaste(this.items, this.seasonings, this.absorb);
    const foodW = this.items.reduce((s, i) => s + i.weight, 0);
    const share = foodW / (foodW + this.liquidMl);
    return dishTaste(this.items, this.seasonings, this.absorb * share);
  }

  /** 汁の味（推定）：鍋に水が入っている時だけ */
  soupTaste() {
    if (this.liquid !== 'water') return null;
    return dishTaste([], this.seasonings, 1, this.liquidMl);
  }

  /** 混ぜる・炒める：中の具を動かして、焼き色や味をむらなくする */
  stir(auto = false) {
    if (!this.items.length && !this.seasonings.length) { if (!auto) this.game.ui.toast(`${this.name}が空です`, 1400); return; }
    this.stirCount++;
    this.lastStir = performance.now() / 1000;
    if (!auto) logStep('混ぜる', { cw: this, merge: 'stir', count: (n) => `混ぜる（${n}回）` });
    if (this.carried) return;
    const c = this.object.position;
    const R = this.innerR * this.S * 0.55;
    for (const it of this.items) {
      const o = it.object;
      // 目標の位置・向き（update で少しずつ近づける）。切った具は山のまま回す
      if (piecesOf(it).length > 1) o.userData.stirT = { x: o.position.x, z: o.position.z, ry: o.rotation.y + (Math.random() - 0.5) * 1.6 };
      else {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * R;
        o.userData.stirT = { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r, ry: o.rotation.y + (Math.random() - 0.5) * 2.4 };
      }
    }
    this._mixEffects();
    sfx(auto ? 'stirSoft' : 'stir');
  }

  /** 混ぜた時の効果：焼き色をならす（混ぜると焦げにくく、むらが減る） */
  _mixEffects() {
    if (this.items.length > 1) {
      const avg = this.items.reduce((s, i) => s + (i.cook?.brown ?? 0), 0) / this.items.length;
      for (const it of this.items) if (it.cook) it.cook.brown = it.cook.brown * 0.6 + avg * 0.4;
    }
  }

  /** 持ち上げた口の近く（コンロの上）にいるか：持ったまま火にかけていられる */
  get overStove() {
    if (this.burner != null) return true;
    if (!this.carried || this.liftedFrom == null) return false;
    const b = this.game.kitchen.burners[this.liftedFrom];
    const p = this.game.player.position;
    return Math.hypot(p.x - b.x, p.z - b.z) < 1.35;
  }

  /**
   * フライパンをふる（持っている時）：具が宙に舞って、ひっくり返って戻る。混ぜたのと同じ効果
   */
  toss() {
    if (!this.carried) return false;
    if (this._tossAnim) return true;
    if (!this.items.length) { this.game.ui.toast(`${this.name}が空です`, 1200); return false; }
    this.stirCount++;
    this.lastStir = performance.now() / 1000;
    logStep(`${this.name}をふって炒める`, { cw: this, merge: 'toss', count: (n) => `${this.name}をふって炒める（${n}回）` });
    const R = this.innerR * 0.5;
    this._tossAnim = {
      t: 0,
      base: { p: this.object.position.clone(), r: this.object.rotation.clone() },
      items: this.items.map((it, i) => {
        const o = it.object;
        const pieces = piecesOf(it).length > 1;
        const a = Math.random() * Math.PI * 2, r = pieces ? 0 : Math.sqrt(Math.random()) * R;
        return {
          o, from: o.position.clone(), rot: o.rotation.clone(),
          to: new THREE.Vector3(pieces ? o.position.x : Math.cos(a) * r, o.position.y, pieces ? o.position.z : Math.sin(a) * r),
          h: 0.07 + Math.random() * 0.05 + i * 0.01, spin: (Math.random() < 0.5 ? -1 : 1) * (Math.PI * (0.8 + Math.random() * 0.6)),
          ry: (Math.random() - 0.5) * 2,
        };
      }),
    };
    sfx('stir');
    return true;
  }

  _updateToss(dt) {
    const A = this._tossAnim;
    if (!A) return;
    A.t += dt / 0.55;
    const t = Math.min(1, A.t);
    // フライパン：前へ押し出して、手前にしゃくる
    const k = Math.sin(t * Math.PI);
    this.object.position.set(A.base.p.x, A.base.p.y + k * 0.02, A.base.p.z - Math.sin(t * Math.PI * 2) * 0.05);
    this.object.rotation.set(A.base.r.x - k * 0.35, A.base.r.y, A.base.r.z);
    // 具：放物線を描いて舞い、くるっと返って着地
    for (const it of A.items) {
      const u = THREE.MathUtils.clamp((t - 0.12) / 0.8, 0, 1);
      it.o.position.lerpVectors(it.from, it.to, u);
      it.o.position.y = it.from.y + 4 * it.h * u * (1 - u);
      it.o.rotation.set(it.rot.x + it.spin * u, it.rot.y + it.ry * u, it.rot.z);
    }
    if (t >= 1) {
      for (const it of A.items) { it.o.position.copy(it.to); it.o.rotation.set(it.rot.x, it.rot.y + it.ry, it.rot.z); }
      this.object.position.copy(A.base.p);
      this.object.rotation.copy(A.base.r);
      this._tossAnim = null;
      this._mixEffects();
      sfx('stirSoft');
    }
  }

  setLid(on) {
    if (!this.lidMesh) return;
    this.lid = on;
    this.lidMesh.visible = on;
    logStep(on ? 'ふたをして煮込む' : 'ふたを取る', { cw: this });
    sfx(on ? 'lid' : 'lidOff');
  }

  /** 最近混ぜたか（焦げにくさに使う） */
  get stirredRecently() { return performance.now() / 1000 - this.lastStir < 4 || this.autoStir; }

  _updateLiquidLevel() {
    const m = this.liquidMesh;
    if (!m.visible || this.liquid !== 'water') return;
    const area = Math.PI * (this.innerR * this.S) ** 2;
    m.position.y = this.bottomY + (this.liquidMl * 1e-6) / area / this.S;
  }

  /** ソースの色（醤油・ケチャップなど）：液体の色と、具へのからみ */
  _updateSauce() {
    let w = 0;
    const col = new THREE.Color(0, 0, 0);
    for (const s of this.seasonings) {
      const c = SEASONING[s.id]?.color;
      if (c == null) continue;
      col.add(new THREE.Color(c).multiplyScalar(s.g));
      w += s.g;
    }
    this.sauce = w > 0 ? { color: col.multiplyScalar(1 / w), g: w } : null;
    const m = this.liquidMesh;
    if (this.sauce) {
      if (!m.visible) {
        // フライパンに油が無くても、たれの薄い層を見せる
        m.visible = true;
        m.position.y = this.bottomY + 0.0009;
        m.scale.setScalar(this.kind === 'pan' ? 0.115 : this.innerR);
      }
      const base = this.liquid === 'water' ? new THREE.Color(0xa9c2c8) : this.liquid ? new THREE.Color(0xd9a531) : this.sauce.color.clone();
      const k = this.liquid === 'water' ? Math.min(0.85, this.sauce.g / 60) : 1;
      m.material.color.copy(base.lerp(this.sauce.color, k));
      m.material.opacity = this.liquid === 'water' ? 0.55 : 0.75;
    }
  }

  /** たれが具にからんで色づく */
  _applyGlaze() {
    if (!this.sauce) { for (const it of this.items) it.glaze = null; return; }
    const foodW = this.items.reduce((s, i) => s + i.weight, 0) || 1;
    const k = Math.min(0.55, (this.sauce.g / foodW) * 6 * this.absorb);
    for (const it of this.items) it.glaze = { color: this.sauce.color, k };
  }

  update(dt) {
    const dtSim = dt * SIM_SPEED;
    const L = this.liquid;
    const water = L === 'water';
    // コンロの上（持っていても口の近く）にいる時だけ火が効く
    const heat = this.overStove ? this.heat : 0;
    const target = (water ? WATER_TARGET : L === 'deepOil' ? DEEP_TARGET : PAN_TARGET)[heat];
    const tau = (water ? TAU.water : L === 'deepOil' ? TAU.deepOil : TAU.pan)[heat] * (this.lid ? 0.7 : 1);
    this._updateToss(dt);
    // 混ぜた時の動き：目標の位置・向きへなめらかに
    if (!this.carried) {
      const k = 1 - Math.exp(-dt * 7);
      for (const it of this.items) {
        const T = it.object.userData.stirT;
        if (!T) continue;
        const o = it.object;
        o.position.x += (T.x - o.position.x) * k;
        o.position.z += (T.z - o.position.z) * k;
        o.rotation.y += (T.ry - o.rotation.y) * k;
        if (Math.abs(T.ry - o.rotation.y) < 0.002 && Math.hypot(T.x - o.position.x, T.z - o.position.z) < 0.0005) delete o.userData.stirT;
      }
    }
    this.temp += (target - this.temp) * (1 - Math.exp(-dtSim / tau));
    if (heat > 0) this.time += dtSim;
    // 沸騰すると水が減る（ふたをすると減りにくい）。煮込むほど味がしみる
    if (water && this.temp > 97) {
      const rate = [0, 0.05, 0.15, 0.28][heat] * (this.lid ? 0.2 : 1); // ml / 秒（ゲーム内）
      this.liquidMl = Math.max(0, this.liquidMl - rate * dtSim);
      this._updateLiquidLevel();
      if (this.liquidMl < 30) { this.setLiquid(null); this.game.ui.toast('鍋の水がなくなりました（空焚きに注意）', 2400); }
    }
    if (this.items.length && this.temp > 85) this.simmer += dtSim * (this.lid ? 1.6 : 1);
    // 炒め続ける：自動で混ぜる
    if (this.autoStir && this.items.length && !this.carried) {
      this._stirTimer += dt;
      if (this._stirTimer > 1.4) { this._stirTimer = 0; this.stir(true); }
    }
    this._applyGlaze();
    const onHeat = heat > 0 || this.temp > 60;
    let maxBrown = 0;
    for (const item of this.items) {
      if (this.temp > 30 || item.cook) heatItem(item, this, dtSim);
      item.state = cookState(item, onHeat);
      applyCookLook(item);
      maxBrown = Math.max(maxBrown, item.cook?.brown ?? 0);
    }
    // IH の光
    this.ring.material.opacity = [0, 0.35, 0.6, 0.9][heat];
    // 湯気・煙
    const boiling = water && this.temp > 92;
    const steaming = this.items.length > 0 && this.temp > 105;
    const smoke = maxBrown > 0.9 || (!water && this.temp > 225 && (L === 'oil' || this.items.length === 0));
    const rate = smoke ? 14 : boiling ? 10 : steaming ? 6 : 0;
    this._particles(dt, rate, smoke ? [0.55, 0.55, 0.55] : [1, 1, 1]);
    if (boiling) this.liquidMesh.position.y += Math.sin(performance.now() * 0.02) * 0.00008;
    // 音：ジュー（フライパン）・グツグツ（鍋）
    if (this.sound) {
      const hasFood = this.items.length > 0;
      let lv = 0;
      if (this.kind === 'pan' || !water) lv = hasFood || L ? THREE.MathUtils.clamp((this.temp - 110) / 90, 0, 1) * (hasFood ? 1 : 0.35) : 0;
      if (water) lv = THREE.MathUtils.clamp((this.temp - 80) / 20, 0, 1) * 0.8;
      if (L === 'deepOil' && hasFood) lv = Math.max(lv, 0.9);
      this.sound.set(lv);
    }
  }

  _particles(dt, rate, rgb) {
    const p = this.particles;
    const pos = p.geometry.attributes.position, col = p.geometry.attributes.color;
    const life = p.userData.life, vel = p.userData.vel;
    const n = life.length;
    let spawn = Math.floor(rate * dt + Math.random()); // 1秒に rate 個くらい
    const c = this.object.getWorldPosition(_wp);
    const sc = this.carried ? 0.8 : this.S;
    for (let i = 0; i < n; i++) {
      if (life[i] < 0 && spawn >= 1) {
        spawn--;
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * this.innerR * sc * 0.8;
        pos.setXYZ(i, c.x + Math.cos(a) * r, c.y + (this.kind === 'pot' ? 0.12 : 0.03) * sc, c.z + Math.sin(a) * r);
        vel[i * 3] = (Math.random() - 0.5) * 0.03; vel[i * 3 + 1] = 0.12 + Math.random() * 0.08; vel[i * 3 + 2] = (Math.random() - 0.5) * 0.03;
        life[i] = 0;
      }
      if (life[i] >= 0) {
        life[i] += dt / 2.2;
        if (life[i] >= 1) { life[i] = -1; col.setW(i, 0); continue; }
        pos.setXYZ(i, pos.getX(i) + vel[i * 3] * dt, pos.getY(i) + vel[i * 3 + 1] * dt, pos.getZ(i) + vel[i * 3 + 2] * dt);
        const a = Math.sin(life[i] * Math.PI) * (rgb[0] < 1 ? 0.3 : 0.18);
        col.setXYZW(i, rgb[0], rgb[1], rgb[2], a);
      } else col.setW(i, 0);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }
}

/** キッチンの IH にフライパンと鍋を置く */
export function createCookware(game) {
  const b = game.kitchen.burners;
  if (!b) return [];
  // 大きなコンロなので、フライパンと鍋を斜めの口に離して置く
  const pan = new Cookware(game, 'pan', b[3], Math.PI / 2 + 0.5, 3); // 持ち手は手前（コンロの前に立つ人の側）に少し斜めに
  const pot = new Cookware(game, 'pot', b[0], 0, 0);
  return [pan, pot];
}
