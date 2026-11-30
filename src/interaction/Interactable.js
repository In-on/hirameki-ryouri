import * as THREE from 'three';

/**
 * 調べたり操作したりできる物の基本クラス。
 * hitMeshes に含まれるメッシュを視線（画面中央）で捉えると選択状態になる。
 */
export class Interactable {
  constructor({ name, verb = '調べる', hitMeshes = [], onInteract = null }) {
    this.name = name;
    this.verb = verb;
    this.hitMeshes = hitMeshes;
    this.onInteractCb = onInteract;
    this.enabled = true;
    for (const m of hitMeshes) m.userData.interactable = this;
  }

  /** プロンプトに表示する動詞（状態で変わる） */
  get prompt() { return this.verb; }

  interact(game) {
    if (this.onInteractCb) this.onInteractCb(game, this);
  }

  /** 毎フレーム更新。見た目が動いたら true を返す（影の更新に使う） */
  update() { return false; }
}

/**
 * 蝶番で開閉する扉（冷蔵庫・収納・オーブン）。
 * pivot は蝶番の位置にある Object3D。axis 軸まわりに openAngle まで回転する。
 */
export class HingedDoor extends Interactable {
  constructor({ name, pivot, axis = 'y', openAngle = Math.PI / 2, hitMeshes, openVerb = '開ける', closeVerb = '閉める', onToggle }) {
    super({ name, hitMeshes });
    this.pivot = pivot;
    this.axis = axis;
    this.openAngle = openAngle;
    this.openVerb = openVerb;
    this.closeVerb = closeVerb;
    this.onToggle = onToggle;
    this.isOpen = false;
    this.angle = 0;
    this.linked = []; // 一緒に開閉する扉（観音開き）
    // 設置時の向き（壁の向きに合わせた回転）。開閉角度はこれに「足して」使う
    this.baseQuat = pivot.quaternion.clone();
    this.axisVec = new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0);
    this._q = new THREE.Quaternion();
  }

  get prompt() { return this.isOpen ? this.closeVerb : this.openVerb; }

  interact(game) {
    this.setOpen(!this.isOpen);
    for (const d of this.linked) d.setOpen(this.isOpen);
    if (HingedDoor.onSound) HingedDoor.onSound(this.isOpen);
    if (this.onToggle) this.onToggle(this.isOpen, game);
  }

  setOpen(open) { this.isOpen = open; }

  update(dt) {
    const target = this.isOpen ? this.openAngle : 0;
    if (Math.abs(target - this.angle) < 1e-4) return false;
    // ばねのような減衰で自然に開閉
    const k = 1 - Math.exp(-dt * 7);
    this.angle += (target - this.angle) * k;
    if (Math.abs(target - this.angle) < 0.002) this.angle = target;
    // 設置時の向き × 蝶番の軸まわりの回転（ローカル軸なので壁の向きに関係なく正しく開く）
    this._q.setFromAxisAngle(this.axisVec, this.angle);
    this.pivot.quaternion.copy(this.baseQuat).multiply(this._q);
    return true;
  }
}

/** 見るだけの物（名前と説明を表示） */
export class Inspectable extends Interactable {
  constructor({ name, description, hitMeshes }) {
    super({ name, verb: '調べる', hitMeshes });
    this.description = description;
  }

  interact(game) {
    game.ui.toast(`${this.name}：${this.description}`);
  }
}

/** 当たり判定用の見えない箱（細かい部品の代わりに大きめの判定を作る） */
export function hitBox(parent, w, h, d, x, y, z) {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

/** 扉を開け閉めした時に鳴らす音（Game が設定する） */
HingedDoor.onSound = null;
