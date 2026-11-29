import * as THREE from 'three';
import { Batcher } from './Batcher.js';
import { rng } from '../materials/noise.js';

// ---------------------------------------------------------------------------
// 窓の外の夜景。キッチンは高層階（地上約45m）にある想定。
// 本物の3D配置なので、歩くと遠近感（近いビルほど大きく動く）が自然に出る。
// 遠いビルほど霞んで見えるよう、シーンのフォグ（Kitchen 内は届かない距離から効く）を使う。
// ---------------------------------------------------------------------------

const GROUND_Y = -45;

/** ビルの窓のテクスチャ（8×8 の窓、点灯・消灯・色をばらばらに） */
function windowTexture(seed, { litRatio = 0.45, size = 512 } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#07080b';
  ctx.fillRect(0, 0, size, size);
  const r = rng(seed);
  const n = 8, cell = size / n;
  for (let y = 0; y < n; y++) {
    // 階ごとに明るさの傾向を変える（オフィスの階・住宅の階）
    const floorBias = r() * 0.35 - 0.15;
    for (let x = 0; x < n; x++) {
      const lit = r() < litRatio + floorBias;
      const w = cell * 0.62, h = cell * 0.55;
      const px = x * cell + (cell - w) / 2, py = y * cell + (cell - h) / 2;
      if (lit) {
        const k = r();
        const col = k < 0.55 ? [255, 205, 140] : k < 0.85 ? [255, 236, 200] : [190, 215, 255];
        const b = 0.55 + r() * 0.45;
        ctx.fillStyle = `rgb(${col[0] * b | 0},${col[1] * b | 0},${col[2] * b | 0})`;
        ctx.fillRect(px, py, w, h);
        // カーテン越しのような濃淡
        if (r() < 0.4) {
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.fillRect(px, py, w * (0.3 + r() * 0.5), h);
        }
      } else {
        ctx.fillStyle = r() < 0.5 ? '#0d1016' : '#11151d';
        ctx.fillRect(px, py, w, h);
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  // 1枚 = 横 8窓 × 縦 8階 ≒ 16m × 26m
  t.repeat.set(1 / 16, 1 / 26);
  return t;
}

/** 夜空（上は深い紺、地平線は街明かりで少し明るい）と星 */
function skyTexture() {
  const w = 1024, h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.0, '#03050c');
  g.addColorStop(0.32, '#0a1024');
  g.addColorStop(0.46, '#1d2440');
  g.addColorStop(0.5, '#3a3550');   // 地平線（街明かりの照り返し）
  g.addColorStop(0.54, '#1a1824');
  g.addColorStop(1.0, '#07070a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const r = rng(77);
  for (let i = 0; i < 380; i++) {
    const x = r() * w, y = r() * h * 0.42;
    const a = 0.25 + r() * 0.6;
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    ctx.fillRect(x, y, r() < 0.1 ? 2 : 1, r() < 0.1 ? 2 : 1);
  }
  // 月
  const mx = w * 0.62, my = h * 0.2;
  const mg = ctx.createRadialGradient(mx, my, 0, mx, my, 40);
  mg.addColorStop(0, 'rgba(255,250,235,1)');
  mg.addColorStop(0.25, 'rgba(255,245,225,0.95)');
  mg.addColorStop(0.32, 'rgba(200,210,235,0.25)');
  mg.addColorStop(1, 'rgba(120,140,190,0)');
  ctx.fillStyle = mg;
  ctx.fillRect(mx - 40, my - 40, 80, 80);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function glowSprite() {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.8)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.15)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * 夜景を作って scene に追加する。
 * @param {THREE.Scene} scene
 * @param {object} o { windowX: 窓のある壁の x、quality }
 */
export function buildCityscape(scene, { windowX = -3.6, quality }) {
  const group = new THREE.Group();
  group.name = 'Cityscape';
  scene.add(group);

  // 遠いほど夜の空気に溶ける（キッチン内には届かない距離から効き始める）
  scene.fog = new THREE.Fog(0x1b1f33, 45, 300);

  const mats = {
    winA: new THREE.MeshBasicMaterial({ map: windowTexture(1, { litRatio: 0.5 }) }),
    winB: new THREE.MeshBasicMaterial({ map: windowTexture(2, { litRatio: 0.35 }) }),
    winC: new THREE.MeshBasicMaterial({ map: windowTexture(3, { litRatio: 0.6 }) }),
    roof: new THREE.MeshBasicMaterial({ color: 0x0a0c12 }),
    ground: new THREE.MeshBasicMaterial({ color: 0x08090d }),
    redLight: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.3, 0.2) }),
  };
  // 近いビルの窓は少し明るく（ブルームで光がにじむ）
  mats.winA.color.setScalar(1.25);
  mats.winC.color.setScalar(1.1);

  const b = new Batcher(mats);
  const r = rng(2024);

  /** ビル1棟：側面は窓、屋上は暗い面 */
  const building = (x, z, w, d, h) => {
    const mat = ['winA', 'winB', 'winC'][Math.floor(r() * 3)];
    const y0 = GROUND_Y, y1 = GROUND_Y + h;
    const cy = (y0 + y1) / 2;
    // 4側面（PlaneGeometry をビルの外側に向けて配置）
    const side = (sw, px, pz, rotY) => b.add(mat, new THREE.PlaneGeometry(sw, h), px, cy, pz, { rotY });
    side(w, x, z + d / 2, 0);
    side(w, x, z - d / 2, Math.PI);
    side(d, x + w / 2, z, Math.PI / 2);
    side(d, x - w / 2, z, -Math.PI / 2);
    b.add('roof', new THREE.PlaneGeometry(w, d), x, y1, z, { rotX: -Math.PI / 2, uv: false });
    // 屋上の設備
    if (h > 40 && r() < 0.7) {
      b.box('roof', w * 0.4, 3, d * 0.4, x, y1 + 1.5, z, { uv: false });
      b.box('redLight', 0.6, 0.6, 0.6, x, y1 + 3.6, z, { uv: false });
    }
  };

  // 街区：窓の外（-x 方向）に、近景・中景・遠景を並べる
  // 近い建物は目線（地上約46m）より低くして見晴らしを確保し、遠くに高層ビル群のスカイラインを置く
  const EYE = -GROUND_Y + 1.6;
  const rows = [
    { x0: 40, x1: 90, count: 26, wMin: 14, wMax: 26, hMin: 12, hMax: 36, below: true },
    { x0: 90, x1: 170, count: 55, wMin: 16, wMax: 34, hMin: 18, hMax: 62 },
    { x0: 170, x1: 320, count: 110, wMin: 20, wMax: 45, hMin: 20, hMax: 105 },
  ];
  for (const row of rows) {
    for (let i = 0; i < row.count; i++) {
      const dist = row.x0 + r() * (row.x1 - row.x0);
      const spread = 30 + dist * 1.2;      // 遠いほど横に広く
      const z = 3 + (r() * 2 - 1) * spread;
      const w = row.wMin + r() * (row.wMax - row.wMin);
      const d = row.wMin + r() * (row.wMax - row.wMin);
      let h = row.hMin + Math.pow(r(), 2.2) * (row.hMax - row.hMin); // 高いビルはまばらに
      // 窓の正面の中景は目線より低く（景色をふさがない）
      if (row.below || (dist < 170 && Math.abs(z - 3) < dist * 0.5)) h = Math.min(h, EYE - 8);
      building(windowX - dist, z, w, d, h);
    }
  }
  // 地面
  b.add('ground', new THREE.PlaneGeometry(700, 900), windowX - 330, GROUND_Y, 0, { rotX: -Math.PI / 2, uv: false });
  const meshes = b.build(group, { castShadow: false, receiveShadow: false });
  for (const m of meshes) m.matrixAutoUpdate = false;

  // 街灯と車のライト（光の点）
  const pts = [];
  const cols = [];
  const warm = new THREE.Color(1.0, 0.62, 0.28), white = new THREE.Color(1, 0.95, 0.85), red = new THREE.Color(1, 0.15, 0.1);
  for (let i = 0; i < 1400; i++) {
    const dist = 14 + Math.pow(r(), 0.7) * 320;
    const onStreetX = r() < 0.5;
    let x = windowX - dist;
    let z = (r() * 2 - 1) * (30 + dist * 1.2);
    // 碁盤目の道路に沿わせる
    if (onStreetX) z = Math.round(z / 38) * 38 + (r() - 0.5) * 3;
    else x = windowX - (Math.round(dist / 42) * 42 + (r() - 0.5) * 3);
    pts.push(x, GROUND_Y + 0.6, z);
    const k = r();
    const c = k < 0.6 ? warm : k < 0.85 ? white : red;
    cols.push(c.r, c.g, c.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const lights = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 1.6, sizeAttenuation: true, map: glowSprite(), vertexColors: true,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  lights.frustumCulled = false;
  group.add(lights);

  // 空（大きな円筒の内側に貼る）
  const sky = new THREE.Mesh(
    new THREE.CylinderGeometry(380, 380, 600, 48, 1, true),
    new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  sky.position.set(0, 0, 0);
  sky.rotation.y = Math.PI * 0.15;
  sky.renderOrder = -1;
  group.add(sky);

  return group;
}
