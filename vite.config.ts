import { defineConfig } from 'vite';

export default defineConfig({
  // Relative URLs, so the build works under any GitHub Pages repository name.
  base: './',
  build: {
    target: ['es2020', 'safari15', 'chrome90'],
    chunkSizeWarningLimit: 900,
  },
  server: { port: 5178, strictPort: true },
  preview: { port: 5179, strictPort: true },
});
