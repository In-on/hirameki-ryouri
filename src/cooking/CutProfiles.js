// ---------------------------------------------------------------------------
// 切り方と、食材ごとの「切った時の形・色」のデータ（第3段階）
//
// kind（形の種類）
//   round  … 丸い野菜（玉ねぎ・トマト・ジャガイモ）
//   long   … 細長い物（ニンジン・ソーセージ・タコ）
//   hollow … 中が空洞の細長い物（ピーマン・イカ）→ 輪切りがリングになる
//   slab   … 板・塊（肉・魚・チーズ・パン）
//   leaf   … 葉物（キャベツ）
//   small  … 小さい物（キノコ・ニンニク・エビ）
// 寸法は m、重さは g。edible は皮・ヘタ・芯などを除いた可食部の割合（目安）。
// ---------------------------------------------------------------------------

export const CUTS = [
  { id: 'ring', name: '輪切り', desc: '断面が丸くなるよう一定の厚さで切る', kinds: ['round', 'long', 'hollow'] },
  { id: 'slice', name: 'スライス', desc: '約3mmの薄切り', kinds: ['round', 'long', 'hollow', 'slab', 'small'] },
  { id: 'julienne', name: '千切り', desc: '細い棒状（約3mm幅）に切る', kinds: ['round', 'long', 'hollow', 'slab', 'leaf'] },
  { id: 'mince', name: 'みじん切り', desc: '細かく刻む（約3〜4mm角）', kinds: ['round', 'long', 'hollow', 'slab', 'leaf', 'small'] },
  { id: 'rangiri', name: '乱切り', desc: '回しながら斜めに切る。断面が大きく味がしみやすい', kinds: ['round', 'long', 'hollow'] },
  { id: 'bite', name: '一口大', desc: '約3cmの食べやすい大きさ', kinds: ['round', 'long', 'hollow', 'slab', 'leaf', 'small'] },
];
export const CUT_MAP = Object.fromEntries(CUTS.map((c) => [c.id, c]));

/** すでに切った物を、さらに細かく切れる組み合わせ */
const RECUT = {
  ring: ['julienne', 'mince'],
  slice: ['julienne', 'mince'],
  rangiri: ['mince'],
  bite: ['mince'],
  julienne: ['mince'],
  mince: [],
  free: ['ring', 'slice', 'julienne', 'mince', 'rangiri', 'bite'], // 包丁で自由に切った物は、さらにどの切り方でも
};

/** 縞模様（玉ねぎ・ネギの層）：u=中心からの距離 0..1 */
const layers = (a, b, n) => (u) => [a, b, 0.5 + 0.5 * Math.cos(u * n * Math.PI * 2)];

export const CUT_PROFILES = {
  onion: { kind: 'round', halfSlice: true, r: 0.05, len: 0.1, skin: 0xdcd3b2, flesh: layers(0xe4dec4, 0xb9bb88, 3), rough: 0.38, edible: 0.94 },
  tomato: {
    kind: 'round', r: 0.041, len: 0.066, skin: 0xd0231a, rough: 0.25, edible: 0.97,
    flesh: (u) => (u > 0.8 ? 0xc92417 : u > 0.28 ? 0xe2603d : 0xd63a28),
  },
  potato: { kind: 'round', r: 0.05, len: 0.075, skin: 0xead79a, flesh: 0xf0dfa6, rough: 0.55, edible: 0.9 },
  carrot: {
    kind: 'long', r: 0.022, len: 0.17, taper: 0.65, skin: 0xe8711f, rough: 0.45, edible: 0.97,
    flesh: (u) => [0xf7a44c, 0xed7a22, Math.min(1, Math.max(0, (u - 0.35) * 3))],
  },
  negi: { kind: 'long', r: 0.012, len: 0.26, taper: 0.15, skin: 0xe6e4d2, flesh: layers(0xe8e7d6, 0xbccb8e, 2), rough: 0.4, edible: 0.9, ringT: 0.012 },
  sausage: { kind: 'long', r: 0.012, len: 0.1, units: 4, skin: 0xb8603b, flesh: 0xe4a189, rough: 0.35, edible: 1 },
  octopus: { kind: 'long', r: 0.019, len: 0.3, taper: 0.7, skin: 0xa8343c, flesh: 0xf3e7e0, rough: 0.38, edible: 1 },
  greenpepper: { kind: 'hollow', r: 0.031, len: 0.07, units: 2, hollow: 0.84, skin: 0x2f7d22, flesh: 0x7fb04c, rough: 0.2, edible: 0.85 },
  squid: { kind: 'hollow', r: 0.028, len: 0.15, hollow: 0.8, skin: 0xf0e4dc, flesh: 0xfbf6f0, rough: 0.35, edible: 0.8, ringT: 0.012 },
  mushroom: { kind: 'small', r: 0.027, len: 0.035, units: 4, skin: 0x6b4426, flesh: 0xeadcc4, rough: 0.7, edible: 0.9 },
  garlic: { kind: 'small', r: 0.011, len: 0.03, units: 8, skin: 0xf4efe2, flesh: 0xf7f2d8, rough: 0.5, edible: 0.88 },
  shrimp: { kind: 'small', r: 0.011, len: 0.06, units: 5, skin: 0xe2b5a6, flesh: 0xe9c8bb, rough: 0.35, edible: 0.85 },
  cabbage: { kind: 'leaf', skin: 0x86ad52, flesh: 0xcfdca0, rough: 0.5, edible: 0.9 },
  beef: { kind: 'slab', dims: [0.16, 0.026, 0.11], skin: 0xefe0cc, flesh: 0x9c2a24, rough: 0.5, edible: 1, skinFace: 'side' },
  pork: { kind: 'slab', dims: [0.15, 0.024, 0.085], skin: 0xf6eee4, flesh: 0xe5a095, rough: 0.48, edible: 1, skinFace: 'side' },
  chicken: { kind: 'slab', dims: [0.16, 0.035, 0.11], skin: 0xcfa37a, flesh: 0xc47468, rough: 0.5, edible: 1, skinFace: 'top' },
  bacon: { kind: 'slab', dims: [0.2, 0.012, 0.13], skin: 0xf2d9c8, flesh: 0xc25445, rough: 0.45, edible: 1, skinFace: 'side' },
  salmon: { kind: 'slab', dims: [0.13, 0.035, 0.07], skin: 0xa3a9ae, flesh: 0xf0784a, rough: 0.38, edible: 0.95, skinFace: 'bottom' },
  tuna: { kind: 'slab', dims: [0.16, 0.035, 0.06], skin: 0x9e1426, flesh: 0x9e1426, rough: 0.32, edible: 1 },
  cheese: { kind: 'slab', dims: [0.12, 0.055, 0.09], skin: 0xe8b53a, flesh: 0xf2c64a, rough: 0.5, edible: 1, skinFace: 'side' },
  butter: { kind: 'slab', dims: [0.12, 0.04, 0.065], skin: 0xf3e5bb, flesh: 0xf5e9c4, rough: 0.45, edible: 1 },
  bread: { kind: 'slab', dims: [0.2, 0.11, 0.11], skin: 0x9c5a24, flesh: 0xf2e6cf, rough: 0.75, edible: 1, skinFace: 'side', sliceT: 0.018 },
};

/** 切れない食材の理由 */
export function uncuttableReason(ing) {
  if (ing.category === 'seasoning') return '調味料は切れません（第5段階で量って使います）';
  if (ing.id === 'egg') return '卵は切らずに割って使います（第4段階以降）';
  if (ing.id === 'rice' || ing.id === 'pasta') return `${ing.name}は切らずに炊く・ゆでるなどで使います`;
  return 'この食材は切れません';
}

/**
 * その食材に今できる切り方の一覧。
 * @returns {{cut, ok:boolean, reason?:string}[]}
 */
export function cutOptions(item) {
  const prof = CUT_PROFILES[item.ingredient.id];
  return CUTS.map((cut) => {
    if (!prof) return { cut, ok: false, reason: uncuttableReason(item.ingredient) };
    if (!cut.kinds.includes(prof.kind)) return { cut, ok: false, reason: `${item.name}には向かない切り方です` };
    if (item.cut) {
      if (item.cut.style === cut.id) return { cut, ok: false, reason: 'すでにこの切り方です' };
      if (!RECUT[item.cut.style].includes(cut.id)) return { cut, ok: false, reason: `${CUT_MAP[item.cut.style].name}からは切り直せません` };
    }
    return { cut, ok: true };
  });
}

/** 何か1つでも切り方があるか */
export function canCut(item) {
  return cutOptions(item).some((o) => o.ok);
}

/** 切れの数の表示（多い時は「約〇〇切れ」と丸める＝目安） */
export function pieceCountLabel(cut) {
  if (!cut) return '';
  if (cut.estCount <= cut.pieceCount) return `${cut.pieceCount}切れ`;
  const n = cut.estCount;
  const d = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1);
  return `約${Math.round(n / d) * d}切れ`;
}
