import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import { buildSync } from 'esbuild';

const SAMPLE_VEHICLE = {
  id: 1,
  marca: 'Chevrolet',
  nome: 'Chevrolet Tracker',
  versao: '1.2 Turbo Premier AT',
  categoria: 'suv',
  ano: '2023/2023',
  km: 22400,
  cambio: 'Automático',
  cor: 'Azul',
  combustivel: 'Flex',
  motor: '1.2 Turbo 3 cil.',
  potencia: '133 cv',
  preco: 138900,
  destaque: true,
  imagemPrincipal: '/images/placeholder-carro.jpg',
  opcionais: [
    'Teto Solar Panorâmico',
    'Alerta de Colisão Frontal com Frenagem Autônoma',
    'Blindagem Nível III-A',
    'Carregador por indução'
  ]
};

function relativeLuminance(hex) {
  const clean = hex.replace('#', '');
  const rgb = [0, 2, 4].map(i => parseInt(clean.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function contrastRatio(fgHex, bgHex) {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test('VehicleCardDetails remove pílulas/fundos coloridos, evita quebras e respeita regras nos 3 modelos', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { act } = require('react');
  const { createRoot } = require('react-dom/client');

  const saved = {
    window: globalThis.window, document: globalThis.document,
    HTMLElement: globalThis.HTMLElement, Node: globalThis.Node,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT
  };
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    Node: dom.window.Node,
    IS_REACT_ACT_ENVIRONMENT: true
  });

  try {
    const compiled = buildSync({
      stdin: {
        contents: `
          export { VehicleCardDetails } from './packages/merchant-core/src/components/common/VehicleCardDetails.jsx';
          export { ModelCard } from './sites/portal/src/components/ModelCard.jsx';
        `,
        resolveDir: process.cwd(),
        loader: 'jsx'
      },
      bundle: true,
      platform: 'node',
      format: 'cjs',
      write: false,
      logLevel: 'silent',
      loader: { '.css': 'empty', '.jpg': 'dataurl' },
      external: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
      define: { 'import.meta.env.BASE_URL': JSON.stringify('/') }
    });
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', compiled.outputFiles[0].text)(require, mod, mod.exports);

    const container = dom.window.document.getElementById('root');
    const root = createRoot(container);

    for (const themeVariant of ['classic', 'workspace', 'editorial']) {
      await act(async () => {
        root.render(React.createElement(
          'div',
          { 'data-store-theme': themeVariant },
          React.createElement(mod.exports.VehicleCardDetails, { vehicle: SAMPLE_VEHICLE, themeVariant })
        ));
      });

      const details = container.querySelector('[data-card-details]');
      assert.ok(details, `Card deve renderizar data-card-details em ${themeVariant}`);

      // 1. Nenhuma pílula nem fundo cinza/colorido e sem ícones nas informações do veículo
      const html = details.innerHTML;
      assert.equal(/rounded-full|var\(--store-muted\)|var\(--store-feature\)|bg-slate-|bg-gray-|bg-zinc-|bg-blue-|bg-amber-/.test(html), false, `${themeVariant}: não deve conter pílulas nem fundos cinza/coloridos`);
      assert.equal(details.querySelector('svg'), null, `${themeVariant}: informações e opcionais no card não devem exibir ícones`);

      // 2. Bloco principal 2x2: Ano, Quilometragem, Câmbio e Combustível
      const essential = details.querySelector('[data-card-layer="essential"]');
      assert.ok(essential.className.includes('grid-cols-2'), `${themeVariant}: bloco principal deve usar grid-cols-2`);
      assert.ok(essential.textContent.includes('2023/2023'));
      assert.ok(essential.textContent.includes('22.400 km'));
      assert.ok(essential.textContent.includes('Automático'));
      assert.ok(essential.textContent.includes('Flex'));
      const nowrapItems = [...essential.children].filter(node => node.className.includes('whitespace-nowrap'));
      assert.equal(nowrapItems.length, 2, `${themeVariant}: ano e km devem usar whitespace-nowrap`);

      // 3. Lista vertical compacta sem pílula, sem ícones, até 4 itens e sem "+N itens no anúncio"
      const optionsList = details.querySelector('ul[aria-label="Opcionais em destaque"]');
      const items = [...optionsList.querySelectorAll('li')];
      assert.equal(items.length, themeVariant === 'editorial' ? 3 : 4);
      assert.equal(optionsList.querySelector('svg'), null, `${themeVariant}: opcionais no card não devem exibir ícone de verificado`);
      assert.ok(items.every(li => li.className.includes('text-left') && !li.className.includes('rounded-full')));
      assert.ok(items[1].textContent.includes('Alerta de Colisão Frontal com Frenagem Autônoma'));
      assert.equal(/item no anúncio|itens no anúncio/i.test(details.textContent), false, `${themeVariant}: não deve exibir +N itens no anúncio`);

      if (themeVariant === 'editorial') {
        assert.equal(details.textContent.includes('Blindagem'), false, 'editorial não deve exibir referência de blindagem');
      }
    }

    // 5. Portal Hub ModelCard sem ícones de correto ao lado dos destaques
    await act(async () => {
      root.render(React.createElement(mod.exports.ModelCard, {
        model: {
          id: 'auto-dealership',
          title: 'Enterprise Basic',
          tagline: 'Vitrine direta',
          tier: 'Basic',
          badge: 'Pacote Basic',
          status: 'available',
          path: 'auto-dealership/',
          description: 'Descrição teste',
          features: ['Item 1', 'Item 2']
        }
      }));
    });
    const portalFeatures = container.querySelector('ul');
    assert.ok(portalFeatures);
    assert.equal(portalFeatures.querySelector('svg'), null, 'Destaques do Portal Hub não devem conter ícones SVG ao lado');

    await act(async () => { root.unmount(); });
  } finally {
    Object.assign(globalThis, saved);
    dom.window.close();
  }
});

test('Contraste WCAG AA das cores de texto e ação nos 3 temas da vitrine', () => {
  const css = fs.readFileSync('packages/merchant-core/src/styles/store-themes.css', 'utf8');
  assert.ok(css.includes('--store-action: #1759b5'));
  assert.ok(css.includes('--store-action: #285a76'));
  assert.ok(css.includes('--store-action: #8d560d'));

  const palettes = [
    { name: 'classic', surface: '#f5f9ff', ink: '#10243e', copy: '#415773', action: '#1759b5' },
    { name: 'workspace', surface: '#f6f8fa', ink: '#1d303e', copy: '#405565', action: '#285a76' },
    { name: 'editorial', surface: '#fffaf1', ink: '#372a19', copy: '#614d34', action: '#8d560d' }
  ];
  for (const p of palettes) {
    assert.ok(contrastRatio(p.ink, p.surface) >= 4.5, `${p.name}: contraste ink/surface < 4.5`);
    assert.ok(contrastRatio(p.copy, p.surface) >= 4.5, `${p.name}: contraste copy/surface < 4.5`);
    assert.ok(contrastRatio('#ffffff', p.action) >= 4.5, `${p.name}: contraste CTA branco/action < 4.5`);
  }
});
