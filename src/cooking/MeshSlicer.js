import * as THREE from 'three';

// ---------------------------------------------------------------------------
// 形を平面で2つに切る（自由に包丁で切る機能）。
// ・三角形ごとに平面のどちら側かを調べ、またぐ三角形は2つに分ける
// ・切り口の穴は、切れ目の線をつながりごとにまとめて、中心から扇形にふさぐ
// ・元の質感（皮）はそのまま、切り口には断面の質感を使う
// 返す形はワールド座標。呼ぶ側で位置をそろえる。
// ---------------------------------------------------------------------------

const EPS = 1e-7;

function lerpVert(a, b, t) {
  return {
    p: a.p.clone().lerp(b.p, t),
    n: a.n.clone().lerp(b.n, t).normalize(),
    uv: a.uv && b.uv ? a.uv.clone().lerp(b.uv, t) : null,
    c: a.c && b.c ? a.c.clone().lerp(b.c, t) : null,
  };
}

class SideBuilder {
  constructor() { this.byMat = new Map(); this.volume = 0; }
  tri(m, a, b, c) {
    if (!this.byMat.has(m)) this.byMat.set(m, []);
    this.byMat.get(m).push(a, b, c);
    this.volume += a.p.dot(new THREE.Vector3().crossVectors(b.p, c.p)) / 6;
  }
  get empty() { return this.byMat.size === 0; }
  build(hasUv, hasColor) {
    const pos = [], nor = [], uv = [], col = [];
    const groups = [];
    for (const [m, verts] of [...this.byMat.entries()].sort((x, y) => x[0] - y[0])) {
      groups.push({ start: pos.length / 3, count: verts.length, m });
      for (const v of verts) {
        pos.push(v.p.x, v.p.y, v.p.z);
        nor.push(v.n.x, v.n.y, v.n.z);
        if (hasUv) uv.push(v.uv ? v.uv.x : 0, v.uv ? v.uv.y : 0);
        if (hasColor) col.push(v.c ? v.c.r : 1, v.c ? v.c.g : 1, v.c ? v.c.b : 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    if (hasUv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (hasColor) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    for (const gr of groups) g.addGroup(gr.start, gr.count, gr.m);
    return g;
  }
}

/** 切り口の線（線分の集まり）を、つながっているものごとに分ける */
function loopsOf(segments) {
  const key = (p) => `${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)},${Math.round(p.z * 1e4)}`;
  const parent = new Map();
  const find = (k) => { while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
  const add = (k) => { if (!parent.has(k)) parent.set(k, k); };
  for (const [a, b] of segments) {
    const ka = key(a), kb = key(b);
    add(ka); add(kb);
    parent.set(find(ka), find(kb));
  }
  const groups = new Map();
  for (const s of segments) {
    const r = find(key(s[0]));
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(s);
  }
  return [...groups.values()];
}

/**
 * @param root 切る物（中の Mesh を全部切る。InstancedMesh・当たり判定の箱は除く）
 * @param plane ワールド座標の平面。normal の向きの側が sides[0]
 * @param capMaterial 切り口の質感
 * @returns {{ meshes: THREE.Mesh[], volumes: number[] } | null} 片側が空なら null
 */
export function sliceObject(root, plane, capMaterial) {
  root.updateMatrixWorld(true);
  const sides = [new SideBuilder(), new SideBuilder()];
  const mats = [];
  const segments = [];
  let hasUv = false, hasColor = false;
  const matIndex = (m) => { let i = mats.indexOf(m); if (i < 0) { mats.push(m); i = mats.length - 1; } return i; };
  const nm = new THREE.Matrix3();

  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.interactable || !o.visible) return;
    const geo = o.geometry;
    const P = geo.attributes.position, N = geo.attributes.normal, UV = geo.attributes.uv, C = geo.attributes.color;
    if (UV) hasUv = true;
    if (C) hasColor = true;
    nm.getNormalMatrix(o.matrixWorld);
    const vert = (i) => ({
      p: new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld),
      n: N ? new THREE.Vector3().fromBufferAttribute(N, i).applyMatrix3(nm).normalize() : new THREE.Vector3(0, 1, 0),
      uv: UV ? new THREE.Vector2().fromBufferAttribute(UV, i) : null,
      c: C ? new THREE.Color().fromBufferAttribute(C, i) : null,
    });
    const idx = geo.index;
    const count = idx ? idx.count : P.count;
    const groups = geo.groups.length ? geo.groups : [{ start: 0, count, materialIndex: 0 }];
    for (const gr of groups) {
      const mat = Array.isArray(o.material) ? o.material[gr.materialIndex] : o.material;
      const mi = matIndex(mat);
      for (let k = gr.start; k < Math.min(gr.start + gr.count, count); k += 3) {
        const v = [0, 1, 2].map((j) => vert(idx ? idx.getX(k + j) : k + j));
        const d = v.map((x) => plane.distanceToPoint(x.p));
        const pos = d.map((x) => x > EPS);
        if (pos[0] && pos[1] && pos[2]) { sides[0].tri(mi, ...v); continue; }
        if (!pos[0] && !pos[1] && !pos[2]) { sides[1].tri(mi, ...v); continue; }
        // 平面をまたぐ三角形：ひとつだけ反対側にある頂点を探して分ける
        const lone = pos[0] !== pos[1] && pos[0] !== pos[2] ? 0 : pos[1] !== pos[0] && pos[1] !== pos[2] ? 1 : 2;
        const a = v[lone], b = v[(lone + 1) % 3], c = v[(lone + 2) % 3];
        const da = d[lone], db = d[(lone + 1) % 3], dc = d[(lone + 2) % 3];
        const ab = lerpVert(a, b, da / (da - db));
        const ac = lerpVert(a, c, da / (da - dc));
        const loneSide = pos[lone] ? 0 : 1;
        sides[loneSide].tri(mi, a, ab, ac);
        sides[1 - loneSide].tri(mi, ab, b, c);
        sides[1 - loneSide].tri(mi, ab, c, ac);
        segments.push([ab.p, ac.p]);
      }
    }
  });
  if (sides[0].empty || sides[1].empty || !segments.length) return null;

  // 切り口をふさぐ
  const capIndex = matIndex(capMaterial);
  const n = plane.normal.clone();
  const t1 = new THREE.Vector3(1, 0, 0);
  if (Math.abs(n.dot(t1)) > 0.9) t1.set(0, 0, 1);
  const u = new THREE.Vector3().crossVectors(n, t1).normalize();
  const w = new THREE.Vector3().crossVectors(n, u).normalize();
  const capVert = (p, normal) => ({ p, n: normal, uv: new THREE.Vector2(p.dot(u) * 8, p.dot(w) * 8), c: null });
  for (const loop of loopsOf(segments)) {
    const c = new THREE.Vector3();
    for (const [a, b] of loop) c.add(a).add(b);
    c.multiplyScalar(1 / (loop.length * 2));
    for (const [side, normal] of [[0, n.clone().negate()], [1, n.clone()]]) {
      for (const [a, b] of loop) {
        let p = a, q = b;
        const f = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(p, c), new THREE.Vector3().subVectors(q, c));
        if (f.dot(normal) < 0) [p, q] = [q, p];
        sides[side].tri(capIndex, capVert(c.clone(), normal), capVert(p.clone(), normal), capVert(q.clone(), normal));
      }
    }
  }

  const meshes = sides.map((s) => {
    const m = new THREE.Mesh(s.build(hasUv, hasColor), mats);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  });
  return { meshes, volumes: sides.map((s) => Math.abs(s.volume)) };
}
