import * as THREE from 'three';

// ---------------------------------------------------------------------------
// 加熱（第4段階）：食材の中心温度・焼き色・状態を計算し、色・質感・形・重さに反映する
//
// ※ すべてゲーム用の「推定値（目安）」。実測値ではない。
//   ・中心温度：熱の伝わる速さ（熱拡散率 約1.4×10⁻⁷ m²/s）と、切れの厚さから求める
//   ・焼き色：鍋肌が130℃を超えると、温度が高いほど早く付く（メイラード反応の目安）。中火で約13分（ゲーム内）でこんがり
//   ・ゲーム内の時間は実際の SIM_SPEED 倍の速さで進む
// ---------------------------------------------------------------------------

export const SIM_SPEED = 8;
const ALPHA = 1.4e-7;

/**
 * 食材ごとの加熱の性質（目安）
 *  done：火が通ったとみなす中心温度（℃）
 *  raw / cooked：生と加熱後の代表色（この比で色を変える。null は色が変わらない）
 *  shrink：[横, 高さ] の縮み（火が通りきった時）
 *  loss：焼いた時に水分が抜けて減る重さの割合（茹でると少なめ）
 */
export const COOK = {
  chicken: { done: 75, raw: 0xc98176, cooked: 0xe6d3b6, shrink: [0.86, 1.06], loss: 0.25 },
  pork: { done: 75, raw: 0xd98a80, cooked: 0xe4d2bf, shrink: [0.88, 1.04], loss: 0.25 },
  beef: { done: 63, raw: 0x9c2722, cooked: 0x8c654c, shrink: [0.88, 1.06], loss: 0.22 },
  bacon: { done: 70, raw: 0xc25445, cooked: 0xa84a33, shrink: [0.8, 1], loss: 0.35 },
  sausage: { done: 72, raw: 0xb4603a, cooked: 0x9a4a2a, shrink: [0.98, 1.02], loss: 0.1 },
  salmon: { done: 62, raw: 0xf0784a, cooked: 0xf2b8a0, shrink: [0.92, 1], loss: 0.18 },
  tuna: { done: 60, raw: 0x9e1426, cooked: 0xb89a8c, shrink: [0.92, 1], loss: 0.2 },
  shrimp: { done: 70, raw: 0xc9a89a, cooked: 0xf08a55, shrink: [0.9, 1], loss: 0.2 },
  squid: { done: 70, raw: 0xe8ddd4, cooked: 0xfaf3ea, shrink: [0.8, 1.1], loss: 0.3 },
  octopus: { done: 70, raw: 0xb13a46, cooked: 0xc0505a, shrink: [0.95, 1], loss: 0.2 },
  onion: { done: 85, raw: 0xe4dec4, cooked: 0xe0c88e, shrink: [0.95, 0.72], loss: 0.35 },
  carrot: { done: 90, raw: 0xec7a20, cooked: 0xf08a38, shrink: [0.97, 0.95], loss: 0.1 },
  potato: { done: 92, raw: 0xf0dfa6, cooked: 0xf3dc98, shrink: [1, 1], loss: 0.08 },
  tomato: { done: 80, raw: 0xcf2412, cooked: 0xc8381c, shrink: [0.9, 0.6], loss: 0.4 },
  cabbage: { done: 85, raw: 0xcfdca0, cooked: 0xb7c97a, shrink: [0.85, 0.55], loss: 0.4 },
  greenpepper: { done: 85, raw: 0x2f7a20, cooked: 0x3d7426, shrink: [0.95, 0.8], loss: 0.2 },
  mushroom: { done: 80, raw: 0x6e4226, cooked: 0x5a3820, shrink: [0.85, 0.8], loss: 0.35 },
  garlic: { done: 85, raw: 0xe6dfd2, cooked: 0xeed9a0, shrink: [0.95, 0.95], loss: 0.2 },
  negi: { done: 85, raw: 0xe4e2d2, cooked: 0xdcdcaa, shrink: [0.95, 0.8], loss: 0.3 },
  egg: { done: 75, raw: null, cooked: null, shrink: [1, 1], loss: 0.02 },
  cheese: { done: 60, raw: 0xf2c64a, cooked: 0xf7cf52, shrink: [1.12, 0.6], loss: 0.05 },
  butter: { done: 40, raw: 0xe8d18f, cooked: 0xf0d070, shrink: [1.2, 0.3], loss: 0.1 },
  bread: { done: 60, raw: null, cooked: null, shrink: [1, 1], loss: 0.05 },
  // 米：炊くと水を吸って約2.2倍の重さになる（茹で＝×0.35 なので -1.2/0.35）
  rice: { done: 95, raw: null, cooked: null, shrink: [1, 1], loss: -1.2 / 0.35 },
};
const DEFAULT_COOK = { done: 75, raw: null, cooked: null, shrink: [1, 1], loss: 0.15 };
export const cookInfo = (id) => COOK[id] || DEFAULT_COOK;

/** 熱が伝わる厚さ（m）：切った物は1切れの大きさ、切っていない物は一番薄い方向の寸法 */
export function thickness(item) {
  if (item.cut?.pieceSize) return item.cut.pieceSize;
  const s = item.object.userData.size;
  // 外形の箱は凸凹の分だけ実際より厚いので、平均的な厚さとして 0.65 倍にする
  const k = item.object.userData.scale || 1; // 表示は実物より大きいので戻す
  return Math.max(0.003, (Math.min(s.x, s.y, s.z) / k) * 0.65);
}

/** 加熱の記録を用意する */
function cookData(item) {
  if (!item.cook) {
    item.cook = { core: 20, peakCore: 20, brown: 0, time: 0, method: null, done: false, w0: item.weight, oil: 0 };
  }
  return item.cook;
}

/**
 * 1ステップ分の加熱
 * @param cw 入っている調理器具（temp：鍋肌の温度、liquid：'water' | 'oil' | 'deepOil' | null）
 * @param dtSim ゲーム内の経過秒
 */
export function heatItem(item, cw, dtSim) {
  const c = cookData(item);
  const info = cookInfo(item.ingredient.id);
  const wet = cw.liquid === 'water';
  const deep = cw.liquid === 'deepOil';
  // 液体の中は全体から熱が入るので速い。フライパンは片面から（ひっくり返す前提の目安）
  const k = wet || deep ? 14 : 10;
  const L = thickness(item);
  const tau = (L * L) / (ALPHA * k);
  // 水分のある食材は、中心が100℃を大きく超えない
  const target = Math.min(cw.temp, 100);
  c.core += (target - c.core) * (1 - Math.exp(-dtSim / tau));
  c.peakCore = Math.max(c.peakCore, c.core);
  if (cw.temp > 45) c.time += dtSim;
  if (!wet && cw.temp > 130) {
    // 焼き色：揚げ油の中はムラなく付くが少し遅い。油なしは焦げやすい
    // 混ぜ続けると鍋肌に触れる時間が減るので焦げにくい（その分、全体にむらなく付く）
    const stir = cw.stirredRecently ? 0.75 : 1;
    const rate = ((cw.temp - 130) / 100) * 0.0016 * (deep ? 0.7 : cw.liquid === 'oil' ? 1 : 1.35) * stir;
    c.brown += rate * dtSim;
  }
  c.method = wet ? 'boil' : deep ? 'fry' : 'grill';
  if (c.core >= info.done) c.done = true;
  // 揚げ物は油を吸う（重さ・カロリーに効く。第6段階の栄養計算で使う）
  if (deep && cw.temp > 120) c.oil = Math.min(c.w0 * 0.1, c.oil + c.w0 * 0.0004 * dtSim);
}

/** 加熱の状態 → item.state */
export function cookState(item, onHeat) {
  const c = item.cook;
  if (!c) return item.state;
  if (c.brown >= 1) return 'burnt';
  if (c.done) return { grill: 'grilled', boil: 'boiled', fry: 'fried' }[c.method] || 'grilled';
  if (onHeat) return 'cooking';
  if (c.peakCore > 35) return 'undercooked';
  return item.ingredient.category === 'seasoning' ? 'fresh' : 'raw';
}

const _c = new THREE.Color();
const GOLDEN = new THREE.Color(0.62, 0.42, 0.24); // こんがり
const BURNT = new THREE.Color(0.09, 0.07, 0.06);  // 焦げ
const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 食材の見た目に加熱の結果を反映する（色・ツヤ・縮み）と重さの変化 */
export function applyCookLook(item) {
  const c = item.cook;
  if (!c) return;
  const info = cookInfo(item.ingredient.id);
  const d = smooth(c.peakCore, 32, info.done);      // 火の通り具合 0〜1
  const b = c.brown;
  // 1) 色：生 → 加熱後の色の比をかける、焼き色・焦げをかける
  const f = new THREE.Color(1, 1, 1);
  if (info.raw != null && info.cooked != null) {
    const r = new THREE.Color(info.raw), k = new THREE.Color(info.cooked);
    // 切った物は断面の色＝生の代表色なので比をそのまま使う。
    // 丸ごとの物は皮など別の色も含むので、強くかけると白っぽく光る → 控えめにする
    const lim = item.cut ? 3.2 : 1.35;
    const ratio = (a, b) => THREE.MathUtils.clamp(a / Math.max(b, 0.03), 1 / lim, lim);
    f.setRGB(ratio(k.r, r.r), ratio(k.g, r.g), ratio(k.b, r.b));
    f.lerpColors(new THREE.Color(1, 1, 1), f, d);
  }
  // たれ（醤油など）がからんだ色
  if (item.glaze && item.glaze.k > 0) f.multiply(new THREE.Color(1, 1, 1).lerp(item.glaze.color.clone().multiplyScalar(1.6), item.glaze.k));
  _c.setRGB(1, 1, 1).lerp(GOLDEN, smooth(b, 0, 0.75));
  _c.lerp(BURNT, smooth(b, 0.8, 1.4));
  f.multiply(_c);
  // 2) ツヤ：油で焼く・揚げるとテカる、茹でるとしっとり
  const gloss = c.method === 'boil' ? 0.32 : c.method === 'fry' ? 0.22 : 0.3;
  item.object.traverse((o) => {
    if (!o.isMesh || o.userData.interactable) return;
    if (!o.userData.cookMat) {
      // この食材専用の質感にする（他の同じ食材の見た目を変えないように）。切り口つきの形は質感が複数
      o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
      o.userData.cookMat = true;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      o.userData.baseColor = ms.map((m) => m.color.clone());
      o.userData.baseRough = ms.map((m) => m.roughness);
    }
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    ms.forEach((m, i) => {
      m.color.copy(o.userData.baseColor[i]).multiply(f);
      m.roughness = THREE.MathUtils.lerp(o.userData.baseRough[i], gloss, Math.min(1, d + smooth(b, 0, 0.3)));
    });
  });
  // 3) 形：火が通るほど縮む（肉は縮んで厚く、野菜はしんなり低く）
  const [sx, sy] = info.shrink;
  const kx = THREE.MathUtils.lerp(1, sx, d), ky = THREE.MathUtils.lerp(1, sy, d);
  item.object.scale.set(kx, ky, kx);
  // 4) 重さ：水分が抜ける（茹でると少なめ）＋揚げ油を吸う
  const loss = info.loss * d * (c.method === 'boil' ? 0.35 : 1);
  item.weight = Math.round(c.w0 * (1 - loss) + c.oil);
}
