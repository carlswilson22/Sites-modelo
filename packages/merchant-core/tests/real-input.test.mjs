import test from 'node:test';
import assert from 'node:assert/strict';
import { formatRealInput, parseRealInput } from '../src/utils/realInput.js';
import { calculatePricing } from '../src/utils/pricing.js';

test('formata e interpreta valores brasileiros sem perder centavos', () => {
  assert.equal(formatRealInput('2280000,00'), '2.280.000,00');
  assert.equal(formatRealInput('R$ 2.280.000,25'), '2.280.000,25');
  assert.equal(formatRealInput('100000'), '100.000');
  assert.equal(formatRealInput('1,'), '1,');
  assert.equal(formatRealInput(',50'), '0,50');
  assert.equal(parseRealInput('2.280.000,25'), 2280000.25);
  assert.equal(parseRealInput(''), null);
  assert.equal(formatRealInput('1,234'), null);
  assert.equal(formatRealInput('-10'), null);
  assert.equal(formatRealInput('10000000000000'), null);
});

test('a proposta usa a referência e os centavos informados', () => {
  const result = calculatePricing({ fipePrice: parseRealInput('2.280.000,25'), prepCost: 2000, targetMarginPct: 0 });
  assert.equal(result.suggestedSalePrice, 2280000.25);
  assert.equal(result.maxPurchasePrice, 2278000.25);
  const fractional = calculatePricing({ fipePrice: 100.25, prepCost: 2.31, targetMarginPct: 10 });
  assert.equal(fractional.expectedProfit, 10.03);
  assert.equal(fractional.maxPurchasePrice, 87.91);
});
