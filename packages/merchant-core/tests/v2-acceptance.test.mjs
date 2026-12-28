import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';

import { buildExportFilename, resolveStoreDisplayName, storeIsoDate } from '../src/utils/exportNaming.js';
import { getStoreCapabilities } from '../src/utils/storeCapabilities.js';
import { clearFormDraft, readFormDraft, sanitizeDraftData, writeFormDraft } from '../src/utils/draftStorage.js';
import { recommendedPhotoAngles } from '../src/utils/inventoryLifecycle.js';
import { buildVehicleSpecSheetHtml } from '../src/utils/vehicleSpecSheet.js';
import { evaluateFipeProposal, buildClientProposal } from '../src/utils/fipeEvaluation.js';
import { buildDashboardPdfBlob, buildFipeProposalPdfBlob, buildLgpdPdfBlob } from '../src/utils/pdfReport.js';
import { staleAlerts } from '../src/utils/salesFunnel.js';
import { entryDateFromDaysAgo } from '../src/utils/vehicles.js';
import { buildStoreMetrics, dashboardCsv, saleRecords } from '../src/utils/storeMetrics.js';
import { demoTools } from '../src/services/demoTools.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, val) => { map.set(key, String(val)); },
    removeItem: key => { map.delete(key); }
  };
}

test('Padronização de nomes de exportação reflete loja/modelo dinâmico e data America/Sao_Paulo', () => {
  const fixedNow = new Date('2026-12-24T18:00:00Z');
  assert.equal(storeIsoDate(fixedNow), '2026-12-24');

  const cases = [
    ['autoelite', undefined, 'Enterprise Basic', 'enterprise-basic_painel-executivo_mes_2026-12-24.pdf'],
    ['apexluxury', undefined, 'Enterprise Expert', 'enterprise-expert_painel-executivo_mes_2026-12-24.pdf'],
    ['drivenow', undefined, 'Enterprise Premium', 'enterprise-premium_painel-executivo_mes_2026-12-24.pdf'],
    ['drivenow', { nome: 'São Paulo Motors' }, 'São Paulo Motors', 'sao-paulo-motors_painel-executivo_mes_2026-12-24.pdf']
  ];
  for (const [storeKey, dealership, expectedName, expectedFile] of cases) {
    assert.equal(resolveStoreDisplayName(dealership, storeKey), expectedName);
    assert.equal(
      buildExportFilename({ dealership, storeKey, docType: 'painel-executivo', periodLabel: 'mes', ext: 'pdf', now: fixedNow }),
      expectedFile
    );
  }
});

test('Capacidades por modelo: blindagem desativada em todos os modelos e ficha sem item de blindagem', () => {
  assert.equal(getStoreCapabilities('autoelite').supportsArmoring, false);
  assert.equal(getStoreCapabilities('apexluxury').supportsArmoring, false);
  assert.equal(getStoreCapabilities('drivenow').supportsArmoring, false);

  assert.equal(recommendedPhotoAngles().some(a => a.label.includes('Blindagem')), false);

  const car = { marca: 'Mercedes-Benz', title: 'G 63', armored: true, armored_data: { level: 'III-A' }, price: 2450000 };
  assert.equal(buildVehicleSpecSheetHtml(car).includes('Blindagem'), false);
});

test('Rascunhos isolam por loja/formulário/registro, filtram base64 pesado e tratam QuotaExceededError', () => {
  const storage = createMemoryStorage();
  const payload = { title: 'Porsche 911', huge: 'data:image/png;base64,' + 'A'.repeat(2500), safe: 'ok' };
  const cleaned = sanitizeDraftData(payload);
  assert.equal(cleaned.title, 'Porsche 911');
  assert.equal(cleaned.huge, '');

  assert.equal(writeFormDraft('autoelite', 'vehicle_form', 'novo', { title: 'Civic' }, storage).ok, true);
  assert.equal(readFormDraft('drivenow', 'vehicle_form', 'novo', storage), null);
  assert.equal(readFormDraft('autoelite', 'vehicle_form', '42', storage), null);
  assert.equal(readFormDraft('autoelite', 'vehicle_form', 'novo', storage).data.title, 'Civic');

  clearFormDraft('autoelite', 'vehicle_form', 'novo', storage);
  assert.equal(readFormDraft('autoelite', 'vehicle_form', 'novo', storage), null);

  const fullStorage = {
    getItem: () => null,
    setItem: () => { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; },
    removeItem: () => {}
  };
  const fail = writeFormDraft('autoelite', 'leads', 'novo', { name: 'Teste' }, fullStorage);
  assert.equal(fail.ok, false);
  assert.equal(fail.quotaExceeded, true);
});

test('Precificador FIPE: modos mudam resultado real e Visão Cliente bloqueia campos internos', async () => {
  const baseInput = {
    fipePrice: 200000,
    salePrice: 200000,
    targetMarginPct: 12,
    minMarginPct: 6,
    debts: 0,
    costs: {
      preparation: 3000,
      documentation: 1200,
      otherCosts: 500,
      capitalMonthlyRatePercent: 1.5,
      expectedDaysInStock: 45,
      sellerCommissionMode: 'percent',
      sellerCommissionValue: 2,
      taxesPercent: 2
    },
    internalNotes: 'COMENTARIO CONFIDENCIAL DA LOJA'
  };
  const cap = evaluateFipeProposal({ ...baseInput, mode: 'captacao' });
  const consig = evaluateFipeProposal({ ...baseInput, mode: 'consignacao', consignmentFeePct: 8 });
  const est = evaluateFipeProposal({ ...baseInput, mode: 'estoque', investedCost: 165000, giroDiscountPct: 5 });

  assert.ok(cap.maxPurchasePrice > 0);
  assert.ok(consig.ownerPayout > 0 && consig.consignmentCommission > 0);
  assert.ok(est.suggestedReprice < baseInput.fipePrice);

  const clientProp = buildClientProposal(
    { ...baseInput, brand: 'BMW', model: '320i', approvedNotes: 'Inclui revisão completa.', validityDays: 5 },
    cap,
    { storeName: 'Enterprise Expert' }
  );
  const pdfBlob = buildFipeProposalPdfBlob({ proposal: clientProp, storeName: 'Enterprise Expert', themeVariant: 'workspace' });
  const header = Buffer.from(await pdfBlob.arrayBuffer()).toString('latin1', 0, 5);
  assert.equal(header, '%PDF-');
  const fullPdfText = Buffer.from(await pdfBlob.arrayBuffer()).toString('latin1');
  assert.equal(fullPdfText.includes('COMENTARIO CONFIDENCIAL DA LOJA'), false);
});

test('Funil e Giro: ignora vendidos/devolvidos, separa sem data de entrada e respeita meta configurável', () => {
  const now = Date.parse('2026-12-24T15:00:00Z');
  const list = [
    { id: 1, title: 'G 63', status: 'disponivel', ownership_type: 'proprio', entry_date: entryDateFromDaysAgo(71, now), price: 2450000 },
    { id: 2, title: 'Vendido Antigo', status: 'vendido', ownership_type: 'proprio', entry_date: entryDateFromDaysAgo(120, now), price: 500000 },
    { id: 3, title: 'Sem Data Legado', status: 'disponivel', ownership_type: 'proprio', price: 300000 }
  ];
  const res = staleAlerts(list, { now, staleDays: 45 });
  assert.equal(res.aboveGoalTotal, 1);
  assert.equal(res.aboveGoalRows[0].days, 71);
  assert.equal(res.missingEntryCount, 1);
  assert.equal(res.rows.some(r => r.id === 2), false);
});

test('LGPD + Dashboard PDF e Planilha PT-BR geram binários PDF reais e respeitam permissões nos 3 modelos', async () => {
  const now = Date.parse('2026-12-24T15:00:00Z');
  const report = demoTools.exportClient('drivenow', '1', createMemoryStorage());
  assert.ok(Array.isArray(report.contatos_comerciais));
  assert.ok(Array.isArray(report.trilha_auditoria));

  for (const variant of ['classic', 'workspace', 'editorial']) {
    const lgpdBlob = buildLgpdPdfBlob({ report, storeName: 'Loja Teste', themeVariant: variant, showConsignments: variant !== 'classic' });
    const lgpdBuf = Buffer.from(await lgpdBlob.arrayBuffer());
    assert.equal(lgpdBuf.toString('latin1', 0, 5), '%PDF-');
  }

  // Datas somente-data em sold_at devem permanecer no dia correto em America/Sao_Paulo
  const salesList = saleRecords([{ id: 1, title: 'Pulse', status: 'vendido', price: 90000, sold_at: '2026-12-01' }], [], { now });
  assert.equal(salesList.length, 1);

  const summary = buildStoreMetrics({
    storeKey: 'apexluxury',
    vehicles: [
      { id: 1, title: 'Pulse', status: 'vendido', price: 90000, sold_at: '2026-12-05T15:00:00Z', ownership_type: 'proprio' },
      { id: 2, title: 'Nivus', status: 'disponivel', price: 120000, entry_date: entryDateFromDaysAgo(40, now), ownership_type: 'proprio' }
    ],
    leads: [{ id: 'l1', name: 'Ana', phone: '11999998888', status: 'novo', created_at: '2026-12-20T12:00:00Z' }],
    expenses: [{ vehicle_id: 1, category: 'aquisicao', amount: 75000, status: 'pago' }],
    periodId: 'mes',
    now
  });

  const csvTier1 = dashboardCsv(summary, { storeKey: 'autoelite', tier: 1, canSeeMargin: false, now: new Date(now) });
  assert.equal(csvTier1.includes('Resultado líquido DRE'), false);
  assert.ok(csvTier1.includes('90000,00'));
  assert.ok(csvTier1.includes('05/12/2026'));

  const csvTier3Owner = dashboardCsv(summary, { storeKey: 'drivenow', tier: 3, canSeeMargin: true, now: new Date(now) });
  assert.ok(csvTier3Owner.includes('Resultado líquido DRE'));

  const dashPdf = buildDashboardPdfBlob({ summary, storeName: 'Enterprise Premium', themeVariant: 'editorial', tier: 3, canSeeMargin: true });
  const dashBuf = Buffer.from(await dashPdf.arrayBuffer());
  assert.equal(dashBuf.toString('latin1', 0, 5), '%PDF-');
});

test('DashboardView usa PortalModal em document.body, oculta Margem fora de Tier 3 / proprietário e segue P6', async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { act } = require('react');
  const { createRoot } = require('react-dom/client');

  const saved = {
    window: globalThis.window, document: globalThis.document,
    localStorage: globalThis.localStorage, sessionStorage: globalThis.sessionStorage,
    HTMLElement: globalThis.HTMLElement, Node: globalThis.Node,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT
  };
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    localStorage: dom.window.localStorage,
    sessionStorage: dom.window.sessionStorage,
    HTMLElement: dom.window.HTMLElement,
    Node: dom.window.Node,
    IS_REACT_ACT_ENVIRONMENT: true
  });

  try {
    dom.window.sessionStorage.setItem(
      'store_access_autoelite',
      JSON.stringify({ storeKey: 'autoelite', user: { id: 2, name: 'Gerente', email: 'gerente@demo.invalid', role: 'gerente', demo: true }, expiresAt: Date.now() + 3600000, lastSeenAt: Date.now() })
    );
    const compiled = buildSync({
      stdin: {
        contents: `
          export { AuthProvider } from './packages/merchant-core/src/context/AuthContext.jsx';
          export { TierProvider } from './packages/merchant-core/src/context/TierContext.jsx';
          export { DashboardView } from './packages/merchant-core/src/pages/DashboardView.jsx';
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
      external: ['react', 'react-dom', 'react-dom/client', 'lucide-react', 'jspdf'],
      define: { 'import.meta.env.VITE_MERCHANT_DEMO': JSON.stringify('true') }
    });
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', compiled.outputFiles[0].text)(require, mod, mod.exports);

    const container = dom.window.document.getElementById('root');
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(
        mod.exports.TierProvider,
        { tier: 2 },
        React.createElement(
          mod.exports.AuthProvider,
          { storeKey: 'autoelite', idleTimeoutMs: 0 },
          React.createElement(mod.exports.DashboardView, {
            storeKey: 'autoelite',
            defaultVehicles: [{ id: 1, title: 'Pulse', status: 'vendido', price: 89000, sold_at: new Date().toISOString(), ownership_type: 'proprio' }]
          })
        )
      ));
    });

    const chart = container.querySelector('[data-sales-evolution-chart]');
    assert.ok(chart);
    assert.equal(container.textContent.includes('Margem bruta (R$)'), true, 'Gerente em Tier 2+ visualiza Margem bruta (R$)');
    assert.equal(container.textContent.includes('Capital imobilizado'), true, 'Gerente em Tier 2+ visualiza Capital imobilizado');
    assert.equal(container.textContent.includes('Margem / Resultado DRE'), false, 'Gerente não visualiza Resultado líquido global da DRE');

    const metasBtn = [...container.querySelectorAll('button')].find(b => b.textContent.includes('Configurar metas'));
    await act(async () => { metasBtn.click(); });
    const portalDialog = dom.window.document.body.querySelector('[data-portal-modal-backdrop] [role="dialog"]');
    assert.ok(portalDialog, 'Modal de metas deve ser renderizado via PortalModal direto em document.body');
    assert.equal(container.querySelector('[data-portal-modal-backdrop]'), null);

    await act(async () => { root.unmount(); });
  } finally {
    Object.assign(globalThis, saved);
    dom.window.close();
  }
});

test('P6: nenhuma referência a #0f7a52 nos componentes JSX/JS do painel ou das vitrines', () => {
  const walk = dir => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (/\.(js|jsx)$/.test(entry.name)) out.push(full);
    }
    return out;
  };
  const files = [...walk('packages/merchant-core/src'), ...walk('sites')];
  const violations = files.filter(file => /#0f7a52/i.test(fs.readFileSync(file, 'utf8')));
  assert.deepEqual(violations, []);
});
