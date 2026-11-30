import * as THREE from 'three';
import { Batcher } from '../Batcher.js';
import { HingedDoor, hitBox } from '../../interaction/Interactable.js';

// 寸法（m）
export const DIM = {
  counterTop: 0.92,   // 天板の上面の高さ
  topThick: 0.035,
  baseDepth: 0.62,
  toeKick: 0.1,
  upperY0: 1.48,
  upperY1: 2.5,
  upperDepth: 0.36,
  doorThick: 0.02,
};

/**
 * シェーカー扉（枠＋一段下がった鏡板）。現在の座標系で、前面が z=zFront の面に来る。
 * 扉の中心は (cx, cy)。
 */
export function shakerDoor(b, w, h, cx, cy, zFront, o = {}) {
  const mat = o.mat ?? 'walnut';
  const t = DIM.doorThick;
  const frame = Math.min(0.065, w * 0.2, h * 0.2);
  const zc = zFront - t / 2;
  // 縦框（左右）
  b.box(mat, frame, h, t, cx - w / 2 + frame / 2, cy, zc, { grain: 'v', radius: 0.002 });
  b.box(mat, frame, h, t, cx + w / 2 - frame / 2, cy, zc, { grain: 'v', radius: 0.002 });
  // 横框（上下）
  b.box(mat, w - frame * 2, frame, t, cx, cy + h / 2 - frame / 2, zc, { radius: 0.002 });
  b.box(mat, w - frame * 2, frame, t, cx, cy - h / 2 + frame / 2, zc, { radius: 0.002 });
  // 鏡板（少し奥）
  b.box(mat, w - frame * 2 + 0.002, h - frame * 2 + 0.002, t * 0.5, cx, cy, zFront - t * 0.75, { grain: 'v' });
  // 取っ手
  if (o.handle === 'h') {
    const len = Math.min(0.18, w * 0.4);
    b.box('darkMetal', len, 0.012, 0.012, cx, cy + (o.handleOffsetY ?? 0), zFront + 0.025, { radius: 0.005 });
    b.box('darkMetal', 0.01, 0.01, 0.025, cx - len / 2 + 0.01, cy + (o.handleOffsetY ?? 0), zFront + 0.0125);
    b.box('darkMetal', 0.01, 0.01, 0.025, cx + len / 2 - 0.01, cy + (o.handleOffsetY ?? 0), zFront + 0.0125);
  } else if (o.handle === 'v') {
    // 開けられる扉は、明るい真鍮の太めの取っ手にして目立たせる
    const len = o.handleLen ?? Math.min(0.22, h * 0.3);
    const hm = o.handleMat ?? 'darkMetal';
    const th = o.handleMat ? 0.02 : 0.012;
    const hx = cx + (o.handleSide === 'left' ? -1 : 1) * (w / 2 - frame / 2);
    const hy = o.handleY ?? cy;
    b.box(hm, th, len, th, hx, hy, zFront + 0.035, { radius: th * 0.45 });
    b.box(hm, th * 0.8, th * 0.8, 0.035, hx, hy - len / 2 + 0.02, zFront + 0.0175);
    b.box(hm, th * 0.8, th * 0.8, 0.035, hx, hy + len / 2 - 0.02, zFront + 0.0175);
  }
}

/** 引き出し前板（枠なしのシンプルな板＋横取っ手） */
function drawerFront(b, w, h, cx, cy, zFront) {
  b.box('walnut', w, h, DIM.doorThick, cx, cy, zFront - DIM.doorThick / 2, { radius: 0.003 });
  const len = Math.min(0.2, w * 0.4);
  b.box('darkMetal', len, 0.012, 0.012, cx, cy, zFront + 0.025, { radius: 0.005 });
  b.box('darkMetal', 0.01, 0.01, 0.025, cx - len / 2 + 0.01, cy, zFront + 0.0125);
  b.box('darkMetal', 0.01, 0.01, 0.025, cx + len / 2 - 0.01, cy, zFront + 0.0125);
}

/** 長さ len を幅 target 前後で等分した扉の配列を返す */
function splitDoors(len, target = 0.58) {
  const n = Math.max(1, Math.round(len / target));
  const w = len / n;
  return Array.from({ length: n }, (_, i) => ({ cx: w * (i + 0.5), w: w - 0.004 }));
}

/**
 * ベースキャビネットの列（ローカル座標：x=0..len が壁沿い、z=0 が壁、+z が手前、y=0 が床）。
 * 使う前に b.push(...) で壁に合わせた座標系を積んでおく。
 * @param {object} o {sink: {x, w, d}, endLeft, endRight, backsplash}
 */
export function baseRun(ctx, len, o = {}) {
  const { b } = ctx;
  const D = DIM.baseDepth;
  const front = D - 0.012; // 扉の前面
  const bodyH = DIM.counterTop - DIM.topThick - DIM.toeKick;

  // 台輪（奥まった黒い帯）
  b.box('darkSatin', len, DIM.toeKick, D - 0.08, len / 2, DIM.toeKick / 2, (D - 0.08) / 2);
  // 本体（扉の裏）。シンクの下は槽が見えるようにくり抜く（槽の底より下と、槽の前後だけ）
  const bD = D - 0.04;
  if (o.sink) {
    const s = o.sink;
    const x0 = s.x - s.w / 2, x1 = s.x + s.w / 2, z0 = 0.1, z1 = 0.1 + s.d;
    const yb = DIM.counterTop - DIM.topThick - 0.2;      // 槽の底
    b.box('walnutDark', x0, bodyH, bD, x0 / 2, DIM.toeKick + bodyH / 2, bD / 2);
    b.box('walnutDark', len - x1, bodyH, bD, (x1 + len) / 2, DIM.toeKick + bodyH / 2, bD / 2);
    const hLow = yb - DIM.toeKick - 0.01;
    b.box('walnutDark', s.w, hLow, bD, s.x, DIM.toeKick + hLow / 2, bD / 2);
    b.box('walnutDark', s.w, bodyH, z0, s.x, DIM.toeKick + bodyH / 2, z0 / 2);
    b.box('walnutDark', s.w, bodyH, bD - z1, s.x, DIM.toeKick + bodyH / 2, (z1 + bD) / 2);
  } else {
    b.box('walnutDark', len, bodyH, bD, len / 2, DIM.toeKick + bodyH / 2, bD / 2);
  }
  // 側板（見えている端）
  if (o.endLeft) b.box('walnut', 0.02, bodyH + DIM.toeKick, D, 0.01, (bodyH + DIM.toeKick) / 2, D / 2, { grain: 'v' });
  if (o.endRight) b.box('walnut', 0.02, bodyH + DIM.toeKick, D, len - 0.01, (bodyH + DIM.toeKick) / 2, D / 2, { grain: 'v' });

  // 引き出し段 + 扉段
  const drawerH = 0.16;
  const doorH = bodyH - drawerH - 0.012;
  for (const d of splitDoors(len)) {
    drawerFront(b, d.w, drawerH, d.cx, DIM.toeKick + doorH + 0.006 + drawerH / 2 + 0.003, front);
    shakerDoor(b, d.w, doorH, d.cx, DIM.toeKick + doorH / 2 + 0.003, front);
  }

  // 天板（シンク部分は穴を開ける）
  const ty = DIM.counterTop - DIM.topThick / 2;
  const tD = D + 0.025;
  const r = 0.006;
  if (o.sink) {
    const s = o.sink;
    const x0 = s.x - s.w / 2, x1 = s.x + s.w / 2;
    const z0 = 0.1, z1 = 0.1 + s.d;
    b.box('quartz', x0, DIM.topThick, tD, x0 / 2, ty, tD / 2, { radius: r });
    b.box('quartz', len - x1, DIM.topThick, tD, (x1 + len) / 2, ty, tD / 2, { radius: r });
    b.box('quartz', s.w, DIM.topThick, z0, s.x, ty, z0 / 2);
    b.box('quartz', s.w, DIM.topThick, tD - z1, s.x, ty, (z1 + tD) / 2, { radius: r });
    sinkBasin(ctx, s.x, (z0 + z1) / 2, s.w, s.d);
    ctx.addSurfaceLocal(0.02, x0 - 0.02, 0.02, tD - 0.02, DIM.counterTop, 'カウンター');
    ctx.addSurfaceLocal(x1 + 0.02, len - 0.02, 0.02, tD - 0.02, DIM.counterTop, 'カウンター');
  } else {
    b.box('quartz', len, DIM.topThick, tD, len / 2, ty, tD / 2, { radius: r });
    ctx.addSurfaceLocal(0.02, len - 0.02, 0.02, tD - 0.02, DIM.counterTop, 'カウンター');
  }

  // 壁面（バックスプラッシュ）
  if (o.backsplash !== false) {
    const h = DIM.upperY0 - DIM.counterTop;
    b.box('backsplash', len, h, 0.012, len / 2, DIM.counterTop + h / 2, 0.006);
  }

  // 接地影
  b.add('contactShadow', new THREE.PlaneGeometry(len + 0.1, D + 0.25), len / 2, 0.003, D / 2 + 0.02, { rotX: -Math.PI / 2, uv: false });

  // 当たり判定（ワールド座標の AABB）
  ctx.addColliderLocal(0, len, 0, D + 0.03);
}

/** シンクの槽（天板の穴の下） */
function sinkBasin(ctx, cx, cz, w, d) {
  const { b } = ctx;
  const depth = 0.2;
  const yTop = DIM.counterTop - DIM.topThick;
  const yb = yTop - depth;
  const t = 0.006;
  b.box('sinkSteel', w, t, d, cx, yb, cz);
  b.box('sinkSteel', w, depth, t, cx, yb + depth / 2, cz - d / 2);
  b.box('sinkSteel', w, depth, t, cx, yb + depth / 2, cz + d / 2);
  b.box('sinkSteel', t, depth, d, cx - w / 2, yb + depth / 2, cz);
  b.box('sinkSteel', t, depth, d, cx + w / 2, yb + depth / 2, cz);
  b.cylinder('darkMetal', 0.035, 0.035, 0.004, cx, yb + 0.004, cz, { segments: 16 });
  // 水栓（グースネック）
  const fx = cx, fz = cz - d / 2 - 0.05;
  b.cylinder('chrome', 0.024, 0.028, 0.06, fx, DIM.counterTop + 0.03, fz, { segments: 20 });
  b.cylinder('chrome', 0.014, 0.014, 0.3, fx, DIM.counterTop + 0.2, fz, { segments: 16 });
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(fx, DIM.counterTop + 0.35, fz),
    new THREE.Vector3(fx, DIM.counterTop + 0.5, fz + 0.12),
    new THREE.Vector3(fx, DIM.counterTop + 0.32, fz + 0.2),
  );
  b.add('chrome', new THREE.TubeGeometry(curve, 16, 0.013, 10, false), 0, 0, 0);
  b.cylinder('chrome', 0.016, 0.014, 0.05, fx, DIM.counterTop + 0.3, fz + 0.2, { segments: 14 });
  b.box('chrome', 0.012, 0.012, 0.09, fx + 0.035, DIM.counterTop + 0.22, fz + 0.03, { rotX: -0.4, radius: 0.005 });
  // 水の出口と、シンクの底（水道の水を流すのに使う。ワールド座標）
  ctx.sinkSpout = b.toWorld(fx, DIM.counterTop + 0.272, fz + 0.2);
  ctx.sinkBottom = b.toWorld(cx, yb + 0.004, cz);
}

/**
 * 吊り戸棚の列（下面にLED）。ローカル座標は baseRun と同じ。
 * @returns ライト用のワールド座標情報
 */
export function upperRun(ctx, len, o = {}) {
  const { b } = ctx;
  const d = DIM.upperDepth;
  const y0 = DIM.upperY0, y1 = DIM.upperY1;
  const h = y1 - y0;
  b.box('walnutDark', len, h, d - 0.02, len / 2, y0 + h / 2, (d - 0.02) / 2);
  for (const dd of splitDoors(len, 0.5)) {
    shakerDoor(b, dd.w, h - 0.004, dd.cx, y0 + h / 2, d, {});
  }
  if (o.endLeft) b.box('walnut', 0.02, h, d, 0.01, y0 + h / 2, d / 2, { grain: 'v' });
  if (o.endRight) b.box('walnut', 0.02, h, d, len - 0.01, y0 + h / 2, d / 2, { grain: 'v' });
  // 幕板とLEDライン
  b.box('walnut', len, 0.03, 0.02, len / 2, y0 - 0.015, d - 0.01);
  b.box('led', len - 0.06, 0.006, 0.014, len / 2, y0 - 0.004, d - 0.05, { uv: false });
  // 天井までの埋め板
  b.box('walnutDark', len, ctx.ceilingY - y1, 0.02, len / 2, (y1 + ctx.ceilingY) / 2, d - 0.03);

  return {
    center: b.toWorld(len / 2, y0 - 0.012, d - 0.12),
    along: b.dirWorld(1, 0, 0),
    length: len - 0.1,
  };
}

/**
 * 背の高い収納（観音開きで開く）。中に棚がある。
 * ローカル座標：x=0..w, z=0 が壁。
 */
export function tallPantry(ctx, w, h, d, name, fill) {
  const { b, root, M } = ctx;
  // 外箱（側板・天板・底板・背板）
  const t = 0.02;
  b.box('walnut', t, h, d, t / 2, h / 2, d / 2, { grain: 'v' });
  b.box('walnut', t, h, d, w - t / 2, h / 2, d / 2, { grain: 'v' });
  b.box('walnutDark', w, t, d, w / 2, h - t / 2, d / 2);
  b.box('darkSatin', w, DIM.toeKick, d - 0.05, w / 2, DIM.toeKick / 2, (d - 0.05) / 2);
  b.box('walnutDark', w, t, d, w / 2, DIM.toeKick + t / 2, d / 2);
  b.box('woodLight', w - t * 2, h - DIM.toeKick, 0.01, w / 2, (h + DIM.toeKick) / 2, 0.005);
  // 棚板
  const shelves = [0.55, 0.95, 1.35, 1.75];
  for (const y of shelves) b.box('woodLight', w - t * 2, 0.02, d - 0.06, w / 2, y, (d - 0.06) / 2 + 0.01);
  // 天井までの埋め板
  if (ctx.ceilingY - h > 0.01) b.box('walnutDark', w, ctx.ceilingY - h, 0.02, w / 2, (h + ctx.ceilingY) / 2, d - 0.03);
  if (fill) fill(b, { w, d, shelves });

  // 扉（左右2枚、蝶番は外側）
  const doorH = h - DIM.toeKick - 0.01;
  const doorW = w / 2 - 0.003;
  const doors = [];
  for (const side of [0, 1]) {
    const hingeX = side === 0 ? 0 : w;
    const pivot = new THREE.Group();
    const wp = b.toWorld(hingeX, DIM.toeKick + 0.005, d);
    pivot.position.copy(wp);
    pivot.quaternion.copy(b.quatWorld());
    root.add(pivot);
    const db = new Batcher(M);
    const dir = side === 0 ? 1 : -1;
    shakerDoor(db, doorW, doorH, dir * doorW / 2, doorH / 2, 0.0, {
      handle: 'v', handleSide: side === 0 ? 'right' : 'left', handleY: 1.05, handleLen: 0.42, handleMat: 'brass',
    });
    db.build(pivot);
    const hit = hitBox(pivot, doorW, doorH, 0.04, dir * doorW / 2, doorH / 2, -0.01);
    const door = new HingedDoor({
      name, pivot, axis: 'y', openAngle: side === 0 ? -1.75 : 1.75, hitMeshes: [hit],
    });
    doors.push(door);
    ctx.interactables.push(door);
  }
  doors[0].linked.push(doors[1]);
  doors[1].linked.push(doors[0]);
  ctx.addColliderLocal(0, w, 0, d + 0.02);
  return doors;
}

/**
 * アイランドキッチン（ワールド座標で中心 cx, cz、幅 w（x）、奥行 l（z））。
 * ローカル座標：-z 側に木の作業台、+z 側に IHコンロとオーブン。
 * rotY = Math.PI で向きを逆にできる（作業台を冷蔵庫側＝ワールドの +z 側に向ける）。
 */
export function island(ctx, cx, cz, w, l, rotY = 0) {
  const { b } = ctx;
  const H = DIM.counterTop;
  const bodyH = H - 0.04 - DIM.toeKick;
  b.push(cx, 0, cz, rotY);

  // 台輪・本体
  b.box('darkSatin', w - 0.1, DIM.toeKick, l - 0.1, 0, DIM.toeKick / 2, 0);
  b.box('walnutDark', w - 0.04, bodyH, l - 0.04, 0, DIM.toeKick + bodyH / 2, 0);

  // 側面の扉（-z 面・±x 面）
  const yDoor = DIM.toeKick + bodyH / 2;
  b.push(0, 0, 0, Math.PI); // -z 面を手前にした座標系
  for (const d of splitDoors(w - 0.04, 0.48)) shakerDoor(b, d.w, bodyH - 0.006, d.cx - (w - 0.04) / 2, yDoor, l / 2);
  b.pop();
  for (const sgn of [-1, 1]) {
    b.push(0, 0, 0, sgn * Math.PI / 2);
    for (const d of splitDoors(l - 0.04, 0.5)) shakerDoor(b, d.w, bodyH - 0.006, d.cx - (l - 0.04) / 2, yDoor, w / 2);
    b.pop();
  }
  // +z 面：オーブンの左右に扉
  const ovenW = 0.62;
  const sideW = (w - 0.04 - ovenW) / 2;
  shakerDoor(b, sideW - 0.004, bodyH - 0.006, -(ovenW + sideW) / 2, yDoor, l / 2);
  shakerDoor(b, sideW - 0.004, bodyH - 0.006, (ovenW + sideW) / 2, yDoor, l / 2);

  // 天板（大理石・面取り）
  const topY = H - 0.02;
  b.box('marble', w + 0.06, 0.04, l + 0.06, 0, topY, 0, { radius: 0.01 });
  // 木の作業台（手前の縁ぎりぎりまで。立って切る人の目の前に来るように）
  const tableW = w - 0.24, tableD = l * 0.42;
  const tableZ = -l / 2 + 0.05 + tableD / 2;
  b.box('woodLight', tableW, 0.03, tableD, 0, H + 0.015, tableZ, { radius: 0.006 });
  ctx.addSurfaceLocal(-w / 2, w / 2, -l / 2, l / 2, H, 'アイランド');
  ctx.addSurfaceLocal(-tableW / 2, tableW / 2, tableZ - tableD / 2, tableZ + tableD / 2, H + 0.03, '木の作業台');
  // IHコンロ（黒いガラス、オーブンの真上）
  // IHコンロ（大きめ：2倍のフライパン・鍋がゆったり置ける）
  const ckZ = l / 2 - 0.44;
  const BURNERS = [[-0.28, -0.16, 0.15], [0.28, -0.16, 0.14], [-0.28, 0.17, 0.13], [0.28, 0.17, 0.15]];
  b.box('blackGlass', 1.12, 0.008, 0.74, 0, H + 0.004, ckZ, { radius: 0.004 });
  for (const [x, z, r] of BURNERS) {
    b.add('darkMetal', new THREE.TorusGeometry(r, 0.0028, 4, 48), x, H + 0.0085, ckZ + z, { rotX: -Math.PI / 2 });
    b.add('darkMetal', new THREE.TorusGeometry(r * 0.45, 0.002, 4, 32), x, H + 0.0085, ckZ + z, { rotX: -Math.PI / 2 });
  }
  b.box('darkMetal', 0.34, 0.0015, 0.035, 0, H + 0.0085, ckZ + 0.33);

  // 接地影
  b.add('contactShadow', new THREE.PlaneGeometry(w + 0.5, l + 0.5), 0, 0.003, 0, { rotX: -Math.PI / 2, uv: false });

  const out = {
    cooktop: b.toWorld(0, H + 0.01, ckZ),
    // IH の4口（ワールド座標、ガラス面の高さ）と、コンロの向き（ローカル -z がワールドで向く方向の角度）
    burners: BURNERS.map(([x, z]) => b.toWorld(x, H + 0.008, ckZ + z)),
    rotY,
    board: b.toWorld(0, H + 0.03, tableZ),
    boardSize: { w: tableW, d: tableD },
    // 作業台の手前の縁（立つ側）の中心
    tableFront: b.toWorld(0, H + 0.03, tableZ - tableD / 2),
    ovenFront: b.toWorld(0, 0, l / 2),
    ovenRot: rotY,
    ovenWidth: ovenW,
    bodyH,
  };
  b.pop();
  ctx.addCollider(cx - w / 2 - 0.03, cx + w / 2 + 0.03, cz - l / 2 - 0.03, cz + l / 2 + 0.03);
  return out;
}
