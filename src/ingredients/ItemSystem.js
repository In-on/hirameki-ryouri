import * as THREE from 'three';
import { INGREDIENT_MAP } from '../data/ingredients.js';
import { createIngredientModel } from './IngredientModels.js';
import { Interactable, hitBox } from '../interaction/Interactable.js';
import { Knife } from '../cooking/Tools.js';
import { canCut } from '../cooking/CutProfiles.js';

let nextUid = 1;

/**
 * キッチンの中の「食材1つ分」。
 * 切ると object が「切った後のモデル」に差し替わり、cut に切り方が入る。
 * 第4段階以降の加熱で、state が変わっていく。
 */
export class FoodItem {
  constructor(ingredientId) {
    this.uid = nextUid++;
    this.ingredient = INGREDIENT_MAP[ingredientId];
    this.weight = this.ingredient.weight;
    this.state = this.ingredient.category === 'seasoning' ? 'fresh' : 'raw';
    this.object = createIngredientModel(ingredientId);
    this.object.userData.foodItem = this;
    this.interactable = null;
    this.surface = null;   // 置いてある面（まな板なら surface.board が true）
    this.cut = null;       // 切った後：{ style, name, pieceCount, estCount, weights }
  }

  get name() { return this.ingredient.name; }
  get onBoard() { return !!this.surface?.board; }
}

/** 置いてある食材を「持つ」「切る」ための対象 */
class FoodInteractable extends Interactable {
  constructor(item, system) {
    const s = item.object.userData.size;
    const hit = hitBox(item.object, Math.max(s.x, 0.06) + 0.03, Math.max(s.y, 0.04) + 0.03, Math.max(s.z, 0.06) + 0.03, 0, (item.object.userData.bottom || 0) + s.y / 2, 0);
    super({ name: item.name, verb: '持つ', hitMeshes: [hit] });
    this.item = item;
    this.system = system;
    this.kind = 'food';
  }

  get prompt() {
    const sys = this.system;
    if (sys.tool && canCut(this.item)) return this.item.onBoard ? '切る' : '持つ（まな板に置くと切れます）';
    return sys.held ? '持つ（手がふさがっています）' : '持つ';
  }

  /** 包丁を持っていて、まな板の上の切れる食材なら true */
  get wantsCut() { return !!(this.system.tool && this.item.onBoard && canCut(this.item)); }

  interact(game) {
    if (this.wantsCut && game?.cutting) { game.cutting.request(this.item); return; }
    this.system.pickUp(this.item);
  }
}

/**
 * 食材と道具を「持つ・運ぶ・置く・戻す・捨てる」を管理する。
 * ・食材は1つ、道具（包丁）は1つ、同時に持てる（包丁＝右手、食材＝左手）
 * ・置ける場所はカウンター・アイランド・木の作業台・まな板・食器棚の天板
 */
export class ItemSystem {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.camera = game.camera;
    this.interaction = game.interaction;
    this.held = null;      // 手に持っている食材
    this.tool = null;      // 手に持っている道具（今は包丁のみ）
    this.placed = [];
    this.placedTools = [];
    this.onHeldChange = null;
    this.onToolChange = null;

    // 手元（カメラの右下）。包丁を持つと食材は左手へ
    this.hand = new THREE.Group();
    this.hand.position.set(0.2, -0.2, -0.42);
    this.camera.add(this.hand);
    this.toolHand = new THREE.Group();
    this.toolHand.position.set(0.21, -0.22, -0.5);
    this.camera.add(this.toolHand);
    this._handBaseX = 0.2;
    this._sway = 0;

    // 置ける面（見えない板）
    this.surfaceMeshes = [];
    this._surfaceMat = new THREE.MeshBasicMaterial({ visible: false });
    for (const s of game.kitchen.surfaces) this.addSurface(s);
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 2.6;
    this.aimSurface = null;      // 今狙っている置き場所
    this.aimPoint = new THREE.Vector3();

    // 置き場所の目印（薄い円）
    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.035, 0.05, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.85, depthWrite: false }),
    );
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.visible = false;
    this.marker.renderOrder = 5;
    this.scene.add(this.marker);

    this._setupFridgeAndTrash();

    // 包丁（まな板の右に寝かせて置く）
    this.knife = new Knife();
    const ks = game.kitchen.knifeSpot;
    if (ks) this._putTool(this.knife, ks.position.clone(), ks.yaw);
  }

  /** 置ける面を追加する */
  addSurface(s) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s.x1 - s.x0, s.z1 - s.z0), this._surfaceMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set((s.x0 + s.x1) / 2, s.y + 0.001, (s.z0 + s.z1) / 2);
    m.userData.surface = s;
    m.updateMatrixWorld();
    this.scene.add(m);
    this.surfaceMeshes.push(m);
  }

  // ---------------------------------------------------------------- 冷蔵庫・ゴミ箱
  _setupFridgeAndTrash() {
    const sys = this;
    const fridge = this.game.kitchen.fridge;
    const doors = fridge.doors;
    // 扉が開いたら食材一覧を出す
    doors[0].onToggle = (open) => {
      if (open && !sys.held) sys.game.openFridgePanel();
    };
    doors[1].onToggle = doors[0].onToggle;

    class FridgeInterior extends Interactable {
      get prompt() { return sys.held ? `${sys.held.name}を戻す` : '食材を選ぶ'; }
      get enabled() { return doors[0].isOpen; }
      set enabled(v) { /* 扉の状態で決まる */ }
      interact() {
        if (sys.held) sys.returnToFridge();
        else sys.game.openFridgePanel();
      }
    }
    this.fridgeInterior = new FridgeInterior({ name: '冷蔵庫', hitMeshes: [fridge.interiorHit] });
    this.interaction.add(this.fridgeInterior);

    const trash = this.interaction.interactables.find((i) => i.kind === 'trash');
    if (trash) {
      const desc = trash.description;
      Object.defineProperty(trash, 'prompt', { get: () => (sys.held ? `${sys.held.name}を捨てる` : '調べる') });
      trash.interact = (game) => {
        if (sys.held) sys.discard();
        else game.ui.toast(`ゴミ箱：${desc}`);
      };
    }
  }

  // ---------------------------------------------------------------- 食材
  /** 冷蔵庫から取り出す */
  takeFromFridge(id) {
    if (this.held) {
      const prev = this.held.name;
      this._disposeItem(this.held);
      this.held = null;
      this.game.ui.toast(`${prev}を冷蔵庫に戻して、${INGREDIENT_MAP[id].name}を取り出しました`);
    } else {
      this.game.ui.toast(`${INGREDIENT_MAP[id].name}を取り出しました。作業台やまな板に置けます`);
    }
    this._hold(new FoodItem(id));
  }

  returnToFridge() {
    if (!this.held) return;
    const name = this.held.name;
    this._disposeItem(this.held);
    this.held = null;
    this._notify();
    this.game.ui.toast(`${name}を冷蔵庫に戻しました`);
  }

  discard() {
    if (!this.held) return;
    const name = this.held.name;
    this._disposeItem(this.held);
    this.held = null;
    this._notify();
    this.game.ui.toast(`${name}を捨てました`);
  }

  pickUp(item) {
    if (this.held) {
      this.game.ui.toast('手がふさがっています。持っている食材を先に置いてください');
      return;
    }
    this.placed = this.placed.filter((p) => p !== item);
    if (item.interactable) {
      this.interaction.remove(item.interactable);
      item.interactable = null;
    }
    this._hold(item);
    this.game.pipeline.requestShadowUpdate();
  }

  /** 狙っている面に置く。置けたら true */
  placeHeld() {
    if (!this.held) return false;
    if (!this.aimSurface) {
      this.game.ui.toast('置きたい場所（作業台・まな板・カウンター）に狙いを合わせてください');
      return false;
    }
    const item = this.held;
    const s = this.aimSurface;
    const p = this._placePoint(item.object, s);
    this.hand.remove(item.object);
    item.object.scale.setScalar(1);
    item.object.position.copy(p);
    // プレイヤーの向きに合わせて自然に置く
    item.object.rotation.set(0, this.game.player.yaw + Math.PI, 0);
    item.object.traverse((c) => { if (c.isMesh) c.castShadow = true; });
    this.scene.add(item.object);
    item.surface = s;
    item.interactable = new FoodInteractable(item, this);
    this.interaction.add(item.interactable);
    this.placed.push(item);
    this.held = null;
    this._notify();
    this.game.pipeline.requestShadowUpdate();
    if (s.board && this.tool && canCut(item)) {
      this.game.ui.toast(this.game.input.touchMode ? `${item.name}を狙って「調理」で切れます` : `${item.name}をクリックすると切れます`, 2400);
    }
    return true;
  }

  /** 面の上で、はみ出さず他と重ならない置き位置 */
  _placePoint(object, s, from = this.aimPoint, ignore = null) {
    const size = object.userData.size;
    const hx = size.x / 2 + 0.01, hz = size.z / 2 + 0.01;
    const p = from.clone();
    if (s.x1 - s.x0 < hx * 2) p.x = (s.x0 + s.x1) / 2;
    else p.x = THREE.MathUtils.clamp(p.x, s.x0 + hx, s.x1 - hx);
    if (s.z1 - s.z0 < hz * 2) p.z = (s.z0 + s.z1) / 2;
    else p.z = THREE.MathUtils.clamp(p.z, s.z0 + hz, s.z1 - hz);
    this._nudgeAwayFromOthers(p, Math.max(hx, hz), ignore);
    // ずらした結果、面からはみ出さないようにもう一度収める
    p.x = THREE.MathUtils.clamp(p.x, Math.min(s.x0 + hx, (s.x0 + s.x1) / 2), Math.max(s.x1 - hx, (s.x0 + s.x1) / 2));
    p.z = THREE.MathUtils.clamp(p.z, Math.min(s.z0 + hz, (s.z0 + s.z1) / 2), Math.max(s.z1 - hz, (s.z0 + s.z1) / 2));
    p.y = s.y - (object.userData.bottom || 0);
    return p;
  }

  /** 他の物と重ならないよう少しずらす */
  _nudgeAwayFromOthers(p, r, ignore = null) {
    const others = [...this.placed.filter((o) => o !== ignore), ...this.placedTools];
    for (let iter = 0; iter < 6; iter++) {
      let moved = false;
      for (const o of others) {
        const os = o.object.userData.size;
        const or = Math.max(os.x, os.z) / 2;
        const dx = p.x - o.object.position.x, dz = p.z - o.object.position.z;
        const d = Math.hypot(dx, dz);
        const min = (r + or) * 0.85;
        if (d < min) {
          // ぴったり同じ位置なら x 方向へ、それ以外は離れる方向へ min の距離までずらす
          if (d > 1e-4) { p.x += dx * ((min - d) / d); p.z += dz * ((min - d) / d); }
          else p.x += min;
          moved = true;
        }
      }
      if (!moved) break;
    }
  }

  _hold(item) {
    this.held = item;
    item.surface = null;
    const o = item.object;
    o.removeFromParent();
    const size = o.userData.size;
    const maxDim = Math.max(size.x, size.y, size.z);
    const s = Math.min(1, 0.15 / maxDim);
    o.scale.setScalar(s);
    o.position.set(0, -(o.userData.bottom || 0) * s - size.y * s * 0.5, 0);
    o.rotation.set(0.35, -0.5, 0);
    o.traverse((c) => { c.castShadow = false; });
    this.hand.add(o);
    this._notify();
  }

  _disposeItem(item) {
    item.object.removeFromParent();
    if (item.interactable) this.interaction.remove(item.interactable);
  }

  _notify() {
    if (this.onHeldChange) this.onHeldChange(this.held);
  }

  /**
   * 食材の見た目を差し替える（切った後）。置いてある位置・向き・当たり判定を作り直す。
   */
  replaceObject(item, object) {
    const old = item.object;
    const pos = old.position.clone();
    const rotY = old.rotation.y;
    const s = item.surface;
    if (item.interactable) { this.interaction.remove(item.interactable); item.interactable = null; }
    old.removeFromParent();
    old.traverse((c) => { if (c.isMesh && c.geometry && !c.geometry.userData.shared) c.geometry.dispose(); });
    object.userData.foodItem = item;
    item.object = object;
    object.rotation.set(0, rotY, 0);
    object.position.copy(s ? this._placePoint(object, s, pos, item) : pos);
    this.scene.add(object);
    item.interactable = new FoodInteractable(item, this);
    this.interaction.add(item.interactable);
    this.game.pipeline.requestShadowUpdate();
  }

  // ---------------------------------------------------------------- 包丁
  pickUpTool(tool) {
    if (this.tool) { this.game.ui.toast('もう包丁を持っています'); return; }
    this.placedTools = this.placedTools.filter((t) => t !== tool);
    if (tool.interactable) { this.interaction.remove(tool.interactable); tool.interactable = null; }
    this._attachToolToHand(tool);
    this.tool = tool;
    this._handBaseX = -0.2;
    this._notifyTool();
    this.game.pipeline.requestShadowUpdate();
    if (!this._toldKnife) {
      this._toldKnife = true;
      this.game.ui.toast(this.game.input.touchMode ? 'まな板の上の食材を狙って「調理」で切れます' : 'まな板の上の食材をクリックすると切れます（C キーでも可）', 3600);
    }
  }

  /** 手元に包丁を戻す（持った時・切り終わった時） */
  _attachToolToHand(tool) {
    tool.object.removeFromParent();
    tool.holdPose();
    tool.object.position.set(0, 0, 0);
    tool.object.rotation.set(0.28, Math.PI / 2 + 0.18, 0.08);
    tool.object.scale.setScalar(0.72);
    tool.object.traverse((c) => { if (c.isMesh) c.castShadow = false; });
    this.toolHand.add(tool.object);
  }

  /** 持っている包丁を狙った面に置く */
  placeTool() {
    if (!this.tool) return false;
    if (!this.aimSurface) {
      this.game.ui.toast('包丁を置く場所（作業台・まな板）に狙いを合わせてください');
      return false;
    }
    const tool = this.tool;
    tool.layFlat();
    tool.object.scale.setScalar(1);
    const p = this._placePoint(tool.object, this.aimSurface);
    this._putTool(tool, p, this.game.player.yaw + Math.PI / 2);
    this.tool = null;
    this._handBaseX = 0.2;
    this._notifyTool();
    return true;
  }

  _putTool(tool, p, yaw) {
    tool.object.removeFromParent();
    tool.layFlat();
    tool.object.scale.setScalar(1);
    tool.object.position.copy(p);
    tool.object.rotation.set(0, yaw, 0);
    tool.object.traverse((c) => { if (c.isMesh) c.castShadow = true; });
    this.scene.add(tool.object);
    this.interaction.add(tool.createInteractable(this));
    this.placedTools.push(tool);
    this.game.pipeline?.requestShadowUpdate();
  }

  _notifyTool() {
    if (this.onToolChange) this.onToolChange(this.tool);
  }

  // ---------------------------------------------------------------- 毎フレーム
  update(dt, aimNdc, moving) {
    // 手元の揺れ
    this._sway += dt * (moving ? 7 : 1.5);
    const amp = moving ? 0.008 : 0.003;
    this.hand.position.set(this._handBaseX + Math.cos(this._sway * 0.5) * amp, -0.2 + Math.sin(this._sway) * amp, -0.42);
    this.toolHand.position.set(0.21 + Math.cos(this._sway * 0.5 + 1) * amp, -0.22 + Math.sin(this._sway + 1) * amp, -0.5);

    // 置き場所の判定（何か持っている時だけ）
    this.aimSurface = null;
    this.marker.visible = false;
    if (!this.held && !this.tool) return;
    this.raycaster.setFromCamera(aimNdc, this.camera);
    const hit = this.raycaster.intersectObjects(this.surfaceMeshes, false)[0];
    if (hit) {
      this.aimSurface = hit.object.userData.surface;
      this.aimPoint.copy(hit.point);
      this.marker.position.set(hit.point.x, this.aimSurface.y + 0.003, hit.point.z);
      this.marker.visible = true;
    }
  }
}
