import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertClientSafe, buildClientProposal, buildCalculationMemory, clientProposalText,
  emptyEvaluation, evaluateFipeProposal, formatBrl, formatPercent, toNumber
} from '../src/utils/fipeEvaluation.js';
import { buildProposalHtml } from '../src/utils/fipeProposal.js';
import { createFipeProvider } from '../src/services/fipeProvider.js';

const base = {
  fipePrice: 850000,
  salePrice: 850000,
  targetMarginPct: '11,5',
  costs: { preparation: '3.000,00' }
};

test('aceitação: teto de compra com margem alvo de 11,5%', () => {
  const result = evaluateFipeProposal(base);
  assert.equal(result.targetProfit, 97750);
  assert.equal(result.maxPurchasePrice, 749250);
  assert.equal(result.purchaseToFipePct, 88.1);
  assert.equal(formatPercent(result.purchaseToFipePct), '88,1%');
  assert.equal(formatBrl(result.maxPurchasePrice).replace(/\s/g, ' '), 'R$ 749.250,00');
});

test('aceitação: comissão real de 1,5% derruba o teto para 86,6% da FIPE', () => {
  const result = evaluateFipeProposal({ ...base, costs: { ...base.costs, sellerCommissionMode: 'percent', sellerCommissionValue: '1,5' } });
  assert.equal(result.commission, 12750);
  assert.equal(result.maxPurchasePrice, 736500);
  assert.equal(result.purchaseToFipePct, 86.6);
});

test('aceitação: capital parado de 60 dias a 1,5%/mês fecha em R$ 38.227,50 de custos', () => {
  const result = evaluateFipeProposal({
    ...base,
    costs: { ...base.costs, sellerCommissionMode: 'percent', sellerCommissionValue: '1,5', capitalMonthlyRatePercent: '1,5', expectedDaysInStock: '60' }
  });
  assert.equal(result.capitalCost, 22477.5);
  assert.equal(result.totalCosts, 38227.5);
  assert.equal(result.maxPurchasePrice, 714022.5);
  assert.equal(result.targetProfit, 97750);
});

test('margem mínima define o teto máximo absoluto', () => {
  const result = evaluateFipeProposal({ ...base, minMarginPct: '8' });
  assert.equal(result.maxPurchaseAtMinMargin, 779000);
  assert.ok(result.maxPurchaseAtMinMargin > result.maxPurchasePrice);
});

test('folga de negociação abre a proposta inicial abaixo do alvo', () => {
  const result = evaluateFipeProposal({ ...base, negotiationSlackPct: '5' });
  assert.equal(result.initialProposal, 711787.5);
  assert.ok(result.initialProposal < result.maxPurchasePrice);
});

test('valores pedidos acima do teto geram diferença positiva', () => {
  const result = evaluateFipeProposal({ ...base, askingPrice: '777250' });
  assert.equal(result.askingDifference, 28000);
  assert.equal(result.profitAtAsking, 69750);
});

test('percentuais aceitam vírgula e ponto', () => {
  assert.equal(toNumber('11,5'), 11.5);
  assert.equal(toNumber('11.5'), 11.5);
  assert.equal(evaluateFipeProposal({ ...base, targetMarginPct: '11.5' }).maxPurchasePrice, 749250);
});

test('entradas inválidas falham com mensagem clara', () => {
  assert.throws(() => evaluateFipeProposal({ ...base, fipePrice: '' }), /valor FIPE/);
  assert.throws(() => evaluateFipeProposal({ ...base, targetMarginPct: '120' }), /margem alvo/);
});

test('memória de cálculo não soma custo em duplicidade', () => {
  const result = evaluateFipeProposal({
    ...base,
    costs: { ...base.costs, sellerCommissionMode: 'percent', sellerCommissionValue: '1,5', capitalMonthlyRatePercent: '1,5', expectedDaysInStock: '60' }
  });
  const rows = buildCalculationMemory(result);
  const total = rows.filter(row => row.kind === 'money' && row.value < 0).reduce((sum, row) => sum + Math.abs(row.value), 0);
  assert.equal(Math.round(total * 100) / 100, result.targetProfit + result.totalCosts);
  assert.equal(rows.find(row => row.kind === 'total').value, result.maxPurchasePrice);
});

test('visão cliente não vaza margem, lucro, ROI, teto nem ponto de equilíbrio', () => {
  const evaluation = { ...emptyEvaluation(), fipePrice: '850.000,00', fipeMonth: '12/2026', validityDays: '7', vehicle: { brand: 'BMW', model: 'M4 Competition', version: 'Competition', yearManufacture: '2024', yearModel: '2024', km: '12000', plate: 'ABC1D23' } };
  const result = evaluateFipeProposal(base);
  const proposal = buildClientProposal(evaluation, result, { storeName: 'Loja Teste' });
  assertClientSafe(proposal);
  const text = clientProposalText(proposal);
  for (const forbidden of ['Lucro', 'Margem', 'ROI', 'Teto', 'equilíbrio', '97750', '749.250']) {
    assert.ok(!text.includes(forbidden), `Texto do cliente vazou "${forbidden}"`);
  }
  assert.ok(text.includes('Valor líquido da proposta'));
  assert.ok(text.includes('vistoria cautelar'));
  const html = buildProposalHtml(proposal);
  for (const forbidden of ['Lucro', 'Margem', 'ROI', 'Teto', 'equilíbrio']) {
    assert.ok(!html.includes(forbidden), `PDF do cliente vazou "${forbidden}"`);
  }
  assert.ok(html.includes('Valor líquido da proposta'));
});

test('valor líquido da proposta desconta preparação e débitos da FIPE', () => {
  const result = evaluateFipeProposal({ ...base, debts: '5000' });
  assert.equal(result.netProposal, 842000);
});

test('provedor manual não consulta automaticamente e oficial exige credenciais', async () => {
  const manual = createFipeProvider({ mode: 'manual' }).describe();
  assert.equal(manual.automatic, false);
  assert.equal(manual.badge, 'Referência manual');
  const lookup = await createFipeProvider({ mode: 'manual' }).lookup({ fipeCode: '004278-1', month: '12/2026' });
  assert.equal(lookup.price, null);
  assert.throws(() => createFipeProvider({ mode: 'oficial' }).assertReady(), /API oficial/);
});
