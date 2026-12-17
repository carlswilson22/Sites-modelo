/**
 * packages/merchant-core/src/utils/commissionPolicy.js
 * Política de comissionamento parametrizável pela loja (CLT, Lei 3.207/1957 e Súmula 27 do TST).
 * Nenhum percentual, valor fixo ou faixa vem travado no código: tudo chega pela política salva.
 */

export const COMMISSION_MODELS = [
  { id: 'percentual_venda', label: '% sobre o valor de venda', base: 'sale' },
  { id: 'percentual_margem', label: '% sobre a margem bruta do veículo', base: 'margin' },
  { id: 'percentual_entrada', label: '% sobre a entrada financeira', base: 'downPayment' },
  { id: 'valor_fixo', label: 'Valor fixo por unidade vendida (R$)', base: 'fixed' },
  { id: 'faixas_meta', label: 'Faixas escalonadas por meta', base: 'tier' }
];

export const COMMISSION_STATUSES = [
  { id: 'prevista', label: 'Prevista', hint: 'Aguardando liquidação das parcelas (art. 466 da CLT).' },
  { id: 'aceita', label: 'Aceita', hint: 'Recusa escrita em até 10 dias ou 90 dias fora do estado (Lei 3.207/1957).' },
  { id: 'paga', label: 'Paga', hint: 'Pagamento confirmado com data e método.' }
];

export const ESTORNO_REASONS = [
  { id: 'insolvencia_comprovada', label: 'Insolvência comprovada do comprador', legalAlert: false },
  { id: 'cancelamento', label: 'Cancelamento da venda', legalAlert: true },
  { id: 'desistencia', label: 'Desistência do comprador', legalAlert: true },
  { id: 'atraso_pagamento', label: 'Atraso no pagamento', legalAlert: true },
  { id: 'devolucao', label: 'Devolução do veículo', legalAlert: true }
];

export const ESTORNO_LEGAL_WARNING = 'Estorno fora da insolvência comprovada exige confirmação manual: o art. 7º da Lei 3.207/1957 e o art. 2º da CLT protegem a comissão já incorporada ao patrimônio do empregado. Consulte o advogado trabalhista da loja antes de efetivar.';

const round2 = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const toNumber = value => {
  if (value === '' || value === null || value === undefined) return null;
  const parsed = Number(String(value).replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
};
const nonNegative = value => {
  const parsed = toNumber(value);
  return parsed === null || parsed < 0 ? null : parsed;
};

export function emptyCommissionPolicy() {
  return {
    model: 'percentual_venda',
    ratePercent: '',
    fixedAmount: '',
    marginRatePercent: '',
    downPaymentRatePercent: '',
    tiers: [],
    fiBonusMode: 'none',
    fiBonusValue: '',
    consignmentBonusMode: 'none',
    consignmentBonusValue: '',
    split: [],
    dsr: { businessDays: '', sundaysAndHolidays: '' },
    charges: { fgtsPercent: '', vacationPercent: '', thirteenthPercent: '' },
    effectiveFrom: ''
  };
}

/** Normaliza a política salva pela loja sem inventar valores ausentes. */
export function normalizeCommissionPolicy(input = {}) {
  const base = emptyCommissionPolicy();
  const model = COMMISSION_MODELS.some(item => item.id === input.model) ? input.model : base.model;
  const tiers = Array.isArray(input.tiers) ? input.tiers.map(tier => ({
    minUnits: nonNegative(tier?.minUnits),
    minRevenue: nonNegative(tier?.minRevenue),
    ratePercent: nonNegative(tier?.ratePercent),
    fixedAmount: nonNegative(tier?.fixedAmount)
  })).filter(tier => tier.minUnits !== null || tier.minRevenue !== null) : [];
  const split = Array.isArray(input.split) ? input.split.map(item => ({
    role: String(item?.role || '').trim(),
    name: String(item?.name || '').trim(),
    percent: nonNegative(item?.percent)
  })).filter(item => item.role || item.name) : [];
  return {
    model,
    ratePercent: nonNegative(input.ratePercent),
    fixedAmount: nonNegative(input.fixedAmount),
    marginRatePercent: nonNegative(input.marginRatePercent),
    downPaymentRatePercent: nonNegative(input.downPaymentRatePercent),
    tiers: tiers.sort((a, b) => (a.minUnits ?? 0) - (b.minUnits ?? 0) || (a.minRevenue ?? 0) - (b.minRevenue ?? 0)),
    fiBonusMode: ['none', 'brl', 'percent'].includes(input.fiBonusMode) ? input.fiBonusMode : 'none',
    fiBonusValue: nonNegative(input.fiBonusValue),
    consignmentBonusMode: ['none', 'brl', 'percent'].includes(input.consignmentBonusMode) ? input.consignmentBonusMode : 'none',
    consignmentBonusValue: nonNegative(input.consignmentBonusValue),
    split,
    dsr: { businessDays: nonNegative(input.dsr?.businessDays), sundaysAndHolidays: nonNegative(input.dsr?.sundaysAndHolidays) },
    charges: {
      fgtsPercent: nonNegative(input.charges?.fgtsPercent),
      vacationPercent: nonNegative(input.charges?.vacationPercent),
      thirteenthPercent: nonNegative(input.charges?.thirteenthPercent)
    },
    effectiveFrom: String(input.effectiveFrom || '')
  };
}

/** Resumo dinâmico da política ativa, usado no cabeçalho do card. */
export function commissionPolicySummary(policy) {
  const normalized = normalizeCommissionPolicy(policy);
  const percent = value => `${String(value).replace('.', ',')}%`;
  const money = value => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  switch (normalized.model) {
    case 'percentual_margem':
      return normalized.marginRatePercent === null ? 'Margem bruta: percentual não configurado' : `${percent(normalized.marginRatePercent)} sobre a margem bruta do veículo`;
    case 'percentual_entrada':
      return normalized.downPaymentRatePercent === null ? 'Entrada financeira: percentual não configurado' : `${percent(normalized.downPaymentRatePercent)} sobre a entrada financeira`;
    case 'valor_fixo':
      return normalized.fixedAmount === null ? 'Valor fixo por unidade não configurado' : `${money(normalized.fixedAmount)} por unidade vendida`;
    case 'faixas_meta':
      return normalized.tiers.length ? `${normalized.tiers.length} faixa(s) escalonada(s) por meta` : 'Faixas por meta não configuradas';
    default:
      return normalized.ratePercent === null ? 'Percentual sobre a venda não configurado' : `${percent(normalized.ratePercent)} sobre o valor de venda`;
  }
}

function tierFor(tiers, context = {}) {
  const units = Number(context.unitsSoFar) || 0;
  const revenue = Number(context.revenueSoFar) || 0;
  let selected = null;
  for (const tier of tiers) {
    const unitsOk = tier.minUnits === null || units >= tier.minUnits;
    const revenueOk = tier.minRevenue === null || revenue >= tier.minRevenue;
    if (unitsOk && revenueOk) selected = tier;
  }
  return selected;
}

/**
 * Comissão de uma venda. Devolve base, regra aplicada e valor; `null` quando falta dado
 * para calcular (nunca assume zero silencioso).
 */
export function computeSaleCommission(sale = {}, policy = {}, context = {}) {
  const normalized = normalizeCommissionPolicy(policy);
  const salePrice = Number(sale.salePrice) || 0;
  const totalCost = sale.totalCost === null || sale.totalCost === undefined ? null : Number(sale.totalCost);
  const tradeIn = Number(sale.tradeInValue) || 0;
  const fiRevenue = Number(sale.fiRevenue) || 0;
  const consignmentRevenue = Number(sale.consignmentRevenue) || 0;
  const margin = totalCost === null ? null : round2(salePrice - totalCost);
  const downPayment = round2(Math.max(0, salePrice - tradeIn));

  let base = null;
  let amount = null;
  let rule = '';
  switch (normalized.model) {
    case 'percentual_margem':
      if (margin !== null && normalized.marginRatePercent !== null) {
        base = margin;
        amount = round2(margin * normalized.marginRatePercent / 100);
        rule = `${String(normalized.marginRatePercent).replace('.', ',')}% sobre a margem bruta`;
      }
      break;
    case 'percentual_entrada':
      if (normalized.downPaymentRatePercent !== null) {
        base = downPayment;
        amount = round2(downPayment * normalized.downPaymentRatePercent / 100);
        rule = `${String(normalized.downPaymentRatePercent).replace('.', ',')}% sobre a entrada financeira`;
      }
      break;
    case 'valor_fixo':
      if (normalized.fixedAmount !== null) {
        base = salePrice;
        amount = round2(normalized.fixedAmount);
        rule = 'Valor fixo por unidade';
      }
      break;
    case 'faixas_meta': {
      const tier = tierFor(normalized.tiers, context);
      if (tier) {
        base = salePrice;
        if (tier.ratePercent !== null) {
          amount = round2(salePrice * tier.ratePercent / 100);
          rule = `Faixa ${tier.minUnits ?? 0}+ un.: ${String(tier.ratePercent).replace('.', ',')}% sobre a venda`;
        } else if (tier.fixedAmount !== null) {
          amount = round2(tier.fixedAmount);
          rule = `Faixa ${tier.minUnits ?? 0}+ un.: valor fixo`;
        }
      }
      break;
    }
    default:
      if (normalized.ratePercent !== null) {
        base = salePrice;
        amount = round2(salePrice * normalized.ratePercent / 100);
        rule = `${String(normalized.ratePercent).replace('.', ',')}% sobre o valor de venda`;
      }
  }

  const bonus = (mode, value, reference) => {
    if (mode === 'brl' && value !== null) return round2(value);
    if (mode === 'percent' && value !== null) return round2(reference * value / 100);
    return 0;
  };
  const fiBonus = bonus(normalized.fiBonusMode, normalized.fiBonusValue, fiRevenue);
  const consignmentBonus = bonus(normalized.consignmentBonusMode, normalized.consignmentBonusValue, consignmentRevenue);
  const total = amount === null ? null : round2(amount + fiBonus + consignmentBonus);
  return { base, amount, fiBonus, consignmentBonus, total, rule, margin, downPayment, model: normalized.model };
}

/** DSR sobre comissões — Súmula 27 do TST: (comissão base / dias úteis) × domingos e feriados. */
export function computeDsr(commissionBase, dsr = {}) {
  const base = Number(commissionBase) || 0;
  const businessDays = toNumber(dsr.businessDays);
  const sundays = toNumber(dsr.sundaysAndHolidays);
  if (businessDays === null || businessDays <= 0 || sundays === null || sundays < 0) return null;
  return round2(base / businessDays * sundays);
}

/** Encargos configuráveis sobre comissão + DSR (FGTS, férias, 13º), em linha separada. */
export function computeCharges(commissionBase, dsrValue, charges = {}) {
  const base = (Number(commissionBase) || 0) + (Number(dsrValue) || 0);
  const fgts = toNumber(charges.fgtsPercent);
  const vacation = toNumber(charges.vacationPercent);
  const thirteenth = toNumber(charges.thirteenthPercent);
  const fgtsAmount = fgts === null ? null : round2(base * fgts / 100);
  const vacationAmount = vacation === null ? null : round2(base * vacation / 100);
  const thirteenthAmount = thirteenth === null ? null : round2(base * thirteenth / 100);
  return {
    fgts: fgtsAmount,
    vacation: vacationAmount,
    thirteenth: thirteenthAmount,
    total: round2([fgtsAmount, vacationAmount, thirteenthAmount].reduce((sum, value) => sum + (value ?? 0), 0))
  };
}

export function nextCommissionStatus(current) {
  const index = COMMISSION_STATUSES.findIndex(item => item.id === current);
  return index >= 0 && index < COMMISSION_STATUSES.length - 1 ? COMMISSION_STATUSES[index + 1].id : null;
}

/** Estorno exige motivo restrito; fora da insolvência, exige confirmação manual explícita. */
export function validateEstorno(reasonId, confirmed = false) {
  const reason = ESTORNO_REASONS.find(item => item.id === reasonId);
  if (!reason) throw new Error('Selecione um motivo de estorno válido.');
  if (reason.legalAlert && !confirmed) {
    return { allowed: false, requiresConfirmation: true, legalAlert: true, warning: ESTORNO_LEGAL_WARNING, reason };
  }
  return { allowed: true, requiresConfirmation: false, legalAlert: reason.legalAlert, warning: reason.legalAlert ? ESTORNO_LEGAL_WARNING : '', reason };
}

/** Extrato individual detalhado por vendedor (Lei 3.207/1957). */
export function buildSellerExtract({ seller, sales = [], policy = {}, dsr = {} } = {}) {
  const rows = sales.map(sale => {
    const commission = computeSaleCommission(sale, policy, { unitsSoFar: sale.unitsSoFar, revenueSoFar: sale.revenueSoFar });
    return {
      date: sale.date || '',
      vehicle: sale.vehicle || '',
      plate: sale.plate || '',
      type: sale.consigned ? 'Consignado' : 'Próprio',
      condition: sale.condition || '',
      salePrice: Number(sale.salePrice) || 0,
      margin: commission.margin,
      base: commission.base,
      rule: commission.rule,
      fiBonus: commission.fiBonus,
      commission: commission.amount,
      dsr: null,
      status: sale.status || 'prevista'
    };
  });
  const base = round2(rows.reduce((sum, row) => sum + (row.commission ?? 0), 0));
  const dsrValue = computeDsr(base, dsr && Object.keys(dsr).length ? dsr : policy.dsr);
  const perSaleDsr = rows.length && dsrValue !== null ? round2(dsrValue / rows.length) : null;
  for (const row of rows) row.dsr = row.commission === null ? null : perSaleDsr;
  return {
    seller: seller || 'Equipe de vendas',
    rows,
    totals: {
      salesCount: rows.length,
      volume: round2(rows.reduce((sum, row) => sum + row.salePrice, 0)),
      base,
      commission: base,
      dsr: dsrValue,
      total: dsrValue === null ? null : round2(base + dsrValue)
    }
  };
}

export function formatCarCount(count) {
  const value = Number(count) || 0;
  return `${value} ${value === 1 ? 'carro' : 'carros'}`;
}
