import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Interactable, hitBox } from '../interaction/Interactable.js';
import { heatItem, cookState, applyCookLook, SIM_SPEED } from './Heating.js';
import { cookLoop } from '../audio/Sfx.js';

// ---------------------------------------------------------------------------
// 調理器具（第4段階）：フライパン・鍋。IH の上にのっていて、火力を変えて加熱する。
// 温度はすべてゲーム用の目安（推定値）。
// ---------------------------------------------------------------------------

export const HEAT_LEVELS = ['切', '弱', '中', '強'];
// 鍋肌がめざす温度（℃）と、そこへ近づく速さ（時定数：ゲーム内の秒）
const PAN_TARGET = [22, 150, 190, 240];
const DEEP_TARGET = [22, 150, 170, 185];
const WATER_TARGET = [22, 92, 100, 100];
const TAU = { pan: [90, 45, 40, 35], deepOil: [300, 260, 200, 160], water: [500, 600, 350, 220] };

const lathe = (pts, seg = 40) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

function panModel() {
  const g = new THREE.Group();
  const coat = new THREE.MeshStandardMaterial({ color: 0x2b2a2a, roughness: 0.42, metalness: 0.35 });
  const body = new THREE.Mesh(lathe([[0.0001, 0], [0.1, 0], [0.108, 0.003], [0.126, 0.042], [0.13, 0.047], [0.127, 0.048],
    [0.123, 0.044], [0.106, 0.008], [0.098, 0.0062], [0.0001, 0.0062]], 48), coat);
  g.add(body);
  const wood = new THREE.MeshStandardMaterial({ color: 0x3b2516, roughness: 0.5 });
  const handle = new THREE.Mesh(new RoundedBoxGeometry(0.19, 0.026, 0.032, 3, 0.011), wood);
  handle.position.set(0.23, 0.055, 0);
  handle.rotation.z = 0.16;
  g.add(handle);
  const steel = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.3, metalness: 1 });
  const bracket = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.018, 0.024, 2, 0.006), steel);
  bracket.position.set(0.145, 0.043, 0);
  bracket.rotation.z = 0.16;
  g.add(bracket);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

function potModel() {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0xc9cdd1, roughness: 0.22, metalness: 1 });
  const body = new THREE.Mesh(lathe([[0.0001, 0], [0.098, 0], [0.104, 0.004], [0.105, 0.128], [0.109, 0.132], [0.105, 0.134],
    [0.1, 0.131], [0.099, 0.009], [0.0001, 0.009]], 48), steel);
  body.material.side = THREE.DoubleSide;
  g.add(body);
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0045, 8, 20, Math.PI), steel);
    h.position.set(s * 0.112, 0.105, 0);
    h.rotation.set(Math.PI / 2, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2);
    g.add(h);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

/** 湯気・煙の粒 */
function makeParticles(count = 28) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
  const mat = new THREE.PointsMaterial({ size: 0.07, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, vertexColors: true, sizeAttenuation: true });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.userData.life = new Float32Array(count).fill(-1);
  pts.userData.vel = new Float32Array(count * 3);
  return pts;
}

class CookwareInteractable extends Interactable {
  constructor(cw) {
    const w = cw.kind === 'pan' ? 0.27 : 0.23;
    const h = cw.kind === 'pan' ? 0.06 : 0.14;
    super({ name: cw.name, verb: '調べる', hitMeshes: [hitBox(cw.object, w, h, w, 0, h / 2, 0)] });
    this.cw = cw;
    this.kind = 'cookware';
  }

  get prompt() { return `調べる（火加減：${HEAT_LEVELS[this.cw.heat]}）`; }

  interact(game) { game.cookwareUI.open(this.cw); }
}

export class Cookware {
  /**
   * @param kind 'pan' | 'pot'
   * @param burner ワールド座標（IH のガラス面）
   */
  constructor(game, kind, burner, yaw = 0) {
    this.game = game;
    this.kind = kind;
    this.name = kind === 'pan' ? 'フライパン' : '鍋';
    this.object = kind === 'pan' ? panModel() : potModel();
    this.object.position.copy(burner);
    this.object.rotation.y = yaw;
    game.scene.add(this.object);
    this.bottomY = kind === 'pan' ? 0.0065 : 0.0095;   // 食材を置く内側の底（ローカル）
    this.innerR = kind === 'pan' ? 0.1 : 0.095;
    this.heat = 0;
    this.temp = 22;
    this.liquid = null;      // 'oil'（油をひく）| 'deepOil'（揚げ油）| 'water'
    this.liquidMl = 0;
    this.items = [];
    this.time = 0;           // 火を付けてからのゲーム内の時間

    // 液体の表面
    const liq = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, roughness: 0.05, depthWrite: false }));
    liq.rotation.x = -Math.PI / 2;
    liq.visible = false;
    liq.renderOrder = 2;
    this.object.add(liq);
    this.liquidMesh = liq;

    // IH の光の輪（火力の目安。実際の IH は炎が出ないので、縁の光で表す）
    const ring = new THREE.Mesh(new THREE.TorusGeometry(this.kind === 'pan' ? 0.112 : 0.108, 0.0035, 6, 48),
      new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0 }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(burner).add(new THREE.Vector3(0, 0.001, 0));
    game.scene.add(ring);
    this.ring = ring;

    this.particles = makeParticles();
    game.scene.add(this.particles);
    this.sound = null;

    this.interactable = new CookwareInteractable(this);
    game.interaction.add(this.interactable);
  }

  get heatName() { return HEAT_LEVELS[this.heat]; }

  setHeat(level) {
    this.heat = level;
    if (level > 0 && !this.sound) this.sound = cookLoop(this.kind === 'pot' ? 'boil' : 'sizzle');
  }

  /** 油・水を入れる。type=null で捨てる */
  setLiquid(type) {
    this.liquid = type;
    this.liquidMl = type === 'oil' ? 15 : type === 'deepOil' ? 500 : type === 'water' ? 1500 : 0;
    const m = this.liquidMesh;
    m.visible = !!type;
    if (!type) return;
    const mat = m.material;
    if (type === 'water') { mat.color.setHex(0xa9c2c8); mat.opacity = 0.42; }
    else if (type === 'deepOil') { mat.color.setHex(0xc58d22); mat.opacity = 0.62; }
    else { mat.color.setHex(0xd9a531); mat.opacity = 0.28; }
    // 体積から液面の高さを出す（円柱として）
    const area = Math.PI * this.innerR * this.innerR;
    const h = type === 'oil' ? 0.0008 : (this.liquidMl * 1e-6) / area;
    m.position.y = this.bottomY + h;
    const r = this.kind === 'pan' ? Math.min(0.123, this.innerR + h * 0.45) : this.innerR + 0.003;
    m.scale.setScalar(r);
    // 冷たい液体を入れると温度が下がる
    this.temp = THREE.MathUtils.lerp(this.temp, 22, type === 'oil' ? 0.1 : 0.85);
  }

  /** 切った食材（まな板の上の並び）を、鍋の中に収まるよう山に寄せ集める */
  _gather(o) {
    if (!o.userData.cutModel || o.userData.gathered) return;
    o.userData.gathered = true;
    const R = this.innerR * 0.8;
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    const spot = (i, n) => {
      // ひまわりの種の並び方で円の中に均等に散らす（多いほど少し積み重なる）
      const a = i * 2.39996, r = R * Math.sqrt((i + 0.5) / n);
      return [Math.cos(a) * r, Math.sin(a) * r, Math.floor(i / 40) * 0.004];
    };
    for (const c of o.children) {
      if (c.isInstancedMesh) {
        for (let i = 0; i < c.count; i++) {
          c.getMatrixAt(i, m);
          m.decompose(p, q, s);
          const [x, z, lift] = spot(i, c.count);
          p.set(x, p.y * 0.4 + lift, z);
          q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 1.7));
          m.compose(p, q, s);
          c.setMatrixAt(i, m);
        }
        c.position.set(0, 0, 0);
        c.instanceMatrix.needsUpdate = true;
        c.computeBoundingBox();
        c.computeBoundingSphere();
      }
    }
    const meshes = o.children.filter((c) => c.isMesh && !c.isInstancedMesh && !c.userData.interactable);
    if (meshes.length > 1) meshes.forEach((c, i) => { const [x, z] = spot(i, meshes.length); c.position.set(x, 0, z); });
    else if (meshes.length === 1 && o.children.length > 1) meshes[0].visible = false; // みじん切りの下地の山は鍋では使わない
    const box = new THREE.Box3().setFromObject(o);
    o.userData.size = box.getSize(new THREE.Vector3());
  }

  /** 食材を入れる位置（底の上、他と重ならないよう少しずらす） */
  placeItem(item) {
    const o = item.object;
    o.rotation.set(0, 0, 0);
    o.position.set(0, 0, 0);
    o.updateMatrixWorld(true);
    this._gather(o);
    const size = o.userData.size;
    const r = Math.max(size.x, size.z) / 2;
    const maxR = Math.max(0, this.innerR - r * 0.7);
    let best = new THREE.Vector2(), bestScore = -1;
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * maxR;
      const p = new THREE.Vector2(Math.cos(a) * rr, Math.sin(a) * rr);
      let score = 1;
      for (const other of this.items) {
        const op = other.object.position;
        const d = Math.hypot(this.object.position.x + p.x - op.x, this.object.position.z + p.y - op.z);
        score = Math.min(score, d);
      }
      if (score > bestScore) { bestScore = score; best = p; }
    }
    o.position.set(this.object.position.x + best.x, this.object.position.y + this.bottomY - (o.userData.bottom || 0), this.object.position.z + best.y);
    // 冷たい食材を入れると鍋の温度が下がる（重さに応じて）
    const mass = this.liquid === 'water' ? 1500 : this.liquid === 'deepOil' ? 900 : 700;
    this.temp -= (this.temp - 20) * Math.min(0.5, item.weight / (mass + item.weight));
    this.items.push(item);
  }

  removeItem(item) {
    this.items = this.items.filter((i) => i !== item);
  }

  update(dt) {
    const dtSim = dt * SIM_SPEED;
    const L = this.liquid;
    const water = L === 'water';
    const target = (water ? WATER_TARGET : L === 'deepOil' ? DEEP_TARGET : PAN_TARGET)[this.heat];
    const tau = (water ? TAU.water : L === 'deepOil' ? TAU.deepOil : TAU.pan)[this.heat];
    this.temp += (target - this.temp) * (1 - Math.exp(-dtSim / tau));
    if (this.heat > 0) this.time += dtSim;
    const onHeat = this.heat > 0 || this.temp > 60;
    let maxBrown = 0;
    for (const item of this.items) {
      if (this.temp > 30 || item.cook) heatItem(item, this, dtSim);
      item.state = cookState(item, onHeat);
      applyCookLook(item);
      maxBrown = Math.max(maxBrown, item.cook?.brown ?? 0);
    }
    // IH の光
    this.ring.material.opacity = [0, 0.35, 0.6, 0.9][this.heat];
    // 湯気・煙
    const boiling = water && this.temp > 92;
    const steaming = this.items.length > 0 && this.temp > 105;
    const smoke = maxBrown > 0.9 || (!water && this.temp > 225 && (L === 'oil' || this.items.length === 0));
    const rate = smoke ? 14 : boiling ? 10 : steaming ? 6 : 0;
    this._particles(dt, rate, smoke ? [0.55, 0.55, 0.55] : [1, 1, 1]);
    if (boiling) this.liquidMesh.position.y += Math.sin(performance.now() * 0.02) * 0.00008;
    // 音：ジュー（フライパン）・グツグツ（鍋）
    if (this.sound) {
      const hasFood = this.items.length > 0;
      let lv = 0;
      if (this.kind === 'pan' || !water) lv = hasFood || L ? THREE.MathUtils.clamp((this.temp - 110) / 90, 0, 1) * (hasFood ? 1 : 0.35) : 0;
      if (water) lv = THREE.MathUtils.clamp((this.temp - 80) / 20, 0, 1) * 0.8;
      if (L === 'deepOil' && hasFood) lv = Math.max(lv, 0.9);
      this.sound.set(lv);
    }
  }

  _particles(dt, rate, rgb) {
    const p = this.particles;
    const pos = p.geometry.attributes.position, col = p.geometry.attributes.color;
    const life = p.userData.life, vel = p.userData.vel;
    const n = life.length;
    let spawn = Math.floor(rate * dt + Math.random()); // 1秒に rate 個くらい
    const c = this.object.position;
    for (let i = 0; i < n; i++) {
      if (life[i] < 0 && spawn >= 1) {
        spawn--;
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * this.innerR * 0.8;
        pos.setXYZ(i, c.x + Math.cos(a) * r, c.y + (this.kind === 'pot' ? 0.12 : 0.03), c.z + Math.sin(a) * r);
        vel[i * 3] = (Math.random() - 0.5) * 0.03; vel[i * 3 + 1] = 0.12 + Math.random() * 0.08; vel[i * 3 + 2] = (Math.random() - 0.5) * 0.03;
        life[i] = 0;
      }
      if (life[i] >= 0) {
        life[i] += dt / 2.2;
        if (life[i] >= 1) { life[i] = -1; col.setW(i, 0); continue; }
        pos.setXYZ(i, pos.getX(i) + vel[i * 3] * dt, pos.getY(i) + vel[i * 3 + 1] * dt, pos.getZ(i) + vel[i * 3 + 2] * dt);
        const a = Math.sin(life[i] * Math.PI) * (rgb[0] < 1 ? 0.3 : 0.18);
        col.setXYZW(i, rgb[0], rgb[1], rgb[2], a);
      } else col.setW(i, 0);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }
}

/** キッチンの IH にフライパンと鍋を置く */
export function createCookware(game) {
  const b = game.kitchen.burners;
  if (!b) return [];
  // コンロの向き（アイランドは逆向きなので、取っ手はワールドの -x 側へ）
  const pan = new Cookware(game, 'pan', b[3], Math.PI);
  const pot = new Cookware(game, 'pot', b[0], 0);
  return [pan, pot];
}
