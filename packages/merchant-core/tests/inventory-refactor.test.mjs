import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { JSDOM } from 'jsdom';
import { vehiclesData as luxuryVehicles } from '../../../sites/luxury-dealership/src/data/vehicles.js';
import { getDaysInStock, normalizeVehicle } from '../src/utils/vehicles.js';
import {
  LIFECYCLE_STATUS_META,
  PREPARATION_CHECKLIST,
  URGENCY_COLOR,
  WARRANTY_DAYS,
  buildInventoryExportCsv,
  buildInventoryExportJson,
  vehicleHealthSummary,
  vehiclePatioUrl,
  warrantyStatus,
  warrantyWindow
} from '../src/utils/inventoryLifecycle.js';

function setupDom() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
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
  globalThis.sessionStorage = dom.window.sessionStorage;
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

test('P6: badges de status usam apenas neutros de alto contraste, sem azul/roxo/verde/âmbar', () => {
  const forbidden = ['blue-', 'purple-', 'emerald-', 'amber-', 'slate-', 'indigo-', 'cyan-'];
  for (const [status, meta] of Object.entries(LIFECYCLE_STATUS_META)) {
    for (const token of forbidden) {
      assert.ok(!meta.badgeClass.includes(token), `${status} reintroduziu a cor proibida ${token}`);
    }
    assert.equal(meta.tone, 'neutral', `${status} deve ser neutro`);
    assert.ok(meta.badgeClass.includes('text-white'), `${status} precisa de texto branco sobre badge escuro`);
  }
  assert.equal(URGENCY_COLOR, '#b3261e');
});

test('P6: nenhuma tela do estoque reintroduz o verde fixo #0f7a52', async () => {
  const { readFile } = await import('node:fs/promises');
  const files = [
    'packages/merchant-core/src/pages/InventoryView.jsx',
    'packages/merchant-core/src/components/inventory/InventoryTableView.jsx',
    'packages/merchant-core/src/components/inventory/VehicleTransitionModal.jsx',
    'packages/merchant-core/src/utils/inventoryLifecycle.js'
  ];
  for (const file of files) {
    const content = await readFile(file, 'utf8');
    assert.ok(!content.includes('#0f7a52'), `${file} ainda usa o verde fixo #0f7a52`);
  }
});

test('Aceite 2 (fuso): fronteira 21:00–23:59 BRT vs 00:00–02:59 UTC mantém 0 dias', () => {
  const vehicle = normalizeVehicle({ id: 1, title: 'Fronteira', entry_date: '2026-12-01', status: 'disponivel' });
  // 2026-12-02T01:30Z = 2026-12-01T22:30 em America/Sao_Paulo: ainda é o mesmo dia da entrada.
  assert.equal(getDaysInStock(vehicle, Date.parse('2026-12-02T01:30:00Z')), 0);
  // 2026-12-02T03:30Z = 2026-12-02T00:30 BRT: virou o dia, 1 dia em pátio.
  assert.equal(getDaysInStock(vehicle, Date.parse('2026-12-02T03:30:00Z')), 1);
  // 2026-12-02T02:59Z = 2026-12-01T23:59 BRT: ainda 0.
  assert.equal(getDaysInStock(vehicle, Date.parse('2026-12-02T02:59:00Z')), 0);
});

test('Aceite 8: exportação contábil separa aquisição de preparação e inclui data de saída', () => {
  const sold = normalizeVehicle({
    id: 10,
    title: 'BMW M4 Competition',
    price: 890000,
    status: 'vendido',
    ownership_type: 'proprio',
    entry_date: '2026-10-01',
    sold_at: '2026-12-01T12:00:00-03:00',
    acquisition_origin: 'pj'
  });
  const expenses = [
    { vehicle_id: 10, category: 'aquisicao', amount: 750000, status: 'ativo' },
    { vehicle_id: 10, category: 'funilaria', amount: 12000, status: 'ativo' },
    { vehicle_id: 10, category: 'estetica', amount: 3000, status: 'cancelado' }
  ];
  const csv = buildInventoryExportCsv([sold], expenses);
  assert.ok(csv.includes('Custo Aquisicao (R$)'), 'coluna de custo de aquisição ausente');
  assert.ok(csv.includes('Custo Preparacao (R$)'), 'coluna de custo de preparação ausente');
  assert.ok(csv.includes('Data Saida'), 'coluna de data de saída ausente');
  assert.ok(csv.includes('"750000.00"'), 'custo de aquisição não separado');
  assert.ok(csv.includes('"12000.00"'), 'custo de preparação não separado');
  assert.ok(!csv.includes('"3000.00"'), 'lançamento cancelado não pode entrar na exportação');
  assert.ok(csv.includes('"PJ"'), 'origem PF/PJ ausente');

  const json = JSON.parse(buildInventoryExportJson([sold], expenses));
  assert.equal(json.time_zone, 'America/Sao_Paulo');
  assert.equal(json.vehicles[0].custo_aquisicao, 750000);
  assert.equal(json.vehicles[0].custo_preparacao, 12000);
  assert.equal(json.vehicles[0].custo_total, 762000);
  assert.ok(json.vehicles[0].data_saida, 'data de saída ausente no JSON');
});

test('Aceite 8: venda abre garantia de 90 dias e QR de pátio carrega utm_source=qr_patio', () => {
  assert.equal(WARRANTY_DAYS, 90);
  const window = warrantyWindow('2026-12-01T12:00:00-03:00');
  assert.ok(window);
  const days = Math.round((Date.parse(window.endsAt) - Date.parse(window.startsAt)) / 86400000);
  assert.equal(days, 90);

  const status = warrantyStatus({ sold_at: '2026-12-01T12:00:00-03:00' }, Date.parse('2026-12-10T12:00:00-03:00'));
  assert.equal(status.expired, false);
  assert.ok(status.remainingDays > 80 && status.remainingDays <= 90);

  const expired = warrantyStatus({ sold_at: '2026-01-01T12:00:00-03:00' }, Date.parse('2026-12-10T12:00:00-03:00'));
  assert.equal(expired.expired, true);

  assert.equal(vehiclePatioUrl({ id: 'abc' }, 'https://loja.example'), 'https://loja.example/veiculo/abc?utm_source=qr_patio');
  assert.equal(vehiclePatioUrl({}, 'https://loja.example'), '');
});

test('Aceite 8: checklist de preparação alimenta pendência de anúncio', () => {
  assert.ok(PREPARATION_CHECKLIST.length >= 6);
  const car = normalizeVehicle({ id: 3, title: 'Porsche 911 GT3 RS', price: 2850000, status: 'disponivel', entry_date: '2026-12-01' });
  const incomplete = vehicleHealthSummary(car);
  assert.equal(incomplete.checklistIncomplete, true);

  const full = { ...car, inspection_checklist: Object.fromEntries(PREPARATION_CHECKLIST.map(item => [item.id, true])) };
  assert.equal(vehicleHealthSummary(full).checklistIncomplete, false);
});

async function renderInventory(tier, role = null, inspect = null, seedVehicles = null) {
  const { dom, restore } = setupDom();
  if (seedVehicles) dom.window.localStorage.setItem('store_vehicles_drivenow', JSON.stringify(seedVehicles));
  if (role) {
    const index = ['proprietario', 'gerente', 'atendente'].indexOf(role) + 1;
    dom.window.sessionStorage.setItem('store_access_drivenow', JSON.stringify({
      storeKey: 'drivenow',
      user: { id: index, name: role, email: `${role}@demo.invalid`, role, demo: true },
      expiresAt: Date.now() + 60 * 60 * 1000,
      lastSeenAt: Date.now()
    }));
  }
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { act } = require('react');
  const { createRoot } = require('react-dom/client');

  const compiled = buildSync({
    stdin: {
      contents: `
        export { AuthProvider } from './packages/merchant-core/src/context/AuthContext.jsx';
        export { TierProvider } from './packages/merchant-core/src/context/TierContext.jsx';
        export { InventoryView } from './packages/merchant-core/src/pages/InventoryView.jsx';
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
    define: {
      'import.meta.env.VITE_MERCHANT_DEMO': JSON.stringify('true'),
      'import.meta.env.BASE_URL': JSON.stringify('/')
    }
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
        { initialTier: tier },
        React.createElement(mod.exports.InventoryView, {
          storeKey: 'drivenow',
          defaultVehicles: luxuryVehicles,
          tier
        })
      )
    ));
  });
  const text = container.textContent;
  const olxBadges = container.querySelectorAll('[data-inventory-olx]').length;
  const inspected = inspect ? await inspect(container, { act, dom }) : null;
  await act(async () => { root.unmount(); });
  restore();
  return { text, olxBadges, inspected };
}

test('Aceite 6: Tier 1 oculta Consignados e OLX; Tier 2 libera ambos sem market_pricing', async () => {
  const tier1 = await renderInventory(1, 'proprietario');
  assert.ok(tier1.text.includes('Gestão de Estoque'));
  assert.ok(!tier1.text.includes('Consignados ('), 'Tier 1 não pode exibir a pílula de consignados');
  assert.equal(tier1.olxBadges, 0, 'Tier 1 não pode exibir saúde de anúncio OLX no card');
  assert.ok(tier1.text.includes('Exportar Contábil (JSON)'), 'exportação contábil deve existir para o gestor');

  const tier2 = await renderInventory(2);
  assert.ok(tier2.text.includes('Consignados ('), 'Tier 2 deve exibir a pílula de consignados');
  assert.ok(tier2.olxBadges > 0, 'Tier 2 deve exibir saúde de anúncio OLX');
});

test('Atendente consulta e cadastra, mas não exporta contábil nem acessa lote', async () => {
  const atendente = await renderInventory(2, 'atendente');
  assert.ok(atendente.text.includes('Gestão de Estoque'));
  assert.ok(atendente.text.includes('Cadastrar Veículo'), 'atendente apoia o cadastro');
  assert.ok(!atendente.text.includes('Exportar Contábil (JSON)'), 'atendente não exporta custo');
  assert.ok(!atendente.text.includes('Exportar Estoque (CSV)'), 'atendente não exporta custo');
  assert.ok(!atendente.text.includes('Importar / Ações em lote'), 'atendente não opera lote');
});

test('QR de pátio abre modal com SVG desenhado e URL rastreável', async () => {
  const { inspected } = await renderInventory(2, 'proprietario', async (container, { act, dom }) => {
    const click = async element => {
      await act(async () => {
        element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
      });
    };
    const menuButton = container.querySelector('[data-inventory-vehicle-id] button[aria-label^="Ações para"]');
    assert.ok(menuButton, 'menu de ações do card deve existir');
    await click(menuButton);
    const qrItem = Array.from(container.querySelectorAll('[role="menu"] button'))
      .find(button => button.textContent.includes('QR Code de pátio'));
    assert.ok(qrItem, 'item QR Code de pátio deve existir no menu');
    await click(qrItem);
    const modal = dom.window.document.querySelector('[data-vehicle-qr-modal]');
    return {
      hasModal: Boolean(modal),
      rects: modal ? modal.querySelectorAll('[data-vehicle-qr-image] svg rect').length : 0,
      url: modal?.querySelector('[data-vehicle-qr-url]')?.textContent || ''
    };
  });
  assert.equal(inspected.hasModal, true, 'modal do QR deve abrir');
  assert.ok(inspected.rects > 100, 'QR deve renderizar módulos escuros no SVG');
  assert.match(inspected.url, /utm_source=qr_patio/);
});

test('veículo vendido exibe selo de garantia de 90 dias no card', async () => {
  const sold = {
    id: 901,
    title: '911 GT3 RS',
    marca: 'Porsche',
    version: '4.0 Flat-Six PDK',
    year: '2024/2024',
    color: 'Branco',
    transmission: 'Automático',
    fuel: 'Gasolina',
    engine: '4.0',
    power: '525 cv',
    doors: 2,
    km: 1200,
    price: 2850000,
    category: 'esportivo',
    status: 'vendido',
    lifecycle_status: 'vendido',
    ownership_type: 'proprio',
    entry_date: '2026-11-01',
    sold_at: new Date(Date.now() - 10 * 86400000).toISOString(),
    photos: ['/images/placeholder-carro.jpg']
  };
  const { text } = await renderInventory(2, 'proprietario', null, [sold]);
  assert.ok(text.includes('Garantia:'), 'selo de garantia ausente no card de vendido');
  assert.ok(!text.includes('Garantia: encerrada'), 'garantia recente não pode aparecer encerrada');
});

test('merchant-light.css mapeia todos os status e mantém backdrop do PortalModal translúcido', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile('packages/merchant-core/src/styles/merchant-light.css', 'utf8');
  assert.ok(
    css.includes('[data-merchant-panel]:not([data-portal-modal-backdrop])'),
    'fundo de página deve excluir backdrop do PortalModal'
  );
  for (const hex of ['#4a3413', '#8a6a3a', '#2f2416', '#6b4310', '#7a5a2e', '#5b3a12']) {
    const escaped = hex.replace('#', '\\#');
    assert.ok(
      css.includes(`[data-inventory-status]`) && css.includes(`.bg-\\[${escaped}\\]`),
      `status ${hex} precisa estar mapeado em merchant-light.css`
    );
  }
  assert.ok(css.includes('.border-\\[\\#4a3413\\]'), 'border-[#4a3413] deve seguir --panel-action');
  assert.ok(css.includes('.text-\\[\\#8d560d\\]'), 'text-[#8d560d] deve seguir --panel-accent');
  const accentRule = css.split('\n').find(line => line.includes('.text-\\[\\#8d560d\\]')) || '';
  assert.ok(!accentRule.includes('.text-\\[\\#b3261e\\]'), 'vermelho de urgência P6 não pode ser sobrescrito para --panel-accent');
});

test('PortalModal herda o tema do painel ativo (workspace e classic) ao abrir fora da árvore', async () => {
  for (const theme of ['workspace', 'classic']) {
    const { dom, restore } = setupDom();
    const panelHost = dom.window.document.createElement('div');
    panelHost.setAttribute('data-merchant-panel', '');
    panelHost.setAttribute('data-merchant-theme', theme);
    const rootEl = dom.window.document.getElementById('root');
    panelHost.appendChild(rootEl);
    dom.window.document.body.appendChild(panelHost);

    const require = createRequire(import.meta.url);
    const React = require('react');
    const { act } = require('react');
    const { createRoot } = require('react-dom/client');
    const compiled = buildSync({
      stdin: {
        contents: `export { PortalModal } from './packages/merchant-core/src/components/common/PortalModal.jsx';`,
        resolveDir: process.cwd(),
        loader: 'jsx'
      },
      bundle: true,
      platform: 'node',
      format: 'cjs',
      write: false,
      logLevel: 'silent',
      loader: { '.css': 'empty' },
      external: ['react', 'react-dom']
    });
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', compiled.outputFiles[0].text)(require, mod, mod.exports);

    const root = createRoot(rootEl);
    await act(async () => {
      root.render(React.createElement(mod.exports.PortalModal, { open: true, ariaLabel: 'Modal teste' }, React.createElement('p', null, 'Conteúdo')));
    });

    const backdrop = dom.window.document.querySelector('[data-portal-modal-backdrop]');
    assert.ok(backdrop, `backdrop ausente no tema ${theme}`);
    assert.equal(backdrop.getAttribute('data-merchant-panel'), '', 'backdrop deve carregar data-merchant-panel');
    assert.equal(backdrop.getAttribute('data-merchant-theme'), theme, `modal deve herdar tema ${theme}`);
    await act(async () => { root.unmount(); });
    restore();
  }
});

test('veículo vendido orienta bloqueio de vitrine ao clicar em Oculto e permite Marcar como Disponível', async () => {
  const sold = {
    id: 902,
    title: 'Pulse Audace',
    marca: 'Fiat',
    version: '1.0 Turbo 200',
    year: '2023/2023',
    color: 'Azul',
    transmission: 'Automático',
    fuel: 'Flex',
    engine: '1.0',
    power: '130 cv',
    doors: 4,
    km: 26500,
    price: 87900,
    category: 'suv',
    status: 'vendido',
    lifecycle_status: 'vendido',
    ownership_type: 'proprio',
    entry_date: '2026-11-01',
    sold_at: '2026-12-04T12:00:00Z',
    is_published: 0,
    photos: ['/images/placeholder-carro.jpg']
  };
  const inspected = await renderInventory(2, 'proprietario', async (container, { act, dom }) => {
    const click = async element => {
      await act(async () => {
        element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
      });
    };
    const lockedBtn = container.querySelector('[data-inventory-vehicle-id="902"] button[data-publish-toggle="locked"]');
    assert.ok(lockedBtn, 'botão bloqueado deve estar sinalizado em veículo vendido');
    assert.ok(lockedBtn.textContent.includes('Oculto (Vendido)'));

    await click(lockedBtn);
    assert.ok(
      container.textContent.includes('Veículo com status "Vendido" fica oculto na vitrine pública'),
      'clicar em Oculto no vendido deve explicar por que não publica'
    );

    const menuButton = container.querySelector('[data-inventory-vehicle-id="902"] button[aria-label^="Ações para"]');
    await click(menuButton);
    const makeAvailable = Array.from(container.querySelectorAll('[role="menu"] button'))
      .find(button => button.textContent.includes('Marcar como Disponível'));
    assert.ok(makeAvailable, 'menu Status / Ações deve oferecer Marcar como Disponível');
    await click(makeAvailable);

    const unlockedBtn = container.querySelector('[data-inventory-vehicle-id="902"] button[data-publish-toggle="enabled"]');
    assert.ok(unlockedBtn, 'após marcar como Disponível, toggle da vitrine deve destravar');
    await click(unlockedBtn);
    return container.textContent;
  }, [sold]);

  assert.ok(inspected.inspected.includes('Na vitrine'), 'após tornar disponível, veículo pode ser publicado na vitrine');
});
