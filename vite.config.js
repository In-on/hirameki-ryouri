import { defineConfig } from 'vite';

// GitHub Pages ではリポジトリ名のサブパス（/リポジトリ名/）で公開されるため、
// 相対パス './' にしてどのリポジトリ名でも動くようにする。
export default defineConfig({
  base: './',
  server: { host: true, port: 5173 },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1500,
  },
});
