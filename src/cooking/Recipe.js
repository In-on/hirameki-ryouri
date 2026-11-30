// ---------------------------------------------------------------------------
// レシピの記録（第7段階）
// 料理中の操作（取り出す・切る・洗う・入れる・火加減・調味料・混ぜる・盛り付ける…）を順に記録し、
// 完成した料理に関係する手順だけを取り出して「レシピ」にする。
//  ・食材ごとに uid で追いかける（包丁で2つに切った物は、元の食材の手順も引き継ぐ）
//  ・フライパン・鍋の手順は、前に盛り付けてから次に盛り付けるまでの分
// ---------------------------------------------------------------------------

const events = [];
const parentOf = new Map(); // 切って分かれた食材 → 元の食材

/**
 * 手順を1つ記録する
 * @param text 表示する文（例：「玉ねぎをスライスにする」）
 * @param opt.items 関係する食材（FoodItem / Dish）
 * @param opt.cw 関係するフライパン・鍋
 * @param opt.merge 同じ種類が続いたら1つにまとめる（火加減の変更・混ぜるなど）
 * @param opt.count まとめた回数から文を作る関数（例：n => `混ぜる（${n}回）`）
 */
export function logStep(text, { items = [], cw = null, merge = null, count = null } = {}) {
  const uids = items.filter(Boolean).map((x) => x.uid);
  const last = events[events.length - 1];
  if (merge && last && last.merge === merge && last.cw === (cw?.id ?? null)) {
    last.n = (last.n || 1) + 1;
    last.text = count ? count(last.n) : text;
    return;
  }
  events.push({ i: events.length, text, items: uids, cw: cw?.id ?? null, merge, n: 1 });
}

/** 切って分かれた食材を、元の食材とつなぐ */
export function linkItems(child, parent) { parentOf.set(child.uid, parent.uid); }

function lineage(uid) {
  const out = new Set();
  let u = uid;
  for (let k = 0; u != null && k < 50; k++) { out.add(u); u = parentOf.get(u); }
  return out;
}

/** いまの記録の位置（フライパン・鍋の「区切り」に使う） */
export const mark = () => events.length;

/**
 * 料理のレシピ（手順の文の配列）
 * @param dish 完成料理（foods・sessions を持つ）
 */
export function recipeFor(dish) {
  const uids = new Set([dish.uid]);
  for (const f of dish.foods) for (const u of lineage(f.uid)) uids.add(u);
  const sessions = dish.sessions || [];
  const steps = events.filter((e) => e.items.some((u) => uids.has(u))
    || sessions.some((s) => e.cw === s.cw && e.i >= s.from && e.i <= s.to));
  // 同じ文が続いたら1つに
  const out = [];
  for (const e of steps) if (out[out.length - 1] !== e.text) out.push(e.text);
  return out;
}
