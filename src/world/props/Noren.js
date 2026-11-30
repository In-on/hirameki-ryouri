import * as THREE from 'three';

// ---------------------------------------------------------------------------
// 暖簾（のれん）：キッチンからダイニングへの通り道の上に掛ける、お店の入口のような布。
// 藍染めの布を4枚に割り、真ん中に白く「閃」の字を染め抜く（Canvas で作る。画像ファイルは使わない）。
// 通り抜けると布がふわっと揺れる。影は落とさない（影の更新を増やさないため）。
// ---------------------------------------------------------------------------

function norenTexture() {
  const W = 1024, H = 384;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  // 藍色の布（上から下へ少し濃く）
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#1f3550');
  grad.addColorStop(1, '#16273d');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  // 布の織り目（細い横糸・縦糸のむら）
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * W, y = Math.random() * H;
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    if (Math.random() < 0.5) g.fillRect(x, y, 6 + Math.random() * 10, 1);
    else g.fillRect(x, y, 1, 6 + Math.random() * 10);
  }
  // 上の縫い代（袋になっている所）
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(0, 0, W, 26);
  g.fillStyle = 'rgba(255,255,255,0.06)';
  g.fillRect(0, 26, W, 2);
  // 真ん中に白い丸と「閃」の字（染め抜き風に少しかすれさせる）
  const cx = W / 2, cy = H * 0.55, r = 118;
  g.strokeStyle = '#ece6d8';
  g.lineWidth = 10;
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#ece6d8';
  g.font = `bold 170px "Yu Mincho", "Hiragino Mincho ProN", "Noto Serif JP", "MS Mincho", serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('閃', cx, cy + 6);
  // 左右に小さく「料理」
  g.font = `bold 60px "Yu Mincho", "Hiragino Mincho ProN", "Noto Serif JP", serif`;
  g.fillText('料', W * 0.13, H * 0.5);
  g.fillText('理', W * 0.87, H * 0.5);
  // かすれ
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = `rgba(0,0,0,${Math.random() * 0.25})`;
    g.fillRect(Math.random() * W, Math.random() * H, 2, 2);
  }
  g.globalCompositeOperation = 'destination-over';
  g.fillStyle = '#1a2d45';
  g.fillRect(0, 0, W, H);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 暖簾を掛ける。(x, topY, z)＝竿の中心、width＝幅、length＝布の長さ。布は z 方向を向く。
 * @returns {{ update(dt:number, player:THREE.Vector3): void }}
 */
export function createNoren(scene, x, topY, z, width = 1.6, length = 0.55, strips = 4) {
  const group = new THREE.Group();
  group.position.set(x, topY, z);
  scene.add(group);
  const tex = norenTexture();
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  // 竿（濃い木）と、竿を支える金具
  const rodMat = new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 0.55 });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, width + 0.16, 12), rodMat);
  rod.rotation.z = Math.PI / 2;
  group.add(rod);
  const gap = 0.012;
  const sw = (width - gap * (strips - 1)) / strips;
  const panels = [];
  for (let i = 0; i < strips; i++) {
    // 少し波打たせた布（下へ行くほど揺れやすいよう、上辺を原点に）
    const geo = new THREE.PlaneGeometry(sw, length, 6, 8);
    geo.translate(0, -length / 2 - 0.012, 0);
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let k = 0; k < pos.count; k++) {
      const px = pos.getX(k);
      pos.setZ(k, Math.sin((px / sw) * Math.PI * 2 + i) * 0.006);
      // 1枚の絵を4枚に分けて貼る
      uv.setX(k, (i * (sw + gap) + (uv.getX(k) * sw)) / width);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = false;
    m.receiveShadow = true;
    const pivot = new THREE.Group();
    pivot.position.x = -width / 2 + sw / 2 + i * (sw + gap);
    pivot.add(m);
    group.add(pivot);
    panels.push({ pivot, angle: 0, vel: 0, phase: i * 1.3 });
  }
  const last = new THREE.Vector3();
  let t = 0;
  return {
    group,
    update(dt, player) {
      if (!dt) return;
      t += dt;
      const vz = (player.z - last.z) / dt;
      last.copy(player);
      const dz = player.z - z;
      for (const p of panels) {
        const px = x + p.pivot.position.x;
        // 通り抜ける人が布に当たると、進む向きに押される
        let push = 0;
        if (Math.abs(dz) < 0.35 && Math.abs(player.x - px) < sw * 0.5 + 0.25) push = THREE.MathUtils.clamp(-vz * 0.45, -0.9, 0.9);
        const breeze = Math.sin(t * 0.9 + p.phase) * 0.015;
        const target = push + breeze;
        // ばね：押されると揺れて、ゆっくり戻る
        p.vel += ((target - p.angle) * 30 - p.vel * 3.2) * dt;
        p.angle += p.vel * dt;
        p.pivot.rotation.x = p.angle;
      }
    },
  };
}
