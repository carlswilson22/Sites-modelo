export function marketAnalysisDetails(result, { auctionCommission = 0, auctionFees = 0, transportCost = 0 } = {}) {
  const commission = Number(auctionCommission), fees = Number(auctionFees), transport = Number(transportCost);
  if (![commission, fees, transport].every(Number.isFinite) || commission < 0 || commission > 100 || fees < 0 || transport < 0) throw new Error('Confira a comissão de 0 a 100% e os custos adicionais não negativos.');
  const prices = (result.competitorsList || []).map(item => Number(item.price)).filter(price => Number.isFinite(price) && price > 0).sort((a, b) => a - b);
  const middle = Math.floor(prices.length / 2);
  const median = prices.length ? prices.length % 2 ? prices[middle] : (prices[middle - 1] + prices[middle]) / 2 : null;
  const average = prices.length ? prices.reduce((sum, price) => sum + price, 0) / prices.length : null;
  const weightedBase = prices.length ? average * .7 + result.fipePrice * .3 : result.fipePrice;
  const afterAuction = weightedBase * (1 - (result.hasAuctionRecord ? Number(result.auctionDiscountPercent) / 100 : 0));
  const maxBid = Math.max(0, (result.maxBuyPrice - fees - transport) / (1 + commission / 100));
  return { min: prices[0] ?? null, max: prices.at(-1) ?? null, median, weightedBase, afterAuction, liquidityAdjustment: result.suggestedSalePrice - afterAuction, differenceToReference: result.suggestedSalePrice - result.fipePrice, commission, fees, transport, maxBid, exceedsBudget: fees + transport > result.maxBuyPrice };
}
