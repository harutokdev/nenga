import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { CARD_TEXTS, REPLY_TEXTS, type Texts } from './src/texts.ts';

const file = (name: string): string => fileURLToPath(new URL(name, import.meta.url));

/** Both pages are the same document with different words, so only one of them is written out. */
function onePageTwoTexts(): Plugin {
  return {
    name: 'one-page-two-texts',
    transformIndexHtml: {
      order: 'pre',
      handler(_html, { filename }) {
        const texts: Texts = filename.endsWith('reply.html') ? REPLY_TEXTS : CARD_TEXTS;
        return readFileSync(file('index.html'), 'utf8').replace(/\{\{(\w+)\}\}/g, (_mark, name: string) => {
          if (!(name in texts)) throw new Error(`index.html asks for {{${name}}}, which src/texts.ts does not have`);
          return texts[name as keyof Texts];
        });
      },
    },
  };
}

export default defineConfig({
  // Relative URLs, so the build works under any GitHub Pages repository name.
  base: './',
  plugins: [onePageTwoTexts()],
  build: {
    target: ['es2020', 'safari15', 'chrome90'],
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: { index: file('index.html'), reply: file('reply.html') } },
  },
  server: { port: 5178, strictPort: true },
  preview: { port: 5179, strictPort: true },
});
