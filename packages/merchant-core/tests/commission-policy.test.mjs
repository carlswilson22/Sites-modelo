import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSellerExtract, commissionPolicySummary, computeCharges, computeDsr, computeSaleCommission,
  emptyCommissionPolicy, formatCarCount, nextCommissionStatus, normalizeCommissionPolicy,
  validateEstorno, ESTORNO_LEGAL_WARNING
} from '../src/utils/commissionPolicy.js';

test('política vazia não inventa percentual e o resumo avisa o que falta', () => {
  const policy = normalizeCommissionPolicy(emptyCommissionPolicy());
  assert.equal(policy.ratePercent, null);
  assert.match(commissionPolicySummary(policy), /não configurado/);
  const commission = computeSaleCommission({ salePrice: 100000 }, policy);
  assert.equal(commission.amount, null);
  assert.equal(commission.total, null);
});

test('modelos de comissão calculam sobre a base correta', () => {
  const sale = { salePrice: 100000, totalCost: 80000, tradeInValue: 30000, fiRevenue: 2000, consignmentRevenue: 5000 };
  assert.equal(computeSaleCommission(sale, { model: 'percentual_venda', ratePercent: '2' }).amount, 2000);
  assert.equal(computeSaleCommission(sale, { model: 'percentual_margem', marginRatePercent: '10' }).amount, 2000);
  assert.equal(computeSaleCommission(sale, { model: 'percentual_entrada', downPaymentRatePercent: '5' }).amount, 3500);
  assert.equal(computeSaleCommission(sale, { model: 'valor_fixo', fixedAmount: '750' }).amount, 750);
  const tiered = computeSaleCommission(sale, { model: 'faixas_meta', tiers: [{ minUnits: '0', ratePercent: '1' }, { minUnits: '3', ratePercent: '2' }] }, { unitsSoFar: 4 });
  assert.equal(tiered.amount, 2000);
  assert.match(tiered.rule, /Faixa 3\+/);
});

test('margem desconhecida não vira comissão zero silenciosa', () => {
  const commission = computeSaleCommission({ salePrice: 100000, totalCost: null }, { model: 'percentual_margem', marginRatePercent: '10' });
  assert.equal(commission.amount, null);
  assert.equal(commission.margin, null);
});

test('bônus de F&I e consignação somam ao total', () => {
  const commission = computeSaleCommission(
    { salePrice: 100000, fiRevenue: 2000, consignmentRevenue: 10000 },
    { model: 'percentual_venda', ratePercent: '1', fiBonusMode: 'percent', fiBonusValue: '10', consignmentBonusMode: 'brl', consignmentBonusValue: '300' }
  );
  assert.equal(commission.amount, 1000);
  assert.equal(commission.fiBonus, 200);
  assert.equal(commission.consignmentBonus, 300);
  assert.equal(commission.total, 1500);
});

test('DSR segue a Súmula 27 do TST e exige dias úteis válidos', () => {
  assert.equal(computeDsr(37650, { businessDays: '25', sundaysAndHolidays: '5' }), 7530);
  assert.equal(computeDsr(1000, { businessDays: '0', sundaysAndHolidays: '5' }), null);
  assert.equal(computeDsr(1000, { businessDays: '', sundaysAndHolidays: '5' }), null);
});

test('encargos configuráveis entram em linha separada', () => {
  const charges = computeCharges(1000, 200, { fgtsPercent: '8', vacationPercent: '11.11', thirteenthPercent: '8.33' });
  assert.equal(charges.fgts, 96);
  assert.equal(charges.total, Math.round((96 + 133.32 + 99.96) * 100) / 100);
  assert.equal(computeCharges(1000, 200, {}).total, 0);
});

test('fluxo de status avança Prevista → Aceita → Paga e para no fim', () => {
  assert.equal(nextCommissionStatus('prevista'), 'aceita');
  assert.equal(nextCommissionStatus('aceita'), 'paga');
  assert.equal(nextCommissionStatus('paga'), null);
});

test('estorno fora da insolvência exige confirmação manual com alerta jurídico', () => {
  const blocked = validateEstorno('cancelamento');
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.requiresConfirmation, true);
  assert.equal(blocked.warning, ESTORNO_LEGAL_WARNING);
  assert.equal(validateEstorno('cancelamento', true).allowed, true);
  assert.equal(validateEstorno('insolvencia_comprovada').allowed, true);
  assert.throws(() => validateEstorno('motivo_inventado'));
});

test('extrato individual lista cada venda e rateia o DSR', () => {
  const extract = buildSellerExtract({
    seller: 'Lucas',
    sales: [
      { date: '10/12/2026', vehicle: 'Sedan', salePrice: 100000, totalCost: 80000, status: 'paga' },
      { date: '12/12/2026', vehicle: 'Hatch', salePrice: 50000, totalCost: 45000, status: 'prevista' }
    ],
    policy: { model: 'percentual_venda', ratePercent: '1.5', dsr: { businessDays: '25', sundaysAndHolidays: '5' } }
  });
  assert.equal(extract.rows.length, 2);
  assert.equal(extract.totals.commission, 2250);
  assert.equal(extract.totals.dsr, 450);
  assert.equal(extract.rows[0].dsr, 225);
  assert.equal(extract.totals.total, 2700);
});

test('contagem de carros concorda em singular e plural', () => {
  assert.equal(formatCarCount(1), '1 carro');
  assert.equal(formatCarCount(2), '2 carros');
  assert.equal(formatCarCount(0), '0 carros');
});
