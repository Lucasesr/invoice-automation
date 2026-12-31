import { defineConfig, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = '/demos/invoice-automation/';

/** Paleta e idioma resolvidos inline no <head>, antes do CSS (sem flash de cor). */
function inlineBootstrap(): Plugin {
  return {
    name: 'inline-bootstrap',
    transformIndexHtml(html) {
      const js = readFileSync(path.resolve(here, '../packages/tokens/bootstrap.js'), 'utf8');
      return html.replace('<!--BOOTSTRAP-->', () => `<script>${js}</script>`);
    },
  };
}

export default defineConfig({
  root: here,
  base: BASE,
  plugins: [vue(), inlineBootstrap()],
  build: {
    outDir: path.resolve(here, process.env.VITE_OUT_DIR ?? '../dist-web'),
    emptyOutDir: true,
    target: 'es2022',
    cssCodeSplit: false,
    sourcemap: false,
    assetsInlineLimit: 0,
  },
  server: { port: 4760, strictPort: true, host: '127.0.0.1', fs: { allow: [path.resolve(here, '..')] } },
  preview: { port: 4760, strictPort: true, host: '127.0.0.1' },
});
