import { Game } from './core/Game.js';

const game = new Game();
game.init().catch((err) => {
  console.error(err);
  const t = document.getElementById('progress-text');
  if (t) t.textContent = `読み込みに失敗しました：${err.message}`;
});

// デバッグ用（ブラウザのコンソールから window.game で参照できる）
window.game = game;
