import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSync } from 'esbuild';
import { JSDOM } from 'jsdom';

const models = [
  { id: 'auto-dealership', title: 'Enterprise Basic' },
  { id: 'popular-dealership', title: 'Enterprise Expert' },
  { id: 'luxury-dealership', title: 'Enterprise Premium' },
];

for (const base of ['/', '/Sites-principal/']) {
  const code = buildSync({
    stdin: {
      contents: `import React from 'react'; import { createRoot } from 'react-dom/client'; import App from './sites/portal/src/App.jsx'; createRoot(document.getElementById('root')).render(React.createElement(App));`,
      resolveDir: process.cwd(), loader: 'jsx', sourcefile: 'portal-navigation.jsx',
    },
    bundle: true, platform: 'browser', format: 'iife', write: false, logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': JSON.stringify(base), 'process.env.NODE_ENV': '"production"' },
  }).outputFiles[0].text;
  for (const origin of ['http://localhost:5173', 'http://192.168.1.5:5173', 'https://carlswilson22.github.io']) {
    test(`links de demonstração abrem os modelos em ${origin}${base}`, async () => {
      const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: origin + base, runScripts: 'dangerously', pretendToBeVisual: true });
      try {
        dom.window.eval(code);
        const deadline = Date.now() + 3000;
        while (!dom.window.document.querySelector('main') && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
        const document = dom.window.document;
        assert.equal(document.querySelectorAll('.model-card').length, 3);
        assert(!document.body.textContent.includes('Mais escolhido'));
        for (const model of models) {
          const card = document.getElementById(`model-${model.id}`).closest('.model-card');
          const link = [...card.querySelectorAll('a')].find(item => item.textContent.includes('Ver demonstração'));
          assert(link, `Falta o link de ${model.title}`);
          assert.equal(link.href, new URL(`${base}${model.id}/`, origin).href);
          assert(!link.hasAttribute('aria-haspopup'), 'Link direto não deve anunciar modal');
          let prevented = true;
          document.addEventListener('click', event => { prevented = event.defaultPrevented; event.preventDefault(); }, { once: true });
          link.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
          assert.equal(prevented, false, 'A navegação nativa do link não deve ser bloqueada');
          assert.equal(document.querySelector('[role="dialog"]'), null);
        }
      } finally { dom.window.close(); }
    });
  }
}
