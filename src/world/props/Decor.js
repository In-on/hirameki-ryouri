import * as THREE from 'three';
import { Inspectable, hitBox } from '../../interaction/Interactable.js';
import { DIM, shakerDoor } from './Cabinetry.js';
import { rng } from '../../materials/noise.js';
import { figWidth, monsteraWidth } from '../../materials/plantTextures.js';

// ---------------------------------------------------------------------------
// 食器・瓶などの小物（ローカル座標で配置）
// ---------------------------------------------------------------------------

/** ろくろで回したような形（ボウル・カップ・瓶）を点列から作る */
function lathe(points, segments = 24) {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments);
}

const bowlGeo = () => lathe([[0.001, 0], [0.04, 0.002], [0.07, 0.025], [0.085, 0.06], [0.08, 0.062], [0.065, 0.03], [0.035, 0.008], [0.001, 0.006]]);
const cupGeo = () => lathe([[0.001, 0], [0.035, 0], [0.04, 0.08], [0.037, 0.08], [0.032, 0.006], [0.001, 0.006]], 20);

function plateStack(b, x, y, z, n = 5, r = 0.13) {
  for (let i = 0; i < n; i++) {
    b.add('ceramic', lathe([[0.001, 0], [r * 0.6, 0], [r, 0.015], [r - 0.004, 0.017], [r * 0.6, 0.005], [0.001, 0.005]], 28), x, y + i * 0.017, z, { uv: false });
  }
}

/** 調味料の小瓶（中身の色つき） */
function spiceJar(b, x, y, z, color) {
  b.cylinder('jarGlass', 0.028, 0.028, 0.1, x, y + 0.05, z, { segments: 16, uv: false });
  b.add(color, new THREE.CylinderGeometry(0.025, 0.025, 0.07, 12), x, y + 0.037, z, { uv: false });
  b.cylinder('plasticBlack', 0.029, 0.029, 0.022, x, y + 0.111, z, { segments: 16, uv: false });
}

/** 調味料棚（壁付けの2段の木の棚）。ローカル：x 中心、z=0 が壁、y=0 が床 */
export function spiceRack(ctx, len = 0.9) {
  const { b } = ctx;
  const ys = [1.12, 1.3];
  b.box('woodLight', 0.02, 0.28, 0.12, -len / 2, 1.24, 0.06, { grain: 'v' });
  b.box('woodLight', 0.02, 0.28, 0.12, len / 2, 1.24, 0.06, { grain: 'v' });
  const colors = ['spiceRed', 'spiceYellow', 'spiceBrown', 'spiceGreen', 'spiceWhite', 'spiceOrange', 'spiceBlack'];
  const r = rng(5);
  for (const y of ys) {
    b.box('woodLight', len, 0.018, 0.12, 0, y, 0.06);
    b.box('woodLight', len, 0.025, 0.006, 0, y + 0.02, 0.117);
    const n = Math.floor(len / 0.075);
    for (let i = 0; i < n; i++) {
      spiceJar(b, -len / 2 + 0.05 + i * ((len - 0.1) / (n - 1)), y + 0.009, 0.055, colors[Math.floor(r() * colors.length)]);
    }
  }
  ctx.interactables.push(new Inspectable({
    name: '調味料棚',
    description: '塩・砂糖・コショウ・唐辛子などのスパイス。第5段階で味付けに使えるようになります。',
    hitMeshes: [hitBox(ctx.hitRoot(b), len, 0.3, 0.14, 0, 1.24, 0.07)],
  }));
}

/** 陶器のキャニスター（木のふた）とまな板 */
export function counterItems(ctx, kind) {
  const { b } = ctx;
  const y = DIM.counterTop;
  if (kind === 'canisters') {
    const sizes = [[0.065, 0.2], [0.06, 0.16], [0.055, 0.12]];
    sizes.forEach(([r, h], i) => {
      const x = i * 0.15;
      b.cylinder('ceramicCream', r, r, h, x, y + h / 2, 0.15, { segments: 24, uv: false });
      b.cylinder('woodLight', r + 0.003, r + 0.003, 0.025, x, y + h + 0.012, 0.15, { segments: 24 });
      b.cylinder('woodLight', 0.012, 0.012, 0.02, x, y + h + 0.032, 0.15, { segments: 10 });
    });
  } else if (kind === 'boards') {
    b.box('woodLight', 0.34, 0.45, 0.02, 0, y + 0.225, 0.06, { rotX: -0.12, radius: 0.008, grain: 'v' });
    b.box('walnut', 0.26, 0.38, 0.022, 0.2, y + 0.19, 0.075, { rotX: -0.14, radius: 0.008, grain: 'v' });
    b.cylinder('darkMetal', 0.012, 0.012, 0.024, 0, y + 0.42, 0.04, { rotX: Math.PI / 2 - 0.12, segments: 10 });
  } else if (kind === 'crock') {
    b.add('ceramicDark', lathe([[0.001, 0], [0.06, 0], [0.065, 0.16], [0.06, 0.16], [0.055, 0.01], [0.001, 0.01]], 24), 0, y, 0.2, { uv: false });
    const r = rng(9);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const mat = i % 2 ? 'woodLight' : 'darkMetal';
      b.cylinder(mat, 0.006, 0.008, 0.3, Math.cos(a) * 0.025, y + 0.2, 0.2 + Math.sin(a) * 0.025, {
        rotX: Math.sin(a) * 0.18, rotZ: -Math.cos(a) * 0.18, segments: 6,
      });
      b.box(mat, 0.05, 0.08, 0.008, Math.cos(a) * 0.045, y + 0.37 + r() * 0.02, 0.2 + Math.sin(a) * 0.045, { rotY: a });
    }
  } else if (kind === 'bowl') {
    b.add('ceramicCream', bowlGeo(), 0, y, 0.25, { uv: false, scaleX: 1.6, scaleY: 1.4, scaleZ: 1.6 });
  }
}

/** 食器棚（下は扉付き収納、上はLED付きのオープン棚）。ローカル：x=0..len、z=0 が壁 */
export function dishShelving(ctx, len) {
  const { b } = ctx;
  const D = 0.42;
  // 下段の収納
  const bodyH = DIM.counterTop - DIM.topThick - DIM.toeKick;
  b.box('darkSatin', len, DIM.toeKick, D - 0.06, len / 2, DIM.toeKick / 2, (D - 0.06) / 2);
  b.box('walnutDark', len, bodyH, D - 0.03, len / 2, DIM.toeKick + bodyH / 2, (D - 0.03) / 2);
  const n = Math.max(1, Math.round(len / 0.6));
  for (let i = 0; i < n; i++) {
    const w = len / n;
    shakerDoor(b, w - 0.004, bodyH - 0.006, w * (i + 0.5), DIM.toeKick + bodyH / 2, D - 0.01, { handle: 'h', handleOffsetY: bodyH / 2 - 0.08 });
  }
  b.box('quartz', len + 0.02, DIM.topThick, D + 0.02, len / 2, DIM.counterTop - DIM.topThick / 2, (D + 0.02) / 2, { radius: 0.006 });
  ctx.addSurfaceLocal(0.04, len - 0.04, 0.05, D, DIM.counterTop, '食器棚の天板');

  // 上段のオープン棚
  const y0 = DIM.counterTop, y1 = ctx.ceilingY;
  b.box('walnutDark', len, y1 - y0, 0.015, len / 2, (y0 + y1) / 2, 0.0075);
  b.box('walnut', 0.03, y1 - y0, D - 0.04, 0.015, (y0 + y1) / 2, (D - 0.04) / 2, { grain: 'v' });
  b.box('walnut', 0.03, y1 - y0, D - 0.04, len - 0.015, (y0 + y1) / 2, (D - 0.04) / 2, { grain: 'v' });
  const shelfYs = [1.3, 1.68, 2.06, 2.44];
  for (const y of shelfYs) {
    b.box('walnut', len - 0.06, 0.03, D - 0.06, len / 2, y, (D - 0.06) / 2 + 0.015);
    b.box('shelfLed', len - 0.12, 0.005, 0.01, len / 2, y - 0.017, D - 0.09, { uv: false });
  }
  // 食器
  const r = rng(3);
  const tiers = [DIM.counterTop, ...shelfYs.slice(0, 3).map((y) => y + 0.015)];
  tiers.forEach((ty, t) => {
    let x = 0.15;
    while (x < len - 0.15) {
      const k = r();
      if (t === 0 && k < 0.5) { plateStack(b, x, ty, 0.2, 4); x += 0.3; continue; }
      if (k < 0.3) { plateStack(b, x, ty, 0.2, 3 + Math.floor(r() * 4)); x += 0.29; }
      else if (k < 0.55) {
        b.add('ceramicCream', bowlGeo(), x, ty, 0.2, { uv: false });
        b.add('ceramicCream', bowlGeo(), x, ty + 0.025, 0.2, { uv: false, scaleX: 0.85, scaleZ: 0.85 });
        x += 0.2;
      } else if (k < 0.8) {
        for (let c = 0; c < 3; c++) b.add(c % 2 ? 'ceramicDark' : 'ceramic', cupGeo(), x + c * 0.09, ty, 0.18, { uv: false });
        x += 0.3;
      } else {
        b.cylinder('jarGlass', 0.06, 0.06, 0.22, x, ty + 0.11, 0.2, { segments: 20, uv: false });
        b.add('spiceBrown', new THREE.CylinderGeometry(0.055, 0.055, 0.12, 16), x, ty + 0.06, 0.2, { uv: false });
        b.cylinder('woodLight', 0.062, 0.062, 0.02, x, ty + 0.23, 0.2, { segments: 20 });
        x += 0.18;
      }
    }
  });
  b.add('contactShadow', new THREE.PlaneGeometry(len + 0.2, D + 0.3), len / 2, 0.003, D / 2, { rotX: -Math.PI / 2, uv: false });
  ctx.addColliderLocal(0, len, 0, D + 0.03);
  ctx.interactables.push(new Inspectable({
    name: '食器棚',
    description: 'お皿・ボウル・カップ。第6段階で盛り付けに使えるようになります。',
    hitMeshes: [hitBox(ctx.hitRoot(b), len, y1 - y0, D, len / 2, (y0 + y1) / 2, D / 2)],
  }));
}

/** ダイニングテーブルと椅子（ワールド座標の中心、長辺は z 方向） */
export function diningTable(ctx, cx, cz) {
  const { b } = ctx;
  const W = 0.9, L = 1.6, H = 0.75;
  b.push(cx, 0, cz);
  b.box('woodLight', W, 0.045, L, 0, H - 0.0225, 0, { radius: 0.01, grain: 'z' });
  b.box('walnut', W - 0.12, 0.08, L - 0.12, 0, H - 0.085, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.box('walnut', 0.06, H - 0.045, 0.06, sx * (W / 2 - 0.07), (H - 0.045) / 2, sz * (L / 2 - 0.07), { grain: 'v' });
  }
  b.add('contactShadow', new THREE.PlaneGeometry(W + 0.5, L + 0.5), 0, 0.003, 0, { rotX: -Math.PI / 2, uv: false });
  // 椅子
  for (const sx of [-1, 1]) for (const sz of [-0.42, 0.42]) {
    b.push(sx * (W / 2 + 0.2), 0, sz, sx > 0 ? -Math.PI / 2 : Math.PI / 2);
    // ローカル：+z が背もたれ側の反対（テーブル側）
    b.box('walnut', 0.44, 0.04, 0.42, 0, 0.45, 0, { radius: 0.006 });
    b.box('fabric', 0.4, 0.035, 0.38, 0, 0.485, 0.005, { radius: 0.012 });
    for (const lx of [-0.19, 0.19]) for (const lz of [-0.18, 0.18]) {
      b.box('walnut', 0.035, 0.45, 0.035, lx, 0.225, lz, { grain: 'v' });
    }
    b.box('walnut', 0.035, 0.42, 0.035, -0.19, 0.67, -0.18, { grain: 'v' });
    b.box('walnut', 0.035, 0.42, 0.035, 0.19, 0.67, -0.18, { grain: 'v' });
    b.box('walnut', 0.42, 0.12, 0.025, 0, 0.82, -0.185, { radius: 0.006 });
    b.box('walnut', 0.42, 0.05, 0.02, 0, 0.62, -0.185);
    b.pop();
  }
  // 卓上の小物
  b.add('ceramicCream', bowlGeo(), 0, H, -0.2, { uv: false, scaleX: 1.8, scaleY: 1.2, scaleZ: 1.8 });
  b.pop();
  ctx.addCollider(cx - W / 2 - 0.45, cx + W / 2 + 0.45, cz - L / 2 + 0.05, cz + L / 2 - 0.05);
  ctx.interactables.push(new Inspectable({
    name: 'テーブル',
    description: '完成した料理を並べて観察するテーブル（第6段階）。',
    hitMeshes: [hitBox(ctx.root, W, 0.1, L, cx, H - 0.03, cz)],
  }));
}

/** ペダル式のゴミ箱（ワールド座標） */
export function trashCan(ctx, x, z) {
  const { b } = ctx;
  b.push(x, 0, z);
  b.cylinder('trashBin', 0.16, 0.15, 0.6, 0, 0.32, 0, { segments: 28 });
  b.cylinder('trashBin', 0.163, 0.163, 0.05, 0, 0.635, 0, { segments: 28 });
  b.add('trashBin', new THREE.SphereGeometry(0.163, 28, 8, 0, Math.PI * 2, 0, Math.PI / 6), 0, 0.58, 0, { uv: false });
  b.cylinder('rubberBlack', 0.15, 0.15, 0.02, 0, 0.01, 0, { segments: 24 });
  b.box('rubberBlack', 0.1, 0.02, 0.07, 0, 0.03, 0.17, { radius: 0.006 });
  b.add('contactShadow', new THREE.PlaneGeometry(0.55, 0.55), 0, 0.003, 0, { rotX: -Math.PI / 2, uv: false });
  b.pop();
  ctx.addCollider(x - 0.18, x + 0.18, z - 0.18, z + 0.18);
  ctx.interactables.push(Object.assign(new Inspectable({
    name: 'ゴミ箱',
    description: '切りくずや失敗した料理を捨てる場所（第3段階以降で使用）。',
    hitMeshes: [hitBox(ctx.root, 0.34, 0.66, 0.34, x, 0.33, z)],
  }), { kind: 'trash' }));
}

/** 枝ものの花瓶（アイランド上）。ローカル原点が花瓶の底 */
export function vaseBranches(ctx, seed = 4) {
  const { b } = ctx;
  b.add('jarGlass', lathe([[0.001, 0], [0.06, 0], [0.075, 0.08], [0.06, 0.24], [0.045, 0.3], [0.05, 0.31], [0.04, 0.31], [0.055, 0.24], [0.068, 0.08], [0.05, 0.006], [0.001, 0.006]], 24), 0, 0, 0, { uv: false });
  b.cylinder('jarGlass', 0.06, 0.07, 0.12, 0, 0.07, 0, { segments: 20, uv: false });
  const r = rng(seed);
  const leafGeo = () => {
    const g = new THREE.PlaneGeometry(0.06, 0.09);
    g.translate(0, 0.045, 0);
    return g;
  };
  const branchCount = 9;
  for (let i = 0; i < branchCount; i++) {
    const a = r() * Math.PI * 2;
    const tilt = 0.15 + r() * 0.45;
    const len = 0.45 + r() * 0.35;
    const dir = new THREE.Vector3(Math.sin(tilt) * Math.cos(a), Math.cos(tilt), Math.sin(tilt) * Math.sin(a));
    const start = new THREE.Vector3(0, 0.05, 0);
    const end = start.clone().addScaledVector(dir, len);
    const mid = start.clone().lerp(end, 0.5).add(new THREE.Vector3((r() - 0.5) * 0.08, 0, (r() - 0.5) * 0.08));
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    b.add('stem', new THREE.TubeGeometry(curve, 6, 0.004, 4, false), 0, 0, 0, { uv: false });
    // 葉
    const leaves = 10 + Math.floor(r() * 8);
    for (let k = 0; k < leaves; k++) {
      const t = 0.3 + (k / leaves) * 0.7;
      const p = curve.getPoint(t);
      const g = leafGeo();
      setAtlasUV(g, Math.floor(r() * 4));
      b.add('leaf', g, p.x, p.y, p.z, {
        uv: false, rotY: r() * Math.PI * 2, rotX: -0.6 - r() * 0.8, rotZ: (r() - 0.5) * 0.8,
        scaleX: 0.7 + r() * 0.6, scaleY: 0.7 + r() * 0.6,
      });
    }
  }
}

/** 床置きの観葉植物 */
/**
 * 1枚の葉の形（付け根が原点、+y が先端、+z が葉の表）。主脈で少し折れ、先が垂れ、縁が波打つ
 */
function leafGeometry(len, wid, { fold = 0.25, droop = 0.18, wave = 0.006, shape = null } = {}) {
  const g = new THREE.PlaneGeometry(wid, len, 4, 12);
  g.translate(0, len / 2, 0);
  const p = g.attributes.position, uvs = g.attributes.uv;
  // 板を葉の輪郭に合わせて細める（四角い板だと透明な所まで描くので、重い・影がおかしくなる）
  if (shape) {
    for (let i = 0; i < p.count; i++) {
      const t = THREE.MathUtils.clamp(p.getY(i) / len, 0, 1), u = p.getX(i) / (wid / 2); // 誤差でマイナスになると形の式が NaN になる
      const w = Math.min(1, shape(t) * 1.06 + 0.02);
      p.setX(i, u * w * wid / 2);
      uvs.setX(i, 0.5 + u * w * 0.5);
    }
  }
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const t = y / len, u = x / (wid / 2);
    const z = fold * Math.abs(x) - droop * len * t * t + Math.sin(t * 11 + u * 2) * wave * Math.abs(u);
    p.setXYZ(i, x, y * (1 - droop * 0.3 * t), z);
  }
  g.computeVertexNormals();
  return g;
}

/** 葉を「向き dir（先端の方向）」「表の向き up」で、位置 pos に置く行列 */
function leafMatrix(pos, dir, up) {
  const Y = dir.clone().normalize();
  const Z = up.clone().addScaledVector(Y, -up.dot(Y)).normalize();
  const X = new THREE.Vector3().crossVectors(Y, Z).normalize();
  return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(pos);
}

function addLeaf(b, mat, pos, dir, up, len, wid, opts) {
  const g = leafGeometry(len, wid, opts);
  g.applyMatrix4(leafMatrix(pos, dir, up));
  b.add(mat, g, 0, 0, 0, { uv: false });
}

function tube(b, mat, points, radius, seg = 8) {
  const curve = new THREE.CatmullRomCurve3(points);
  b.add(mat, new THREE.TubeGeometry(curve, seg, radius, 6, false), 0, 0, 0, { uv: false });
  return curve;
}

/**
 * 床置きの観葉植物。type：'fig'（カシワバゴム：幹があり、バイオリン形の大きな葉）
 *                     　'monstera'（モンステラ：根元から長い茎、切れ込みのある大きな葉）
 */
export function floorPlant(ctx, x, z, type = 'fig') {
  const { b } = ctx;
  b.push(x, 0, z);
  // 鉢（つや消しの陶器）と土
  b.add('planter', lathe([[0.001, 0], [0.13, 0], [0.16, 0.06], [0.175, 0.42], [0.18, 0.44], [0.165, 0.44], [0.155, 0.08], [0.001, 0.08]], 32), 0, 0, 0, { uv: false });
  b.cylinder('soil', 0.163, 0.163, 0.01, 0, 0.415, 0, { segments: 24 });
  const r = rng(type === 'fig' ? 12 : 31 + Math.round(x * 10));
  const UP = new THREE.Vector3(0, 1, 0);
  const soilY = 0.42;
  if (type === 'fig') {
    // 幹（少し曲がる）と、上の方で分かれる2本の枝
    const trunk = tube(b, 'bark', [new THREE.Vector3(0, soilY - 0.02, 0), new THREE.Vector3(0.02, 0.8, 0.01), new THREE.Vector3(-0.01, 1.15, 0.02), new THREE.Vector3(0.015, 1.45, -0.01)], 0.017, 10);
    const branches = [trunk];
    for (const [a, h] of [[0.6, 0.95], [3.4, 1.12]]) {
      const s = trunk.getPoint((h - soilY) / (1.45 - soilY));
      const e = s.clone().add(new THREE.Vector3(Math.cos(a) * 0.22, 0.32, Math.sin(a) * 0.22));
      branches.push(tube(b, 'bark', [s, s.clone().lerp(e, 0.5).add(new THREE.Vector3(0, 0.05, 0)), e], 0.009, 6));
    }
    // 葉：らせん状に互い違い（137.5°）。上ほど上向き・小さめ
    let ang = 0;
    branches.forEach((c, bi) => {
      const n = bi === 0 ? 16 : 10;
      for (let i = 0; i < n; i++) {
        const t = (bi === 0 ? 0.4 : 0.15) + (i / n) * (bi === 0 ? 0.6 : 0.85);
        const p = c.getPoint(t);
        ang += 2.4;
        const top = t > 0.85;
        const elev = top ? 0.7 + r() * 0.5 : 0.05 + r() * 0.5;
        const out = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
        const dir = out.clone().multiplyScalar(Math.cos(elev)).add(new THREE.Vector3(0, Math.sin(elev), 0));
        const len = (top ? 0.21 : 0.28) + r() * 0.1;
        // 短い葉柄
        const base = p.clone().addScaledVector(dir, 0.035);
        tube(b, 'petiole', [p, p.clone().lerp(base, 0.5).add(new THREE.Vector3(0, 0.008, 0)), base], 0.003, 3);
        const up = UP.clone().addScaledVector(out, -0.35);
        addLeaf(b, 'leafFig', base, dir, up, len, len * 0.62, { fold: 0.18, droop: 0.12 + r() * 0.1, wave: 0.005, shape: figWidth });
      }
    });
  } else {
    // モンステラ：根元から放射状に伸びる長い茎の先に、大きな葉が垂れ下がる
    const n = 13;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + r() * 0.4;
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const L = 0.45 + r() * 0.45;
      const lean = 0.25 + r() * 0.55;
      const s = new THREE.Vector3(Math.cos(a) * 0.02, soilY, Math.sin(a) * 0.02);
      const e = s.clone().addScaledVector(out, L * Math.sin(lean)).add(new THREE.Vector3(0, L * Math.cos(lean), 0));
      const mid = s.clone().lerp(e, 0.5).add(new THREE.Vector3(0, L * 0.12, 0));
      const c = tube(b, 'petiole', [s, mid, e], 0.0055, 8);
      const tan = c.getTangent(1);
      // 葉は茎の先から外へ、少し下向きに垂れる
      const dir = out.clone().multiplyScalar(0.85).add(new THREE.Vector3(0, tan.y * 0.3 - 0.15 - r() * 0.2, 0));
      const len = 0.38 + r() * 0.16;
      addLeaf(b, 'leafMonstera', e, dir, UP.clone().addScaledVector(out, 0.15), len, len * 0.95, { fold: 0.12, droop: 0.22 + r() * 0.12, wave: 0.008, shape: monsteraWidth });
    }
  }
  b.add('contactShadow', new THREE.PlaneGeometry(0.6, 0.6), 0, 0.003, 0, { rotX: -Math.PI / 2, uv: false });
  b.pop();
  ctx.addCollider(x - 0.2, x + 0.2, z - 0.2, z + 0.2);
}

function setAtlasUV(g, index) {
  const uv = g.attributes.uv;
  const ox = (index % 2) * 0.5, oy = Math.floor(index / 2) * 0.5;
  for (let i = 0; i < uv.count; i++) {
    // キャンバス上段が v=1 側
    uv.setXY(i, ox + uv.getX(i) * 0.5, 1 - (oy + 0.5) + uv.getY(i) * 0.5);
  }
}

/** 額縁入りの絵。ローカル：z=0 が壁 */
export function painting(ctx, w = 0.6, h = 0.45) {
  const { b } = ctx;
  b.box('walnutDark', w + 0.06, h + 0.06, 0.03, 0, 0, 0.015);
  b.box('ceramic', w + 0.01, h + 0.01, 0.005, 0, 0, 0.031, { uv: false });
  const g = new THREE.PlaneGeometry(w - 0.08, h - 0.08);
  b.add('painting', g, 0, 0, 0.035, { uv: false });
}

/**
 * 床から天井近くまでの大きなはめ殺し窓（高層階の夜景を見せる）。
 * 細い黒い金属枠と2本の縦の桟だけにして、景色を大きく見せる。
 * ローカル：x=0..len が開口部、z=0 が壁の内側面、+z が室内。
 */
export function bigWindow(ctx, len, h) {
  const { b } = ctx;
  const f = 0.045;   // 枠の見付け
  const d = 0.12;    // 枠の奥行き（壁の厚み）
  // 外枠
  b.box('windowFrame', len, f, d, len / 2, h - f / 2, -0.04);
  b.box('windowFrame', f, h, d, f / 2, h / 2, -0.04, { grain: 'v' });
  b.box('windowFrame', f, h, d, len - f / 2, h / 2, -0.04, { grain: 'v' });
  // 窓台（足元の低い木の台）
  b.box('walnutDark', len, 0.06, d + 0.06, len / 2, 0.03, -0.01, { radius: 0.006 });
  // 縦の桟（3枚のガラス）
  const panes = 3;
  for (let i = 1; i < panes; i++) {
    b.box('windowFrame', 0.035, h - 0.06 - f, 0.06, (len * i) / panes, (h + 0.06 - f) / 2, -0.04, { grain: 'v' });
  }
  // ガラス（1枚の大きな面）
  b.box('windowGlass', len - f * 2, h - 0.06 - f, 0.008, len / 2, (h + 0.06 - f) / 2, -0.04, { uv: false });
  ctx.interactables.push(new Inspectable({
    name: '窓',
    description: '高層階からの夜景。料理の合間にひと休み。',
    hitMeshes: [hitBox(ctx.hitRoot(b), len, h, 0.05, len / 2, h / 2, -0.02)],
  }));
}

/** 出入口のドア（装飾）。ローカル：x=0..w、z=0 が壁 */
export function exitDoor(ctx, w = 0.9, h = 2.15) {
  const { b } = ctx;
  b.box('walnutDark', w + 0.12, 0.06, 0.04, w / 2, h + 0.03, 0.02);
  b.box('walnutDark', 0.06, h, 0.04, -0.03, h / 2, 0.02, { grain: 'v' });
  b.box('walnutDark', 0.06, h, 0.04, w + 0.03, h / 2, 0.02, { grain: 'v' });
  shakerDoor(b, w - 0.01, h - 0.01, w / 2, h / 2, 0.035, { mat: 'walnut' });
  b.cylinder('chrome', 0.03, 0.03, 0.01, w - 0.09, 1.0, 0.04, { rotX: Math.PI / 2, segments: 20 });
  b.box('chrome', 0.13, 0.018, 0.018, w - 0.14, 1.0, 0.065, { radius: 0.008 });
}
