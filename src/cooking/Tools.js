import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Interactable, hitBox } from '../interaction/Interactable.js';

// ---------------------------------------------------------------------------
// 調理道具（第3段階）：まな板・包丁
// ---------------------------------------------------------------------------

/** ひのきのまな板の木目（キャンバスで生成） */
function boardTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e9d4ad';
  ctx.fillRect(0, 0, c.width, c.height);
  // 柾目（まっすぐな細い木目）
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < c.height; y += 2 + rand() * 5) {
    ctx.strokeStyle = `rgba(${170 + rand() * 30},${130 + rand() * 25},${80 + rand() * 20},${0.12 + rand() * 0.22})`;
    ctx.lineWidth = 0.6 + rand() * 1.6;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= c.width; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.01 + y) * 1.2);
    ctx.stroke();
  }
  // 包丁の細かい傷・使い込んだ色むら
  for (let i = 0; i < 260; i++) {
    ctx.strokeStyle = `rgba(120,90,60,${0.04 + rand() * 0.06})`;
    ctx.lineWidth = 0.5;
    const x = 80 + rand() * 350, y = 40 + rand() * 180, a = (rand() - 0.5) * 0.6;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 30, y + Math.sin(a) * 30 + 10); ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export const BOARD = { w: 1.0, d: 0.62, h: 0.03 }; // 食材を大きく表示するので、まな板も約2倍

/**
 * まな板を作業台の上に置く（ワールド座標の中心 x, z と、作業台の高さ y）。
 * 置ける面「まな板」を surfaces に追加する。
 */
export function buildCuttingBoard(root, surfaces, x, y, z) {
  const geo = new RoundedBoxGeometry(BOARD.w, BOARD.h, BOARD.d, 3, 0.005);
  const mat = new THREE.MeshStandardMaterial({ color: 0xb9a88e, map: boardTexture(), roughness: 0.78 });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y + BOARD.h / 2, z);
  m.castShadow = true;
  m.receiveShadow = true;
  m.name = 'CuttingBoard';
  root.add(m);
  const top = y + BOARD.h;
  const surface = {
    name: 'まな板', board: true, y: top,
    x0: x - BOARD.w / 2 + 0.01, x1: x + BOARD.w / 2 - 0.01, z0: z - BOARD.d / 2 + 0.01, z1: z + BOARD.d / 2 - 0.01,
  };
  surfaces.push(surface);
  return { mesh: m, surface };
}

/** 牛刀（刃渡り 21cm）。刃は +x 方向、刃先が y=0、背が上。 */
function knifeModel() {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0xcfd4d8, metalness: 1, roughness: 0.26 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xeef1f3, metalness: 1, roughness: 0.12 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x2b1a12, roughness: 0.42 });
  const bolsterMat = new THREE.MeshStandardMaterial({ color: 0xb9bec2, metalness: 1, roughness: 0.3 });

  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(0.14, 0);
  s.quadraticCurveTo(0.195, 0.002, 0.212, 0.018);
  s.quadraticCurveTo(0.19, 0.036, 0.14, 0.044);
  s.lineTo(0, 0.046);
  s.closePath();
  const blade = new THREE.ExtrudeGeometry(s, { depth: 0.0018, bevelEnabled: false, curveSegments: 10 });
  blade.translate(0, 0, -0.0009);
  g.add(new THREE.Mesh(blade, steel));
  // 刃先の研いだ部分（少し明るく光る帯）
  const e = new THREE.Shape();
  e.moveTo(0, 0); e.lineTo(0.14, 0); e.quadraticCurveTo(0.195, 0.002, 0.212, 0.018);
  e.lineTo(0.2, 0.017); e.quadraticCurveTo(0.188, 0.008, 0.14, 0.006); e.lineTo(0, 0.006); e.closePath();
  const edge = new THREE.ExtrudeGeometry(e, { depth: 0.0021, bevelEnabled: false, curveSegments: 8 });
  edge.translate(0, 0, -0.00105);
  g.add(new THREE.Mesh(edge, edgeMat));
  // 口金・柄・目釘
  const bolster = new THREE.Mesh(new RoundedBoxGeometry(0.012, 0.03, 0.013, 2, 0.004), bolsterMat);
  bolster.position.set(-0.005, 0.033, 0);
  g.add(bolster);
  const handle = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.024, 0.016, 3, 0.007), wood);
  handle.position.set(-0.07, 0.034, 0);
  g.add(handle);
  const rivetGeo = new THREE.CylinderGeometry(0.0026, 0.0026, 0.0166, 10);
  rivetGeo.rotateX(Math.PI / 2);
  for (const x of [-0.045, -0.095]) {
    const rv = new THREE.Mesh(rivetGeo, bolsterMat);
    rv.position.set(x, 0.034, 0);
    g.add(rv);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/** 置いてある包丁を「持つ」ための対象 */
class KnifeInteractable extends Interactable {
  constructor(knife, system) {
    const k = KNIFE_SCALE;
    const hit = hitBox(knife.object, 0.36 * k, 0.05 * k, 0.09 * k, 0.04 * k, 0.012 * k, -0.024 * k);
    super({ name: '包丁', verb: '持つ', hitMeshes: [hit] });
    this.kind = 'tool';
    this.knife = knife;
    this.system = system;
  }

  interact() { this.system.pickUpTool(this.knife); }
}

/** 包丁の表示倍率（食材を2倍で表示するのに合わせて大きくする） */
export const KNIFE_SCALE = 2;

/**
 * 包丁。object（外側：位置・向き）の中に model（寝かせる／立てる）が入っている。
 */
export class Knife {
  constructor() {
    this.name = '包丁';
    this.object = new THREE.Group();
    this.object.name = 'Knife';
    this.model = knifeModel();
    this.model.scale.setScalar(KNIFE_SCALE);
    this.object.add(this.model);
    // 置いた時の寸法（置き場所の計算に使う）
    this.object.userData.size = new THREE.Vector3(0.34, 0.016, 0.05).multiplyScalar(KNIFE_SCALE);
    this.object.userData.bottom = 0;
    this.interactable = null;
    this.layFlat();
  }

  /** 作業台の上に寝かせた姿勢（刃の面が下） */
  layFlat() {
    this.model.rotation.set(-Math.PI / 2, 0, 0);
    this.model.position.set(0, 0.008 * KNIFE_SCALE, 0);
  }

  /** 手に持った姿勢（刃先が下、刃が前） */
  holdPose() {
    this.model.rotation.set(0, 0, 0);
    this.model.position.set(0.02 * KNIFE_SCALE, -0.034 * KNIFE_SCALE, 0);
  }

  createInteractable(system) {
    this.interactable = new KnifeInteractable(this, system);
    return this.interactable;
  }
}
