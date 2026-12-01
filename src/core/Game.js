import * as THREE from 'three';
import { RenderPipeline } from '../render/RenderPipeline.js';
import { createTextureLibrary } from '../materials/textures.js';
import { createMaterials } from '../materials/Materials.js';
import { buildKitchen } from '../world/Kitchen.js';
import { createLighting } from '../world/Lighting.js';
import { buildCityscape } from '../world/Cityscape.js';
import { PlayerController } from '../player/PlayerController.js';
import { Input } from '../input/Input.js';
import { InteractionSystem } from '../interaction/InteractionSystem.js';
import { UI } from '../ui/UI.js';
import { IngredientUI } from '../ui/IngredientUI.js';
import { ItemSystem } from '../ingredients/ItemSystem.js';
import { resolveQuality, isTouchDevice } from './Quality.js';
import { CutUI } from '../ui/CutUI.js';
import { CookwareUI } from '../ui/CookwareUI.js';
import { createCookware } from '../cooking/Cookware.js';
import { KnifeMode } from '../cooking/KnifeMode.js';
import { SeasonUI } from '../ui/SeasonUI.js';
import { DishUI } from '../ui/DishUI.js';
import { BookUI } from '../ui/BookUI.js';
import { Sink } from '../cooking/Sink.js';
import { preloadIngredientModels } from '../ingredients/IngredientModels.js';
import { Music } from '../audio/Music.js';
import { sfx, setVolumes, audioContext } from '../audio/Sfx.js';
import { HingedDoor } from '../interaction/Interactable.js';
import { createNoren } from '../world/props/Noren.js';
import { RiceCooker } from '../cooking/RiceCooker.js';
import { ArrangeUI } from '../ui/ArrangeUI.js';
import { PortionUI } from '../ui/PortionUI.js';
import { buildStore } from '../world/Store.js';
import { setRoundSegments } from '../world/Batcher.js';
import { Cutting } from '../cooking/Cutting.js';
import { canCut } from '../cooking/CutProfiles.js';

// 次のフレームまで待つ（裏のタブでは描画が止まるので、タイマーでも進める）
const nextFrame = () => new Promise((r) => {
  let done = false;
  const go = () => { if (!done) { done = true; r(); } };
  requestAnimationFrame(go);
  setTimeout(go, 60);
});

/**
 * ゲーム全体のまとめ役。
 * 読み込み → キッチン構築 → 照明 → 反射の焼き込み → 開始 → 毎フレーム更新。
 */
export class Game {
  constructor() {
    this.ui = new UI();
    this.quality = resolveQuality(this.ui.settings.quality);
    this.canvas = document.getElementById('scene');
    this.timer = new THREE.Timer();
    this.started = false;
  }

  async init() {
    const ui = this.ui;
    ui.setProgress(0.02, '描画エンジンを起動しています…');
    await nextFrame();

    this.pipeline = new RenderPipeline(this.canvas, this.quality);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0a09);
    this.camera = new THREE.PerspectiveCamera(65, 1, 0.05, 420);
    this.scene.add(this.camera);

    // ---- 質感（テクスチャ）の生成：全体の 0〜60% ----
    const tex = await createTextureLibrary(this.quality, (r, label) => ui.setProgress(0.05 + r * 0.55, label));
    const materials = createMaterials(tex, this.quality);

    // ---- Blender で作った食材モデルの読み込み ----
    ui.setProgress(0.6, '食材を準備しています…');
    await preloadIngredientModels((r) => ui.setProgress(0.6 + r * 0.04, '食材を準備しています…'));

    // ---- キッチンの組み立て ----
    ui.setProgress(0.65, 'キッチンを組み立てています…');
    await nextFrame();
    setRoundSegments(this.quality.roundSegments ?? 2);
    this.kitchen = buildKitchen(materials);
    this.scene.add(this.kitchen.root);
    buildCityscape(this.scene, { windowX: -3.6, quality: this.quality });

    ui.setProgress(0.78, '照明を設置しています…');
    await nextFrame();
    this.lighting = createLighting(this.scene, this.kitchen.lightSpec, this.quality);

    // ---- プレイヤー・入力 ----
    this.player = new PlayerController(this.camera, this.kitchen.colliders, this.kitchen.spawn);
    this.player.sensitivityScale = ui.settings.sensitivity;
    this.input = new Input({
      canvas: this.canvas,
      joystickZone: document.getElementById('joystick-zone'),
      joystickBase: document.getElementById('joystick-base'),
      joystickKnob: document.getElementById('joystick-knob'),
      lookZone: document.getElementById('look-zone'),
      actionButtons: document.querySelectorAll('#action-buttons .act'),
      runButton: document.getElementById('btn-run'),
    });
    this.input.onTouchModeChange = (on) => ui.setTouchMode(on);
    this.interaction = new InteractionSystem(this.camera, this.kitchen.interactables);

    // ---- 食材（第2段階）：冷蔵庫の一覧から取り出し、持ち運んで置く ----
    this.items = new ItemSystem(this);
    this.ingredientUI = new IngredientUI({
      onTake: (id) => this.items.takeFromFridge(id),
      onClose: () => {},
    });
    this.items.onHeldChange = (item, count) => this.ingredientUI.setHeld(item, count);

    // ---- 切る（第3段階）：包丁・まな板・切り方 ----
    this.cutUI = new CutUI();
    this.cutting = new Cutting(this, this.cutUI);
    const toolChip = document.getElementById('tool-chip');
    this.items.onToolChange = (tool) => { toolChip.hidden = !tool; };
    this.cookBtn = document.querySelector('.act[data-action="cook"]');

    // ---- 加熱（第4段階）：IH の上のフライパン・鍋 ----
    this.cookware = createCookware(this);
    // ---- ダイニングへの通り道の暖簾 ----
    // ---- 炊飯器（水道の近く）----
    const rcs = this.kitchen.riceCookerSpot;
    if (rcs) this.riceCooker = new RiceCooker(this, rcs.position, rcs.yaw);
    const nr = this.kitchen.noren;
    if (nr) this.noren = createNoren(this.scene, nr.x, nr.y, nr.z, nr.width, 0.55);
    this.cookwareUI = new CookwareUI(this);
    // ---- 包丁モード：包丁を持って「調理」→ 空中で包丁を動かして好きな所を切る ----
    this.knifeMode = new KnifeMode(this);
    // ---- 味付け（第5段階）：調味料の分量を決めて入れる ----
    this.seasonUI = new SeasonUI(this);
    // ---- 盛り付け・完成料理・審査（第6段階） ----
    this.dishUI = new DishUI(this);
    this.arrangeUI = new ArrangeUI(this); // 採点の前の盛り付け
    this.portionUI = new PortionUI(this); // 盛る量を選ぶ
    // ---- おかいもの：冷蔵庫の横のドアから、コンビニ（別の3D空間）へ ----
    this.location = 'kitchen';
    this.shopBtn = document.getElementById('btn-shop');
    this.shopBtn.addEventListener('click', () => { if (this.location === 'kitchen') this.goShopping(); else this.backToKitchen(); });
    // ---- 水道（第7段階） ----
    const sk = this.kitchen.sink;
    if (sk?.spout) {
      this.sink = new Sink(this, sk.spout, sk.bottom, sk.hit);
      this.interaction.add(this.sink.interactable);
    }
    // ---- 料理図鑑（第7段階） ----
    this.bookUI = new BookUI(this);
    document.getElementById('btn-book').addEventListener('click', () => { if (this.started) this.bookUI.open(); });
    // ---- 料理リセット（右上のボタン → 確認してから） ----
    const rc = document.getElementById('reset-confirm');
    document.getElementById('btn-reset').addEventListener('click', () => { if (this.started) { this.input.keys.clear(); rc.hidden = false; } });
    document.getElementById('reset-no').addEventListener('click', () => { rc.hidden = true; });
    rc.addEventListener('pointerdown', (e) => { if (e.target === rc) rc.hidden = true; });
    document.getElementById('reset-yes').addEventListener('click', () => { rc.hidden = true; this.resetCooking(); });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyB' && this.started && !this.modalOpen && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) this.bookUI.open();
    });

    // ---- 描画の準備・反射の焼き込み ----
    ui.setProgress(0.86, '光の反射を計算しています…');
    await nextFrame();
    this.pipeline.setup(this.scene, this.camera);
    this._onResize();
    this.pipeline.requestShadowUpdate();
    this.pipeline.renderer.render(this.scene, this.camera); // 影マップを作る
    this._bakeEnvironment();

    ui.setProgress(0.95, 'シェーダーを準備しています…');
    await nextFrame();
    try {
      // 裏のタブでは終わらないことがあるので最大3秒で先へ進む
      if (this.pipeline.renderer.compileAsync) {
        await Promise.race([this.pipeline.renderer.compileAsync(this.scene, this.camera), new Promise((r) => setTimeout(r, 3000))]);
      }
    } catch { /* 非対応環境では初回描画時にコンパイルされる */ }
    this.pipeline.render(0);

    ui.setProgress(1, '');
    const touch = isTouchDevice();
    this.input.setTouchMode(touch);
    ui.setTouchMode(touch);
    ui.showStart(touch);

    window.addEventListener('resize', () => this._onResize());
    window.addEventListener('orientationchange', () => setTimeout(() => this._onResize(), 200));
    ui.onSettingsApply = (s) => {
      this.player.sensitivityScale = s.sensitivity;
      setVolumes({ music: s.music, sfx: s.sfx });
    };
    ui.onVolume = (v) => setVolumes(v);
    ui.onMusicPreset = (id) => this.music?.setPreset(id);
    ui.onLandscape = () => this.goLandscape();
    HingedDoor.onSound = (open) => sfx(open ? 'doorOpen' : 'doorClose');
    // 画面のボタンを押した時の小さな音
    document.addEventListener('click', (e) => {
      if (this.started && e.target.closest('button')) sfx('click');
    });

    ui.el.startButton.addEventListener('click', () => this.start());

    this.pipeline.renderer.setAnimationLoop(() => this._frame());
  }

  start() {
    if (this.started) return;
    this.started = true;
    // 音（ボタンを押した瞬間なのでブラウザが音を許可する）
    setVolumes({ music: this.ui.settings.music, sfx: this.ui.settings.sfx });
    audioContext();
    this.music = new Music(this.ui.settings.bgm);
    this.music.start();
    this.input.enabled = true;
    // スマホ：全画面にして横向きに固定（ボタンを押した瞬間しかブラウザが許可しない）
    if (this.input.touchMode) this.goLandscape();
    this.ui.hideLoading();
    this.ui.toast(this.input.touchMode ? '冷蔵庫に狙いを合わせて「持つ」で開け、食材を取り出してみましょう' : '冷蔵庫をクリックして開け、食材を取り出してみましょう', 4000);
  }

  /**
   * スマホを横向き・全画面にする。
   * Android の Chrome などは全画面にした後なら向きを固定できる。
   * iPhone の Safari は向きの固定に対応していないので、横向きにするよう案内を出す。
   */
  async goLandscape() {
    const el = document.documentElement;
    try {
      if (!document.fullscreenElement) {
        if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      }
    } catch { /* 全画面にできない端末もある */ }
    try {
      if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape');
    } catch { /* 向きを固定できない端末（iPhone など）は案内で対応 */ }
    setTimeout(() => this._onResize(), 300);
  }

  /**
   * キッチン自体をキューブマップに写して環境光・反射として使う（一度だけ）。
   * 金属や大理石に周囲の照明が映り込み、間接光のような柔らかさも出る。
   */
  _bakeEnvironment() {
    const r = this.pipeline.renderer;
    const pmrem = new THREE.PMREMGenerator(r);
    const pos = new THREE.Vector3(0, 1.5, 0.2);
    let env = pmrem.fromScene(this.scene, 0.02, 0.05, 20, { size: this.quality.envSize, position: pos });
    this.scene.environment = env.texture;
    this.scene.environmentIntensity = 0.55;
    // 2回目：1回目の反射を含めて撮り直す（簡易的な2回反射）
    const env2 = pmrem.fromScene(this.scene, 0.02, 0.05, 20, { size: this.quality.envSize, position: pos });
    this.scene.environment = env2.texture;
    env.dispose();
    pmrem.dispose();
  }

  _onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    const aspect = w / h;
    this.camera.aspect = aspect;
    // 横画面：横の視野角 92° を基準にする（PC と同じ見え方）
    // 縦画面：横を基準にすると縦の視野が 100° 近くまで広がり、天井と床ばかり見えて
    //         「視点が低い」ように見えるので、縦の視野角を 72° までにする
    const hFov = 92;
    const vFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(hFov) / 2) / aspect));
    this.camera.fov = aspect >= 1 ? THREE.MathUtils.clamp(vFov, 50, 80) : 72;
    this.camera.updateProjectionMatrix();
    this.pipeline.resize(w, h);
    this.ui.updateOrientationHint();
  }

  /** 料理をリセット：食材・お皿・鍋の中身を片付け、包丁・フライパン・鍋を元の場所へ（図鑑は残す） */
  resetCooking() {
    this.knifeMode?.exit();
    this.cookwareUI?.close();
    this.seasonUI?.close();
    this.dishUI?.close();
    this.cutUI?.close();
    this.ingredientUI?.close();
    if (this.ingredientUI) this.ingredientUI.infoPanel.hidden = true;
    const items = this.items;
    // 手に持っている物
    while (items.stack.length) { const it = items._popHeld(); items._disposeItem(it); }
    // 置いてある物（食材・お皿）
    for (const it of [...items.placed]) { items._detach(it); it.object.removeFromParent(); }
    items.placed = [];
    // フライパン・鍋
    for (const cw of this.cookware || []) cw.reset();
    this.riceCooker?.reset();
    // 包丁を元の場所へ
    const ks = this.kitchen.knifeSpot;
    if (items.tool) { items.tool = null; items._handBaseX = 0.2; items._notifyTool(); }
    const k = items.knife;
    if (k.interactable) items._detach(k, false);
    items.placedTools = items.placedTools.filter((t) => t !== k);
    if (ks) items._putTool(k, ks.position.clone(), ks.yaw);
    if (this.sink?.on) this.sink.toggle(false);
    items._notify();
    this.pipeline.requestShadowUpdate();
    sfx('trash');
    this.ui.toast('料理をリセットしました（料理図鑑はそのままです）', 2400);
  }

  // ---------------------------------------------------------------- おかいもの
  /** ドアの近くに来たら「おかいもの」／「キッチンにもどる」ボタンを出す */
  _updateShopButton() {
    const p = this.player.position;
    const door = this.location === 'kitchen' ? this.kitchen.shopDoor : this.store?.exitDoor;
    const near = !!door && Math.hypot(p.x - door.x, p.z - door.z) < 1.5 && !this._moving;
    if (near === !this.shopBtn.hidden) return;
    this.shopBtn.hidden = !near;
    if (near) {
      const back = this.location === 'store';
      this.shopBtn.classList.toggle('back', back);
      this.shopBtn.querySelector('span').textContent = back ? 'キッチンにもどる' : 'おかいもの';
    }
  }

  async _fadeMove(fn) {
    if (this._moving) return;
    this._moving = true;
    this.shopBtn.hidden = true;
    this.input.keys.clear();
    const fade = document.getElementById('fade');
    fade.classList.add('on');
    sfx('doorOpen');
    await new Promise((r) => setTimeout(r, 380));
    try { await fn(); } finally {
      this._frame();
      setTimeout(() => { fade.classList.remove('on'); sfx('doorClose'); this._moving = false; }, 120);
    }
  }

  /** コンビニへ（初めての時に組み立てる） */
  goShopping() {
    this._fadeMove(async () => {
      if (!this.store) {
        this.ui.toast('コンビニへ向かっています…', 1500);
        await nextFrame();
        this.store = buildStore(this.quality);
      }
      const st = this.store;
      this._kitchenColliders = this.player.colliders;
      st.scene.add(this.camera);          // 手に持っている物もいっしょに
      this.pipeline.setScene(st.scene);
      if (!st.baked) {
        // お店の中を写して、つやのある床・金属の映り込みに使う（一度だけ）
        const pmrem = new THREE.PMREMGenerator(this.pipeline.renderer);
        st.scene.environment = pmrem.fromScene(st.scene, 0.02, 0.1, 30, { size: this.quality.envSize, position: new THREE.Vector3(0, 1.5, 0) }).texture;
        st.scene.environmentIntensity = 0.45;
        pmrem.dispose();
        st.baked = true;
      }
      this.player.colliders = st.colliders;
      this.player.position.copy(st.spawn.position);
      this.player.yaw = st.spawn.yaw;
      this.player.pitch = -0.05;
      this.location = 'store';
      this.items.marker.visible = false;
      this.interaction.current = null;
      this.ui.toast('コンビニに来ました！（お買い物の機能はこれから。奥のドアでキッチンにもどれます）', 3200);
    });
  }

  /** キッチンへもどる（冷蔵庫の横のドアの前に出る） */
  backToKitchen() {
    this._fadeMove(async () => {
      this.scene.add(this.camera);
      this.pipeline.setScene(this.scene);
      this.player.colliders = this._kitchenColliders || this.kitchen.colliders;
      const d = this.kitchen.shopDoor;
      this.player.position.set(d.x, 0, d.z - 0.75);
      this.player.yaw = 0;   // 部屋の中（-z）を向く
      this.player.pitch = -0.05;
      this.location = 'kitchen';
      this.pipeline.requestShadowUpdate();
      this.ui.toast('キッチンにもどりました', 1600);
    });
  }

  /** 冷蔵庫・詳細・設定などの画面を開いている間はゲーム操作を止める */
  get modalOpen() {
    return this.ui.settingsOpen || (this.ingredientUI && this.ingredientUI.isOpen)
      || (this.cutUI && this.cutUI.isOpen) || (this.cutting && this.cutting.busy)
      || (this.cookwareUI && this.cookwareUI.isOpen) || (this.knifeMode && this.knifeMode.active)
      || (this.seasonUI && this.seasonUI.isOpen) || (this.dishUI && this.dishUI.isOpen) || (this.bookUI && this.bookUI.isOpen)
      || !document.getElementById('reset-confirm').hidden
      || (this.arrangeUI && (this.arrangeUI.isOpen || this.arrangeUI.asking))
      || (this.portionUI && this.portionUI.isOpen);
  }

  openFridgePanel() {
    this.input.keys.clear();
    this.ingredientUI.open();
  }

  _frame() {
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 0.05);
    if (this.started && !this.modalOpen) {
      this.input.update();
      this.player.update(dt, this.input);
      const aim = this.input.aim;
      const pcAim = !this.input.touchMode && aim.active;
      if (pcAim) this.interaction.aim.set(aim.x, aim.y);
      else this.interaction.aim.set(0, 0);
      if (this.location === 'kitchen' && this.interaction.update(dt)) this.pipeline.requestShadowUpdate();
      const moving = Math.hypot(this.input.move.x, this.input.move.y) > 0.1;
      this.items.update(dt, this.interaction.aim, moving);
      if (this.location === 'store') {
        // コンビニの中：見て歩くだけ（買い物はまだできない）
        this.ui.setTarget(null, this.input.touchMode);
        this.items.marker.visible = false;
        for (const a of this.input.consumeActions()) if (a === 'use' || a === 'grab') this.ui.toast('お買い物はまだできません。奥のドアからキッチンにもどれます', 2000);
      } else {
        this.ui.setTarget(this._currentPrompt(), this.input.touchMode, pcAim ? aim : null);
        for (const a of this.input.consumeActions()) this._handleAction(a);
      }
      this._updateShopButton();
    } else if (this.started) {
      this.input.consumeActions();
      this.input.consumeLook();
      if (this.cutting.busy || this.knifeMode?.active) {
        this.ui.setTarget(null, this.input.touchMode);
        this.items.marker.visible = false;
      }
    }
    if (this.cutting) this.cutting.update(dt);
    if (this.knifeMode) this.knifeMode.update(dt);
    if (this.dishUI) this.dishUI.update(dt);
    if (this.arrangeUI) this.arrangeUI.update(dt);
    if (this.sink) this.sink.update(dt);
    if (this.noren) this.noren.update(dt, this.player.position);
    if (this.riceCooker && this.started) this.riceCooker.update(dt);
    // 加熱は画面を開いている間も進む（時間は止まらない）
    if (this.started && this.cookware) {
      let moved = false;
      for (const cw of this.cookware) { cw.update(dt); if (cw.items.length && cw.temp > 40) moved = true; }
      // 加熱中の縮みは少しずつなので、影の描き直しは 0.4 秒に1回で十分（毎フレームだと重い）
      this._cookShadowT = (this._cookShadowT || 0) + dt;
      if (moved && this._cookShadowT > 0.4) { this._cookShadowT = 0; this.pipeline.requestShadowUpdate(); }
      this.cookwareUI.update(dt);
    }
    this.pipeline.render(dt);
    if (this.pipeline.fps) this.ui.setFps(this.pipeline.fps, this.pipeline.pixelRatio);
  }

  /** 画面に出す「〇〇を△△」の案内 */
  /** 狙っているフライパン・鍋（中の食材を狙っている時もその器具） */
  _targetCookware(cur) {
    if (!cur) return null;
    if (cur.kind === 'cookware') return cur.cw;
    if (cur.kind === 'food' && cur.item.cookware) return cur.item.cookware;
    return null;
  }

  _currentPrompt() {
    const cur = this.interaction.current;
    const items = this.items;
    const surfaceOk = !cur || cur.kind === 'food' || cur.kind === 'surface';
    const cw = this._targetCookware(cur);
    let p = cur;
    const dishT = cur && cur.kind === 'food' && cur.item.isDish ? cur.item : null;
    if (items.cwHeld) {
      const h = items.cwHeld;
      const tossHint = h.kind === 'pan' && h.items.length ? (this.input.touchMode ? '・「調理」でふる' : '・C でふる') : '';
      p = dishT ? { name: h.name, prompt: 'お皿に盛り付ける' } : items.aimSurface ? { name: h.name, prompt: `置く${tossHint}` } : { name: h.name, prompt: tossHint ? tossHint.slice(1) : '置く場所を狙ってください' };
    } else if (items.held && cw) {
      const h = items.held;
      p = h.isDish ? { name: '料理', prompt: `${cw.name}から盛り付ける` }
        : { name: h.name, prompt: h.ingredient.category === 'seasoning' ? `${cw.name}に入れる（分量を決める）` : `${cw.name}に入れる` };
    } else if (items.held && dishT && !items.held.isDish) {
      p = { name: items.held.name, prompt: items.held.ingredient.category === 'seasoning' ? '料理にかける（分量を決める）' : 'お皿にのせる' };
    }
    else if (cur && cur.kind === 'food' && cur.wantsCut) p = cur;
    else if (items.held && items.aimSurface && surfaceOk) p = { name: items.held.name, prompt: `${items.aimSurface.name}に置く` };
    else if (cur && cur.kind !== 'surface') p = cur;
    else if (items.tool && items.aimSurface && surfaceOk) p = { name: '包丁', prompt: `${items.aimSurface.name}に置く` };
    // スマホの「調理」ボタンを光らせる（切れる時）
    if (this.cookBtn) this.cookBtn.classList.toggle('ready', !!((cur && cur.kind === 'food' && cur.wantsCut) || cw));
    return p;
  }

  /**
   * 操作の割り当て
   *  use     … PC のクリック / E：開ける・持つ・置く（状況に応じて）
   *  grab    … スマホ「持つ」/ F
   *  place   … スマホ「置く」/ 右クリック / Q
   *  inspect … スマホ「調べる」/ R：詳しく見る
   *  cook    … スマホ「調理」（第3段階以降）
   */
  _handleAction(action) {
    // 押した瞬間の狙いで判定し直す（直前に動いた時に古い対象を使わないように）
    const aim = this.input.aim;
    if (!this.input.touchMode && aim.active) this.interaction.aim.set(aim.x, aim.y);
    else this.interaction.aim.set(0, 0);
    this.camera.updateMatrixWorld();
    this.interaction.refresh();
    this.items.update(0, this.interaction.aim, false);
    const cur = this.interaction.current;
    const items = this.items;
    const ui = this.ui;
    const surfaceOk = !cur || cur.kind === 'food' || cur.kind === 'surface';
    const canPlace = items.held && items.aimSurface && surfaceOk;
    const isFood = cur && cur.kind === 'food';
    const cw = this._targetCookware(cur);

    // 炊飯器：お米を入れる・炊く・ご飯を取り出す／よそう
    if (cur && cur.kind === 'ricecooker' && action !== 'inspect') { cur.cooker.act(); return; }

    // フライパン・鍋を持っている時：お皿を狙う＝盛り付け、それ以外は置く
    if (items.cwHeld) {
      const held = items.cwHeld;
      const dishAim = cur && cur.kind === 'food' && cur.item.isDish ? cur.item : null;
      if (dishAim && ['use', 'grab', 'place'].includes(action)) {
        items.plateFrom(dishAim, held);
        return;
      }
      if (['use', 'grab', 'place'].includes(action)) { items.placeCookware(); return; }
      if (action === 'cook') {
        // 持ったまま「調理」＝フライパンをふる（チャーハンのように具が宙を舞う）
        if (held.kind === 'pan') held.toss();
        else this.cookwareUI.open(held);
        return;
      }
      if (action === 'inspect') { this.cookwareUI.open(held); return; }
    }
    // 何も持たずにフライパン・鍋を「持つ」→ 持ち上げる
    if (action === 'grab' && cur && cur.kind === 'cookware' && !items.held) { items.pickUpCookware(cur.cw); return; }

    // 食材を持ってフライパン・鍋を狙う → 入れる（どのボタンでも）
    // 食材・調味料を持って、置いてあるお皿を狙う → のせる・かける
    const dishT = isFood && cur.item.isDish ? cur.item : null;
    if (items.held && dishT && !items.held.isDish && ['use', 'grab', 'place', 'cook'].includes(action)) {
      if (items.held.ingredient.category === 'seasoning') this.seasonUI.open(items.held, dishT);
      else items.addToDish(dishT);
      return;
    }
    if (items.held && cw && ['use', 'grab', 'place', 'cook'].includes(action)) {
      // 調味料は瓶ごと入れずに、分量を決めて少しずつ入れる（瓶は手に残る）
      if (items.held.ingredient.category === 'seasoning') this.seasonUI.open(items.held, cw);
      else items.putIntoCookware(cw);
      return;
    }

    switch (action) {
      case 'use':
      case 'grab':
        // 包丁を持ってまな板の上の食材をクリック → 切る（スマホの「持つ」は持ち上げる）
        if (action === 'use' && isFood && cur.wantsCut) { this.cutting.request(cur.item); return; }
        if (canPlace) { items.placeHeld(); return; }
        if (isFood) { items.pickUp(cur.item); return; }
        if (cur && cur.kind !== 'surface') {
          cur.interact(this);
          return;
        }
        if (items.tool && items.aimSurface && surfaceOk && action === 'use') { items.placeTool(); return; }
        if (cur) { cur.interact(this); return; }
        if (action === 'grab') ui.toast(items.held ? '置く場所に狙いを合わせてください' : '食材や包丁に狙いを合わせると持てます', 1600);
        return;
      case 'place':
        if (!items.held && !items.tool) { ui.toast('何も持っていません。冷蔵庫から食材を取り出しましょう', 1800); return; }
        if (items.held && cur === items.fridgeInterior) { items.returnToFridge(); return; }
        if (items.held && cur && cur.kind === 'trash') { cur.interact(this); return; }
        if (items.held) items.placeHeld();
        else items.placeTool();
        return;
      case 'inspect':
        if (dishT) { this.dishUI.open(dishT, { judge: !!dishT.surface?.judge }); return; }
        if (cur && cur.kind === 'food') { this.ingredientUI.showInfo(cur.item); return; }
        if (!cur && items.held?.isDish) { this.ui.toast('料理を置いてから「調べる」と、回して観察できます', 1800); return; }
        if (cur) { cur.interact(this); return; }
        if (items.held) { this.ingredientUI.showInfo(items.held); return; }
        ui.toast(this.input.touchMode ? '照準を物に合わせると調べられます' : 'カーソルを物に合わせると調べられます', 1500);
        return;
      case 'cook':
        if (cw) { this.cookwareUI.open(cw); return; }
        // 包丁を持っていたら、包丁を空中で自由に動かして切るモード
        if (items.tool) { this.knifeMode.enter(); return; }
        if (isFood) {
          if (!canCut(cur.item)) { ui.toast(`${cur.item.name}は切れません。IH のフライパンや鍋に入れると加熱できます`, 2400); return; }
          this.cutting.request(cur.item);
          return;
        }
        if (items.held && !items.tool) { ui.toast('食材をまな板に置いて、包丁を持つと切れます', 2200); return; }
        ui.toast(items.tool ? 'まな板の上の食材に狙いを合わせてください' : 'まな板の右にある包丁を持つと、食材を切れます', 2000);
        return;
      default:
    }
  }
}
