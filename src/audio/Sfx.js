// ---------------------------------------------------------------------------
// 効果音（音声ファイルを使わず Web Audio で合成）
// ブラウザは「ユーザーが操作した後」でないと音を出せないので、最初に鳴らす時に準備する。
// ---------------------------------------------------------------------------

let ctx = null;
let noiseBuf = null;

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

/** 包丁がまな板に当たる「トン」という音。soft=true で柔らかい物（肉など） */
export function chopSound(soft = false) {
  const c = ensure();
  if (!c) return;
  const t = c.currentTime;
  // 木の板の低い響き
  const osc = c.createOscillator();
  const og = c.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(soft ? 150 : 210, t);
  osc.frequency.exponentialRampToValueAtTime(70, t + 0.08);
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(soft ? 0.22 : 0.35, t + 0.004);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  osc.connect(og).connect(c.destination);
  osc.start(t); osc.stop(t + 0.14);
  // 刃が入る「ザクッ」
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = soft ? 900 : 2400;
  bp.Q.value = 0.9;
  const ng = c.createGain();
  ng.gain.setValueAtTime(soft ? 0.12 : 0.2, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + (soft ? 0.09 : 0.05));
  src.connect(bp).connect(ng).connect(c.destination);
  src.start(t); src.stop(t + 0.12);
}
