import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const _n = new THREE.Vector3();
// 角丸の細かさ。スマホ（中・低画質）は 1 にして三角形を約1/3に減らす
let ROUND_SEGMENTS = 2;
export function setRoundSegments(n) { ROUND_SEGMENTS = n; }
const _p = new THREE.Vector3();

/**
 * ボックス投影UV：法線の向きに応じて、ワールド座標(m)をそのままUVにする。
 * どの部品もテクスチャの縮尺がそろい、隣り合う部品で模様がつながる。
 * grain='v' なら側面の木目を縦方向にする。
 */
export function applyBoxUV(geometry, grain = 'h') {
  const pos = geometry.attributes.position;
  const nor = geometry.attributes.normal;
  let uv = geometry.attributes.uv;
  if (!uv) {
    uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
    geometry.setAttribute('uv', uv);
  }
  for (let i = 0; i < pos.count; i++) {
    _p.fromBufferAttribute(pos, i);
    _n.fromBufferAttribute(nor, i);
    const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z);
    let u, v;
    if (ay >= ax && ay >= az) {
      u = _p.x; v = _p.z;
      if (grain === 'z') { u = _p.z; v = _p.x; }
    } else if (ax >= az) {
      u = _p.z * Math.sign(_n.x || 1); v = _p.y;
    } else {
      u = -_p.x * Math.sign(_n.z || 1); v = _p.y;
    }
    if (grain === 'v' && ay < Math.max(ax, az)) { const t = u; u = v; v = t; }
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
}

/**
 * 静的なジオメトリを素材ごとに集めて、最後に1つのメッシュに結合するクラス。
 * 結合するとドローコールが大幅に減り、スマートフォンでの描画が軽くなる。
 * pushMatrix / popMatrix で「ローカル座標系」を積み重ねて部品を配置できる。
 */
export class Batcher {
  constructor(materials) {
    this.materials = materials;
    this.buckets = new Map();
    this.stack = [new THREE.Matrix4()];
  }

  get matrix() { return this.stack[this.stack.length - 1]; }

  pushMatrix(m) {
    this.stack.push(this.matrix.clone().multiply(m));
    return this;
  }

  /** 平行移動 + Y軸回転 のローカル座標系を積む */
  push(x = 0, y = 0, z = 0, rotY = 0) {
    const m = new THREE.Matrix4().makeRotationY(rotY).setPosition(x, y, z);
    return this.pushMatrix(m);
  }

  pop() {
    if (this.stack.length > 1) this.stack.pop();
    return this;
  }

  /** 現在の座標系のローカル点 → ワールド座標 */
  toWorld(x, y, z) {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.matrix);
  }

  /** 現在の座標系のローカル方向 → ワールド方向 */
  dirWorld(x, y, z) {
    return new THREE.Vector3(x, y, z).transformDirection(this.matrix);
  }

  /** 現在の座標系の回転 */
  quatWorld() {
    const q = new THREE.Quaternion();
    this.matrix.decompose(new THREE.Vector3(), q, new THREE.Vector3());
    return q;
  }

  /**
   * 箱を追加（中心座標とサイズ指定）
   * @param {string} mat マテリアル名
   * @param {object} [o] {radius: 角丸半径, grain: 'h'|'v'|'z', rotY, rotX, rotZ, uv: false で投影しない}
   */
  box(mat, sx, sy, sz, x, y, z, o = {}) {
    let g;
    if (o.radius && o.radius > 0) {
      g = new RoundedBoxGeometry(sx, sy, sz, ROUND_SEGMENTS, Math.min(o.radius, sx / 2, sy / 2, sz / 2));
    } else {
      g = new THREE.BoxGeometry(sx, sy, sz);
    }
    return this.add(mat, g, x, y, z, o);
  }

  /** 円柱（中心座標指定） */
  cylinder(mat, rTop, rBottom, h, x, y, z, o = {}) {
    const g = new THREE.CylinderGeometry(rTop, rBottom, h, o.segments ?? 20, 1, o.open ?? false);
    return this.add(mat, g, x, y, z, o);
  }

  /** 任意のジオメトリを追加（現在の座標系 + 指定位置/回転で配置） */
  add(mat, geometry, x = 0, y = 0, z = 0, o = {}) {
    if (!this.materials[mat]) throw new Error(`Unknown material: ${mat}`);
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rotX ?? 0, o.rotY ?? 0, o.rotZ ?? 0, 'YXZ')),
      new THREE.Vector3(o.scaleX ?? 1, o.scaleY ?? 1, o.scaleZ ?? 1),
    );
    const geo = geometry;
    geo.applyMatrix4(this.matrix.clone().multiply(local));
    if (o.uv !== false || !geo.attributes.uv) applyBoxUV(geo, o.grain ?? 'h');
    // 結合のため属性を position/normal/uv の3つにそろえる
    for (const name of Object.keys(geo.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') geo.deleteAttribute(name);
    }
    if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]);
    geo.clearGroups();
    let list = this.buckets.get(mat);
    if (!list) this.buckets.set(mat, (list = []));
    list.push(geo);
    return this;
  }

  /**
   * 結合して parent に追加する。
   * @returns {THREE.Mesh[]}
   */
  build(parent, { castShadow = true, receiveShadow = true, noShadow = [] } = {}) {
    const meshes = [];
    for (const [mat, list] of this.buckets) {
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      const mesh = new THREE.Mesh(merged, this.materials[mat]);
      mesh.name = `batch:${mat}`;
      const material = this.materials[mat];
      const transparent = material.transparent || material.isMeshBasicMaterial;
      mesh.castShadow = castShadow && !transparent && !noShadow.includes(mat);
      mesh.receiveShadow = receiveShadow && !material.isMeshBasicMaterial;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      parent.add(mesh);
      meshes.push(mesh);
      for (const g of list) g.dispose();
    }
    this.buckets.clear();
    return meshes;
  }
}
