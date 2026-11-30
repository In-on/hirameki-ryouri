import * as THREE from 'three';
import { CUT_MAP, CUT_PROFILES, cutOptions, pieceCountLabel } from './CutProfiles.js';
import { buildCutModel } from './CutModels.js';
import { chopSound, sfx } from '../audio/Sfx.js';
import { KNIFE_SCALE } from './Tools.js';
import { logStep } from './Recipe.js';

const Y = new THREE.Vector3(0, 1, 0);

/**
 * 切る処理（第3段階）。
 * 1. 包丁を持ってまな板の上の食材を狙い「切る」→ 切り方を選ぶ画面
 * 2. 包丁がまな板の上で上下に動き、トントンと切っていく（約1.3秒）
 * 3. 食材が「切った後のモデル」（1切れずつ別の物体）に置き換わる
 */
/** 1切れの厚さ（m）の目安。加熱で中心まで火が通る速さに使う */
function pieceSize(cutId, prof, weight, count) {
  if (cutId === 'mince') return 0.004;
  if (cutId === 'julienne') return prof.kind === 'slab' ? 0.005 : 0.003;
  if (cutId === 'slice') return prof.kind === 'slab' ? (prof.sliceT || 0.005) : 0.003;
  if (cutId === 'ring') return prof.ringT || 0.008;
  if (prof.kind === 'hollow') return 0.005;
  return Math.cbrt((weight / Math.max(1, count)) * 1e-6) * 0.85; // 一口大・乱切り
}

export class Cutting {
  constructor(game, cutUI) {
    this.game = game;
    this.ui = cutUI;
    this.anim = null;
    this.spread = null;
  }

  get busy() { return !!this.anim; }

  /** 切り方を選ぶ画面を出す（条件がそろっていなければ案内だけ） */
  request(item) {
    const g = this.game;
    const items = g.items;
    if (this.busy) return;
    if (!items.tool) { g.ui.toast('包丁を持つと切れます（まな板の右にあります）'); return; }
    if (!item.onBoard) { g.ui.toast(`${item.name}をまな板の上に置いてから切りましょう`); return; }
    const opts = cutOptions(item);
    if (!opts.some((o) => o.ok)) { g.ui.toast(opts.find((o) => o.reason)?.reason ?? 'これ以上は切れません'); return; }
    g.input.keys.clear();
    this.ui.open(item, opts, (cutId) => { sfx('confirm'); this.start(item, cutId); });
  }

  start(item, cutId) {
    const g = this.game;
    const knife = g.items.tool;
    if (!knife || !item.object.parent) return;
    const prof = CUT_PROFILES[item.ingredient.id];
    // 初めて切る時は、皮・ヘタ・芯などを除いた可食部だけが残る
    const firstCut = !item.cut;
    const weight = firstCut ? Math.round(item.weight * (prof.edible ?? 1)) : item.weight;
    const model = buildCutModel(item.ingredient.id, cutId, weight, item.uid * 97 + cutId.length * 13);

    // 包丁を手元からまな板の上へ
    knife.object.removeFromParent();
    knife.model.rotation.set(0, 0, 0);
    knife.model.position.set(0, 0, 0);
    knife.object.scale.setScalar(1);
    knife.object.traverse((c) => { if (c.isMesh) c.castShadow = true; });
    g.scene.add(knife.object);

    const size = item.object.userData.size;
    const chops = cutId === 'mince' ? 10 : cutId === 'julienne' ? 9 : cutId === 'ring' || cutId === 'slice' ? 8 : 6;
    this.anim = {
      item, cutId, model, weight, firstCut, knife, chops,
      t: 0, dur: 0.17 * chops + 0.25, lastChop: -1,
      yaw: item.object.rotation.y,
      center: item.object.position.clone(),
      top: item.surface.y,
      height: Math.max(size.y, 0.01),
      span: Math.max(size.x, 0.04),
      soft: prof.kind === 'slab' || prof.kind === 'leaf',
      prevWeight: item.weight,
    };
    this._poseKnife(0);
  }

  _poseKnife(p) {
    const a = this.anim;
    const n = a.chops;
    const prog = Math.min(1, p * 1.0);
    const phase = (prog * n) % 1;                          // 0=上 → 0.5=下（まな板） → 1=上
    const lift = Math.abs(Math.cos(phase * Math.PI));
    const along = (-0.5 + Math.min(1, prog + 0.5 / n)) * a.span * 0.9; // 端から順に切り進める
    const k = a.knife.object;
    // 刃は食材の z 方向に沿わせ、x 方向に切り進める
    const yaw = a.yaw;
    const offset = new THREE.Vector3(along, 0, 0).applyAxisAngle(Y, yaw);
    const bladeDir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    k.position.copy(a.center).add(offset).addScaledVector(bladeDir, -0.11 * KNIFE_SCALE); // 刃の真ん中を食材の上に
    k.position.y = a.top + 0.001 + lift * (a.height + 0.025);
    k.rotation.set(0, yaw - Math.PI / 2, 0);
    // 刃先側を少し下げる（押し切りの角度）
    k.rotateZ(-0.14 * lift);
    return Math.floor(prog * n + 0.5); // 何回目の「トン」か
  }

  update(dt) {
    if (this.spread) {
      const s = this.spread;
      s.t += dt;
      const k = Math.min(1, s.t / 0.28);
      const e = 1 - (1 - k) ** 3;
      s.object.scale.set(0.55 + 0.45 * e, 1, 0.55 + 0.45 * e);
      this.game.pipeline.requestShadowUpdate();
      if (k >= 1) this.spread = null;
    }
    const a = this.anim;
    if (!a) return;
    a.t += dt;
    const p = Math.min(1, a.t / (a.dur - 0.15));
    const chop = this._poseKnife(p);
    if (chop !== a.lastChop && chop > 0 && chop <= a.chops) {
      a.lastChop = chop;
      chopSound(a.soft);
    }
    this.game.pipeline.requestShadowUpdate();
    if (a.t >= a.dur) this._finish();
  }

  _finish() {
    const a = this.anim;
    this.anim = null;
    const g = this.game;
    const item = a.item;
    const cut = CUT_MAP[a.cutId];
    const prof = CUT_PROFILES[item.ingredient.id];
    item.weight = a.weight;
    item.cut = {
      style: a.cutId,
      name: cut.name,
      pieceCount: a.model.pieceCount,
      estCount: a.model.estCount,
      weights: a.model.weights,
      pieceSize: pieceSize(a.cutId, prof, a.weight, a.model.pieceCount),
    };
    g.items.replaceObject(item, a.model.object);
    logStep(`${item.name}を${cut.name}にする（${pieceCountLabel(item.cut)}）`, { items: [item] });
    a.model.object.scale.set(0.55, 1, 0.55);
    this.spread = { object: a.model.object, t: 0 };
    // 包丁を手元に戻す
    g.items._attachToolToHand(a.knife);
    const count = pieceCountLabel(item.cut);
    const trimmed = a.firstCut && a.prevWeight !== a.weight ? `（皮・芯などを除いて ${a.prevWeight}g → ${a.weight}g）` : `（${a.weight}g）`;
    g.ui.toast(`${item.name}を${cut.name}にしました：${count}${trimmed}`, 3600);
    g.ingredientUI.refreshHeld?.();
  }
}
