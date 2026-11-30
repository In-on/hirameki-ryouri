import * as THREE from 'three';
import { dishTaste } from './Taste.js';
import { FOOD_SCALE } from '../ingredients/IngredientModels.js';
import { INGREDIENT_MAP } from '../data/ingredients.js';

// ---------------------------------------------------------------------------
// お皿と完成料理（第6段階）
// ・お皿を持ってフライパン・鍋を狙う →「盛り付ける」：中の具と、からんだ調味料がお皿にのる
// ・食材を持ってお皿を狙う →「お皿にのせる」（サラダなど、加熱しない料理も作れる）
// ・調味料を持ってお皿を狙う → 分量を決めてかける
// 持つ・置くは食材と同じ（ItemSystem の stack に入る）。isDish で区別する。
// ---------------------------------------------------------------------------

export const PLATE_R = 0.13 * FOOD_SCALE; // 食材と同じく実物の2倍で表示
const PLATE_TOP = 0.012 * FOOD_SCALE;

/** お皿の「食材データ」（ItemSystem が使う項目だけ） */
export const DISH_INGREDIENT = {
  id: 'dish', name: '料理', category: 'dish', unit: '1皿', weight: 0,
  taste: { sweet: 0, salty: 0, sour: 0, bitter: 0, umami: 0, spicy: 0 },
  nutrition: { kcal: 0, protein: 0, fat: 0, carbs: 0, salt: 0 },
  texture: '', aroma: '', note: '',
};

let plateGeo = null;
const plateMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.22, metalness: 0 });
const rimMat = new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.35 });

export function plateModel() {
  if (!plateGeo) {
    const s = FOOD_SCALE;
    const pts = [[0.0001, 0], [0.07, 0], [0.075, 0.004], [0.072, 0.006], [0.085, 0.009], [0.12, 0.013], [0.13, 0.019], [0.127, 0.02], [0.116, 0.015], [0.08, 0.011], [0.0001, 0.011]]
      .map(([r, y]) => new THREE.Vector2(r * s, y * s));
    plateGeo = new THREE.LatheGeometry(pts, 56);
  }
  const g = new THREE.Group();
  const m = new THREE.Mesh(plateGeo, plateMat);
  m.castShadow = true;
  m.receiveShadow = true;
  g.add(m);
  // 縁の細い線（高級感）
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1235 * FOOD_SCALE, 0.0012 * FOOD_SCALE, 4, 64), rimMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.0165 * FOOD_SCALE;
  g.add(ring);
  g.userData.plate = true;
  return g;
}

let nextDish = 1;

export class Dish {
  constructor() {
    this.uid = `dish-${nextDish++}`;
    this.isDish = true;
    this.ingredient = DISH_INGREDIENT;
    this.state = 'dish';
    this.foods = [];
    this.seasonings = [];   // かけた調味料・盛り付けた時に一緒にのったたれ [{ id, g }]
    this.cut = null;
    this.cook = null;
    this.surface = null;
    this.cookware = null;
    this.interactable = null;
    this.liquid = null;
    this.object = new THREE.Group();
    this.object.name = 'Dish';
    this.object.add(plateModel());
    this.judged = null;      // 審査の結果（同じ料理を何度も置いても結果を保つ）
    this._refresh();
  }

  get name() { return this.foods.length ? this.title : 'お皿'; }

  /** 料理の重さ（具＋調味料） */
  get weight() { return Math.round(this.foods.reduce((s, f) => s + f.weight, 0) + this.seasonings.reduce((s, x) => s + x.g, 0)); }
  set weight(v) { /* 具の重さから決まる */ }

  // SeasonUI から「鍋」と同じように扱えるように
  get items() { return this.foods; }
  get absorb() { return 1; }
  addSeasoning(id, g) {
    const s = this.seasonings.find((x) => x.id === id);
    if (s) s.g += g;
    else this.seasonings.push({ id, g });
    this.judged = null;
    this._refresh();
  }

  taste() { return dishTaste(this.foods, this.seasonings, 1); }

  /** 具をお皿にのせる（見た目もお皿の上に並べる） */
  addFood(item) {
    const o = item.object;
    o.removeFromParent();
    o.scale.copy(o.scale); // 加熱で縮んだ大きさはそのまま
    const size = o.userData.size;
    const r = Math.max(size.x, size.z) / 2;
    const n = this.foods.length;
    // 真ん中から外へ、ひまわりの種のように少しずつずらして盛る
    const a = n * 2.4 + 0.6, rr = Math.min(PLATE_R * 0.62 - r * 0.4, n ? PLATE_R * 0.22 * Math.sqrt(n) : 0);
    o.position.set(Math.cos(a) * Math.max(0, rr), PLATE_TOP - (o.userData.bottom || 0) + n * 0.004, Math.sin(a) * Math.max(0, rr));
    o.rotation.set(0, Math.random() * Math.PI * 2, 0);
    o.traverse((c) => { if (c.isMesh) c.castShadow = true; });
    this.object.add(o);
    item.surface = null;
    item.cookware = null;
    this.foods.push(item);
    this.judged = null;
    this._refresh();
  }

  _refresh() {
    const box = new THREE.Box3();
    for (const c of this.object.children) if (!c.userData.interactable) box.expandByObject(c);
    // 置き場所の計算用（このお皿のローカル座標での大きさ）
    this.object.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.object.matrixWorld).invert();
    box.applyMatrix4(inv);
    this.object.userData.size = box.getSize(new THREE.Vector3());
    this.object.userData.bottom = 0;
    this.object.userData.scale = 1;
    this.title = dishTitle(this.foods, this.seasonings);
  }
}

/** 料理の名前を、具・調理法・味付けから考える（例：鶏肉と玉ねぎの照り焼き） */
export function dishTitle(foods, seasonings) {
  if (!foods.length) return 'お皿';
  // 炊いたご飯：ご飯だけなら「ご飯」、おかずと一緒なら「〇〇とご飯」
  const rice = foods.filter((f) => f.cook?.rice);
  if (rice.length) {
    const others = foods.filter((f) => !f.cook?.rice);
    if (!others.length) return seasonings.some((s) => s.id === 'salt' && s.g >= 0.3) ? '塩ご飯' : 'ご飯';
    return `${dishTitle(others, seasonings)}とご飯`;
  }
  const byW = new Map();
  for (const f of foods) byW.set(f.ingredient.id, (byW.get(f.ingredient.id) || 0) + f.weight);
  const main = [...byW.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([id]) => INGREDIENT_MAP[id].name);
  const has = (id) => seasonings.some((s) => s.id === id && s.g >= 0.5);
  const methods = foods.map((f) => f.cook?.done ? f.cook.method : null).filter(Boolean);
  const method = methods.length ? methods.sort((a, b) => methods.filter((x) => x === b).length - methods.filter((x) => x === a).length)[0] : null;
  const cats = foods.map((f) => f.ingredient.category);
  let style;
  if (has('soy') && has('sugar')) style = method === 'boil' ? '甘辛煮' : method ? '照り焼き' : '甘辛和え';
  else if (has('miso')) style = method === 'boil' ? '味噌煮' : method ? '味噌炒め' : '味噌和え';
  else if (has('ketchup')) style = method ? 'ケチャップ炒め' : 'ケチャップ和え';
  else if (has('vinegar')) style = method ? (has('sugar') ? '甘酢炒め' : '酢炒め') : '酢の物';
  else if (has('soy')) style = method === 'boil' ? '煮物' : method === 'fry' ? '醤油揚げ' : method ? '醤油炒め' : 'おひたし風';
  else if (has('mayo')) style = 'マヨネーズ和え';
  else if (has('salt') || has('blackpepper')) style = method === 'boil' ? '塩茹で' : method ? '塩こしょう焼き' : cats.every((c) => c === 'vegetable' || c === 'other') ? 'サラダ' : '塩もみ';
  else if (method) style = { grill: 'ソテー', boil: '茹で', fry: '素揚げ' }[method];
  else if (cats.every((c) => c === 'vegetable')) style = 'サラダ';
  else if (foods.some((f) => ['salmon', 'tuna'].includes(f.ingredient.id))) style = '刺身';
  else style = '盛り合わせ';
  if (method === 'fry' && !style.includes('揚')) style = `${style}（揚げ）`;
  const burnt = foods.filter((f) => f.state === 'burnt').length > foods.length / 2;
  return `${burnt ? '焦げた' : ''}${main.join('と')}の${style}`;
}
