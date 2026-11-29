/**
 * 入力をまとめるクラス。
 * PC：WASD / 矢印で移動、ドラッグで視点（カーソルは常に表示）、Shift で走る、
 *     クリック/E＝使う（開ける・持つ・置く）、R＝詳しく見る、右クリック/Q＝置く。
 * スマホ：画面左の仮想スティックで移動、画面右のドラッグで視点、ボタンで操作。
 * 1本目の指はスティック、別の指で視点…と複数の指を同時に扱える。
 */
export class Input {
  constructor({ canvas, touchRoot, joystickZone, joystickBase, joystickKnob, lookZone, actionButtons, runButton }) {
    this.canvas = canvas;
    this.keys = new Set();
    this.move = { x: 0, y: 0 };
    this.look = { x: 0, y: 0 };      // 1フレーム分の視点移動（ピクセル相当）
    this.lookIsTouch = false;
    this.runToggle = false;
    this.actions = [];               // 'inspect' | 'grab' | 'place' | 'cook'
    this.enabled = false;
    this.touchMode = false;
    this.onTouchModeChange = null;

    this.joy = { id: null, cx: 0, cy: 0, x: 0, y: 0, radius: 56 };
    this.lookPointer = { id: null, x: 0, y: 0 };

    this._bindKeyboard();
    this._bindMouse();
    this._bindTouch({ touchRoot, joystickZone, joystickBase, joystickKnob, lookZone, actionButtons, runButton });
  }

  // ------------------------------------------------------------------ keyboard
  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      this.keys.add(e.code);
      if (!this.enabled || e.repeat) return;
      if (e.code === 'KeyE') this.actions.push('use');      // 使う（開ける・持つ・置く）
      if (e.code === 'KeyF') this.actions.push('grab');
      if (e.code === 'KeyQ') this.actions.push('place');
      if (e.code === 'KeyR') this.actions.push('inspect');  // 詳しく見る
      if (e.code === 'KeyC') this.actions.push('cook');     // 調理（切る）
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  // ------------------------------------------------------------------ mouse
  /**
   * マウス：カーソルは常に表示したまま。
   * ・ドラッグ（左/右ボタンを押したまま動かす）で見回す
   * ・ほとんど動かさずにクリック → 左＝調理、右＝置く
   * ・カーソルが指している物を調べる対象にする（aim に画面座標を保持）
   */
  _bindMouse() {
    const c = this.canvas;
    this.aim = { x: 0, y: 0, active: false }; // -1..1 の画面座標（NDC）
    this.drag = null;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('mousedown', (e) => {
      if (!this.enabled || this.touchMode) return;
      this.drag = { button: e.button, moved: 0 };
      c.classList.add('dragging');
    });
    window.addEventListener('mouseup', (e) => {
      if (!this.drag) return;
      const d = this.drag;
      this.drag = null;
      c.classList.remove('dragging');
      if (!this.enabled || this.touchMode || e.button !== d.button) return;
      // ドラッグではなくクリックだった時だけ操作として扱う
      if (d.moved < 6) {
        if (d.button === 0) this.actions.push('use');
        if (d.button === 2) this.actions.push('place');
      }
    });
    c.addEventListener('mousemove', (e) => {
      const r = c.getBoundingClientRect();
      this.aim.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      this.aim.y = -(((e.clientY - r.top) / r.height) * 2 - 1);
      this.aim.active = true;
    });
    c.addEventListener('mouseleave', () => { this.aim.active = false; });
    window.addEventListener('mousemove', (e) => {
      if (!this.drag || !this.enabled || this.touchMode) return;
      if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
      this.drag.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      this.look.x += e.movementX;
      this.look.y += e.movementY;
      this.lookIsTouch = false;
    });
  }

  // ------------------------------------------------------------------ touch
  _bindTouch({ joystickZone, joystickBase, joystickKnob, lookZone, actionButtons, runButton }) {
    this.joystickBase = joystickBase;
    this.joystickKnob = joystickKnob;

    // 最初にタッチされたらタッチ操作モードへ
    window.addEventListener('touchstart', () => this.setTouchMode(true), { passive: true, capture: true });
    // マウスが動いたら PC モードへ戻す（タッチ対応PCのため）
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' && this.touchMode && Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this.setTouchMode(false);
    });

    // --- 仮想スティック（触れた位置に出現） ---
    const zoneRect = () => joystickZone.getBoundingClientRect();
    joystickZone.addEventListener('pointerdown', (e) => {
      if (this.joy.id !== null) return;
      e.preventDefault();
      try { joystickZone.setPointerCapture(e.pointerId); } catch { /* キャプチャ非対応でも動かす */ }
      const r = zoneRect();
      this.joy.id = e.pointerId;
      this.joy.cx = e.clientX;
      this.joy.cy = e.clientY;
      joystickBase.style.left = `${e.clientX - r.left}px`;
      joystickBase.style.top = `${e.clientY - r.top}px`;
      joystickBase.classList.add('active');
      this._updateJoy(e.clientX, e.clientY);
    });
    joystickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joy.id) return;
      e.preventDefault();
      this._updateJoy(e.clientX, e.clientY);
    });
    const endJoy = (e) => {
      if (e.pointerId !== this.joy.id) return;
      this.joy.id = null;
      this.joy.x = this.joy.y = 0;
      joystickKnob.style.transform = 'translate(0px, 0px)';
      joystickBase.classList.remove('active');
      joystickBase.style.left = '';
      joystickBase.style.top = '';
    };
    joystickZone.addEventListener('pointerup', endJoy);
    joystickZone.addEventListener('pointercancel', endJoy);
    joystickZone.addEventListener('lostpointercapture', endJoy);

    // --- 視点ドラッグ ---
    lookZone.addEventListener('pointerdown', (e) => {
      if (this.lookPointer.id !== null) return;
      e.preventDefault();
      try { lookZone.setPointerCapture(e.pointerId); } catch { /* キャプチャ非対応でも動かす */ }
      this.lookPointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    lookZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointer.id) return;
      e.preventDefault();
      this.look.x += e.clientX - this.lookPointer.x;
      this.look.y += e.clientY - this.lookPointer.y;
      this.lookIsTouch = true;
      this.lookPointer.x = e.clientX;
      this.lookPointer.y = e.clientY;
    });
    const endLook = (e) => { if (e.pointerId === this.lookPointer.id) this.lookPointer.id = null; };
    lookZone.addEventListener('pointerup', endLook);
    lookZone.addEventListener('pointercancel', endLook);
    lookZone.addEventListener('lostpointercapture', endLook);

    // --- 操作ボタン ---
    for (const btn of actionButtons) {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        btn.classList.add('pressed');
        if (this.enabled) this.actions.push(btn.dataset.action);
        if (navigator.vibrate) navigator.vibrate(8);
      });
      const up = () => btn.classList.remove('pressed');
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', up);
    }
    runButton.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.runToggle = !this.runToggle;
      runButton.setAttribute('aria-pressed', String(this.runToggle));
    });
  }

  _updateJoy(x, y) {
    let dx = x - this.joy.cx, dy = y - this.joy.cy;
    const len = Math.hypot(dx, dy);
    const max = this.joy.radius;
    if (len > max) { dx *= max / len; dy *= max / len; }
    this.joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    // 中心付近の遊び（デッドゾーン）
    const m = Math.min(1, len / max);
    const dead = 0.12;
    const k = m < dead ? 0 : (m - dead) / (1 - dead) / Math.max(m, 1e-4);
    this.joy.x = (dx / max) * k;
    this.joy.y = (-dy / max) * k;
  }

  setTouchMode(on) {
    if (this.touchMode === on) return;
    this.touchMode = on;
    if (on) this.drag = null;
    if (this.onTouchModeChange) this.onTouchModeChange(on);
  }

  /** 毎フレーム呼ぶ：移動入力を計算する */
  update() {
    let x = 0, y = 0;
    const k = this.keys;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (this.joy.id !== null && Math.hypot(this.joy.x, this.joy.y) > Math.hypot(x, y)) {
      x = this.joy.x;
      y = this.joy.y;
    }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    this.move.x = this.enabled ? x : 0;
    this.move.y = this.enabled ? y : 0;
  }

  get running() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.runToggle;
  }

  consumeLook() {
    const l = { x: this.look.x, y: this.look.y, touch: this.lookIsTouch };
    this.look.x = this.look.y = 0;
    return l;
  }

  consumeActions() {
    const a = this.actions;
    this.actions = [];
    return a;
  }
}
