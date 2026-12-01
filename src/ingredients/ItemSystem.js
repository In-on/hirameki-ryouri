import * as THREE from 'three';
import { INGREDIENT_MAP } from '../data/ingredients.js';
import { createIngredientModel } from './IngredientModels.js';
import { Interactable, hitBox } from '../interaction/Interactable.js';
import { Knife, KNIFE_SCALE } from '../cooking/Tools.js';
import { canCut } from '../cooking/CutProfiles.js';
import { sfx } from '../audio/Sfx.js';
import { applyCookLook, cookState } from '../cooking/Heating.js';
import { STATES } from '../data/ingredients.js';
import { Dish, plateModel } from '../cooking/Dish.js';
import { logStep, linkItems, mark } from '../cooking/Recipe.js';
import { amountLabel } from '../cooking/Taste.js';
import { piecesOf } from '../cooking/Pile.js';

let nextUid = 1;

/**
 * キッチンの中の「食材1つ分」。
 * 切ると object が「切った後のモデル」に差し替わり、cut に切り方が入る。
 * 第4段階以降の加熱で、state が変わっていく。
 */
export class FoodItem {
  /** object を渡すと、その形を使う（包丁で自由に切った切れなど） */
  constructor(ingredientId, object = null) {
    this.uid = nextUid++;
    this.ingredient = INGREDIENT_MAP[ingredientId];
    this.weight = this.ingredient.weight;
    this.state = this.ingredient.category === 'seasoning' ? 'fresh' : 'raw';
    this.object = object || createIngredientModel(ingredientId);
    this.object.userData.foodItem = this;
    this.interactable = null;
    this.surface = null;   // 置いてある面（まな板なら surface.board が true）
    this.cookware = null;  // 入っているフライパン・鍋（第4段階）
    this.cook = null;      // 加熱の記録（Heating.js）
    this.cut = null;       // 切った後：{ style, name, pieceCount, estCount, weights }
  }

  get name() { return this.cook?.rice ? 'ご飯' : this.ingredient.name; }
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
    if (this.item.cookware) return `取り出す（${STATES[this.item.state] ?? this.item.state}）`;
    if (sys.tool && canCut(this.item)) return this.item.onBoard ? '切る' : '持つ（まな板に置くと切れます）';
    return '持つ';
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
 * ・食材は何個でも持てる（最後に持った物が一番上。置く・戻す・捨てるは一番上から）
 * ・道具（包丁）は1つ。食材と同時に持てる（包丁＝右手、食材＝左手）
 * ・置ける場所はカウンター・アイランド・木の作業台・まな板・食器棚の天板
 */
export class ItemSystem {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.camera = game.camera;
    this.interaction = game.interaction;
    this.stack = [];       // 手に持っている食材（最後が一番上）
    this.tool = null;      // 手に持っている道具（今は包丁のみ）
    this.cwHeld = null;    // 手に持っているフライパン・鍋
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

    // お皿置き場（何枚でも取れる）
    this._setupPlates();

    // 包丁（まな板の右に寝かせて置く）
    this.knife = new Knife();
    const ks = game.kitchen.knifeSpot;
    if (ks) this._putTool(this.knife, ks.position.clone(), ks.yaw);
  }

  /** 手に持っている一番上の食材 */
  get held() { return this.stack[this.stack.length - 1] ?? null; }

  /** 一番上の食材を手から外す */
  _popHeld() {
    const item = this.stack.pop();
    if (item) item.object.removeFromParent();
    this._showHand();
    return item;
  }

  // ---------------------------------------------------------------- お皿（第6段階）
  _setupPlates() {
    const spot = this.game.kitchen.plateSpot;
    if (!spot) return;
    const stack = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const p = plateModel();
      p.position.y = i * 0.022;
      stack.add(p);
    }
    stack.position.copy(spot);
    stack.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
    this.scene.add(stack);
    const sys = this;
    class PlateStack extends Interactable {
      interact() { sys.takePlate(); }
    }
    this.plateStack = new PlateStack({ name: 'お皿', verb: '取る', hitMeshes: [hitBox(stack, 0.54, 0.12, 0.54, 0, 0.06, 0)] });
    this.interaction.add(this.plateStack);
  }

  takePlate() {
    this._hold(new Dish());
    sfx('take');
    this.game.ui.toast(this.game.input.touchMode ? 'お皿を持ってフライパン・鍋を狙い「持つ」で盛り付けます' : 'お皿を持ってフライパン・鍋をクリックすると盛り付けられます', 3000);
  }

  /** 盛り付ける量を聞いてから盛る（具ごとに 0〜100%） */
  plateFrom(dish, cw) {
    if (!cw.items.length) { this.game.ui.toast(`${cw.name}に盛り付ける物がありません`, 1600); return false; }
    const items = [...cw.items];
    this.game.portionUI.open(`${cw.name}から盛り付ける量`, items.map((it) => ({ name: `${it.name}${it.cut ? `（${it.cut.name}）` : ''}`, weight: it.weight, divisible: this.canSplit(it) })),
      (fr) => { if (fr) this._plateFrom(dish, cw, items, fr); });
    return true;
  }

  _plateFrom(dish, cw, items, fr) {
    // 実際に盛る具（一部だけなら分ける）
    const moving = [];
    items.forEach((it, i) => {
      const f = fr[i];
      if (!cw.items.includes(it) || f <= 0.001) return;
      if (f >= 0.999 || !this.canSplit(it)) { if (f >= 0.5 || !this.canSplit(it)) moving.push({ item: it, whole: true }); return; }
      const part = this.splitPortion(it, f);
      if (part) moving.push({ item: part, whole: false, from: it });
    });
    if (!moving.length) { this.game.ui.toast('盛る量が 0 です', 1400); return; }
    // たれ：取った具の重さの分だけ一緒にのる（鍋の汁は、具にからんだ分だけ）
    const totalW = cw.items.reduce((s, i) => s + i.weight, 0) + moving.filter((m) => !m.whole).reduce((s, m) => s + m.item.weight, 0);
    const takeW = moving.reduce((s, m) => s + m.item.weight, 0);
    const ratio = totalW ? takeW / totalW : 1;
    const share = (cw.liquid === 'water' ? cw.absorb * (totalW / (totalW + cw.liquidMl)) : 1) * ratio;
    for (const s of cw.seasonings) {
      if (s.id === 'oil' && cw.liquid !== 'water') continue; // ひいた油は鍋に残る（揚げ油の吸った分は具に入っている）
      dish.addSeasoning(s.id, s.g * share);
      s.g *= 1 - share;
    }
    cw.seasonings = cw.seasonings.filter((s) => s.g > 0.05);
    // レシピ：加熱の時間と仕上がり → 盛り付け
    const mins = Math.round(cw.time / 60);
    if (mins > 0) logStep(`${cw.name}で約${mins}分加熱する（${[...new Set(cw.items.map((i) => STATES[i.state] ?? i.state))].join('・')}）`, { cw });
    logStep(ratio < 0.98 ? `お皿に盛り付ける（約${Math.round(takeW)}g）` : 'お皿に盛り付ける', { items: [dish], cw });
    dish.sessions = dish.sessions || [];
    dish.sessions.push({ cw: cw.id, from: cw.sessionStart ?? 0, to: mark() });
    if (!cw.items.length || moving.every((m) => m.whole) && moving.length === cw.items.length) { cw.sessionStart = mark(); cw.time = 0; }
    cw._updateSauce?.();
    for (const m of moving) {
      const item = m.item;
      if (m.whole) { cw.removeItem(item); this._detach(item); }
      // フライパンを持ったまま盛る時は、手元用の大きさを元に戻す
      const cs = (m.from || item).object.userData.carryScale;
      if (cs) { item.object.scale.copy(cs); delete item.object.userData.carryScale; }
      item.object.removeFromParent();
      dish.addFood(item);
    }
    if (!this.held || this.held !== dish) this._refreshInteractable(dish);
    this._showHand();
    this._notify();
    sfx('placeBoard');
    this.game.pipeline.requestShadowUpdate();
    this.game.ui.toast(`${dish.name}を盛り付けました（約${dish.weight}g）。ダイニングテーブルに置くと採点されます`, 3200);
  }

  /** 置いてあるお皿に、持っている食材をのせる（切った具は量を選べる） */
  addToDish(dish) {
    const top = this.held;
    if (!top || top.isDish || top === dish) return;
    if (!this.canSplit(top)) { this._addToDish(dish, 1); return; }
    this.game.portionUI.open('お皿にのせる量', [{ name: `${top.name}${top.cut ? `（${top.cut.name}）` : ''}`, weight: top.weight, divisible: true }],
      (fr) => { if (fr && this.held === top) this._addToDish(dish, fr[0]); });
  }

  _addToDish(dish, f) {
    if (f <= 0.001) return;
    let item;
    if (f >= 0.999) item = this._popHeld();
    else { item = this.splitPortion(this.held, f); this._showHand(); }
    if (!item) return;
    item.object.scale.setScalar(1);
    if (item.cook) applyCookLook(item);
    dish.addFood(item);
    logStep(`${item.name}${item.cut ? `（${item.cut.name}）` : ''}${f < 0.999 ? `を約${item.weight}g` : ''}をお皿にのせる`, { items: [item, dish] });
    this._refreshInteractable(dish);
    this._notify();
    sfx('place');
    this.game.ui.toast(`${item.name}をお皿にのせました（約${item.weight}g・${dish.name}）`, 1800);
  }

  /** 一部だけ取り分けられるか（切った具が2切れ以上） */
  canSplit(item) {
    return !item.isDish && piecesOf(item).length >= 2;
  }

  /**
   * 切った具を割合 f だけ取り分けて、新しい食材にする（元の食材は残りになる）。
   * 形は複製して、切れを分け合う（InstancedMesh は後ろの切れを、Mesh の切れは後ろの物を渡す）
   */
  splitPortion(item, f) {
    const src = [];
    item.object.traverse((c) => src.push(c));
    // userData には循環する参照（食材・当たり判定）があるので、複製の間だけ外す
    const saved = src.map((c) => c.userData);
    src.forEach((c) => { c.userData = {}; });
    const copy = item.object.clone(true);
    src.forEach((c, i) => { c.userData = saved[i]; });
    const dst = [];
    copy.traverse((c) => dst.push(c));
    const hit = [];
    src.forEach((c, i) => {
      const ud = { ...c.userData };
      delete ud.foodItem;
      delete ud.stirT;
      if (ud.interactable) { hit.push(dst[i]); delete ud.interactable; }
      if (ud.inner) ud.inner = dst[src.indexOf(ud.inner)];
      dst[i].userData = ud;
      if (dst[i].isMesh && !c.userData.interactable) dst[i].material = Array.isArray(dst[i].material) ? dst[i].material.map((m) => m.clone()) : dst[i].material.clone();
    });
    hit.forEach((h) => h.removeFromParent());
    // 切れを分ける
    const holderOf = (o) => o.userData.inner || o;
    const meshesA = [], meshesB = [];
    src.forEach((c, i) => {
      const d = dst[i];
      if (c.isInstancedMesh) {
        const n = c.count, keep = Math.max(0, Math.min(n, Math.round(n * (1 - f))));
        const m = new THREE.Matrix4();
        for (let k = keep; k < n; k++) { c.getMatrixAt(k, m); d.setMatrixAt(k - keep, m); }
        d.count = n - keep;
        c.count = keep;
        c.instanceMatrix.needsUpdate = true;
        d.instanceMatrix.needsUpdate = true;
        c.computeBoundingSphere(); d.computeBoundingSphere();
      } else if (c.isMesh && !c.userData.interactable && item.cut && (c.parent === holderOf(item.object) || c.parent === item.object)) {
        meshesA.push(c); meshesB.push(d);
      }
    });
    if (meshesA.length > 1) {
      const keep = Math.max(1, Math.min(meshesA.length - 1, Math.round(meshesA.length * (1 - f))));
      meshesA.slice(keep).forEach((m) => m.removeFromParent());
      meshesB.slice(0, keep).forEach((m) => m.removeFromParent());
    }
    const part = new FoodItem(item.ingredient.id, copy);
    const w = Math.max(1, Math.round(item.weight * f));
    part.weight = w;
    item.weight = Math.max(1, item.weight - w);
    part.state = item.state;
    part.washed = item.washed;
    part.glaze = item.glaze;
    if (item.cook) {
      part.cook = JSON.parse(JSON.stringify(item.cook));
      part.cook.w0 = item.cook.w0 * f; part.cook.oil = (item.cook.oil || 0) * f;
      item.cook.w0 *= 1 - f; item.cook.oil = (item.cook.oil || 0) * (1 - f);
    }
    if (item.cut) {
      const pc = item.cut.pieceCount, ec = item.cut.estCount ?? pc;
      part.cut = { ...item.cut, pieceCount: Math.max(1, Math.round(pc * f)), estCount: Math.max(1, Math.round(ec * f)) };
      item.cut = { ...item.cut, pieceCount: Math.max(1, pc - part.cut.pieceCount), estCount: Math.max(1, ec - part.cut.estCount) };
    }
    linkItems(part, item);
    return part;
  }

  /** 置いてある物の当たり判定を作り直す（大きさが変わった時） */
  _refreshInteractable(item) {
    this._detach(item, false);
    item.interactable = new FoodInteractable(item, this);
    this.interaction.add(item.interactable);
    if (!this.placed.includes(item)) this.placed.push(item);
    this.game.pipeline.requestShadowUpdate();
  }

  /** 置いてある物を、当たり判定・一覧から外す */
  _detach(item, removeFromList = true) {
    if (item.interactable) {
      this.interaction.remove(item.interactable);
      for (const h of item.interactable.hitMeshes) h.removeFromParent();
      item.interactable = null;
    }
    if (removeFromList) this.placed = this.placed.filter((p) => p !== item);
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
    // 扉を開けただけでは一覧を出さない。中を調べると選べる（初回だけ案内）
    doors[0].onToggle = (open) => {
      if (open && !sys._toldFridge) {
        sys._toldFridge = true;
        sys.game.ui.toast(sys.game.input.touchMode ? '冷蔵庫の中に照準を合わせて「持つ」で食材を選べます' : '冷蔵庫の中をクリックすると食材を選べます', 3200);
      }
    };
    doors[1].onToggle = doors[0].onToggle;

    class FridgeInterior extends Interactable {
      get prompt() { return sys.held ? `調べる（食材を選ぶ／置く＝${sys.held.name}を戻す）` : '調べる（食材を選ぶ）'; }
      get enabled() { return doors[0].isOpen; }
      set enabled(v) { /* 扉の状態で決まる */ }
      interact() { sys.game.openFridgePanel(); }
    }
    this.fridgeInterior = new FridgeInterior({ name: '冷蔵庫の中', hitMeshes: [fridge.interiorHit] });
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
  /** 冷蔵庫から取り出す（何個でも持てる） */
  takeFromFridge(id) {
    const fi = new FoodItem(id);
    this._hold(fi);
    logStep(`冷蔵庫から${fi.name}（${fi.ingredient.unit}・${fi.weight}g）を取り出す`, { items: [fi] });
    const n = this.stack.length;
    this.game.ui.toast(n > 1 ? `${INGREDIENT_MAP[id].name}を取り出しました（手に${n}個）` : `${INGREDIENT_MAP[id].name}を取り出しました。作業台やまな板に置けます`, 2000);
    sfx('take');
  }

  returnToFridge() {
    if (!this.held) return;
    if (this.held.isDish) { this.game.ui.toast('お皿は冷蔵庫に戻せません。テーブルや作業台に置きましょう', 1800); return; }
    const item = this._popHeld();
    this._disposeItem(item);
    this._notify();
    this.game.ui.toast(`${item.name}を冷蔵庫に戻しました`);
    sfx('take');
  }

  discard() {
    if (!this.held) return;
    const item = this._popHeld();
    this._disposeItem(item);
    this._notify();
    this.game.ui.toast(`${item.name}を捨てました`);
    sfx('trash');
  }

  pickUp(item) {
    sfx('pick');
    if (item.cookware) { item.cookware.removeItem(item); item.cookware = null; }
    this.placed = this.placed.filter((p) => p !== item);
    if (item.interactable) {
      this.interaction.remove(item.interactable);
      for (const h of item.interactable.hitMeshes) h.removeFromParent(); // 古い当たり判定の箱を残さない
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
    const item = this._popHeld();
    const s = this.aimSurface;
    item.object.scale.setScalar(1);
    const p = this._placePoint(item.object, s);
    item.object.position.copy(p);
    // プレイヤーの向きに合わせて自然に置く
    item.object.rotation.set(0, this.game.player.yaw + Math.PI, 0);
    item.object.traverse((c) => { if (c.isMesh) c.castShadow = true; });
    this.scene.add(item.object);
    item.surface = s;
    item.interactable = new FoodInteractable(item, this);
    this.interaction.add(item.interactable);
    this.placed.push(item);
    if (item.cook) { item.state = cookState(item, false); applyCookLook(item); }
    this._notify();
    this.game.pipeline.requestShadowUpdate();
    sfx(s.board ? 'placeBoard' : 'place');
    if (s.judge && item.isDish && item.foods.length) {
      setTimeout(() => this.game.arrangeUI.ask(item), 350); // 採点の前に「盛り付けをしますか？」
    } else if (s.judge && !item.isDish) {
      this.game.ui.toast('採点は、お皿に盛り付けた料理を置くと始まります', 2000);
    }
    if (s.board && this.tool && canCut(item)) {
      this.game.ui.toast(this.game.input.touchMode
        ? '「調理」で包丁を構え、なぞって動かして「切る」。決まった切り方は「切り方」から'
        : `C で包丁を構えて好きな所を切れます。${item.name}をクリックすると決まった切り方（輪切りなど）`, 3200);
    }
    return true;
  }

  /** 持っている食材をフライパン・鍋に入れる */
  putIntoCookware(cw) {
    const top = this.held;
    if (!top) return false;
    if (top.isDish) { this.plateFrom(top, cw); return true; }
    if (top.ingredient.category === 'seasoning') {
      this.game.ui.toast('調味料を入れるのは第5段階で追加します', 1800);
      return false;
    }
    const item = this._popHeld();
    item.object.scale.setScalar(1);
    item.object.rotation.set(0, Math.random() * Math.PI * 2, 0);
    item.object.traverse((c) => { if (c.isMesh) c.castShadow = true; });
    cw.placeItem(item);
    logStep(`${item.name}${item.cut ? `（${item.cut.name}）` : ''}を${cw.name}に入れる`, { items: [item], cw });
    this.scene.add(item.object);
    item.surface = null;
    item.cookware = cw;
    if (item.cook) applyCookLook(item);
    item.interactable = new FoodInteractable(item, this);
    this.interaction.add(item.interactable);
    this.placed.push(item);
    this._notify();
    this.game.pipeline.requestShadowUpdate();
    sfx(cw.liquid === 'water' || cw.liquid === 'deepOil' ? 'take' : 'place');
    if (!this._toldHeat && cw.heat === 0) {
      this._toldHeat = true;
      this.game.ui.toast(`${cw.name}を狙って「${this.game.input.touchMode ? '調理' : 'クリック'}」すると火を付けられます`, 3000);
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
    item.surface = null;
    item.object.removeFromParent();
    item.object.traverse((c) => { c.castShadow = false; });
    this.stack.push(item);
    this._showHand();
    this._notify();
  }

  /** 手元の見た目：一番上の食材を大きめに、その下の2個を少し後ろに重ねて見せる */
  _showHand() {
    for (const it of this.stack) if (it.object.parent === this.hand) this.hand.remove(it.object);
    const shown = this.stack.slice(-3).reverse(); // [一番上, 2番目, 3番目]
    shown.forEach((it, i) => {
      const o = it.object;
      const size = o.userData.size;
      const maxDim = Math.max(size.x, size.y, size.z);
      // 手元で見やすい大きさ（実物より大きめに見える。置くと実寸に戻る）
      const s = Math.min(2.2, 0.21 / maxDim) * (i === 0 ? 1 : 0.8);
      o.scale.setScalar(s);
      o.position.set(i * 0.05, -(o.userData.bottom || 0) * s - size.y * s * 0.5 - i * 0.035, -i * 0.06);
      o.rotation.set(0.35, -0.5 + i * 0.4, 0);
      this.hand.add(o);
    });
  }

  _disposeItem(item) {
    item.object.removeFromParent();
    if (item.interactable) this.interaction.remove(item.interactable);
  }

  _notify() {
    if (this.onHeldChange) this.onHeldChange(this.held, this.stack.length);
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

  /**
   * 1つの食材を、いくつかの別々の食材に分ける（包丁で自由に切った時）。
   * parts = [{ object（ワールド座標に置いた形）, weight }]
   */
  splitItem(item, parts) {
    if (item.interactable) {
      this.interaction.remove(item.interactable);
      for (const h of item.interactable.hitMeshes) h.removeFromParent();
      item.interactable = null;
    }
    item.object.removeFromParent();
    this.placed = this.placed.filter((p) => p !== item);
    const made = [];
    for (const { object, weight } of parts) {
      const fi = new FoodItem(item.ingredient.id, object);
      fi.weight = weight;
      fi.state = item.state;
      fi.surface = item.surface;
      fi.cook = item.cook ? { ...item.cook, w0: Math.round((item.cook.w0 * weight) / Math.max(1, item.weight)) } : null;
      const s = object.userData.size;
      fi.cut = {
        style: 'free', name: '手切り', pieceCount: 1, estCount: 1, weights: [weight],
        pieceSize: Math.max(0.003, Math.min(s.x, s.y, s.z) / (object.userData.scale || 1)),
      };
      this.scene.add(object);
      fi.interactable = new FoodInteractable(fi, this);
      this.interaction.add(fi.interactable);
      this.placed.push(fi);
      linkItems(fi, item);
      made.push(fi);
    }
    this.game.pipeline.requestShadowUpdate();
    logStep(`${item.name}を包丁で好きな所で切る（${made.map((m) => `${m.weight}g`).join('と')}）`, { items: made });
    return made;
  }

  /**
   * 包丁で自由に切った後の形に差し替える。切れは別々の形のまま1つの食材にまとめるので、
   * 「持つ」で全部まとめて持てる（フライパンにもまとめて入る）
   */
  replaceFreeCut(item, object, thickness) {
    this._detach(item, false);
    item.object.removeFromParent();
    object.userData.foodItem = item;
    item.object = object;
    const prev = item.cut?.style === 'free' ? item.cut.pieceCount : 1;
    item.cut = {
      style: 'free', name: '手切り', pieceCount: prev + 1, estCount: prev + 1, weights: [item.weight],
      pieceSize: Math.max(0.003, Math.min(item.cut?.style === 'free' ? item.cut.pieceSize : 1, thickness)),
    };
    this.scene.add(object);
    if (item.cook) applyCookLook(item);
    item.interactable = new FoodInteractable(item, this);
    this.interaction.add(item.interactable);
    if (!this.placed.includes(item)) this.placed.push(item);
    logStep(`${item.name}を包丁で切る（${item.cut.pieceCount}切れ）`, { items: [item], merge: `free-${item.uid}`, count: () => `${item.name}を包丁で切る（${item.cut.pieceCount}切れ）` });
    this.game.pipeline.requestShadowUpdate();
  }

  // ---------------------------------------------------------------- フライパン・鍋を持つ
  pickUpCookware(cw) {
    if (this.tool) { this.game.ui.toast('包丁を置いてから、フライパンや鍋を持ってください', 2000); return false; }
    if (this.cwHeld) { this.game.ui.toast(`もう${this.cwHeld.name}を持っています`, 1600); return false; }
    cw.pickUp(this.toolHand);
    this.cwHeld = cw;
    sfx('pick');
    this.game.ui.toast(cw.kind === 'pan'
      ? `${cw.name}を持ちました。コンロの前で「調理」（PC は C）を押すと、ふって炒められます`
      : `${cw.name}を持ちました。IHコンロの口を狙って置くと、また火にかけられます`, 2800);
    this._notifyTool();
    this.game.pipeline.requestShadowUpdate();
    return true;
  }

  /** 持っているフライパン・鍋を、狙っている場所に置く。IH の上なら近い口にのせる */
  placeCookware() {
    const cw = this.cwHeld;
    if (!cw) return false;
    const s = this.aimSurface;
    if (!s) { this.game.ui.toast('置く場所（作業台・IHコンロ）に狙いを合わせてください', 1800); return false; }
    const burners = this.game.kitchen.burners || [];
    const others = (this.game.cookware || []).filter((o) => o !== cw);
    // 近い空いた口
    let best = -1, bestD = 0.34;
    burners.forEach((b, i) => {
      if (others.some((o) => o.burner === i)) return;
      const d = Math.hypot(b.x - this.aimPoint.x, b.z - this.aimPoint.z);
      if (Math.abs(b.y - s.y) < 0.05 && d < bestD) { bestD = d; best = i; }
    });
    // フライパンは持ち手が自分の方（手前）に来る向きで置く
    const yaw = cw.kind === 'pan' ? this.game.player.yaw - Math.PI / 2 : cw.homeYaw;
    if (best >= 0) {
      cw.putDown(burners[best].clone(), yaw, best);
    } else {
      // コンロの外：他の物とぶつからないよう、面の中に収める
      const R = (cw.kind === 'pan' ? 0.26 : 0.24);
      const p = this.aimPoint.clone();
      p.x = s.x1 - s.x0 < R * 2 ? (s.x0 + s.x1) / 2 : THREE.MathUtils.clamp(p.x, s.x0 + R, s.x1 - R);
      p.z = s.z1 - s.z0 < R * 2 ? (s.z0 + s.z1) / 2 : THREE.MathUtils.clamp(p.z, s.z0 + R, s.z1 - R);
      p.y = s.y;
      for (const o of others) {
        if (o.carried) continue;
        const d = Math.hypot(o.object.position.x - p.x, o.object.position.z - p.z);
        if (d < 0.5) { this.game.ui.toast(`${o.name}とぶつかります。少し離して置いてください`, 1800); return false; }
      }
      cw.putDown(p, yaw, null);
    }
    this.cwHeld = null;
    sfx('place');
    if (best < 0) this.game.ui.toast(`${cw.name}を置きました（火を付けるときは IHコンロの上へ）`, 1800);
    this._notifyTool();
    return true;
  }

  // ---------------------------------------------------------------- 包丁
  pickUpTool(tool) {
    if (this.tool) { this.game.ui.toast('もう包丁を持っています'); return; }
    if (this.cwHeld) { this.game.ui.toast(`${this.cwHeld.name}を置いてから、包丁を持ってください`, 2000); return; }
    this.placedTools = this.placedTools.filter((t) => t !== tool);
    if (tool.interactable) { this.interaction.remove(tool.interactable); tool.interactable = null; }
    this._attachToolToHand(tool);
    this.tool = tool;
    sfx('knife');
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
    tool.object.scale.setScalar(0.72 / KNIFE_SCALE); // 手元では今までと同じ大きさに見せる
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
    sfx('placeBoard');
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

    // 冷蔵庫の中身は扉が開いている時だけ表示
    const fr = this.game.kitchen.fridge;
    const open = fr.doors.some((d) => d.angle > 0.01);
    if (fr.showContents && open !== fr.contentsVisible()) fr.showContents(open);

    // 置き場所の判定（何か持っている時だけ）
    this.aimSurface = null;
    this.marker.visible = false;
    if (!this.held && !this.tool && !this.cwHeld) return;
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
