import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConsignmentStoreSummary,
  buildDemoConsignmentForm,
  calculateConsignmentEndDate,
  calculateConsignmentSettlement,
  generateConsignmentContractHtml,
  validateAndNormalizeConsignmentInput
} from '../src/utils/consignments.js';

test('término padrão da vigência soma 30 dias ao início', () => {
  assert.equal(calculateConsignmentEndDate('2026-12-15', 30), '2027-01-14');
  assert.equal(calculateConsignmentEndDate('', 30), '');
});

test('formulário de exemplo passa na validação com loja formalizada', () => {
  const store = { legal_name: 'Loja X Ltda', cnpj: '11.222.333/0001-81' };
  const vehicle = { id: 7, title: 'Sedan Executivo 2.0', year: '2023/2024', price: 120000, status: 'disponivel' };
  const result = validateAndNormalizeConsignmentInput(buildDemoConsignmentForm(vehicle), { store, vehicle, requireCompleteStore: true });
  assert.equal(result.valid, true);
  assert.equal(result.normalized.owner_document, '529.982.247-25');
  assert.equal(result.normalized.advertised_price, 120000);
});

test('loja sem razão social e CNPJ bloqueia o registro no campo store', () => {
  const result = validateAndNormalizeConsignmentInput(buildDemoConsignmentForm(null), { store: {}, vehicle: null, requireCompleteStore: true });
  assert.equal(result.valid, false);
  assert.match(result.errorsByField.store, /CNPJ/);
});

test('diária de guarda só incide depois da vigência e da carência', () => {
  const base = { vehiclePrice: 100000, remunerationType: 'percentual', remunerationValue: 6, minRemuneration: 3500, serviceFee: 350, dailyStorageFee: 15, daysInStock: 0, chargeStorageOnlyAfterGrace: true, preparationChargeRule: 'on_sale_only' };
  const active = calculateConsignmentSettlement({ ...base, contractEnd: '2027-01-14', storageGraceDays: 5, referenceDate: '2026-12-15' });
  assert.equal(active.chargeableStorageDays, 0);
  assert.equal(active.totalStorageFee, 0);
  const expired = calculateConsignmentSettlement({ ...base, contractEnd: '2026-12-05', storageGraceDays: 5, referenceDate: '2026-12-15' });
  assert.equal(expired.chargeableStorageDays, 5);
  assert.equal(expired.totalStorageFee, 75);
});

test('resumo da loja replica o formato do servidor', () => {
  const summary = buildConsignmentStoreSummary({
    store_name: 'Apex',
    legal_name: 'Apex Ltda',
    trade_name: 'Apex Luxury',
    cnpj: '11.222.333/0001-81',
    responsible_name: 'Ana',
    whatsapp: '(11) 90000-0000',
    phone: '(11) 3000-0000',
    email: 'loja@exemplo.com.br',
    address_street: 'Rua A',
    address_number: '10',
    address_complement: 'Sala 2',
    address_neighborhood: 'Centro',
    address_city: 'São Paulo',
    address_state: 'SP',
    address_zip: '01000-000'
  });
  assert.deepEqual(summary, {
    store_name: 'Apex',
    legal_name: 'Apex Ltda',
    trade_name: 'Apex Luxury',
    cnpj: '11.222.333/0001-81',
    responsible_name: 'Ana',
    whatsapp: '(11) 90000-0000',
    phone: '(11) 3000-0000',
    email: 'loja@exemplo.com.br',
    address: 'Rua A, 10 — Sala 2 — Centro — São Paulo/SP — CEP 01000-000',
    city: 'São Paulo',
    state: 'SP',
    formalReady: true
  });
  assert.equal(buildConsignmentStoreSummary({ trade_name: 'Só nome' }).formalReady, false);
  assert.equal(buildConsignmentStoreSummary().address, '');
});

test('contrato escapa HTML do nome do consignante', () => {
  const html = generateConsignmentContractHtml({
    code: 'CSG-2026-0001',
    issuedAt: '2026-12-15',
    store: { legal_name: 'Loja X Ltda', cnpj: '11.222.333/0001-81' },
    contract: { owner_name: '<script>alert(1)</script>' },
    settlement: null
  });
  assert.equal(html.includes('<script>'), false);
  assert(html.includes('&lt;script&gt;'));
});
