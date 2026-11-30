import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../materials/noise.js';
import { CUT_PROFILES } from './CutProfiles.js';
import { FOOD_SCALE } from '../ingredients/IngredientModels.js';

// ---------------------------------------------------------------------------
// 切った後の食材の3Dモデル（第3段階）。
// ・切った1切れ1切れが別々の物体（Mesh、または InstancedMesh の1インスタンス）になる
// ・色は頂点カラー（皮・断面・層の模様）なので、テクスチャ無しで軽い
// ・原点は底面の中心（食材モデルと同じ約束）
// 枚数が多い切り方（輪切り・スライス・千切り・みじん切り）は InstancedMesh で1回の描画にまとめる。
// ---------------------------------------------------------------------------

const _ca = new THREE.Color();
const _cb = new THREE.Color();

/** 色指定（数値 / [色A, 色B, 混ぜ具合] / u を受け取る関数）→ Color（使い回しなのですぐ使うこと） */
function colorOf(spec, u = 0.5) {
  let s = typeof spec === 'function' ? spec(u) : spec;
  if (Array.isArray(s)) return _ca.setHex(s[0]).lerp(_cb.setHex(s[1]), s[2]);
  return _ca.setHex(s);
}

/** 頂点ごとに色を塗る。uFn(x,y,z) → 0..1（中心からの距離など） */
function paint(geo, spec, uFn = () => 0.5) {
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const c = colorOf(spec, uFn(pos.getX(i), pos.getY(i), pos.getZ(i)));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/** 結合できるよう属性をそろえる（インデックス無し・UV無し） */
function clean(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g;
}

const radial = (x, y, z) => Math.hypot(x, z);

/**
 * 単位の円盤（半径1・厚さ1・底が y=0）。hollow>0 で中が空いたリング、half で半月。
 * 側面＝皮、上下の面＝断面（中心からの距離で層の模様）。
 */
function unitDisc(prof, { hollow = 0, half = false, seg = 22 } = {}) {
  const theta = half ? Math.PI : Math.PI * 2;
  const parts = [];
  const side = new THREE.CylinderGeometry(1, 1, 1, seg, 1, true, half ? Math.PI / 2 : 0, theta);
  side.translate(0, 0.5, 0);
  parts.push(paint(side, prof.skin));
  if (hollow > 0) {
    const inner = new THREE.CylinderGeometry(hollow, hollow, 1, seg, 1, true, half ? Math.PI / 2 : 0, theta);
    inner.translate(0, 0.5, 0);
    parts.push(paint(inner, prof.flesh, () => hollow));
  }
  const top = new THREE.RingGeometry(hollow, 1, seg, 14, 0, theta);
  top.rotateX(-Math.PI / 2);
  top.translate(0, 1, 0);
  parts.push(paint(top, prof.flesh, radial));
  const bottom = new THREE.RingGeometry(hollow, 1, seg, 4, half ? Math.PI : 0, theta);
  bottom.rotateX(Math.PI / 2);
  parts.push(paint(bottom, prof.flesh, radial));
  if (half) {
    const face = new THREE.PlaneGeometry(2, 1, 6, 1);
    face.translate(0, 0.5, 0);
    parts.push(paint(face, prof.flesh, (x) => Math.abs(x)));
  }
  const g = mergeGeometries(parts.map(clean), false);
  g.computeBoundingSphere();
  return g;
}

/** 位置から決まる乱数（同じ位置の頂点は同じだけ動くので、角が割れない） */
function hash3(x, y, z, k) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + k * 19.19) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * でこぼこした塊（一口大・乱切り）。BoxGeometry の面ごとに皮/断面を塗り分ける。
 * skinGroups：皮にする面（0:+x 1:-x 2:+y 3:-y 4:+z 5:-z）
 */
function chunkGeo(prof, sx, sy, sz, seed, skinGroups, irregular = 0.15, shear = 0) {
  const g = new THREE.BoxGeometry(sx, sy, sz, 2, 2, 2);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (const grp of g.groups) {
    const skin = skinGroups.includes(grp.materialIndex);
    for (let k = grp.start; k < grp.start + grp.count; k++) {
      const vi = g.index.getX(k);
      const c = colorOf(skin ? prof.skin : prof.flesh, 0.45);
      col[vi * 3] = c.r; col[vi * 3 + 1] = c.g; col[vi * 3 + 2] = c.b;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const kx = (hash3(x, y, z, seed) - 0.5) * irregular;
    const ky = (hash3(x, y, z, seed + 7) - 0.5) * irregular;
    const kz = (hash3(x, y, z, seed + 13) - 0.5) * irregular;
    pos.setXYZ(i, x + kx * sx + y * shear, y + ky * sy, z + kz * sz);
  }
  const out = clean(g);
  out.computeVertexNormals();
  out.computeBoundingBox();
  out.translate(0, -out.boundingBox.min.y, 0);
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/** 箱（千切りの棒・みじん切りの粒・薄切り）。skinGroups で一部の面を皮の色に */
function boxGeo(prof, sx, sy, sz, skinGroups = [], bend = 0) {
  const g = new THREE.BoxGeometry(sx, sy, sz, bend ? 4 : 1, 1, 1);
  if (bend) {
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) / (sx / 2);
      pos.setY(i, pos.getY(i) + (1 - x * x) * bend);
    }
  }
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (const grp of g.groups) {
    const skin = skinGroups.includes(grp.materialIndex);
    for (let k = grp.start; k < grp.start + grp.count; k++) {
      const vi = g.index.getX(k);
      const c = colorOf(skin ? prof.skin : prof.flesh, 0.5);
      col[vi * 3] = c.r; col[vi * 3 + 1] = c.g; col[vi * 3 + 2] = c.b;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const out = clean(g);
  out.computeVertexNormals();
  out.translate(0, sy / 2, 0);
  return out;
}

const matCache = new Map();
function pieceMat(prof, id) {
  if (!matCache.has(id)) {
    matCache.set(id, new THREE.MeshStandardMaterial({
      // 頂点カラーは「素材の色」。白っぽい食材が照明で白飛びしないよう全体を少し抑える
      color: 0xd0d0d0, vertexColors: true, roughness: prof.rough ?? 0.5, metalness: 0, side: THREE.DoubleSide,
    }));
  }
  return matCache.get(id);
}

function shadowed(m) { m.castShadow = true; m.receiveShadow = true; return m; }

// ---------------------------------------------------------------------------
// 並べ方
// ---------------------------------------------------------------------------

/**
 * 輪切り・スライスを「切った順に少しずつ重ねて」並べる（まな板の上で倒れたような見た目）。
 * pieces: { rx, rz, t }（rx, rz = 横・奥行きの半径、t = 厚さ）
 */
function shingleLayout(pieces, { tilt = 0.3, rowMax = 0.34 } = {}) {
  const out = [];
  let x = 0, z = 0, rowDepth = 0, row = 0;
  for (const p of pieces) {
    const w = p.rx * 2;
    if (x > 0 && x + w > rowMax) {
      z += rowDepth * 1.02;
      x = 0; rowDepth = 0; row++;
    }
    const lift = Math.sin(tilt) * p.rx + 0.0004;
    out.push({ x: x + p.rx, y: lift, z: z + p.rz, row });
    x += Math.max(w * 0.42, p.t * 1.6);
    rowDepth = Math.max(rowDepth, p.rz * 2);
  }
  // 中心をそろえる
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  out.forEach((o, i) => {
    x0 = Math.min(x0, o.x - pieces[i].rx); x1 = Math.max(x1, o.x + pieces[i].rx);
    z0 = Math.min(z0, o.z - pieces[i].rz); z1 = Math.max(z1, o.z + pieces[i].rz);
  });
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  for (const o of out) { o.x -= cx; o.z -= cz; }
  return out;
}

/** こんもりした山（千切り・みじん切り）：中心ほど高い放物面 */
function moundPoint(R, H, r) {
  const rr = R * Math.sqrt(r()) * 0.97;
  const a = r() * Math.PI * 2;
  const h = H * (1 - (rr * rr) / (R * R));
  return { x: Math.cos(a) * rr, z: Math.sin(a) * rr, y: Math.max(0, h * (0.82 + 0.18 * r())) };
}

function moundMesh(prof, id, R, H) {
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const rr = R * (i / 8);
    pts.push(new THREE.Vector2(Math.max(rr, 0.0001), H * (1 - (i / 8) ** 2)));
  }
  const g = paint(new THREE.LatheGeometry(pts, 18), prof.flesh, () => 0.55);
  const col = g.attributes.color;
  for (let i = 0; i < col.count; i++) col.setXYZ(i, col.getX(i) * 0.86, col.getY(i) * 0.86, col.getZ(i) * 0.86);
  return shadowed(new THREE.Mesh(g, pieceMat(prof, id)));
}

/** 色のばらつき（インスタンスごとに少し明るさを変える／皮の色を混ぜる） */
function instanceTint(prof, r, skinChance = 0) {
  const k = 0.9 + r() * 0.16;
  const c = new THREE.Color(k, k, k);
  if (skinChance && r() < skinChance) {
    const skin = new THREE.Color(prof.skin), flesh = new THREE.Color(colorOf(prof.flesh, 0.5).getHex());
    c.setRGB(k * skin.r / Math.max(flesh.r, 0.05), k * skin.g / Math.max(flesh.g, 0.05), k * skin.b / Math.max(flesh.b, 0.05));
  }
  return c;
}

// ---------------------------------------------------------------------------
// 切り方ごとの組み立て
// ---------------------------------------------------------------------------

/** 輪切り・スライスに使う「軸方向の断面の半径」の列 */
function sections(prof, t, maxCount) {
  const units = prof.units || 1;
  const L = prof.len;
  let perUnit = Math.max(1, Math.floor(L / t));
  if (perUnit * units > maxCount) perUnit = Math.max(1, Math.floor(maxCount / units));
  const tt = L / perUnit;
  const out = [];
  for (let u = 0; u < units; u++) {
    for (let i = 0; i < perUnit; i++) {
      const s = (i + 0.5) / perUnit; // 0..1
      let r;
      if (prof.kind === 'round' || prof.kind === 'small') {
        const c = s * 2 - 1;
        r = prof.r * Math.sqrt(Math.max(0.08, 1 - c * c));
      } else {
        r = prof.r * (1 - (prof.taper || 0) * s);
        if (s < 0.06 || s > 0.94) r *= 0.85; // 端は少し細い
      }
      out.push(r);
    }
  }
  return { radii: out, t: tt };
}

/** 輪切り・スライス（InstancedMesh） */
function buildDiscs(prof, id, cutId, weight, r) {
  const ring = cutId === 'ring';
  const kind = prof.kind;
  const t0 = ring ? (prof.ringT || (kind === 'hollow' ? 0.01 : kind === 'round' ? 0.008 : 0.007)) : 0.003;
  const half = !ring && !!prof.halfSlice; // 玉ねぎのスライスは半月の薄切り
  const oval = !ring && kind === 'long' ? 1.45 : 1; // 細長い物のスライスは斜め切り
  const maxCount = ring ? 18 : half ? 16 : 36;
  const units = prof.units || 1;
  const estCount = Math.max(1, Math.floor(prof.len / t0)) * units * (half ? 2 : 1);
  const { radii, t } = sections(prof, t0, maxCount);
  const list = [];
  for (const rad of radii) {
    for (let k = 0; k < (half ? 2 : 1); k++) list.push({ rx: rad * oval, rz: rad * (half ? 0.5 : 1), r: rad, t: t * 0.92 });
  }
  const geo = unitDisc(prof, { hollow: kind === 'hollow' ? prof.hollow : 0, half });
  const mesh = shadowed(new THREE.InstancedMesh(geo, pieceMat(prof, id), list.length));
  const tilt = ring ? 0.32 : 0.22;
  const lay = shingleLayout(list, { tilt });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const weights = [];
  let wsum = 0;
  list.forEach((pc, i) => { wsum += pc.r * pc.r * (half ? 0.5 : 1); });
  list.forEach((pc, i) => {
    const L = lay[i];
    // 半月は弦を手前に（z を半径分ずらす）
    e.set(0, (r() - 0.5) * 0.08, tilt);
    q.setFromEuler(e);
    p.set(L.x, L.y, L.z + (half ? pc.rz : 0));
    s.set(pc.r * oval, pc.t, pc.r);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, instanceTint(prof, r));
    weights.push((weight * pc.r * pc.r * (half ? 0.5 : 1)) / wsum);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  return { meshes: [mesh], weights, estCount: Math.max(estCount, list.length) };
}

/** 肉・魚・パンなどの薄切り（InstancedMesh の板を重ねて並べる） */
function buildSlabSlices(prof, id, weight, r) {
  const [L, H, D] = prof.dims;
  const t0 = prof.sliceT || 0.005;
  const estCount = Math.max(1, Math.floor(L / t0));
  const n = Math.min(estCount, 24);
  const t = L / n;
  // 断面（H × D）を下にして寝かせる
  const skin = id === 'bread' || id === 'cheese' ? [0, 1, 4, 5] : prof.skinFace ? [4] : [];
  const geo = boxGeo(prof, 1, 1, 1, skin);
  const mesh = shadowed(new THREE.InstancedMesh(geo, pieceMat(prof, id), n));
  const list = [];
  for (let i = 0; i < n; i++) list.push({ rx: H / 2, rz: D / 2, t });
  const tilt = 0.18;
  const lay = shingleLayout(list, { tilt, rowMax: 0.3 });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < n; i++) {
    e.set(0, (r() - 0.5) * 0.06, tilt);
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(lay[i].x, lay[i].y, lay[i].z), q, new THREE.Vector3(H, t * 0.95, D));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, instanceTint(prof, r));
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  return { meshes: [mesh], weights: Array(n).fill(weight / n), estCount };
}

/** 千切り・みじん切り・（葉物の）ざく切り：小さな切れ端の山 */
function buildHeap(prof, id, cutId, weight, r) {
  const kind = prof.kind;
  const leaf = kind === 'leaf';
  const meat = kind === 'slab';
  let sx, sy, sz, cap, bulk, bend = 0, skinChance = 0;
  if (cutId === 'julienne') {
    if (leaf) { sx = 0.06; sy = 0.0012; sz = 0.003; bend = 0.003; skinChance = 0.25; }
    else if (meat) { sx = 0.05; sy = 0.005; sz = 0.005; }
    else { sx = Math.min(0.05, prof.len * 0.9); sy = 0.003; sz = 0.003; skinChance = kind === 'hollow' ? 0 : 0.12; }
    cap = 420; bulk = leaf ? 3.5 : 1.6;
  } else if (cutId === 'mince') {
    if (leaf) { sx = 0.007; sy = 0.0012; sz = 0.006; skinChance = 0.25; }
    else { const c = meat ? 0.0045 : 0.0036; sx = c; sy = c * 0.8; sz = c; skinChance = 0.08; }
    cap = 900; bulk = leaf ? 3 : 1.3;
  } else { // 葉物の一口大（ざく切り）
    sx = 0.042; sy = 0.0016; sz = 0.036; bend = 0.004; skinChance = 0.45;
    cap = 140; bulk = 5;
  }
  const pieceVol = sx * sy * sz;
  const estCount = Math.max(1, Math.round((weight * 1e-6) / pieceVol));
  const n = Math.min(estCount, cap);
  const V = weight * 1e-6 * bulk;
  // 放物面の山：体積 = π R² H / 2、高さ H = 0.65R
  const R = Math.cbrt(V / (0.325 * Math.PI));
  const H = R * (leaf ? 0.45 : 0.65);
  const meshes = [];
  // 下地の山（見えている粒の下を埋める）。少ない時は不要
  if (n >= 60 && !leaf) meshes.push(moundMesh(prof, id, R * 0.9, H * 0.86));
  const geo = boxGeo(prof, sx, sy, sz, [], bend);
  const mesh = shadowed(new THREE.InstancedMesh(geo, pieceMat(prof, id), n));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < n; i++) {
    const pt = moundPoint(R, H, r);
    const flatish = cutId !== 'mince' || leaf;
    e.set((r() - 0.5) * (flatish ? 0.5 : 3), r() * Math.PI * 2, (r() - 0.5) * (flatish ? 0.5 : 3));
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(pt.x, pt.y, pt.z), q, one);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, instanceTint(prof, r, skinChance));
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  meshes.push(mesh);
  return { meshes, weights: Array(n).fill(weight / n), estCount };
}

/** 一口大・乱切り：1切れずつ別の Mesh */
function buildChunks(prof, id, cutId, weight, r) {
  const kind = prof.kind;
  const rangiri = cutId === 'rangiri';
  let n;
  if (kind === 'small') n = (prof.units || 1) * 2;
  else n = Math.round(weight / (rangiri ? 10 : kind === 'slab' ? 22 : 14));
  n = THREE.MathUtils.clamp(n, 2, 16);
  const vol = (weight / n) * 1e-6;
  const meshes = [];
  const sizes = [];
  for (let i = 0; i < n; i++) {
    const v = vol * (0.8 + r() * 0.4);
    let sx, sy, sz, skin;
    if (kind === 'hollow') {
      sy = 0.005; sx = sz = Math.sqrt(v / sy); skin = [2];
    } else if (kind === 'slab') {
      sy = Math.min(Math.cbrt(v), prof.dims[1]); sx = sz = Math.sqrt(v / sy);
      skin = prof.skinFace === 'top' ? [2] : prof.skinFace === 'bottom' ? [3] : prof.skinFace === 'side' ? [r() < 0.5 ? 4 : 0] : [];
    } else {
      const c = Math.cbrt(v);
      if (rangiri) { sx = c * 1.45; sy = c * 0.78; sz = c * 0.9; skin = [2, 4]; }
      else { sx = c * 1.08; sy = c * 0.88; sz = c * 1.05; skin = [2]; }
      if (id === 'onion' || id === 'potato') skin = []; // 皮をむいた後
    }
    const geo = chunkGeo(prof, sx, sy, sz, i * 31 + 7, skin, rangiri ? 0.3 : 0.14, rangiri ? (r() - 0.5) * 0.6 : 0);
    const mesh = shadowed(new THREE.Mesh(geo, pieceMat(prof, id)));
    meshes.push(mesh);
    sizes.push(Math.max(sx, sz));
  }
  // 格子状に並べる（少しずらして自然に）
  const cols = Math.ceil(Math.sqrt(n * 1.3));
  const cell = Math.max(...sizes) * 1.3;
  const rows = Math.ceil(n / cols);
  meshes.forEach((mesh, i) => {
    const cx = (i % cols) - (cols - 1) / 2, cz = Math.floor(i / cols) - (rows - 1) / 2;
    mesh.position.set(cx * cell + (r() - 0.5) * cell * 0.25, 0, cz * cell + (r() - 0.5) * cell * 0.25);
    mesh.rotation.y = r() * Math.PI * 2;
  });
  return { meshes, weights: Array(n).fill(weight / n), estCount: n };
}

/**
 * 切った後のモデルを作る。
 * @returns {{ object: THREE.Group, pieceCount: number, estCount: number, weights: number[] }}
 */
export function buildCutModel(ingredientId, cutId, weight, seed = 1) {
  const prof = CUT_PROFILES[ingredientId];
  const r = rng(seed);
  let res;
  if (cutId === 'ring' || (cutId === 'slice' && prof.kind !== 'slab')) res = buildDiscs(prof, ingredientId, cutId, weight, r);
  else if (cutId === 'slice') res = buildSlabSlices(prof, ingredientId, weight, r);
  else if (cutId === 'julienne' || cutId === 'mince' || (cutId === 'bite' && prof.kind === 'leaf')) res = buildHeap(prof, ingredientId, cutId, weight, r);
  else res = buildChunks(prof, ingredientId, cutId, weight, r);

  const g = new THREE.Group();
  g.name = `cut:${ingredientId}:${cutId}`;
  // 切れは実物の大きさで作り、まとめて FOOD_SCALE 倍で表示する
  const inner = new THREE.Group();
  for (const m of res.meshes) inner.add(m);
  let box = new THREE.Box3().setFromObject(inner);
  const center = box.getCenter(new THREE.Vector3());
  for (const m of res.meshes) { m.position.x -= center.x; m.position.z -= center.z; }
  inner.scale.setScalar(FOOD_SCALE);
  g.add(inner);
  g.userData.inner = inner;
  g.userData.scale = FOOD_SCALE;
  box = new THREE.Box3().setFromObject(g);
  g.userData.size = box.getSize(new THREE.Vector3());
  g.userData.bottom = 0;
  g.userData.ingredientId = ingredientId;
  g.userData.cutModel = true;
  const pieceCount = res.weights.length;
  return { object: g, pieceCount, estCount: res.estCount, weights: res.weights };
}
