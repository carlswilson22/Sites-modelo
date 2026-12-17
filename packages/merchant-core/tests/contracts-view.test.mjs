import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build, buildSync } from 'esbuild';
import { JSDOM } from 'jsdom';
import {
  CONTRACT_INSPECTION_ITEMS,
  DEFAULT_TRANSFER_DEADLINE_DAYS,
  DEFAULT_WARRANTY_DAYS,
  DEFAULT_WARRANTY_MODE,
  buildStructuredContractModel,
  isValidChassis,
  isValidPlate,
  isValidRenavam,
  renderStructuredContractHtml,
  validateAndNormalizeContractInput,
  validateCpfOrCnpj
} from '../src/utils/contractRules.js';
import { saveDemoStoreProfile } from '../src/utils/storeProfile.js';

const require = createRequire(import.meta.url);

const VALID_CPF = '529.982.247-25';
const VALID_CNPJ = '12.345.678/0001-95';
const VALID_RENAVAM = '00639884962';
const VALID_CHASSIS = '9BRB33BE6P1000001';

function setupDom(url = 'http://localhost/') {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url, pretendToBeVisual: true });
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    navigator: globalThis.navigator,
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
    HTMLElement: globalThis.HTMLElement,
    HTMLInputElement: globalThis.HTMLInputElement,
    HTMLSelectElement: globalThis.HTMLSelectElement,
    Node: globalThis.Node,
    fetch: globalThis.fetch,
    CustomEvent: globalThis.CustomEvent,
    Event: globalThis.Event,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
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
      globalThis.window = prev.window;
      globalThis.document = prev.document;
      Object.defineProperty(globalThis, 'navigator', { value: prev.navigator, configurable: true });
      globalThis.localStorage = prev.localStorage;
      globalThis.sessionStorage = prev.sessionStorage;
      globalThis.HTMLElement = prev.HTMLElement;
      globalThis.HTMLInputElement = prev.HTMLInputElement;
      globalThis.HTMLSelectElement = prev.HTMLSelectElement;
      globalThis.Node = prev.Node;
      globalThis.fetch = prev.fetch;
      globalThis.CustomEvent = prev.CustomEvent;
      globalThis.Event = prev.Event;
      globalThis.IS_REACT_ACT_ENVIRONMENT = prev.IS_REACT_ACT_ENVIRONMENT;
    }
  };
}

function loadContractsModule({ demoMode }) {
  const React = require('react');
  const { act } = require('react');
  const { createRoot } = require('react-dom/client');
  const source = `
    import React from 'react';
    import { AuthProvider } from './packages/merchant-core/src/context/AuthContext.jsx';
    import { TierProvider } from './packages/merchant-core/src/context/TierContext.jsx';
    import { ContractsView } from './packages/merchant-core/src/pages/ContractsView.jsx';
    import { getAccountTheme } from './packages/merchant-core/src/components/common/accountThemes.js';
    export { AuthProvider, TierProvider, ContractsView, getAccountTheme };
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
      'import.meta.env.VITE_MERCHANT_DEMO': JSON.stringify(demoMode ? 'true' : 'false'),
      'import.meta.env.VITE_API_URL': JSON.stringify('http://127.0.0.1:3001')
    }
  });
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', compiled.outputFiles[0].text);
  fn(require, mod, mod.exports);
  return { React, createRoot, act, ...mod.exports };
}

async function loadContractsModuleWithDetailProbe() {
  const React = require('react');
  const { act } = require('react');
  const { createRoot } = require('react-dom/client');
  const source = `
    import React from 'react';
    import { AuthProvider } from './packages/merchant-core/src/context/AuthContext.jsx';
    import { TierProvider } from './packages/merchant-core/src/context/TierContext.jsx';
    import { ContractsView } from './packages/merchant-core/src/pages/ContractsView.jsx';
    export { AuthProvider, TierProvider, ContractsView };
  `;
  const compiled = await build({
    stdin: { contents: source, resolveDir: process.cwd(), loader: 'jsx' },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    logLevel: 'silent',
    external: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    loader: { '.css': 'empty', '.jpg': 'dataurl' },
    define: {
      'import.meta.env.VITE_MERCHANT_DEMO': JSON.stringify('true'),
      'import.meta.env.VITE_API_URL': JSON.stringify('http://127.0.0.1:3001')
    },
    plugins: [{
      name: 'contract-detail-probe',
      setup(buildApi) {
        buildApi.onResolve({ filter: /ContractDetailModal(?:\.jsx)?$/ }, () => ({ path: 'contract-detail-probe', namespace: 'probe' }));
        buildApi.onLoad({ filter: /.*/, namespace: 'probe' }, () => ({
          contents: "import React from 'react';\nexport function ContractDetailModal() {\n  globalThis.__contractDetailRenders = (globalThis.__contractDetailRenders || 0) + 1;\n  return null;\n}\n",
          loader: 'jsx'
        }));
      }
    }]
  });
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', compiled.outputFiles[0].text);
  fn(require, mod, mod.exports);
  return { React, createRoot, act, ...mod.exports };
}

async function wait(predicate, label = 'condição') {
  for (let i = 0; i < 60; i += 1) {
    if (predicate()) return;
    await act(async () => { await new Promise(r => setTimeout(r, 20)); });
  }
  throw new Error(`Tempo esgotado aguardando ${label}`);
}

function setFieldValue(el, value) {
  const win = el.ownerDocument.defaultView;
  const proto = el.tagName === 'SELECT'
    ? win.HTMLSelectElement.prototype
    : el.tagName === 'TEXTAREA'
      ? win.HTMLTextAreaElement.prototype
      : win.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
  el.dispatchEvent(new win.Event('input', { bubbles: true }));
  el.dispatchEvent(new win.Event('change', { bubbles: true }));
}

function findFieldByLabel(container, textMatch) {
  const labels = [...container.querySelectorAll('label')];
  const label = labels.find(l => l.textContent.includes(textMatch));
  if (!label) return null;
  if (label.htmlFor) return container.querySelector(`#${label.htmlFor}`);
  return label.querySelector('input, select, textarea');
}

function buildValidInput(type = 'compra_venda') {
  return {
    documentType: type,
    buyer: {
      mode: 'new',
      name: 'Fernanda Costa',
      cpfCnpj: VALID_CPF,
      phone: '(61) 99111-2233',
      email: 'fernanda@exemplo.com.br',
      rg: '7654321',
      rgIssuer: 'SSP/DF',
      maritalStatus: 'Casada',
      profession: 'Arquiteta',
      address: {
        zip: '71200-030',
        street: 'SIA Trecho 3',
        number: '10',
        complement: '',
        neighborhood: 'Guará',
        city: 'Brasília',
        state: 'DF'
      }
    },
    vehicle: {
      source: 'stock',
      vehicleId: 1,
      title: 'Corolla Cross XRE',
      brand: 'Toyota',
      model: 'Corolla Cross',
      version: 'XRE 2.0',
      yearFab: 2023,
      yearModel: 2024,
      plate: 'BRA2E19',
      renavam: VALID_RENAVAM,
      chassis: VALID_CHASSIS,
      color: 'Prata',
      fuel: 'Flex',
      km: 12000,
      keysCount: 2
    },
    declarations: {
      debitsStatus: 'livre',
      debitsNote: '',
      encumbranceStatus: 'sem_gravame',
      encumbranceNote: '',
      historyStatus: 'sem_sinistro',
      historyNote: '',
      recallStatus: 'sem_recall',
      recallNote: ''
    },
    inspection: {
      attachToSale: type === 'vistoria_simples',
      items: CONTRACT_INSPECTION_ITEMS.map(i => ({ key: i.key, status: 'conforme', note: '' })),
      generalNotes: 'Entrega sem avarias.'
    },
    commercial: {
      totalCents: type === 'vistoria_simples' ? 0 : 12000000,
      depositCents: type === 'recibo_sinal' ? 500000 : 0,
      depositDate: '2026-12-10',
      balanceDueDate: '2026-12-20',
      paymentMethod: 'pix',
      paymentNotes: 'Saldo via PIX.',
      transferCostResponsibility: 'comprador',
      transferDeadlineDays: DEFAULT_TRANSFER_DEADLINE_DAYS,
      warrantyMode: DEFAULT_WARRANTY_MODE,
      warrantyDays: DEFAULT_WARRANTY_DAYS,
      deliveryDate: '2026-12-20',
      deliveryLocation: 'Loja Brasília/DF'
    },
    closing: {
      signatureDate: '2026-12-10',
      signaturePlace: 'Brasília/DF',
      jurisdictionForum: 'Brasília/DF',
      witnesses: []
    },
    clauses: {}
  };
}

test('Regras de contratos validam padrões (7 dias / 90 dias motor e câmbio), documentos e segurança de HTML/WhatsApp', () => {
  assert.equal(DEFAULT_TRANSFER_DEADLINE_DAYS, 7);
  assert.equal(DEFAULT_WARRANTY_DAYS, 90);
  assert.equal(DEFAULT_WARRANTY_MODE, 'motor_cambio');
  assert.equal(validateCpfOrCnpj(VALID_CPF).valid, true);
  assert.equal(validateCpfOrCnpj('111.111.111-11').valid, false);
  assert.equal(validateCpfOrCnpj(VALID_CNPJ).valid, true);
  assert.equal(isValidPlate('BRA2E19'), true);
  assert.equal(isValidPlate('ABC-1234'), true);
  assert.equal(isValidRenavam(VALID_RENAVAM), true);
  assert.equal(isValidRenavam('11111111111'), false);
  assert.equal(isValidChassis(VALID_CHASSIS), true);
  assert.equal(isValidChassis('9BRB33BE6I1000001'), false);

  const missingSeller = validateAndNormalizeContractInput(buildValidInput('compra_venda'), { store_name: 'Loja', legal_name: '', cnpj: '' });
  assert.equal(missingSeller.ok, false);
  assert.equal(missingSeller.blockerCode, 'STORE_PROFILE_INCOMPLETE');

  const sellerOk = { store_name: 'Auto Elite', legal_name: 'Auto Elite Veículos LTDA', cnpj: VALID_CNPJ, address_city: 'Brasília', address_state: 'DF' };
  const badZero = validateAndNormalizeContractInput(buildValidInput('compra_venda'), sellerOk);
  badZero.normalized = null;
  const zeroPayload = buildValidInput('compra_venda');
  zeroPayload.commercial.totalCents = 0;
  const resZero = validateAndNormalizeContractInput(zeroPayload, sellerOk);
  assert.equal(resZero.ok, false);
  assert.ok(resZero.fieldErrors['commercial.totalCents']);

  const vistoriaZero = validateAndNormalizeContractInput(buildValidInput('vistoria_simples'), sellerOk);
  assert.equal(vistoriaZero.ok, true);

  const validCv = validateAndNormalizeContractInput(buildValidInput('compra_venda'), sellerOk);
  assert.equal(validCv.ok, true);
  const model = buildStructuredContractModel(validCv.normalized, { code: 'CTR-2026-0001' });
  assert.ok(model.whatsappMessage.includes('CTR-2026-0001'));
  assert.ok(!model.whatsappMessage.includes('529.982'), 'WhatsApp não pode conter CPF');
  assert.ok(!model.whatsappMessage.includes('7654321'), 'WhatsApp não pode conter RG');
  assert.ok(!model.whatsappMessage.includes('SIA Trecho 3'), 'WhatsApp não pode conter endereço do comprador');

  const html = renderStructuredContractHtml(model);
  assert.ok(html.includes('@media print'));
  assert.ok(html.includes('AVISO LEGAL'));
});

test('ContractsView em modo demonstração funciona nos 3 modelos e 3 pacotes, com prévia, padrões e sync de estoque/clientes', async () => {
  for (const [storeKey, tier] of [['autoelite', 1], ['drivenow', 2], ['apexluxury', 3]]) {
    const ctx = setupDom();
    try {
      const { React, createRoot, act, AuthProvider, TierProvider, ContractsView, getAccountTheme } = loadContractsModule({ demoMode: true });
      assert.ok(getAccountTheme(storeKey).variant, 'Tema do visual disponível');

      // 1. Perfil sem CNPJ exibe orientação para aba Loja; depois salvamos perfil completo
      sessionStorage.setItem(`store_access_${storeKey}`, JSON.stringify({
        storeKey,
        expiresAt: Date.now() + 3600000,
        user: { id: 1, name: 'Proprietário Demo', email: 'proprietario@demo.invalid', role: 'proprietario', demo: true }
      }));
      localStorage.setItem(`store_vehicles_${storeKey}`, JSON.stringify([
        { id: 1, title: 'Toyota Corolla Cross', version: 'XRE', year: '2023/2024', km: 15000, price: 120000, color: 'Prata', fuel: 'Flex', status: 'disponivel' },
        { id: 2, title: 'Honda Civic', version: 'Touring', year: '2021/2022', km: 35000, price: 140000, color: 'Preto', fuel: 'Gasolina', status: 'vendido' }
      ]));

      let navigatedTo = null;
      const stockSample = [
        { id: 1, title: 'Toyota Corolla Cross', version: 'XRE', year: '2023/2024', km: 15000, price: 120000, color: 'Prata', fuel: 'Flex', status: 'disponivel' },
        { id: 2, title: 'Honda Civic', version: 'Touring', year: '2021/2022', km: 35000, price: 140000, color: 'Preto', fuel: 'Gasolina', status: 'vendido' }
      ];
      localStorage.setItem(`store_vehicles_${storeKey}`, JSON.stringify(stockSample));
      const root = createRoot(document.getElementById('root'));
      try {
        await act(async () => {
          root.render(
            React.createElement(AuthProvider, { storeKey },
              React.createElement(TierProvider, { tier },
                React.createElement(ContractsView, {
                  storeKey,
                  vehicles: stockSample,
                  dealership: { nome: `Loja ${storeKey}`, cidade: 'Brasília', uf: 'DF' },
                  onNavigateTo: tab => { navigatedTo = tab; }
                })
              )
            )
          );
        });

      await wait(() => document.body.textContent.includes('Completar na aba Loja'), `aviso aba Loja (${storeKey})`);
      const storeShortcut = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Completar na aba Loja'));
      await act(async () => { storeShortcut.click(); });
      assert.equal(navigatedTo, 'store');

      // Salva Razão Social e CNPJ em store_profile e recarrega
      saveDemoStoreProfile(storeKey, {
        store_name: `Loja ${storeKey}`,
        legal_name: `Loja ${storeKey} Comércio de Veículos LTDA`,
        trade_name: `Loja ${storeKey}`,
        cnpj: VALID_CNPJ,
        responsible_name: 'Carlos Silva',
        address_city: 'Brasília',
        address_state: 'DF',
        version: 1
      });
      await act(async () => {
        [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Atualizar').click();
      });
      await wait(() => !document.body.textContent.includes('Dados cadastrais da loja incompletos'), 'aviso removido');
      const typeFilter = document.querySelector('select[aria-label="Filtrar por tipo de documento"]');
      assert.deepEqual([...typeFilter.options].map(option => option.value), ['todos', 'vistoria_simples', 'compra_venda']);

      // Abre wizard de emissão
      await act(async () => {
        [...document.querySelectorAll('button')].find(b => b.textContent.includes('Emitir Novo Documento')).click();
      });
      await wait(() => document.querySelector('[role="dialog"]'));
      const dialog = document.querySelector('[role="dialog"]');

      // Padrões de 7 dias e 90 dias pré-preenchidos
      const transferInput = findFieldByLabel(dialog, 'Prazo transferência (dias corridos)');
      const warrantyDaysInput = findFieldByLabel(dialog, 'Prazo da garantia (dias)');
      assert.equal(transferInput.value, '7');
      assert.equal(warrantyDaysInput.value, '90');

      // Modo "Cadastrar novo cliente" mostra rótulo "Nome do cliente *"
      await act(async () => {
        [...dialog.querySelectorAll('button')].find(b => b.textContent.includes('Cadastrar novo cliente')).click();
      });
      assert.ok(dialog.textContent.includes('Nome do cliente *'));

      // Veículo já vendido aparece desabilitado no seletor
      const stockSelect = findFieldByLabel(dialog, 'Veículo do estoque *');
      const soldOpt = [...stockSelect.options].find(o => o.textContent.includes('Honda Civic'));
      assert.equal(soldOpt.disabled, true);

      // Seleciona veículo disponível e preenche campos obrigatórios
      await act(async () => { setFieldValue(stockSelect, '1'); });
      await act(async () => {
        setFieldValue(findFieldByLabel(dialog, 'Nome do cliente *'), 'Pedro Henrique Alves');
        setFieldValue(findFieldByLabel(dialog, 'CPF ou CNPJ *'), VALID_CPF);
        setFieldValue(findFieldByLabel(dialog, 'Telefone / WhatsApp *'), '(61) 99988-7766');
        setFieldValue(findFieldByLabel(dialog, 'CEP *'), '71200-030');
        setFieldValue(findFieldByLabel(dialog, 'Logradouro *'), 'SIA Trecho 3');
        setFieldValue(findFieldByLabel(dialog, 'Número *'), '10');
        setFieldValue(findFieldByLabel(dialog, 'Bairro *'), 'Guará');
        setFieldValue(findFieldByLabel(dialog, 'Cidade *'), 'Brasília');
        setFieldValue(findFieldByLabel(dialog, 'UF *'), 'DF');
        setFieldValue(findFieldByLabel(dialog, 'Placa *'), 'BRA2E19');
        setFieldValue(findFieldByLabel(dialog, 'RENAVAM (11 dígitos) *'), VALID_RENAVAM);
        setFieldValue(findFieldByLabel(dialog, 'Chassi / VIN'), VALID_CHASSIS);
      });

      // Clica / submete para Pré-visualizar Documento
      await act(async () => {
        const previewBtn = [...dialog.querySelectorAll('button')].find(b => b.textContent.includes('Pré-visualizar Documento'));
        previewBtn.form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      });
      const previewAlerts = [...document.querySelectorAll('[role="alert"]')].map(el => el.textContent).join(' | ');
      assert.equal(previewAlerts, '', `Erros inesperados antes da prévia (${storeKey}): ${previewAlerts}`);
      await wait(() => document.body.textContent.includes('Pré-visualizar Documento antes de emitir'), 'etapa de pré-visualização');
      assert.ok(document.body.textContent.includes('Pedro Henrique Alves'));
      assert.ok(document.body.textContent.includes('AVISO LEGAL'));

      // Confirma geração
      await act(async () => {
        [...document.querySelectorAll('button')].find(b => b.textContent.includes('Gerar Documento')).click();
      });
      await wait(() => document.body.textContent.includes('Status do veículo no estoque atualizado automaticamente para Vendido'), 'confirmação pós-emissão');
      assert.ok(document.body.textContent.includes('Imprimir / Salvar PDF'));
      const waLink = document.querySelector('a[href^="https://wa.me/"]');
      assert.ok(waLink);
      assert.ok(!decodeURIComponent(waLink.href).includes('529.982'), 'Link WhatsApp não pode vazar CPF');

      // Verifica estoque e clientes atualizados e isolados em localStorage
      const updatedVehicles = JSON.parse(localStorage.getItem(`store_vehicles_${storeKey}`));
      assert.equal(updatedVehicles.find(v => v.id === 1).status, 'vendido');
      const savedClients = JSON.parse(localStorage.getItem(`store_clients_${storeKey}`));
      assert.equal(savedClients[0].structuredAddress.zip, '71200-030');
      assert.equal(savedClients[0].cpfCnpj, VALID_CPF);
      } finally {
        await act(async () => { root.unmount(); });
      }
    } finally {
      ctx.restore();
    }
  }
});

test('ContractsView permite confirmar ou cancelar a saída do formulário com cliente preenchido', async () => {
  const ctx = setupDom();
  try {
    const { React, createRoot, act, AuthProvider, TierProvider, ContractsView } = loadContractsModule({ demoMode: true });
    const waitFor = async predicate => {
      for (let i = 0; i < 60; i += 1) {
        if (predicate()) return;
        await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
      }
      throw new Error('Tempo esgotado aguardando fechamento do modal.');
    };
    sessionStorage.setItem('store_access_apexluxury', JSON.stringify({
      storeKey: 'apexluxury',
      expiresAt: Date.now() + 3600000,
      user: { id: 1, name: 'Proprietário Demo', email: 'proprietario@demo.invalid', role: 'proprietario', demo: true }
    }));
    const root = createRoot(document.getElementById('root'));
    try {
      await act(async () => {
        root.render(React.createElement(AuthProvider, { storeKey: 'apexluxury' },
          React.createElement(TierProvider, { tier: 3 },
            React.createElement(ContractsView, { storeKey: 'apexluxury', dealership: { nome: 'Loja Demo' } })
          )
        ));
      });
      await waitFor(() => [...document.querySelectorAll('button')].some(button => button.textContent.includes('Emitir Novo Documento')));
      await act(async () => { [...document.querySelectorAll('button')].find(button => button.textContent.includes('Emitir Novo Documento')).click(); });
      await waitFor(() => document.querySelector('[role="dialog"][aria-label="Emitir Novo Documento"]'));
      const wizard = document.querySelector('[role="dialog"][aria-label="Emitir Novo Documento"]');
      await act(async () => { [...wizard.querySelectorAll('button')].find(button => button.textContent.includes('Cadastrar novo cliente')).click(); });
      await act(async () => { setFieldValue(findFieldByLabel(wizard, 'Nome do cliente *'), 'Cliente para teste'); });
      await act(async () => { wizard.querySelector('button[aria-label="Fechar emissão de documento"]').click(); });
      const confirmation = document.querySelector('[role="alertdialog"][aria-label="Alterações não salvas"]');
      assert.ok(confirmation);
      assert.equal(confirmation.getAttribute('aria-modal'), 'true');
      await act(async () => { [...confirmation.querySelectorAll('button')].find(button => button.textContent.includes('Continuar editando')).click(); });
      assert.ok(document.querySelector('[role="dialog"][aria-label="Emitir Novo Documento"]'));
      await act(async () => { document.querySelector('[role="dialog"][aria-label="Emitir Novo Documento"] button[aria-label="Fechar emissão de documento"]').click(); });
      await waitFor(() => document.querySelector('[role="alertdialog"][aria-label="Alterações não salvas"]'));
      await act(async () => { [...document.querySelectorAll('[role="alertdialog"] button')].find(button => button.textContent.includes('Descartar rascunho')).click(); });
      await waitFor(() => !document.querySelector('[role="dialog"][aria-label="Emitir Novo Documento"]'));
    } finally {
      await act(async () => { root.unmount(); });
    }
  } finally {
    ctx.restore();
  }
});

test('ContractsView isola o estado do formulário e não re-renderiza o histórico a cada tecla', async () => {
  const ctx = setupDom();
  try {
    const { React, createRoot, act, AuthProvider, TierProvider, ContractsView } = await loadContractsModuleWithDetailProbe();
    globalThis.__contractDetailRenders = 0;
    sessionStorage.setItem('store_access_apexluxury', JSON.stringify({
      storeKey: 'apexluxury',
      expiresAt: Date.now() + 3600000,
      user: { id: 1, name: 'Proprietário Demo', email: 'proprietario@demo.invalid', role: 'proprietario', demo: true }
    }));
    const root = createRoot(document.getElementById('root'));
    try {
      await act(async () => {
        root.render(React.createElement(AuthProvider, { storeKey: 'apexluxury' },
          React.createElement(TierProvider, { tier: 3 },
            React.createElement(ContractsView, { storeKey: 'apexluxury', dealership: { nome: 'Loja Demo' } })
          )
        ));
      });
      await wait(() => [...document.querySelectorAll('button')].some(button => button.textContent.includes('Emitir Novo Documento')), 'botão de emissão');
      await act(async () => { [...document.querySelectorAll('button')].find(button => button.textContent.includes('Emitir Novo Documento')).click(); });
      await wait(() => document.querySelector('[role="dialog"][aria-label="Emitir Novo Documento"]'), 'modal de emissão');
      const wizard = document.querySelector('[role="dialog"][aria-label="Emitir Novo Documento"]');
      await act(async () => { [...wizard.querySelectorAll('button')].find(button => button.textContent.includes('Cadastrar novo cliente')).click(); });
      const baseline = globalThis.__contractDetailRenders;
      assert.ok(baseline > 0, 'Probe de renderização do histórico não foi ativado');
      const nameField = findFieldByLabel(wizard, 'Nome do cliente *');
      for (const value of ['A', 'An', 'Ana', 'Ana S', 'Ana Si']) {
        await act(async () => { setFieldValue(nameField, value); });
      }
      assert.equal(globalThis.__contractDetailRenders, baseline);
      assert.equal(findFieldByLabel(wizard, 'Nome do cliente *').value, 'Ana Si');
    } finally {
      await act(async () => { root.unmount(); });
    }
  } finally {
    delete globalThis.__contractDetailRenders;
    ctx.restore();
  }
});

test('ContractsView em modo real trata carregamento, erro e conflito sem disponibilizar Recibo de Sinal', async () => {
  const ctx = setupDom();
  try {
    const { React, createRoot, act, AuthProvider, TierProvider, ContractsView } = loadContractsModule({ demoMode: false });

    let phase = 'fail';
    globalThis.fetch = async (url, opts = {}) => {
      const target = String(url);
      if (target.endsWith('/api/auth/me')) {
        return { ok: true, status: 200, json: async () => ({ user: { id: 2, name: 'Gerente Real', email: 'gerente@real.com', role: 'gerente' } }) };
      }
      if (target.endsWith('/api/contracts/prefill')) {
        if (phase === 'fail') throw new Error('network down');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            seller: {
              store_name: 'Loja Real',
              legal_name: 'Loja Real Automóveis LTDA',
              cnpj: VALID_CNPJ,
              address_city: 'Brasília',
              address_state: 'DF',
              formalReady: true
            },
            clients: []
          })
        };
      }
      if (target.includes('/api/contracts') && (!opts.method || opts.method === 'GET')) {
        if (phase === 'fail') throw new Error('network down');
        return { ok: true, status: 200, json: async () => [] };
      }
      if (target.endsWith('/api/contracts/generate') && opts.method === 'POST') {
        if (phase === 'conflict') {
          return {
            ok: false,
            status: 409,
            json: async () => ({ error: 'Este veículo já consta como vendido no estoque.', code: 'VEHICLE_ALREADY_SOLD' })
          };
        }
        const model = buildStructuredContractModel(
          validateAndNormalizeContractInput(JSON.parse(opts.body), { legal_name: 'Loja Real Automóveis LTDA', cnpj: VALID_CNPJ, address_city: 'Brasília', address_state: 'DF' }).normalized,
          { code: 'CTR-2026-0099' }
        );
        return {
          ok: true,
          status: 201,
          json: async () => ({
            id: 99,
            code: 'CTR-2026-0099',
            contract: { id: 99, code: 'CTR-2026-0099', type: 'vistoria_simples', status: 'emitido', buyer_name: 'Fernanda Costa', vehicle_title: 'Toyota Corolla Cross', plate: 'BRA2E19', total_cents: 12000000, deposit_cents: 0 },
            model,
            vehicleStatusUpdate: null
          })
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    };

    const root = createRoot(document.getElementById('root'));
    try {
      await act(async () => {
        root.render(
          React.createElement(AuthProvider, { storeKey: 'autoelite' },
            React.createElement(TierProvider, { tier: 2 },
              React.createElement(ContractsView, {
                storeKey: 'autoelite',
                vehicles: [{ id: 1, title: 'Toyota Corolla Cross', year: '2023/2024', km: 12000, price: 120000, color: 'Prata', fuel: 'Flex', status: 'disponivel' }]
              })
            )
          )
        );
      });

    await wait(() => document.body.textContent.includes('Sem conexão com o servidor da loja') && document.body.textContent.includes('Tentar novamente'), 'erro em modo real');

    phase = 'conflict';
    await act(async () => {
      [...document.querySelectorAll('button')].find(b => b.textContent.includes('Tentar novamente')).click();
    });
    await wait(() => document.body.textContent.includes('Histórico de Contratos Emitidos'));

    await act(async () => {
      [...document.querySelectorAll('button')].find(b => b.textContent.includes('Iniciar Termo de Vistoria Simples')).click();
    });
    await wait(() => document.querySelector('[role="dialog"]'));
    const dialog = document.querySelector('[role="dialog"]');
    const docSelect = findFieldByLabel(dialog, 'Tipo de Documento *');
    assert.equal(docSelect.value, 'vistoria_simples');
    assert.equal([...docSelect.options].some(o => o.value === 'recibo_sinal'), false);
    await act(async () => {
      [...dialog.querySelectorAll('button')].find(b => b.textContent.includes('Cadastrar novo cliente')).click();
    });
    await act(async () => {
      setFieldValue(findFieldByLabel(dialog, 'Veículo do estoque *'), '1');
      setFieldValue(findFieldByLabel(dialog, 'Nome do cliente *'), 'Fernanda Costa');
      setFieldValue(findFieldByLabel(dialog, 'CPF ou CNPJ *'), VALID_CPF);
      setFieldValue(findFieldByLabel(dialog, 'Telefone / WhatsApp *'), '(61) 99111-2233');
      setFieldValue(findFieldByLabel(dialog, 'CEP *'), '71200-030');
      setFieldValue(findFieldByLabel(dialog, 'Logradouro *'), 'SIA Trecho 3');
      setFieldValue(findFieldByLabel(dialog, 'Número *'), '10');
      setFieldValue(findFieldByLabel(dialog, 'Bairro *'), 'Guará');
      setFieldValue(findFieldByLabel(dialog, 'Cidade *'), 'Brasília');
      setFieldValue(findFieldByLabel(dialog, 'UF *'), 'DF');
      setFieldValue(findFieldByLabel(dialog, 'Placa *'), 'BRA2E19');
      setFieldValue(findFieldByLabel(dialog, 'RENAVAM (11 dígitos) *'), VALID_RENAVAM);
      setFieldValue(findFieldByLabel(dialog, 'Chassi / VIN'), VALID_CHASSIS);
    });

    await act(async () => {
      const previewBtn = [...dialog.querySelectorAll('button')].find(b => b.textContent.includes('Pré-visualizar Documento'));
      previewBtn.form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });
    const remoteAlerts = [...document.querySelectorAll('[role="alert"]')].map(el => el.textContent).join(' | ');
    assert.equal(remoteAlerts, '', `Erros inesperados em modo real: ${remoteAlerts}`);
    await wait(() => document.body.textContent.includes('Gerar Documento'));

    // Tenta gerar durante estado 'conflict' -> exibe mensagem 409 sem fallback
    await act(async () => {
      [...document.querySelectorAll('button')].find(b => b.textContent.includes('Gerar Documento')).click();
    });
    await wait(() => document.body.textContent.includes('Este veículo já consta como vendido no estoque.'));

    assert.equal([...docSelect.options].some(o => o.value === 'recibo_sinal'), false, 'Recibo de Sinal ainda pode ser emitido no modo real');
    assert.equal(document.body.textContent.includes('devem ser realizados pessoalmente entre vendedor e cliente'), false);
    } finally {
      await act(async () => { root.unmount(); });
    }
  } finally {
    ctx.restore();
  }
});

test('ContractsView restringe Compra e Venda e Recibo de Sinal para perfil atendente', async () => {
  const ctx = setupDom();
  try {
    const { React, createRoot, act, AuthProvider, TierProvider, ContractsView } = loadContractsModule({ demoMode: true });
    sessionStorage.setItem('store_access_autoelite', JSON.stringify({
      storeKey: 'autoelite',
      expiresAt: Date.now() + 3600000,
      user: { id: 3, name: 'Lucas Atendente', email: 'atendente@demo.invalid', role: 'atendente', demo: true }
    }));
    saveDemoStoreProfile('autoelite', {
      store_name: 'Auto Elite',
      legal_name: 'Auto Elite Veículos LTDA',
      trade_name: 'Auto Elite',
      cnpj: VALID_CNPJ,
      address_city: 'Brasília',
      address_state: 'DF',
      version: 1
    });
    const stockSample = [
      { id: 10, title: 'Hyundai HB20', version: 'Sense', year: '2023/2024', km: 8000, price: 75000, color: 'Branco', fuel: 'Flex', status: 'disponivel' }
    ];
    localStorage.setItem('store_vehicles_autoelite', JSON.stringify(stockSample));

    const root = createRoot(document.getElementById('root'));
    try {
      await act(async () => {
        root.render(
          React.createElement(AuthProvider, { storeKey: 'autoelite' },
            React.createElement(TierProvider, { tier: 1 },
              React.createElement(ContractsView, {
                storeKey: 'autoelite',
                vehicles: stockSample,
                dealership: { nome: 'Auto Elite', cidade: 'Brasília', uf: 'DF' }
              })
            )
          )
        );
      });

      await wait(() => document.body.textContent.includes('Restrito a Gerente / Proprietário'), 'botão Compra e Venda bloqueado');
      const blockedBtn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Restrito a Gerente / Proprietário'));
      assert.equal(blockedBtn.disabled, true);
      assert.ok(document.body.textContent.includes('exibindo apenas os documentos emitidos pelo seu usuário'));

      await act(async () => {
        [...document.querySelectorAll('button')].find(b => b.textContent.includes('Iniciar Termo de Vistoria Simples')).click();
      });
      await wait(() => document.querySelector('[role="dialog"]'));
      const dialog = document.querySelector('[role="dialog"]');
      const docSelect = findFieldByLabel(dialog, 'Tipo de Documento *');
      assert.equal(docSelect.value, 'vistoria_simples');
      assert.equal([...docSelect.options].some(o => o.value === 'compra_venda'), false);
      assert.equal([...docSelect.options].some(o => o.value === 'recibo_sinal'), false);
      assert.equal([...document.querySelectorAll('button')].some(b => b.textContent.includes('Iniciar Recibo de Sinal')), false);

      await act(async () => {
        [...dialog.querySelectorAll('button')].find(b => b.textContent.includes('Cadastrar novo cliente')).click();
      });
      await act(async () => {
        setFieldValue(findFieldByLabel(dialog, 'Veículo do estoque *'), '10');
        setFieldValue(findFieldByLabel(dialog, 'Nome do cliente *'), 'Carlos Eduardo Dias');
        setFieldValue(findFieldByLabel(dialog, 'CPF ou CNPJ *'), VALID_CPF);
        setFieldValue(findFieldByLabel(dialog, 'Telefone / WhatsApp *'), '(61) 98888-5544');
        setFieldValue(findFieldByLabel(dialog, 'CEP *'), '71200-030');
        setFieldValue(findFieldByLabel(dialog, 'Logradouro *'), 'SIA Trecho 3');
        setFieldValue(findFieldByLabel(dialog, 'Número *'), '20');
        setFieldValue(findFieldByLabel(dialog, 'Bairro *'), 'Guará');
        setFieldValue(findFieldByLabel(dialog, 'Cidade *'), 'Brasília');
        setFieldValue(findFieldByLabel(dialog, 'UF *'), 'DF');
        setFieldValue(findFieldByLabel(dialog, 'Placa *'), 'BRA2E19');
        setFieldValue(findFieldByLabel(dialog, 'RENAVAM (11 dígitos) *'), VALID_RENAVAM);
        setFieldValue(findFieldByLabel(dialog, 'Chassi / VIN'), VALID_CHASSIS);
      });

      assert.equal(document.body.textContent.includes('devem ser realizados pessoalmente entre vendedor e cliente'), false);
      assert.equal([...document.querySelectorAll('button')].some(b => b.textContent.includes('Iniciar Recibo de Sinal')), false);
    } finally {
      await act(async () => { root.unmount(); });
    }
  } finally {
    ctx.restore();
  }
});
