// ---------------------------------------------------------------------------
// 食材データ
// ・栄養成分は 100g あたり（日本食品標準成分表を参考にした概算値＝推定値）
//   kcal, protein(g), fat(g), carbs(g), salt(食塩相当量 g)
// ・味は 0〜100 の主観的な目安（sweet 甘味 / salty 塩味 / sour 酸味 / bitter 苦味 / umami 旨味 / spicy 辛味）
// ・weight は冷蔵庫から1回で取り出す量（g、液体は ml≒g として扱う）
// 新しい食材は、このリストに1件追加し、IngredientModels.js に見た目を足すだけで増やせる。
// ---------------------------------------------------------------------------

export const CATEGORIES = [
  { id: 'all', label: 'すべて' },
  { id: 'meat', label: '肉類' },
  { id: 'seafood', label: '魚介類' },
  { id: 'vegetable', label: '野菜' },
  { id: 'other', label: 'その他' },
  { id: 'seasoning', label: '調味料' },
];

export const NUTRITION_NOTE = '栄養成分は日本食品標準成分表を参考にした概算（推定値）です。';

const t = (sweet, salty, sour, bitter, umami, spicy) => ({ sweet, salty, sour, bitter, umami, spicy });
const n = (kcal, protein, fat, carbs, salt) => ({ kcal, protein, fat, carbs, salt });

export const INGREDIENTS = [
  // ---- 肉類 ----
  { id: 'beef', name: '牛肉', category: 'meat', unit: 'ステーキ用 1枚', weight: 200,
    nutrition: n(270, 17.0, 22.0, 0.4, 0.1), taste: t(8, 4, 2, 2, 72, 0),
    texture: 'しっとりとした弾力', aroma: '加熱すると香ばしい肉の香り', note: '焼き加減で食感が大きく変わる' },
  { id: 'pork', name: '豚肉', category: 'meat', unit: 'ロース 2枚', weight: 200,
    nutrition: n(248, 19.3, 19.2, 0.2, 0.1), taste: t(12, 4, 2, 1, 62, 0),
    texture: 'やわらかく脂に甘み', aroma: '脂の甘い香り', note: '中心まで十分に加熱する' },
  { id: 'chicken', name: '鶏肉', category: 'meat', unit: 'もも肉 1枚', weight: 250,
    nutrition: n(190, 16.6, 14.2, 0.0, 0.2), taste: t(6, 4, 2, 1, 58, 0),
    texture: 'ぷりっとした弾力', aroma: '皮を焼くと香ばしい', note: '中心まで十分に加熱する' },
  { id: 'bacon', name: 'ベーコン', category: 'meat', unit: 'スライス 4枚', weight: 80,
    nutrition: n(400, 12.9, 39.1, 0.3, 2.0), taste: t(6, 55, 2, 4, 66, 0),
    texture: '焼くとカリッ', aroma: '燻製の香り', note: '塩気と脂で全体の味を底上げする' },
  { id: 'sausage', name: 'ソーセージ', category: 'meat', unit: '4本', weight: 100,
    nutrition: n(319, 11.5, 30.6, 3.3, 1.9), taste: t(10, 48, 2, 2, 60, 4),
    texture: 'パリッとした皮', aroma: 'スパイスと燻製の香り', note: '' },

  // ---- 魚介類 ----
  { id: 'salmon', name: 'サーモン', category: 'seafood', unit: '切り身 1切れ', weight: 120,
    nutrition: n(218, 20.1, 16.1, 0.1, 0.1), taste: t(10, 6, 2, 2, 64, 0),
    texture: 'ねっとり、加熱でほろほろ', aroma: '脂ののった魚の香り', note: '' },
  { id: 'tuna', name: 'マグロ', category: 'seafood', unit: '赤身 1さく', weight: 150,
    nutrition: n(115, 26.4, 1.4, 0.1, 0.1), taste: t(4, 6, 4, 3, 74, 0),
    texture: 'しっとりなめらか', aroma: '控えめな魚の香り', note: '加熱しすぎるとぱさつく' },
  { id: 'shrimp', name: 'エビ', category: 'seafood', unit: '5尾', weight: 100,
    nutrition: n(82, 19.6, 0.6, 0.7, 0.4), taste: t(18, 10, 1, 2, 66, 0),
    texture: 'ぷりぷり', aroma: '加熱で甲殻類の甘い香り', note: '' },
  { id: 'squid', name: 'イカ', category: 'seafood', unit: '1杯', weight: 250,
    nutrition: n(76, 17.9, 0.8, 0.1, 0.5), taste: t(12, 10, 1, 2, 60, 0),
    texture: 'もちっとした歯ごたえ', aroma: '磯の香り', note: '加熱しすぎると硬くなる' },
  { id: 'octopus', name: 'タコ', category: 'seafood', unit: 'ゆで足 1本', weight: 150,
    nutrition: n(91, 21.7, 0.7, 0.1, 0.6), taste: t(10, 12, 1, 2, 58, 0),
    texture: 'しっかりした弾力', aroma: '磯の香り', note: '' },

  // ---- 野菜 ----
  { id: 'onion', name: '玉ねぎ', category: 'vegetable', unit: '1個', weight: 200,
    nutrition: n(33, 1.0, 0.1, 8.4, 0.0), taste: t(30, 0, 4, 6, 18, 12),
    texture: 'シャキシャキ、炒めるととろり', aroma: '刺激のある香り→加熱で甘い香り', note: '炒めるほど甘くなる' },
  { id: 'carrot', name: 'ニンジン', category: 'vegetable', unit: '1本', weight: 150,
    nutrition: n(35, 0.7, 0.2, 9.3, 0.1), taste: t(35, 0, 2, 8, 6, 0),
    texture: 'カリッと硬い', aroma: '土っぽい甘い香り', note: '' },
  { id: 'potato', name: 'ジャガイモ', category: 'vegetable', unit: '1個', weight: 150,
    nutrition: n(59, 1.8, 0.1, 17.3, 0.0), taste: t(14, 0, 1, 3, 10, 0),
    texture: 'ほくほく', aroma: 'おだやか', note: '加熱すると食感が大きく変わる' },
  { id: 'tomato', name: 'トマト', category: 'vegetable', unit: '1個', weight: 150,
    nutrition: n(20, 0.7, 0.1, 4.7, 0.0), taste: t(30, 0, 38, 3, 48, 0),
    texture: 'みずみずしい', aroma: '青い香り', note: '旨味成分（グルタミン酸）が多い' },
  { id: 'cabbage', name: 'キャベツ', category: 'vegetable', unit: '1/4玉', weight: 300,
    nutrition: n(21, 1.3, 0.2, 5.2, 0.0), taste: t(22, 0, 2, 6, 8, 0),
    texture: 'シャキシャキ', aroma: 'さわやか', note: '' },
  { id: 'greenpepper', name: 'ピーマン', category: 'vegetable', unit: '2個', weight: 70,
    nutrition: n(20, 0.9, 0.2, 5.1, 0.0), taste: t(10, 0, 3, 30, 4, 0),
    texture: 'パリッ', aroma: '青々とした香り', note: '苦味は加熱でやわらぐ' },
  { id: 'mushroom', name: 'キノコ', category: 'vegetable', unit: 'しいたけ 4個', weight: 60,
    nutrition: n(25, 3.1, 0.3, 6.4, 0.0), taste: t(4, 0, 1, 6, 62, 0),
    texture: 'ぷりっと弾力', aroma: '加熱で豊かな香り', note: '旨味（グアニル酸）が出る' },
  { id: 'garlic', name: 'ニンニク', category: 'vegetable', unit: '1玉', weight: 50,
    nutrition: n(129, 6.4, 0.9, 27.5, 0.0), taste: t(12, 0, 1, 10, 22, 45),
    texture: 'ほくっと', aroma: '強い香り', note: '少量で香りが大きく変わる' },
  { id: 'negi', name: 'ネギ', category: 'vegetable', unit: '1本', weight: 100,
    nutrition: n(35, 1.4, 0.1, 8.3, 0.0), taste: t(20, 0, 2, 6, 12, 25),
    texture: 'シャキッ、加熱でとろり', aroma: 'ツンとした香り', note: '' },

  // ---- その他 ----
  { id: 'egg', name: '卵', category: 'other', unit: '1個', weight: 60,
    nutrition: n(142, 12.2, 10.2, 0.4, 0.4), taste: t(8, 4, 0, 1, 40, 0),
    texture: '加熱でとろり→ふんわり', aroma: 'おだやか', note: '' },
  { id: 'cheese', name: 'チーズ', category: 'other', unit: 'ブロック', weight: 150,
    nutrition: n(313, 22.7, 26.0, 1.3, 2.8), taste: t(6, 48, 12, 6, 72, 0),
    texture: '加熱でとろける', aroma: '発酵の香り', note: '' },
  { id: 'butter', name: 'バター', category: 'other', unit: '1箱', weight: 100,
    nutrition: n(700, 0.6, 81.0, 0.2, 1.9), taste: t(10, 18, 2, 0, 20, 0),
    texture: 'なめらか', aroma: '乳の甘い香り', note: '焦がすと香ばしい' },
  { id: 'rice', name: '米', category: 'other', unit: '2合', weight: 300,
    nutrition: n(342, 6.1, 0.9, 77.6, 0.0), taste: t(16, 0, 0, 0, 6, 0),
    texture: '炊くともちもち', aroma: '炊くと甘い香り', note: '炊く・炒めるなどで使う' },
  { id: 'pasta', name: 'パスタ', category: 'other', unit: '1人前', weight: 100,
    nutrition: n(347, 12.9, 1.8, 73.1, 0.0), taste: t(6, 0, 0, 1, 4, 0),
    texture: 'ゆでるとアルデンテ', aroma: '小麦の香り', note: '' },
  { id: 'bread', name: 'パン', category: 'other', unit: '食パン 1斤', weight: 350,
    nutrition: n(248, 8.9, 4.1, 46.4, 1.2), taste: t(16, 12, 2, 2, 8, 0),
    texture: 'ふんわり、焼くとサクッ', aroma: '焼くと香ばしい', note: '' },

  // ---- 調味料 ----
  { id: 'salt', name: '塩', category: 'seasoning', unit: '1瓶', weight: 150,
    nutrition: n(0, 0, 0, 0, 99.5), taste: t(0, 100, 0, 2, 0, 0),
    texture: 'さらさら', aroma: 'なし', note: '少量で味が大きく変わる' },
  { id: 'sugar', name: '砂糖', category: 'seasoning', unit: '1瓶', weight: 200,
    nutrition: n(391, 0, 0, 99.3, 0), taste: t(100, 0, 0, 0, 0, 0),
    texture: 'さらさら', aroma: '加熱でカラメルの香り', note: '' },
  { id: 'soy', name: '醤油', category: 'seasoning', unit: '1本', weight: 500,
    nutrition: n(77, 7.7, 0, 7.9, 14.5), taste: t(8, 82, 6, 6, 70, 0),
    texture: '液体', aroma: '香ばしい発酵の香り', note: '' },
  { id: 'miso', name: '味噌', category: 'seasoning', unit: '1パック', weight: 300,
    nutrition: n(182, 12.5, 6.0, 21.9, 12.4), taste: t(14, 72, 6, 4, 76, 0),
    texture: 'ねっとり', aroma: '発酵の香り', note: '煮立てると香りがとぶ' },
  { id: 'vinegar', name: '酢', category: 'seasoning', unit: '1本', weight: 500,
    nutrition: n(25, 0.1, 0, 2.4, 0), taste: t(2, 0, 95, 2, 0, 0),
    texture: '液体', aroma: 'ツンとした酸の香り', note: '加熱すると酸味がやわらぐ' },
  { id: 'oil', name: '油', category: 'seasoning', unit: '1本', weight: 500,
    nutrition: n(886, 0, 100, 0, 0), taste: t(0, 0, 0, 0, 0, 0),
    texture: '液体', aroma: 'ほぼなし', note: '焼く・炒める・揚げるに使う' },
  { id: 'mayo', name: 'マヨネーズ', category: 'seasoning', unit: '1本', weight: 350,
    nutrition: n(668, 1.4, 76.0, 3.6, 1.9), taste: t(10, 25, 35, 0, 22, 0),
    texture: 'クリーミー', aroma: '卵と酢の香り', note: '' },
  { id: 'ketchup', name: 'ケチャップ', category: 'seasoning', unit: '1本', weight: 300,
    nutrition: n(104, 1.6, 0.2, 27.6, 3.1), taste: t(55, 30, 40, 2, 40, 0),
    texture: 'とろり', aroma: 'トマトの甘い香り', note: '' },
  { id: 'blackpepper', name: 'コショウ', category: 'seasoning', unit: 'ミル 1本', weight: 50,
    nutrition: n(362, 11.0, 6.0, 66.6, 0.2), taste: t(0, 0, 0, 20, 0, 55),
    texture: '粉', aroma: 'スパイシー', note: '仕上げに使うと香りが立つ' },
  { id: 'chili', name: '唐辛子', category: 'seasoning', unit: '乾燥 1袋', weight: 20,
    nutrition: n(270, 14.7, 12.0, 58.4, 0.0), taste: t(4, 0, 0, 10, 4, 100),
    texture: '乾燥', aroma: '辛い香り', note: '入れすぎ注意' },
];

export const INGREDIENT_MAP = Object.fromEntries(INGREDIENTS.map((i) => [i.id, i]));

export const TASTE_LABELS = [
  ['sweet', '甘味'], ['salty', '塩味'], ['sour', '酸味'], ['bitter', '苦味'], ['umami', '旨味'], ['spicy', '辛味'],
];

/** 調理状態（第4段階で加熱による変化を追加） */
export const STATES = {
  raw: '生',
  fresh: '未開封',
  cooking: '加熱中',
  grilled: '焼き上がり',
  boiled: '茹で上がり',
  fried: '揚げ上がり',
  burnt: '焦げ',
  undercooked: '加熱不足',
  dish: '完成料理',
};

/** 指定重量あたりの栄養（推定値） */
export function nutritionFor(ing, grams = ing.weight) {
  const k = grams / 100;
  const r = (v) => Math.round(v * k * 10) / 10;
  return {
    kcal: Math.round(ing.nutrition.kcal * k), protein: r(ing.nutrition.protein), fat: r(ing.nutrition.fat),
    carbs: r(ing.nutrition.carbs), salt: r(ing.nutrition.salt),
  };
}
