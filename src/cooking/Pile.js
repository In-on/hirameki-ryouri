import * as THREE from 'three';

// ---------------------------------------------------------------------------
// 切った具（1切れ＝InstancedMesh の1つ、または1つの Mesh）を「こんもりした山」に並べ直す。
// フライパンの中・お皿の上の両方で使う。位置はワールド座標で決めるので、
// 食材やお皿がどんな大きさ・向きでも同じように使える。
// ---------------------------------------------------------------------------

const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4();
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const _ws = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** 食材の「切れ」を集める。切れが無い（丸ごと）なら空 */
export function piecesOf(item) {
  const o = item.object;
  const holder = o.userData.inner || o;
  const list = [];
  const meshes = [];
  o.traverse((c) => {
    if (c.isInstancedMesh) { if (item.cut) for (let i = 0; i < c.count; i++) list.push({ mesh: c, id: i }); }
    else if (c.isMesh && !c.userData.interactable && c.visible) meshes.push(c);
  });
  // 1切れ＝1 Mesh（一口大・乱切り・包丁で切った物）。みじん切りの下地の山などは除く
  if (item.cut && meshes.length > 1) for (const m of meshes) if (m.parent === holder || m.parent === o) list.push({ mesh: m });
  return list;
}

/** 1切れのおおよその半径（ワールド） */
function pieceRadius(pc) {
  const g = pc.mesh.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  pc.mesh.getWorldScale(_ws);
  let s = (_ws.x + _ws.y + _ws.z) / 3;
  if (pc.id != null) { pc.mesh.getMatrixAt(pc.id, _m); _m.decompose(_p, _q, _s); s *= (_s.x + _s.y + _s.z) / 3; }
  return g.boundingSphere.radius * s;
}

/**
 * 切れを、frame（お皿・鍋）のローカル座標で center のまわり半径 radius 以内に、低い山の形に並べる。
 * baseY＝置く面の高さ（frame のローカル）。frame が傾いていても（手に持っている時など）正しく並ぶ。
 * seed を変えると並びが変わる
 * @returns 並べた切れの数（丸ごとの食材なら 0）
 */
export function pileItem(item, frame, center, radius, baseY, { seed = 0, maxHeight = Infinity } = {}) {
  const pieces = piecesOf(item);
  if (pieces.length < 2) return 0;
  frame.updateMatrixWorld(true);
  item.object.updateMatrixWorld(true);
  const fs = frame.getWorldScale(new THREE.Vector3()).x || 1;
  const n = pieces.length;
  // 1切れの大きさの中央値（frame の単位）
  const sample = pieces.filter((_, i) => i % Math.max(1, Math.floor(n / 24)) === 0).map((pc) => pieceRadius(pc) / fs).sort((a, b) => a - b);
  const pr = Math.max(0.001, sample[Math.floor(sample.length / 2)] || 0.01);
  // 必要な広さ：1切れの面積×数。入りきらなければ少し高く積む（それでも低めの山にする）
  const need = Math.sqrt(n) * pr * 1.05;
  const R = Math.min(radius, need);
  const over = Math.max(1, (need / radius) ** 2);
  const H = Math.min(maxHeight, R * 0.45, pr * 1.4 * Math.min(3.5, over));
  const rnd = (i) => { const x = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453; return x - Math.floor(x); };
  const local = new THREE.Vector3(), world = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0).transformDirection(frame.matrixWorld);
  pieces.forEach((pc, i) => {
    const a = i * 2.39996 + seed * 1.7, t = Math.sqrt((i + 0.5) / n);
    const jitter = pr * 0.5;
    local.set(
      center.x + Math.cos(a) * t * R + (rnd(i) - 0.5) * jitter,
      baseY + pr * 0.55 + H * (1 - t * t) * (0.75 + rnd(i + 7) * 0.5),
      center.z + Math.sin(a) * t * R + (rnd(i + 3) - 0.5) * jitter,
    );
    world.copy(local).applyMatrix4(frame.matrixWorld);
    if (pc.id != null) {
      const mesh = pc.mesh;
      mesh.getMatrixAt(pc.id, _m);
      _m.decompose(_p, _q, _s);
      _inv.copy(mesh.matrixWorld).invert();
      _p.copy(world).applyMatrix4(_inv);
      const axis = up.clone().transformDirection(_inv);
      _q.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, rnd(i + 11) * Math.PI * 2));
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(pc.id, _m);
    } else {
      const m = pc.mesh;
      m.parent.updateMatrixWorld(true);
      m.position.copy(m.parent.worldToLocal(world.clone()));
      m.rotation.y = rnd(i + 11) * Math.PI * 2;
    }
  });
  const touched = new Set(pieces.filter((p) => p.id != null).map((p) => p.mesh));
  for (const m of touched) { m.instanceMatrix.needsUpdate = true; m.computeBoundingBox?.(); m.computeBoundingSphere(); }
  return n;
}
