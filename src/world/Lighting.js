import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { ROOM } from './Kitchen.js';

const WARM = 0xffd2a3;     // 2700K 付近の電球色
const WARM_SPOT = 0xffe0bd;

/**
 * 照明を作る。画質ごとにライトの数と影の有無を変える。
 * 夜のキッチン：天井の間接照明・ダウンライト・吊り戸棚下のLEDが主役。
 */
export function createLighting(scene, spec, quality) {
  RectAreaLightUniformsLib.init();
  const group = new THREE.Group();
  group.name = 'Lighting';
  scene.add(group);
  const shadowCasters = [];

  // 全体の弱い環境光（暗部がつぶれないように）
  const hemi = new THREE.HemisphereLight(0xffe7cc, 0x2b1e16, 0.35);
  group.add(hemi);

  // 吊り戸棚下の LED（面光源）
  for (const u of spec.underCabinet) {
    if (quality.rectLights === 'important' && !u.important) continue;
    const light = new THREE.RectAreaLight(WARM, 9, u.length, 0.05);
    light.position.copy(u.center);
    const yaw = Math.atan2(-u.along.z, u.along.x); // ライトのローカルxを棚の長さ方向へ
    light.rotation.set(-Math.PI / 2, yaw, 0, 'YXZ');
    group.add(light);
  }

  // 折り上げ天井の間接照明（下向きの大きな面光源）
  if (spec.cove) {
    const c = spec.cove;
    const cove = new THREE.RectAreaLight(WARM, 1.6, c.width, c.length);
    cove.position.copy(c.center);
    cove.rotation.set(-Math.PI / 2, 0, 0);
    group.add(cove);
  }

  // スポットライト（ダウンライト）
  let shadowBudget = quality.shadows ? quality.shadowLights : 0;
  const spot = (pos, target, { intensity = 14, angle = 0.62, shadow = false, distance = 7 } = {}) => {
    const s = new THREE.SpotLight(WARM_SPOT, intensity, distance, angle, 0.75, 1.6);
    s.position.copy(pos);
    s.target.position.copy(target);
    if (shadow && shadowBudget > 0) {
      shadowBudget--;
      s.castShadow = true;
      s.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
      s.shadow.bias = -0.0004;
      s.shadow.normalBias = 0.02;
      s.shadow.radius = 4;
      s.shadow.camera.near = 0.3;
      s.shadow.camera.far = 6;
      shadowCasters.push(s);
    }
    group.add(s, s.target);
    return s;
  };

  const H2 = ROOM.recessCeiling - 0.02;
  const H = ROOM.ceiling - 0.02;
  // アイランドの上（影あり：調理する場所なので重要）。強すぎると白い食材（鶏肉・玉ねぎの断面）が白飛びする
  spot(new THREE.Vector3(-0.4, H2, -1.25), new THREE.Vector3(-0.2, 0, -1.35), { intensity: 5, shadow: true });   // IHコンロ
  spot(new THREE.Vector3(0.3, H2, 0.7), new THREE.Vector3(0.0, 0, 0.45), { intensity: 5.5, shadow: true });     // 作業台・まな板
  // 窓際（以前のテーブルの位置）
  spot(new THREE.Vector3(-2.0, H, 2.7), new THREE.Vector3(-2.05, 0, 2.7), { intensity: 10, angle: 0.7 });
  // ダイニングテーブル（ペンダント照明の真下）。料理を審査する場所なので影あり
  spot(new THREE.Vector3(0, H, -6.45), new THREE.Vector3(0, 0.74, -6.45), { intensity: 4.5, angle: 0.75, shadow: true });
  if (quality.extraSpots) {
    // サイドボードと絵を照らす
    spot(new THREE.Vector3(0, H, -7.6), new THREE.Vector3(0, 1.2, -8.4), { intensity: 6, angle: 0.6 });
    // 食器棚
    spot(new THREE.Vector3(-0.4, H, 4.1), new THREE.Vector3(-0.4, 1.0, 5.0), { intensity: 9, angle: 0.75 });
    // 入口付近
    spot(new THREE.Vector3(2.0, H, 3.4), new THREE.Vector3(2.0, 0, 3.6), { intensity: 8, angle: 0.8 });
  } else {
    // 低画質：まとめて照らす点光源1つ
    const p = new THREE.PointLight(WARM_SPOT, 6, 8, 1.6);
    p.position.set(0, 2.4, 3.2);
    group.add(p);
  }

  // 窓の外からの月明かり（青み）
  const moon = new THREE.DirectionalLight(0x7f97bb, 0.35);
  moon.position.set(-8, 4, 3);
  moon.target.position.set(-1, 0, 3);
  group.add(moon, moon.target);

  return { group, shadowCasters };
}
