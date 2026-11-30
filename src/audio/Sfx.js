// ---------------------------------------------------------------------------
// 音のまとめ役：効果音（Web Audio で合成、音声ファイル無し）と音量
// ブラウザは「ユーザーが操作した後」でないと音を出せないので、最初の操作で準備する。
// ---------------------------------------------------------------------------

let ctx = null;
let noiseBuf = null;
let sfxGain = null;
let musicBus = null;
const volumes = { sfx: 0.8, music: 0.5 };

/** 音の準備（何度呼んでもよい） */
export function audioContext() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    sfxGain = ctx.createGain();
    sfxGain.gain.value = volumes.sfx;
    sfxGain.connect(ctx.destination);
    musicBus = ctx.createGain();
    musicBus.gain.value = volumes.music;
    musicBus.connect(ctx.destination);
    // タブが裏に回ったら音を止める（電池の節約・音が途切れて聞こえるのを防ぐ）
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) ctx.suspend();
      else ctx.resume();
    });
  }
  if (ctx.state === 'suspended' && !document.hidden) ctx.resume();
  return ctx;
}

/** BGM の出口（Music.js が使う） */
export function musicOutput() {
  audioContext();
  return musicBus;
}

export function setVolumes({ sfx, music }) {
  if (sfx !== undefined) volumes.sfx = sfx;
  if (music !== undefined) volumes.music = music;
  if (ctx) {
    sfxGain.gain.setTargetAtTime(volumes.sfx, ctx.currentTime, 0.05);
    musicBus.gain.setTargetAtTime(volumes.music, ctx.currentTime, 0.2);
  }
}

// ---------------------------------------------------------------- 部品
function tone(t, { freq, to, type = 'sine', vol = 0.3, attack = 0.004, decay = 0.12 }) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + decay);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  o.connect(g).connect(sfxGain);
  o.start(t);
  o.stop(t + attack + decay + 0.02);
}

function hiss(t, { freq = 2000, q = 1, vol = 0.2, decay = 0.08, type = 'bandpass', sweepTo, attack = 0.002 }) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + attack + decay);
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  src.connect(f).connect(g).connect(sfxGain);
  src.start(t);
  src.stop(t + attack + decay + 0.05);
}

// ---------------------------------------------------------------- 効果音
const SOUNDS = {
  /** 画面のボタン */
  click(t) { tone(t, { freq: 1500, to: 1100, vol: 0.08, decay: 0.04 }); },
  /** 冷蔵庫・収納を開ける：パッキンが離れる「ポン」＋空気の音 */
  doorOpen(t) {
    tone(t, { freq: 140, to: 90, vol: 0.18, decay: 0.09 });
    hiss(t + 0.02, { freq: 600, sweepTo: 2400, q: 0.7, vol: 0.06, attack: 0.08, decay: 0.3 });
  },
  /** 閉める：低い「トン」 */
  doorClose(t) {
    tone(t, { freq: 110, to: 60, vol: 0.32, decay: 0.12 });
    hiss(t, { freq: 400, q: 0.8, vol: 0.08, decay: 0.06 });
  },
  /** 食材を持つ */
  pick(t) {
    hiss(t, { freq: 1800, q: 1.2, vol: 0.07, decay: 0.05 });
    tone(t, { freq: 420, to: 620, vol: 0.06, decay: 0.07 });
  },
  /** 冷蔵庫から取り出す・戻す */
  take(t) { tone(t, { freq: 520, to: 880, vol: 0.09, decay: 0.09 }); hiss(t, { freq: 3000, vol: 0.03, decay: 0.05 }); },
  /** 天板（大理石）に置く */
  place(t) { tone(t, { freq: 320, to: 180, vol: 0.14, decay: 0.07 }); hiss(t, { freq: 2600, q: 1.5, vol: 0.06, decay: 0.03 }); },
  /** 木（まな板・作業台）に置く */
  placeBoard(t) { tone(t, { freq: 200, to: 110, vol: 0.2, decay: 0.1 }); hiss(t, { freq: 900, q: 1, vol: 0.07, decay: 0.05 }); },
  /** 包丁を持つ：金属の「シャン」 */
  knife(t) {
    for (const [f, v] of [[2350, 0.05], [3720, 0.035], [5180, 0.025]]) tone(t, { freq: f, vol: v, attack: 0.002, decay: 0.45 });
    hiss(t, { freq: 6000, q: 2, vol: 0.04, decay: 0.12 });
  },
  /** ゴミ箱に捨てる */
  trash(t) { hiss(t, { freq: 900, type: 'lowpass', q: 0.5, vol: 0.2, attack: 0.01, decay: 0.25 }); tone(t + 0.05, { freq: 150, to: 80, vol: 0.12, decay: 0.1 }); },
  /** 混ぜる・炒める：ヘラが鍋に当たる音＋具が動く音 */
  stir(t) {
    tone(t, { freq: 900, to: 700, vol: 0.05, decay: 0.05 });
    hiss(t + 0.03, { freq: 2200, q: 0.8, vol: 0.08, attack: 0.02, decay: 0.18 });
    tone(t + 0.16, { freq: 820, to: 650, vol: 0.04, decay: 0.05 });
  },
  stirSoft(t) { hiss(t, { freq: 2400, q: 0.8, vol: 0.05, attack: 0.02, decay: 0.16 }); tone(t + 0.1, { freq: 860, vol: 0.025, decay: 0.04 }); },
  /** ふたをする・取る */
  lid(t) { tone(t, { freq: 1400, vol: 0.05, attack: 0.002, decay: 0.35 }); tone(t, { freq: 2100, vol: 0.03, decay: 0.3 }); },
  lidOff(t) { tone(t, { freq: 1500, to: 1700, vol: 0.04, decay: 0.2 }); },
  /** 調味料を入れる：トクトク（液体）・サラサラ（粉） */
  pour(t) { for (let i = 0; i < 3; i++) tone(t + i * 0.09, { freq: 520 + i * 40, to: 380, vol: 0.05, decay: 0.07 }); },
  shake(t) { for (let i = 0; i < 4; i++) hiss(t + i * 0.07, { freq: 6000, q: 2, vol: 0.04, decay: 0.04 }); },
  /** 水道のレバー */
  tap(t) { tone(t, { freq: 900, to: 1200, vol: 0.05, decay: 0.05 }); },
  tapOff(t) { tone(t, { freq: 1100, to: 800, vol: 0.05, decay: 0.05 }); },
  /** 審査の結果：小さなファンファーレ */
  fanfare(t) {
    [[523, 0], [659, 0.12], [784, 0.24], [1047, 0.38]].forEach(([f, d]) => tone(t + d, { freq: f, type: 'triangle', vol: 0.07, attack: 0.01, decay: d === 0.38 ? 0.7 : 0.2 }));
  },
  /** 切り方を決めた時 */
  // 炊飯器の炊き上がりの合図（短いオリジナルの音）
  riceDone(t) { [784, 988, 1175, 988, 1568].forEach((f, i) => tone(t + i * 0.16, { freq: f, vol: 0.06, decay: 0.22 })); },
  confirm(t) { tone(t, { freq: 660, vol: 0.07, decay: 0.12 }); tone(t + 0.07, { freq: 990, vol: 0.06, decay: 0.18 }); },
};

/** 効果音を鳴らす：sfx('place') など */
export function sfx(name) {
  const c = audioContext();
  if (!c || !SOUNDS[name] || volumes.sfx <= 0) return;
  SOUNDS[name](c.currentTime + 0.005);
}

/**
 * 鳴り続ける調理の音。set(0〜1) で大きさを変える。
 *  sizzle：フライパンの「ジュー」（高めのザーッという音＋ときどきパチッ）
 *  boil：鍋の「グツグツ」（低い音を泡のように揺らす）
 */
export function cookLoop(kind) {
  const c = audioContext();
  if (!c) return { set() {} };
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = c.createBiquadFilter();
  const g = c.createGain();
  g.gain.value = 0;
  let level = 0;
  if (kind === 'sizzle') {
    f.type = 'bandpass';
    f.frequency.value = 4200;
    f.Q.value = 0.6;
    src.connect(f).connect(g).connect(sfxGain);
  } else if (kind === 'water') {
    // 水道：中くらいの高さのザーという音（少しうねらせる）
    f.type = 'bandpass';
    f.frequency.value = 1500;
    f.Q.value = 0.5;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 5000;
    const lfo = c.createOscillator();
    lfo.frequency.value = 3.3;
    const depth = c.createGain();
    depth.gain.value = 400;
    lfo.connect(depth).connect(f.frequency);
    lfo.start();
    src.connect(f).connect(lp).connect(g).connect(sfxGain);
  } else {
    f.type = 'lowpass';
    f.frequency.value = 520;
    const am = c.createGain();
    am.gain.value = 0.5;
    const lfo = c.createOscillator();
    lfo.frequency.value = 7;
    const lfoDepth = c.createGain();
    lfoDepth.gain.value = 0.5;
    lfo.connect(lfoDepth).connect(am.gain);
    lfo.start();
    src.connect(f).connect(am).connect(g).connect(sfxGain);
  }
  src.start();
  // ときどき「パチッ」（油がはねる）／「ポコッ」（泡）
  setInterval(() => {
    if (level < 0.15 || c.state !== 'running' || kind === 'water') return;
    if (Math.random() < level * (kind === 'sizzle' ? 0.8 : 0.6)) {
      const t = c.currentTime + Math.random() * 0.2;
      if (kind === 'sizzle') hiss(t, { freq: 5000 + Math.random() * 3000, q: 3, vol: 0.05 * level, decay: 0.015 });
      else tone(t, { freq: 180 + Math.random() * 160, to: 320, vol: 0.05 * level, decay: 0.05 });
    }
  }, 120);
  return {
    set(v) {
      if (Math.abs(v - level) < 0.01) return;
      level = v;
      g.gain.setTargetAtTime(v * (kind === 'sizzle' ? 0.09 : kind === 'water' ? 0.22 : 0.16), c.currentTime, kind === 'water' ? 0.08 : 0.3);
    },
  };
}

/** 包丁がまな板に当たる「トン」という音。soft=true で柔らかい物（肉など） */
export function chopSound(soft = false) {
  const c = audioContext();
  if (!c) return;
  const t = c.currentTime;
  tone(t, { freq: soft ? 150 : 210, to: 70, vol: soft ? 0.22 : 0.35, decay: 0.12 });
  hiss(t, { freq: soft ? 900 : 2400, q: 0.9, vol: soft ? 0.12 : 0.2, decay: soft ? 0.09 : 0.05 });
}
