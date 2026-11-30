import * as THREE from 'three';
import { Batcher } from './Batcher.js';

// ---------------------------------------------------------------------------
// おかいもの：狭めのコンビニエンスストア（別の3D空間。まだ買い物の機能は無い）。
// 白い壁に緑の帯、つやのあるベージュのタイル床、蛍光灯の天井、
// 奥の壁にドリンクの冷蔵ケース、真ん中と左の壁に空の棚、右にレジカウンターと
// 温かい物のケース（おでん・肉まん・揚げ物）と、その上の明るい看板。
// 看板の文字は、ぼかした「読めない文字」にしている（本物のお店の名前・商品名は使わない）。
// すべてコードで作る（画像ファイルは使わない）。
// ---------------------------------------------------------------------------

export const STORE = { x0: -4, x1: 4, z0: -5, z1: 5, h: 2.7 };
const COUNTER = { x0: 2.0, x1: 2.65, z0: -2.6, z1: 2.5, h: 0.95 };

// ---------------------------------------------------------------- テクスチャ
function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function tex(c, repeat = null, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  return t;
}

/** 床：60cm角のベージュのタイル（1枚の絵で 1.2m 四方＝2×2枚） */
function floorTexture() {
  const [c, g] = canvas(512, 512);
  g.fillStyle = '#e2d4bf';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4000; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,250,240' : '160,140,110'},${Math.random() * 0.06})`;
    const r = 2 + Math.random() * 10;
    g.beginPath(); g.arc(Math.random() * 512, Math.random() * 512, r, 0, Math.PI * 2); g.fill();
  }
  // タイルごとの色の差
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
    g.fillStyle = `rgba(${(x + y) % 2 ? '255,255,255' : '120,100,80'},0.03)`;
    g.fillRect(x * 256, y * 256, 256, 256);
  }
  g.strokeStyle = '#c9bca8';
  g.lineWidth = 3;
  for (let i = 0; i <= 2; i++) {
    g.beginPath(); g.moveTo(i * 256, 0); g.lineTo(i * 256, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i * 256); g.lineTo(512, i * 256); g.stroke();
  }
  return tex(c, 1 / 1.2);
}

/** 天井：60cm角の白い化粧板（小さな穴の模様） */
function ceilingTexture() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#f2f1ed';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(120,120,115,0.18)';
  for (let i = 0; i < 1600; i++) g.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5);
  g.strokeStyle = '#d6d4ce';
  g.lineWidth = 3;
  g.strokeRect(0, 0, 256, 256);
  return tex(c, 1 / 0.6);
}

/**
 * 読めない文字：ひらがな・カタカナ風の線を適当に組み合わせて描き、ぼかす。
 * 本物の言葉にならないので、どの商品名・店名にも見えない。
 */
function fakeText(g, x, y, size, n, color, { blur = 3, weight = 0.16, seed = 1 } = {}) {
  let s = seed * 9301 + 49297;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const [oc, og] = canvas(Math.ceil(size * n * 1.1 + 20), Math.ceil(size * 1.4 + 20));
  og.strokeStyle = color;
  og.lineCap = 'round';
  og.lineJoin = 'round';
  og.lineWidth = size * weight;
  for (let i = 0; i < n; i++) {
    const ox = 10 + i * size * 1.08, oy = 10 + size * 0.15;
    // 1文字＝横線・縦線・はらいを3〜5本（文字っぽい密度にして、ぼかすと読めない）
    const strokes = 3 + Math.floor(rnd() * 3);
    for (let k = 0; k < strokes; k++) {
      og.beginPath();
      const t = rnd();
      const x0 = ox + size * (0.12 + rnd() * 0.5), y0 = oy + size * (0.1 + rnd() * 0.7);
      if (t < 0.35) { og.moveTo(x0, y0); og.lineTo(x0 + size * (0.3 + rnd() * 0.45), y0 + size * (rnd() - 0.5) * 0.08); }
      else if (t < 0.65) { og.moveTo(x0, y0); og.lineTo(x0 + size * (rnd() - 0.5) * 0.1, Math.min(oy + size * 0.95, y0 + size * (0.35 + rnd() * 0.45))); }
      else { og.moveTo(x0, y0); og.quadraticCurveTo(x0 + size * 0.3, y0 + size * 0.1, x0 + size * (rnd() * 0.5 - 0.1), y0 + size * (0.3 + rnd() * 0.4)); }
      og.stroke();
    }
  }
  g.save();
  g.filter = `blur(${blur}px)`;
  g.drawImage(oc, x - 10, y - 10);
  g.restore();
}

/** 看板（温かい物）：色の背景・ぼかした文字・食べ物の絵 */
function signTexture(kind) {
  const W = 512, H = 300;
  const [c, g] = canvas(W, H);
  const bg = { oden: ['#f08a2c', '#c4561a'], bun: ['#e2392c', '#a51f18'], chicken: ['#f7c93c', '#e39a1c'] }[kind];
  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, bg[0]); grad.addColorStop(1, bg[1]);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  // 食べ物の絵（右側）
  const cx = W * 0.66, cy = H * 0.58;
  const glow = g.createRadialGradient(cx, cy, 10, cx, cy, 170);
  glow.addColorStop(0, 'rgba(255,255,255,0.35)'); glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  const ball = (x, y, r, c1, c2) => {
    const gg = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    gg.addColorStop(0, c1); gg.addColorStop(1, c2);
    g.fillStyle = gg; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  };
  if (kind === 'oden') {
    // 器と、だしの中の具（大根・卵・こんにゃく風）
    g.fillStyle = '#7b4a22'; g.beginPath(); g.ellipse(cx, cy + 40, 150, 70, 0, 0, Math.PI); g.fill();
    g.fillStyle = '#b8742c'; g.beginPath(); g.ellipse(cx, cy + 20, 150, 40, 0, 0, Math.PI * 2); g.fill();
    ball(cx - 70, cy, 38, '#fff8e6', '#d9c49a');
    ball(cx + 10, cy - 18, 42, '#fffaf0', '#e0cfa6');
    ball(cx + 80, cy + 2, 36, '#c78a3a', '#7d4a1c');
    ball(cx - 20, cy + 20, 30, '#f3e6c6', '#cbb27e');
  } else if (kind === 'bun') {
    g.fillStyle = 'rgba(255,240,220,0.5)'; g.beginPath(); g.ellipse(cx, cy + 62, 150, 26, 0, 0, Math.PI * 2); g.fill();
    ball(cx - 50, cy, 78, '#ffffff', '#e8e2d6');
    ball(cx + 70, cy + 10, 66, '#fffdf8', '#e4ddcf');
    g.fillStyle = '#c86a2a'; g.beginPath(); g.ellipse(cx + 70, cy + 8, 40, 24, 0.2, 0, Math.PI * 2); g.fill(); // 割った中身
    g.fillStyle = '#f2c94c'; g.beginPath(); g.ellipse(cx + 66, cy + 2, 22, 10, 0.2, 0, Math.PI * 2); g.fill();
  } else {
    // 揚げ物：でこぼこした衣のかたまり
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2, r = 70 + Math.sin(i * 2.3) * 22;
      ball(cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.55, 34 + (i % 3) * 6, '#f1b35a', '#a8621e');
    }
    ball(cx, cy, 70, '#eea94c', '#b06a22');
  }
  // ぼかした文字（大きな見出しと、小さな2行）
  fakeText(g, 26, 22, 64, 4, '#ffffff', { blur: 4.5, seed: kind.length * 7 + 1 });
  fakeText(g, 30, 150, 34, 4, '#fff6d8', { blur: 2.5, weight: 0.18, seed: kind.length * 7 + 2 });
  fakeText(g, 30, 196, 34, 4, '#fff6d8', { blur: 2.5, weight: 0.18, seed: kind.length * 7 + 3 });
  return tex(c);
}

/** 横長の札（ケースの上の黄色い札・ドリンクの緑の札） */
function labelTexture(bg, fg, n, seed, w = 512, h = 96) {
  const [c, g] = canvas(w, h);
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, bg[0]); grad.addColorStop(1, bg[1]);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  const size = h * 0.56;
  fakeText(g, (w - n * size * 1.08) / 2, (h - size) / 2 - 4, size, n, fg, { blur: 3.4, seed });
  return tex(c);
}

/** 窓の外：明るい昼の通り（ぼかした木・道・向かいの建物） */
function streetTexture() {
  const [c, g] = canvas(1024, 384);
  const sky = g.createLinearGradient(0, 0, 0, 240);
  sky.addColorStop(0, '#bfe0f5'); sky.addColorStop(1, '#eef6f6');
  g.fillStyle = sky; g.fillRect(0, 0, 1024, 384);
  g.filter = 'blur(6px)';
  // 向かいの建物
  for (let i = 0; i < 6; i++) {
    g.fillStyle = ['#d9c9b3', '#c9b8a6', '#e6ddd0', '#b9b1a6'][i % 4];
    g.fillRect(i * 180 - 20, 120 + (i % 2) * 20, 170, 140);
    g.fillStyle = 'rgba(80,110,130,0.5)';
    for (let k = 0; k < 4; k++) g.fillRect(i * 180 + k * 40, 150 + (i % 2) * 20, 26, 22);
  }
  // 街路樹
  for (let i = 0; i < 7; i++) {
    const x = 60 + i * 150;
    g.fillStyle = '#6a4a2e'; g.fillRect(x - 6, 190, 12, 90);
    g.fillStyle = ['#6fa24a', '#7cb356', '#5e9440'][i % 3];
    g.beginPath(); g.arc(x, 170, 62, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(x - 40, 195, 40, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(x + 42, 192, 44, 0, Math.PI * 2); g.fill();
  }
  // 歩道と道路
  g.fillStyle = '#cfcac2'; g.fillRect(0, 270, 1024, 40);
  g.fillStyle = '#8d8e90'; g.fillRect(0, 300, 1024, 84);
  g.fillStyle = '#f2f2ee'; for (let x = 0; x < 1024; x += 120) g.fillRect(x, 340, 60, 6);
  // 車（色のかたまり）
  for (const [x, col] of [[180, '#c8ccd2'], [560, '#e2e2e2'], [840, '#7a8794']]) {
    g.fillStyle = col; g.fillRect(x, 286, 120, 36);
    g.fillRect(x + 22, 266, 70, 26);
  }
  g.filter = 'none';
  return tex(c);
}

// ---------------------------------------------------------------- 組み立て
export function buildStore(quality) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdfe9ee);
  const hq = quality.tier === 'high';
  const S = STORE;
  const colliders = [];
  const col = (x0, x1, z0, z1) => colliders.push({ x0, x1, z0, z1 });

  const Phys = hq ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const M = {
    floor: new Phys({ map: floorTexture(), roughness: 0.16, ...(hq ? { clearcoat: 0.8, clearcoatRoughness: 0.08 } : {}) }),
    wall: new THREE.MeshStandardMaterial({ color: 0xf4f2ed, roughness: 0.75 }),
    ceiling: new THREE.MeshStandardMaterial({ map: ceilingTexture(), roughness: 0.9 }),
    green: new THREE.MeshStandardMaterial({ color: 0x2fa53a, roughness: 0.5 }),
    greenLight: new THREE.MeshStandardMaterial({ color: 0x8fd16a, roughness: 0.5 }),
    base: new THREE.MeshStandardMaterial({ color: 0xbdb5a8, roughness: 0.6 }),
    shelf: new THREE.MeshStandardMaterial({ color: 0xf3f3f1, roughness: 0.45, metalness: 0.1 }),
    shelfBack: new THREE.MeshStandardMaterial({ color: 0xe9e9e6, roughness: 0.6 }),
    priceRail: new THREE.MeshStandardMaterial({ color: 0x9fd77c, roughness: 0.45 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xd9dbde, roughness: 0.3, metalness: 0.55 }),
    darkFrame: new THREE.MeshStandardMaterial({ color: 0x3b3d40, roughness: 0.4, metalness: 0.6 }),
    counterFront: new THREE.MeshStandardMaterial({ color: 0xe7dccb, roughness: 0.55 }),
    counterTop: new THREE.MeshStandardMaterial({ color: 0xf6f5f2, roughness: 0.3 }),
    seam: new THREE.MeshStandardMaterial({ color: 0xcfc3b0, roughness: 0.6 }),
    door: new THREE.MeshStandardMaterial({ color: 0xd9ccb8, roughness: 0.55 }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    fridgeLight: new THREE.MeshBasicMaterial({ color: 0xf4fbff }),
    whitePlastic: new THREE.MeshStandardMaterial({ color: 0xf1f1ee, roughness: 0.35 }),
    blackPlastic: new THREE.MeshStandardMaterial({ color: 0x1d1e20, roughness: 0.35 }),
    screen: new THREE.MeshStandardMaterial({ color: 0x0f1820, roughness: 0.1, emissive: 0x16324a, emissiveIntensity: 0.6 }),
    basket: new THREE.MeshStandardMaterial({ color: 0x2f6fd6, roughness: 0.45 }),
    mat: new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.95 }),
    vent: new THREE.MeshStandardMaterial({ color: 0xdedcd6, roughness: 0.6 }),
  };
  const b = new Batcher(M);

  // ---- 床・天井・壁 ----
  b.box('floor', S.x1 - S.x0, 0.02, S.z1 - S.z0, 0, -0.01, 0);
  b.box('ceiling', S.x1 - S.x0, 0.02, S.z1 - S.z0, 0, S.h + 0.01, 0);
  const wall = (x0, x1, z0, z1) => { b.box('wall', x1 - x0, S.h, z1 - z0, (x0 + x1) / 2, S.h / 2, (z0 + z1) / 2); col(x0, x1, z0, z1); };
  wall(S.x0 - 0.1, S.x0, S.z0, S.z1);         // 左
  wall(S.x1, S.x1 + 0.1, S.z0, S.z1);         // 右
  wall(S.x0, S.x1, S.z0 - 0.1, S.z0);         // 奥
  // 緑の帯（3面）と幅木
  const band = (len, x, z, rotY) => {
    b.push(x, 0, z, rotY);
    b.box('green', len, 0.17, 0.012, 0, 2.2, 0.006);
    b.box('greenLight', len, 0.025, 0.013, 0, 2.105, 0.0065);
    b.box('base', len, 0.09, 0.012, 0, 0.045, 0.006);
    b.pop();
  };
  band(S.z1 - S.z0, S.x0, 0, Math.PI / 2);
  band(S.z1 - S.z0, S.x1, 0, -Math.PI / 2);
  band(S.x1 - S.x0, 0, S.z0, 0);

  // ---- 入口（手前のガラス面・自動ドア） ----
  const fz = S.z1;
  b.box('wall', 0.8, S.h, 0.1, S.x0 + 0.4, S.h / 2, fz + 0.05);
  b.box('wall', 1.6, S.h, 0.1, S.x1 - 0.8, S.h / 2, fz + 0.05);
  col(S.x0, S.x1, fz, fz + 0.1);
  const gx0 = S.x0 + 0.8, gx1 = S.x1 - 1.6;
  b.box('darkFrame', gx1 - gx0, 0.06, 0.08, (gx0 + gx1) / 2, 2.3, fz + 0.04);
  b.box('wall', gx1 - gx0, S.h - 2.33, 0.1, (gx0 + gx1) / 2, (S.h + 2.33) / 2, fz + 0.05);
  b.box('darkFrame', gx1 - gx0, 0.04, 0.08, (gx0 + gx1) / 2, 0.02, fz + 0.04);
  for (const x of [gx0, -1.75, -0.85, 0.05, 0.95, gx1]) b.box('darkFrame', 0.05, 2.3, 0.08, x, 1.15, fz + 0.04);
  b.box('darkFrame', 0.9, 0.04, 0.06, -1.3, 2.05, fz + 0.03);
  b.box('mat', 1.9, 0.012, 1.0, -0.85, 0.006, fz - 0.6);
  // 買い物かご（積み重ね）
  b.push(-2.9, 0, fz - 0.55);
  b.box('steel', 0.42, 0.2, 0.32, 0, 0.1, 0);
  for (let i = 0; i < 4; i++) {
    b.box('basket', 0.5, 0.012, 0.36, 0, 0.215 + i * 0.05, 0);
    b.box('basket', 0.5, 0.05, 0.012, 0, 0.24 + i * 0.05, -0.18);
    b.box('basket', 0.5, 0.05, 0.012, 0, 0.24 + i * 0.05, 0.18);
    b.box('basket', 0.012, 0.05, 0.36, -0.25, 0.24 + i * 0.05, 0);
    b.box('basket', 0.012, 0.05, 0.36, 0.25, 0.24 + i * 0.05, 0);
  }
  b.pop();
  col(-3.2, -2.6, fz - 0.8, fz - 0.3);

  // ---- 天井の蛍光灯・エアコン ----
  for (const x of [-2.6, -0.6, 1.4]) {
    for (const z of [-3.6, -1.3, 1.0, 3.3]) {
      b.box('steel', 1.3, 0.05, 0.2, x, S.h - 0.025, z);
      b.box('lamp', 1.22, 0.025, 0.035, x, S.h - 0.06, z - 0.05);
      b.box('lamp', 1.22, 0.025, 0.035, x, S.h - 0.06, z + 0.05);
    }
  }
  b.push(-1.6, S.h, 0.1);
  b.box('vent', 0.86, 0.06, 0.86, 0, -0.03, 0);
  b.box('darkFrame', 0.5, 0.01, 0.5, 0, -0.062, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    b.box('whitePlastic', 0.6, 0.012, 0.09, Math.sin(a) * 0.33, -0.065, Math.cos(a) * 0.33, { rotY: a });
  }
  b.pop();

  // ---- 空の棚（ゴンドラ）：白い金属、緑の値札レール ----
  const gondola = (x, z, len, depth, h, rotY, double) => {
    b.push(x, 0, z, rotY);
    b.box('base', len, 0.1, depth, 0, 0.05, 0);
    b.box('shelfBack', len, h, 0.04, 0, h / 2, double ? 0 : -depth / 2 + 0.02);
    for (const sx of [-len / 2, len / 2]) b.box('shelf', 0.03, h, depth, sx, h / 2, 0);
    const sides = double ? [1, -1] : [1];
    for (const s of sides) {
      const d = double ? depth / 2 - 0.03 : depth - 0.05;
      for (let i = 0; i < 5; i++) {
        const y = 0.16 + i * ((h - 0.25) / 4.3);
        const zc = double ? s * (d / 2 + 0.02) : 0.02;
        b.box('shelf', len - 0.04, 0.02, d, 0, y, zc);
        b.box('priceRail', len - 0.04, 0.035, 0.008, 0, y + 0.01, zc + s * (d / 2 + 0.004));
      }
    }
    b.pop();
  };
  // 真ん中の2列（両面）
  for (const x of [-2.15, -0.15]) {
    gondola(x, -0.3, 5.0, 0.9, 1.45, Math.PI / 2, true);
    col(x - 0.45, x + 0.45, -2.8, 2.2);
  }
  // 左の壁の棚（片面）
  gondola(S.x0 + 0.25, -0.5, 6.6, 0.5, 1.85, Math.PI / 2, false);
  col(S.x0, S.x0 + 0.5, -3.8, 2.8);

  // ---- 奥の壁：ドリンクの冷蔵ケース ----
  const fx0 = S.x0 + 0.1, nDoors = 6, dw = 0.82, fH = 2.05, fD = 0.75;
  const fx1 = fx0 + nDoors * dw;
  b.push((fx0 + fx1) / 2, 0, S.z0, 0);
  const fw = fx1 - fx0;
  b.box('darkFrame', fw + 0.06, 0.12, fD, 0, 0.06, fD / 2);
  b.box('darkFrame', fw + 0.06, 0.1, fD, 0, fH + 0.05, fD / 2);
  b.box('fridgeLight', fw, fH - 0.1, 0.02, 0, fH / 2 + 0.06, 0.03); // 奥の光る板
  for (let i = 0; i <= nDoors; i++) b.box('darkFrame', 0.045, fH, 0.06, -fw / 2 + i * dw, fH / 2 + 0.05, fD - 0.03);
  for (let i = 0; i < nDoors; i++) {
    const cx = -fw / 2 + dw * (i + 0.5);
    b.box('steel', 0.025, 0.7, 0.03, cx + dw / 2 - 0.08, 1.1, fD + 0.02); // 取っ手
    for (let k = 0; k < 5; k++) {
      const y = 0.32 + k * 0.36;
      b.box('shelf', dw - 0.04, 0.012, fD - 0.12, cx, y, fD / 2);
      b.box('priceRail', dw - 0.04, 0.03, 0.006, cx, y - 0.005, fD - 0.06);
    }
  }
  b.box('wall', fw + 0.06, S.h - fH - 0.1, fD, 0, (S.h + fH + 0.1) / 2, fD / 2); // ケースの上の壁
  b.pop();
  col(fx0 - 0.03, fx1 + 0.03, S.z0, S.z0 + fD);
  // ドリンクの札（緑）
  const drinkSign = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.26), new THREE.MeshBasicMaterial({ map: labelTexture(['#37b247', '#23913a'], '#ffffff', 4, 11), toneMapped: false }));
  drinkSign.position.set((fx0 + fx1) / 2, fH + 0.32, S.z0 + fD + 0.002);
  scene.add(drinkSign);
  // ガラスの扉
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(fw, fH - 0.1), new THREE.MeshStandardMaterial({ color: 0xdfeff5, roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.16, depthWrite: false }));
  glass.position.set((fx0 + fx1) / 2, fH / 2 + 0.06, S.z0 + fD - 0.01);
  glass.renderOrder = 2;
  scene.add(glass);
  // 飲み物のボトル（色とりどり。1本＝1インスタンス）
  {
    const prof = [[0, 0], [0.032, 0], [0.034, 0.02], [0.034, 0.14], [0.02, 0.18], [0.013, 0.2], [0.013, 0.215], [0, 0.215]].map(([x, y]) => new THREE.Vector2(x, y));
    const bottleGeo = new THREE.LatheGeometry(prof, 12);
    const capGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.018, 10);
    const labelGeo = new THREE.CylinderGeometry(0.0352, 0.0352, 0.06, 12, 1, true);
    const perShelf = 9, count = nDoors * 5 * perShelf;
    const bodies = new THREE.InstancedMesh(bottleGeo, new THREE.MeshStandardMaterial({ roughness: 0.15, metalness: 0.0, transparent: true, opacity: 0.88 }), count);
    const caps = new THREE.InstancedMesh(capGeo, new THREE.MeshStandardMaterial({ roughness: 0.4 }), count);
    const labels = new THREE.InstancedMesh(labelGeo, new THREE.MeshStandardMaterial({ roughness: 0.5 }), count);
    const palette = [0xf2a33a, 0x3f9fe0, 0xe8e2c0, 0x7cc35a, 0xd84a3a, 0xf0d24a, 0x9b6a3a, 0x48b8b0, 0xffffff, 0x2f4f8f];
    const m = new THREE.Matrix4(), c = new THREE.Color();
    let n = 0;
    for (let i = 0; i < nDoors; i++) {
      for (let k = 0; k < 5; k++) {
        const y = 0.32 + k * 0.36 + 0.006;
        const kind = (i * 5 + k * 3) % palette.length;
        for (let j = 0; j < perShelf; j++) {
          const x = fx0 + dw * i + 0.07 + j * ((dw - 0.14) / (perShelf - 1));
          for (const [mesh, oy] of [[bodies, 0], [caps, 0.224], [labels, 0.09]]) {
            m.makeTranslation(x, y + oy, S.z0 + fD - 0.17);
            mesh.setMatrixAt(n, m);
          }
          const base = palette[(kind + (j > 4 ? 1 : 0)) % palette.length];
          bodies.setColorAt(n, c.setHex(base).lerp(new THREE.Color(0xffffff), 0.12));
          caps.setColorAt(n, c.setHex([0xffffff, 0xe23a2a, 0x2a6fe2, 0x2aa64a][(kind + j) % 4]));
          labels.setColorAt(n, c.setHex(palette[(kind + 3) % palette.length]));
          n++;
        }
      }
    }
    for (const mesh of [bodies, caps, labels]) { mesh.instanceMatrix.needsUpdate = true; scene.add(mesh); }
  }

  // ---- 奥の壁の右：スタッフ用のドア（ここからキッチンに戻る） ----
  const doorX = 1.55; // ドリンクのケースとレジカウンターの間
  b.push(doorX, 0, S.z0, 0);
  b.box('darkFrame', 1.0, 2.12, 0.04, 0, 1.06, 0.02);
  b.box('door', 0.9, 2.05, 0.04, 0, 1.03, 0.045);
  b.box('steel', 0.12, 0.02, 0.03, 0.32, 1.0, 0.08, { radius: 0.008 });
  b.box('steel', 0.03, 0.03, 0.03, 0.38, 1.0, 0.07);
  b.box('whitePlastic', 0.3, 0.12, 0.01, 0, 1.6, 0.07);
  b.pop();
  const doorSign = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.1), new THREE.MeshBasicMaterial({ map: labelTexture(['#ffffff', '#eeeeee'], '#555555', 3, 23, 256, 96), toneMapped: false }));
  doorSign.position.set(doorX, 1.6, S.z0 + 0.077);
  scene.add(doorSign);

  // ---- 右：レジカウンター ----
  const C = COUNTER;
  const cLen = C.z1 - C.z0, cz = (C.z0 + C.z1) / 2, cx = (C.x0 + C.x1) / 2;
  b.box('base', C.x1 - C.x0 - 0.05, 0.08, cLen - 0.04, cx + 0.03, 0.04, cz);
  b.box('counterFront', C.x1 - C.x0, C.h - 0.12, cLen, cx, 0.08 + (C.h - 0.12) / 2, cz);
  for (let i = 1; i < 5; i++) b.box('seam', 0.006, C.h - 0.2, 0.012, C.x0 - 0.001, 0.48, C.z0 + (cLen * i) / 5); // 前板の継ぎ目
  b.box('steel', 0.01, 0.02, cLen, C.x0 - 0.002, 0.1, cz);
  b.box('counterTop', C.x1 - C.x0 + 0.08, 0.04, cLen + 0.04, cx - 0.02, C.h - 0.02, cz, { radius: 0.006 });
  col(C.x0 - 0.04, C.x1, C.z0, C.z1);
  // カウンターの後ろの棚（たばこ棚の代わりの、空の白い棚）
  gondola(S.x1 - 0.22, -0.3, 4.4, 0.4, 1.4, -Math.PI / 2, false);
  col(S.x1 - 0.45, S.x1, -2.5, 1.9);

  // レジ（画面・本体）とカード端末
  b.push(cx - 0.02, C.h, 1.75, -Math.PI / 2);
  b.box('whitePlastic', 0.42, 0.11, 0.34, 0, 0.055, 0, { radius: 0.02 });
  b.box('whitePlastic', 0.06, 0.22, 0.05, 0, 0.2, 0.02);
  b.box('whitePlastic', 0.4, 0.29, 0.04, 0, 0.42, 0.0, { rotX: -0.2, radius: 0.01 });
  b.box('screen', 0.34, 0.23, 0.01, 0, 0.425, 0.026, { rotX: -0.2 });
  b.box('blackPlastic', 0.11, 0.07, 0.15, 0.3, 0.035, 0.08, { radius: 0.01 });
  b.box('screen', 0.06, 0.04, 0.005, 0.3, 0.075, 0.07, { rotX: -0.5 });
  b.pop();
  // コーヒーマシン・ストロー立て（カウンターの奥の端）
  b.push(cx + 0.05, C.h, -2.25, -Math.PI / 2);
  b.box('blackPlastic', 0.34, 0.55, 0.36, 0, 0.275, 0, { radius: 0.02 });
  b.box('steel', 0.3, 0.06, 0.3, 0, 0.52, 0.02);
  b.box('screen', 0.12, 0.08, 0.005, 0, 0.42, 0.183);
  b.box('steel', 0.2, 0.02, 0.16, 0, 0.1, 0.13);
  b.pop();
  b.cylinder('blackPlastic', 0.05, 0.05, 0.16, cx + 0.12, C.h + 0.08, -1.85, { segments: 14 });
  for (let i = 0; i < 9; i++) b.cylinder('whitePlastic', 0.004, 0.004, 0.24, cx + 0.12 + Math.sin(i * 2.4) * 0.03, C.h + 0.2, -1.85 + Math.cos(i * 2.4) * 0.03, { segments: 5 });

  // ---- 温かい物のケース 3台（おでん・中華まん・揚げ物）と看板 ----
  const cases = [['oden', -1.15], ['bun', -0.2], ['chicken', 0.75]];
  const lblMats = [];
  for (const [kind, z] of cases) {
    const w = 0.82, d = 0.5, h = 0.72;
    b.push(cx, C.h, z, -Math.PI / 2); // ローカル +z がお客さん側（-x）
    b.box('steel', w, 0.06, d, 0, 0.03, 0);
    b.box('steel', w, 0.05, d, 0, h - 0.025, 0);
    for (const sx of [-w / 2 + 0.015, w / 2 - 0.015]) for (const sz of [-d / 2 + 0.015, d / 2 - 0.015]) b.box('steel', 0.03, h, 0.03, sx, h / 2, sz);
    for (let i = 0; i < 3; i++) b.box('steel', w - 0.04, 0.01, d - 0.04, 0, 0.08 + i * 0.21, 0);
    b.box('steel', w, 0.13, 0.04, 0, h + 0.07, d / 2 - 0.04); // 札の枠
    b.pop();
    // 札（ぼかした文字）
    const lbl = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.06, 0.11), new THREE.MeshBasicMaterial({ map: labelTexture(['#fff1a6', '#f7d25a'], '#d6372a', kind === 'bun' ? 6 : 4, kind.length * 13), toneMapped: false }));
    lbl.position.set(cx - d / 2 + 0.015, C.h + h + 0.07, z);
    lbl.rotation.y = -Math.PI / 2;
    scene.add(lbl);
    lblMats.push(lbl);
    // 中身
    const items = new THREE.Group();
    items.position.set(cx, C.h, z);
    items.rotation.y = -Math.PI / 2;
    scene.add(items);
    for (let shelf = 0; shelf < 3; shelf++) {
      const y = 0.09 + shelf * 0.21;
      if (kind === 'bun') {
        const geo = new THREE.SphereGeometry(0.072, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
        geo.scale(1, 0.8, 1);
        const mat = new THREE.MeshStandardMaterial({ color: 0xf8f5ee, roughness: 0.55 });
        for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(geo, mat); m.position.set(-0.24 + i * 0.24, y, 0); items.add(m); }
      } else if (kind === 'chicken') {
        const mat = new THREE.MeshStandardMaterial({ color: 0xc77c30, roughness: 0.75 });
        for (let i = 0; i < 4; i++) {
          const geo = new THREE.IcosahedronGeometry(0.055, 1);
          const p = geo.attributes.position;
          for (let k = 0; k < p.count; k++) { const s = 1 + Math.sin(k * 7.1 + i) * 0.16; p.setXYZ(k, p.getX(k) * s * 1.2, p.getY(k) * s * 0.45, p.getZ(k) * s); }
          geo.computeVertexNormals();
          const m = new THREE.Mesh(geo, mat); m.position.set(-0.27 + i * 0.18, y + 0.02, (i % 2) * 0.05 - 0.02); m.rotation.y = i; items.add(m);
        }
      } else {
        // おでん：四角い鍋の仕切りと、だし・具
        if (shelf === 0) {
          const pot = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.09, 0.4), M.steel); pot.position.set(0, y + 0.045, 0); items.add(pot);
          const broth = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.005, 0.36), new THREE.MeshStandardMaterial({ color: 0xc08a3e, roughness: 0.1 })); broth.position.set(0, y + 0.085, 0); items.add(broth);
          const colors = [0xf2e8cc, 0xd9b37a, 0x8a5a2e, 0xf6f0e0, 0xb87a3a];
          for (let i = 0; i < 10; i++) {
            const m = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 8), new THREE.MeshStandardMaterial({ color: colors[i % 5], roughness: 0.4 }));
            m.position.set(-0.3 + (i % 5) * 0.15, y + 0.085, i < 5 ? -0.08 : 0.08); m.scale.y = 0.6; items.add(m);
          }
        } else {
          const cup = new THREE.MeshStandardMaterial({ color: 0xf0ede4, roughness: 0.5 });
          for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.07, 14), cup); m.position.set(-0.27 + i * 0.18, y + 0.035, 0); items.add(m); }
        }
      }
    }
    // ケースの中の明かり（温かい色）とガラス
    const warm = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.06, 0.02), new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false }));
    warm.position.set(cx, C.h + h - 0.06, z);
    warm.rotation.x = Math.PI / 2;
    scene.add(warm);
    const gl = new THREE.Mesh(new THREE.BoxGeometry(d, h - 0.1, w - 0.04), new THREE.MeshStandardMaterial({ color: 0xfff6e8, roughness: 0.05, transparent: true, opacity: 0.12, depthWrite: false }));
    gl.position.set(cx, C.h + h / 2, z);
    gl.renderOrder = 2;
    scene.add(gl);
    // 看板（右の壁の上）
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.55), new THREE.MeshBasicMaterial({ map: signTexture(kind), toneMapped: false, color: 0xe8e8e8 }));
    sign.position.set(S.x1 - 0.045, 2.13, z);
    sign.rotation.y = -Math.PI / 2;
    scene.add(sign);
    b.box('steel', 0.04, 0.6, 0.98, S.x1 - 0.02, 2.13, z);
  }
  // 看板の上の金属の枠
  b.box('steel', 0.06, 0.04, 2.9, S.x1 - 0.04, 2.43, -0.2);

  // ---- 壁のポスター（ぼかした文字） ----
  {
    const [c, g] = canvas(256, 360);
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 360);
    fakeText(g, 70, 30, 52, 2, '#333333', { blur: 2.5, seed: 41 });
    fakeText(g, 70, 96, 52, 2, '#333333', { blur: 2.5, seed: 42 });
    g.fillStyle = '#2fa53a'; g.fillRect(30, 290, 196, 14);
    g.fillStyle = '#3f7fd6'; g.fillRect(30, 308, 196, 10);
    const poster = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.6), new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.6 }));
    poster.position.set(S.x0 + 0.012, 1.45, 3.6);
    poster.rotation.y = Math.PI / 2;
    scene.add(poster);
  }

  // ---- 外（入口のガラスの向こう） ----
  const street = new THREE.Mesh(new THREE.PlaneGeometry(16, 6), new THREE.MeshBasicMaterial({ map: streetTexture(), toneMapped: false, color: 0xdddddd }));
  street.position.set(-0.5, 1.6, S.z1 + 6);
  street.rotation.y = Math.PI;
  scene.add(street);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(16, 6.2), new THREE.MeshBasicMaterial({ color: 0xbab6ae }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(-0.5, -0.01, S.z1 + 3.1);
  scene.add(ground);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(gx1 - gx0, 2.3), new THREE.MeshStandardMaterial({ color: 0xe6f2f6, roughness: 0.03, metalness: 0.3, transparent: true, opacity: 0.12, depthWrite: false }));
  front.position.set((gx0 + gx1) / 2, 1.15, fz + 0.04);
  front.renderOrder = 2;
  scene.add(front);

  b.build(scene, { castShadow: false, receiveShadow: false });

  // ---- 照明：明るい蛍光灯の店内 ----
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9ad98, 0.55));
  for (const z of [-3.6, -1.3, 1.0, 3.3]) {
    const l = new THREE.RectAreaLight(0xfffbf4, hq ? 3.2 : 2.8, 5.6, 0.35);
    l.position.set(-0.6, S.h - 0.07, z);
    l.lookAt(-0.6, 0, z);
    scene.add(l);
  }
  const fill = new THREE.DirectionalLight(0xfff8ee, 0.35);
  fill.position.set(-1, 3, 4);
  scene.add(fill);

  return {
    scene,
    colliders,
    spawn: { position: new THREE.Vector3(doorX, 0, S.z0 + 0.85), yaw: Math.PI + 0.36 }, // 店の中（入口とレジの方）を向く
    exitDoor: new THREE.Vector3(doorX, 0, S.z0),
    baked: false,
  };
}
