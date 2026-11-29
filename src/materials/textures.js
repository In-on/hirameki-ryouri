import * as THREE from 'three';
import { fbm, stretchedNoise, valueNoise, rng, clamp01, lerp, smoothstep } from './noise.js';

// ---------------------------------------------------------------------------
// 画像ファイルを使わず、コードで PBR テクスチャ（色・粗さ・法線）を生成する。
// 重い処理なので1枚ずつ生成し、間にフレームを挟んで画面が固まらないようにする。
// ---------------------------------------------------------------------------

// 次のフレームまで待つ（裏のタブでは描画が止まるので、タイマーでも進める）
const nextFrame = () => new Promise((r) => {
  let done = false;
  const go = () => { if (!done) { done = true; r(); } };
  requestAnimationFrame(go);
  setTimeout(go, 60);
});

function makeCanvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function hash2(x, y, seed = 0) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * サンプラー関数から 色 / 粗さ / 高さ を1ループで計算し、キャンバスにする。
 * sampler(u, v, out) は out.r, out.g, out.b（sRGB 0..1）, out.h（高さ0..1）, out.rough（0..1）を書く。
 */
function buildPBR(size, sampler, { normalStrength = 2, metal = 0 } = {}) {
  const color = makeCanvas(size);
  const rough = makeCanvas(size);
  const cctx = color.getContext('2d');
  const rctx = rough.getContext('2d');
  const cimg = cctx.createImageData(size, size);
  const rimg = rctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const out = { r: 0, g: 0, b: 0, h: 0, rough: 0.5 };
  const inv = 1 / size;

  for (let y = 0; y < size; y++) {
    const v = 1 - (y + 0.5) * inv; // キャンバス上端 = v=1（flipY と一致）
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) * inv;
      sampler(u, v, out);
      const i = y * size + x;
      const p = i * 4;
      cimg.data[p] = clamp01(out.r) * 255;
      cimg.data[p + 1] = clamp01(out.g) * 255;
      cimg.data[p + 2] = clamp01(out.b) * 255;
      cimg.data[p + 3] = 255;
      // three.js は G=粗さ, B=金属度 を読む
      rimg.data[p] = 255;
      rimg.data[p + 1] = clamp01(out.rough) * 255;
      rimg.data[p + 2] = metal * 255;
      rimg.data[p + 3] = 255;
      height[i] = out.h;
    }
  }
  cctx.putImageData(cimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  const normal = heightToNormal(height, size, normalStrength);
  return { color, rough, normal };
}

/** 高さマップから法線マップ（OpenGL形式, +Y上）を作る。端はラップして継ぎ目を防ぐ。 */
function heightToNormal(height, size, strength) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const s = strength * size / 256;
  for (let y = 0; y < size; y++) {
    const yu = ((y - 1 + size) % size) * size;
    const yd = ((y + 1) % size) * size;
    for (let x = 0; x < size; x++) {
      const xl = (x - 1 + size) % size;
      const xr = (x + 1) % size;
      const dx = (height[y * size + xr] - height[y * size + xl]) * s;
      const dy = (height[yu + x] - height[yd + x]) * s; // 上方向(+v)の勾配
      let nx = -dx, ny = -dy, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
      const p = (y * size + x) * 4;
      img.data[p] = (nx * 0.5 + 0.5) * 255;
      img.data[p + 1] = (ny * 0.5 + 0.5) * 255;
      img.data[p + 2] = (nz * 0.5 + 0.5) * 255;
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function heightFromCanvas(canvas) {
  const size = canvas.width;
  const data = canvas.getContext('2d').getImageData(0, 0, size, size).data;
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = data[i * 4] / 255;
  return h;
}

// ---------------------------------------------------------------------------
// 個別の素材
// ---------------------------------------------------------------------------

/** 濃いウォールナット材（キャビネット・アイランド）。木目は u 方向に流れる。 */
function walnut(size, seed = 11, light = false) {
  const fibers = stretchedNoise(6, 320, seed);
  const fibers2 = stretchedNoise(3, 90, seed + 1);
  const warp = fbm(3, 4, seed + 2);
  const knots = fbm(2, 3, seed + 3);
  const dark = light ? [0.36, 0.2, 0.11] : [0.12, 0.068, 0.04];
  const mid = light ? [0.56, 0.33, 0.18] : [0.22, 0.13, 0.075];
  const hi = light ? [0.7, 0.44, 0.25] : [0.33, 0.2, 0.12];
  return buildPBR(size, (u, v, o) => {
    const w = warp(u, v);
    const g = v * 22 + w * 1.1 + knots(u, v) * 0.35;
    let band = 0.5 + 0.5 * Math.sin(g * Math.PI * 2);
    band = band * band;
    const f = fibers(u, v) * 0.65 + fibers2(u, v) * 0.35;
    const t = clamp01(0.28 + band * 0.32 + (f - 0.5) * 0.85);
    const base = t < 0.5 ? 0 : 1;
    const k = t < 0.5 ? t * 2 : (t - 0.5) * 2;
    const a = base ? mid : dark, b = base ? hi : mid;
    o.r = lerp(a[0], b[0], k);
    o.g = lerp(a[1], b[1], k);
    o.b = lerp(a[2], b[2], k);
    o.h = f * 0.7 + band * 0.3;
    o.rough = 0.42 + (1 - f) * 0.2 - band * 0.08;
  }, { normalStrength: 1.6 });
}

/** 濃いグリーンの大理石（アイランド天板） */
function darkMarble(size, seed = 21) {
  const n = fbm(3, 5, seed);
  const n2 = fbm(4, 4, seed + 5);
  const cloud = fbm(2, 4, seed + 9);
  return buildPBR(size, (u, v, o) => {
    const a = n(u, v), b = n2(u, v), c = cloud(u, v);
    const t1 = u * 4 + v * 2 + a * 4.5;
    // 模様は控えめに：筋は細く・淡く、地の濃淡もゆるやかにして自然な石の表情にする
    let v1 = 1 - Math.abs(Math.sin(t1 * Math.PI));
    v1 = Math.pow(v1, 30) * (0.35 + 0.65 * c); // 場所によって筋が薄れる
    const t2 = -u * 2 + v * 4 + b * 5;
    let v2 = 1 - Math.abs(Math.sin(t2 * Math.PI));
    v2 = Math.pow(v2, 80) * c;
    const base0 = [0.045, 0.07, 0.06], base1 = [0.075, 0.115, 0.095];
    const m = smoothstep(0.25, 0.8, c);
    o.r = lerp(base0[0], base1[0], m) + v1 * 0.07 + v2 * 0.12;
    o.g = lerp(base0[1], base1[1], m) + v1 * 0.1 + v2 * 0.14;
    o.b = lerp(base0[2], base1[2], m) + v1 * 0.085 + v2 * 0.13;
    o.h = 0.5 + v1 * 0.02;
    o.rough = 0.1 + c * 0.06;
  }, { normalStrength: 0.4 });
}

/** テラコッタの床タイル（テクスチャ1枚に 4×4 枚） */
function terracottaTile(size, seed = 31) {
  const mott = fbm(4, 4, seed);
  const fine = valueNoise(Math.max(32, size / 4), seed + 2);
  const tiles = 4;
  const grout = 0.035;
  return buildPBR(size, (u, v, o) => {
    const tx = u * tiles, ty = v * tiles;
    const ix = Math.floor(tx), iy = Math.floor(ty);
    const fx = tx - ix, fy = ty - iy;
    const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
    const r = hash2(ix, iy, seed);
    const m = mott(u, v);
    const fn = fine(u * size / 4, v * size / 4);
    const tileMask = smoothstep(grout * 0.5, grout * 0.5 + 0.025, edge);
    const tint = 0.84 + r * 0.26 + (m - 0.5) * 0.25;
    const tr = 0.5 * tint, tg = 0.29 * tint * (0.95 + r * 0.08), tb = 0.21 * tint;
    const gr = 0.46 + fn * 0.06;
    o.r = lerp(gr, tr, tileMask);
    o.g = lerp(gr * 0.93, tg, tileMask);
    o.b = lerp(gr * 0.85, tb, tileMask);
    o.h = tileMask * (0.9 + (m - 0.5) * 0.1) + fn * 0.02;
    o.rough = lerp(0.88, 0.22 + m * 0.16 + r * 0.06, tileMask);
  }, { normalStrength: 3.0 });
}

/** 漆喰の壁 */
function plaster(size, seed = 41) {
  const n = fbm(6, 5, seed);
  const big = fbm(2, 3, seed + 1);
  return buildPBR(size, (u, v, o) => {
    const a = n(u, v), b = big(u, v);
    const t = 0.95 + (a - 0.5) * 0.06 + (b - 0.5) * 0.05;
    o.r = 0.84 * t; o.g = 0.78 * t; o.b = 0.69 * t;
    o.h = a;
    o.rough = 0.85;
  }, { normalStrength: 0.6 });
}

/** 白いクォーツ天板 */
function quartz(size, seed = 51) {
  const n = fbm(4, 4, seed);
  return buildPBR(size, (u, v, o) => {
    const x = Math.floor(u * size), y = Math.floor(v * size);
    const sp = hash2(x, y, seed);
    const a = n(u, v);
    let t = 0.93 + (a - 0.5) * 0.04;
    if (sp > 0.992) t -= 0.18 * (sp - 0.992) / 0.008;
    o.r = t; o.g = t * 0.985; o.b = t * 0.965;
    o.h = 0.5;
    o.rough = 0.22 + a * 0.06;
  }, { normalStrength: 0.2 });
}

/** つやのある明るいグレーの石（バックスプラッシュ） */
function backsplashStone(size, seed = 61) {
  const n = fbm(3, 5, seed);
  return buildPBR(size, (u, v, o) => {
    const a = n(u, v);
    const t = 0.74 + (a - 0.5) * 0.1;
    o.r = t; o.g = t * 0.975; o.b = t * 0.94;
    o.h = a * 0.3;
    o.rough = 0.18 + a * 0.08;
  }, { normalStrength: 0.3 });
}

/** ヘアライン加工のステンレス */
function brushedSteel(size, seed = 71) {
  const streak = stretchedNoise(4, 512, seed);
  const streak2 = stretchedNoise(2, 128, seed + 1);
  return buildPBR(size, (u, v, o) => {
    const s = streak(u, v) * 0.6 + streak2(u, v) * 0.4;
    const t = 0.78 + (s - 0.5) * 0.08;
    o.r = t; o.g = t; o.b = t * 1.01;
    o.h = s * 0.4;
    o.rough = 0.26 + s * 0.14;
  }, { normalStrength: 0.25, metal: 1 });
}

/** 黒い陶器・樹脂（家電） */
function darkSatin(size, seed = 81) {
  const n = fbm(8, 3, seed);
  return buildPBR(size, (u, v, o) => {
    const a = n(u, v);
    o.r = 0.05 + a * 0.01; o.g = 0.05 + a * 0.01; o.b = 0.055 + a * 0.01;
    o.h = a;
    o.rough = 0.38 + a * 0.08;
  }, { normalStrength: 0.15 });
}

/** ヘリンボーン張りのレンガ（正面の壁パネル）。90°のヘリンボーンを描き、UV回転で45°にする。 */
function herringboneBrick(size, seed = 91) {
  const unit = size / 8; // レンガ幅（短辺）
  const color = makeCanvas(size);
  const heightC = makeCanvas(size);
  const cctx = color.getContext('2d');
  const hctx = heightC.getContext('2d');
  cctx.fillStyle = '#3b2e27';
  cctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#000';
  hctx.fillRect(0, 0, size, size);
  const r = rng(seed);
  const gap = Math.max(2, unit * 0.09);
  const drawBrick = (x, y, w, h) => {
    const tone = 0.75 + r() * 0.4;
    const rr = Math.round(150 * tone), gg = Math.round(72 * tone), bb = Math.round(50 * tone);
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        cctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        cctx.fillRect(x + ox + gap / 2, y + oy + gap / 2, w - gap, h - gap);
        hctx.fillStyle = '#fff';
        hctx.fillRect(x + ox + gap / 2, y + oy + gap / 2, w - gap, h - gap);
      }
    }
  };
  // 鎖状の列: 横レンガ H_k=(k,k)、縦レンガ V_k=(k,k+1)。列は (2,-2) ずつずれる。周期は 4 単位。
  const periods = size / (unit * 4);
  for (let chain = -periods * 2 - 2; chain <= periods * 2 + 2; chain++) {
    for (let k = -size / unit - 4; k <= size / unit + 4; k++) {
      const bx = k + chain * 2, by = k - chain * 2;
      const px = bx * unit, py = by * unit;
      if (px > size + unit * 2 || py > size + unit * 2 || px < -unit * 3 || py < -unit * 3) continue;
      drawBrick(px, py, unit * 2, unit);
      drawBrick(px, py + unit, unit, unit * 2);
    }
  }
  // ざらつきを加える
  const img = cctx.getImageData(0, 0, size, size);
  const n = fbm(16, 3, seed + 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const p = (y * size + x) * 4;
      const k = 0.85 + n(x / size, 1 - y / size) * 0.3;
      img.data[p] *= k; img.data[p + 1] *= k; img.data[p + 2] *= k;
    }
  }
  cctx.putImageData(img, 0, 0);
  const h = heightFromCanvas(heightC);
  const rough = makeCanvas(size);
  const rctx = rough.getContext('2d');
  rctx.fillStyle = 'rgb(255, 225, 0)';
  rctx.fillRect(0, 0, size, size);
  return { color, rough, normal: heightToNormal(h, size, 2.2) };
}

// ---------------------------------------------------------------------------
// 描画系（アルファ付き・装飾）
// ---------------------------------------------------------------------------

function leafTexture(size = 256) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const r = rng(7);
  ctx.clearRect(0, 0, size, size);
  // 4枚の葉をアトラス状に描く（2×2）
  const half = size / 2;
  for (let i = 0; i < 4; i++) {
    const ox = (i % 2) * half, oy = Math.floor(i / 2) * half;
    ctx.save();
    ctx.translate(ox + half / 2, oy + half * 0.95);
    const g = ctx.createLinearGradient(0, 0, 0, -half * 0.9);
    const hue = 85 + r() * 25, l = 26 + r() * 10;
    g.addColorStop(0, `hsl(${hue}, 45%, ${l - 6}%)`);
    g.addColorStop(1, `hsl(${hue + 8}, 55%, ${l + 8}%)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(half * 0.32, -half * 0.25, half * 0.25, -half * 0.7, 0, -half * 0.9);
    ctx.bezierCurveTo(-half * 0.25, -half * 0.7, -half * 0.32, -half * 0.25, 0, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(210, 230, 170, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -half * 0.85);
    ctx.stroke();
    ctx.restore();
  }
  return c;
}

function nightGardenTexture(w = 512, h = 512) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0b1420');
  sky.addColorStop(0.45, '#13202a');
  sky.addColorStop(1, '#0a0f0b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  const r = rng(99);
  // 木々のシルエット
  for (let i = 0; i < 70; i++) {
    const x = r() * w, y = h * (0.25 + r() * 0.75), rad = 20 + r() * 70;
    ctx.fillStyle = `rgba(${12 + r() * 20}, ${26 + r() * 30}, ${16 + r() * 18}, ${0.5 + r() * 0.4})`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  // 庭の暖色の照明（ボケ）
  for (let i = 0; i < 14; i++) {
    const x = r() * w, y = h * (0.45 + r() * 0.5), rad = 4 + r() * 10;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad * 3);
    g.addColorStop(0, 'rgba(255, 205, 140, 0.9)');
    g.addColorStop(0.3, 'rgba(255, 170, 90, 0.35)');
    g.addColorStop(1, 'rgba(255, 170, 90, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - rad * 3, y - rad * 3, rad * 6, rad * 6);
  }
  return c;
}

function paintingTexture(w = 256, h = 200) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#e7c79a');
  sky.addColorStop(0.55, '#c98d5a');
  sky.addColorStop(1, '#4a3324');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#3a2a20';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.7);
  for (let x = 0; x <= w; x += 8) ctx.lineTo(x, h * 0.62 + Math.sin(x * 0.04) * 10 + Math.sin(x * 0.11) * 4);
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.fill();
  ctx.fillStyle = 'rgba(255, 240, 210, 0.85)';
  ctx.beginPath();
  ctx.arc(w * 0.7, h * 0.35, 14, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

/** 接地影（家具の足元を馴染ませる柔らかい影）。中心が濃く外に向かって消える。 */
function contactShadowTexture(size = 128) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = Math.abs((x + 0.5) / size - 0.5) * 2;
      const dy = Math.abs((y + 0.5) / size - 0.5) * 2;
      const d = Math.max(dx, dy) * 0.6 + Math.hypot(dx, dy) * 0.4;
      const a = Math.pow(clamp01(1 - d), 1.6);
      const p = (y * size + x) * 4;
      img.data[p] = 0; img.data[p + 1] = 0; img.data[p + 2] = 0;
      img.data[p + 3] = a * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** 光源のグロー（ダウンライトの発光面用） */
function glowTexture(size = 128) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,240,220,0.9)');
  g.addColorStop(0.55, 'rgba(255,220,180,0.15)');
  g.addColorStop(1, 'rgba(255,220,180,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

// ---------------------------------------------------------------------------
// THREE.Texture 化
// ---------------------------------------------------------------------------

function toTexture(canvas, { srgb = false, anisotropy = 4 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = anisotropy;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

function toPBRSet(raw, anisotropy) {
  return {
    map: toTexture(raw.color, { srgb: true, anisotropy }),
    roughnessMap: toTexture(raw.rough, { anisotropy }),
    normalMap: toTexture(raw.normal, { anisotropy }),
  };
}

/**
 * すべてのテクスチャを生成する。
 * @param {{textureSize:number, anisotropy:number}} quality
 * @param {(ratio:number, label:string)=>void} onProgress
 */
export async function createTextureLibrary(quality, onProgress = () => {}) {
  const S = quality.textureSize;
  const half = Math.max(256, S / 2);
  const an = quality.anisotropy;
  const jobs = [
    ['walnut', '木材', () => toPBRSet(walnut(S, 11), an)],
    ['walnutLight', '明るい木材', () => toPBRSet(walnut(half, 17, true), an)],
    ['marble', '大理石', () => toPBRSet(darkMarble(S), an)],
    ['tile', '床タイル', () => toPBRSet(terracottaTile(S), an)],
    ['plaster', '壁', () => toPBRSet(plaster(half), an)],
    ['quartz', '天板', () => toPBRSet(quartz(half), an)],
    ['backsplash', '壁面タイル', () => toPBRSet(backsplashStone(half), an)],
    ['steel', 'ステンレス', () => toPBRSet(brushedSteel(half), an)],
    ['darkSatin', '家電', () => toPBRSet(darkSatin(256), an)],
    ['brick', 'レンガ', () => toPBRSet(herringboneBrick(half), an)],
    ['decor', '装飾', () => ({
      leaf: toTexture(leafTexture(256), { srgb: true }),
      painting: toTexture(paintingTexture(), { srgb: true }),
      contactShadow: toTexture(contactShadowTexture(128)),
      glow: toTexture(glowTexture(128), { srgb: true }),
    })],
  ];

  const lib = {};
  for (let i = 0; i < jobs.length; i++) {
    const [key, label, fn] = jobs[i];
    onProgress(i / jobs.length, `${label}の質感を生成中…`);
    await nextFrame();
    lib[key] = fn();
  }
  onProgress(1, '完了');
  // 装飾テクスチャは繰り返さない
  for (const t of Object.values(lib.decor)) {
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  }
  return lib;
}
