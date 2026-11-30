import { INGREDIENT_MAP, TASTE_LABELS } from '../data/ingredients.js';
import { cookInfo } from './Heating.js';

// ---------------------------------------------------------------------------
// 調味料の量り方と、料理の味の計算（第5段階）。すべて推定値（目安）。
//
// 味の考え方
//  ・食材の味（data/ingredients.js の taste）は「それだけを食べた時」の強さ → 重さで平均する
//  ・調味料は濃い味のもとなので「料理全体の中の割合（％）」で強さが決まる
//    強さ = 100 ×（1 − e^(−割合 ÷ K)）… 少ないうちは量に比例し、多いほど頭打ちになる
//  ・塩味だけは「食塩相当量の割合」で決める（0.9%前後でちょうど良い、1.5%で濃い、3%でとても塩辛い）
//  ・加熱すると、玉ねぎなどは甘く、肉は旨味が増え、焼き色は香ばしさ（旨味）に、焦げは苦味になる
// ---------------------------------------------------------------------------

/**
 * 調味料の量り方：unit（ふだん使う単位）、tsp＝小さじ1杯（5ml）の重さ（g）、pinch＝少々（g）
 * color：ソースの色（入れると鍋の中や食材が色づく）
 */
export const SEASONING = {
  salt: { unit: 'g', tsp: 6, pinch: 0.5 },
  sugar: { unit: 'g', tsp: 3, pinch: 1 },
  soy: { unit: 'ml', tsp: 6, pinch: 1, liquid: true, color: 0x3a1a0c },
  miso: { unit: 'g', tsp: 6, pinch: 2, color: 0x8a5a2a },
  vinegar: { unit: 'ml', tsp: 5, pinch: 1, liquid: true, color: 0xd8c890 },
  oil: { unit: 'ml', tsp: 4, pinch: 1, liquid: true },
  mayo: { unit: 'g', tsp: 4, pinch: 2, color: 0xf0e0a8 },
  ketchup: { unit: 'g', tsp: 6, pinch: 2, color: 0xb01a10 },
  blackpepper: { unit: 'g', tsp: 2, pinch: 0.1 },
  chili: { unit: 'g', tsp: 1, pinch: 0.2, color: 0x9a1a0c },
};

/** g ↔ ml（小さじ1 = 5ml） */
export const gPerMl = (id) => (SEASONING[id]?.tsp ?? 5) / 5;

/** 分量の表示：「15ml（約18g）」など */
export function amountLabel(id, grams) {
  const s = SEASONING[id];
  const r = (v) => (v < 1 ? Math.round(v * 10) / 10 : Math.round(v * 10) / 10);
  if (!s) return `${r(grams)}g`;
  if (s.unit === 'ml') return `${r(grams / gPerMl(id))}ml（約${r(grams)}g）`;
  return `${r(grams)}g`;
}

/** 計量スプーンでの目安：「大さじ1」「小さじ1/2」など */
export function spoonLabel(id, grams) {
  const tsp = SEASONING[id]?.tsp ?? 5;
  const half = (v) => (Math.round(v * 2) / 2).toString();
  if (grams >= tsp * 3 * 0.99) return `大さじ${half(grams / (tsp * 3))}`;
  if (grams >= tsp * 0.74) return `小さじ${half(grams / tsp)}`;
  if (grams >= tsp * 0.35) return '小さじ1/2';
  return '少々';
}

/** レシピ用の分量：「大さじ1.5（22.5ml・約27g）」「小さじ2（6g）」 */
export function recipeAmount(id, grams) {
  const s = SEASONING[id];
  const r = (v) => Math.round(v * 10) / 10;
  const detail = s?.unit === 'ml' ? `${r(grams / gPerMl(id))}ml・約${r(grams)}g` : `${r(grams)}g`;
  return `${spoonLabel(id, grams)}（${detail}）`;
}

// 割合 → 強さの曲線の K（小さいほど少しで強く感じる）
const K = { sweet: 5, sour: 2.5, bitter: 3, umami: 4, spicy: 0.8 };

const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 加熱で変わった食材の味（0〜100） */
export function cookedTaste(item) {
  const t = { ...item.ingredient.taste };
  const c = item.cook;
  if (!c) return t;
  const d = smooth(c.peakCore, 32, cookInfo(item.ingredient.id).done);
  const cat = item.ingredient.category;
  const id = item.ingredient.id;
  if (cat === 'vegetable') {
    t.sweet += 15 * d + (['onion', 'negi', 'cabbage'].includes(id) ? 20 * d : 0); // 加熱で甘くなる
    t.spicy *= 1 - 0.85 * d;                                                     // 辛味（刺激）が抜ける
    t.bitter *= 1 - 0.5 * d;
  }
  if (cat === 'meat' || cat === 'seafood') t.umami += 8 * d;
  t.umami += 12 * Math.min(c.brown, 0.8);        // 焼き色＝香ばしさ
  t.sweet += 6 * Math.min(c.brown, 0.8);
  t.bitter += 60 * Math.max(0, c.brown - 0.85);  // 焦げ＝苦い
  for (const k of Object.keys(t)) t[k] = Math.min(100, Math.max(0, t[k]));
  return t;
}

/**
 * 鍋・フライパンの中の料理の味（推定）
 * @param foods 食材（FoodItem）の配列
 * @param seasonings [{ id, g }] 入れた調味料
 * @param absorb 調味料が具にからんだ・しみた割合 0〜1
 * @returns {{ scores, weight, saltPct, kcal } | null}
 */
export function dishTaste(foods, seasonings, absorb = 1, extraWeight = 0) {
  const keys = TASTE_LABELS.map(([k]) => k);
  const base = Object.fromEntries(keys.map((k) => [k, 0]));
  const eq = Object.fromEntries(keys.map((k) => [k, 0]));
  let W = extraWeight, saltG = 0, kcal = 0; // extraWeight：汁（水）の重さ
  for (const it of foods) {
    const w = it.weight;
    const t = cookedTaste(it);
    for (const k of keys) base[k] += t[k] * w;
    saltG += (it.ingredient.nutrition.salt * w) / 100;
    kcal += (it.ingredient.nutrition.kcal * (it.cook?.w0 ?? w)) / 100 + (it.cook?.oil ?? 0) * 9;
    W += w;
  }
  for (const s of seasonings) {
    const ing = INGREDIENT_MAP[s.id];
    const g = s.g * (s.id === 'oil' ? 1 : absorb);
    W += g;
    saltG += (ing.nutrition.salt * g) / 100;
    kcal += (ing.nutrition.kcal * g) / 100;
    for (const k of keys) eq[k] += (g * ing.taste[k]) / 100; // 「純粋な味のもと」の g
  }
  if (W <= 0) return null;
  const scores = {};
  for (const k of keys) {
    if (k === 'salty') continue;
    const avg = base[k] / W / 100;                 // 食材そのものの味（重さの平均）
    const pct = (eq[k] / W) * 100;                 // 調味料の割合（％）
    scores[k] = Math.round(100 * (1 - (1 - avg) * Math.exp(-pct / K[k])));
  }
  const saltPct = (saltG / W) * 100;
  scores.salty = Math.round(100 * (1 - Math.exp(-saltPct / 1.1)));
  return { scores, weight: Math.round(W), saltPct, kcal: Math.round(kcal) };
}

/** 塩分の目安のことば */
export function saltWord(pct) {
  if (pct < 0.4) return 'うす味';
  if (pct < 0.7) return 'やや薄め';
  if (pct < 1.1) return 'ちょうど良い';
  if (pct < 1.6) return 'やや濃いめ';
  if (pct < 2.5) return '濃い';
  return 'とても塩辛い';
}
