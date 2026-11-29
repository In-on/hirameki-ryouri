import * as THREE from 'three';

/**
 * 一人称視点のプレイヤー。
 * ・カメラは目の高さ 1.62m
 * ・壁や家具との当たり判定は「円 vs 矩形(AABB)」で行い、壁に沿って滑るように動く
 * ・歩くときにごく軽く視点が揺れる（酔わない程度）
 */
export class PlayerController {
  constructor(camera, colliders, { position, yaw = 0 }) {
    this.camera = camera;
    this.colliders = colliders;
    this.position = position.clone();
    this.velocity = new THREE.Vector3();
    this.yaw = yaw;
    this.pitch = -0.08;
    this.radius = 0.28;
    this.eyeHeight = 1.62;
    this.walkSpeed = 1.55;
    this.runSpeed = 3.0;
    this.mouseSensitivity = 0.0022;   // ラジアン / ピクセル
    this.touchSensitivity = 0.0055;
    this.sensitivityScale = 1;
    this.bobPhase = 0;
    this.bobAmount = 0;
    camera.rotation.order = 'YXZ';
    this._resolve();
    this._applyCamera(0);
  }

  update(dt, input) {
    // ---- 視点 ----
    const look = input.consumeLook();
    const s = (look.touch ? this.touchSensitivity : this.mouseSensitivity) * this.sensitivityScale;
    this.yaw -= look.x * s;
    this.pitch -= look.y * s;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.45, 1.45);

    // ---- 移動 ----
    const speed = input.running ? this.runSpeed : this.walkSpeed;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    // 前方 = (-sin, -cos)、右 = (cos, -sin)
    const tx = (-sin * input.move.y + cos * input.move.x) * speed;
    const tz = (-cos * input.move.y - sin * input.move.x) * speed;
    const k = 1 - Math.exp(-dt * 10);
    this.velocity.x += (tx - this.velocity.x) * k;
    this.velocity.z += (tz - this.velocity.z) * k;

    // 軸ごとに動かして押し戻す（壁に沿って滑る）
    this.position.x += this.velocity.x * dt;
    this._resolve();
    this.position.z += this.velocity.z * dt;
    this._resolve();

    // ---- ヘッドボブ ----
    const hs = Math.hypot(this.velocity.x, this.velocity.z);
    const target = Math.min(1, hs / this.walkSpeed);
    this.bobAmount += (target - this.bobAmount) * (1 - Math.exp(-dt * 6));
    this.bobPhase += dt * (5.2 + hs * 1.6);
    this._applyCamera(dt);
  }

  _applyCamera() {
    const bob = this.bobAmount;
    this.camera.position.set(
      this.position.x + Math.cos(this.yaw) * Math.sin(this.bobPhase * 0.5) * 0.012 * bob,
      this.position.y + this.eyeHeight + Math.sin(this.bobPhase) * 0.018 * bob,
      this.position.z - Math.sin(this.yaw) * Math.sin(this.bobPhase * 0.5) * 0.012 * bob,
    );
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }

  /** 円（プレイヤー）と各矩形の重なりを解消する */
  _resolve() {
    const r = this.radius;
    const p = this.position;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const c of this.colliders) {
        const nx = Math.max(c.x0, Math.min(p.x, c.x1));
        const nz = Math.max(c.z0, Math.min(p.z, c.z1));
        let dx = p.x - nx, dz = p.z - nz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-10) {
          const d = Math.sqrt(d2);
          p.x += (dx / d) * (r - d);
          p.z += (dz / d) * (r - d);
        } else {
          // 中心が矩形の内側：一番近い辺へ押し出す
          const pushes = [
            [c.x0 - r - p.x, 0], [c.x1 + r - p.x, 0], [0, c.z0 - r - p.z], [0, c.z1 + r - p.z],
          ];
          pushes.sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]));
          p.x += pushes[0][0];
          p.z += pushes[0][1];
          dx = dz = 0;
        }
        moved = true;
      }
      if (!moved) break;
    }
  }
}
