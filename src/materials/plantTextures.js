import * as THREE from 'three';

// ---------------------------------------------------------------------------
// 観葉植物の葉の質感（Canvas で作る）。
//  ・fig：カシワバゴム（フィカス・リラータ）。バイオリン形の大きな葉、太い主脈と側脈、つや
//  ・monstera：モンステラ。ハート形の大きな葉に、縁からの切れ込みと主脈沿いの穴
// 色（透明＝葉の形）と、葉脈のくぼみ（バンプ）を作る。
// ---------------------------------------------------------------------------

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

/** 葉の輪郭（u: -1..1 の幅, t: 0..1 の付け根→先端）を描く */
function leafPath(g, W, H, widthAt) {
  g.beginPath();
  const N = 60;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const x = W / 2 + widthAt(t) * W * 0.5;
    const y = H - t * H;
    if (i === 0) g.moveTo(W / 2, H); else g.lineTo(x, y);
  }
  for (let i = N; i >= 0; i--) {
    const t = i / N;
    g.lineTo(W / 2 - widthAt(t) * W * 0.5, H - t * H);
  }
  g.closePath();
}

export const figWidth = (t) => {
  // バイオリン形：付け根は細く、先の方が広く、先端は丸い
  const base = Math.sin(Math.min(1, t * 1.05) * Math.PI) ** 0.55;
  const waist = 1 - 0.13 * Math.exp(-((t - 0.42) ** 2) / 0.01);
  const wide = 0.72 + 0.28 * t;
  return Math.max(0, base * waist * wide * 0.96);
};
export const monsteraWidth = (t) => {
  // ハート形：付け根の左右がふくらみ、先がとがる
  if (t < 0.08) return 0.75 + t * 2;
  return Math.max(0, Math.sin(Math.min(1, (t - 0.0) * 1.0) * Math.PI * 0.98) ** 0.6 * (1 - t * 0.12));
};

function speckle(g, W, H, n, color) {
  g.fillStyle = color;
  for (let i = 0; i < n; i++) g.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 2, 1 + Math.random() * 2);
}

/** @returns {{ map, bump }} */
export function plantLeafTextures(kind = 'fig', size = 256) {
  const W = size, H = size * 2;
  const widthAt = kind === 'fig' ? figWidth : monsteraWidth;
  // ---- 色（＋アルファで葉の形） ----
  const [c, g] = canvas(W, H);
  g.save();
  leafPath(g, W, H, widthAt);
  g.clip();
  const grad = g.createLinearGradient(0, H, 0, 0);
  if (kind === 'fig') { grad.addColorStop(0, '#3e6a24'); grad.addColorStop(0.6, '#33601f'); grad.addColorStop(1, '#2b5419'); }
  else { grad.addColorStop(0, '#2f5d22'); grad.addColorStop(1, '#244d1a'); }
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  // 中心から縁へ少し明るく（葉のふくらみ）
  const rg = g.createRadialGradient(W / 2, H * 0.45, 10, W / 2, H * 0.45, W * 0.7);
  rg.addColorStop(0, 'rgba(120,170,70,0.18)'); rg.addColorStop(1, 'rgba(0,0,0,0.12)');
  g.fillStyle = rg; g.fillRect(0, 0, W, H);
  speckle(g, W, H, 1800, 'rgba(20,40,10,0.12)');
  speckle(g, W, H, 900, 'rgba(160,200,110,0.08)');
  // 葉脈（主脈・側脈）
  const veins = (gg, main, side, colMain, colSide) => {
    gg.strokeStyle = colMain; gg.lineWidth = main; gg.lineCap = 'round';
    gg.beginPath(); gg.moveTo(W / 2, H); gg.quadraticCurveTo(W / 2 + 3, H * 0.5, W / 2, H * 0.03); gg.stroke();
    gg.strokeStyle = colSide; gg.lineWidth = side;
    const n = kind === 'fig' ? 9 : 7;
    for (let i = 1; i <= n; i++) {
      const t = i / (n + 1);
      const y = H - t * H;
      const w = widthAt(Math.min(1, t + 0.06)) * W * 0.5;
      for (const s of [-1, 1]) {
        gg.beginPath();
        gg.moveTo(W / 2, y);
        gg.quadraticCurveTo(W / 2 + s * w * 0.5, y - H * 0.03, W / 2 + s * w * 0.92, y - H * (kind === 'fig' ? 0.09 : 0.06));
        gg.stroke();
      }
    }
  };
  veins(g, W * 0.024, W * 0.01, kind === 'fig' ? '#8fae62' : '#6f9a4a', kind === 'fig' ? 'rgba(150,190,105,0.45)' : 'rgba(120,165,85,0.35)');
  // 縁をほんの少し暗く
  g.restore();
  g.save();
  leafPath(g, W, H, widthAt);
  g.strokeStyle = 'rgba(20,40,10,0.5)';
  g.lineWidth = 3;
  g.stroke();
  g.restore();
  // モンステラの切れ込みと穴（透明に抜く）
  if (kind === 'monstera') {
    g.save();
    g.globalCompositeOperation = 'destination-out';
    g.lineCap = 'round';
    for (let i = 2; i <= 7; i++) {
      const t = i / 9;
      const y = H - t * H;
      const w = widthAt(t) * W * 0.5;
      for (const s of [-1, 1]) {
        g.lineWidth = W * 0.03;
        g.beginPath();
        g.moveTo(W / 2 + s * w * 1.05, y - H * 0.035);
        g.lineTo(W / 2 + s * w * 0.42, y - H * 0.005);
        g.stroke();
        if (i % 2 === 0) { g.beginPath(); g.ellipse(W / 2 + s * w * 0.24, y + H * 0.012, W * 0.022, H * 0.016, 0.4 * s, 0, Math.PI * 2); g.fill(); }
      }
    }
    g.restore();
  }
  // ---- 葉脈のくぼみ（バンプ） ----
  const [bc, bg] = canvas(W / 2, H / 2);
  bg.fillStyle = '#808080'; bg.fillRect(0, 0, W / 2, H / 2);
  bg.scale(0.5, 0.5);
  veins(bg, W * 0.035, W * 0.016, '#303030', '#505050');
  speckle(bg, W, H, 1200, 'rgba(255,255,255,0.08)');
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const bump = new THREE.CanvasTexture(bc);
  return { map, bump };
}

/** 木の幹の樹皮（灰茶色の細かい縦じわ） */
export function barkTexture() {
  const [c, g] = canvas(128, 256);
  g.fillStyle = '#6b5a45'; g.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = `rgba(${Math.random() < 0.5 ? '40,30,20' : '150,135,110'},${0.15 + Math.random() * 0.25})`;
    g.lineWidth = 1 + Math.random() * 2;
    const x = Math.random() * 128, y = Math.random() * 256;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 4, y + 10 + Math.random() * 30); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
