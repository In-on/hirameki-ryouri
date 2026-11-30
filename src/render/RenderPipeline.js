import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * 描画パイプライン。
 * ・ACES トーンマッピング、リニアカラー
 * ・高/中画質：MSAA + ブルーム（LEDのにじみ）、高画質は GTAO（隅の陰影）
 * ・低画質：ポストプロセスなしで直接描画
 * ・動的解像度：FPS が落ちたら描画解像度を下げる
 */
export class RenderPipeline {
  constructor(canvas, quality) {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !quality.postFX,
      powerPreference: 'high-performance',
      stencil: false,
    });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.1;
    r.shadowMap.enabled = quality.shadows;
    r.shadowMap.type = THREE.PCFShadowMap;
    // 静止したキッチンでは影を毎フレーム描き直さない（大幅に軽くなる）
    r.shadowMap.autoUpdate = false;

    this.basePixelRatio = Math.min(window.devicePixelRatio || 1, quality.maxPixelRatio);
    this.pixelRatio = this.basePixelRatio;
    this.minPixelRatio = Math.max(0.55, this.basePixelRatio * 0.55);
    r.setPixelRatio(this.pixelRatio);
    this.composer = null;
    this._fpsAccum = 0;
    this._fpsFrames = 0;
    this._lowTime = 0;
    this._highTime = 0;
  }

  setup(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    const q = this.quality;
    if (!q.postFX) return;

    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: q.msaa,
    });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));

    if (q.ao) {
      const ao = new GTAOPass(scene, camera, size.x, size.y);
      ao.output = GTAOPass.OUTPUT.Default;
      ao.blendIntensity = 0.75;
      ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1.0, scale: 1.0, samples: 12 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      this.aoPass = ao;
      this.composer.addPass(ao);
    }
    if (q.bloom) {
      // ブルームは縮小した画像で計算する（スマホは 1/4 でさらに軽く）
      const div = q.tier === 'high' ? 2 : 4;
      const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / div, size.y / div), 0.32, 0.55, 0.92);
      this.composer.addPass(bloom);
    }
    this.composer.addPass(new OutputPass());
  }

  /** 描く場所（シーン）を切り替える（キッチン ⇔ コンビニ） */
  setScene(scene) {
    this.scene = scene;
    if (this.composer) for (const p of this.composer.passes) if ('scene' in p) p.scene = scene;
  }

  resize(w, h) {
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(this.pixelRatio);
      this.composer.setSize(w, h);
    }
  }

  /** 影の再計算を1回だけ要求する（扉が動いた時など） */
  requestShadowUpdate() {
    this.renderer.shadowMap.needsUpdate = true;
  }

  render(dt) {
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
    this._adaptResolution(dt);
  }

  /** FPS を監視して描画解像度を自動調整する */
  _adaptResolution(dt) {
    this._fpsAccum += dt;
    this._fpsFrames++;
    if (this._fpsAccum < 0.5) return;
    const fps = this._fpsFrames / this._fpsAccum;
    this.fps = fps;
    this._fpsAccum = 0;
    this._fpsFrames = 0;
    if (fps < 50) { this._lowTime += 0.5; this._highTime = 0; }
    else if (fps > 58) { this._highTime += 0.5; this._lowTime = 0; }
    else { this._lowTime = 0; this._highTime = 0; }

    let next = this.pixelRatio;
    if (this._lowTime >= 1 && this.pixelRatio > this.minPixelRatio) next = Math.max(this.minPixelRatio, this.pixelRatio - 0.15);
    else if (this._highTime >= 4 && this.pixelRatio < this.basePixelRatio) next = Math.min(this.basePixelRatio, this.pixelRatio + 0.1);
    if (next !== this.pixelRatio) {
      this.pixelRatio = next;
      this._lowTime = 0;
      this._highTime = 0;
      this.renderer.setPixelRatio(next);
      const c = this.renderer.domElement;
      this.resize(c.clientWidth, c.clientHeight);
    }
  }
}
