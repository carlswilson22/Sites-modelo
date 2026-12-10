import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { canAccessMerchantRoute } from '../src/utils/merchantAccess.js';
import { validateStoreImageFile } from '../src/utils/storeImages.js';
import {
  formatCurrencyFromCents,
  getDemoStoreBilling,
  getDemoStoreProfile,
  isValidCnpj,
  isValidGoogleMapsUrl,
  isValidHttpsUrl,
  maskBrPhoneInput,
  maskCepInput,
  maskCnpjInput,
  resolveStoreMapData,
  saveDemoStoreProfile,
  validateStoreForm
} from '../src/utils/storeProfile.js';

const require = createRequire(import.meta.url);

function setupDom(url = 'http://localhost/') {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url, pretendToBeVisual: true });
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    navigator: globalThis.navigator,
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
    HTMLElement: globalThis.HTMLElement,
    Node: globalThis.Node,
    fetch: globalThis.fetch,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  globalThis.localStorage = dom.window.localStorage;
  globalThis.sessionStorage = dom.window.sessionStorage;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.Node = dom.window.Node;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  return {
    dom,
    restore() {
      dom.window.close();
      globalThis.window = prev.window;
      globalThis.document = prev.document;
      Object.defineProperty(globalThis, 'navigator', { value: prev.navigator, configurable: true });
      globalThis.localStorage = prev.localStorage;
      globalThis.sessionStorage = prev.sessionStorage;
      globalThis.HTMLElement = prev.HTMLElement;
      globalThis.Node = prev.Node;
      globalThis.fetch = prev.fetch;
      globalThis.IS_REACT_ACT_ENVIRONMENT = prev.IS_REACT_ACT_ENVIRONMENT;
    }
  };
}

function loadStoreViewModule({ demoMode }) {
  const source = `
    import React from 'react';
    import { AuthProvider } from './packages/merchant-core/src/context/AuthContext.jsx';
    import { TierProvider } from './packages/merchant-core/src/context/TierContext.jsx';
    import { StoreView } from './packages/merchant-core/src/pages/StoreView.jsx';
    import { MerchantSidebar } from './packages/merchant-core/src/components/layout/MerchantSidebar.jsx';
    export { AuthProvider, TierProvider, StoreView, MerchantSidebar };
  `;
  const compiled = buildSync({
    stdin: { contents: source, resolveDir: process.cwd(), loader: 'jsx' },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    logLevel: 'silent',
    external: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    loader: { '.css': 'empty', '.jpg': 'dataurl' },
    define: {
      'import.meta.env.VITE_MERCHANT_DEMO': JSON.stringify(demoMode ? 'true' : 'false')
    }
  });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', compiled.outputFiles[0].text)(require, mod, mod.exports);
  return { React, createRoot, act, ...mod.exports };
}

const wait = async (check, label, timeout = 3000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const val = check();
    if (val) return val;
    await new Promise(r => setTimeout(r, 15));
  }
  throw new Error(`Tempo esgotado aguardando: ${label}`);
};

test('Aba Loja (store) está ativa nos pacotes 1, 2 e 3 para toda a equipe e negada para visitante/cliente', () => {
  for (const tier of [1, 2, 3]) {
    for (const role of ['proprietario', 'gerente', 'atendente']) {
      assert.equal(canAccessMerchantRoute('store', tier, role), true);
    }
    assert.equal(canAccessMerchantRoute('store', tier, 'cliente'), false);
    assert.equal(canAccessMerchantRoute('store', tier, 'visitante'), false);
  }
});

test('Máscaras, validação estrita, mapa seguro e formatação monetária funcionam corretamente', () => {
  assert.equal(maskCnpjInput('11222333000181'), '11.222.333/0001-81');
  assert.equal(isValidCnpj('11.222.333/0001-81'), true);
  assert.equal(isValidCnpj('11.111.111/1111-11'), false);
  assert.equal(maskCepInput('71200030'), '71200-030');
  assert.equal(maskBrPhoneInput('61999998888'), '(61) 99999-8888');
  assert.equal(formatCurrencyFromCents(null), 'Valor não informado');
  assert.match(formatCurrencyFromCents(19700), /R\$\s*197,00/);

  assert.equal(isValidHttpsUrl('javascript:alert(1)'), false);
  assert.equal(isValidHttpsUrl('https://instagram.com/loja'), true);
  assert.equal(isValidGoogleMapsUrl('https://evil.example/maps'), false);
  assert.equal(isValidGoogleMapsUrl('https://www.google.com/maps/place/Brasilia'), true);

  assert.match(validateStoreImageFile({ name: 'logo.svg', type: 'image/svg+xml', size: 100 }), /SVG não é permitido/);
  assert.equal(validateStoreImageFile({ name: 'logo.webp', type: 'image/webp', size: 100 }), '');

  const noLoc = resolveStoreMapData({});
  assert.equal(noLoc.hasLocation, false);

  const withLoc = resolveStoreMapData({
    address_street: 'SIA Trecho 3',
    address_number: '100',
    address_city: 'Brasília',
    address_state: 'DF',
    address_zip: '71200-030'
  });
  assert.equal(withLoc.hasLocation, true);
  assert.ok(withLoc.externalUrl.startsWith('https://www.google.com/maps/search/'));
  assert.ok(withLoc.embedUrl.startsWith('https://www.google.com/maps?q=') && withLoc.embedUrl.includes('output=embed'));

  const errors = validateStoreForm({
    cnpj: '11.222.333/0001-99',
    maps_url: 'http://google.com/maps',
    social_links: { instagram: 'javascript:alert(1)' },
    business_hours: {
      seg: { closed: false, open: '19:00', close: '08:00' },
      ter: { closed: true }, qua: { closed: true }, qui: { closed: true }, sex: { closed: true }, sab: { closed: true }, dom: { closed: true }
    },
    differentials: Array(9).fill('Diferencial')
  });
  assert.ok(errors.cnpj && errors.maps_url && errors.social_instagram && errors.hours_seg && errors.differentials);
});

test('Modo demonstração isola dados por storeKey e mantém valores rotulados como demonstração', () => {
  const ctx = setupDom();
  try {
    saveDemoStoreProfile('autoelite', { store_name: 'Loja Alpha', version: 1 });
    assert.equal(getDemoStoreProfile('autoelite').store_name, 'Loja Alpha');
    assert.equal(getDemoStoreProfile('drivenow', { nome: 'Loja Beta' }).store_name, 'Loja Beta');
    const demoBill = getDemoStoreBilling(2);
    assert.equal(demoBill.billing_label, 'valores de exemplo (demonstração)');
  } finally {
    ctx.restore();
  }
});

test('StoreView em modo demonstração: somente proprietário vê Plano/Faturas e mapa exibe link + iframe após localização', async () => {
  const ctx = setupDom();
  try {
    const { React, createRoot, act, AuthProvider, TierProvider, StoreView, MerchantSidebar } = loadStoreViewModule({ demoMode: true });

    for (const [role, expectBilling] of [['proprietario', true], ['gerente', false], ['atendente', false]]) {
      sessionStorage.setItem('store_access_autoelite', JSON.stringify({
        storeKey: 'autoelite',
        expiresAt: Date.now() + 3600000,
        user: { id: 1, name: role, email: `${role}@demo.invalid`, role, demo: true }
      }));

      const rootEl = document.getElementById('root');
      const root = createRoot(rootEl);
      await act(async () => {
        root.render(
          React.createElement(AuthProvider, { storeKey: 'autoelite' },
            React.createElement(TierProvider, { tier: 2 },
              React.createElement('div', null,
                React.createElement(MerchantSidebar, { activeTab: 'store', onSelectTab: () => {}, isOpen: false }),
                React.createElement(StoreView, { storeKey: 'autoelite', dealership: { nome: 'Loja Demo' } })
              )
            )
          )
        );
      });

      await wait(() => document.querySelector('[data-merchant-store] input'), `StoreView (${role})`);
      assert.ok(document.body.textContent.includes('Loja'));
      const billingEl = document.querySelector('[data-store-billing]');
      assert.equal(Boolean(billingEl), expectBilling, `Visibilidade de cobrança incorreta para ${role}`);

      if (expectBilling) {
        assert.ok(billingEl.textContent.includes('valores de exemplo (demonstração)'));
        assert.ok(billingEl.textContent.includes('Enterprise Expert'));
      }

      await act(async () => { root.unmount(); });
    }
  } finally {
    ctx.restore();
  }
});

test('StoreView em modo real: exibe erro/retentar, conflito 409, oculta cobrança para gerente e formata "Valor não informado" ao proprietário', async () => {
  const ctx = setupDom('http://localhost:3000/');
  try {
    const { React, createRoot, act, AuthProvider, TierProvider, StoreView } = loadStoreViewModule({ demoMode: false });

    // 1) Erro de carregamento -> botão Tentar novamente -> sucesso para gerente (sem chamada a /store/billing)
    let profileCalls = 0;
    let billingCalls = 0;
    globalThis.fetch = async (url, init = {}) => {
      const target = String(url);
      if (target.endsWith('/auth/me')) {
        return new Response(JSON.stringify({ user: { id: 2, name: 'Gerente', email: 'gerente@loja.com', role: 'gerente' } }), { status: 200 });
      }
      if (target.endsWith('/store/profile') && (!init.method || init.method === 'GET')) {
        profileCalls += 1;
        if (profileCalls === 1) return new Response(JSON.stringify({ error: 'Servidor temporariamente indisponível.' }), { status: 503 });
        return new Response(JSON.stringify({
          store_name: 'Revenda Real',
          address_city: 'Curitiba',
          address_state: 'PR',
          business_hours: {},
          social_links: {},
          differentials: [],
          media: { logo: null, favicon: null, cover: null, gallery: [] },
          version: 1
        }), { status: 200 });
      }
      if (target.endsWith('/store/billing')) {
        billingCalls += 1;
        return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 });
      }
      return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
    };

    const rootEl = document.getElementById('root');
    const root = createRoot(rootEl);
    await act(async () => {
      root.render(
        React.createElement(AuthProvider, { storeKey: 'apexluxury' },
          React.createElement(TierProvider, { tier: 1 },
            React.createElement(StoreView, { storeKey: 'apexluxury' })
          )
        )
      );
    });

    await wait(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('Tentar novamente')), 'botão Tentar novamente');
    const retryBtn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Tentar novamente'));
    await act(async () => { retryBtn.click(); });

    await wait(() => document.querySelector('[data-store-map-preview]'), 'preview conjunto mapa e link');
    assert.equal(billingCalls, 0, 'Gerente não deve requisitar /api/store/billing');
    assert.equal(document.querySelector('[data-store-billing]'), null);
    const mapPreview = document.querySelector('[data-store-map-preview]');
    assert.ok(mapPreview.querySelector('a[target="_blank"][rel="noopener noreferrer"]'));
    assert.ok(mapPreview.querySelector('iframe[referrerpolicy="no-referrer"][sandbox*="allow-scripts"]'));

    await act(async () => { root.unmount(); });

    // 2) Proprietário vê "Valor não informado" e trata conflito 409 ao salvar
    globalThis.fetch = async (url, init = {}) => {
      const target = String(url);
      if (target.endsWith('/auth/me')) {
        return new Response(JSON.stringify({ user: { id: 1, name: 'Dono', email: 'dono@loja.com', role: 'proprietario' } }), { status: 200 });
      }
      if (target.endsWith('/store/profile') && (!init.method || init.method === 'GET')) {
        return new Response(JSON.stringify({
          store_name: 'Revenda Real',
          business_hours: {},
          social_links: {},
          differentials: [],
          media: { logo: null, favicon: null, cover: null, gallery: [] },
          version: 1
        }), { status: 200 });
      }
      if (target.endsWith('/store/profile') && init.method === 'PUT') {
        return new Response(JSON.stringify({ error: 'Conflito de edição detectado.' }), { status: 409 });
      }
      if (target.endsWith('/store/billing')) {
        return new Response(JSON.stringify({
          readonly: true,
          billing_notice: 'Somente informativo.',
          tier: 1,
          package_id: 'basic',
          package_name: 'Enterprise Basic',
          package_amount_cents: null,
          addons: [],
          adjustments: [],
          total_cents: null,
          due_day: null,
          payment_method: null,
          payment_status: 'nao_informado',
          provider_contact: null,
          provider_updated_at: null,
          invoices: []
        }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    };

    const root2 = createRoot(rootEl);
    await act(async () => {
      root2.render(
        React.createElement(AuthProvider, { storeKey: 'drivenow' },
          React.createElement(TierProvider, { tier: 1 },
            React.createElement(StoreView, { storeKey: 'drivenow' })
          )
        )
      );
    });

    await wait(() => document.querySelector('[data-store-billing]'), 'seção cobrança do proprietário');
    const billingNode = document.querySelector('[data-store-billing]');
    assert.ok(billingNode.textContent.includes('Valor não informado'));
    assert.ok(billingNode.textContent.includes('Não informado'));

    // Altera nome da loja via input setter nativo e dispara submit para testar 409
    const nameInput = document.querySelector('[data-merchant-store] input[type="text"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    await act(async () => {
      setter.call(nameInput, 'Revenda Atualizada');
      nameInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    const saveForm = document.querySelector('form[data-merchant-store]');
    await act(async () => {
      saveForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });

    await wait(() => document.body.textContent.includes('Recarregar dados'), 'aviso de conflito 409');
    await act(async () => { root2.unmount(); });
  } finally {
    ctx.restore();
  }
});
