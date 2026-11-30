import * as THREE from 'three';
import { Interactable } from '../interaction/Interactable.js';
import { cookLoop, sfx } from '../audio/Sfx.js';
import { logStep } from './Recipe.js';

// ---------------------------------------------------------------------------
// シンクの水道（第7段階）：狙って「水を出す／止める」。食材を持っていたら「洗う」。
// 水の流れは、少し揺れる半透明の筒＋はねるしぶき。音は Web Audio で合成。
// ---------------------------------------------------------------------------

export class Sink {
  constructor(game, spout, bottom, hit) {
    this.game = game;
    this.on = false;
    this.spout = spout;
    // 水の筒（蛇口の先 → シンクの底）
    const h = spout.y - bottom.y;
    const geo = new THREE.CylinderGeometry(0.011, 0.014, h, 16, 10, true);
    geo.translate(0, -h / 2, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xe6f4fa, roughness: 0.02, metalness: 0.2, transparent: true, opacity: 0.72, emissive: 0x6f98a8, emissiveIntensity: 0.45, depthWrite: false });
    this.stream = new THREE.Mesh(geo, mat);
    this.stream.position.copy(spout);
    this.stream.visible = false;
    this.stream.renderOrder = 3;
    game.scene.add(this.stream);
    this._base = geo.attributes.position.array.slice();
    // しぶき
    const n = 40;
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.splash = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xe8f4fa, size: 0.012, transparent: true, opacity: 0.75, depthWrite: false }));
    this.splash.visible = false;
    this.splash.frustumCulled = false;
    game.scene.add(this.splash);
    this._sp = Array.from({ length: n }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: Math.random() }));
    this.bottom = bottom;
    this.sound = null;
    this._t = 0;

    const sink = this;
    const canWash = () => { const h = game.items.held; return h && !h.isDish && h.ingredient.category !== 'seasoning' ? h : null; };
    class SinkInteractable extends Interactable {
      // 画面の案内は「名前を＋動詞」：「水を出す」「水を止める」「玉ねぎを洗う」
      get name() { return canWash()?.name ?? '水'; }
      set name(v) { /* 状態で決まる */ }
      get prompt() { return canWash() ? '洗う' : sink.on ? '止める' : '出す'; }
      interact() {
        const held = game.items.held;
        if (held && !held.isDish && held.ingredient.category !== 'seasoning') sink.wash(held);
        else sink.toggle();
      }
    }
    this.interactable = new SinkInteractable({ name: 'シンク', verb: '水を出す', hitMeshes: [hit] });
  }

  toggle(force) {
    this.on = force ?? !this.on;
    this.stream.visible = this.on;
    this.splash.visible = this.on;
    if (!this.sound) this.sound = cookLoop('water');
    this.sound.set(this.on ? 1 : 0);
    sfx(this.on ? 'tap' : 'tapOff');
  }

  /** 持っている食材を洗う（水が止まっていたら少しだけ出す） */
  wash(item) {
    const wasOn = this.on;
    if (!wasOn) this.toggle(true);
    item.washed = true;
    logStep(`${item.name}を水で洗う`, { items: [item] });
    this.game.ui.toast(`${item.name}を水で洗いました`, 1600);
    if (!wasOn) setTimeout(() => { if (this.on) this.toggle(false); }, 1600);
  }

  update(dt) {
    if (!this.on) return;
    this._t += dt;
    // 水の筒を少し揺らす（流れているように見せる）
    const pos = this.stream.geometry.attributes.position;
    const b = this._base;
    for (let i = 0; i < pos.count; i++) {
      const y = b[i * 3 + 1];
      const k = 1 + 0.12 * Math.sin(y * 90 + this._t * 40) * Math.min(1, -y * 6);
      pos.setXYZ(i, b[i * 3] * k, y, b[i * 3 + 2] * k);
    }
    pos.needsUpdate = true;
    // しぶき
    const sp = this.splash.geometry.attributes.position;
    const base = new THREE.Vector3(this.spout.x, this.bottom.y + 0.005, this.spout.z);
    this._sp.forEach((s, i) => {
      s.life += dt * 2.2;
      if (s.life >= 1) {
        s.life = 0;
        s.p.copy(base);
        const a = Math.random() * Math.PI * 2;
        s.v.set(Math.cos(a) * (0.15 + Math.random() * 0.2), 0.35 + Math.random() * 0.35, Math.sin(a) * (0.15 + Math.random() * 0.2));
      }
      s.v.y -= 9.8 * dt * 0.35;
      s.p.addScaledVector(s.v, dt * 0.35);
      if (s.p.y < base.y) s.p.y = base.y;
      sp.setXYZ(i, s.p.x, s.p.y, s.p.z);
    });
    sp.needsUpdate = true;
  }
}
