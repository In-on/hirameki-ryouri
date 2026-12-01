import * as THREE from 'three';
import { Interactable, hitBox } from '../interaction/Interactable.js';
import { FoodItem } from '../ingredients/ItemSystem.js';
import { FOOD_SCALE } from '../ingredients/IngredientModels.js';
import { applyCookLook } from './Heating.js';
import { logStep, linkItems } from './Recipe.js';
import { sfx } from '../audio/Sfx.js';

// ---------------------------------------------------------------------------
// 炊飯器：水道の近くのカウンターに置く。お米を入れる → 炊く → 炊き上がり → よそう。
//  ・米（生）を持って炊飯器を狙う＝米と水を入れる（洗ってから入れると、ふっくら炊ける）
//  ・何も持たずに狙って「使う」＝炊く／炊き上がったら、ご飯を取り出す
//  ・お皿を持って狙う＝ご飯をよそう
// 炊く時間は実際の約45分を、ゲームでは約40秒に縮めている。
// ---------------------------------------------------------------------------

const COOK_SECONDS = 40;
export const RICE_COOKED_RATIO = 2.2; // 炊くと重さは約2.2倍（水を吸う）
const S = 1.45;                        // 見た目の倍率（2倍の食材・器具とつり合うように）

function displayTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 96;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { c, tex };
}

/** 炊けたご飯の山（白いつやのある粒が見えるように、表面に米粒を散らす） */
export function cookedRiceModel(weight) {
  const g = new THREE.Group();
  const inner = new THREE.Group();
  const vol = weight / 0.9 / 1e6;                       // m³（ご飯の密度 約0.9）
  const r = Math.cbrt((3 * vol) / (2 * Math.PI * 0.62)); // 少し平たい半球
  const base = new THREE.SphereGeometry(r, 36, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  const pos = base.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = 1 + Math.sin(x * 310) * Math.cos(z * 290) * 0.03 + Math.sin((x + z) * 170) * 0.025;
    pos.setXYZ(i, x * n, y * 0.62 * n, z * n);
  }
  base.computeVertexNormals();
  const riceMat = new THREE.MeshStandardMaterial({ color: 0xe9e6dc, roughness: 0.42 });
  const mound = new THREE.Mesh(base, riceMat);
  mound.castShadow = true;
  inner.add(mound);
  // 米粒（1粒＝細長い楕円）
  const grainGeo = new THREE.SphereGeometry(0.0021, 8, 5);
  grainGeo.scale(1, 0.48, 0.5);
  const n = 420;
  const grains = new THREE.InstancedMesh(grainGeo, new THREE.MeshStandardMaterial({ color: 0xf1eee6, roughness: 0.3 }), n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, t = Math.acos(Math.random()) ;
    const x = Math.sin(t) * Math.cos(a) * r, z = Math.sin(t) * Math.sin(a) * r, y = Math.cos(t) * r * 0.62;
    e.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(x * 1.0, y * 1.0, z * 1.0), q, new THREE.Vector3(1, 1, 1));
    grains.setMatrixAt(i, m);
  }
  grains.castShadow = true;
  inner.add(grains);
  inner.scale.setScalar(FOOD_SCALE);
  g.add(inner);
  g.userData.inner = inner;
  g.userData.scale = FOOD_SCALE;
  const box = new THREE.Box3().setFromObject(g);
  g.userData.size = box.getSize(new THREE.Vector3());
  g.userData.bottom = 0;
  g.userData.ingredientId = 'rice';
  g.userData.cookedRice = true;
  return g;
}

class RiceCookerInteractable extends Interactable {
  constructor(cooker, hitMesh) {
    super({ name: '炊飯器', verb: '使う', hitMeshes: [hitMesh] });
    this.cooker = cooker;
    this.kind = 'ricecooker';
  }

  get prompt() { return this.cooker.promptText(); }

  interact() { this.cooker.act('use'); }
}

export class RiceCooker {
  /** @param pos カウンターの上の置き場所（ワールド）、yaw 正面の向き */
  constructor(game, pos, yaw) {
    this.game = game;
    this.state = 'empty'; // empty | ready | cooking | done
    this.item = null;     // 入っている米（FoodItem）
    this.left = 0;
    this.object = this._build();
    this.object.position.copy(pos);
    this.object.rotation.y = yaw;
    game.scene.add(this.object);
    const hit = hitBox(this.object, 0.3 * S, 0.27 * S, 0.36 * S, 0, 0.135 * S, 0);
    this.interactable = new RiceCookerInteractable(this, hit);
    game.interaction.add(this.interactable);
    this._steam = this._makeSteam();
    game.scene.add(this._steam);
    this._drawDisplay();
  }

  _build() {
    const root = new THREE.Group();
    const g = new THREE.Group();
    g.scale.setScalar(S);
    root.add(g);
    const white = new THREE.MeshPhysicalMaterial({ color: 0xf3f1ec, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.2 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b2b2e, roughness: 0.35, metalness: 0.3 });
    const silver = new THREE.MeshStandardMaterial({ color: 0xc8c9cc, roughness: 0.25, metalness: 1 });
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
    // 本体（角の丸い箱を、上がふくらんだ形に）
    const body = new THREE.CylinderGeometry(0.135, 0.145, 0.17, 40, 1);
    body.scale(1, 1, 1.18);
    add(body, white, 0, 0.085, 0);
    add(new THREE.CylinderGeometry(0.147, 0.147, 0.012, 40).scale(1, 1, 1.18), silver, 0, 0.176, 0); // 本体と蓋の間の銀の帯
    add(new THREE.CylinderGeometry(0.14, 0.14, 0.012, 32).scale(1, 1, 1.18), dark, 0, 0.006, 0);   // 足
    // 蓋（後ろの蝶番で開く）
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.182, -0.16);
    g.add(lidPivot);
    const lidGeo = new THREE.SphereGeometry(0.146, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    lidGeo.scale(1, 0.38, 1.18);
    const lid = new THREE.Mesh(lidGeo, white);
    lid.position.set(0, 0, 0.16);
    lid.castShadow = true;
    lidPivot.add(lid);
    // 取っ手
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.007, 8, 24, Math.PI), dark);
    handle.position.set(0, 0.05, 0.16);
    handle.rotation.set(0, Math.PI / 2, 0);
    lidPivot.add(handle);
    // 操作パネル（蓋の手前の斜めの面）と表示窓
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.065), dark);
    panel.position.set(0, 0.035, 0.16 + 0.135);
    panel.rotation.x = -0.75;
    lidPivot.add(panel);
    const { c, tex } = displayTexture();
    this._disp = c;
    this._dispTex = tex;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.032), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    screen.position.set(0, 0.041, 0.16 + 0.141);
    screen.rotation.x = -0.75;
    lidPivot.add(screen);
    // 正面のボタン
    for (const [x, col] of [[-0.05, 0xe86a3c], [0.05, 0xd9d9d9]]) {
      const b = add(new THREE.CylinderGeometry(0.011, 0.011, 0.006, 20), new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 }), x, 0.12, 0.172);
      b.rotation.x = Math.PI / 2;
    }
    // 内釜（蓋を開けた時に見える）とお米・水
    const potIn = add(new THREE.CylinderGeometry(0.115, 0.105, 0.012, 32), new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.3, metalness: 0.5 }), 0, 0.178, 0);
    potIn.castShadow = false;
    this._content = add(new THREE.CylinderGeometry(0.11, 0.11, 0.004, 32), new THREE.MeshStandardMaterial({ color: 0xdcd8cc, roughness: 0.6 }), 0, 0.186, 0);
    this._content.visible = false;
    this._lid = lidPivot;
    this._lidOpen = 0;
    this._lidTarget = 0;
    return root;
  }

  _makeSteam() {
    const n = 40;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(n), 1));
    const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.07, transparent: true, opacity: 0.22, depthWrite: false });
    const p = new THREE.Points(geo, mat);
    p.userData.life = new Float32Array(n).fill(-1);
    p.frustumCulled = false;
    return p;
  }

  _drawDisplay() {
    const g = this._disp.getContext('2d');
    g.fillStyle = '#1d2b22';
    g.fillRect(0, 0, 256, 96);
    g.fillStyle = '#9ef0b8';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let text = '- -', sub = '';
    if (this.state === 'ready') { text = '白米'; sub = '炊飯を押してね'; }
    if (this.state === 'cooking') { text = `残り ${Math.ceil(this.left)}秒`; sub = '炊飯中'; }
    if (this.state === 'done') { text = '保温'; sub = '炊き上がり'; }
    g.font = 'bold 42px sans-serif';
    g.fillText(text, 128, sub ? 40 : 48);
    if (sub) { g.font = '22px sans-serif'; g.fillText(sub, 128, 78); }
    this._dispTex.needsUpdate = true;
  }

  promptText() {
    const held = this.game.items.held;
    if (this.game.items.cwHeld) return 'フライパン・鍋を置いてから';
    if (held) {
      if (held.isDish) return this.state === 'done' ? 'ご飯をよそう' : this.state === 'cooking' ? '炊飯中' : 'お米を入れて炊いてから';
      if (held.ingredient.id === 'rice' && !held.cook) return this.state === 'empty' ? 'お米と水を入れる' : 'もう入っています';
      return 'お米を入れて炊きます';
    }
    if (this.state === 'empty') return 'お米を持って入れる（冷蔵庫に米）';
    if (this.state === 'ready') return '炊く';
    if (this.state === 'cooking') return `炊飯中（残り約${Math.ceil(this.left)}秒）`;
    return 'ご飯を取り出す（お皿を持っていれば、よそう）';
  }

  act() {
    const g = this.game, items = g.items, ui = g.ui;
    if (items.cwHeld) { ui.toast(`${items.cwHeld.name}を置いてから使ってください`, 1600); return; }
    const held = items.held;
    if (held && held.ingredient.id === 'rice' && !held.cook) {
      if (this.state !== 'empty') { ui.toast('炊飯器にはもうお米が入っています', 1600); return; }
      const item = items._popHeld();
      item.object.removeFromParent();
      this.item = item;
      this.state = 'ready';
      this._content.visible = true;
      this._content.material.color.setHex(0xd8d4c6);
      this._lidTarget = 1;
      setTimeout(() => { this._lidTarget = 0; sfx('lid'); }, 900);
      items._notify();
      sfx('pour');
      logStep(`炊飯器に${item.name}（${item.weight}g）と水を入れる${item.washed ? '' : '（洗わずに）'}`, { items: [item] });
      ui.toast(item.washed ? 'お米と水を入れました。炊飯器を狙って「使う」で炊けます'
        : 'お米と水を入れました（洗ってから入れると、ふっくら炊けます）。「使う」で炊けます', 2800);
      this._drawDisplay();
      return;
    }
    if (this.state === 'cooking') { ui.toast(`炊飯中です。あと約${Math.ceil(this.left)}秒`, 1400); return; }
    if (this.state === 'ready') {
      if (held && !held.isDish) { ui.toast('炊飯器にはお米だけ入れられます', 1600); return; }
      this.state = 'cooking';
      this.left = COOK_SECONDS;
      sfx('confirm');
      logStep('炊飯器でご飯を炊く', { items: [this.item] });
      ui.toast('炊飯を始めました（約40秒で炊き上がります。その間に、おかずを作りましょう）', 2600);
      this._drawDisplay();
      return;
    }
    if (this.state === 'done') {
      if (held && held.isDish) {
        // よそう量を選ぶ（残りは炊飯器に残る）
        const total = Math.round(this.item.weight * RICE_COOKED_RATIO);
        g.portionUI.open('ご飯をよそう量', [{ name: 'ご飯', weight: total, divisible: true }], (fr) => {
          if (!fr || fr[0] <= 0.001 || this.state !== 'done' || items.held !== held) return;
          const rice = this._takeRice(fr[0]);
          held.addFood(rice);
          items._showHand();
          items._notify();
          logStep(`ご飯を約${rice.weight}gお皿によそう`, { items: [rice, held] });
          sfx('placeBoard');
          ui.toast(`ご飯をよそいました（約${rice.weight}g）${this.state === 'done' ? '。炊飯器にまだ残っています' : ''}`, 2000);
        });
        return;
      }
      const rice = this._takeRice();
      if (held) {
        ui.toast('お皿を持っていると、ご飯をよそえます。食材を置いてから取り出してください', 2200);
        this._putBack(rice);
      } else {
        items._hold(rice);
        sfx('take');
        ui.toast(`ご飯（約${rice.weight}g）を持ちました。お皿にのせられます`, 2000);
      }
      return;
    }
    ui.toast(held ? '炊飯器にはお米を入れます（冷蔵庫に「米」があります）' : '冷蔵庫から「米」を取り出して、炊飯器に入れましょう', 2200);
  }

  /** 炊けたご飯を、取り出せる食材（FoodItem）にする */
  _takeRice(f = 1) {
    const raw = this.item;
    const w0 = f >= 0.999 ? raw.weight : Math.max(1, Math.round(raw.weight * f));
    const rice = new FoodItem('rice', cookedRiceModel(Math.round(w0 * RICE_COOKED_RATIO)));
    rice.cook = { core: 98, peakCore: 98, brown: 0, time: COOK_SECONDS * 60, method: 'boil', done: true, w0, oil: 0, rice: true, washed: !!raw.washed };
    rice.weight = Math.round(w0 * RICE_COOKED_RATIO);
    rice.state = 'boiled';
    rice.washed = raw.washed;
    linkItems(rice, raw); // 炊く前の米の手順を引き継ぐ
    if (w0 < raw.weight) {
      raw.weight -= w0; // 残りは炊飯器の中（炊けたまま）
    } else {
      this.item = null;
      this.state = 'empty';
      this._content.visible = false;
    }
    this._lidTarget = 1;
    setTimeout(() => { this._lidTarget = 0; }, 1200);
    this._drawDisplay();
    applyCookLook(rice);
    rice.weight = Math.round(w0 * RICE_COOKED_RATIO);
    return rice;
  }

  _putBack(rice) {
    // 取り出せなかった時は、炊けた状態のまま戻す
    const raw = new FoodItem('rice');
    raw.weight = rice.cook.w0;
    raw.washed = rice.washed;
    this.item = raw;
    this.state = 'done';
    this._content.visible = true;
    this._drawDisplay();
  }

  /** 料理リセット */
  reset() {
    this.item = null;
    this.state = 'empty';
    this.left = 0;
    this._content.visible = false;
    this._lidTarget = 0;
    this._drawDisplay();
  }

  update(dt) {
    // 蓋の開け閉め
    if (Math.abs(this._lidOpen - this._lidTarget) > 0.001) {
      this._lidOpen += (this._lidTarget - this._lidOpen) * Math.min(1, dt * 6);
      this._lid.rotation.x = -this._lidOpen * 1.6;
      this.game.pipeline.requestShadowUpdate();
    }
    if (this.state === 'cooking') {
      const before = Math.ceil(this.left);
      this.left -= dt;
      if (Math.ceil(this.left) !== before) this._drawDisplay();
      if (this.left <= 0) {
        this.state = 'done';
        this._content.material.color.setHex(0xefece4);
        sfx('riceDone');
        this.game.ui.toast('ご飯が炊けました！ お皿を持って炊飯器を狙うと、よそえます', 3000);
        this._drawDisplay();
      }
    }
    // 湯気（炊いている間と、炊けてしばらく）
    const p = this._steam;
    const life = p.userData.life;
    const pos = p.geometry.attributes.position;
    const emit = this.state === 'cooking' && this.left < COOK_SECONDS - 6;
    const top = this.object.localToWorld(new THREE.Vector3(0, 0.25 * S, 0.02));
    let spawn = emit ? Math.floor(dt * 12 + Math.random()) : 0;
    let any = false;
    for (let i = 0; i < life.length; i++) {
      if (life[i] < 0 && spawn > 0) { spawn--; life[i] = 0; pos.setXYZ(i, top.x + (Math.random() - 0.5) * 0.02, top.y, top.z + (Math.random() - 0.5) * 0.02); }
      if (life[i] >= 0) {
        any = true;
        life[i] += dt / 1.8;
        if (life[i] >= 1) { life[i] = -1; pos.setXYZ(i, 0, -10, 0); continue; }
        pos.setXYZ(i, pos.getX(i) + Math.sin(life[i] * 6 + i) * 0.002, pos.getY(i) + dt * 0.18, pos.getZ(i));
      } else pos.setXYZ(i, 0, -10, 0);
    }
    p.visible = any;
    pos.needsUpdate = true;
  }
}
