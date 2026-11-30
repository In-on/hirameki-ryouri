import { analyzeDish, judgeDish } from '../cooking/Analysis.js';
import { recipeFor } from '../cooking/Recipe.js';
import { INGREDIENT_MAP } from './ingredients.js';
import { dishTaste } from '../cooking/Taste.js';

// ---------------------------------------------------------------------------
// 料理図鑑の保存（第7段階）
// ・ブラウザの IndexedDB に保存（写真があるので localStorage より容量に余裕がある）
//   使えない環境では localStorage に保存する
// ・同じ名前の料理をもう一度保存すると「別バージョン」（v2, v3…）になる
// ---------------------------------------------------------------------------

const DB = 'hirameki-ryouri', STORE = 'dishes', LS_KEY = 'hirameki.dishes';
let dbp = null;

function openDB() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('no indexedDB')); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function tx(mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(r?.result);
    t.onerror = () => reject(t.error);
  });
}

const lsAll = () => { try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch { return []; } };
const lsSave = (list) => { try { localStorage.setItem(LS_KEY, JSON.stringify(list)); } catch { /* 容量オーバーなど */ } };

export async function allDishes() {
  let list;
  try { list = await tx('readonly', (s) => s.getAll()); } catch { list = lsAll(); }
  return (list || []).sort((a, b) => (b.savedAt > a.savedAt ? 1 : -1));
}

export async function putDish(rec) {
  try { await tx('readwrite', (s) => s.put(rec)); } catch {
    const list = lsAll().filter((r) => r.id !== rec.id);
    list.push(rec);
    lsSave(list);
  }
  return rec;
}

export async function deleteDish(id) {
  try { await tx('readwrite', (s) => s.delete(id)); } catch { lsSave(lsAll().filter((r) => r.id !== id)); }
}

/**
 * 完成料理から図鑑の1件を作って保存する
 * @param dish 完成料理（Dish）
 * @param photo 料理の写真（dataURL）
 */
export async function saveDish(dish, photo) {
  const J = dish.judged || null;
  const A = J ? J.A : analyzeDish(dish);
  const list = await allDishes();
  const same = list.filter((r) => r.baseName === dish.name);
  const version = same.length ? Math.max(...same.map((r) => r.version)) + 1 : 1;
  const rec = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    savedAt: new Date().toISOString(),
    name: dish.name,
    baseName: dish.name,
    version,
    note: '',
    photo,
    weight: dish.weight,
    judge: J ? { total: J.total, rank: J.rank, review: J.review, parts: J.parts } : null,
    taste: A.taste,
    analysis: { nutrition: A.nutrition, richness: A.richness, richWord: A.richWord, pairs: A.pairs, pairScore: A.pairScore },
    foods: dish.foods.map((f) => ({
      id: f.ingredient.id, name: f.name, weight: f.weight, state: f.state, cut: f.cut ? f.cut.name : '',
      cook: f.cook ? { peakCore: Math.round(f.cook.peakCore), brown: Math.round(f.cook.brown * 100) / 100, method: f.cook.method, done: f.cook.done, oil: f.cook.oil, w0: f.cook.w0, time: Math.round(f.cook.time) } : null,
    })),
    seasonings: dish.seasonings.map((s) => ({ id: s.id, g: Math.round(s.g * 10) / 10 })),
    recipe: recipeFor(dish),
  };
  await putDish(rec);
  return rec;
}

/**
 * 保存した料理を「実験」用に組み立て直す（調味料の量を変えたら味と点数がどう変わるか）
 * 実際に作ったわけではないので、結果は「予想（推定値）」として表示する
 */
export function rebuildDish(rec, seasonings = rec.seasonings) {
  const foods = rec.foods.map((f) => ({
    uid: `rec-${f.id}`, name: f.name, weight: f.weight, state: f.state,
    ingredient: INGREDIENT_MAP[f.id], cut: f.cut ? { name: f.cut } : null,
    cook: f.cook ? { ...f.cook, core: f.cook.peakCore } : null,
  }));
  const dish = {
    isDish: true, foods, seasonings: seasonings.map((s) => ({ ...s })),
    get weight() { return Math.round(this.foods.reduce((a, f) => a + f.weight, 0) + this.seasonings.reduce((a, s) => a + s.g, 0)); },
    taste() { return dishTaste(this.foods, this.seasonings, 1); },
  };
  return { dish, judge: judgeDish(dish) };
}
