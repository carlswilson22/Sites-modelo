import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePricing } from '../src/utils/pricing.js';
import { evaluateMarketPricing, calculateMarketPricing } from '../src/utils/marketPricing.js';

test('proposta usa a referência, os custos e inclusive margem zero', () => {
  assert.deepEqual(calculatePricing({ fipePrice: 100000, prepCost: 2000, targetMarginPct: 0 }), {
    fipePrice: 100000, prepCost: 2000, targetMarginPct: 0, maxPurchasePrice: 98000,
    suggestedSalePrice: 100000, expectedProfit: 0, purchaseToFipePct: 98,
  });
  assert.equal(calculatePricing({ fipePrice: 100000, prepCost: 2000, targetMarginPct: 10 }).maxPurchasePrice, 88000);
});

test('proposta rejeita valores e percentuais inválidos', () => {
  for (const input of [
    { fipePrice: 0 }, { fipePrice: -1 }, { fipePrice: 100, prepCost: -1 },
    { fipePrice: 100, targetMarginPct: 101 }, { fipePrice: 100, targetMarginPct: NaN },
  ]) assert.throws(() => calculatePricing(input));
});

const reference = (price, extra = {}) => ({
  source: 'Loja Centro', price, version: '2.0 Turbo', year: '2022/2023', km: 40000,
  region: 'Brasília/DF', collectedAt: '2026-12-01', daysListed: 20, link: '', ...extra
});

const basePayload = () => ({
  vehicle: { brand: 'Marca', model: 'Modelo', version: '2.0 Turbo', year: '2022/2023', km: 40000, region: 'Brasília/DF' },
  fipePrice: 100000,
  expectedDaysInStock: 30,
  saleBase: 'median',
  params: { desiredMarginPercent: 10, averageClosingDiscountPercent: 5, monthlyCapitalRatePercent: 1, fipeAlertLimitPercent: 10 },
  costs: { preparation: 2000, documentation: 500, sellerCommissionMode: 'brl', sellerCommissionValue: 1000, warranty: 0, marketing: 0 },
  auctionPassage: { enabled: false, discountPercent: '' },
  auctionPurchase: { enabled: true, commissionPercent: 5, icmsPercent: 17, yardFee: 1000, freight: 800, taxes: 0, repairReserve: 0, extraDocumentation: 0, contingencyMode: 'brl', contingencyValue: 0, gainTaxPercent: 0 },
  references: [reference(100000), reference(102000), reference(98000), reference(101000), reference(99000)]
});

test('motor exige referência ou FIPE e recusa estado vazio', () => {
  assert.throws(() => evaluateMarketPricing({}), /referência de mercado ou o valor de FIPE/);
  assert.throws(() => evaluateMarketPricing({ references: [reference(100000, { version: '' })] }), /versão/);
  assert.throws(() => evaluateMarketPricing({ references: [reference(100000, { collectedAt: '' })] }), /data de coleta/);
  assert.throws(() => evaluateMarketPricing({ references: [reference(100000, { link: 'http://loja.com/anuncio' })] }), /https:\/\//);
  assert.throws(() => evaluateMarketPricing({ ...basePayload(), auctionPassage: { enabled: true, discountPercent: '' } }), /deságio/);
  assert.throws(() => evaluateMarketPricing({ ...basePayload(), params: { desiredMarginPercent: 101 } }), /margem desejada/);
});

test('motor calcula venda alvo, teto, equilíbrio e lance máximo com comissão efetiva', () => {
  const result = evaluateMarketPricing(basePayload());
  assert.equal(result.base, 100000);
  assert.equal(result.closingDiscountAmount, 5000);
  assert.equal(result.saleTarget, 95000);
  assert.equal(result.desiredProfit, 9500);
  assert.equal(result.generalCosts, 3500);
  assert.equal(result.auctionCosts, 1800);
  assert.equal(result.capitalBase, 80200);
  assert.equal(result.capitalCost, 802);
  assert.equal(result.totalCosts, 6102);
  assert.equal(result.ceiling, 79398);
  assert.equal(result.breakEven, 88898);
  assert.equal(result.effectiveCommissionPercent, 5.85);
  assert.equal(result.maxBid, Math.round((79398 / 1.0585) * 100) / 100);
  assert.equal(result.stats.validCount, 5);
  assert.equal(result.stats.totalCount, 5);
  assert.equal(result.stats.median, 100000);
  assert.equal(result.stats.weightedMean, 100000);
});

test('motor não esconde teto negativo e sinaliza operação inviável', () => {
  const result = evaluateMarketPricing({
    ...basePayload(),
    costs: { preparation: 90000, documentation: 0, sellerCommissionMode: 'brl', sellerCommissionValue: 0, warranty: 0, marketing: 0 }
  });
  assert.ok(result.ceiling < 0);
  assert.ok(result.alerts.some(alert => alert.level === 'danger'));
});

test('motor detecta discrepantes por IQR e permite reincluir manualmente', () => {
  const payload = {
    ...basePayload(),
    references: [reference(100000), reference(101000), reference(99000), reference(102000), reference(200000)]
  };
  const detected = evaluateMarketPricing(payload);
  assert.equal(detected.stats.totalCount, 5);
  assert.equal(detected.stats.validCount, 4);
  assert.equal(detected.outliers.length, 1);
  assert.match(detected.outliers[0].reason, /IQR/);
  assert.equal(detected.stats.max, 102000);
  assert.ok(detected.alerts.some(alert => /IQR/.test(alert.message)));

  const included = evaluateMarketPricing({
    ...payload,
    references: payload.references.map(item => item.price === 200000 ? { ...item, includeManually: true } : item)
  });
  assert.equal(included.stats.validCount, 5);
  assert.equal(included.stats.max, 200000);
  assert.equal(included.references.filter(item => item.included).reduce((sum, item) => sum + item.weightPercent, 0), 100);
});

test('motor pondera por semelhança e alerta com menos de três referências', () => {
  const result = evaluateMarketPricing({
    ...basePayload(),
    references: [
      reference(100000),
      reference(120000, { version: '1.6', year: '2015/2016', km: 180000, region: 'Goiânia/GO' })
    ]
  });
  const [near, far] = result.references;
  assert.ok(near.weightPercent > far.weightPercent);
  assert.equal(result.references.reduce((sum, item) => sum + item.weightPercent, 0), 100);
  assert.ok(result.alerts.some(alert => /referências válidas/.test(alert.message)));
  assert.equal(result.similarityWeights.version, 0.35);
});

test('motor usa a comissão configurada pela loja e alerta pelo percentual da FIPE', () => {
  const payload = {
    ...basePayload(),
    params: { ...basePayload().params, auctioneerCommissionPercent: 5, icmsPercent: 17, fipeAlertLimitPercent: 80 },
    auctionPurchase: { ...basePayload().auctionPurchase, commissionPercent: '', icmsPercent: '' }
  };
  const result = evaluateMarketPricing(payload);
  assert.equal(result.effectiveCommissionPercent, 5.85);
  assert.equal(result.maxBid, Math.round((79398 / 1.0585) * 100) / 100);
  assert.ok(!result.alerts.some(alert => /limite de/.test(alert.message)));
  assert.ok(evaluateMarketPricing({ ...payload, params: { ...payload.params, fipeAlertLimitPercent: 10 } }).alerts.some(alert => /limite de 10% da FIPE/.test(alert.message)));
});

test('motor desconta a comissão do lance do lucro e do investimento', () => {
  const result = evaluateMarketPricing(basePayload());
  assert.equal(result.purchasePrice, result.maxBid);
  assert.equal(result.commissionOnBid, Math.round(result.maxBid * 0.0585 * 100) / 100);
  assert.ok(Math.abs(result.netProfit - result.desiredProfit) < 0.02);
  assert.ok(result.roiPercent > 0 && result.roiPercent < 100);
});

test('motor mantém compatibilidade da rota calculateMarketPricing', () => {
  const legacy = calculateMarketPricing({ fipePrice: 100000, manualCompetitors: [{ price: 110000 }, { price: 130000 }], hasAuctionRecord: true, auctionDiscountPercent: 20, preparationCost: 2500, desiredMarginPercent: 12 });
  assert.equal(legacy.competitorsCount, 2);
  assert.equal(legacy.suggestedSalePrice, 96000);
  assert.equal(legacy.maxBuyPrice, 81980);
  assert.equal(legacy.competitorsList.length, 2);
  assert.equal(legacy.fipePrice, 100000);
});
