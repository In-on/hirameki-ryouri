import * as THREE from 'three';
import { floorPlant, painting } from './Decor.js';

// ---------------------------------------------------------------------------
// ダイニング（第6段階）：アイランドの先（以前の正面の壁の向こう）に広げた食事の場所。
// ウォールナットのテーブル・6脚の椅子・ラグ・サイドボード・ペンダント照明・絵・観葉植物。
// テーブルの天板は「料理を置くと審査される」面（surface.judge）。
// ---------------------------------------------------------------------------

export const TABLE = { w: 2.0, d: 1.0, h: 0.74 };

/** 椅子（ローカル：+z が座る人の正面＝テーブル側） */
function chair(b) {
  const seatH = 0.46;
  // 脚（少し外に開く）
  for (const [x, z] of [[-0.2, -0.19], [0.2, -0.19], [-0.2, 0.19], [0.2, 0.19]]) {
    b.box('walnutDark', 0.035, seatH - 0.03, 0.035, x, (seatH - 0.03) / 2, z, { grain: 'v' });
  }
  // 座面（木の枠＋布のクッション）
  b.box('walnutDark', 0.46, 0.035, 0.44, 0, seatH - 0.02, 0, { radius: 0.008 });
  b.box('fabric', 0.42, 0.045, 0.4, 0, seatH + 0.02, 0.005, { radius: 0.018 });
  // 背もたれ（曲げ木風の板＋布）
  for (const x of [-0.2, 0.2]) b.box('walnutDark', 0.03, 0.42, 0.03, x, seatH + 0.21, -0.2, { grain: 'v', rotX: -0.08 });
  b.box('walnutDark', 0.44, 0.09, 0.025, 0, seatH + 0.38, -0.215, { radius: 0.01, rotX: -0.08 });
  b.box('fabric', 0.38, 0.2, 0.03, 0, seatH + 0.22, -0.205, { radius: 0.012, rotX: -0.08 });
  b.add('contactShadow', new THREE.PlaneGeometry(0.7, 0.7), 0, 0.004, 0, { rotX: -Math.PI / 2, uv: false });
}

/** ペンダント照明（真鍮の吊り具＋乳白ガラスの球）。光るのは球だけ（ライトは別に置く） */
function pendant(b, ceilingY, drop) {
  const y = ceilingY - drop;
  b.cylinder('brass', 0.06, 0.06, 0.02, 0, ceilingY - 0.01, 0, { segments: 20, uv: false });
  b.cylinder('darkMetal', 0.004, 0.004, drop - 0.12, 0, ceilingY - (drop - 0.12) / 2, 0, { segments: 6, uv: false });
  b.cylinder('brass', 0.03, 0.045, 0.06, 0, y + 0.12, 0, { segments: 20, uv: false });
  b.add('pendantGlass', new THREE.SphereGeometry(0.11, 24, 16), 0, y, 0, { uv: false });
}

/**
 * ダイニングを置く。中心 (cx, cz)、部屋の正面の壁 wallZ（-z 側）。
 * @returns {{ tableTop: THREE.Vector3, light: THREE.Vector3 }}
 */
export function dining(ctx, cx, cz, wallZ, ceilingY) {
  const { b } = ctx;
  b.push(cx, 0, cz);
  // ラグ
  b.box('fabric', 3.2, 0.012, 2.3, 0, 0.006, 0, { radius: 0.004 });
  b.box('walnutDark', 3.0, 0.004, 2.1, 0, 0.0135, 0, { uv: false });
  b.box('fabric', 2.96, 0.006, 2.06, 0, 0.0155, 0);
  // テーブル：天板・幕板・脚
  const { w, d, h } = TABLE;
  b.box('walnut', w, 0.05, d, 0, h - 0.025, 0, { radius: 0.012 });
  b.box('walnutDark', w - 0.16, 0.08, d - 0.16, 0, h - 0.09, 0);
  for (const [x, z] of [[-w / 2 + 0.1, -d / 2 + 0.1], [w / 2 - 0.1, -d / 2 + 0.1], [-w / 2 + 0.1, d / 2 - 0.1], [w / 2 - 0.1, d / 2 - 0.1]]) {
    b.box('walnutDark', 0.07, h - 0.05, 0.07, x, (h - 0.05) / 2, z, { grain: 'v', radius: 0.01 });
  }
  b.add('contactShadow', new THREE.PlaneGeometry(w + 0.6, d + 0.6), 0, 0.018, 0, { rotX: -Math.PI / 2, uv: false });
  // テーブルの上の小物：ランナー・小さな花瓶
  b.box('fabric', 0.36, 0.004, d - 0.02, 0, h + 0.002, 0);
  b.cylinder('ceramicDark', 0.04, 0.05, 0.16, 0.75, h + 0.08, 0.05, { segments: 20 });
  ctx.addSurfaceLocal(-w / 2 + 0.03, w / 2 - 0.03, -d / 2 + 0.03, d / 2 - 0.03, h, 'ダイニングテーブル');
  ctx.surfaces[ctx.surfaces.length - 1].judge = true; // 料理を置くと審査
  ctx.addColliderLocal(-w / 2 - 0.35, w / 2 + 0.35, -d / 2 - 0.35, d / 2 + 0.35); // 椅子を含めて
  // 椅子：長辺に2脚ずつ・短辺に1脚ずつ
  const seats = [[-0.5, d / 2 + 0.32, Math.PI], [0.5, d / 2 + 0.32, Math.PI], [-0.5, -d / 2 - 0.32, 0], [0.5, -d / 2 - 0.32, 0],
    [-w / 2 - 0.32, 0, -Math.PI / 2], [w / 2 + 0.32, 0, Math.PI / 2]];
  for (const [x, z, r] of seats) { b.push(x, 0, z, r); chair(b); b.pop(); }
  // ペンダント照明 3灯
  for (const x of [-0.6, 0, 0.6]) { b.push(x, 0, 0); pendant(b, ceilingY, 0.95); b.pop(); }
  b.pop();

  // 正面の壁：ウォールナットの縦格子（キッチンの濃い木目に合わせる）・サイドボード・絵・植物
  b.push(cx, 0, wallZ);
  b.box('walnutDark', 4.0, ceilingY, 0.012, 0, ceilingY / 2, 0.006);
  for (let x = -1.96; x <= 1.96; x += 0.085) b.box('walnut', 0.045, ceilingY, 0.028, x, ceilingY / 2, 0.026, { grain: 'v' });
  b.box('led', 4.0, 0.012, 0.012, 0, ceilingY - 0.03, 0.05, { uv: false });
  b.push(0, 0, 0.04); // 格子の手前に置く
  const sw = 2.2, sd = 0.45, sh = 0.78;
  b.box('darkSatin', sw - 0.06, 0.08, sd - 0.06, 0, 0.04, sd / 2);
  b.box('walnutDark', sw, sh - 0.08, sd, 0, 0.08 + (sh - 0.08) / 2, sd / 2);
  for (let i = 0; i < 4; i++) {
    const x = -sw / 2 + sw / 8 + (i * sw) / 4;
    b.box('walnut', sw / 4 - 0.012, sh - 0.14, 0.02, x, 0.08 + (sh - 0.08) / 2, sd + 0.01, { grain: 'v' });
    b.box('brass', 0.012, 0.14, 0.02, x + (i < 2 ? sw / 8 - 0.05 : -sw / 8 + 0.05), 0.5, sd + 0.03, { radius: 0.005 });
  }
  b.box('marble', sw + 0.04, 0.03, sd + 0.04, 0, sh + 0.015, sd / 2, { radius: 0.006 });
  b.cylinder('ceramicCream', 0.1, 0.13, 0.32, -0.7, sh + 0.19, 0.22, { segments: 24 });
  b.cylinder('ceramicDark', 0.16, 0.1, 0.07, 0.55, sh + 0.065, 0.22, { segments: 28 });
  for (let i = 0; i < 5; i++) b.box('ceramic', 0.18, 0.012, 0.18, 0.15, sh + 0.04 + i * 0.013, 0.22, { radius: 0.004 }); // 重ねた皿（飾り）
  ctx.addColliderLocal(-sw / 2, sw / 2, 0, sd + 0.05);
  b.push(0, 1.65, 0.01); painting(ctx, 1.1, 0.7); b.pop();
  b.pop();
  b.pop();
  floorPlant(ctx, cx - 2.7, wallZ + 0.45, 'fig');
  floorPlant(ctx, cx + 2.7, wallZ + 0.45, 'monstera');
  ctx.addCollider(cx - 2.95, cx - 2.45, wallZ, wallZ + 0.7);
  ctx.addCollider(cx + 2.45, cx + 2.95, wallZ, wallZ + 0.7);
  return {
    tableTop: new THREE.Vector3(cx, TABLE.h, cz),
    light: new THREE.Vector3(cx, ceilingY - 0.3, cz),
  };
}
