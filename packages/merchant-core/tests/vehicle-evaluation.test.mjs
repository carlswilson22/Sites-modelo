import test from 'node:test';
import assert from 'node:assert/strict';
import { marketAnalysisDetails } from '../src/utils/marketAnalysisDetails.js';
import { calculateMarketPricing } from '../src/utils/marketPricing.js';

test('detalha preços, ajustes e lance máximo com comissão e despesas', () => {
  const base = calculateMarketPricing({ fipePrice: 100000, manualCompetitors: [{ price: 110000 }, { price: 130000 }], regionalLiquidity: 'baixa', hasAuctionRecord: true, auctionDiscountPercent: 20, preparationCost: 2500, desiredMarginPercent: 12 });
  const report = marketAnalysisDetails(base, { auctionCommission: 5, auctionFees: 2000, transportCost: 1500 });
  assert.equal(report.min, 110000); assert.equal(report.max, 130000); assert.equal(report.median, 120000);
  assert.equal(report.weightedBase, 114000); assert.equal(report.afterAuction, 91200); assert.equal(report.liquidityAdjustment, -3648);
  assert.equal(report.maxBid, (74546 - 3500) / 1.05);
  assert.equal(report.exceedsBudget, false);
});

test('sem concorrentes não inventa faixa e detecta custos acima do teto', () => {
  const base = calculateMarketPricing({ fipePrice: 100000, manualCompetitors: [] });
  const report = marketAnalysisDetails(base, { auctionFees: 200000 });
  assert.equal(report.median, null); assert.equal(report.min, null); assert.equal(report.weightedBase, 100000);
  assert.equal(report.maxBid, 0); assert.equal(report.exceedsBudget, true);
  assert.throws(() => marketAnalysisDetails(base, { auctionCommission: 101 }), /comissão/);
});
