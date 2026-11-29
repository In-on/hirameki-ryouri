import * as THREE from 'three';
import { Batcher } from '../Batcher.js';
import { HingedDoor, Inspectable, hitBox } from '../../interaction/Interactable.js';
import { DIM, shakerDoor } from './Cabinetry.js';
import { createIngredientModel } from '../../ingredients/IngredientModels.js';

/**
 * フレンチドアの冷蔵庫（壁埋め込み・木の枠付き）。
 * 使う前に b.push で「x=0..W が幅、z=0 が壁、+z が手前」の座標系を積んでおく。
 */
export function fridge(ctx, W = 0.9, D = 0.72, H = 1.85) {
  const { b, root, M } = ctx;
  const t = 0.03;
  const doorT = 0.06;
  const front = D - doorT; // 本体前面
  const splitY = 0.7;      // 冷凍庫と冷蔵室の境目

  // ---- 本体（ステンレス外装） ----
  b.box('steel', t, H, front, t / 2, H / 2, front / 2, { grain: 'v' });
  b.box('steel', t, H, front, W - t / 2, H / 2, front / 2, { grain: 'v' });
  b.box('steel', W, t, front, W / 2, H - t / 2, front / 2);
  b.box('darkSatin', W - 2 * t, splitY, front, W / 2, splitY / 2, front / 2);
  // ---- 庫内（白いライナー、扉を開けると見える） ----
  const iw = W - 2 * t;
  b.box('fridgeInterior', iw, H - splitY - t, 0.02, W / 2, (H - t + splitY) / 2, 0.06, { uv: false });
  b.box('fridgeInterior', 0.01, H - splitY - t, front - 0.07, t + 0.005, (H - t + splitY) / 2, (front + 0.07) / 2, { uv: false });
  b.box('fridgeInterior', 0.01, H - splitY - t, front - 0.07, W - t - 0.005, (H - t + splitY) / 2, (front + 0.07) / 2, { uv: false });
  b.box('fridgeInterior', iw, 0.02, front - 0.06, W / 2, splitY + 0.01, (front + 0.06) / 2, { uv: false });
  b.box('fridgeInterior', iw, 0.02, front - 0.06, W / 2, H - t - 0.01, (front + 0.06) / 2, { uv: false });
  // ガラス棚と野菜室
  for (const y of [1.02, 1.32, 1.6]) b.box('jarGlass', iw - 0.02, 0.008, front - 0.1, W / 2, y, (front + 0.08) / 2, { uv: false });
  b.box('jarGlass', iw - 0.04, 0.2, front - 0.14, W / 2, splitY + 0.12, (front + 0.1) / 2, { uv: false });
  // 庫内灯
  b.box('downlight', iw * 0.5, 0.006, 0.04, W / 2, H - t - 0.025, front - 0.1, { uv: false });

  // ---- 冷凍庫の引き出し（固定） ----
  b.box('steel', W - 0.006, splitY - 0.06, doorT, W / 2, (splitY + 0.04) / 2, front + doorT / 2, { radius: 0.006 });
  b.box('chrome', W * 0.62, 0.02, 0.02, W / 2, splitY - 0.1, D + 0.035, { radius: 0.008 });
  for (const x of [W * 0.2, W * 0.8]) b.box('chrome', 0.018, 0.018, 0.04, x, splitY - 0.1, D + 0.015);
  b.box('darkSatin', W, 0.04, front - 0.02, W / 2, 0.02, front / 2);

  // ---- 冷蔵室の観音扉 ----
  const doorH = H - splitY - 0.02;
  const doorW = W / 2 - 0.004;
  const doors = [];
  for (const side of [0, 1]) {
    const hingeX = side === 0 ? 0.002 : W - 0.002;
    const dir = side === 0 ? 1 : -1;
    const pivot = new THREE.Group();
    pivot.position.copy(b.toWorld(hingeX, splitY + 0.01, front));
    pivot.quaternion.copy(b.quatWorld());
    root.add(pivot);
    const db = new Batcher(M);
    db.box('steel', doorW, doorH, doorT, dir * doorW / 2, doorH / 2, doorT / 2, { radius: 0.008, grain: 'v' });
    // 扉裏のポケット
    for (const y of [0.25, 0.6, 0.9]) {
      db.box('fridgeInterior', doorW - 0.08, 0.08, 0.07, dir * doorW / 2, y, -0.04, { uv: false });
    }
    db.box('fridgeInterior', doorW - 0.03, doorH - 0.06, 0.01, dir * doorW / 2, doorH / 2, -0.004, { uv: false });
    // 縦の取っ手（中央寄り）
    const hx = dir * (doorW - 0.05);
    db.box('brass', 0.026, 0.62, 0.026, hx, doorH * 0.5, doorT + 0.045, { radius: 0.011 });
    db.box('brass', 0.02, 0.02, 0.05, hx, doorH * 0.5 - 0.27, doorT + 0.02);
    db.box('brass', 0.02, 0.02, 0.05, hx, doorH * 0.5 + 0.27, doorT + 0.02);
    db.build(pivot);
    const hit = hitBox(pivot, doorW, doorH, 0.1, dir * doorW / 2, doorH / 2, 0.04);
    const door = new HingedDoor({ name: '冷蔵庫', pivot, axis: 'y', openAngle: side === 0 ? -1.6 : 1.6, hitMeshes: [hit] }); // 約92°まで
    doors.push(door);
    ctx.interactables.push(door);
  }
  doors[0].linked.push(doors[1]);
  doors[1].linked.push(doors[0]);

  // 庫内（扉が開いている時だけ狙える）：食材一覧を開く／持っている食材を戻す
  const interiorRoot = ctx.hitRoot(b);
  const interiorHit = hitBox(interiorRoot, iw, H - splitY - 0.05, 0.1, W / 2, (H + splitY) / 2, front - 0.08);

  // 見た目用の中身（実際に取り出すのは食材一覧から）
  const shelfItems = [
    ['egg', 0.2, 0.73, 0.35], ['egg', 0.26, 0.73, 0.35], ['egg', 0.23, 0.73, 0.28],
    ['tomato', 0.45, 1.03, 0.3], ['tomato', 0.55, 1.03, 0.36], ['cheese', 0.72, 1.03, 0.3],
    ['butter', 0.25, 1.33, 0.35], ['miso', 0.5, 1.33, 0.32], ['mayo', 0.7, 1.33, 0.35],
    ['cabbage', 0.3, 0.73, 0.18], ['carrot', 0.6, 0.73, 0.2], ['greenpepper', 0.72, 0.73, 0.35],
    ['soy', 0.2, 1.61, 0.35], ['ketchup', 0.4, 1.61, 0.35],
  ];
  for (const [id, x, y, z] of shelfItems) {
    const m = createIngredientModel(id);
    m.position.copy(b.toWorld(x, y - (m.userData.bottom || 0), z));
    m.quaternion.copy(b.quatWorld());
    m.rotateY((x * 13) % 1.2 - 0.6);
    m.traverse((o) => { o.castShadow = false; });
    root.add(m);
  }

  // 冷凍庫は「調べる」だけ
  const freezerHit = new THREE.Group();
  freezerHit.position.copy(b.toWorld(0, 0, 0));
  freezerHit.quaternion.copy(b.quatWorld());
  root.add(freezerHit);
  ctx.interactables.push(new Inspectable({
    name: '冷凍庫',
    description: '冷凍食品をしまう引き出し。食材の出し入れは次の段階で使えるようになります。',
    hitMeshes: [hitBox(freezerHit, W, splitY - 0.06, 0.08, W / 2, (splitY + 0.04) / 2, D)],
  }));

  // ---- 木の枠と上部収納 ----
  const sideT = 0.025;
  // 側板は本体の前面までにして、開いた扉が側板にめり込まないようにする
  b.box('walnut', sideT, ctx.ceilingY, front, -sideT / 2 - 0.01, ctx.ceilingY / 2, front / 2, { grain: 'v' });
  b.box('walnut', sideT, ctx.ceilingY, front, W + sideT / 2 + 0.01, ctx.ceilingY / 2, front / 2, { grain: 'v' });
  const topY0 = H + 0.03;
  b.box('walnutDark', W + 0.02, ctx.ceilingY - topY0, D - 0.04, W / 2, (topY0 + ctx.ceilingY) / 2, (D - 0.04) / 2);
  shakerDoor(b, W / 2 - 0.004, ctx.ceilingY - topY0 - 0.01, W / 4, (topY0 + ctx.ceilingY) / 2, D, {});
  shakerDoor(b, W / 2 - 0.004, ctx.ceilingY - topY0 - 0.01, W * 3 / 4, (topY0 + ctx.ceilingY) / 2, D, {});

  b.add('contactShadow', new THREE.PlaneGeometry(W + 0.3, D + 0.3), W / 2, 0.003, D / 2, { rotX: -Math.PI / 2, uv: false });
  ctx.addColliderLocal(-0.04, W + 0.04, 0, D + 0.04);
  return { doors, interiorHit };
}

/**
 * ビルトインオーブン（アイランドの +z 面）。前面中心をワールド座標で指定。
 */
export function oven(ctx, frontPos, width, bodyH) {
  const { b, root, M } = ctx;
  const y0 = DIM.toeKick + 0.02;
  const y1 = DIM.toeKick + bodyH;
  const panelH = 0.11;
  const doorH = y1 - y0 - panelH - 0.01;
  const W = width - 0.02;
  const depth = 0.5;
  b.push(frontPos.x, 0, frontPos.z);

  // 庫内（暗い箱）
  const cy = y0 + doorH / 2;
  b.box('ovenInterior', W - 0.06, doorH - 0.04, 0.01, 0, cy, -depth, { uv: false });
  b.box('ovenInterior', 0.01, doorH - 0.04, depth, -(W - 0.06) / 2, cy, -depth / 2, { uv: false });
  b.box('ovenInterior', 0.01, doorH - 0.04, depth, (W - 0.06) / 2, cy, -depth / 2, { uv: false });
  b.box('ovenInterior', W - 0.06, 0.01, depth, 0, y0 + 0.02, -depth / 2, { uv: false });
  b.box('ovenInterior', W - 0.06, 0.01, depth, 0, y0 + doorH - 0.02, -depth / 2, { uv: false });
  // 網
  for (let i = 0; i < 9; i++) {
    b.box('chrome', 0.004, 0.004, depth - 0.04, -0.2 + i * 0.05, y0 + doorH * 0.45, -depth / 2, { uv: false });
  }
  b.box('chrome', W - 0.08, 0.005, 0.005, 0, y0 + doorH * 0.45, -0.03, { uv: false });
  b.box('downlight', 0.06, 0.004, 0.06, -(W - 0.06) / 2 + 0.06, y0 + doorH - 0.026, -depth * 0.6, { uv: false });

  // 外枠（ステンレス）
  const f = 0.02;
  b.box('steel', W, f, 0.02, 0, y0 + f / 2 - 0.01, -0.01);
  b.box('steel', f, doorH + panelH, 0.02, -W / 2 + f / 2, y0 + (doorH + panelH) / 2, -0.01, { grain: 'v' });
  b.box('steel', f, doorH + panelH, 0.02, W / 2 - f / 2, y0 + (doorH + panelH) / 2, -0.01, { grain: 'v' });
  // 操作パネル
  const py = y0 + doorH + panelH / 2 + 0.005;
  b.box('blackGlass', W - 2 * f, panelH - 0.01, 0.02, 0, py, -0.005);
  for (const x of [-0.2, 0.2]) {
    b.cylinder('chrome', 0.022, 0.022, 0.025, x, py, 0.012, { rotX: Math.PI / 2, segments: 24 });
    b.box('darkMetal', 0.004, 0.02, 0.002, x, py + 0.006, 0.026);
  }
  b.box('indicator', 0.09, 0.022, 0.002, 0, py, 0.006, { uv: false });

  // 扉（下の蝶番で手前に倒れる）
  const pivot = new THREE.Group();
  pivot.position.copy(b.toWorld(0, y0, 0));
  pivot.quaternion.copy(b.quatWorld());
  root.add(pivot);
  const db = new Batcher(M);
  const dt = 0.035;
  db.box('steel', W - 0.004, 0.07, dt, 0, doorH - 0.035, dt / 2);
  db.box('steel', W - 0.004, 0.04, dt, 0, 0.02, dt / 2);
  db.box('steel', 0.05, doorH - 0.11, dt, -W / 2 + 0.027, (doorH - 0.07 + 0.04) / 2, dt / 2, { grain: 'v' });
  db.box('steel', 0.05, doorH - 0.11, dt, W / 2 - 0.027, (doorH - 0.07 + 0.04) / 2, dt / 2, { grain: 'v' });
  db.box('ovenGlass', W - 0.1, doorH - 0.11, 0.01, 0, (doorH - 0.07 + 0.04) / 2, dt - 0.006, { uv: false });
  db.box('brass', W * 0.8, 0.026, 0.026, 0, doorH - 0.05, dt + 0.045, { radius: 0.011 });
  for (const x of [-W * 0.35, W * 0.35]) db.box('brass', 0.02, 0.02, 0.045, x, doorH - 0.05, dt + 0.02);
  db.build(pivot);
  const hit = hitBox(pivot, W, doorH, 0.08, 0, doorH / 2, 0.03);
  const door = new HingedDoor({ name: 'オーブン', pivot, axis: 'x', openAngle: 1.45, hitMeshes: [hit] });
  ctx.interactables.push(door);
  b.pop();
  return door;
}

/** エスプレッソマシン（ローカル座標：+z が手前、y=0 が天板面） */
export function coffeeMachine(ctx) {
  const { b } = ctx;
  b.box('darkSatin', 0.32, 0.4, 0.36, 0, 0.2, 0.2, { radius: 0.02 });
  b.box('plasticBlack', 0.26, 0.16, 0.1, 0, 0.12, 0.37);
  b.box('darkSatin', 0.32, 0.1, 0.14, 0, 0.36, 0.42, { radius: 0.015 });
  b.box('steel', 0.24, 0.012, 0.12, 0, 0.012, 0.42);
  b.cylinder('chrome', 0.03, 0.026, 0.05, 0, 0.285, 0.43, { segments: 16 });
  b.box('blackGlass', 0.14, 0.05, 0.005, 0, 0.37, 0.492);
  b.box('indicator', 0.02, 0.006, 0.002, 0.04, 0.37, 0.496, { uv: false });
  b.cylinder('ceramic', 0.035, 0.03, 0.065, 0, 0.05, 0.43, { segments: 20 });
  b.cylinder('chrome', 0.008, 0.008, 0.14, 0.12, 0.25, 0.44, { segments: 8, rotZ: 0.4 });
  ctx.interactables.push(new Inspectable({
    name: 'コーヒーマシン',
    description: 'エスプレッソマシン。抽出はまだできません。',
    hitMeshes: [hitBox(ctx.hitRoot(b), 0.34, 0.45, 0.5, 0, 0.22, 0.25)],
  }));
}
