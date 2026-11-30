// 画質設定。スマートフォンを優先し、端末に合わせて自動で選ぶ。

const STORAGE_KEY = 'ryouri.settings.v1';

export const TIERS = {
  low: {
    tier: 'low',
    maxPixelRatio: 1.0,
    textureSize: 512,
    anisotropy: 2,
    shadows: false,
    shadowMapSize: 512,
    shadowLights: 0,
    postFX: false,
    bloom: false,
    ao: false,
    msaa: 0,
    envSize: 128,
    rectLights: 'important',
    extraSpots: false,
    roundSegments: 1,
  },
  medium: {
    tier: 'medium',
    maxPixelRatio: 1.25,  // スマホ：画素を減らすのが一番効く
    textureSize: 512,
    anisotropy: 4,
    shadows: true,
    shadowMapSize: 1024,
    shadowLights: 1,
    postFX: true,
    bloom: true,
    ao: false,
    msaa: 2,
    envSize: 256,
    rectLights: 'important',
    extraSpots: false,    // ライトの数を減らす（1ピクセルごとの計算が軽くなる）
    roundSegments: 1,
  },
  high: {
    tier: 'high',
    maxPixelRatio: 2.0,
    textureSize: 1024,
    anisotropy: 8,
    shadows: true,
    shadowMapSize: 2048,
    shadowLights: 3,
    postFX: true,
    bloom: true,
    ao: true,
    msaa: 4,
    envSize: 256,
    rectLights: 'all',
    extraSpots: true,
  },
};

export function isTouchDevice() {
  return (
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 1
  );
}

export function isMobileDevice() {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (isTouchDevice() && Math.min(screen.width, screen.height) < 900);
}

export function loadSettings() {
  const defaults = { quality: 'auto', sensitivity: 1, showFps: false, music: 0.5, sfx: 0.8, bgm: 'flute_harp' };
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') };
  } catch {
    return defaults;
  }
}

export function saveSettings(s) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch { /* 保存できない環境では無視 */ }
}

/** URL の ?quality=low|medium|high でも上書きできる（テスト用） */
export function resolveQuality(setting) {
  const q = new URLSearchParams(location.search).get('quality') || setting;
  if (q && TIERS[q]) return { ...TIERS[q] };
  return { ...(isMobileDevice() ? TIERS.medium : TIERS.high) };
}
