/**
 * packages/merchant-core/src/utils/fipeEvaluation.js
 * Motor determinístico da Avaliação & Proposta FIPE.
 * Nenhum percentual, taxa ou margem vem travado no código: tudo chega pelos parâmetros da loja.
 */

export const EVALUATION_MODES = [
  {
    id: 'captacao',
    label: 'Nova captação / Troca (Compra)',
    badge: 'Compra direta ou troca',
    guidance: 'Calcula teto máximo de compra, margem alvo e proposta inicial para adquirir ou receber o veículo na troca.'
  },
  {
    id: 'consignacao',
    label: 'Consignação',
    badge: 'Intermediação sem capital imobilizado',
    guidance: 'Sem desembolso de compra nem custo de capital parado: calcula comissão da loja e repasse líquido ao proprietário.'
  },
  {
    id: 'estoque',
    label: 'Reavaliar carro do estoque',
    badge: 'Reprecificação e giro de pátio',
    guidance: 'Reavalia preço de anúncio, desconto de giro e ponto de equilíbrio sobre um veículo já existente no estoque.'
  }
];

export const EVALUATION_STATUSES = [
  { id: 'rascunho', label: 'Rascunho' },
  { id: 'apresentada', label: 'Apresentada' },
  { id: 'em_negociacao', label: 'Em negociação' },
  { id: 'aceita', label: 'Aceita' },
  { id: 'recusada', label: 'Recusada' },
  { id: 'expirada', label: 'Expirada' },
  { id: 'convertida', label: 'Convertida' }
];

export const ADJUSTMENT_GROUPS = [
  {
    id: 'condition',
    label: 'Estado geral',
    options: [
      { id: 'excelente', label: 'Excelente' },
      { id: 'bom', label: 'Bom' },
      { id: 'regular', label: 'Regular' },
      { id: 'reparos_pesados', label: 'Reparos pesados' }
    ]
  },
  {
    id: 'history',
    label: 'Histórico',
    options: [
      { id: 'revisoes_em_dia', label: 'Revisões em dia' },
      { id: 'unico_dono', label: 'Único dono' },
      { id: 'manual_chave', label: 'Manual e chave reserva' }
    ]
  },
  {
    id: 'alerts',
    label: 'Alertas',
    options: [
      { id: 'leilao', label: 'Passagem por leilão' },
      { id: 'sinistro', label: 'Sinistro/recuperado' },
      { id: 'restricao', label: 'Restrição/alienação' }
    ]
  }
];

export const AUCTION_ALERT = 'Passagem por leilão ou sinistro marcado: valide o preço de venda em anúncios comparáveis no Precificador de Mercado antes de fechar. A FIPE cheia não representa esse veículo.';

export const PROPOSAL_CONDITION = 'Sujeito à aprovação em vistoria cautelar e conferência documental.';

export const INTERNAL_ONLY_FIELDS = [
  'targetProfit', 'minProfit', 'targetMarginPct', 'minMarginPct', 'roiPercent', 'breakEven',
  'maxPurchasePrice', 'maxPurchaseAtMinMargin', 'initialProposal', 'totalCosts', 'purchaseToFipePct',
  'profitAtAsking', 'internalNotes', 'investedCost', 'consignmentCommission', 'ownerPayout'
];

const round2 = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const round1 = value => Math.round((Number(value) + Number.EPSILON) * 10) / 10;

export function toNumber(value) {
  if (value === '' || value === null || value === undefined) return null;
  const parsed = Number(String(value).trim().replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

/** Valores monetários em pt-BR: ponto é separador de milhar e vírgula é decimal. */
export function parseMoney(value) {
  if (value === '' || value === null || value === undefined) return null;
  const text = String(value).trim().replace(/^R\$\s*/i, '').replace(/\s/g, '');
  if (!text) return null;
  const parsed = Number(text.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

const nonNegative = value => {
  const parsed = parseMoney(value);
  return parsed === null || parsed < 0 ? null : parsed;
};

export function formatBrl(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '—';
  return amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatPercent(value, digits = 1) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '—';
  return `${amount.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
}

export function formatKm(value) {
  const amount = toNumber(value);
  if (amount === null) return '—';
  return `${amount.toLocaleString('pt-BR')} km`;
}

export function emptyCosts() {
  return {
    preparation: '',
    documentation: '',
    sellerCommissionMode: 'percent',
    sellerCommissionValue: '',
    warrantyMarketing: '',
    otherCosts: '',
    taxesPercent: '',
    capitalMonthlyRatePercent: '',
    expectedDaysInStock: ''
  };
}

export function emptyEvaluation() {
  return {
    mode: 'captacao',
    stockVehicleId: '',
    vehicle: { brand: '', model: '', version: '', yearManufacture: '', yearModel: '', color: '', transmission: '', fuel: '', plate: '', km: '' },
    owner: { name: '', phone: '', appraiser: '' },
    askingPrice: '',
    fipePrice: '',
    fipeMonth: '',
    fipeCode: '',
    salePrice: '',
    investedCost: '',
    giroDiscountPct: '',
    consignmentFeePct: '',
    consignmentFloor: '',
    paymentCondition: 'À vista (PIX / TED)',
    installmentSummary: '',
    tradeInSummary: '',
    clientNotes: '',
    internalNotes: '',
    adjustments: {},
    costs: emptyCosts(),
    targetMarginPct: '',
    minMarginPct: '',
    negotiationSlackPct: '',
    debts: '',
    validityDays: '7'
  };
}

/**
 * Ajustes de mercado escolhidos pelo avaliador, com impacto configurado pela loja.
 * `impacts` é um mapa id -> percentual (positivo ou negativo). Sem impacto configurado, o ajuste é neutro.
 */
export function applyAdjustments(basePrice, selected = {}, impacts = {}) {
  const base = Number(basePrice);
  if (!Number.isFinite(base) || base <= 0) return { price: 0, applied: [] };
  const applied = [];
  let total = 0;
  for (const group of ADJUSTMENT_GROUPS) {
    const chosen = selected?.[group.id];
    if (!chosen) continue;
    const impact = toNumber(impacts?.[chosen]);
    if (impact === null || impact === 0) continue;
    total += impact;
    applied.push({ id: chosen, impact });
  }
  return { price: round2(base * (1 + total / 100)), applied, totalPercent: round2(total) };
}

function requirePositive(value, label) {
  const parsed = parseMoney(value);
  if (parsed === null || parsed <= 0) throw new Error(`Confira ${label}: informe um valor maior que zero.`);
  return parsed;
}

function requirePercent(value, label, { optional = false, max = 100 } = {}) {
  if (value === '' || value === null || value === undefined) {
    if (optional) return null;
    throw new Error(`Confira ${label}: informe um percentual entre 0 e ${max}.`);
  }
  const parsed = toNumber(value);
  if (parsed === null || parsed < 0 || parsed > max) throw new Error(`Confira ${label}: use um percentual entre 0 e ${max}.`);
  return parsed;
}

/**
 * Calcula a proposta completa.
 * Regra do capital parado: incide sobre o valor investido no veículo
 * (venda − lucro alvo − custos diretos de preparo), nunca sobre comissão e impostos,
 * que só existem no momento da venda.
 */
export function evaluateFipeProposal(input = {}) {
  const mode = EVALUATION_MODES.some(item => item.id === input.mode) ? input.mode : 'captacao';
  const fipePrice = requirePositive(input.fipePrice, 'o valor FIPE');
  const salePrice = requirePositive(input.salePrice ?? input.fipePrice, 'o preço sugerido de venda');
  const targetMarginPct = requirePercent(input.targetMarginPct, 'a margem alvo sobre a venda');
  const minMarginPct = requirePercent(input.minMarginPct, 'a margem mínima', { optional: true });
  const slackPct = requirePercent(input.negotiationSlackPct, 'a folga de negociação', { optional: true, max: 90 });
  const taxesPercent = requirePercent(input.costs?.taxesPercent, 'os impostos sobre a venda', { optional: true });
  const capitalRate = mode === 'consignacao'
    ? null
    : requirePercent(input.costs?.capitalMonthlyRatePercent, 'o custo mensal de capital', { optional: true, max: 100 });

  const preparation = nonNegative(input.costs?.preparation) ?? 0;
  const documentation = nonNegative(input.costs?.documentation) ?? 0;
  const warrantyMarketing = nonNegative(input.costs?.warrantyMarketing) ?? 0;
  const otherCosts = nonNegative(input.costs?.otherCosts) ?? 0;
  const debts = nonNegative(input.debts) ?? 0;
  const days = mode === 'consignacao' ? 0 : (nonNegative(input.costs?.expectedDaysInStock) ?? 0);

  const commissionMode = input.costs?.sellerCommissionMode === 'brl' ? 'brl' : 'percent';
  const commissionRaw = nonNegative(input.costs?.sellerCommissionValue) ?? 0;
  const commission = commissionMode === 'brl' ? commissionRaw : round2(salePrice * (commissionRaw / 100));

  const targetProfit = round2(salePrice * (targetMarginPct / 100));
  const minProfit = minMarginPct === null ? targetProfit : round2(salePrice * (minMarginPct / 100));
  const taxes = taxesPercent === null ? 0 : round2(salePrice * (taxesPercent / 100));

  const directCosts = round2(preparation + documentation + otherCosts);
  const capitalBase = Math.max(0, round2(salePrice - targetProfit - directCosts));
  const capitalCost = capitalRate === null || days <= 0 ? 0 : round2(capitalBase * (capitalRate / 100) * (days / 30));

  const totalCosts = round2(directCosts + commission + warrantyMarketing + taxes + capitalCost);
  const maxPurchasePrice = Math.max(0, round2(salePrice - targetProfit - totalCosts));
  const maxPurchaseAtMinMargin = Math.max(0, round2(salePrice - minProfit - totalCosts));
  const breakEven = Math.max(0, round2(salePrice - totalCosts));
  const initialProposal = slackPct === null ? maxPurchasePrice : Math.max(0, round2(maxPurchasePrice * (1 - slackPct / 100)));

  const invested = round2(maxPurchasePrice + totalCosts);
  const roiPercent = invested > 0 ? round2((targetProfit / invested) * 100) : 0;
  const purchaseToFipePct = fipePrice > 0 ? round1((maxPurchasePrice / fipePrice) * 100) : 0;
  const maxPurchaseToFipePct = fipePrice > 0 ? round1((maxPurchaseAtMinMargin / fipePrice) * 100) : 0;

  const askingPrice = nonNegative(input.askingPrice);
  const askingDifference = askingPrice === null ? null : round2(askingPrice - maxPurchasePrice);
  const profitAtAsking = askingPrice === null ? null : round2(salePrice - askingPrice - totalCosts);

  const consignmentFeePct = requirePercent(input.consignmentFeePct, 'a taxa de consignação', { optional: true }) ?? targetMarginPct;
  const consignmentFloor = nonNegative(input.consignmentFloor);
  const consignmentCommission = round2(salePrice * (consignmentFeePct / 100));
  const ownerPayout = Math.max(0, round2(salePrice - consignmentCommission - directCosts - debts));
  const storeConsignmentNet = round2(consignmentCommission - commission - taxes - warrantyMarketing);

  const giroDiscountPct = requirePercent(input.giroDiscountPct, 'o desconto de giro', { optional: true, max: 60 }) ?? 0;
  const suggestedReprice = round2(salePrice * (1 - giroDiscountPct / 100));
  const investedCost = nonNegative(input.investedCost) ?? 0;
  const stockProjectedMargin = round2(suggestedReprice - investedCost - totalCosts);
  const stockBreakEven = round2(investedCost + totalCosts);

  let netProposal = Math.max(0, round2(fipePrice - preparation - debts));
  let modeRecommendation = 'Proposta calculada com base na margem alvo e custos da loja.';
  if (mode === 'captacao') {
    if (askingPrice !== null) {
      if (askingPrice <= maxPurchasePrice) modeRecommendation = 'Compra recomendada: pedido do cliente dentro do teto alvo da loja.';
      else if (askingPrice <= maxPurchaseAtMinMargin) modeRecommendation = 'Negociável: pedido entre o teto alvo e o teto mínimo de margem.';
      else modeRecommendation = 'Acima do teto máximo: contra-oferta obrigatória para preservar a margem mínima.';
    }
  } else if (mode === 'consignacao') {
    netProposal = ownerPayout;
    if (consignmentFloor !== null && ownerPayout < consignmentFloor) {
      modeRecommendation = `Atenção ao piso: repasse líquido (${formatBrl(ownerPayout)}) está abaixo do piso do proprietário (${formatBrl(consignmentFloor)}).`;
    } else {
      modeRecommendation = `Consignação viável: comissão da loja de ${formatPercent(consignmentFeePct)} (${formatBrl(consignmentCommission)}) sem imobilizar capital.`;
    }
  } else if (mode === 'estoque') {
    netProposal = suggestedReprice;
    if (investedCost > 0 && suggestedReprice < stockBreakEven) {
      modeRecommendation = `Alerta de prejuízo: preço reavaliado (${formatBrl(suggestedReprice)}) fica abaixo do equilíbrio (${formatBrl(stockBreakEven)}).`;
    } else if (giroDiscountPct > 0) {
      modeRecommendation = `Reprecificação de giro: novo anúncio de ${formatBrl(suggestedReprice)} (${formatPercent(giroDiscountPct)} de ajuste).`;
    } else {
      modeRecommendation = `Preço mantido em ${formatBrl(suggestedReprice)} com equilíbrio em ${formatBrl(stockBreakEven)}.`;
    }
  }

  return {
    mode,
    fipePrice,
    salePrice,
    targetMarginPct,
    minMarginPct,
    targetProfit,
    minProfit,
    preparation,
    documentation,
    warrantyMarketing,
    otherCosts,
    debts,
    commission,
    commissionMode,
    commissionRaw,
    taxes,
    capitalCost,
    capitalBase,
    capitalRate,
    days,
    directCosts,
    totalCosts,
    maxPurchasePrice,
    maxPurchaseAtMinMargin,
    breakEven,
    initialProposal,
    roiPercent,
    purchaseToFipePct,
    maxPurchaseToFipePct,
    askingPrice,
    askingDifference,
    profitAtAsking,
    consignmentFeePct,
    consignmentFloor,
    consignmentCommission,
    ownerPayout,
    storeConsignmentNet,
    giroDiscountPct,
    suggestedReprice,
    investedCost,
    stockProjectedMargin,
    stockBreakEven,
    modeRecommendation,
    netProposal,
    netProposalPercent: fipePrice > 0 ? round2((netProposal / fipePrice) * 100) : 0
  };
}

/** Memória de cálculo linha a linha, sem somar nenhum custo em duplicidade. */
export function buildCalculationMemory(result) {
  if (!result) return [];
  const rows = [
    { label: 'Preço sugerido de venda', value: result.salePrice, kind: 'money' },
    { label: `(-) Lucro alvo (${formatPercent(result.targetMarginPct)})`, value: -result.targetProfit, kind: 'money' },
    { label: '(-) Preparação, estética e mecânica', value: -result.preparation, kind: 'money' },
    { label: '(-) Laudo cautelar e documentação', value: -result.documentation, kind: 'money' },
    { label: '(-) Outros custos previstos', value: -result.otherCosts, kind: 'money' },
    { label: `(-) Comissão do vendedor${result.commissionMode === 'percent' ? ` (${formatPercent(result.commissionRaw, 2)})` : ' (valor fixo)'}`, value: -result.commission, kind: 'money' },
    { label: '(-) Garantia, anúncios e portais', value: -result.warrantyMarketing, kind: 'money' },
    { label: '(-) Impostos estimados sobre a venda', value: -result.taxes, kind: 'money' },
    { label: `(-) Capital parado (${formatPercent(result.capitalRate ?? 0, 2)}/mês × ${result.days} dias / 30)`, value: -result.capitalCost, kind: 'money', hint: `Base ${formatBrl(result.capitalBase)}` },
    { label: '= Teto máximo de compra', value: result.maxPurchasePrice, kind: 'total' },
    { label: `Teto em % da FIPE (${formatBrl(result.fipePrice)})`, value: result.purchaseToFipePct, kind: 'percent' },
    { label: 'Ponto de equilíbrio (lucro R$ 0,00)', value: result.breakEven, kind: 'money' }
  ];
  return rows;
}

/** Payload da Visão Cliente: whitelist explícita, sem nenhum campo interno. */
export function buildClientProposal(evaluation, result, options = {}) {
  const vehicle = evaluation?.vehicle || {};
  const modeMeta = EVALUATION_MODES.find(item => item.id === (evaluation?.mode || result?.mode)) || EVALUATION_MODES[0];
  const issuedAt = options.issuedAt ? new Date(options.issuedAt) : new Date();
  const validityDays = Math.max(1, Number(toNumber(evaluation?.validityDays) ?? 7));
  const expiresAt = new Date(issuedAt.getTime() + validityDays * 86400000);
  const deductions = modeMeta.id === 'estoque'
    ? []
    : [
        { label: 'Preparação, estética e mecânica', value: result.preparation },
        { label: 'Débitos pendentes a quitar', value: result.debts }
      ].filter(item => item.value > 0);

  return assertClientSafe({
    title: modeMeta.id === 'consignacao'
      ? 'Proposta de consignação de veículo'
      : modeMeta.id === 'estoque'
        ? 'Proposta comercial de venda'
        : 'Proposta de avaliação de veículo',
    modeLabel: modeMeta.label,
    vehicle: {
      description: [vehicle.brand, vehicle.model, vehicle.version].filter(Boolean).join(' '),
      years: [vehicle.yearManufacture, vehicle.yearModel].filter(Boolean).join('/'),
      km: vehicle.km === '' || vehicle.km === undefined ? '' : formatKm(vehicle.km),
      plate: vehicle.plate || '',
      color: vehicle.color || ''
    },
    fipe: { value: result.fipePrice, month: evaluation?.fipeMonth || '', code: evaluation?.fipeCode || '' },
    deductions,
    paymentCondition: String(evaluation?.paymentCondition || 'À vista (PIX / TED)').trim(),
    installmentSummary: String(evaluation?.installmentSummary || '').trim(),
    tradeInSummary: String(evaluation?.tradeInSummary || '').trim(),
    approvedNotes: String(evaluation?.clientNotes || '').trim(),
    netProposal: result.netProposal,
    issuedAt: issuedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    validityDays,
    condition: PROPOSAL_CONDITION,
    storeName: options.storeName || ''
  });
}

export function clientProposalText(proposal) {
  assertClientSafe(proposal);
  const lines = [
    proposal.storeName ? `*${proposal.storeName}*` : '*Avaliação de veículo*',
    '',
    `Veículo: ${proposal.vehicle.description || '—'}`,
    proposal.vehicle.years ? `Ano: ${proposal.vehicle.years}` : '',
    proposal.vehicle.km ? `Quilometragem: ${proposal.vehicle.km}` : '',
    proposal.vehicle.plate ? `Placa: ${proposal.vehicle.plate}` : '',
    '',
    `Referência FIPE: ${formatBrl(proposal.fipe.value)}${proposal.fipe.month ? ` (${proposal.fipe.month})` : ''}`,
    proposal.paymentCondition ? `Condição de pagamento: ${proposal.paymentCondition}` : '',
    proposal.installmentSummary ? `Entrada / Parcelas: ${proposal.installmentSummary}` : '',
    proposal.tradeInSummary ? `Avaliação da troca: ${proposal.tradeInSummary}` : ''
  ].filter(line => line !== '');
  if (proposal.deductions.length) {
    lines.push('', 'Deduções:');
    proposal.deductions.forEach(item => lines.push(`- ${item.label}: ${formatBrl(item.value)}`));
  }
  if (proposal.approvedNotes) {
    lines.push('', `Observações: ${proposal.approvedNotes}`);
  }
  lines.push('', `*Valor líquido da proposta: ${formatBrl(proposal.netProposal)}*`, '');
  lines.push(`Emitida em ${new Date(proposal.issuedAt).toLocaleDateString('pt-BR')} · válida por ${proposal.validityDays} dias (até ${new Date(proposal.expiresAt).toLocaleDateString('pt-BR')}).`);
  lines.push(proposal.condition);
  return lines.join('\n');
}

/** Garante que nenhum campo interno vaze para o cliente. */
export function assertClientSafe(payload) {
  const text = JSON.stringify(payload);
  const leaked = INTERNAL_ONLY_FIELDS.filter(field => text.includes(`"${field}"`));
  if (leaked.length) throw new Error(`Proposta do cliente contém campos internos: ${leaked.join(', ')}`);
  return payload;
}
