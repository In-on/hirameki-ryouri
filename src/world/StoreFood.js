import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------------------
// コンビニのレジ横の温かい物（実物の大きさ）。すべてコードで形と色を作る。
//  ・中華まん：肉まん（白・上にひだ）、ピザまん（うすいオレンジ）、カレーまん（黄色）
//  ・フライドチキン：平たい骨なしの揚げ鶏（でこぼこの衣・こんがりした色むら）
//  ・おでん：仕切りのある四角い鍋に、だし・大根・卵・こんにゃく・ちくわ・がんも・牛すじ串・巾着
// 同じ物は InstancedMesh でまとめて描く（スマホでも軽く）。
// ---------------------------------------------------------------------------

// ---- なめらかなノイズ（形のでこぼこ用） ----
const fract = (x) => x - Math.floor(x);
const hash = (x, y, z) => fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const s = (t) => t * t * (3 - 2 * t);
  const u = s(xf), v = s(yf), w = s(zf);
  const L = (a, b, t) => a + (b - a) * t;
  const h = (dx, dy, dz) => hash(xi + dx, yi + dy, zi + dz);
  return L(
    L(L(h(0, 0, 0), h(1, 0, 0), u), L(h(0, 1, 0), h(1, 1, 0), u), v),
    L(L(h(0, 0, 1), h(1, 0, 1), u), L(h(0, 1, 1), h(1, 1, 1), u), v), w);
}
function fbm(x, y, z, oct = 3) {
  let a = 0.5, f = 1, s = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f, z * f); f *= 2.03; a *= 0.5; }
  return s;
}

function setColors(geo, fn) {
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    fn(p.getX(i), p.getY(i), p.getZ(i), c, i);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/** 小さな凹凸（バンプ）用のノイズ画像 */
function bumpTexture(scale = 1, dots = 0) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const img = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const v = fbm(x / 9 * scale, y / 9 * scale, 0.5, 3);
    const i = (y * 128 + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.floor(v * 255);
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  if (dots) { g.fillStyle = '#000'; for (let i = 0; i < dots; i++) g.fillRect(Math.random() * 128, Math.random() * 128, 1.5, 1.5); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function instanced(geo, mat, placements, parent) {
  const m = new THREE.InstancedMesh(geo, mat, placements.length);
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  placements.forEach(([x, y, z, ry = 0, s = 1, rx = 0, rz = 0], i) => {
    e.set(rx, ry, rz);
    q.setFromEuler(e);
    mtx.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s));
    m.setMatrixAt(i, mtx);
  });
  m.instanceMatrix.needsUpdate = true;
  m.computeBoundingSphere();
  parent.add(m);
  return m;
}

// ---------------------------------------------------------------- 中華まん
/**
 * 中華まんの形。底は平ら、横はふっくら、上は少しとがる。
 * pleats>0 なら上にひだ（肉まんのねじり）
 */
function bunGeometry(R = 0.052, H = 0.062, pleats = 0, segs = 40) {
  const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(R * 0.82, 0)];
  const N = 14;
  for (let i = 0; i <= N; i++) {
    const t = i / N, th = t * Math.PI / 2;
    const r = R * Math.pow(Math.cos(th), 0.75) * (1 - 0.06 * Math.sin(t * Math.PI));
    const y = 0.006 + (H - 0.006) * Math.pow(Math.sin(th), 1.15);
    pts.push(new THREE.Vector2(Math.max(r, 0.0005), y));
  }
  pts.push(new THREE.Vector2(0, H + (pleats ? 0.004 : 0)));
  const geo = new THREE.LatheGeometry(pts, segs);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-5) continue;
    const a = Math.atan2(z, x);
    const ty = y / H;
    // ふっくらした不揃い
    let k = 1 + (fbm(x * 40, y * 40, z * 40, 2) - 0.5) * 0.06;
    if (pleats) {
      // 上の方ほど、ねじれたひだ
      const w = THREE.MathUtils.smoothstep(ty, 0.45, 0.95);
      k += Math.sin(a * pleats + ty * 4.2) * 0.07 * w;
    }
    p.setXYZ(i, x * k, y, z * k);
  }
  geo.computeVertexNormals();
  if (pleats) {
    // ひだのくぼみを少し暗く
    setColors(geo, (x, y, z, c) => {
      const a = Math.atan2(z, x), ty = y / H;
      const w = THREE.MathUtils.smoothstep(ty, 0.45, 0.95);
      const d = 1 - (0.5 - 0.5 * Math.sin(a * pleats + ty * 4.2)) * 0.12 * w;
      c.setRGB(d, d * 0.995, d * 0.985);
    });
  } else setColors(geo, (x, y, z, c) => c.setRGB(1, 1, 1));
  return geo;
}

/** 中華まんの段（下に敷く紙つき）。kind: 'meat' | 'pizza' | 'curry' */
export function bunShelf(parent, kind, y, quality) {
  const segs = quality === 'high' ? 40 : 24;
  const geo = bunGeometry(0.052, kind === 'meat' ? 0.064 : 0.058, kind === 'meat' ? 15 : 0, segs);
  const color = { meat: 0xf7f2e8, pizza: 0xf0b98a, curry: 0xeec860 }[kind];
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.62, vertexColors: true, bumpMap: bumpTexture(1.4), bumpScale: 0.4 });
  const places = [];
  for (const z of [-0.09, 0.1]) for (let i = 0; i < 3; i++) places.push([-0.25 + i * 0.25 + (z > 0 ? 0.02 : -0.02), y + 0.002, z, i * 1.3 + z * 10, 0.96 + ((i * 7) % 3) * 0.03]);
  instanced(geo, mat, places, parent);
  // 下の紙（少しよれた白い四角）
  const paper = new THREE.PlaneGeometry(0.115, 0.115, 3, 3);
  paper.rotateX(-Math.PI / 2);
  const pp = paper.attributes.position;
  for (let i = 0; i < pp.count; i++) pp.setY(i, Math.abs(pp.getX(i)) > 0.05 || Math.abs(pp.getZ(i)) > 0.05 ? 0.004 : 0);
  paper.computeVertexNormals();
  instanced(paper, new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.9, side: THREE.DoubleSide }), places.map(([x, yy, z, r]) => [x, yy - 0.001, z, r * 0.3]), parent);
  // ピザまん・カレーまんの上の印（小さな焼き印のような点）
  if (kind !== 'meat') {
    const mark = new THREE.CircleGeometry(0.006, 12).rotateX(-Math.PI / 2);
    instanced(mark, new THREE.MeshStandardMaterial({ color: kind === 'pizza' ? 0xb8462a : 0x9a6a1c, roughness: 0.7 }),
      places.map(([x, yy, z, r, s]) => [x, yy + 0.0585 * s, z, r, s]), parent);
  }
}

// ---------------------------------------------------------------- フライドチキン
function chickenGeometry(seed, segs) {
  const geo = new THREE.SphereGeometry(1, segs, Math.round(segs / 2));
  const p = geo.attributes.position;
  const crunch = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const dx = p.getX(i), dy = p.getY(i), dz = p.getZ(i);
    const a = Math.atan2(dz, dx);
    // 平たい楕円＋輪郭の不揃い
    const outline = 1 + 0.11 * Math.sin(3 * a + seed) + 0.06 * Math.sin(5 * a + seed * 2.1);
    const big = fbm(dx * 3 + seed, dy * 3, dz * 3, 2) - 0.5;
    const fine = fbm(dx * 14 + seed, dy * 14, dz * 14, 3) - 0.5; // 衣のザクザク
    crunch[i] = fine;
    let x = dx * 0.068 * outline * (1 + big * 0.18);
    let z = dz * 0.05 * outline * (1 + big * 0.18);
    let y = dy * 0.024 * (1 + big * 0.5);
    const n = fine * 0.01 + big * 0.004;
    x += dx * n; z += dz * n; y += dy * n * 1.6;
    if (y < 0) y *= 0.55; // 底は平ら
    p.setXYZ(i, x, y + 0.01, z);
  }
  geo.computeVertexNormals();
  // 色：山はこんがり明るく、くぼみは濃いきつね色
  const light = new THREE.Color(0xe9a548), mid = new THREE.Color(0xb8692a), dark = new THREE.Color(0x6e3410);
  setColors(geo, (x, y, z, c, i) => {
    const t = crunch[i] + 0.5;
    if (t > 0.5) c.copy(mid).lerp(light, Math.min(1, (t - 0.5) * 2.4));
    else c.copy(dark).lerp(mid, Math.max(0, t * 2.6 - 0.3));
    if (y < 0.006) c.multiplyScalar(0.85);
  });
  return geo;
}

export function chickenShelf(parent, y, quality, seedBase = 0) {
  const segs = quality === 'high' ? 48 : 30;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, bumpMap: bumpTexture(3.5), bumpScale: 2 });
  // 2種類の形を交互に（同じ形が並ぶと不自然）
  for (let v = 0; v < 2; v++) {
    const places = [];
    for (let i = 0; i < 4; i++) {
      if ((i + v) % 2) continue;
      for (const z of [-0.09, 0.1]) places.push([-0.29 + i * 0.19, y + 0.012, z, (i * 1.7 + z * 9 + seedBase), 1, 0, 0.08 * (z > 0 ? 1 : -1)]);
    }
    instanced(chickenGeometry(seedBase + v * 3.7 + 1, segs), mat, places, parent);
  }
  // 揚げ物の下のトレーと紙
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.008, 0.42), new THREE.MeshStandardMaterial({ color: 0xd5d7da, roughness: 0.3, metalness: 0.7 }));
  tray.position.set(0, y + 0.004, 0);
  parent.add(tray);
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.38).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xefe6d2, roughness: 0.95 }));
  sheet.position.set(0, y + 0.0085, 0);
  parent.add(sheet);
}

// ---------------------------------------------------------------- おでん
function daikonGeometry() {
  // 角を丸く面取りした厚切り（だしがしみて飴色）
  const R = 0.03, H = 0.03, b = 0.005;
  const pts = [[0, 0], [R - b, 0], [R - b * 0.3, b * 0.3], [R, b], [R, H - b], [R - b * 0.3, H - b * 0.3], [R - b, H], [0, H]].map(([x, y]) => new THREE.Vector2(x, y));
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.computeVertexNormals();
  return setColors(geo, (x, y, z, c) => {
    const r = Math.hypot(x, z) / R;
    c.setHex(0xe9c27c).lerp(new THREE.Color(0xb97c34), Math.pow(r, 3) * 0.7 + (y > H * 0.9 ? 0 : 0.1));
  });
}

function eggGeometry() {
  const geo = new THREE.SphereGeometry(0.022, 20, 14);
  geo.scale(1.3, 0.95, 1);
  return setColors(geo, (x, y, z, c) => c.setHex(0xd2a764).lerp(new THREE.Color(0xa8733a), (fbm(x * 90, y * 90, z * 90, 2) - 0.3) * 0.6));
}

function konnyakuGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-0.035, -0.022); s.lineTo(0.035, -0.022); s.lineTo(0, 0.03); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.003, 0);
  geo.computeVertexNormals();
  return setColors(geo, (x, y, z, c) => c.setHex(0x7a6a5c).lerp(new THREE.Color(0x2e2620), hash(Math.round(x * 900), Math.round(y * 900), Math.round(z * 900)) > 0.85 ? 0.8 : 0));
}

function chikuwaGeometry() {
  const L = 0.075, Ro = 0.014, Ri = 0.007;
  const pts = [[Ri, 0], [Ro - 0.002, 0], [Ro, 0.002], [Ro, L - 0.002], [Ro - 0.002, L], [Ri, L], [Ri, 0]].map(([x, y]) => new THREE.Vector2(x, y));
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.rotateZ(Math.PI / 2);
  geo.translate(L / 2, Ro, 0);
  geo.computeVertexNormals();
  return setColors(geo, (x, y, z, c) => {
    const r = Math.hypot(y - Ro, z);
    if (r < Ri + 0.001) { c.setHex(0xf1e6cf); return; }
    const burn = fbm(x * 70, y * 70, z * 70, 3);
    c.setHex(0xe2c08a).lerp(new THREE.Color(0x9a5a22), THREE.MathUtils.smoothstep(burn, 0.35, 0.7) * (y > Ro * 0.6 ? 1 : 0.3));
  });
}

function ganmoGeometry() {
  const geo = new THREE.SphereGeometry(0.03, 22, 12);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + (fbm(x * 120, y * 120, z * 120, 2) - 0.5) * 0.18;
    p.setXYZ(i, x * k, y * 0.5 * k + 0.012, z * k);
  }
  geo.computeVertexNormals();
  return setColors(geo, (x, y, z, c) => c.setHex(0xc98a42).lerp(new THREE.Color(0x8e5420), fbm(x * 150, y * 150, z * 150, 2) * 0.7));
}

function kinchakuGeometry() {
  const body = new THREE.SphereGeometry(0.027, 18, 12);
  body.scale(1, 0.85, 1);
  const top = new THREE.ConeGeometry(0.012, 0.02, 12);
  top.translate(0, 0.03, 0);
  const geo = mergeGeometries([body.toNonIndexed(), top.toNonIndexed()]);
  geo.translate(0, 0.02, 0);
  geo.computeVertexNormals();
  return setColors(geo, (x, y, z, c) => c.setHex(0xd59a4c).lerp(new THREE.Color(0x9b5f22), fbm(x * 130, y * 130, z * 130, 2) * 0.6));
}

function sujiSkewerGeometry() {
  const parts = [];
  const stick = new THREE.CylinderGeometry(0.0022, 0.0022, 0.14, 6);
  stick.rotateZ(Math.PI / 2);
  parts.push(setColors(stick.toNonIndexed(), (x, y, z, c) => c.setHex(0xd9c08a)));
  for (let i = 0; i < 3; i++) {
    const g = new THREE.DodecahedronGeometry(0.014, 1);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const s = 1 + (hash(k, i, 3) - 0.5) * 0.3; p.setXYZ(k, p.getX(k) * s * 1.2, p.getY(k) * s * 0.8, p.getZ(k) * s); }
    g.translate(-0.03 + i * 0.026, 0, 0);
    parts.push(setColors(g.toNonIndexed(), (x, y, z, c) => c.setHex(0x6b3f1f).lerp(new THREE.Color(0xa8784a), hash(Math.round(x * 500), Math.round(y * 500), i) * 0.4)));
  }
  const geo = mergeGeometries(parts);
  geo.computeVertexNormals();
  geo.translate(0, 0.012, 0);
  return geo;
}

/** おでん鍋（仕切り 2×4）。(0, y) が鍋の底の中心 */
export function odenPot(parent, y) {
  const W = 0.74, D = 0.4, H = 0.085;
  const steel = new THREE.MeshStandardMaterial({ color: 0xd3d6da, roughness: 0.25, metalness: 0.85 });
  const pot = new THREE.Group();
  pot.position.y = y;
  parent.add(pot);
  const box = (w, h, d, x, yy, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), steel); m.position.set(x, yy, z); pot.add(m); };
  box(W, 0.006, D, 0, 0.003, 0);
  box(W, H, 0.006, 0, H / 2, -D / 2); box(W, H, 0.006, 0, H / 2, D / 2);
  box(0.006, H, D, -W / 2, H / 2, 0); box(0.006, H, D, W / 2, H / 2, 0);
  // 仕切り
  for (let i = 1; i < 4; i++) box(0.004, H - 0.01, D - 0.01, -W / 2 + (W * i) / 4, (H - 0.01) / 2, 0);
  box(W - 0.01, H - 0.01, 0.004, 0, (H - 0.01) / 2, 0);
  // だし（少し透けて、つやがある）
  const broth = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.01, D - 0.01).rotateX(-Math.PI / 2),
    new THREE.MeshPhysicalMaterial({ color: 0xa8691f, roughness: 0.03, transparent: true, opacity: 0.7, depthWrite: false, clearcoat: 1 }));
  broth.position.y = H - 0.022;
  broth.renderOrder = 3;
  pot.add(broth);
  const level = H - 0.022;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 });
  const cell = (ix, iz) => [-W / 2 + (W * (ix + 0.5)) / 4, iz ? D / 4 : -D / 4];
  // 1つの仕切りに同じ具を2〜4個、少しずつずらして詰める（お店の鍋らしく、ぎっしり）
  const put = (geo, ix, iz, n, sink, { s = 1.2, tilt = 0.12, flat = false } = {}) => {
    const [cx, cz] = cell(ix, iz);
    const spots = n >= 4 ? [[-0.045, -0.042], [0.045, -0.04], [-0.04, 0.045], [0.045, 0.042]] : n === 3 ? [[-0.045, -0.035], [0.045, -0.03], [0, 0.045]] : [[-0.035, -0.03], [0.035, 0.035]];
    const list = spots.slice(0, n).map(([dx, dz], i) => [cx + dx + (hash(ix, iz, i) - 0.5) * 0.012, level - sink, cz + dz, hash(i, ix, iz) * 6.28, s, flat ? 0 : (hash(iz, i, ix) - 0.5) * tilt, flat ? 0 : (hash(i, iz, 7) - 0.5) * tilt]);
    instanced(geo, mat, list, pot);
  };
  put(daikonGeometry(), 0, 0, 4, 0.016, { s: 1.15 });
  put(eggGeometry(), 1, 0, 4, 0.004);
  put(konnyakuGeometry(), 2, 0, 4, 0.006, { tilt: 0.5 });
  put(chikuwaGeometry(), 3, 0, 3, 0.012, { s: 1.1, tilt: 0.2 });
  put(ganmoGeometry(), 0, 1, 3, 0.01, { s: 1.25 });
  put(sujiSkewerGeometry(), 1, 1, 3, 0.004, { s: 1.15, tilt: 0.15 });
  put(kinchakuGeometry(), 2, 1, 3, 0.016, { s: 1.25 });
  put(daikonGeometry(), 3, 1, 3, 0.016, { s: 1.15 });
  return pot;
}

/** 持ち帰り用のおでんのカップ（ふたは透明で、だしと具が見える） */
export function odenCups(parent, y, n = 4) {
  const cupMat = new THREE.MeshStandardMaterial({ color: 0xf2eee6, roughness: 0.55 });
  const cupGeo = new THREE.CylinderGeometry(0.058, 0.046, 0.07, 28, 1, true);
  cupGeo.translate(0, 0.035, 0);
  const bottom = new THREE.CircleGeometry(0.046, 24).rotateX(-Math.PI / 2);
  const lidGeo = new THREE.SphereGeometry(0.06, 24, 8, 0, Math.PI * 2, 0, 0.5);
  lidGeo.scale(1, 0.35, 1);
  lidGeo.translate(0, 0.07 - 0.06 * 0.35 * Math.cos(0.5), 0);
  const brothGeo = new THREE.CircleGeometry(0.055, 24).rotateX(-Math.PI / 2);
  const places = [];
  for (let i = 0; i < n; i++) places.push([-0.28 + i * (0.56 / (n - 1)), y, (i % 2) * 0.05 - 0.02, i]);
  instanced(cupGeo, cupMat, places, parent);
  instanced(bottom, cupMat, places, parent);
  instanced(brothGeo, new THREE.MeshStandardMaterial({ color: 0xa96f2a, roughness: 0.1 }), places.map(([x, yy, z, r]) => [x, yy + 0.055, z, r]), parent);
  const food = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 });
  instanced(daikonGeometry(), food, places.map(([x, yy, z, r]) => [x - 0.012, yy + 0.035, z - 0.01, r, 0.9]), parent);
  instanced(eggGeometry(), food, places.map(([x, yy, z, r]) => [x + 0.02, yy + 0.062, z + 0.012, r]), parent);
  const lid = instanced(lidGeo, new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.25, depthWrite: false }), places, parent);
  lid.renderOrder = 3;
}
