import { INGREDIENT_MAP, nutritionFor, STATES } from '../data/ingredients.js';
import { saltWord } from './Taste.js';

// ---------------------------------------------------------------------------
// 完成料理の味覚分析と審査（第6段階）
// ※ ここで出す数値はすべて「計算による推定値」。実際に作って測った値（実測値）ではない。
//   画面でも必ず「推定値」と表示する。
// ---------------------------------------------------------------------------

/**
 * 食材・調味料の相性（よく知られた組み合わせ）。score は加点（マイナスは合いにくい）
 * a / b は食材ID、または 'meat' 'seafood' 'vegetable' などの分類
 */
const PAIRS = [
  ['soy', 'sugar', 14, '醤油と砂糖の甘辛い味（照り焼き・すき焼きの組み合わせ）'],
  ['chicken', 'onion', 8, '炒めた玉ねぎの甘みが鶏肉の旨味を引き立てる'],
  ['beef', 'onion', 9, '牛肉と玉ねぎは定番（牛丼・ハンバーグ）'],
  ['pork', 'cabbage', 8, '豚肉とキャベツ（回鍋肉・生姜焼きの付け合わせ）'],
  ['pork', 'miso', 10, '豚肉と味噌（豚汁・味噌炒め）'],
  ['tomato', 'cheese', 12, 'トマトの酸味とチーズのコク'],
  ['egg', 'tomato', 9, '卵とトマト（トマ玉）'],
  ['salmon', 'butter', 10, '鮭とバター（ムニエル）'],
  ['potato', 'butter', 12, 'じゃがいもとバター（じゃがバター）'],
  ['mushroom', 'butter', 10, 'きのことバター'],
  ['carrot', 'butter', 6, '人参とバター（グラッセ）'],
  ['bacon', 'cabbage', 7, 'ベーコンの塩気とキャベツの甘み'],
  ['bacon', 'potato', 8, 'ベーコンとじゃがいも（ジャーマンポテト）'],
  ['shrimp', 'garlic', 9, '海老とにんにく（ガーリックシュリンプ）'],
  ['tuna', 'soy', 10, 'まぐろと醤油'],
  ['salmon', 'soy', 6, '鮭と醤油'],
  ['vinegar', 'sugar', 9, '酢と砂糖の甘酢'],
  ['mayo', 'potato', 8, 'じゃがいもとマヨネーズ（ポテトサラダ）'],
  ['mayo', 'egg', 8, '卵とマヨネーズ'],
  ['ketchup', 'sausage', 8, 'ソーセージとケチャップ'],
  ['ketchup', 'egg', 7, '卵とケチャップ（オムレツ）'],
  ['chili', 'garlic', 6, '唐辛子とにんにく（ペペロンチーノ）'],
  ['negi', 'miso', 6, 'ねぎと味噌'],
  ['garlic', 'meat', 6, 'にんにくが肉の香りを引き立てる'],
  ['blackpepper', 'meat', 5, 'こしょうが肉の臭みを消して香りを足す'],
  ['greenpepper', 'beef', 7, 'ピーマンと牛肉（青椒肉絲）'],
  ['octopus', 'tomato', 6, 'たことトマト'],
  ['squid', 'garlic', 6, 'いかとにんにく'],
  ['ketchup', 'miso', -10, 'ケチャップと味噌は風味がぶつかりやすい'],
  ['vinegar', 'cheese', -6, '酢の酸味がチーズのコクを消しやすい'],
  ['mayo', 'ketchup', 4, 'マヨネーズとケチャップ（オーロラソース）'],
];

const has = (set, key) => set.has(key);

/** 味覚分析（推定値） */
export function analyzeDish(dish) {
  const t = dish.taste();
  const ids = new Set([...dish.foods.map((f) => f.ingredient.id), ...dish.seasonings.filter((s) => s.g >= 0.3).map((s) => s.id)]);
  const cats = new Set(dish.foods.map((f) => f.ingredient.category));
  const keys = new Set([...ids, ...cats]);

  // 栄養（推定値）：生の時の重さで計算（水分が抜けても栄養は残る）＋揚げ油・調味料
  const nut = { kcal: 0, protein: 0, fat: 0, carbs: 0, salt: 0 };
  const addN = (n) => { for (const k of Object.keys(nut)) nut[k] += n[k]; };
  for (const f of dish.foods) {
    addN(nutritionFor(f.ingredient, f.cook?.w0 ?? f.weight));
    if (f.cook?.oil) { nut.fat += f.cook.oil; nut.kcal += f.cook.oil * 9; }
  }
  for (const s of dish.seasonings) addN(nutritionFor(INGREDIENT_MAP[s.id], s.g));
  for (const k of Object.keys(nut)) nut[k] = k === 'kcal' ? Math.round(nut[k]) : Math.round(nut[k] * 10) / 10;

  // 相性
  const pairs = [];
  for (const [a, b, score, text] of PAIRS) {
    if (has(keys, a) && has(keys, b) && a !== b) pairs.push({ a, b, score, text });
  }
  const pairScore = Math.max(0, Math.min(100, 55 + pairs.reduce((s, p) => s + p.score, 0) * 2));

  // 濃さ（0〜100）：塩分・旨味・甘味・脂の多さから
  const W = Math.max(1, dish.weight);
  const fatPct = (nut.fat / W) * 100;
  const s = t ? t.scores : { salty: 0, umami: 0, sweet: 0 };
  const richness = Math.round(Math.min(100, (t ? t.saltPct : 0) / 1.6 * 40 + s.umami * 0.25 + s.sweet * 0.15 + fatPct * 1.4));
  const richWord = richness < 35 ? 'あっさり' : richness < 65 ? 'ほどよい' : 'こってり';

  // 火の通り
  const doneness = dish.foods.map((f) => ({
    name: f.name, cut: f.cut?.name ?? '', state: f.state, label: STATES[f.state] ?? f.state,
    core: f.cook ? Math.round(f.cook.peakCore) : null, brown: f.cook ? Math.round(f.cook.brown * 100) : 0,
    weight: f.weight, cat: f.ingredient.category, id: f.ingredient.id,
  }));

  return { taste: t, nutrition: nut, pairs, pairScore, richness, richWord, doneness, weight: W };
}

/**
 * 審査（100点満点）。審査員が見るところ：
 *  味（30）・火の通り（25）・見た目（15）・相性（15）・栄養バランス（15）
 */
export function judgeDish(dish) {
  const A = analyzeDish(dish);
  const t = A.taste;
  const notes = [];
  const parts = [];
  if (!dish.foods.length || !t) {
    return { total: 0, rank: '—', parts: [], review: 'お皿が空です。料理を盛り付けてから置いてください。', A };
  }

  // 1) 味：塩分 0.6〜1.2% がちょうど良い。旨味は多いほど良い。苦味・辛味が強すぎると減点
  let taste = 26;
  const sp = t.saltPct;
  if (sp < 0.75) taste -= Math.min(18, (0.75 - sp) * 30);
  if (sp > 1.05) taste -= Math.min(22, (sp - 1.05) * 24);
  taste += Math.max(-6, Math.min(4, (t.scores.umami - 55) / 8));
  if (!dish.seasonings.some((s) => s.id !== 'oil' && s.g >= 0.5)) taste -= 5; // 味付けなし
  if (t.scores.bitter > 35) taste -= Math.min(10, (t.scores.bitter - 35) / 3);
  if (t.scores.spicy > 75) taste -= 4;
  if (t.scores.sour > 70) taste -= 4;
  taste = Math.round(Math.max(0, Math.min(30, taste)));
  parts.push({ name: '味', score: taste, max: 30, comment: `塩分 約${sp.toFixed(2)}%（${saltWord(sp)}）、旨味 ${t.scores.umami}` });
  if (sp < 0.75) notes.push('全体に味が薄めです。醤油や塩を少し足すと、ぐっと良くなります。');
  else if (sp > 1.6) notes.push('塩気がかなり強いです。調味料を控えめにしてみましょう。');
  else if (sp > 1.05) notes.push('少し塩気が強めです。調味料をほんの少し減らしてみましょう。');
  else notes.push('塩加減はちょうど良いです。');

  // 2) 火の通り：肉・魚介は中まで火が通っているか（生・加熱不足は大きく減点）。焦げも減点
  let fire = 0, fw = 0;
  let undercooked = false, burnt = false;
  for (const d of A.doneness) {
    const w = d.weight;
    let sc;
    const rawOK = d.cat === 'vegetable' || d.cat === 'other' || ['salmon', 'tuna'].includes(d.id) || ['seasoning'].includes(d.cat);
    if (d.state === 'burnt') { sc = 8; burnt = true; }
    else if (['grilled', 'boiled', 'fried'].includes(d.state)) sc = 25 - (d.brown > 0 && d.brown < 25 && d.state === 'grilled' ? 3 : 0);
    else if (d.state === 'undercooked' || d.state === 'cooking') { sc = rawOK ? 17 : 4; if (!rawOK) undercooked = true; }
    else sc = rawOK ? 20 : 2; // 生
    if (d.state === 'raw' && !rawOK) undercooked = true;
    fire += sc * w;
    fw += w;
  }
  fire = Math.round(fire / Math.max(1, fw));
  parts.push({ name: '火の通り', score: fire, max: 25, comment: A.doneness.map((d) => `${d.name}：${d.label}`).join('、') });
  if (undercooked) notes.push('肉や魚介に火が通りきっていません。中心までしっかり加熱しましょう（食中毒の心配があります）。');
  else if (burnt) notes.push('焦げている所があり、苦味が出ています。火を弱めるか、早めに混ぜましょう。');
  else notes.push('火の通りはちょうど良いです。');

  // 3) 見た目：焼き色（こんがり 30〜80% が理想）・彩り（食材の種類）・たれのツヤ
  const kinds = new Set(dish.foods.map((f) => f.ingredient.id)).size;
  let look = kinds >= 4 ? 9 : kinds === 3 ? 7 : kinds === 2 ? 4 : 1;
  const grilled = A.doneness.filter((d) => d.state === 'grilled' || d.state === 'fried');
  if (grilled.length) {
    const avgB = grilled.reduce((s, d) => s + d.brown, 0) / grilled.length;
    look += avgB >= 30 && avgB <= 80 ? 4 : avgB > 100 ? -3 : 1;
  } else look += 2;
  if (dish.seasonings.some((s) => ['soy', 'ketchup', 'miso'].includes(s.id))) look += 1;
  if (dish.arranged) look += 2; // 盛り付けを整えた
  look = Math.max(0, Math.min(15, look));
  parts.push({ name: '見た目', score: look, max: 15, comment: `食材${kinds}種類${grilled.length ? `・焼き色 ${Math.round(grilled.reduce((s, d) => s + d.brown, 0) / grilled.length)}%` : ''}` });

  // 4) 相性
  const pair = Math.round((A.pairScore / 100) * 15);
  parts.push({ name: '相性', score: pair, max: 15, comment: A.pairs.length ? A.pairs.map((p) => p.text).join('／') : '特に目立つ組み合わせはありません' });
  if (A.pairs.some((p) => p.score > 0)) notes.push(`${A.pairs.filter((p) => p.score > 0)[0].text}が良いですね。`);

  // 5) 栄養バランス：たんぱく質のもと＋野菜、量（カロリー）が多すぎない
  const protein = dish.foods.some((f) => ['meat', 'seafood'].includes(f.ingredient.category) || ['egg', 'cheese'].includes(f.ingredient.id));
  const veg = dish.foods.some((f) => f.ingredient.category === 'vegetable');
  let nutS = (protein ? 6 : 2) + (veg ? 6 : 1);
  const kcal = A.nutrition.kcal;
  nutS += kcal >= 250 && kcal <= 900 ? 3 : kcal > 1300 ? -2 : 1;
  nutS = Math.max(0, Math.min(15, nutS));
  parts.push({ name: '栄養バランス', score: nutS, max: 15, comment: `約${kcal}kcal・たんぱく質 約${A.nutrition.protein}g・野菜${veg ? 'あり' : 'なし'}` });
  if (!veg) notes.push('野菜を加えると栄養のバランスが良くなります。');

  let total = parts.reduce((s, p) => s + p.score, 0);
  // 大きな減点（審査員はここをとても厳しく見る）
  const burntW = A.doneness.filter((d) => d.state === 'burnt').reduce((s, d) => s + d.weight, 0);
  const allW = A.doneness.reduce((s, d) => s + d.weight, 0) || 1;
  if (undercooked) { total -= 25; total = Math.min(total, 30); }                       // 生肉・生の魚介は食べられない
  if (burntW > 0) { total -= 12 + Math.round((burntW / allW) * 30); total = Math.min(total, 55); } // 焦げ
  if (kinds === 1) { total -= 15; notes.push('具が1種類だけです。ほかの食材を組み合わせると、ぐっと料理らしくなります。'); }
  else if (kinds === 2) { total -= 5; notes.push('具をもう1〜2種類増やすと、味にも見た目にも深みが出ます。'); }
  total = Math.round(Math.max(0, Math.min(100, total)));
  // S は「ほぼ完璧」の時だけ：3種類以上・ちょうど良い塩分・焦げ／加熱不足なし・こんがり・相性あり
  const avgBrown = grilled.length ? grilled.reduce((s, d) => s + d.brown, 0) / grilled.length : 50;
  const perfect = kinds >= 3 && sp >= 0.75 && sp <= 1.05 && !undercooked && !burntW && avgBrown >= 30 && avgBrown <= 80 && A.pairs.some((p) => p.score > 0);
  const rank = total >= 92 && perfect ? 'S' : total >= 80 ? 'A' : total >= 66 ? 'B' : total >= 50 ? 'C' : 'D';
  const opener = { S: '見事な一皿です！', A: 'とてもおいしい料理です。', B: 'おいしくできています。', C: 'もう一工夫でぐっと良くなります。', D: '残念ながら、改善の余地が大きいです。' }[rank];
  return { total, rank, parts, review: `${opener}${notes.join('')}`, A };
}
