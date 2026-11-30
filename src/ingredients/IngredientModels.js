import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { rng } from '../materials/noise.js';

// ---------------------------------------------------------------------------
// 食材の3Dモデル（すべてコードで生成、実寸 m）。
// 原点 = 置いた時に接地する底面の中心。ポリゴン数はスマホ向けに控えめ。
// 新しい食材は BUILDERS に関数を1つ足すだけで追加できる。
// ---------------------------------------------------------------------------

const matCache = new Map();
/** 色・粗さ等が同じマテリアルは共有して軽くする */
function mat(color, rough = 0.6, extra = {}) {
  const key = `${color}|${rough}|${JSON.stringify(extra, (k, v) => (v && v.isTexture ? v.uuid : v))}`;
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra }));
  }
  return matCache.get(key);
}

const texCache = new Map();
/** キャンバスに描いたテクスチャ（霜降り・鮭の筋など） */
function canvasTex(key, w, h, draw) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  texCache.set(key, t);
  return t;
}

/** 頂点を法線方向に少しずらして、有機的なでこぼこにする */
function lumpy(geo, amp = 0.1, freq = 9, seed = 1) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const r = rng(seed);
  const a = r() * 10, b = r() * 10, c = r() * 10;
  const v = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    nn.fromBufferAttribute(nor, i);
    const d = Math.sin(v.x * freq + a) * Math.sin(v.y * freq * 1.3 + b) * Math.sin(v.z * freq * 0.9 + c);
    const len = v.length();
    v.addScaledVector(nn, d * amp * len);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** 回転体（半径, 高さ）の点列から */
function lathe(points, seg = 20) {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), seg);
}

/** 先細りのチューブ（タコの足・唐辛子・エビ） */
function taperTube(curve, r0, r1, seg = 16, radial = 8) {
  const g = new THREE.TubeGeometry(curve, seg, 1, radial, false);
  const pos = g.attributes.position;
  const p = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    curve.getPointAt(i / seg, c);
    const rad = r0 + (r1 - r0) * (i / seg);
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      p.fromBufferAttribute(pos, k).sub(c).multiplyScalar(rad).add(c);
      pos.setXYZ(k, p.x, p.y, p.z);
    }
  }
  g.computeVertexNormals();
  return g;
}

function mesh(geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// ---------------- テクスチャ ----------------
const marbledBeef = () => canvasTex('beef', 256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#8e1f1c'; ctx.fillRect(0, 0, w, h);
  const r = rng(3);
  for (let i = 0; i < 70; i++) {
    ctx.strokeStyle = `rgba(245,225,215,${0.35 + r() * 0.5})`;
    ctx.lineWidth = 1 + r() * 3;
    ctx.beginPath();
    let x = r() * w, y = r() * h;
    ctx.moveTo(x, y);
    for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 60; y += (r() - 0.5) * 30; ctx.lineTo(x, y); }
    ctx.stroke();
  }
});
const salmonTex = () => canvasTex('salmon', 256, 128, (ctx, w, h) => {
  ctx.fillStyle = '#f0784a'; ctx.fillRect(0, 0, w, h);
  for (let x = -h; x < w; x += 18) {
    ctx.strokeStyle = 'rgba(255,236,220,0.85)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.quadraticCurveTo(x + h * 0.4, h * 0.5, x + h * 0.2, h); ctx.stroke();
  }
});
const baconTex = () => canvasTex('bacon', 64, 256, (ctx, w, h) => {
  const bands = ['#b84a3e', '#f2d9c8', '#a63a30', '#efd2bf', '#c25445', '#f4dccb'];
  let y = 0;
  bands.forEach((c, i) => { const bh = h / bands.length; ctx.fillStyle = c; ctx.fillRect(0, y, w, bh + 1); y += bh; });
});
const labelTex = (key, bg, fg, text) => canvasTex(key, 256, 128, (ctx, w, h) => {
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = fg;
  ctx.font = 'bold 56px "Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 4);
});

// ---------------- ビルダー ----------------
const BUILDERS = {
  beef(g) {
    const geo = lumpy(new RoundedBoxGeometry(0.16, 0.026, 0.11, 3, 0.01), 0.04, 30, 1);
    g.add(mesh(geo, mat(0xffffff, 0.55, { map: marbledBeef() }), 0, 0.013, 0));
    g.add(mesh(new RoundedBoxGeometry(0.16, 0.024, 0.018, 2, 0.008), mat(0xf1e2cf, 0.5), 0, 0.013, -0.058));
  },
  pork(g) {
    for (let i = 0; i < 2; i++) {
      const y = 0.007 + i * 0.013;
      g.add(mesh(lumpy(new RoundedBoxGeometry(0.15, 0.012, 0.085, 2, 0.005), 0.03, 30, 2 + i), mat(0xe8a49b, 0.5), i * 0.015, y, i * 0.01, 0, i * 0.2));
      g.add(mesh(new RoundedBoxGeometry(0.15, 0.011, 0.02, 2, 0.005), mat(0xf6eee4, 0.45), i * 0.015 - Math.sin(i * 0.2) * 0.05, y, i * 0.01 - 0.05, 0, i * 0.2));
    }
  },
  chicken(g) {
    const s = new THREE.SphereGeometry(0.07, 24, 14);
    s.scale(1.15, 0.28, 0.8);
    g.add(mesh(lumpy(s, 0.09, 40, 4), mat(0xbf6f62, 0.58), 0, 0.019, 0));
    const skin = new THREE.SphereGeometry(0.066, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    skin.scale(1.12, 0.25, 0.78);
    g.add(mesh(lumpy(skin, 0.12, 35, 5), mat(0xc99773, 0.5), 0.005, 0.022, 0));
  },
  bacon(g) {
    for (let i = 0; i < 4; i++) {
      const geo = new THREE.BoxGeometry(0.2, 0.003, 0.032, 16, 1, 1);
      const pos = geo.attributes.position;
      for (let k = 0; k < pos.count; k++) pos.setY(k, pos.getY(k) + Math.sin(pos.getX(k) * 60 + i) * 0.003);
      geo.computeVertexNormals();
      g.add(mesh(geo, mat(0xffffff, 0.5, { map: baconTex() }), 0, 0.004 + i * 0.004, (i - 1.5) * 0.026, 0, (i - 1.5) * 0.05));
    }
  },
  sausage(g) {
    for (let i = 0; i < 4; i++) {
      const geo = new THREE.CapsuleGeometry(0.012, 0.075, 6, 12);
      g.add(mesh(geo, mat(0xb8603b, 0.32), (i % 2) * 0.006, 0.012 + Math.floor(i / 2) * 0.0, (i - 1.5) * 0.026, 0, 0, Math.PI / 2 + (i - 1.5) * 0.08));
    }
  },
  salmon(g) {
    const shape = new THREE.Shape();
    shape.moveTo(-0.065, 0); shape.lineTo(0.065, 0); shape.lineTo(0.05, 0.03); shape.quadraticCurveTo(0, 0.04, -0.06, 0.028); shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 });
    geo.translate(0, 0, -0.035);
    g.add(mesh(geo, mat(0xffffff, 0.4, { map: salmonTex() }), 0, 0.004, 0));
    g.add(mesh(new RoundedBoxGeometry(0.13, 0.006, 0.075, 2, 0.003), mat(0x9aa0a6, 0.3, { metalness: 0.3 }), 0, 0.003, 0));
  },
  tuna(g) {
    g.add(mesh(new RoundedBoxGeometry(0.16, 0.035, 0.06, 2, 0.004), mat(0x9e1426, 0.35), 0, 0.0175, 0));
  },
  shrimp(g) {
    for (let i = 0; i < 5; i++) {
      const pts = [];
      for (let k = 0; k <= 8; k++) {
        const a = Math.PI * 0.2 + (k / 8) * Math.PI * 1.15;
        pts.push(new THREE.Vector3(Math.cos(a) * 0.028, 0, Math.sin(a) * 0.028));
      }
      const geo = taperTube(new THREE.CatmullRomCurve3(pts), 0.011, 0.004, 14, 8);
      g.add(mesh(geo, mat(0xd99a86, 0.35), (i % 3) * 0.05 - 0.05, 0.011, Math.floor(i / 3) * 0.05 - 0.02, 0, i * 1.1));
    }
  },
  squid(g) {
    const body = lathe([[0, 0], [0.025, 0.02], [0.03, 0.08], [0.026, 0.14], [0.012, 0.18], [0, 0.19]], 16);
    body.rotateZ(-Math.PI / 2);
    g.add(mesh(lumpy(body, 0.02, 40, 7), mat(0xf0e4dc, 0.35), -0.02, 0.026, 0));
    const fin = new THREE.CircleGeometry(0.035, 12);
    fin.scale(1, 0.6, 1);
    g.add(mesh(fin, mat(0xeedfd6, 0.4, { side: THREE.DoubleSide }), 0.15, 0.026, 0, -Math.PI / 2));
    for (let i = 0; i < 6; i++) {
      const z = (i - 2.5) * 0.008;
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.02, 0.02, z), new THREE.Vector3(-0.07, 0.008, z * 1.6), new THREE.Vector3(-0.12, 0.005, z * 2.4 + Math.sin(i) * 0.01)]);
      g.add(mesh(taperTube(curve, 0.005, 0.002, 10, 6), mat(0xe9d2c8, 0.4)));
    }
  },
  octopus(g) {
    const pts = [];
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI * 2.6;
      const r = 0.07 * (1 - k / 15);
      pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
    }
    const geo = taperTube(new THREE.CatmullRomCurve3(pts), 0.02, 0.004, 40, 10);
    g.add(mesh(geo, mat(0xa8343c, 0.4), 0, 0.02, 0));
    const suck = new THREE.SphereGeometry(0.004, 6, 4);
    const c = new THREE.CatmullRomCurve3(pts);
    for (let k = 1; k < 20; k++) {
      const p = c.getPointAt(k / 22);
      g.add(mesh(suck, mat(0xf0d2c8, 0.5), p.x, 0.006, p.z));
    }
  },
  onion(g) {
    const geo = lathe([[0, 0], [0.02, 0.003], [0.045, 0.02], [0.05, 0.045], [0.04, 0.07], [0.012, 0.09], [0.003, 0.105], [0, 0.106]], 22);
    g.add(mesh(lumpy(geo, 0.03, 25, 8), mat(0xb7782e, 0.6), 0, 0, 0));
  },
  carrot(g) {
    const geo = lathe([[0, 0], [0.022, 0.006], [0.02, 0.06], [0.014, 0.12], [0.005, 0.17], [0, 0.18]], 14);
    geo.rotateZ(Math.PI / 2);
    g.add(mesh(lumpy(geo, 0.015, 60, 9), mat(0xe8711f, 0.5), 0.09, 0.022, 0));
    for (let i = 0; i < 5; i++) {
      g.add(mesh(new THREE.CylinderGeometry(0.0025, 0.002, 0.09, 5), mat(0x4f7a2a, 0.6), 0.13 + 0.04, 0.03 + i * 0.002, (i - 2) * 0.006, 0, 0, Math.PI / 2 - 0.3 + i * 0.12));
    }
  },
  potato(g) {
    const s = new THREE.SphereGeometry(0.045, 20, 14);
    s.scale(1.35, 0.8, 1);
    g.add(mesh(lumpy(s, 0.08, 14, 10), mat(0xb08a5a, 0.85), 0, 0.034, 0));
  },
  tomato(g) {
    const s = new THREE.SphereGeometry(0.04, 28, 18);
    const pos = s.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const a = Math.atan2(z, x);
      const k = 1 + Math.cos(a * 5) * 0.03 * (1 - Math.abs(y) / 0.04);
      pos.setXYZ(i, x * k, y * 0.82, z * k);
    }
    s.computeVertexNormals();
    g.add(mesh(s, mat(0xd0231a, 0.22), 0, 0.033, 0));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      g.add(mesh(new THREE.BoxGeometry(0.022, 0.002, 0.006), mat(0x3f6b22, 0.6), Math.cos(a) * 0.01, 0.066, Math.sin(a) * 0.01, 0, -a, 0.15));
    }
    g.add(mesh(new THREE.CylinderGeometry(0.002, 0.003, 0.012, 5), mat(0x3f6b22, 0.6), 0, 0.072, 0));
  },
  cabbage(g) {
    // 1/4 玉：外側の葉の曲面 + 2つの切り口。切り口の1つを下にして置く
    const h = new THREE.Group();
    const outer = new THREE.SphereGeometry(0.1, 24, 16, 0, Math.PI / 2, 0, Math.PI);
    h.add(mesh(lumpy(outer, 0.03, 30, 11), mat(0x8fb35a, 0.55, { side: THREE.DoubleSide })));
    const cutTex = canvasTex('cabbageCut', 128, 128, (ctx, w, hh) => {
      ctx.fillStyle = '#e7ecc4'; ctx.fillRect(0, 0, w, hh);
      ctx.strokeStyle = 'rgba(160,190,100,0.6)';
      for (let r = 6; r < w; r += 7) { ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(w / 2, hh / 2, r, 0, Math.PI * 2); ctx.stroke(); }
    });
    const cutMat = mat(0xffffff, 0.6, { map: cutTex, side: THREE.DoubleSide });
    h.add(mesh(new THREE.CircleGeometry(0.1, 20, Math.PI / 2, Math.PI), cutMat));                 // z=0 の面（x<0 側）
    h.add(mesh(new THREE.CircleGeometry(0.1, 20, -Math.PI / 2, Math.PI), cutMat, 0, 0, 0, 0, -Math.PI / 2)); // x=0 の面（z>0 側）
    h.rotation.z = -Math.PI / 2; // x=0 の切り口が床（y=0）に来る
    g.add(h);
  },
  greenpepper(g) {
    for (let i = 0; i < 2; i++) {
      const geo = lathe([[0, 0], [0.02, 0.004], [0.032, 0.03], [0.03, 0.06], [0.02, 0.075], [0.005, 0.08], [0, 0.08]], 20);
      const pos = geo.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        const a = Math.atan2(pos.getZ(k), pos.getX(k));
        const f = 1 + Math.cos(a * 4) * 0.12;
        pos.setX(k, pos.getX(k) * f); pos.setZ(k, pos.getZ(k) * f);
      }
      geo.computeVertexNormals();
      geo.rotateZ(Math.PI / 2);
      const m = mesh(geo, mat(0x2f7d22, 0.18), 0.04, 0.032, i * 0.07 - 0.035, 0, i * 0.6);
      g.add(m);
      g.add(mesh(new THREE.CylinderGeometry(0.004, 0.005, 0.02, 6), mat(0x4b6a26, 0.6), -0.048 + 0.0, 0.032, i * 0.07 - 0.035, 0, 0, Math.PI / 2));
    }
  },
  mushroom(g) {
    for (let i = 0; i < 4; i++) {
      const sub = new THREE.Group();
      const cap = new THREE.SphereGeometry(0.028, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      cap.scale(1, 0.55, 1);
      sub.add(mesh(lumpy(cap, 0.04, 30, 12 + i), mat(0x6b4426, 0.7), 0, 0.022, 0));
      sub.add(mesh(new THREE.CircleGeometry(0.027, 18), mat(0xe6d6bd, 0.8), 0, 0.022, 0, Math.PI / 2));
      sub.add(mesh(new THREE.CylinderGeometry(0.007, 0.009, 0.022, 8), mat(0xe3d3b8, 0.8), 0, 0.011, 0));
      sub.position.set((i % 2) * 0.06 - 0.03, 0, Math.floor(i / 2) * 0.06 - 0.03);
      sub.rotation.y = i;
      g.add(sub);
    }
  },
  garlic(g) {
    const geo = lathe([[0, 0], [0.02, 0.002], [0.032, 0.018], [0.03, 0.035], [0.015, 0.05], [0.003, 0.062], [0, 0.064]], 24);
    const pos = geo.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const a = Math.atan2(pos.getZ(k), pos.getX(k));
      const f = 1 + Math.abs(Math.cos(a * 4)) * 0.08;
      pos.setX(k, pos.getX(k) * f); pos.setZ(k, pos.getZ(k) * f);
    }
    geo.computeVertexNormals();
    g.add(mesh(geo, mat(0xf1e9e0, 0.65), 0, 0, 0));
  },
  negi(g) {
    const white = new THREE.CylinderGeometry(0.011, 0.012, 0.26, 12);
    white.rotateZ(Math.PI / 2);
    g.add(mesh(white, mat(0xf2f0e2, 0.45), -0.08, 0.012, 0));
    const green = new THREE.CylinderGeometry(0.009, 0.011, 0.2, 12);
    green.rotateZ(Math.PI / 2);
    g.add(mesh(green, mat(0x4d8a34, 0.45), 0.15, 0.012, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.004, 10), mat(0xd9cfa8, 0.8), -0.212, 0.012, 0, 0, 0, Math.PI / 2));
  },
  egg(g) {
    const geo = lathe([[0, 0], [0.012, 0.002], [0.02, 0.012], [0.022, 0.028], [0.018, 0.045], [0.01, 0.054], [0, 0.056]], 20);
    geo.rotateZ(Math.PI / 2);
    g.add(mesh(geo, mat(0xe9cfae, 0.55), 0.028, 0.021, 0));
  },
  cheese(g) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0); shape.lineTo(0.12, -0.04); shape.absarc(0, 0, 0.127, -0.32, 0.32, false); shape.lineTo(0, 0);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.055, bevelEnabled: false, curveSegments: 10 });
    geo.rotateX(-Math.PI / 2);
    geo.translate(-0.06, 0, 0);
    g.add(mesh(geo, mat(0xf2c64a, 0.55), 0, 0, 0));
  },
  butter(g) {
    g.add(mesh(new RoundedBoxGeometry(0.12, 0.04, 0.065, 2, 0.004), mat(0xf5e9c4, 0.5), 0, 0.02, 0));
    g.add(mesh(new THREE.PlaneGeometry(0.1, 0.045), mat(0xffffff, 0.6, { map: labelTex('butterLabel', '#c9a43f', '#fff7dc', 'バター') }), 0, 0.0405, 0, -Math.PI / 2));
  },
  rice(g) {
    g.add(mesh(new RoundedBoxGeometry(0.11, 0.16, 0.06, 3, 0.015), mat(0xf4f1ea, 0.7), 0, 0.08, 0));
    g.add(mesh(new THREE.PlaneGeometry(0.1, 0.05), mat(0xffffff, 0.6, { map: labelTex('riceLabel', '#2f6b3a', '#f4f1ea', 'お米') }), 0, 0.09, 0.0305));
  },
  pasta(g) {
    const geo = new THREE.CylinderGeometry(0.0009, 0.0009, 0.25, 3);
    geo.rotateZ(Math.PI / 2);
    const r = rng(14);
    for (let i = 0; i < 40; i++) {
      const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * 0.008;
      g.add(mesh(geo, mat(0xe9c977, 0.45), (r() - 0.5) * 0.01, 0.009 + Math.sin(a) * rr, Math.cos(a) * rr));
    }
    g.add(mesh(new THREE.TorusGeometry(0.0095, 0.002, 4, 16), mat(0x1f4fa0, 0.5), 0, 0.009, 0, 0, Math.PI / 2));
  },
  bread(g) {
    g.add(mesh(new RoundedBoxGeometry(0.2, 0.09, 0.11, 3, 0.02), mat(0xc58743, 0.65), 0, 0.045, 0));
    const top = new THREE.SphereGeometry(0.055, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    top.scale(1.8, 0.6, 1);
    g.add(mesh(lumpy(top, 0.04, 20, 15), mat(0x9c5a24, 0.6), 0, 0.085, 0));
    g.add(mesh(new THREE.PlaneGeometry(0.1, 0.08), mat(0xf2e6cf, 0.8), 0.1005, 0.045, 0, 0, Math.PI / 2));
  },

  // ---- 調味料（容器） ----
  salt(g) { shaker(g, 0xf7f7f7); },
  sugar(g) {
    g.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.1, 20), mat(0xd8e4e0, 0.05, { transparent: true, opacity: 0.4, metalness: 0.3 }), 0, 0.05, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.07, 16), mat(0xfbf8f1, 0.9), 0, 0.036, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.018, 20), mat(0xa0703f, 0.5), 0, 0.109, 0));
  },
  soy(g) { bottle(g, 0x2a1208, 0.9, 0xc81d1d, 0.2, 'しょうゆ', '#7a1414'); },
  miso(g) {
    g.add(mesh(new RoundedBoxGeometry(0.11, 0.06, 0.085, 2, 0.01), mat(0xa86f3c, 0.6), 0, 0.03, 0));
    g.add(mesh(new RoundedBoxGeometry(0.115, 0.012, 0.09, 2, 0.005), mat(0xe8e0cc, 0.3, { transparent: true, opacity: 0.8 }), 0, 0.064, 0));
    g.add(mesh(new THREE.PlaneGeometry(0.08, 0.04), mat(0xffffff, 0.6, { map: labelTex('misoLabel', '#5a3a1e', '#f3e3c4', '味噌') }), 0, 0.071, 0, -Math.PI / 2));
  },
  vinegar(g) { bottle(g, 0xe9d9a8, 0.25, 0xe0b62a, 0.24, '酢', '#806020'); },
  oil(g) { bottle(g, 0xe8c13d, 0.35, 0x2e7d32, 0.27, 'サラダ油', '#2e5d22'); },
  mayo(g) { squeeze(g, 0xf3e4b0, 0xc8102e, 'マヨネーズ'); },
  ketchup(g) { squeeze(g, 0xb8150f, 0x1b6e2e, 'ケチャップ'); },
  blackpepper(g) {
    g.add(mesh(lathe([[0, 0], [0.024, 0], [0.026, 0.03], [0.02, 0.09], [0.024, 0.12], [0.02, 0.15], [0.01, 0.165], [0, 0.167]], 18), mat(0x5b3a22, 0.4)));
    g.add(mesh(new THREE.SphereGeometry(0.012, 10, 8), mat(0x2b2b2b, 0.4), 0, 0.17, 0));
  },
  chili(g) {
    const r = rng(16);
    for (let i = 0; i < 6; i++) {
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.03, 0.01, 0.01 * (r() - 0.5)), new THREE.Vector3(0.06, 0.004, 0.02 * (r() - 0.5)));
      const pod = mesh(taperTube(curve, 0.007, 0.0015, 10, 6), mat(0x9a120c, 0.35), (r() - 0.5) * 0.03, 0.007, (i - 2.5) * 0.012, 0, (r() - 0.5) * 0.6);
      g.add(pod);
      g.add(mesh(new THREE.CylinderGeometry(0.002, 0.003, 0.01, 5), mat(0x4b5d24, 0.6), pod.position.x - 0.004, 0.007, pod.position.z, 0, 0, Math.PI / 2));
    }
  },
};

function shaker(g, fill) {
  g.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.09, 18), mat(0xdfe8e6, 0.05, { transparent: true, opacity: 0.35, metalness: 0.3 }), 0, 0.045, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.065, 14), mat(fill, 0.9), 0, 0.033, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.025, 18), mat(0xc9cacc, 0.25, { metalness: 1 }), 0, 0.1, 0));
}

function bottle(g, liquid, opacity, cap, height, label, labelBg) {
  const h = height;
  const glass = lathe([[0, 0], [0.032, 0], [0.034, 0.01], [0.034, h * 0.62], [0.02, h * 0.8], [0.013, h * 0.88], [0.013, h * 0.95], [0, h * 0.95]], 20);
  g.add(mesh(glass, mat(liquid, 0.08, { transparent: true, opacity: Math.max(opacity, 0.55), metalness: 0.2 })));
  g.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, h * 0.07, 14), mat(cap, 0.4), 0, h * 0.985, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.0345, 0.0345, h * 0.22, 20, 1, true), mat(0xffffff, 0.7, { map: labelTex(`lbl-${label}`, '#f6efe0', labelBg, label) }), 0, h * 0.35, 0));
}

function squeeze(g, fill, cap, label) {
  const body = lathe([[0, 0], [0.03, 0], [0.033, 0.03], [0.034, 0.12], [0.026, 0.16], [0.012, 0.18], [0, 0.18]], 18);
  body.scale(1, 1, 0.75);
  g.add(mesh(body, mat(fill, 0.25), 0, 0, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.03, 12), mat(cap, 0.4), 0, 0.19, 0));
  g.add(mesh(new THREE.PlaneGeometry(0.05, 0.04), mat(0xffffff, 0.6, { map: labelTex(`lbl-${label}`, '#fff8e6', '#b01020', label) }), 0, 0.08, 0.026));
}

/** 同じ素材の部品を1つのメッシュに結合する（1食材あたりのドローコールを数回に抑える） */
function mergeByMaterial(g) {
  g.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
  const groups = new Map();
  g.traverse((o) => {
    if (!o.isMesh) return;
    let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (!groups.has(o.material)) groups.set(o.material, []);
    groups.get(o.material).push(geo);
  });
  for (const c of [...g.children]) g.remove(c);
  for (const [material, list] of groups) {
    const merged = mergeGeometries(list, false);
    if (!merged) continue;
    const m = new THREE.Mesh(merged, material);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
}

// ---------------------------------------------------------------------------
// Blender で作ったモデル（public/models/ingredients/*.glb）
// tools/blender/build-models.bat で作り直せる。無い食材は上のコード製モデルを使う。
// ---------------------------------------------------------------------------
const glbCache = new Map();
const photos = new Map(); // 食材ID → Blender で描いた写真の URL

/** 一覧・詳細に使う写真（無ければ null。その時は 3D モデルから画像を作る） */
export function ingredientPhoto(id) { return photos.get(id) ?? null; }

/** 起動時に一度だけ読み込む。失敗した物はコード製モデルのまま */
export async function preloadIngredientModels(onProgress) {
  const base = `${import.meta.env.BASE_URL}models/ingredients/`;
  let list = [];
  try {
    const r = await fetch(`${base}manifest.json`, { cache: 'no-cache' });
    if (r.ok) {
      const j = await r.json();
      list = j.models || [];
      for (const id of j.photos || []) photos.set(id, `${import.meta.env.BASE_URL}images/ingredients/${id}.webp`);
    }
  } catch { /* 一覧が無ければコード製モデルだけで動く */ }
  if (!list.length) return;
  const loader = new GLTFLoader();
  let done = 0;
  await Promise.all(list.map(async (id) => {
    try {
      const gltf = await loader.loadAsync(`${base}${id}.glb`);
      const root = gltf.scene;
      root.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        o.geometry.userData.shared = true; // 使い回すので、切った時に捨てない
        const m = o.material;
        for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 4;
      });
      glbCache.set(id, root);
    } catch (e) {
      console.warn(`食材モデル ${id} を読み込めませんでした`, e);
    }
    done++;
    if (onProgress) onProgress(done / list.length);
  }));
}

/**
 * 食材の3Dモデルを作る。
 * @returns {THREE.Group} userData.size に外形寸法（Vector3）を持つ
 */
/**
 * 遊びやすさのため、キッチンで扱う食材は実物の FOOD_SCALE 倍の大きさで表示する（ユーザーの要望）。
 * 重さ・栄養・加熱の計算は実物の大きさのまま（Heating は大きさをこの倍率で割って使う）。
 * 冷蔵庫の中の飾りは棚に収まるよう scale: 1 で作る。
 */
export const FOOD_SCALE = 2;

export function createIngredientModel(id, { scale = FOOD_SCALE } = {}) {
  const g = new THREE.Group();
  g.name = `ingredient:${id}`;
  const inner = new THREE.Group();
  const glb = glbCache.get(id);
  if (glb) {
    // Blender で作ったモデル（形・質感とも焼き込み済み）。形と質感は共有して軽くする
    inner.add(glb.clone(true));
  } else {
    const build = BUILDERS[id];
    if (build) build(inner);
    else inner.add(mesh(new RoundedBoxGeometry(0.08, 0.06, 0.06, 2, 0.01), mat(0x999999, 0.6), 0, 0.03, 0));
    mergeByMaterial(inner);
  }
  inner.scale.setScalar(scale);
  g.add(inner);
  g.userData.scale = scale;
  const box = new THREE.Box3().setFromObject(g);
  g.userData.size = box.getSize(new THREE.Vector3());
  g.userData.bottom = box.min.y;
  g.userData.ingredientId = id;
  return g;
}
