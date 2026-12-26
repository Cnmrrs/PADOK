import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';

/**
 * Derleme çıktısındaki tüm dosyaları önbelleğe alan service worker'ı üretir.
 * Böylece oyun ilk açılıştan sonra internet olmadan da çalışır.
 */
function offlinePlugin(): Plugin {
  return {
    name: 'padok-offline',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const publicFiles = readdirSync('public');
      const files = [
        ...new Set(['./', 'index.html', ...Object.keys(bundle), ...publicFiles]),
      ].filter((f) => !f.endsWith('.map'));
      const template = readFileSync('src/app/service-worker.template.js', 'utf8');
      const hash = createHash('sha256').update(template).update(files.join('|'));
      for (const f of publicFiles) hash.update(readFileSync(`public/${f}`));
      for (const out of Object.values(bundle)) {
        hash.update(out.type === 'chunk' ? out.code : out.source);
      }
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template
          .replace('__VERSION__', hash.digest('hex').slice(0, 12))
          .replace('__FILES__', JSON.stringify(files)),
      });
    },
  };
}

/**
 * `--mode tek`: betik, stil, yazı tipi ve simge sayfanın içine gömülür.
 * Çıkan tek HTML dosyası sunucu olmadan, çift tıklamayla açılır.
 */
function singleFilePlugin(): Plugin {
  return {
    name: 'padok-tek-dosya',
    apply: 'build',
    enforce: 'post',
    // Vite'ın kendi son düzeltmeleri bitmeden gömülürse 3B görünüm yüklenmez.
    generateBundle: { order: 'post', handler(_options, bundle) {
      const page = bundle['index.html'];
      if (page?.type !== 'asset') throw new Error('index.html üretilmedi');
      let html = String(page.source);
      const put = (pattern: RegExp, text: string): void => {
        if (!pattern.test(html)) throw new Error(`Sayfada bulunamadı: ${pattern}`);
        html = html.replace(pattern, () => text);
      };
      for (const [name, out] of Object.entries(bundle)) {
        if (name === 'index.html') continue;
        const file = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (out.type === 'chunk') {
          put(new RegExp(`<script[^>]*${file}[^>]*></script>`), `<script type="module">${out.code.replace(/<\/(?=script)/gi, '<\\/').replace(/<!--/g, '<\\!--')}</script>`);
        } else if (name.endsWith('.css')) {
          put(new RegExp(`<link[^>]*${file}[^>]*>`), `<style>${String(out.source)}</style>`);
        } else {
          throw new Error(`Gömülemeyen dosya: ${name}`);
        }
        delete bundle[name];
      }
      const icon = readFileSync('public/icon.svg').toString('base64');
      put(/\.\/icon\.svg/, `data:image/svg+xml;base64,${icon}`);
      put(/\s*<link rel="manifest"[^>]*>/, '');
      if (html.includes('__VITE_PRELOAD__')) throw new Error('Vite yer tutucusu dosyada kaldı');
      page.source = html;
    } },
  };
}

// Kayıtlar tarayıcıda adres+port bazında tutulur. Geliştirme ve yayın sunucusu
// aynı sabit portu kullanır ki kayıtlar "kaybolmuş" görünmesin.
const PORT = 5273;

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [mode === 'tek' ? singleFilePlugin() : offlinePlugin()],
  ...(mode === 'tek' && {
    publicDir: false as const,
    build: {
      outDir: 'dist-tek',
      assetsInlineLimit: () => true,
      rolldownOptions: { output: { codeSplitting: false } },
    },
  }),
  server: { port: PORT, strictPort: true },
  preview: { port: PORT, strictPort: true },
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 60_000 },
}));
