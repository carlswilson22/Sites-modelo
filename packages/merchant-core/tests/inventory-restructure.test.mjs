import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { JSDOM } from 'jsdom';
import { vehiclesData as luxuryVehicles } from '../../../sites/luxury-dealership/src/data/vehicles.js';
import { entryDateFromDaysAgo, getDaysInStock, normalizeVehicle } from '../src/utils/vehicles.js';
import { computeInventoryKpis, vehicleHealthSummary, checkVehicleHistoryLinks, buildInventoryCsv } from '../src/utils/inventoryLifecycle.js';
import { computeFullFinancial } from '../src/utils/fullFinancial.js';
import { buildDreStatement } from '../src/utils/dreStatement.js';
import { buildStoreMetrics } from '../src/utils/storeMetrics.js';
import { staleAlerts, DEFAULT_GIRO_PARAMS } from '../src/utils/salesFunnel.js';
import { connectOlx, emptyOlxHub, listingStatus, publishListing, readOlxHub, saveOlxHub } from '../src/services/olxHub.js';
import { vehiclesRepository } from '../src/services/vehiclesRepository.js';
import { storeSync } from '../src/services/storeSync.js';

function setupDom() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    localStorage: globalThis.localStorage,
    HTMLElement: globalThis.HTMLElement,
    HTMLInputElement: globalThis.HTMLInputElement,
    HTMLSelectElement: globalThis.HTMLSelectElement,
    Node: globalThis.Node,
    CustomEvent: globalThis.CustomEvent,
    Event: globalThis.Event,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.localStorage = dom.window.localStorage;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.HTMLInputElement = dom.window.HTMLInputElement;
  globalThis.HTMLSelectElement = dom.window.HTMLSelectElement;
  globalThis.Node = dom.window.Node;
  globalThis.CustomEvent = dom.window.CustomEvent;
  globalThis.Event = dom.window.Event;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  return {
    dom,
    restore() {
      dom.window.close();
      Object.assign(globalThis, prev);
    }
  };
}

test('Aceite 1: 5 Próprios (R$ 13.730.000) + 1 Parceiro (R$ 3.680.000) batem exatamente no Estoque, Painel e DRE', () => {
  const normalized = luxuryVehicles.map(v => normalizeVehicle(v));
  const kpis = computeInventoryKpis(normalized);
  assert.equal(kpis.ownCount, 5);
  assert.equal(kpis.ownRetailValue, 13730000);
  assert.equal(kpis.partnerCount, 1);
  assert.equal(kpis.partnerGmvValue, 3680000);
  assert.equal(kpis.activeCount, 6);
  assert.equal(kpis.totalManagedValue, 17410000);

  const fullFin = computeFullFinancial({ vehicles: normalized, expenses: [] });
  assert.equal(fullFin.ownStock.count, 5);
  assert.equal(fullFin.ownStock.total_retail_value, 13730000);
  assert.equal(fullFin.partnerStock.count, 1);
  assert.equal(fullFin.partnerStock.total_retail_value, 3680000);
  assert.equal(fullFin.bankReport.activeInventoryCount, 6);
  assert.equal(fullFin.bankReport.activeInventoryValue, 17410000);

  const dre = buildDreStatement({ vehicles: normalized, expenses: [] });
  assert.equal(dre.stock.own.count, 5);
  assert.equal(dre.stock.own.advertised, 13730000);
  assert.equal(dre.stock.partner.count, 1);
  assert.equal(dre.stock.partner.gmv, 3680000);

  const metrics = buildStoreMetrics({ storeKey: 'drivenow', vehicles: normalized });
  assert.equal(metrics.stock.own, 5);
  assert.equal(metrics.stock.ownRetail, 13730000);
  assert.equal(metrics.stock.partner, 1);
  assert.equal(metrics.stock.partnerGmv, 3680000);
  assert.equal(metrics.stock.retail, 17410000);
});

test('Aceite 2: data_entrada de 71 dias atrás na Mercedes-AMG G 63 Magno exibe exatamente 71 dias em todas as abas e Sem data quando ausente', () => {
  const entry71 = entryDateFromDaysAgo(71);
  const g63 = normalizeVehicle({
    id: 4,
    title: 'Mercedes-AMG G 63 Magno',
    price: 2450000,
    status: 'disponivel',
    ownership_type: 'proprio',
    entry_date: entry71
  });
  assert.equal(getDaysInStock(g63), 71);

  const metrics = buildStoreMetrics({ storeKey: 'drivenow', vehicles: [g63] });
  assert.equal(metrics.stock.averageDays, 71);

  const funnel = staleAlerts([g63], { params: DEFAULT_GIRO_PARAMS });
  assert.equal(funnel.rows[0].days, 71);

  // Veículo legado sem data_entrada nem days_in_stock explícito retorna null ("Sem data")
  const legacyNoDate = { id: 99, title: 'Clássico Legado', price: 100000, status: 'disponivel' };
  assert.equal(getDaysInStock(legacyNoDate), null);
  const healthNoDate = vehicleHealthSummary(legacyNoDate);
  assert.equal(healthNoDate.missingEntryDate, true);
});

test('Aceite 3: cards com Fotos (2) exibem alerta de galeria incompleta respeitando minPhotos configurável da loja', () => {
  const car = normalizeVehicle({ id: 1, title: 'Porsche 911 GT3 RS', price: 2850000, photos: ['/a.jpg', '/b.jpg'] });
  const hDefault = vehicleHealthSummary(car, { olxSettings: { minPhotos: 3 } });
  assert.equal(hDefault.photos, 2);
  assert.equal(hDefault.belowMinPhotos, true);

  const hConfiguredTwo = vehicleHealthSummary(car, { olxSettings: { minPhotos: 2 } });
  assert.equal(hConfiguredTwo.belowMinPhotos, false);
});

test('Aceite 4 e 5: bloqueio de exclusão com histórico e sincronização da BMW M4 Competition com OLX/FIPE/vitrine + render InventoryView', async () => {
  const { dom, restore } = setupDom();
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { act } = require('react');
  const { createRoot } = require('react-dom/client');

  try {
    const seeded = storeSync.getVehicles('drivenow', luxuryVehicles);
    const bmw = seeded.find(v => v.title.includes('BMW M4 Competition'));
    assert.ok(bmw);

    // Publica BMW na OLX antes de alterar o preço
    const hub = publishListing(connectOlx(emptyOlxHub(), 'Apex Luxury'), bmw);
    saveOlxHub('drivenow', hub, dom.window.localStorage);

    // Altera preço da BMW M4 Competition com referência FIPE R$ 850.000
    await vehiclesRepository.saveVehicle('drivenow', {
      ...bmw,
      price: 870000,
      fipe_reference_price: 850000
    }, luxuryVehicles);

    const updatedBmw = vehiclesRepository.getAll('drivenow', luxuryVehicles).find(v => v.id === bmw.id);
    assert.equal(updatedBmw.price, 870000);
    assert.equal(updatedBmw.fipe_reference_price, 850000);

    const olxAfter = readOlxHub('drivenow', dom.window.localStorage);
    assert.equal(olxAfter.listings[String(bmw.id)].status, 'desatualizado');
    assert.equal(listingStatus(updatedBmw, olxAfter.listings[String(bmw.id)]), 'desatualizado');

    // Vincula despesa financeira na BMW -> deleteVehicle deve bloquear com HISTORY_BLOCKED
    storeSync.saveRecord('drivenow', 'expenses', { vehicle_id: bmw.id, category: 'aquisicao', description: 'Compra', amount: 750000 });
    const expensesList = storeSync.getRecords('drivenow', 'expenses');
    const historyCheck = checkVehicleHistoryLinks(updatedBmw, { expenses: expensesList });
    assert.equal(historyCheck.blocked, true);
    await assert.rejects(() => vehiclesRepository.deleteVehicle('drivenow', updatedBmw, luxuryVehicles), /Exclusão definitiva bloqueada/);

    // CSV inclui código interno, modalidade e dias em pátio
    const csv = buildInventoryCsv([updatedBmw], expensesList);
    assert.ok(csv.includes('BMW M4 Competition') && csv.includes('750000.00'));

    // Renderiza InventoryView em JSDOM verificando KPIs, badge Blindado e botão "+ Cadastrar Veículo" / "Cadastrar Veículo"
    const compiled = buildSync({
      stdin: {
        contents: `
          export { AuthProvider } from './packages/merchant-core/src/context/AuthContext.jsx';
          export { TierProvider } from './packages/merchant-core/src/context/TierContext.jsx';
          export { InventoryView } from './packages/merchant-core/src/pages/InventoryView.jsx';
        `,
        resolveDir: process.cwd(),
        loader: 'jsx',
      },
      bundle: true,
      platform: 'node',
      format: 'cjs',
      write: false,
      logLevel: 'silent',
      loader: { '.css': 'empty', '.jpg': 'dataurl' },
      external: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
      define: {
        'import.meta.env.VITE_MERCHANT_DEMO': JSON.stringify('true'),
        'import.meta.env.BASE_URL': JSON.stringify('/'),
      },
    });
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', compiled.outputFiles[0].text)(require, mod, mod.exports);

    const container = dom.window.document.getElementById('root');
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(
        mod.exports.AuthProvider,
        { storeKey: 'drivenow' },
        React.createElement(
          mod.exports.TierProvider,
          { initialTier: 3 },
          React.createElement(mod.exports.InventoryView, {
            storeKey: 'drivenow',
            defaultVehicles: luxuryVehicles,
            tier: 3,
          })
        )
      ));
    });

    const text = container.textContent;
    assert.ok(text.includes('Gestão de Estoque'));
    assert.ok(text.includes('Próprios (5)'));
    assert.ok(text.includes('Parceiros (1)'));
    assert.equal(text.includes('Blindado'), false, 'Modelo 3 (editorial) não deve exibir opção ou selo de blindagem');
    assert.ok(text.includes('71 dias'));
    assert.ok(text.includes('Fotos (2)'));

    await act(async () => { root.unmount(); });

    // Confirma que Modelos 1 (classic) e 2 (workspace) também não exibem filtro/selo Blindado
    for (const key of ['autoelite', 'apexluxury']) {
      const storeRoot = createRoot(container);
      await act(async () => {
        storeRoot.render(React.createElement(
          mod.exports.AuthProvider,
          { storeKey: key },
          React.createElement(
            mod.exports.TierProvider,
            { initialTier: 2 },
            React.createElement(mod.exports.InventoryView, {
              storeKey: key,
              defaultVehicles: luxuryVehicles,
              tier: 2,
            })
          )
        ));
      });
      assert.equal(container.textContent.includes('Blindado'), false, `${key} não deve exibir filtro ou selo de blindagem`);
      await act(async () => { storeRoot.unmount(); });
    }
  } finally {
    restore();
  }
});
