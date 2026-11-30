import * as THREE from 'three';

/**
 * 画面中央（スマホ）またはマウスカーソル（PC）の位置から視線を飛ばし、調べられる物を探す。
 * 重い処理を避けるため、判定用の小さな箱だけを対象にし、2フレームに1回だけ判定する。
 * 置いた食材など、あとから増減する対象にも対応（add / remove）。
 */
export class InteractionSystem {
  constructor(camera, interactables, { reach = 2.3 } = {}) {
    this.camera = camera;
    this.interactables = [...interactables];
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = reach;
    this.aim = new THREE.Vector2(0, 0); // 視線を飛ばす画面上の位置（PC=マウスカーソル、スマホ=画面中央）
    this.current = null;
    this._frame = 0;
    this._rebuild();
  }

  _rebuild() {
    this.hitMeshes = this.interactables.flatMap((i) => i.hitMeshes);
  }

  add(it) {
    this.interactables.push(it);
    this._rebuild();
  }

  remove(it) {
    this.interactables = this.interactables.filter((x) => x !== it);
    if (this.current === it) this.current = null;
    this._rebuild();
  }

  /** 今すぐ判定し直す（物を置いた直後など） */
  refresh() {
    this.raycaster.setFromCamera(this.aim, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    const ok = hits.filter((h) => h.object.userData.interactable?.enabled);
    let hit = ok[0] ?? null;
    // 優先順位：食材・包丁など ＞ フライパン・鍋 ＞ 作業台などの「面」。
    // すぐ奥（0.35m 以内）に優先度の高い物があればそちらを選ぶ（上に乗っている・中に入っている物）
    const rank = (h) => ({ surface: 2, cookware: 1 }[h.object.userData.interactable.kind] ?? 0);
    if (hit) {
      for (const h of ok) {
        if (h.distance - ok[0].distance >= 0.35) break;
        if (rank(h) < rank(hit)) hit = h;
      }
    }
    this.current = hit ? hit.object.userData.interactable : null;
  }

  /** @returns 動いた物があれば true（影の更新が必要） */
  update(dt) {
    let changed = false;
    for (const it of this.interactables) {
      if (it.update(dt)) changed = true;
    }
    if (++this._frame % 2 === 0) this.refresh();
    return changed;
  }

  interact(game) {
    if (this.current) {
      this.current.interact(game);
      return true;
    }
    return false;
  }
}
