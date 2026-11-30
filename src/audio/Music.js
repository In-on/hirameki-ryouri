import { audioContext, musicOutput } from './Sfx.js';

// ---------------------------------------------------------------------------
// BGM：落ち着いた室内オーケストラ風の曲（音声ファイルを使わず、その場で合成して演奏する）
// ・和音の進行はカノン風（D → A → Bm → F#m → G → D → G → A をくり返す）
// ・メロディーはこのゲームのためのオリジナル。くり返すたびに少しずつ変化する
// ・楽器（ピアノ・弦楽・チェロ・フルート・ハープ・ホルン・チェレスタ）はすべて合成。
//   曲調（PRESETS）ごとに、どの楽器が低音・和音・分散和音・メロディーを受け持つかを変える
// ---------------------------------------------------------------------------

const CHORDS = [
  [38, [62, 66, 69]], // D
  [45, [61, 64, 69]], // A
  [47, [62, 66, 71]], // Bm
  [42, [61, 66, 69]], // F#m
  [43, [62, 67, 71]], // G
  [38, [62, 66, 69]], // D
  [43, [62, 67, 71]], // G
  [45, [61, 64, 69]], // A
];

// メロディー（和音ごとに4つの8分音符。null は休み）
const MELODIES = [
  null, // 0：伴奏だけ
  [[78, null, 76, null], [76, null, 73, null], [74, null, 78, null], [73, null, 69, null],
    [71, null, 74, null], [69, null, 74, null], [71, null, 74, null], [73, null, 76, null]],
  [[78, 76, 74, 76], [76, 74, 73, 74], [74, 73, 71, 73], [73, 71, 69, 71],
    [71, 69, 67, 69], [69, 67, 66, 67], [67, 69, 71, 67], [69, 71, 73, 76]],
  [[81, null, null, 78], [76, null, null, 73], [78, null, null, 74], [76, null, 73, null],
    [74, null, null, 71], [74, null, null, 69], [74, null, 79, null], [78, null, 76, null]],
  [[74, null, 78, 81], [81, null, 76, null], [78, null, 74, 78], [76, null, 73, null],
    [71, null, 74, 79], [78, null, 74, null], [79, 78, 76, 74], [73, null, null, null]],
];

const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

// ---------------------------------------------------------------------------
// 楽器（ctx, 出口, 音の高さ, 開始時刻, 強さ 0〜1, 長さ秒）
// ---------------------------------------------------------------------------
function env(ctx, out, t, { peak, attack, hold, release, curve = 'lin' }) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  if (curve === 'lin') g.gain.linearRampToValueAtTime(peak, t + attack);
  else g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.setValueAtTime(peak, t + attack + hold);
  g.gain.setTargetAtTime(0.0001, t + attack + hold, release / 4);
  g.connect(out);
  return { g, end: t + attack + hold + release + 0.1 };
}

function vibrato(ctx, t, end, rate, cents, delay = 0.2, targets = []) {
  const lfo = ctx.createOscillator();
  lfo.frequency.value = rate;
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0, t);
  depth.gain.linearRampToValueAtTime(cents, t + delay + 0.3);
  lfo.connect(depth);
  for (const o of targets) depth.connect(o.detune);
  lfo.start(t);
  lfo.stop(end);
}

const INSTRUMENTS = {
  /** やわらかいピアノ（フェルトを挟んだような丸い音） */
  piano(ctx, out, m, t, vel, dur) {
    const f = mtof(m);
    const base = Math.min(4.5, Math.max(1.2, 3 * (440 / f) ** 0.35));
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900 + vel * 1500, t);
    lp.frequency.exponentialRampToValueAtTime(500 + vel * 300, t + base * 0.6);
    const e = ctx.createGain();
    const end = t + Math.min(base, dur + 0.8);
    e.gain.setValueAtTime(1, t);
    e.gain.setValueAtTime(1, Math.max(t, end - 0.5));
    e.gain.linearRampToValueAtTime(0.0001, end);
    lp.connect(e).connect(out);
    const amps = [1, 0.28, 0.1];
    amps.forEach((a0, i) => {
      const k = i + 1;
      const o = ctx.createOscillator();
      o.frequency.value = f * k * (1 + 0.0003 * k * k);
      const g = ctx.createGain();
      const a = a0 * vel * 0.2;
      const dec = base / (1 + 0.8 * i);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(a, t + 0.014); // ゆっくり立ち上がる＝柔らかい
      g.gain.exponentialRampToValueAtTime(Math.max(0.0001, a * 0.3), t + 0.014 + dec * 0.3);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.014 + dec);
      o.connect(g).connect(lp);
      o.start(t);
      o.stop(end + 0.05);
    });
  },

  /** 弦楽合奏（バイオリン・ビオラ）：少しずつずらした3本の音を重ねて広がりを出す */
  strings(ctx, out, m, t, vel, dur, { attack = 0.6, bright = 1 } = {}) {
    const f = mtof(m);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = (900 + vel * 900) * bright;
    lp.Q.value = 0.4;
    const { g, end } = env(ctx, out, t, { peak: vel * 0.045, attack, hold: Math.max(0.05, dur - attack), release: 1.1 });
    lp.connect(g);
    const oscs = [-9, 0, 8].map((c) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = c;
      o.connect(lp);
      o.start(t);
      o.stop(end);
      return o;
    });
    vibrato(ctx, t, end, 5.1, 5, 0.3, oscs);
  },

  /** 弦の独奏（メロディー用）：立ち上がりが早く、ビブラートが深め */
  violin(ctx, out, m, t, vel, dur) {
    INSTRUMENTS.strings(ctx, out, m, t, vel * 1.5, dur, { attack: 0.12, bright: 1.4 });
  },

  /** チェロ・コントラバス（低音） */
  cello(ctx, out, m, t, vel, dur) {
    const f = mtof(m);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520 + vel * 300;
    const { g, end } = env(ctx, out, t, { peak: vel * 0.09, attack: 0.22, hold: Math.max(0.05, dur - 0.22), release: 0.9 });
    lp.connect(g);
    const oscs = [-5, 5].map((c) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = c;
      o.connect(lp);
      o.start(t);
      o.stop(end);
      return o;
    });
    vibrato(ctx, t, end, 4.6, 4, 0.4, oscs);
  },

  /** フルート：やわらかい息の音を少し混ぜる */
  flute(ctx, out, m, t, vel, dur) {
    const f = mtof(m);
    const { g, end } = env(ctx, out, t, { peak: vel * 0.11, attack: 0.07, hold: Math.max(0.05, dur * 0.9), release: 0.35 });
    const o1 = ctx.createOscillator();
    o1.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.frequency.value = f * 2;
    const g2 = ctx.createGain();
    g2.gain.value = 0.12;
    o1.connect(g);
    o2.connect(g2).connect(g);
    // 息
    const n = ctx.createBufferSource();
    n.buffer = noiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = f * 2;
    bp.Q.value = 2;
    const ng = ctx.createGain();
    ng.gain.value = 0.05;
    n.connect(bp).connect(ng).connect(g);
    for (const s of [o1, o2, n]) { s.start(t); s.stop(end); }
    vibrato(ctx, t, end, 5.4, 9, 0.25, [o1, o2]);
  },

  /** ハープ：はじいた弦 */
  harp(ctx, out, m, t, vel, dur) {
    const f = mtof(m);
    const base = Math.min(3, Math.max(0.8, 2 * (440 / f) ** 0.3));
    [1, 0.4, 0.18, 0.08].forEach((a0, i) => {
      const o = ctx.createOscillator();
      o.frequency.value = f * (i + 1);
      const g = ctx.createGain();
      const a = a0 * vel * 0.16;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(a, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + base / (1 + i));
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + base + 0.05);
    });
  },

  /** ホルン：遠くで鳴る温かい金管 */
  horn(ctx, out, m, t, vel, dur) {
    const f = mtof(m);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 480 + vel * 350;
    lp.Q.value = 0.8;
    const { g, end } = env(ctx, out, t, { peak: vel * 0.06, attack: 0.35, hold: Math.max(0.05, dur - 0.35), release: 0.7 });
    lp.connect(g);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    const s = ctx.createOscillator();
    s.frequency.value = f;
    o.connect(lp);
    s.connect(lp);
    for (const x of [o, s]) { x.start(t); x.stop(end); }
    vibrato(ctx, t, end, 4.8, 3, 0.4, [o, s]);
  },

  /** チェレスタ：小さな鐘のようなきらめき */
  celesta(ctx, out, m, t, vel) {
    const f = mtof(m);
    [[1, 1], [4.0, 0.25], [2.76, 0.12]].forEach(([k, a0]) => {
      const o = ctx.createOscillator();
      o.frequency.value = f * k;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(a0 * vel * 0.07, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4 / k ** 0.5);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + 1.5);
    });
  },
};

const noiseCache = new WeakMap();
function noiseBuffer(ctx) {
  if (!noiseCache.has(ctx)) {
    const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseCache.set(ctx, b);
  }
  return noiseCache.get(ctx);
}

// ---------------------------------------------------------------------------
// 曲調（どの楽器が何を受け持つか）
//   bass：和音の頭で低音 / pad：和音を伸ばす / arp：8分音符の分散和音
//   melody：メロディー / sparkle：ときどき高い音できらめき
// ---------------------------------------------------------------------------
export const PRESETS = {
  piano_strings: {
    name: 'やわらかピアノと弦楽',
    bpm: 56,
    bass: [['cello', 0.55]],
    pad: [['strings', 0.5]],
    arp: [['piano', 0.3]],
    melody: [['piano', 0.5]],
    order: [0, 1, 2, 3, 1, 4, 2, 0],
  },
  flute_harp: {
    name: 'フルートとハープ',
    bpm: 60,
    bass: [['cello', 0.45]],
    pad: [['strings', 0.35]],
    arp: [['harp', 0.5]],
    melody: [['flute', 0.55]],
    order: [0, 1, 3, 2, 4, 1, 0],
  },
  orchestra: {
    name: 'オーケストラ',
    bpm: 54,
    bass: [['cello', 0.6], ['cello', 0.3, -12]],
    pad: [['strings', 0.55], ['horn', 0.35, -12]],
    arp: [['harp', 0.32]],
    melody: [['violin', 0.5]],
    sparkle: [['celesta', 0.6]],
    order: [0, 1, 3, 2, 4, 3, 0],
  },
  piano_solo: {
    name: 'ピアノ（ほぼソロ）',
    bpm: 52,
    bass: [['piano', 0.42]],
    pad: [['strings', 0.18]],
    arp: [['piano', 0.26]],
    melody: [['piano', 0.46]],
    order: [0, 1, 2, 3, 1, 4, 0],
  },
};
export const DEFAULT_PRESET = 'flute_harp'; // ユーザーが選んだ曲調

// ---------------------------------------------------------------------------
// 演奏
// ---------------------------------------------------------------------------
export class Music {
  constructor(presetId = DEFAULT_PRESET) {
    this.preset = PRESETS[presetId] || PRESETS[DEFAULT_PRESET];
    this.playing = false;
    this.timer = 0;
    this.nextTime = 0;
    this.step = 0;
  }

  setPreset(id) {
    if (PRESETS[id]) this.preset = PRESETS[id];
  }

  /** 楽器の出口と残響を作る（本番の音・書き出し用のどちらでも使う） */
  attach(ctx, output) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 1;
    const dry = ctx.createGain();
    dry.gain.value = 0.75;
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    const verb = ctx.createConvolver();
    verb.buffer = impulse(ctx, 3.8);
    const comp = ctx.createDynamicsCompressor(); // 音の重なりで割れないように
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    this.out.connect(dry).connect(comp);
    this.out.connect(verb).connect(wet).connect(comp);
    comp.connect(output);
  }

  /** until（秒）まで音を予約する */
  scheduleUntil(until, { humanize = true } = {}) {
    const P = this.preset;
    const beat = 60 / P.bpm;
    const eighth = beat / 2;
    const loopSteps = CHORDS.length * 4;
    while (this.nextTime < until) {
      const s = this.step;
      const loop = Math.floor(s / loopSteps);
      const inLoop = s % loopSteps;
      const ci = Math.floor(inLoop / 4);
      const pos = inLoop % 4;
      const [bass, triad] = CHORDS[ci];
      const t = this.nextTime + (humanize ? (Math.random() - 0.5) * 0.012 : 0);
      const variant = (P.fixedVariant ?? P.order[loop % P.order.length]);
      const chordLen = beat * 2;
      const play = (list, m, vel, dur, tt = t) => {
        for (const [inst, v, oct = 0] of list || []) INSTRUMENTS[inst](this.ctx, this.out, m + oct, tt, vel * v, dur);
      };
      if (pos === 0) {
        play(P.bass, bass, 1, chordLen);
        for (const n of triad) play(P.pad, n - 12, 1, chordLen + 0.2);
        if (P.sparkle && ci % 2 === 0) play(P.sparkle, triad[2] + 24, 1, beat);
      }
      const arp = [triad[0], triad[2], triad[1] + 12, triad[2]];
      play(P.arp, arp[pos] - 12, pos === 0 ? 1.15 : 0.9, eighth * 1.5);
      const mel = MELODIES[variant];
      if (mel && mel[ci][pos]) {
        // 次の音までの長さ（休みの間はのばす）
        let len = 1;
        while (pos + len < 4 && mel[ci][pos + len] === null) len++;
        play(P.melody, mel[ci][pos], pos === 0 ? 1.08 : 1, eighth * len + 0.05, t + 0.006);
      }
      this.step++;
      this.nextTime += eighth;
    }
  }

  /** ゲームの中で流す */
  start() {
    if (this.playing) return;
    const ctx = audioContext();
    if (!ctx) return;
    if (!this.out) this.attach(ctx, musicOutput());
    this.playing = true;
    this.nextTime = ctx.currentTime + 0.3;
    const tick = () => this.scheduleUntil(ctx.currentTime + 1.2);
    tick();
    this.timer = setInterval(tick, 250);
  }

  stop() {
    this.playing = false;
    clearInterval(this.timer);
  }

  /**
   * 試聴用に数秒だけ音声データとして書き出す（OfflineAudioContext）
   * @returns {Promise<AudioBuffer>}
   */
  static async renderClip(presetId, seconds = 12, variant = 2, sampleRate = 44100) {
    const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.9, 0);
    master.gain.setValueAtTime(0.9, seconds - 2.2);
    master.gain.linearRampToValueAtTime(0, seconds - 0.05); // 最後は静かに消える
    master.connect(ctx.destination);
    const m = new Music(presetId);
    m.preset = { ...m.preset, fixedVariant: variant };
    m.attach(ctx, master);
    m.nextTime = 0.15;
    m.scheduleUntil(seconds - 1.5, { humanize: true });
    return ctx.startRendering();
  }
}

/** 残響（ホールの響き）を合成する */
function impulse(ctx, sec) {
  const len = Math.floor(ctx.sampleRate * sec);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      lp = lp * 0.55 + (Math.random() * 2 - 1) * 0.45;
      d[i] = lp * (1 - t) ** 3 * (i < 400 ? i / 400 : 1) * 0.6;
    }
  }
  return buf;
}

/** AudioBuffer → WAV ファイル（試聴候補の書き出し用） */
export function toWav(buffer, normalizeTo = 0) {
  const ch = buffer.numberOfChannels, sr = buffer.sampleRate, n = buffer.length;
  const data = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); data.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, ch, true);
  data.setUint32(24, sr, true); data.setUint32(28, sr * ch * 2, true); data.setUint16(32, ch * 2, true);
  data.setUint16(34, 16, true); w(36, 'data'); data.setUint32(40, n * ch * 2, true);
  const chans = [...Array(ch)].map((_, i) => buffer.getChannelData(i));
  let peak = 0;
  for (const c of chans) for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(c[i]));
  const k = normalizeTo ? normalizeTo / peak : (peak > 0.95 ? 0.95 / peak : 1);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (const c of chans) { data.setInt16(o, Math.max(-1, Math.min(1, c[i] * k)) * 0x7fff, true); o += 2; }
  }
  return new Blob([data.buffer], { type: 'audio/wav' });
}
