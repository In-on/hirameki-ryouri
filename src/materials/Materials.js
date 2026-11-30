import * as THREE from 'three';
import { plantLeafTextures, barkTexture } from './plantTextures.js';

// ---------------------------------------------------------------------------
// マテリアル（素材）ライブラリ。
// UV はワールド座標（メートル）で投影するので、texSize = テクスチャ1枚が覆う実寸(m)。
// ---------------------------------------------------------------------------

function withRepeat(set, texSize, rotation = 0) {
  const out = {};
  for (const [k, t] of Object.entries(set)) {
    const c = t.clone();
    c.repeat.set(1 / texSize, 1 / texSize);
    c.rotation = rotation;
    c.needsUpdate = true;
    out[k] = c;
  }
  return out;
}

function pbr(set, texSize, params = {}, { rotation = 0, physical = false } = {}) {
  const maps = withRepeat(set, texSize, rotation);
  const Ctor = physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const m = new Ctor({
    map: maps.map,
    roughnessMap: maps.roughnessMap,
    metalnessMap: params.metalness > 0 ? maps.roughnessMap : null,
    normalMap: maps.normalMap,
    roughness: 1,
    metalness: 0,
    ...params,
  });
  if (params.normalScale !== undefined) m.normalScale = new THREE.Vector2(params.normalScale, params.normalScale);
  return m;
}

/**
 * @param {object} tex createTextureLibrary の戻り値
 * @param {object} quality 画質設定
 */
export function createMaterials(tex, quality) {
  const hq = quality.tier === 'high';
  const d = tex.decor;

  const M = {
    // 木
    walnut: pbr(tex.walnut, 1.1, { normalScale: 0.5 }),
    walnutDark: pbr(tex.walnut, 1.1, { normalScale: 0.5, color: new THREE.Color(0.72, 0.68, 0.66) }),
    woodLight: pbr(tex.walnutLight, 0.9, hq ? { normalScale: 0.4, clearcoat: 0.35, clearcoatRoughness: 0.25 } : { normalScale: 0.4 }, { physical: hq }),

    // 石・タイル
    marble: pbr(tex.marble, 1.3, hq ? { normalScale: 0.2, clearcoat: 1, clearcoatRoughness: 0.06 } : { normalScale: 0.2 }, { physical: hq }),
    quartz: pbr(tex.quartz, 1.4, { normalScale: 0.1 }),
    floor: pbr(tex.tile, 1.2, { normalScale: 0.9 }),
    backsplash: pbr(tex.backsplash, 1.6, { normalScale: 0.2 }),
    brick: pbr(tex.brick, 1.1, { normalScale: 0.9 }, { rotation: Math.PI / 4 }),

    // 壁・天井
    plaster: pbr(tex.plaster, 2.2, { normalScale: 0.4 }),
    ceiling: pbr(tex.plaster, 2.2, { normalScale: 0.25, color: new THREE.Color(1.04, 1.0, 0.96) }),
    coveCeiling: new THREE.MeshStandardMaterial({
      color: new THREE.Color(0.95, 0.88, 0.78),
      roughness: 0.9,
      emissive: new THREE.Color(1.0, 0.72, 0.42),
      emissiveIntensity: 0.12,
    }),

    // 金属
    steel: pbr(tex.steel, 0.6, { metalness: 1, normalScale: 0.15 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe8e8ea, metalness: 1, roughness: 0.12 }),
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x2a2623, metalness: 0.85, roughness: 0.32 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xd9b072, metalness: 1, roughness: 0.28 }),
    windowFrame: new THREE.MeshStandardMaterial({ color: 0x1c1b1a, metalness: 0.6, roughness: 0.45 }),
    sinkSteel: new THREE.MeshStandardMaterial({ color: 0xb9babc, metalness: 1, roughness: 0.28 }),

    // 家電・ガラス
    darkSatin: pbr(tex.darkSatin, 0.5, { normalScale: 0.1 }),
    blackGlass: new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.06, metalness: 0.1 }),
    ovenGlass: new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.88 }),
    windowGlass: new THREE.MeshStandardMaterial({
      color: 0x9fb4c0, roughness: 0.03, metalness: 0.9, transparent: true, opacity: 0.18, depthWrite: false,
    }),
    jarGlass: new THREE.MeshStandardMaterial({
      color: 0xd8e4e0, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.35, depthWrite: false,
    }),
    fridgeInterior: new THREE.MeshStandardMaterial({
      color: 0xf2f4f5, roughness: 0.45, emissive: 0xdfeaf2, emissiveIntensity: 0.25,
    }),
    ovenInterior: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.7 }),

    // 小物
    ceramic: new THREE.MeshStandardMaterial({ color: 0xf1ede6, roughness: 0.22 }),
    ceramicCream: new THREE.MeshStandardMaterial({ color: 0xe9dcc4, roughness: 0.3 }),
    ceramicDark: new THREE.MeshStandardMaterial({ color: 0x3b3430, roughness: 0.35 }),
    terracotta: new THREE.MeshStandardMaterial({ color: 0x6e4a36, roughness: 0.8 }),
    plantPot: new THREE.MeshStandardMaterial({ color: 0x2b2826, roughness: 0.6 }),
    soil: new THREE.MeshStandardMaterial({ color: 0x241a14, roughness: 1 }),
    stem: new THREE.MeshStandardMaterial({ color: 0x4a3b22, roughness: 0.8 }),
    leaf: new THREE.MeshStandardMaterial({
      map: d.leaf, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.55,
    }),
    // 観葉植物（カシワバゴム・モンステラ）：葉脈の凹凸とつや
    ...(() => {
      const fig = plantLeafTextures('fig', hq ? 512 : 256), mon = plantLeafTextures('monstera', hq ? 512 : 256);
      const bark = barkTexture();
      bark.repeat.set(1, 6);
      return {
        leafFig: new THREE.MeshStandardMaterial({ map: fig.map, bumpMap: fig.bump, bumpScale: 1.5, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.38 }),
        leafMonstera: new THREE.MeshStandardMaterial({ map: mon.map, bumpMap: mon.bump, bumpScale: 1.5, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.45 }),
        bark: new THREE.MeshStandardMaterial({ map: bark, roughness: 0.85 }),
        petiole: new THREE.MeshStandardMaterial({ color: 0x55782f, roughness: 0.5 }),
        planter: new THREE.MeshStandardMaterial({ color: 0xd8d2c6, roughness: 0.55 }),
      };
    })(),
    rubberBlack: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.75 }),
    plasticBlack: new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.3, metalness: 0.2 }),
    fabric: new THREE.MeshStandardMaterial({ color: 0x8a7a66, roughness: 0.95 }),
    painting: new THREE.MeshStandardMaterial({ map: d.painting, roughness: 0.7 }),
    trashBin: new THREE.MeshStandardMaterial({ color: 0x8c8c8e, metalness: 1, roughness: 0.3 }),

    // 瓶の中身（スパイス・乾物）
    spiceRed: new THREE.MeshStandardMaterial({ color: 0x8a1f12, roughness: 0.9 }),
    spiceYellow: new THREE.MeshStandardMaterial({ color: 0xc7911c, roughness: 0.9 }),
    spiceBrown: new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.9 }),
    spiceGreen: new THREE.MeshStandardMaterial({ color: 0x4d5a2a, roughness: 0.9 }),
    spiceWhite: new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.8 }),
    spiceOrange: new THREE.MeshStandardMaterial({ color: 0xb5521e, roughness: 0.9 }),
    spiceBlack: new THREE.MeshStandardMaterial({ color: 0x221c18, roughness: 0.9 }),

    // 発光
    led: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffd2a0, emissiveIntensity: 6 }),
    downlight: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xfff0dc, emissiveIntensity: 9 }),
    // ダイニングのペンダント照明：乳白ガラスがやわらかく光る（まぶしすぎないよう控えめ）
    pendantGlass: new THREE.MeshStandardMaterial({ color: 0xefe6d6, roughness: 0.35, emissive: 0xffd6a0, emissiveIntensity: 0.9 }),
    indicator: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff5522, emissiveIntensity: 3 }),
    shelfLed: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffc890, emissiveIntensity: 4 }),

    // 接地影
    contactShadow: new THREE.MeshBasicMaterial({
      map: d.contactShadow, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
  };

  // 窓ガラスや瓶は環境反射を強めにして「ガラスらしさ」を出す
  M.windowGlass.envMapIntensity = 1.6;
  M.jarGlass.envMapIntensity = 1.4;
  M.blackGlass.envMapIntensity = 1.2;
  M.chrome.envMapIntensity = 1.2;
  M.brass.envMapIntensity = 1.4;

  for (const [name, m] of Object.entries(M)) m.name = name;
  return M;
}
