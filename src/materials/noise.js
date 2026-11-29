// タイル可能（継ぎ目なく繰り返せる）なノイズ関数群。
// テクスチャを画像ファイルなしでコードから生成するために使う。

/** 再現可能な乱数（シード付き） */
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

/**
 * period × period の格子で周期的に繰り返す値ノイズ。
 * 戻り値の関数 (x, y) は格子単位の座標を受け取り 0..1 を返す。
 */
export function valueNoise(period, seed = 1) {
  const r = rng(seed);
  const grid = new Float32Array(period * period);
  for (let i = 0; i < grid.length; i++) grid[i] = r();
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const x0 = ((xi % period) + period) % period, y0 = ((yi % period) + period) % period;
    const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = grid[y0 * period + x0], b = grid[y0 * period + x1];
    const c = grid[y1 * period + x0], d = grid[y1 * period + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

/**
 * 周期的なフラクタルノイズ（fBm）。
 * u, v は 0..1 のテクスチャ座標。basePeriod は最初のオクターブの格子数。
 */
export function fbm(basePeriod, octaves = 4, seed = 1, persistence = 0.5) {
  const layers = [];
  for (let i = 0; i < octaves; i++) layers.push(valueNoise(basePeriod << i, seed * 31 + i * 7));
  let norm = 0, amp = 1;
  for (let i = 0; i < octaves; i++) { norm += amp; amp *= persistence; }
  return (u, v) => {
    let sum = 0, a = 1;
    for (let i = 0; i < octaves; i++) {
      const p = basePeriod << i;
      sum += layers[i](u * p, v * p) * a;
      a *= persistence;
    }
    return sum / norm;
  };
}

/** 異方性ノイズ：x方向とy方向で周期が異なる（木目・ヘアラインの繊維用） */
export function stretchedNoise(periodX, periodY, seed = 1) {
  const r = rng(seed);
  const grid = new Float32Array(periodX * periodY);
  for (let i = 0; i < grid.length; i++) grid[i] = r();
  return (u, v) => {
    const x = u * periodX, y = v * periodY;
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const x0 = ((xi % periodX) + periodX) % periodX, y0 = ((yi % periodY) + periodY) % periodY;
    const x1 = (x0 + 1) % periodX, y1 = (y0 + 1) % periodY;
    const s = xf * xf * (3 - 2 * xf), t = yf * yf * (3 - 2 * yf);
    const a = grid[y0 * periodX + x0], b = grid[y0 * periodX + x1];
    const c = grid[y1 * periodX + x0], d = grid[y1 * periodX + x1];
    return a + (b - a) * s + (c - a) * t + (a - b - c + d) * s * t;
  };
}

export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
