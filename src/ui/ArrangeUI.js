import * as THREE from 'three';
import { PLATE_R } from '../cooking/Dish.js';
import { logStep } from '../cooking/Recipe.js';
import { sfx } from '../audio/Sfx.js';

// ---------------------------------------------------------------------------
// 盛り付け：ダイニングテーブルにお皿を置いた時、採点の前に「盛り付けをしますか？」と聞く。
// 「盛り付ける」→ お皿を上から見る画面で、具（切った1切れずつ）をドラッグして好きな場所へ動かせる。
//  ・具をドラッグ＝動かす（お皿の外には出ない）
//  ・何もない所をドラッグ＝お皿のまわりを回って見る
//  ・「回す」ボタン／ホイール＝選んだ具を回す
//  ・「完了して採点へ」→ いつもの審査画面
// ---------------------------------------------------------------------------

const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _inv = new THREE.Matrix4();
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();

export class ArrangeUI {
  constructor(game) {
    this.game = game;
    this.dish = null;
    const app = document.getElementById('app');
    // 確認
    const ask = document.createElement('div');
    ask.id = 'arrange-ask';
    ask.className = 'overlay';
    ask.hidden = true;
    ask.innerHTML = `<div class="panel arrange-ask-panel">
      <h2>盛り付けをしますか？</h2>
      <p>採点の前に、お皿の上の具を自由に動かして、きれいに並べられます。<br>きれいに盛り付けると「見た目」の点が少し上がります。</p>
      <div class="buttons"><button id="arr-no">そのまま採点</button><button id="arr-yes" class="primary">はい、盛り付ける</button></div>
    </div>`;
    // 盛り付けの画面
    const layer = document.createElement('div');
    layer.id = 'arrange-layer';
    layer.hidden = true;
    const bar = document.createElement('div');
    bar.id = 'arrange-bar';
    bar.hidden = true;
    bar.innerHTML = `<div class="arr-help">具をドラッグして動かす／何もない所をドラッグで回って見る</div>
      <div class="arr-btns"><button id="arr-rot">↻ 回す</button><button id="arr-undo">元に戻す</button><button id="arr-done" class="primary">完了して採点へ</button></div>`;
    app.append(ask, layer, bar);
    this.askEl = ask;
    this.layer = layer;
    this.bar = bar;
    ask.querySelector('#arr-no').addEventListener('click', () => { ask.hidden = true; this._judge(); });
    ask.querySelector('#arr-yes').addEventListener('click', () => { ask.hidden = true; this.open(this._pending); });
    bar.querySelector('#arr-rot').addEventListener('click', () => this._rotate(Math.PI / 4));
    bar.querySelector('#arr-undo').addEventListener('click', () => this._restore());
    bar.querySelector('#arr-done').addEventListener('click', () => this.finish());

    this.raycaster = new THREE.Raycaster();
    this.view = { yaw: 0, pitch: 1.05, dist: 0.95 };
    this.sel = null;    // 選んでいる具 { obj } または { mesh, id }
    this.drag = null;
    // 選んだ具の目印（お皿の上の光る輪）
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.062, 40), new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false }));
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.renderOrder = 10;
    this.marker.visible = false;
    game.scene.add(this.marker);

    layer.addEventListener('pointerdown', (e) => this._down(e));
    layer.addEventListener('pointermove', (e) => this._move(e));
    const up = (e) => { if (this.drag && this.drag.pid === e.pointerId) { if (this.drag.target) sfx('place'); this.drag = null; } };
    layer.addEventListener('pointerup', up);
    layer.addEventListener('pointercancel', up);
    layer.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.sel) this._rotate(Math.sign(e.deltaY) * Math.PI / 12);
      else this.view.dist = THREE.MathUtils.clamp(this.view.dist * (1 + e.deltaY * 0.001), 0.5, 1.8);
    }, { passive: false });
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      if (e.code === 'KeyR') this._rotate(Math.PI / 4);
      if (e.code === 'Enter') this.finish();
    });
  }

  get isOpen() { return !this.bar.hidden; }
  get asking() { return !this.askEl.hidden; }

  /** テーブルに置いた時：盛り付けをするか聞く */
  ask(dish) {
    this._pending = dish;
    this.game.input.keys.clear();
    this.askEl.hidden = false;
    sfx('click');
  }

  _judge() {
    const d = this._pending || this.dish;
    this._pending = null;
    if (d) this.game.dishUI.open(d, { judge: true });
  }

  open(dish) {
    if (!dish) return;
    this.dish = dish;
    this.game.input.keys.clear();
    this.layer.hidden = false;
    this.bar.hidden = false;
    document.body.classList.add('dish-view');
    // 向き：プレイヤーが見ていた方向から、お皿を斜め上から見る
    this.view.yaw = this.game.player.yaw;
    this.view.pitch = 1.05;
    this.view.dist = Math.max(0.75, PLATE_R * 3.4);
    this._snapshot();
    // 手に持っている物（包丁など）は画面の邪魔なので隠す
    this.game.items.hand.visible = false;
    this.game.items.toolHand.visible = false;
    this.sel = null;
    this.marker.visible = false;
  }

  finish() {
    if (!this.dish) return;
    const dish = this.dish;
    this._close();
    if (this._moved) {
      dish.arranged = true;
      logStep('お皿の上の具を盛り付ける', { items: [dish] });
    }
    dish._refresh?.();
    this.game.items._refreshInteractable(dish);
    this.game.pipeline.requestShadowUpdate();
    this._pending = dish;
    this._judge();
  }

  _close() {
    this.layer.hidden = true;
    this.bar.hidden = true;
    document.body.classList.remove('dish-view');
    this.marker.visible = false;
    this.game.items.hand.visible = true;
    this.game.items.toolHand.visible = true;
    this.dish = null;
    this.drag = null;
  }

  // ---------------------------------------------------------------- 元に戻す
  _snapshot() {
    this._moved = false;
    const snap = [];
    for (const f of this.dish.foods) {
      f.object.traverse((o) => {
        if (o.isInstancedMesh) snap.push({ o, inst: o.instanceMatrix.array.slice() });
        else snap.push({ o, pos: o.position.clone(), quat: o.quaternion.clone() });
      });
    }
    this._snap = snap;
  }

  _restore() {
    for (const s of this._snap || []) {
      if (s.inst) { s.o.instanceMatrix.array.set(s.inst); s.o.instanceMatrix.needsUpdate = true; s.o.computeBoundingSphere(); }
      else { s.o.position.copy(s.pos); s.o.quaternion.copy(s.quat); }
    }
    this._moved = false;
    this.sel = null;
    this.marker.visible = false;
    sfx('click');
  }

  // ---------------------------------------------------------------- 具を選ぶ・動かす
  _ndc(e) {
    const r = this.game.canvas.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  /** レイが当たった物から「動かす単位」を決める（切った1切れ／丸ごとの食材） */
  _pick(e) {
    const meshes = [];
    for (const f of this.dish.foods) f.object.traverse((o) => { if (o.isMesh && !o.userData.interactable && o.visible) meshes.push(o); });
    this.raycaster.setFromCamera(this._ndc(e), this.game.camera);
    const hit = this.raycaster.intersectObjects(meshes, false)[0];
    if (!hit) return null;
    const m = hit.object;
    if (m.isInstancedMesh && hit.instanceId != null) return { mesh: m, id: hit.instanceId, point: hit.point };
    const food = this.dish.foods.find((f) => { let inside = false; f.object.traverse((o) => { if (o === m) inside = true; }); return inside; });
    if (!food) return null;
    // 切った物（1切れ＝1メッシュ）は1切れずつ、丸ごとの食材は全体を動かす
    const holder = food.object.userData.inner || food.object;
    const pieces = holder.children.filter((c) => c.isMesh && !c.userData.interactable);
    const piece = food.cut && pieces.length > 1 && m.parent === holder;
    return { obj: piece ? m : food.object, point: hit.point };
  }

  _worldPos(t, out) {
    if (t.mesh) {
      t.mesh.getMatrixAt(t.id, _m);
      _m.premultiply(t.mesh.matrixWorld);
      return out.setFromMatrixPosition(_m);
    }
    return t.obj.getWorldPosition(out);
  }

  _setWorldPos(t, w) {
    if (t.mesh) {
      t.mesh.getMatrixAt(t.id, _m);
      _m.decompose(_p, _q, _s);
      _inv.copy(t.mesh.matrixWorld).invert();
      const local = w.clone().applyMatrix4(_inv);
      _p.set(local.x, _p.y, local.z);
      _m.compose(_p, _q, _s);
      t.mesh.setMatrixAt(t.id, _m);
      t.mesh.instanceMatrix.needsUpdate = true;
      t.mesh.computeBoundingSphere();
      return;
    }
    const parent = t.obj.parent;
    parent.updateMatrixWorld(true);
    const local = parent.worldToLocal(w.clone());
    t.obj.position.x = local.x;
    t.obj.position.z = local.z;
  }

  _down(e) {
    if (!this.dish) return;
    try { this.layer.setPointerCapture(e.pointerId); } catch { /* なし */ }
    const t = this._pick(e);
    if (t) {
      this.sel = t;
      // 目印の輪の大きさを具の大きさに合わせる
      let size = 0.05;
      if (t.obj) { const b = new THREE.Box3().setFromObject(t.obj); size = Math.max(b.max.x - b.min.x, b.max.z - b.min.z); }
      else { t.mesh.geometry.computeBoundingSphere(); size = t.mesh.geometry.boundingSphere.radius * 2 * t.mesh.getWorldScale(_s).x; }
      this.marker.scale.setScalar(THREE.MathUtils.clamp(size / 0.1, 0.35, 2));
      const start = this._worldPos(t, new THREE.Vector3());
      this.drag = { pid: e.pointerId, target: t, start, plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -t.point.y), from: t.point.clone() };
      sfx('pick');
    } else {
      this.drag = { pid: e.pointerId, target: null, x: e.clientX, y: e.clientY };
    }
  }

  _move(e) {
    const d = this.drag;
    if (!d || d.pid !== e.pointerId) return;
    if (!d.target) {
      this.view.yaw -= (e.clientX - d.x) * 0.01;
      this.view.pitch = THREE.MathUtils.clamp(this.view.pitch + (e.clientY - d.y) * 0.006, 0.35, 1.45);
      d.x = e.clientX; d.y = e.clientY;
      return;
    }
    this.raycaster.setFromCamera(this._ndc(e), this.game.camera);
    const hit = this.raycaster.ray.intersectPlane(d.plane, _v);
    if (!hit) return;
    const w = d.start.clone().add(new THREE.Vector3(hit.x - d.from.x, 0, hit.z - d.from.z));
    // お皿の外に出ないように
    const c = this.dish.object.getWorldPosition(new THREE.Vector3());
    const dx = w.x - c.x, dz = w.z - c.z, r = Math.hypot(dx, dz), maxR = PLATE_R * 0.86;
    if (r > maxR) { w.x = c.x + (dx / r) * maxR; w.z = c.z + (dz / r) * maxR; }
    this._setWorldPos(d.target, w);
    this._moved = true;
    this.game.pipeline.requestShadowUpdate();
  }

  _rotate(a) {
    const t = this.sel;
    if (!t) { this.game.ui.toast('先に具をタップ（クリック）して選んでください', 1400); return; }
    if (t.mesh) {
      t.mesh.getMatrixAt(t.id, _m);
      _m.decompose(_p, _q, _s);
      _q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a));
      _m.compose(_p, _q, _s);
      t.mesh.setMatrixAt(t.id, _m);
      t.mesh.instanceMatrix.needsUpdate = true;
    } else {
      t.obj.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), a);
    }
    this._moved = true;
    this.game.pipeline.requestShadowUpdate();
    sfx('tap');
  }

  update() {
    if (!this.isOpen || !this.dish) return;
    const v = this.view;
    const c = this.dish.object.getWorldPosition(new THREE.Vector3());
    const cam = this.game.camera;
    cam.position.set(c.x + Math.sin(v.yaw) * Math.cos(v.pitch) * v.dist, c.y + Math.sin(v.pitch) * v.dist, c.z + Math.cos(v.yaw) * Math.cos(v.pitch) * v.dist);
    cam.lookAt(c.x, c.y + 0.02, c.z);
    cam.updateMatrixWorld();
    // 選んだ具の目印
    if (this.sel) {
      const p = this._worldPos(this.sel, _v);
      this.marker.position.set(p.x, c.y + 0.03, p.z);
      this.marker.visible = true;
    }
  }
}
