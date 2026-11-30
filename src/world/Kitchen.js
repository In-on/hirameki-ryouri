import * as THREE from 'three';
import { Batcher } from './Batcher.js';
import { baseRun, upperRun, tallPantry, island, DIM } from './props/Cabinetry.js';
import { dining } from './props/Dining.js';
import { fridge, oven, coffeeMachine } from './props/Appliances.js';
import {
  spiceRack, counterItems, dishShelving, trashCan, floorPlant, painting, bigWindow, exitDoor,
} from './props/Decor.js';
import { Inspectable, hitBox } from '../interaction/Interactable.js';
import { rng } from '../materials/noise.js';
import { buildCuttingBoard, BOARD } from '../cooking/Tools.js';

/** 部屋の寸法（m）。原点は床の中心付近。-z が「正面（レンガの壁）」 */
export const ROOM = { x0: -3.6, x1: 3.6, z0: -8.4, z1: 5.0, ceiling: 2.8, recessCeiling: 3.05 };
/** キッチン部分の奥の端（ここより -z 側はダイニング。以前の正面の壁はなくした） */
export const KITCHEN_Z0 = -4.2;
const RECESS = { x0: -2.1, x1: 2.1, z0: -3.2, z1: 1.4 };
export const WINDOW = { z0: 1.75, z1: 4.85, h: 2.7 };

/**
 * キッチン全体を組み立てる。
 * 拡張しやすいよう、部屋の殻・設備・小物・照明の配置を関数ごとに分けている。
 * @returns {{ root, colliders, interactables, lightSpec, spawn, anchors }}
 */
export function buildKitchen(M) {
  const root = new THREE.Group();
  root.name = 'Kitchen';
  const b = new Batcher(M);
  const colliders = [];
  const interactables = [];
  const surfaces = []; // 食材を置ける水平面（ワールド座標の矩形と高さ）

  const ctx = {
    b, M, root, interactables, colliders,
    ceilingY: ROOM.ceiling,
    addCollider(x0, x1, z0, z1) { colliders.push({ x0, x1, z0, z1 }); },
    /** 現在の座標系の矩形を「物を置ける面」として登録 */
    addSurfaceLocal(lx0, lx1, lz0, lz1, y, name = '作業台') {
      const pts = [[lx0, lz0], [lx1, lz0], [lx0, lz1], [lx1, lz1]].map(([x, z]) => b.toWorld(x, 0, z));
      surfaces.push({
        name, y,
        x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)),
        z0: Math.min(...pts.map((p) => p.z)), z1: Math.max(...pts.map((p) => p.z)),
      });
    },
    surfaces,
    /** 現在の座標系の矩形 → ワールドの AABB として登録 */
    addColliderLocal(lx0, lx1, lz0, lz1) {
      const pts = [[lx0, lz0], [lx1, lz0], [lx0, lz1], [lx1, lz1]].map(([x, z]) => b.toWorld(x, 0, z));
      colliders.push({
        x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)),
        z0: Math.min(...pts.map((p) => p.z)), z1: Math.max(...pts.map((p) => p.z)),
      });
    },
    /** 現在の座標系に合わせた空の Group（当たり判定の置き場） */
    hitRoot(batcher) {
      const g = new THREE.Group();
      g.position.copy(batcher.toWorld(0, 0, 0));
      g.quaternion.copy(batcher.quatWorld());
      root.add(g);
      return g;
    },
  };

  const lightSpec = { underCabinet: [], downlights: [] };

  buildShell(ctx);
  buildCeiling(ctx, lightSpec);

  // ---------------- 左の壁沿い（コーヒー・調味料） ----------------
  const leftLen = 1.4 - KITCHEN_Z0; // z=1.4 → -4.2（その先はダイニングなので端に側板）
  b.push(ROOM.x0, 0, 1.4, Math.PI / 2);
  baseRun(ctx, leftLen, { endLeft: true, endRight: true });
  lightSpec.underCabinet.push({ ...upperRun(ctx, leftLen, { endLeft: true, endRight: true }), important: true });
  b.pop();
  b.push(ROOM.x0 + 0.05, DIM.counterTop, -3.45, Math.PI / 2); coffeeMachine(ctx); b.pop();
  b.push(ROOM.x0, 0, -2.05, Math.PI / 2); spiceRack(ctx, 0.9); b.pop();
  b.push(ROOM.x0, 0, -0.75, Math.PI / 2); counterItems(ctx, 'canisters'); b.pop();
  b.push(ROOM.x0, 0, 0.55, Math.PI / 2); counterItems(ctx, 'boards'); b.pop();
  b.push(ROOM.x0, 0, 1.0, Math.PI / 2); counterItems(ctx, 'bowl'); b.pop();

  // ---------------- 右の壁沿い（シンク） ----------------
  const rightLen = 1.4 - KITCHEN_Z0;
  const sinkAt = -0.8 - KITCHEN_Z0;
  b.push(ROOM.x1, 0, KITCHEN_Z0, -Math.PI / 2);
  baseRun(ctx, rightLen, { endLeft: true, endRight: true, sink: { x: sinkAt, w: 0.72, d: 0.42 } });
  lightSpec.underCabinet.push({ ...upperRun(ctx, rightLen, { endLeft: true, endRight: true }), important: true });
  b.pop();
  b.push(ROOM.x1, 0, -2.75, -Math.PI / 2); counterItems(ctx, 'boards'); b.pop();
  b.push(ROOM.x1, 0, 0.45, -Math.PI / 2); counterItems(ctx, 'crock'); b.pop();
  const sinkWorld = new THREE.Vector3(ROOM.x1 - 0.31, DIM.counterTop, -0.8);
  // シンクの当たり判定（水道の操作は Sink.js が受け持つ）
  const sinkHit = hitBox(root, 0.5, 0.45, 0.75, sinkWorld.x, sinkWorld.y + 0.05, sinkWorld.z);

  // ---------------- キッチンとダイニングの境目：左右に以前の戸棚を戻す（真ん中は通り道） ----------------
  const cornerLen = (ROOM.x1 - DIM.baseDepth) - 1.85; // 左右とも 1.13m
  for (const [x, ends] of [[ROOM.x0 + DIM.baseDepth, {}], [1.85, {}]]) {
    b.push(x, 0, KITCHEN_Z0, 0);
    baseRun(ctx, cornerLen, ends);
    const u = upperRun(ctx, cornerLen, ends);
    lightSpec.underCabinet.push({ ...u, important: false });
    b.pop();
  }
  b.push(-1.85, 0, KITCHEN_Z0, 0);
  tallPantry(ctx, 1.0, 2.45, 0.62, '食材棚', fillPantry);
  b.pop();
  b.push(0.85, 0, KITCHEN_Z0, 0);
  tallPantry(ctx, 1.0, 2.45, 0.62, '収納（調理器具）', fillCookware);
  b.pop();
  // 戸棚の裏（ダイニング側）は壁にする。真ん中 1.7m は通り道
  {
    const H = ROOM.ceiling, t = 0.1, zw = KITCHEN_Z0 - t / 2;
    for (const [xa, xb2] of [[ROOM.x0, -0.85], [0.85, ROOM.x1]]) {
      const w = xb2 - xa, cx = (xa + xb2) / 2;
      b.box('plaster', w, H, t, cx, H / 2, zw);
      b.box('walnutDark', w, 0.08, 0.015, cx, 0.04, KITCHEN_Z0 - t - 0.0075); // 幅木
      // 通り道の側の小口（木の枠）
      const ex = xa === ROOM.x0 ? xb2 : xa;
      b.box('walnut', 0.04, H, t + 0.66, ex, H / 2, KITCHEN_Z0 + 0.28, { grain: 'v' });
      ctx.addCollider(xa, xb2, KITCHEN_Z0 - t, KITCHEN_Z0);
    }
    b.box('walnutDark', 1.7 + 0.08, 0.3, t + 0.66, 0, H - 0.15, KITCHEN_Z0 + 0.28); // 通り道の上の梁
  }

  // ---------------- ダイニング（キッチンの奥に広げた場所） ----------------
  const din = dining(ctx, 0, -6.45, ROOM.z0, ROOM.ceiling);
  interactables.push(new Inspectable({
    name: 'ダイニングテーブル', description: 'お皿に盛り付けた料理をここに置くと、審査員が味・火の通り・見た目などを採点します。',
    hitMeshes: [hitBox(root, 1.9, 0.04, 0.9, din.tableTop.x, din.tableTop.y, din.tableTop.z)],
  }));
  interactables[interactables.length - 1].kind = 'surface';

  // ---------------- アイランド ----------------
  // 向きを逆にして、木の作業台とまな板を冷蔵庫側（+z）に向ける。IH とオーブンはレンガの壁側
  const isl = island(ctx, 0, -0.4, 1.9, 2.6, Math.PI);
  oven(ctx, isl.ovenFront, isl.ovenWidth, isl.bodyH, isl.ovenRot);
  const ih = new Inspectable({
    name: 'IHコンロ', description: 'IHコンロ。フライパンと鍋がのっています。フライパンや鍋を狙って「調理」で火加減を変えられます。',
    hitMeshes: [hitBox(root, 1.14, 0.04, 0.76, isl.cooktop.x, isl.cooktop.y, isl.cooktop.z)],
  });
  const table = new Inspectable({
    name: '作業台', description: '木の作業台。まな板の上に食材を置き、包丁を持って「切る」と切れます。',
    hitMeshes: [hitBox(root, isl.boardSize.w, 0.04, isl.boardSize.d, isl.board.x, isl.board.y, isl.board.z)],
  });
  // 物を持っている時は、狙っても「置く」を優先する面
  ih.kind = 'surface';
  table.kind = 'surface';
  interactables.push(ih, table);
  // まな板（第3段階）。包丁はその右に置く（ItemSystem が作る）
  // まな板は作業台の手前の縁近く（立って切る位置の目の前）。包丁はその右
  const boardZ = isl.tableFront.z - 0.03 - BOARD.d / 2;
  const cutting = buildCuttingBoard(root, surfaces, isl.board.x - 0.1, isl.board.y, boardZ);
  const knifeSpot = { position: new THREE.Vector3(isl.board.x + 0.6, isl.board.y, boardZ), yaw: Math.PI / 2 };

  // ---------------- 奥の壁（冷蔵庫・食器棚・出入口） ----------------
  b.push(-1.85, 0, ROOM.z1, Math.PI); const fridgeInfo = fridge(ctx); b.pop();
  b.push(0.95, 0, ROOM.z1, Math.PI); dishShelving(ctx, 2.75); b.pop();
  b.push(2.75, 0, ROOM.z1, Math.PI); exitDoor(ctx, 0.9, 2.15); b.pop();

  // ---------------- ダイニング・窓 ----------------
  // 左の壁の大きな窓（z 1.75〜4.85、床から 2.7m）
  b.push(ROOM.x0, 0, WINDOW.z1, Math.PI / 2); bigWindow(ctx, WINDOW.z1 - WINDOW.z0, WINDOW.h); b.pop();
  trashCan(ctx, 3.25, 1.65);
  floorPlant(ctx, 3.2, 4.6, 'monstera');
  b.push(ROOM.x1, 1.55, 3.0, -Math.PI / 2); painting(ctx, 0.62, 0.46); b.pop();

  b.build(root, { noShadow: ['led', 'downlight', 'pendantGlass', 'shelfLed', 'indicator', 'leaf', 'leafFig', 'leafMonstera', 'windowGlass', 'jarGlass'] });

  return {
    root,
    colliders,
    interactables,
    surfaces,
    fridge: fridgeInfo,
    lightSpec,
    spawn: { position: new THREE.Vector3(1.25, 0, 3.75), yaw: Math.atan2(1.25, 4.15) },
    cuttingBoard: cutting,
    knifeSpot,
    burners: isl.burners,
    sink: { spout: ctx.sinkSpout, bottom: ctx.sinkBottom, hit: sinkHit },
    diningTable: din.tableTop,
    // 炊飯器（水道の手前のカウンター。正面は部屋の中央向き）
    riceCookerSpot: { position: new THREE.Vector3(ROOM.x1 - 0.32, DIM.counterTop, 0.02), yaw: -Math.PI / 2 },
    // おかいもの（コンビニ）へのドア：奥の壁の出入口の前
    shopDoor: new THREE.Vector3(2.75 - 0.45, 0, ROOM.z1), // exitDoor は x=2.75 から -x へ幅0.9m
    // 通り道の暖簾を掛ける所（梁のキッチン側の下）
    noren: { x: 0, y: ROOM.ceiling - 0.3, z: KITCHEN_Z0 + 0.28 + 0.38 + 0.03, width: 1.62 },
    plateSpot: new THREE.Vector3(ROOM.x1 - 0.34, DIM.counterTop, -3.45), // お皿置き場（右のカウンターの奥）
    anchors: { cooktop: isl.cooktop, board: isl.board, sink: sinkWorld },
  };
}

// ---------------------------------------------------------------------------

function buildShell(ctx) {
  const { b } = ctx;
  const W = ROOM.x1 - ROOM.x0, L = ROOM.z1 - ROOM.z0;
  const cx = (ROOM.x0 + ROOM.x1) / 2, cz = (ROOM.z0 + ROOM.z1) / 2;
  const H = ROOM.ceiling;
  const t = 0.12;
  // 床
  b.box('floor', W + 0.2, 0.04, L + 0.2, cx, -0.02, cz);
  // 壁
  b.box('plaster', W + 2 * t, H, t, cx, H / 2, ROOM.z0 - t / 2);
  b.box('plaster', W + 2 * t, H, t, cx, H / 2, ROOM.z1 + t / 2);
  b.box('plaster', t, H, L, ROOM.x1 + t / 2, H / 2, cz);
  // 左の壁は窓（z 2.1〜3.9、高さ 2.3）を開ける
  const wz0 = WINDOW.z0, wz1 = WINDOW.z1, wh = WINDOW.h;
  b.box('plaster', t, H, wz0 - ROOM.z0, ROOM.x0 - t / 2, H / 2, (ROOM.z0 + wz0) / 2);
  b.box('plaster', t, H, ROOM.z1 - wz1, ROOM.x0 - t / 2, H / 2, (wz1 + ROOM.z1) / 2);
  b.box('plaster', t, H - wh, wz1 - wz0, ROOM.x0 - t / 2, (wh + H) / 2, (wz0 + wz1) / 2);
  // 幅木
  const bb = 0.08;
  b.box('walnutDark', W, bb, 0.015, cx, bb / 2, ROOM.z0 + 0.0075);
  b.box('walnutDark', W, bb, 0.015, cx, bb / 2, ROOM.z1 - 0.0075);
  b.box('walnutDark', 0.015, bb, L, ROOM.x1 - 0.0075, bb / 2, cz);
  b.box('walnutDark', 0.015, bb, wz0 - ROOM.z0, ROOM.x0 + 0.0075, bb / 2, (ROOM.z0 + wz0) / 2);
  b.box('walnutDark', 0.015, bb, ROOM.z1 - wz1, ROOM.x0 + 0.0075, bb / 2, (wz1 + ROOM.z1) / 2);
  ctx.addCollider(ROOM.x0 - 1, ROOM.x0, ROOM.z0 - 1, ROOM.z1 + 1);
  ctx.addCollider(ROOM.x1, ROOM.x1 + 1, ROOM.z0 - 1, ROOM.z1 + 1);
  ctx.addCollider(ROOM.x0 - 1, ROOM.x1 + 1, ROOM.z0 - 1, ROOM.z0);
  ctx.addCollider(ROOM.x0 - 1, ROOM.x1 + 1, ROOM.z1, ROOM.z1 + 1);
}

/** 折り上げ天井（中央が一段高く、縁に間接照明）とダウンライト */
function buildCeiling(ctx, lightSpec) {
  const { b } = ctx;
  const H = ROOM.ceiling, H2 = ROOM.recessCeiling;
  const th = 0.06;
  const W = ROOM.x1 - ROOM.x0;
  const cx = (ROOM.x0 + ROOM.x1) / 2;
  const r = RECESS;
  // 外周の天井（穴の周り4枚）
  b.box('ceiling', W, th, r.z0 - ROOM.z0, cx, H + th / 2, (ROOM.z0 + r.z0) / 2);
  b.box('ceiling', W, th, ROOM.z1 - r.z1, cx, H + th / 2, (r.z1 + ROOM.z1) / 2);
  b.box('ceiling', r.x0 - ROOM.x0, th, r.z1 - r.z0, (ROOM.x0 + r.x0) / 2, H + th / 2, (r.z0 + r.z1) / 2);
  b.box('ceiling', ROOM.x1 - r.x1, th, r.z1 - r.z0, (r.x1 + ROOM.x1) / 2, H + th / 2, (r.z0 + r.z1) / 2);
  // 折り上げ部分
  const rw = r.x1 - r.x0, rl = r.z1 - r.z0;
  const rcx = (r.x0 + r.x1) / 2, rcz = (r.z0 + r.z1) / 2;
  b.box('coveCeiling', rw, th, rl, rcx, H2 + th / 2, rcz);
  const fh = H2 - H;
  b.box('ceiling', rw, fh, 0.02, rcx, H + fh / 2, r.z0 - 0.01);
  b.box('ceiling', rw, fh, 0.02, rcx, H + fh / 2, r.z1 + 0.01);
  b.box('ceiling', 0.02, fh, rl, r.x0 - 0.01, H + fh / 2, rcz);
  b.box('ceiling', 0.02, fh, rl, r.x1 + 0.01, H + fh / 2, rcz);
  // 間接照明のLEDライン（折り上げの内側の縁）
  const ly = H2 - 0.05, inset = 0.03;
  b.box('led', rw - 0.1, 0.012, 0.012, rcx, ly, r.z0 + inset, { uv: false });
  b.box('led', rw - 0.1, 0.012, 0.012, rcx, ly, r.z1 - inset, { uv: false });
  b.box('led', 0.012, 0.012, rl - 0.1, r.x0 + inset, ly, rcz, { uv: false });
  b.box('led', 0.012, 0.012, rl - 0.1, r.x1 - inset, ly, rcz, { uv: false });
  lightSpec.cove = { center: new THREE.Vector3(rcx, H2 - 0.02, rcz), width: rw - 0.2, length: rl - 0.2 };

  // ダウンライト
  const dl = (x, z, y = H) => {
    b.cylinder('chrome', 0.06, 0.06, 0.008, x, y - 0.004, z, { segments: 24, uv: false });
    b.cylinder('downlight', 0.045, 0.045, 0.01, x, y - 0.006, z, { segments: 24, uv: false });
    lightSpec.downlights.push(new THREE.Vector3(x, y - 0.01, z));
  };
  for (const z of [-3.5, -2.0, -0.5, 1.0]) { dl(-3.05, z); dl(3.05, z); }
  // ダイニングの天井（テーブルの上はペンダント照明）
  for (const x of [-2.4, 2.4]) for (const z of [-5.4, -7.5]) dl(x, z);
  for (const x of [-2.0, 0, 2.0]) { dl(x, 2.4); dl(x, 4.1); }
  for (const x of [-0.55, 0.55]) for (const z of [-1.3, 0.3]) dl(x, z, H2);
}

/** 正面のレンガ（ヘリンボーン）の壁パネルと木の額縁 */
function brickFeature(ctx) {
  const { b } = ctx;
  const z = ROOM.z0;
  const w = 1.7, h = 2.45;
  b.box('brick', w - 0.08, h - 0.04, 0.03, 0, (h - 0.04) / 2, z + 0.015);
  b.box('walnut', 0.05, h, 0.06, -w / 2 + 0.025, h / 2, z + 0.03, { grain: 'v' });
  b.box('walnut', 0.05, h, 0.06, w / 2 - 0.025, h / 2, z + 0.03, { grain: 'v' });
  b.box('walnut', w, 0.06, 0.06, 0, h - 0.03, z + 0.03);
  b.box('walnutDark', w, ROOM.ceiling - h, 0.02, 0, (h + ROOM.ceiling) / 2, z + 0.01);
}

/** 食材棚の中身（瓶・袋・箱）。第2段階で本物の食材に置き換える */
function fillPantry(b, { w, d, shelves }) {
  const r = rng(21);
  const colors = ['spiceWhite', 'spiceYellow', 'spiceBrown', 'spiceOrange', 'spiceRed', 'spiceGreen'];
  for (const y of shelves.slice(0, 3)) {
    let x = 0.08;
    while (x < w - 0.1) {
      if (r() < 0.6) {
        const rad = 0.045 + r() * 0.02, h = 0.14 + r() * 0.1;
        b.cylinder('jarGlass', rad, rad, h, x, y + 0.01 + h / 2, d * 0.45, { segments: 16, uv: false });
        b.add(colors[Math.floor(r() * colors.length)], new THREE.CylinderGeometry(rad - 0.004, rad - 0.004, h * 0.7, 12), x, y + 0.01 + h * 0.35, d * 0.45, { uv: false });
        b.cylinder('woodLight', rad + 0.002, rad + 0.002, 0.02, x, y + 0.02 + h, d * 0.45, { segments: 16 });
        x += rad * 2 + 0.03;
      } else {
        const bw = 0.12 + r() * 0.08, bh = 0.18 + r() * 0.1;
        b.box(r() < 0.5 ? 'fabric' : 'ceramicCream', bw, bh, 0.08, x + bw / 2 - 0.04, y + 0.01 + bh / 2, d * 0.45, { radius: 0.01 });
        x += bw + 0.03;
      }
    }
  }
}

/** 収納の中身（鍋・フライパン） */
function fillCookware(b, { w, d, shelves }) {
  for (const [i, y] of shelves.slice(0, 3).entries()) {
    for (let k = 0; k < 2; k++) {
      const x = 0.27 + k * 0.46;
      const rad = 0.12 + ((i + k) % 2) * 0.03;
      const h = i === 1 ? 0.06 : 0.14;
      b.cylinder('steel', rad, rad * 0.95, h, x, y + 0.01 + h / 2, d * 0.45, { segments: 28, open: false });
      b.cylinder('darkMetal', rad - 0.01, rad - 0.01, 0.003, x, y + 0.012 + h, d * 0.45, { segments: 28 });
      b.box('darkMetal', 0.022, 0.018, 0.16, x, y + 0.01 + h * 0.8, d * 0.45 + rad + 0.07, { radius: 0.006 });
    }
  }
}
