import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 開発中だけ使う：ブラウザで作った BGM の試聴用音声を audio-candidates/ に保存する。
 * （公開版には入らない。npm run dev の時だけ有効）
 */
function saveAudioCandidates() {
  return {
    name: 'save-audio-candidates',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__save-audio', (req, res) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
        const url = new URL(req.url, 'http://localhost');
        const name = (url.searchParams.get('name') || 'clip.wav').replace(/[^\w.\-぀-ヿ一-鿿]/g, '_');
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          const dir = path.resolve('audio-candidates');
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(path.join(dir, name), Buffer.concat(chunks));
          res.end('ok');
        });
      });
    },
  };
}

// GitHub Pages ではリポジトリ名のサブパス（/リポジトリ名/）で公開されるため、
// 相対パス './' にしてどのリポジトリ名でも動くようにする。
export default defineConfig({
  base: './',
  plugins: [saveAudioCandidates()],
  server: { host: true, port: 5173 },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1500,
  },
});
