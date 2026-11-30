import { loadSettings, saveSettings } from '../core/Quality.js';

const $ = (id) => document.getElementById(id);

/** 画面の HTML 部分（読み込み・HUD・設定・トースト）を管理する */
export class UI {
  constructor() {
    this.el = {
      loading: $('loading'),
      progressBar: $('progress-bar'),
      progressText: $('progress-text'),
      startButton: $('start-button'),
      startHint: $('start-hint'),
      hud: $('hud'),
      crosshair: $('crosshair'),
      prompt: $('prompt'),
      toast: $('toast'),
      touch: $('touch-controls'),
      pcHelp: $('pc-help'),
      settings: $('settings'),
      settingsBtn: $('btn-settings'),
      quality: $('quality-select'),
      sensitivity: $('sensitivity'),
      showFps: $('show-fps'),
      music: $('music-volume'),
      musicPreset: $('music-preset'),
      sfxVol: $('sfx-volume'),
      apply: $('settings-apply'),
      close: $('settings-close'),
      fps: $('fps'),
      rotateHint: $('rotate-hint'),
      landscapeBtn: $('btn-landscape'),
      inspectBtn: document.querySelector('.act[data-action="inspect"]'),
    };
    this.settings = loadSettings();
    this._toastTimer = 0;
    this.onSettingsOpen = null;
    this.onSettingsApply = null;
    this._bindSettings();
  }

  setProgress(ratio, text) {
    this.el.progressBar.style.width = `${Math.round(ratio * 100)}%`;
    if (text) this.el.progressText.textContent = text;
  }

  showStart(touch) {
    this.el.progressText.textContent = '準備ができました';
    this.el.startButton.hidden = false;
    this.el.startHint.innerHTML = touch
      ? '画面左で移動、右側をなでて見回します。<br>「調べる」で冷蔵庫や収納を開けられます。'
      : 'WASD で移動、マウスをドラッグして見回します。<br>冷蔵庫や収納はクリック（または E キー）で開けられます。';
  }

  hideLoading() {
    this.el.loading.classList.add('fade');
    setTimeout(() => (this.el.loading.hidden = true), 650);
    this.el.hud.hidden = false;
  }

  setTouchMode(on) {
    this.el.touch.hidden = !on;
    this.el.pcHelp.hidden = on;
    // PC ではマウスカーソルそのものが照準なので、画面中央の点は出さない
    this.el.crosshair.hidden = !on;
    this.updateOrientationHint();
  }

  updateOrientationHint() {
    const portrait = window.innerHeight > window.innerWidth;
    const touch = !this.el.touch.hidden;
    this.el.rotateHint.hidden = !(portrait && touch);
    // スマホで全画面・横向きをやめた時に、もう一度戻せるボタン
    this.el.landscapeBtn.hidden = !(touch && (portrait || !document.fullscreenElement));
  }

  /**
   * 視線の先の対象を表示。
   * PC ではマウスカーソルのすぐ下に、スマホでは画面中央の照準の下に出す。
   * @param {{x:number,y:number}|null} cursorNdc PC のカーソル位置（-1..1）
   */
  setTarget(target, touch, cursorNdc = null) {
    const p = this.el.prompt;
    const canvas = document.getElementById('scene');
    if (!target) {
      p.hidden = true;
      this.el.crosshair.classList.remove('active');
      this.el.inspectBtn?.classList.remove('ready');
      canvas.classList.remove('pointing');
      return;
    }
    const label = `${target.name}を${target.prompt}`;
    if (touch || !cursorNdc) {
      p.innerHTML = label;
      p.style.left = '';
      p.style.top = '';
    } else {
      p.innerHTML = `${label}<span class="sub">クリック / E</span>`;
      p.style.left = `${((cursorNdc.x + 1) / 2) * window.innerWidth}px`;
      p.style.top = `${((1 - cursorNdc.y) / 2) * window.innerHeight + 26}px`;
    }
    p.hidden = false;
    this.el.crosshair.classList.add('active');
    this.el.inspectBtn?.classList.add('ready');
    canvas.classList.toggle('pointing', !touch);
  }

  toast(text, ms = 2600) {
    const t = this.el.toast;
    t.textContent = text;
    t.hidden = false;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => (t.hidden = true), ms);
  }

  setFps(fps, pixelRatio) {
    if (!this.settings.showFps) return;
    this.el.fps.textContent = `${fps.toFixed(0)} fps · ${pixelRatio.toFixed(2)}x`;
  }

  _bindSettings() {
    const e = this.el;
    e.quality.value = this.settings.quality;
    e.sensitivity.value = this.settings.sensitivity;
    e.showFps.checked = this.settings.showFps;
    e.music.value = this.settings.music;
    e.musicPreset.value = this.settings.bgm;
    e.musicPreset.addEventListener('change', () => { if (this.onMusicPreset) this.onMusicPreset(e.musicPreset.value); });
    e.sfxVol.value = this.settings.sfx;
    // 音量は動かしたらすぐ反映（聞きながら調整できる）
    const live = () => { if (this.onVolume) this.onVolume({ music: parseFloat(e.music.value), sfx: parseFloat(e.sfxVol.value) }); };
    e.music.addEventListener('input', live);
    e.sfxVol.addEventListener('input', live);
    e.fps.hidden = !this.settings.showFps;
    e.settingsBtn.addEventListener('click', () => {
      e.settings.hidden = false;
      if (this.onSettingsOpen) this.onSettingsOpen();
    });
    e.close.addEventListener('click', () => (e.settings.hidden = true));
    e.landscapeBtn.addEventListener('click', () => { if (this.onLandscape) this.onLandscape(); });
    document.addEventListener('fullscreenchange', () => this.updateOrientationHint());
    e.apply.addEventListener('click', () => {
      const prevQuality = this.settings.quality;
      this.settings.quality = e.quality.value;
      this.settings.sensitivity = parseFloat(e.sensitivity.value);
      this.settings.showFps = e.showFps.checked;
      this.settings.music = parseFloat(e.music.value);
      this.settings.bgm = e.musicPreset.value;
      this.settings.sfx = parseFloat(e.sfxVol.value);
      saveSettings(this.settings);
      e.fps.hidden = !this.settings.showFps;
      e.settings.hidden = true;
      if (this.onSettingsApply) this.onSettingsApply(this.settings);
      if (prevQuality !== this.settings.quality) location.reload();
    });
  }

  get settingsOpen() { return !this.el.settings.hidden; }
}
