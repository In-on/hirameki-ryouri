import * as THREE from 'three';
import { KNIFE_SCALE } from './Tools.js';
import { sliceObject } from './MeshSlicer.js';
import { CUT_PROFILES } from './CutProfiles.js';
import { FOOD_SCALE } from '../ingredients/IngredientModels.js';
import { chopSound, sfx } from '../audio/Sfx.js';

// ---------------------------------------------------------------------------
// 包丁モード：包丁を持ったまま「調理」を押すと、包丁が空中に出て自由に動かせる。
// ・PC：マウスを動かすと包丁がついてくる／クリック（またはスペース）で切る／R で向き／Esc で終わる
// ・スマホ：画面をなぞると包丁が動く／「切る」ボタン（または軽くタップ）で切る
// 刃が下りた所で、まな板の上の食材を本当にその位置で2つに切る（形を分ける）。
// ---------------------------------------------------------------------------

const HOVER = 0.26;              // まな板からの高さ（2倍の玉ねぎより上）
const BLADE_MID = 0.11 * KNIFE_SCALE;
const BLADE_LEN = 0.21 * KNIFE_SCALE;
const Y = new THREE.Vector3(0, 1, 0);

/** 切り口の質感（食材ごとの断面の色） */
const capCache = new Map();
function capMaterial(id) {
  if (!capCache.has(id)) {
    const prof = CUT_PROFILES[id];
    let hex = 0xe8dcc8;
    if (prof) {
      let f = typeof prof.flesh === 'function' ? prof.flesh(0.5) : prof.flesh;
      if (Array.isArray(f)) f = new THREE.Color(f[0]).lerp(new THREE.Color(f[1]), f[2]).getHex();
      hex = f;
    }
    capCache.set(id, new THREE.MeshStandardMaterial({ color: new THREE.Color(hex).multiplyScalar(0.85), roughness: prof?.rough ?? 0.45 }));
  }
  return capCache.get(id);
}

export class KnifeMode {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.ndc = new THREE.Vector2(0, -0.2);
    this.angle = 0;
    this.target = new THREE.Vector3();
    this.chop = null;     // 切る動き { t }
    this.raycaster = new THREE.Raycaster();

    // 画面全体の操作面（包丁を動かす）とボタン
    const layer = document.createElement('div');
    layer.id = 'knife-layer';
    layer.hidden = true;
    const ui = document.createElement('div');
    ui.id = 'knife-ui';
    ui.hidden = true;
    ui.innerHTML = `
      <p class="kn-hint" id="kn-hint"></p>
      <div class="kn-btns">
        <button data-k="cut" class="kn-cut">切る</button>
        <button data-k="turn">向き</button>
        <button data-k="menu">切り方</button>
        <button data-k="exit">終わる</button>
      </div>`;
    document.getElementById('app').append(layer, ui);
    this.layer = layer;
    this.ui = ui;
    // 線：どこを切るかの目印
    this.guide = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.006), new THREE.MeshBasicMaterial({ color: 0xffd08a, transparent: true, opacity: 0.85, depthWrite: false }));
    this.guide.rotation.x = -Math.PI / 2;
    this.guide.visible = false;
    this.guide.renderOrder = 6;
    game.scene.add(this.guide);

    const setNdc = (e) => {
      const r = layer.getBoundingClientRect();
      this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    };
    let down = null;
    layer.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      down = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId };
      try { layer.setPointerCapture(e.pointerId); } catch { /* なくても動く */ }
      setNdc(e);
    });
    layer.addEventListener('pointermove', (e) => {
      // 指を置いた所からの距離で「なぞった」かを判断する（端末によって movementX が無いため）
      if (down && e.pointerId === down.id) down.moved = Math.max(down.moved, Math.hypot(e.clientX - down.x, e.clientY - down.y));
      // PC はボタンを押していなくてもカーソルに合わせて動く。スマホはなぞった時だけ
      if (e.pointerType === 'mouse' || down) setNdc(e);
    });
    layer.addEventListener('pointerup', (e) => {
      if (down && e.pointerId === down.id && down.moved < 8) this.cut(); // 軽くタップ／クリック → 切る
      down = null;
    });
    layer.addEventListener('contextmenu', (e) => { e.preventDefault(); this.turn(); });
    ui.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      ({ cut: () => this.cut(), turn: () => this.turn(), menu: () => this.menu(), exit: () => this.exit() })[b.dataset.k]();
    });
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); this.cut(); }
      if (e.code === 'KeyR') this.turn();
      if (e.code === 'KeyM') this.menu();
      if (e.code === 'Escape' || e.code === 'KeyC') this.exit();
    });
  }

  get board() { return this.game.kitchen.cuttingBoard.surface; }

  enter() {
    const g = this.game;
    const knife = g.items.tool;
    if (!knife || this.active || g.cutting.busy) return;
    this.active = true;
    this.knife = knife;
    knife.object.removeFromParent();
    knife.model.rotation.set(0, 0, 0);
    knife.model.position.set(0, 0, 0);
    knife.object.scale.setScalar(1);
    knife.object.traverse((c) => { if (c.isMesh) c.castShadow = true; });
    g.scene.add(knife.object);
    // 刃はプレイヤーの向いている方向（奥へ向けて構える）
    this.angle = g.player.yaw + Math.PI;
    this.ndc.set(0, -0.25);
    this._aim(true);
    this.layer.hidden = false;
    this.ui.hidden = false;
    document.body.classList.add('knife-mode'); // スマホのいつものボタンを隠す
    this.guide.visible = true;
    const touch = g.input.touchMode;
    this.ui.querySelector('#kn-hint').textContent = touch
      ? '画面をなぞって包丁を動かし、「切る」で切ります'
      : 'マウスで包丁を動かし、クリック（スペース）で切ります。右クリック／R で向き、Esc で終わり';
    g.input.keys.clear();
    sfx('knife');
  }

  exit() {
    if (!this.active) return;
    this.active = false;
    this.layer.hidden = true;
    this.ui.hidden = true;
    document.body.classList.remove('knife-mode');
    this.guide.visible = false;
    this.chop = null;
    if (this.game.items.tool === this.knife) this.game.items._attachToolToHand(this.knife);
    this.game.pipeline.requestShadowUpdate();
  }

  turn() {
    this.angle += Math.PI / 4;
    sfx('click');
  }

  /** 包丁の下にある食材（まな板の上）を、決まった切り方（輪切りなど）の画面で切る */
  menu() {
    const item = this._itemsUnderBlade()[0];
    if (!item) { this.game.ui.toast('包丁の下にまな板の上の食材がありません', 1600); return; }
    this.exit();
    this.game.cutting.request(item);
  }

  /** 指・マウスの位置 → まな板の上の点 */
  _aim(snap = false) {
    const g = this.game;
    const s = this.board;
    this.raycaster.setFromCamera(this.ndc, g.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -s.y);
    const p = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(plane, p)) return;
    const m = 0.08;
    p.x = THREE.MathUtils.clamp(p.x, s.x0 - m, s.x1 + m);
    p.z = THREE.MathUtils.clamp(p.z, s.z0 - m, s.z1 + m);
    p.y = s.y;
    if (snap) this.target.copy(p);
    else this.target.lerp(p, 0.35);
  }

  get bladeDir() { return new THREE.Vector3(Math.sin(this.angle), 0, Math.cos(this.angle)); }

  _itemsUnderBlade() {
    const dir = this.bladeDir;
    const n = new THREE.Vector3().crossVectors(dir, Y).normalize();
    const out = [];
    for (const it of this.game.items.placed) {
      if (!it.onBoard || it.isDish) continue;
      const box = new THREE.Box3().setFromObject(it.object);
      const c = box.getCenter(new THREE.Vector3());
      const r = box.getSize(new THREE.Vector3()).length() / 2;
      const rel = c.clone().sub(this.target);
      if (Math.abs(rel.dot(n)) < r && Math.abs(rel.dot(dir)) < BLADE_LEN / 2 + r) out.push(it);
    }
    return out;
  }

  cut() {
    if (!this.active || this.chop) return;
    this.chop = { t: 0, done: false };
  }

  /** 刃が下りきった瞬間：本当に形を2つに分ける */
  _doSlice() {
    const g = this.game;
    const dir = this.bladeDir;
    const n = new THREE.Vector3().crossVectors(dir, Y).normalize();
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, this.target);
    const items = this._itemsUnderBlade();
    chopSound(items.some((i) => ['meat', 'seafood'].includes(i.ingredient.category)));
    let cutAny = false;
    for (const item of items) {
      if (item.ingredient.category === 'seasoning') continue;
      let instanced = false;
      item.object.traverse((o) => { if (o.isInstancedMesh) instanced = true; });
      if (instanced) { g.ui.toast(`${item.name}は細かく切ってあるので、これ以上は手で切れません`, 1800); continue; }
      const res = sliceObject(item.object, plane, capMaterial(item.ingredient.id));
      if (!res) continue;
      const total = res.volumes[0] + res.volumes[1] || 1;
      // 切れた2つの形は別々の物体のまま、1つの食材としてまとめる（持つ時はまとめて持てる）
      const box = new THREE.Box3();
      for (const m of res.meshes) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); }
      const base = new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2);
      const obj = new THREE.Group();
      let thin = Infinity;
      res.meshes.forEach((mesh, i) => {
        mesh.geometry.translate(-base.x, -base.y, -base.z);
        mesh.geometry.computeBoundingBox();
        mesh.geometry.computeBoundingSphere();
        const sz = mesh.geometry.boundingBox.getSize(new THREE.Vector3());
        thin = Math.min(thin, sz.x, sz.y, sz.z);
        // 切り口から少し離して、分かれたのが分かるように
        mesh.position.copy(n).multiplyScalar(i === 0 ? 0.006 : -0.006);
        obj.add(mesh);
      });
      obj.position.copy(base);
      obj.updateMatrixWorld(true);
      const size = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
      obj.userData = { size, bottom: 0, ingredientId: item.ingredient.id, scale: FOOD_SCALE, freeCut: true };
      const wA = Math.max(1, Math.round((item.weight * res.volumes[0]) / total));
      g.items.replaceFreeCut(item, obj, thin / FOOD_SCALE);
      cutAny = true;
      g.ui.toast(`${item.name}を切りました（${wA}g と ${item.weight - wA}g・全部で${item.cut.pieceCount}切れ）。「持つ」でまとめて持てます`, 2200);
    }
    if (!cutAny && !items.length) g.ui.toast('包丁の下に食材がありません。まな板の上の食材の上に動かしましょう', 1800);
    g.pipeline.requestShadowUpdate();
  }

  update(dt) {
    if (!this.active) return;
    if (!this.game.items.tool) { this.exit(); return; }
    this._aim();
    let lift = 1;
    if (this.chop) {
      const c = this.chop;
      c.t += dt / 0.32;
      lift = c.t < 0.5 ? 1 - c.t * 2 : (c.t - 0.5) * 2; // 下りる → 上がる
      if (c.t >= 0.5 && !c.done) { c.done = true; this._doSlice(); }
      if (c.t >= 1) this.chop = null;
    }
    const k = this.knife.object;
    const dir = this.bladeDir;
    k.position.copy(this.target).addScaledVector(dir, -BLADE_MID);
    k.position.y = this.board.y + 0.002 + Math.max(0, lift) * HOVER;
    k.rotation.set(0, this.angle - Math.PI / 2, 0);
    k.rotateZ(-0.12 * lift);
    // 目印の線（刃の真下）
    this.guide.position.set(this.target.x, this.board.y + 0.0025, this.target.z);
    this.guide.rotation.set(-Math.PI / 2, 0, this.angle - Math.PI / 2);
    this.guide.scale.set(BLADE_LEN * 1.1, 1, 1);
    this.game.pipeline.requestShadowUpdate();
  }
}
