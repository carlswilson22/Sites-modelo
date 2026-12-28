import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { JSDOM } from 'jsdom';
import { summarizeVehicleFinancial } from '../src/utils/financial.js';
import { normalizeVehicle, hasDepositReceipt } from '../src/utils/vehicles.js';
import { formatCurrency } from '../src/utils/formatters.js';
import { buildDreStatement } from '../src/utils/dreStatement.js';
import { computeFullFinancial } from '../src/utils/fullFinancial.js';
import { storeIsoDate } from '../src/utils/exportNaming.js';
import { vehiclesRepository } from '../src/services/vehiclesRepository.js';
import { generateDemoContract } from '../src/utils/contractDemoStore.js';
import { saveDemoStoreProfile } from '../src/utils/storeProfile.js';

const require = createRequire(import.meta.url);

test('summarizeVehicleFinancial reconhece sale_price vindo da API para venda confirmada', () => {
  const vehicle = { id: 10, status: 'vendido', price: 100000, sale_price: 94000 };
  const expenses = [{ vehicle_id: 10, category: 'compra', amount: 80000 }];
  const summary = summarizeVehicleFinancial(vehicle, expenses);
  assert.equal(summary.hasConfirmedSale, true);
  assert.equal(summary.salePrice, 94000);
  assert.equal(summary.profit, 14000);
});

test('normalizeVehicle converte year/ano numérico para string segura em ordenação', () => {
  const v = normalizeVehicle({ id: 1, title: 'Modelo X', year: 2024, price: 80000 });
  assert.equal(typeof v.ano, 'string');
  assert.equal(v.ano, '2024');
  assert.equal(v.ano.localeCompare('2023') > 0, true);
});

test('formatCurrency não retorna NaN quando valor for inválido', () => {
  assert.equal(formatCurrency(NaN), 'R$ 0');
  assert.equal(formatCurrency(undefined), 'R$ 0');
});

test('categoria aquisicao entra no CMV da DRE/Financeiro e lancamento cancelado é ignorado', () => {
  const vehicles = [
    { id: 1, title: 'Sedan Teste', price: 100000, status: 'vendido', sale_price: 100000, sold_at: '2026-12-10T12:00:00Z', ownership_type: 'proprio' }
  ];
  const expenses = [
    { vehicle_id: 1, category: 'aquisicao', amount: 75000, status: 'pago' },
    { vehicle_id: 1, category: 'preparacao', amount: 5000, status: 'pago' },
    { vehicle_id: 1, category: 'aquisicao', amount: 50000, status: 'cancelado' }
  ];
  const dre = buildDreStatement({
    vehicles,
    expenses,
    params: {},
    period: { id: 'custom', start: '2026-12-01', end: '2026-12-31' },
    now: Date.parse('2026-12-17T12:00:00Z')
  });
  assert.equal(dre.lines.find(l => l.id === 'cmv').value, -80000);
  assert.equal(dre.lines.find(l => l.id === 'gross-profit').value, 20000);

  const fin = computeFullFinancial({ vehicles, expenses });
  assert.equal(fin.salesMetrics.totalRealizedProfit, 20000);
});

test('storeIsoDate mantém data de Brasília na janela 21:00–23:59 BRT (00:00–02:59 UTC)', () => {
  assert.equal(storeIsoDate('2026-12-14T02:30:00Z'), '2026-12-13');
});

test('FormDraftBanner executa confirmDiscard ao clicar em Descartar rascunho e DashboardView respeita RBAC', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const saved = {
    window: globalThis.window, document: globalThis.document, confirm: globalThis.confirm,
    localStorage: globalThis.localStorage, sessionStorage: globalThis.sessionStorage,
    HTMLElement: globalThis.HTMLElement, Node: globalThis.Node,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT
  };
  dom.window.confirm = () => true;
  Object.assign(globalThis, {
    window: dom.window, document: dom.window.document, confirm: () => true,
    localStorage: dom.window.localStorage, sessionStorage: dom.window.sessionStorage,
    HTMLElement: dom.window.HTMLElement, Node: dom.window.Node,
    IS_REACT_ACT_ENVIRONMENT: true
  });

  try {
    const React = require('react');
    const { act } = require('react');
    const { createRoot } = require('react-dom/client');
    const compiled = buildSync({
      stdin: {
        contents: `
          export { AuthProvider } from './packages/merchant-core/src/context/AuthContext.jsx';
          export { TierProvider } from './packages/merchant-core/src/context/TierContext.jsx';
          export { DashboardView } from './packages/merchant-core/src/pages/DashboardView.jsx';
          export { FormDraftBanner } from './packages/merchant-core/src/components/common/FormDraftBanner.jsx';
          export { useFormDraft } from './packages/merchant-core/src/hooks/useFormDraft.js';
        `,
        resolveDir: process.cwd(),
        loader: 'jsx'
      },
      bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent',
      loader: { '.css': 'empty', '.jpg': 'dataurl' },
      external: ['react', 'react-dom', 'react-dom/client', 'lucide-react', 'jspdf'],
      define: { 'import.meta.env.VITE_MERCHANT_DEMO': JSON.stringify('true') }
    });
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', compiled.outputFiles[0].text)(require, mod, mod.exports);

    const emptyBase = { val: '' };
    function DraftHarness() {
      const [val, setVal] = React.useState('');
      const { hasDraft, confirmDiscard } = mod.exports.useFormDraft({
        storeKey: 'autoelite', formId: 'teste_descarte', recordId: 'novo',
        value: { val }, baseline: emptyBase, debounceMs: 0, onRestore: v => setVal(v.val || '')
      });
      return React.createElement('div', null,
        React.createElement(mod.exports.FormDraftBanner, {
          hasDraft,
          onDiscard: () => { confirmDiscard(); setVal(''); }
        }),
        React.createElement('button', { type: 'button', 'data-fill': '1', onClick: () => setVal('Rascunho') }, 'Fill'),
        React.createElement('span', { 'data-val': '1' }, val)
      );
    }

    const container = dom.window.document.getElementById('root');
    const root = createRoot(container);
    await act(async () => { root.render(React.createElement(DraftHarness)); });
    await act(async () => { container.querySelector('[data-fill="1"]').click(); });
    await act(async () => { await new Promise(r => setTimeout(r, 20)); });
    assert.ok(container.querySelector('[data-draft-banner]'), 'Banner de rascunho deve aparecer');
    await act(async () => { container.querySelector('[data-draft-banner] button').click(); });
    assert.equal(container.querySelector('[data-draft-banner]'), null, 'Banner deve sumir após descartar rascunho');
    assert.equal(container.querySelector('[data-val="1"]').textContent, '');
    await act(async () => { root.unmount(); });

    const sampleVehicles = [{ id: 1, title: 'Pulse', status: 'vendido', price: 89000, sold_at: new Date().toISOString(), ownership_type: 'proprio' }];

    // Atendente não vê Margem bruta nem Capital imobilizado nem DRE
    dom.window.sessionStorage.setItem('store_access_autoelite', JSON.stringify({
      storeKey: 'autoelite', user: { id: 3, name: 'Atendente', email: 'atendente@demo.invalid', role: 'atendente', demo: true }, expiresAt: Date.now() + 3600000, lastSeenAt: Date.now()
    }));
    const attRoot = createRoot(container);
    await act(async () => {
      attRoot.render(React.createElement(
        mod.exports.TierProvider, { tier: 3 },
        React.createElement(mod.exports.AuthProvider, { storeKey: 'autoelite', idleTimeoutMs: 0 },
          React.createElement(mod.exports.DashboardView, { storeKey: 'autoelite', defaultVehicles: sampleVehicles })
        )
      ));
    });
    assert.equal(container.textContent.includes('Margem bruta (R$)'), false);
    assert.equal(container.textContent.includes('Capital imobilizado'), false);
    assert.equal(container.textContent.includes('Margem / Resultado DRE'), false);
    await act(async () => { attRoot.unmount(); });

    // Proprietário em Tier 3 vê Resultado DRE e Capital imobilizado
    dom.window.sessionStorage.setItem('store_access_autoelite', JSON.stringify({
      storeKey: 'autoelite', user: { id: 1, name: 'Proprietário', email: 'proprietario@demo.invalid', role: 'proprietario', demo: true }, expiresAt: Date.now() + 3600000, lastSeenAt: Date.now()
    }));
    const ownRoot = createRoot(container);
    await act(async () => {
      ownRoot.render(React.createElement(
        mod.exports.TierProvider, { tier: 3 },
        React.createElement(mod.exports.AuthProvider, { storeKey: 'autoelite', idleTimeoutMs: 0 },
          React.createElement(mod.exports.DashboardView, { storeKey: 'autoelite', defaultVehicles: sampleVehicles })
        )
      ));
    });
    assert.equal(container.textContent.includes('Margem / Resultado DRE'), true);
    assert.equal(container.textContent.includes('Capital imobilizado'), true);
    await act(async () => { ownRoot.unmount(); });
  } finally {
    Object.assign(globalThis, saved);
    dom.window.close();
  }
});

test('veículo reservado permite alternar flag de recibo de sinal e emissão de recibo marca automaticamente', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
  const prev = { window: globalThis.window, localStorage: globalThis.localStorage, CustomEvent: globalThis.CustomEvent };
  globalThis.window = dom.window;
  globalThis.localStorage = dom.window.localStorage;
  globalThis.CustomEvent = dom.window.CustomEvent;
  try {
    const seed = [{
      id: 77, title: 'Corolla Cross', brand: 'Toyota', version: 'XRE', year: '2024/2024',
      km: 12000, price: 165000, color: 'Branco', fuel: 'Flex', plate: 'ABC1D23',
      status: 'disponivel', ownership_type: 'proprio', entry_date: '2026-12-01'
    }];

    const afterReserve = await vehiclesRepository.transitionStatus('loja-sinal', seed[0], {
      action: 'reservar', client_name: 'Maria', deposit_amount: 5000, has_deposit_receipt: false
    }, seed);
    let car = afterReserve.find(v => v.id === 77);
    assert.equal(hasDepositReceipt(car), false);

    const afterToggle = await vehiclesRepository.toggleDepositReceipt('loja-sinal', car, true, seed);
    car = afterToggle.find(v => v.id === 77);
    assert.equal(hasDepositReceipt(car), true);

    const afterUnmark = await vehiclesRepository.toggleDepositReceipt('loja-sinal', car, false, seed);
    car = afterUnmark.find(v => v.id === 77);
    assert.equal(hasDepositReceipt(car), false);

    // Emissão formal de recibo_sinal marca has_deposit_receipt = true automaticamente
    saveDemoStoreProfile('loja-sinal', {
      legal_name: 'Loja Teste Ltda',
      cnpj: '12.345.678/0001-95',
      responsible_name: 'Responsável Teste',
      address_street: 'Rua Teste',
      address_number: '100',
      address_city: 'Brasília',
      address_state: 'DF',
      address_zip: '70000-000'
    });
    const emitted = generateDemoContract('loja-sinal', {
      defaultVehicles: seed,
      payload: {
        documentType: 'recibo_sinal',
        buyer: {
          mode: 'new', name: 'Comprador Sinal', cpfCnpj: '529.982.247-25', phone: '(61) 99999-8888',
          address: { zip: '70000-000', street: 'Av Central', number: '10', neighborhood: 'Centro', city: 'Brasília', state: 'DF' }
        },
        vehicle: {
          vehicleId: 77, source: 'stock', brand: 'Toyota', model: 'Corolla Cross', title: 'Corolla Cross',
          version: 'XRE', yearFab: '2024', yearModel: '2024', plate: 'ABC1D23',
          renavam: '00639884962', chassis: '9BRB33BE6P1000001', color: 'Branco', fuel: 'Flex', km: 12000, keysCount: 2
        },
        commercial: { totalCents: 16500000, depositCents: 500000, depositDate: '2026-12-28', paymentMethod: 'pix', balanceDueDate: '2026-12-30' },
        closing: { signatureDate: '2026-12-28', signaturePlace: 'Brasília/DF', jurisdictionForum: 'Brasília/DF', witnesses: [] }
      }
    });
    assert.equal(emitted.vehicleStatusUpdate.newStatus, 'reservado');
    const updatedList = await vehiclesRepository.getAll('loja-sinal', seed);
    assert.equal(hasDepositReceipt(updatedList.find(v => v.id === 77)), true);
  } finally {
    globalThis.window = prev.window;
    globalThis.localStorage = prev.localStorage;
    globalThis.CustomEvent = prev.CustomEvent;
    dom.window.close();
  }
});
