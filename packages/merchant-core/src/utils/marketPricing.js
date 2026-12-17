const round2 = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const round0 = value => Math.round(Number(value) + Number.EPSILON);

function number(value, fallback = 0) {
  if (value === '' || value === null || value === undefined) return fallback;
  const parsed = typeof value === 'string' ? Number(value.replace(/\s/g, '').replace(/\./g, '').replace(',', '.')) : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function percent(value, fallback = 0) {
  if (value === '' || value === null || value === undefined) return fallback;
  const parsed = typeof value === 'string' ? Number(value.replace('%', '').replace(/\s/g, '').replace(',', '.')) : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function assertRange(label, value, min, max) {
  if (!Number.isFinite(value) || value < min || value > max) throw new Error(`Confira ${label}: use um valor entre ${min} e ${max}.`);
}

const normalize = value => String(value ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const tokens = value => new Set(normalize(value).split(' ').filter(Boolean));

function versionSimilarity(target, reference) {
  const left = tokens(target);
  const right = tokens(reference);
  if (!left.size || !right.size) return 0.5;
  if (normalize(target) === normalize(reference)) return 1;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared += 1;
  return round2(shared / (left.size + right.size - shared));
}

function yearSimilarity(target, reference) {
  const left = Number(String(target ?? '').match(/\d{4}/)?.[0]);
  const right = Number(String(reference ?? '').match(/\d{4}/)?.[0]);
  if (!Number.isFinite(left) || !Number.isFinite(right)) return 0.5;
  const distance = Math.abs(left - right);
  if (distance === 0) return 1;
  if (distance === 1) return 0.75;
  if (distance === 2) return 0.5;
  return 0.25;
}

function kmSimilarity(target, reference) {
  const left = number(target, NaN);
  const right = number(reference, NaN);
  if (!Number.isFinite(left) || !Number.isFinite(right)) return 0.5;
  return round2(Math.max(0.1, 1 - Math.min(1, Math.abs(left - right) / 30000)));
}

function regionSimilarity(target, reference) {
  const left = normalize(target);
  const right = normalize(reference);
  if (!left || !right) return 0.5;
  if (left === right) return 1;
  const leftUf = left.split(' ').at(-1);
  const rightUf = right.split(' ').at(-1);
  return leftUf && leftUf === rightUf ? 0.6 : 0.3;
}

const SIMILARITY_WEIGHTS = { version: 0.35, year: 0.25, km: 0.25, region: 0.15 };

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function quartile(sorted, fraction) {
  const position = (sorted.length - 1) * fraction;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

function normalizeReference(reference, index) {
  const price = number(reference?.price, 0);
  return {
    index,
    source: String(reference?.source ?? '').trim(),
    price,
    version: String(reference?.version ?? '').trim(),
    year: String(reference?.year ?? '').trim(),
    km: reference?.km === '' || reference?.km === null || reference?.km === undefined ? null : number(reference.km, 0),
    region: String(reference?.region ?? '').trim(),
    collectedAt: String(reference?.collectedAt ?? '').trim(),
    daysListed: reference?.daysListed === '' || reference?.daysListed === null || reference?.daysListed === undefined ? null : number(reference.daysListed, 0),
    link: String(reference?.link ?? '').trim(),
    includeManually: reference?.includeManually === true ? true : reference?.includeManually === false ? false : null
  };
}

function validateReference(reference) {
  const missing = [];
  if (!(reference.price > 0)) missing.push('preço anunciado');
  if (!reference.version) missing.push('versão');
  if (!reference.year) missing.push('ano-modelo');
  if (reference.km === null || reference.km < 0) missing.push('quilometragem');
  if (!reference.region) missing.push('região/cidade');
  if (!reference.collectedAt) missing.push('data de coleta');
  if (reference.daysListed === null || reference.daysListed < 0) missing.push('tempo de anúncio em dias');
  if (missing.length) throw new Error(`Referência ${reference.index + 1}: informe ${missing.join(', ')}.`);
  if (reference.link && !/^https:\/\/[^\s]{4,500}$/.test(reference.link)) throw new Error(`Referência ${reference.index + 1}: o link do anúncio precisa começar com https://.`);
}

export function evaluateMarketPricing(input = {}) {
  const legacyReferences = Array.isArray(input.manualCompetitors) ? input.manualCompetitors : null;
  const payload = {
    ...input,
    params: {
      desiredMarginPercent: input.desiredMarginPercent,
      ...(input.params || {})
    },
    costs: {
      preparation: input.preparationCost,
      ...(input.costs || {})
    },
    auctionPassage: {
      enabled: input.hasAuctionRecord === true,
      discountPercent: input.auctionDiscountPercent,
      ...(input.auctionPassage || {})
    },
    auctionPurchase: {
      enabled: input.buyAtAuction === true,
      commissionPercent: input.auctionCommission,
      yardFee: input.auctionFees,
      freight: input.transportCost,
      ...(input.auctionPurchase || {})
    }
  };
  const vehicle = payload.vehicle || {};
  const params = payload.params;
  const costs = payload.costs;
  const passage = payload.auctionPassage;
  const purchase = payload.auctionPurchase;

  const fipePrice = number(payload.fipePrice, 0);
  const askingPrice = payload.askingPrice === '' || payload.askingPrice === null || payload.askingPrice === undefined ? null : number(payload.askingPrice, 0);
  const expectedDaysInStock = Math.max(0, number(payload.expectedDaysInStock, 0));

  const desiredMarginPercent = percent(params.desiredMarginPercent, 0);
  const closingDiscountPercent = percent(params.averageClosingDiscountPercent, 0);
  const monthlyCapitalRatePercent = percent(params.monthlyCapitalRatePercent, 0);
  const passageDiscountPercent = percent(passage.discountPercent, 0);
  const auctioneerCommissionPercent = percent(purchase.commissionPercent === '' || purchase.commissionPercent === null || purchase.commissionPercent === undefined ? params.auctioneerCommissionPercent : purchase.commissionPercent, 0);
  const auctionIcmsPercent = percent(purchase.icmsPercent === '' || purchase.icmsPercent === null || purchase.icmsPercent === undefined ? params.icmsPercent : purchase.icmsPercent, 0);
  const fipeLimitSource = purchase.fipeAlertLimitPercent === '' || purchase.fipeAlertLimitPercent === null || purchase.fipeAlertLimitPercent === undefined ? params.fipeAlertLimitPercent : purchase.fipeAlertLimitPercent;
  const fipeAlertLimitPercent = percent(fipeLimitSource, 0);
  const gainTaxPercent = percent(purchase.gainTaxPercent, 0);

  assertRange('a margem desejada (0 a 100%)', desiredMarginPercent, 0, 100);
  assertRange('o desconto médio de fechamento (0 a 100%)', closingDiscountPercent, 0, 100);
  assertRange('a taxa mensal de capital (0 a 100%)', monthlyCapitalRatePercent, 0, 100);
  assertRange('o desconto por leilão (0 a 100%)', passageDiscountPercent, 0, 100);
  assertRange('a comissão do leiloeiro (0 a 100%)', auctioneerCommissionPercent, 0, 100);
  assertRange('o ICMS do leilão (0 a 100%)', auctionIcmsPercent, 0, 100);
  assertRange('o limite de alerta sobre a FIPE (0 a 100%)', fipeAlertLimitPercent, 0, 100);
  assertRange('o imposto sobre ganho (0 a 100%)', gainTaxPercent, 0, 100);
  if (fipePrice < 0) throw new Error('Confira o valor de FIPE: use um valor não negativo.');
  if (askingPrice !== null && askingPrice < 0) throw new Error('Confira o preço pedido: use um valor não negativo.');

  const passageEnabled = passage.enabled === true;
  const purchaseEnabled = purchase.enabled === true;
  if (passageEnabled && (passage.discountPercent === '' || passage.discountPercent === null)) {
    throw new Error('Informe o deságio de leilão (pode ser zero) para calcular com histórico de leilão.');
  }

  const references = (Array.isArray(payload.references) ? payload.references : legacyReferences || []).map(normalizeReference);
  if (!legacyReferences || Array.isArray(payload.references)) for (const reference of references) validateReference(reference);
  if (!references.length && !(fipePrice > 0)) throw new Error('Informe ao menos uma referência de mercado ou o valor de FIPE.');

  const prices = references.map(reference => reference.price);
  const sortedPrices = [...prices].sort((a, b) => a - b);
  const lowerBound = references.length >= 4 ? quartile(sortedPrices, 0.25) - 1.5 * (quartile(sortedPrices, 0.75) - quartile(sortedPrices, 0.25)) : null;
  const upperBound = references.length >= 4 ? quartile(sortedPrices, 0.75) + 1.5 * (quartile(sortedPrices, 0.75) - quartile(sortedPrices, 0.25)) : null;

  const scored = references.map(reference => {
    const similarity = {
      version: versionSimilarity(vehicle.version, reference.version),
      year: yearSimilarity(vehicle.year, reference.year),
      km: kmSimilarity(vehicle.km, reference.km),
      region: regionSimilarity(vehicle.region, reference.region)
    };
    const score = round2(
      similarity.version * SIMILARITY_WEIGHTS.version +
      similarity.year * SIMILARITY_WEIGHTS.year +
      similarity.km * SIMILARITY_WEIGHTS.km +
      similarity.region * SIMILARITY_WEIGHTS.region
    );
    const outlier = lowerBound !== null && (reference.price < lowerBound || reference.price > upperBound);
    const included = reference.includeManually === null ? !outlier : reference.includeManually;
    const reason = outlier
      ? `Preço fora da faixa IQR (${round0(lowerBound)} a ${round0(upperBound)}).`
      : '';
    return { ...reference, similarity, score, outlier, included, reason, weight: 0, weightPercent: 0 };
  });

  const valid = scored.filter(reference => reference.included);
  const totalScore = valid.reduce((sum, reference) => sum + reference.score, 0);
  for (const reference of scored) {
    reference.weight = reference.included && totalScore > 0 ? round2(reference.score / totalScore) : 0;
    reference.weightPercent = round2(reference.weight * 100);
  }

  const validPrices = valid.map(reference => reference.price);
  const min = validPrices.length ? Math.min(...validPrices) : null;
  const max = validPrices.length ? Math.max(...validPrices) : null;
  const medianPrice = median(validPrices);
  const simpleAverage = validPrices.length ? validPrices.reduce((sum, price) => sum + price, 0) / validPrices.length : null;
  const weightedMean = validPrices.length && totalScore > 0
    ? valid.reduce((sum, reference) => sum + reference.price * reference.weight, 0)
    : simpleAverage;

  const saleBase = payload.saleBase === 'weighted' ? 'weighted' : 'median';
  const base = saleBase === 'weighted' ? (weightedMean ?? fipePrice) : (medianPrice ?? fipePrice);
  if (!(base > 0)) throw new Error('Sem referências válidas e sem FIPE não é possível calcular a base de venda.');

  const closingDiscountAmount = base * (closingDiscountPercent / 100);
  const afterClosing = base - closingDiscountAmount;
  const passageDiscountAmount = passageEnabled ? afterClosing * (passageDiscountPercent / 100) : 0;
  const saleTarget = afterClosing - passageDiscountAmount;
  const desiredProfit = saleTarget * (desiredMarginPercent / 100);

  const sellerCommissionMode = costs.sellerCommissionMode === 'percent' ? 'percent' : 'brl';
  const sellerCommissionValue = number(costs.sellerCommissionValue, 0);
  const sellerCommission = sellerCommissionMode === 'percent' ? saleTarget * (sellerCommissionValue / 100) : sellerCommissionValue;

  const preparation = number(costs.preparation, 0);
  const documentation = number(costs.documentation, 0);
  const warranty = number(costs.warranty, 0);
  const marketing = number(costs.marketing, 0);
  const repairReserveMode = purchase.repairReserveMode === 'replace' ? 'replace' : 'sum';
  const repairReserve = purchaseEnabled ? number(purchase.repairReserve, 0) : 0;
  const effectivePreparation = repairReserveMode === 'replace' ? Math.max(0, repairReserve) : preparation + repairReserve;

  const yardFee = purchaseEnabled ? number(purchase.yardFee, 0) : 0;
  const freight = purchaseEnabled ? number(purchase.freight, 0) : 0;
  const taxes = purchaseEnabled ? number(purchase.taxes, 0) : 0;
  const extraDocumentation = purchaseEnabled ? number(purchase.extraDocumentation, 0) : 0;
  const contingencyMode = purchase.contingencyMode === 'percent' ? 'percent' : 'brl';
  const contingencyValue = purchaseEnabled ? number(purchase.contingencyValue, 0) : 0;
  const contingency = purchaseEnabled
    ? (contingencyMode === 'percent' ? saleTarget * (contingencyValue / 100) : contingencyValue)
    : 0;
  const gainTax = gainTaxPercent > 0 ? desiredProfit * (gainTaxPercent / 100) : 0;

  const generalCosts = effectivePreparation + documentation + sellerCommission + warranty + marketing;
  const auctionCosts = yardFee + freight + taxes + extraDocumentation + contingency + gainTax;
  const costsWithoutCapital = generalCosts + auctionCosts;

  const ceilingBeforeCapital = saleTarget - desiredProfit - costsWithoutCapital;
  const capitalBase = number(costs.capitalBase, 0) > 0 ? number(costs.capitalBase, 0) : Math.max(0, ceilingBeforeCapital);
  const capitalCost = monthlyCapitalRatePercent > 0 && expectedDaysInStock > 0
    ? capitalBase * (monthlyCapitalRatePercent / 100) * (expectedDaysInStock / 30)
    : 0;

  const totalCosts = costsWithoutCapital + capitalCost;
  const ceiling = saleTarget - desiredProfit - totalCosts;
  const breakEven = saleTarget - totalCosts;

  const effectiveCommissionPercent = auctioneerCommissionPercent * (1 + auctionIcmsPercent / 100);
  const maxBid = purchaseEnabled ? ceiling / (1 + effectiveCommissionPercent / 100) : null;

  const purchasePrice = askingPrice !== null ? askingPrice : (maxBid === null ? ceiling : maxBid);
  const commissionOnBid = purchaseEnabled && maxBid !== null ? Math.max(0, purchasePrice) * (effectiveCommissionPercent / 100) : 0;
  const netProfit = saleTarget - purchasePrice - totalCosts - commissionOnBid;
  const marginOnSalePercent = saleTarget > 0 ? (netProfit / saleTarget) * 100 : 0;
  const invested = purchasePrice + totalCosts + commissionOnBid;
  const roiPercent = invested > 0 ? (netProfit / invested) * 100 : 0;
  const askingDifference = askingPrice !== null ? askingPrice - ceiling : null;

  const alerts = [];
  if (valid.length < 3) alerts.push({ level: 'warning', message: `Apenas ${valid.length} de ${references.length} referências válidas. O ideal são 5 comparáveis.` });
  const outliers = scored.filter(reference => reference.outlier);
  if (outliers.length) alerts.push({ level: 'info', message: `${outliers.length} referência(s) fora da faixa IQR. Revise a inclusão manual antes de decidir.` });
  if (passageEnabled) alerts.push({ level: 'warning', message: 'Vendas com passagem por leilão devem usar comparáveis de leilão, não a FIPE cheia; há menor liquidez na troca, possíveis restrições e custo maior de seguro. Consulte um advogado sobre a declaração no contrato.' });
  if (fipeAlertLimitPercent > 0 && fipePrice > 0 && maxBid !== null && maxBid > fipePrice * (fipeAlertLimitPercent / 100)) {
    alerts.push({ level: 'warning', message: `Lance máximo acima do limite de ${fipeAlertLimitPercent}% da FIPE (${(fipePrice * (fipeAlertLimitPercent / 100)).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}).` });
  }
  if (expectedDaysInStock > 60) alerts.push({ level: 'info', message: `Prazo de ${expectedDaysInStock} dias acima de 60. Sugestão de revisão de 1% a 2% a cada 15 dias sem contato qualificado.` });
  if (ceiling < 0) alerts.push({ level: 'danger', message: 'Teto de compra negativo: a operação não fecha com os custos e a margem informados.' });
  if (askingDifference !== null && askingDifference > 0) alerts.push({ level: 'info', message: `O preço pedido está ${round2(askingDifference).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} acima do teto de compra.` });

  const memory = [
    { label: 'Base de venda', value: round2(base), detail: saleBase === 'weighted' ? 'Média ponderada das referências válidas por semelhança.' : 'Mediana das referências válidas.' },
    { label: 'Desconto médio de fechamento', value: round2(-closingDiscountAmount), detail: `${closingDiscountPercent}% sobre a base.` },
    { label: 'Deságio de passagem por leilão', value: round2(-passageDiscountAmount), detail: passageEnabled ? `${passageDiscountPercent}% sobre a base já descontada.` : 'Modo desativado.' },
    { label: 'Preço de venda alvo', value: round2(saleTarget), detail: 'Base menos descontos.' },
    { label: 'Lucro desejado', value: round2(-desiredProfit), detail: `${desiredMarginPercent}% sobre o preço de venda alvo.` },
    { label: 'Preparação considerada', value: round2(-effectivePreparation), detail: repairReserveMode === 'replace' ? 'Reserva de reparo substitui a preparação.' : 'Preparação somada à reserva de reparo.' },
    { label: 'Documentação e transferência', value: round2(-documentation), detail: 'Documentação geral.' },
    { label: 'Comissão do vendedor', value: round2(-sellerCommission), detail: sellerCommissionMode === 'percent' ? `${sellerCommissionValue}% sobre a venda alvo.` : 'Valor fixo informado.' },
    { label: 'Garantia e pós-venda', value: round2(-warranty), detail: 'Custo informado pela loja.' },
    { label: 'Anúncio e marketing', value: round2(-marketing), detail: 'Custo informado pela loja.' },
    { label: 'Custo de capital parado', value: round2(-capitalCost), detail: `${monthlyCapitalRatePercent}% ao mês por ${expectedDaysInStock} dias sobre a base de compra estimada de ${round2(capitalBase).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.` },
    { label: 'Pátio e taxa administrativa', value: round2(-yardFee), detail: purchaseEnabled ? 'Custo do leilão.' : 'Modo desativado.' },
    { label: 'Frete e guincho', value: round2(-freight), detail: purchaseEnabled ? 'Custo do leilão.' : 'Modo desativado.' },
    { label: 'IPVA e multas', value: round2(-taxes), detail: purchaseEnabled ? 'Custo do leilão.' : 'Modo desativado.' },
    { label: 'Documentação adicional', value: round2(-extraDocumentation), detail: purchaseEnabled ? 'Além da documentação geral, sem duplicidade.' : 'Modo desativado.' },
    { label: 'Margem de imprevistos', value: round2(-contingency), detail: contingencyMode === 'percent' ? `${contingencyValue}% sobre a venda alvo.` : 'Valor fixo informado.' },
    { label: 'Imposto sobre ganho', value: round2(-gainTax), detail: gainTaxPercent > 0 ? `${gainTaxPercent}% sobre o lucro desejado.` : 'Não aplicado.' },
    { label: 'Custos totais', value: round2(-totalCosts), detail: 'Custos gerais mais custos do leilão, sem duplicidade.' },
    { label: 'Teto de compra com margem', value: round2(ceiling), detail: 'Venda alvo menos lucro desejado e custos totais.' },
    { label: 'Ponto de equilíbrio', value: round2(breakEven), detail: 'Venda alvo menos custos totais.' },
    { label: 'Comissão efetiva do leilão', value: round2(effectiveCommissionPercent), detail: `${auctioneerCommissionPercent}% x (1 + ${auctionIcmsPercent}% de ICMS).` },
    { label: 'Lance máximo', value: maxBid === null ? null : round2(maxBid), detail: purchaseEnabled ? 'Teto antes da comissão dividido por 1 + comissão efetiva.' : 'Modo de lance desativado.' },
    { label: 'Comissão do leiloeiro sobre o lance', value: round2(-commissionOnBid), detail: purchaseEnabled ? `${round2(effectiveCommissionPercent)}% sobre o lance de ${round2(purchasePrice).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.` : 'Modo de lance desativado.' }
  ];

  return {
    saleBase,
    base: round2(base),
    saleTarget: round2(saleTarget),
    closingDiscountPercent,
    closingDiscountAmount: round2(closingDiscountAmount),
    passageDiscountPercent: passageEnabled ? passageDiscountPercent : 0,
    passageDiscountAmount: round2(passageDiscountAmount),
    desiredMarginPercent,
    desiredProfit: round2(desiredProfit),
    generalCosts: round2(generalCosts),
    auctionCosts: round2(auctionCosts),
    capitalBase: round2(capitalBase),
    capitalCost: round2(capitalCost),
    totalCosts: round2(totalCosts),
    ceiling: round2(ceiling),
    breakEven: round2(breakEven),
    effectiveCommissionPercent: round2(effectiveCommissionPercent),
    maxBid: maxBid === null ? null : round2(maxBid),
    purchasePrice: round2(purchasePrice),
    commissionOnBid: round2(commissionOnBid),
    netProfit: round2(netProfit),
    marginOnSalePercent: round2(marginOnSalePercent),
    roiPercent: round2(roiPercent),
    askingDifference: askingDifference === null ? null : round2(askingDifference),
    expectedDaysInStock,
    stats: {
      min: min === null ? null : round2(min),
      median: medianPrice === null ? null : round2(medianPrice),
      max: max === null ? null : round2(max),
      weightedMean: weightedMean === null ? null : round2(weightedMean),
      simpleAverage: simpleAverage === null ? null : round2(simpleAverage),
      validCount: valid.length,
      totalCount: references.length
    },
    references: scored,
    outliers,
    alerts,
    memory,
    similarityWeights: SIMILARITY_WEIGHTS
  };
}

export function calculateMarketPricing(payload = {}) {
  const result = evaluateMarketPricing(payload);
  return {
    ...result,
    fipePrice: round2(number(payload.fipePrice, 0)),
    competitorsCount: result.stats.validCount,
    competitorsList: result.references.filter(reference => reference.included).map(reference => ({
      link: reference.link,
      title: reference.source || 'Anúncio referência',
      price: reference.price,
      year: reference.year,
      km: reference.km ?? 0
    })),
    avgCompetitorPrice: result.stats.simpleAverage === null ? round2(number(payload.fipePrice, 0)) : round0(result.stats.simpleAverage),
    hasAuctionRecord: payload.hasAuctionRecord === true || payload.auctionPassage?.enabled === true,
    auctionDiscountPercent: result.passageDiscountPercent,
    auctionDeduction: round0(result.passageDiscountAmount),
    regionalLiquidity: payload.regionalLiquidity || 'media',
    preparationCost: round2(number(payload.costs?.preparation ?? payload.preparationCost, 0)),
    desiredMarginPercent: result.desiredMarginPercent,
    targetProfit: round0(result.desiredProfit),
    suggestedSalePrice: round0(result.saleTarget),
    maxBuyPrice: round0(result.ceiling)
  };
}
