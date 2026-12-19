/**
 * packages/merchant-core/src/utils/financeLedger.js
 * Razão financeiro por veículo e despesas fixas da loja.
 * Determinístico: nenhum percentual, taxa ou margem vem travado no código — tudo chega em `params`.
 */

import { getDaysInStock } from './vehicles.js';

const round2 = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const cents = value => Math.round(Number(value) * 100);

export const FINANCE_GROUPS = {
  cmv: 'CMV (diretos do veículo)',
  variavel: 'Despesas Variáveis de Venda',
  financeiro: 'Custos Financeiros',
  receita: 'Receitas F&I / Consignação',
  fixa: 'Despesas Fixas da Loja'
};

export const FINANCE_CATEGORIES = {
  aquisicao: { label: 'Compra / Aquisição', group: 'cmv', dreLine: 'cmv-acquisition' },
  preparacao: { label: 'Preparação e estética', group: 'cmv', dreLine: 'cmv-prep' },
  mecanica: { label: 'Mecânica / funilaria / peças', group: 'cmv', dreLine: 'cmv-prep' },
  pneus_vidros: { label: 'Pneus / vidros', group: 'cmv', dreLine: 'cmv-prep' },
  laudo: { label: 'Laudo cautelar', group: 'cmv', dreLine: 'cmv-prep' },
  frete_compra: { label: 'Frete / guincho de compra', group: 'cmv', dreLine: 'cmv-prep' },
  debitos_entrada: { label: 'Débitos assumidos na entrada (IPVA/multas)', group: 'cmv', dreLine: 'cmv-prep' },
  documentacao: { label: 'Documentação e transferência', group: 'variavel', dreLine: 'warranty' },
  anuncios: { label: 'Anúncios / destaque em portais', group: 'variavel', dreLine: 'marketing' },
  garantia: { label: 'Garantia / pós-venda', group: 'variavel', dreLine: 'warranty' },
  comissao_dsr: { label: 'Comissão / DSR', group: 'variavel', dreLine: 'commissions' },
  impostos_diretos: { label: 'Impostos diretos', group: 'variavel', dreLine: 'deductions' },
  taxas_pagamento: { label: 'Taxas de cartão / meio de pagamento', group: 'financeiro', dreLine: 'financial' },
  juros_floorplan: { label: 'Juros / floor plan', group: 'financeiro', dreLine: 'financial' },
  retorno_bancario: { label: 'Retorno bancário (financiamento)', group: 'receita', dreLine: 'gross-fi' },
  comissao_consignacao: { label: 'Comissão / overprice de consignação', group: 'receita', dreLine: 'gross-consignment' },
  seguro_acessorios: { label: 'Seguro / acessórios vendidos', group: 'receita', dreLine: 'gross-fi' },
  aluguel: { label: 'Aluguel / condomínio', group: 'fixa', dreLine: 'fixed' },
  folha_fixa: { label: 'Folha fixa e encargos', group: 'fixa', dreLine: 'fixed' },
  sistemas: { label: 'Sistemas / CRM / portais fixos', group: 'fixa', dreLine: 'fixed' },
  utilidades: { label: 'Energia / água / internet', group: 'fixa', dreLine: 'fixed' },
  contabilidade: { label: 'Contabilidade / jurídico', group: 'fixa', dreLine: 'fixed' },
  marketing_institucional: { label: 'Marketing institucional', group: 'fixa', dreLine: 'fixed' },
  impostos_fixos: { label: 'Impostos fixos / taxas', group: 'fixa', dreLine: 'fixed' },
  financeiras_gerais: { label: 'Despesas financeiras gerais', group: 'fixa', dreLine: 'financial' }
};

export const FINANCE_KINDS = [
  { id: 'aquisicao', label: 'Aquisição', hint: 'Investimento/CMV — apenas veículos próprios.' },
  { id: 'custo', label: 'Custo / Despesa', hint: 'Custos diretos, variáveis ou fixos.' },
  { id: 'receita', label: 'Receita acessória / F&I', hint: 'Retorno de financiamento, seguro, garantia, despachante.' },
  { id: 'estorno', label: 'Estorno / Desconto obtido', hint: 'Valor abatido de um custo anterior.' }
];

export const PAYMENT_STATUS = [
  { id: 'pago', label: 'Pago' },
  { id: 'a_pagar', label: 'A pagar (Provisionado)' },
  { id: 'cancelado', label: 'Cancelado' }
];

export const PAYMENT_METHODS = ['PIX', 'TED', 'Cartão', 'Dinheiro', 'Financiamento / Troca', 'Abatimento de repasse'];

export const ACQUISITION_ROLES = [
  { id: 'principal', label: 'Aquisição principal' },
  { id: 'parcela', label: 'Parcela / Saldo' },
  { id: 'debito', label: 'Débito assumido na compra' }
];

export const RESPONSIBILITIES = [
  { id: 'loja', label: 'Absorvido pela loja' },
  { id: 'repasse', label: 'Reembolsável / Abater do repasse ao consignante' }
];

export const ENTRY_STATUS_STYLE = {
  pago: 'bg-emerald-100 text-emerald-800',
  a_pagar: 'bg-amber-100 text-amber-900',
  cancelado: 'bg-[#eee4cf] text-[#6b4310]'
};

export function parseAmount(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const raw = String(value ?? '').trim();
  if (!raw) return 0;
  const negative = raw.startsWith('-');
  let digits = raw.replace(/[^\d.,]/g, '');
  if (!digits) return 0;
  const hasComma = digits.includes(',');
  const hasDot = digits.includes('.');
  if (hasComma && hasDot) digits = digits.replace(/\./g, '').replace(',', '.');
  else if (hasComma) digits = digits.replace(/,/g, '.');
  else if (hasDot) {
    const parts = digits.split('.');
    if (parts.length > 2 || (parts[1] && parts[1].length === 3 && digits.length > 4)) digits = parts.join('');
  }
  const parsed = Number(digits);
  if (!Number.isFinite(parsed)) return 0;
  return negative ? -parsed : parsed;
}

export const formatBrl = value => Number(value || 0)
  .toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  .replace(/\u00A0/g, ' ');
export const formatPct = (value, digits = 2) => value === null || value === undefined || !Number.isFinite(Number(value))
  ? '—' : `${Number(value).toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
export const formatCount = (count, singular, plural) => `${count} ${count === 1 ? singular : plural}`;

export function maskAmountInput(value) {
  const digits = String(value ?? '').replace(/\D/g, '').slice(0, 13);
  if (!digits) return '';
  const number = Number(digits) / 100;
  return number.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const isConsigned = vehicle => ['consignado', 'consignacao'].includes(String(vehicle?.ownership_type || vehicle?.tipo || '').toLowerCase());
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))
  && Number.isFinite(Date.parse(`${value}T00:00:00Z`));

export function validateEntry(input, { vehicleId = null, consigned = false } = {}) {
  const category = FINANCE_CATEGORIES[input.category];
  if (!category) throw new Error('Selecione uma categoria válida do plano de contas.');
  if (!FINANCE_KINDS.some(kind => kind.id === input.kind)) throw new Error('Selecione um tipo de lançamento válido.');
  if (!String(input.description || '').trim()) throw new Error('Informe a descrição do lançamento.');
  const amount = parseAmount(input.amount);
  if (!(cents(amount) > 0)) throw new Error('Informe um valor maior que zero.');
  if (!validDate(input.competence_date)) throw new Error('Informe uma data de competência válida.');
  const status = PAYMENT_STATUS.some(item => item.id === input.status) ? input.status : 'a_pagar';
  if (status === 'a_pagar' && !validDate(input.due_date)) throw new Error('Informe a data de vencimento do lançamento a pagar.');
  if (status === 'pago' && !validDate(input.payment_date)) throw new Error('Informe a data de pagamento do lançamento pago.');
  if (status === 'pago' && !PAYMENT_METHODS.includes(input.payment_method)) throw new Error('Selecione a forma de pagamento / conta.');
  if (input.kind === 'aquisicao' && !vehicleId) throw new Error('Aquisição só pode ser lançada em um veículo.');
  const responsibility = consigned && RESPONSIBILITIES.some(item => item.id === input.responsibility) ? input.responsibility : 'loja';
  return {
    vehicle_id: vehicleId,
    kind: input.kind,
    category: input.category,
    description: String(input.description).trim(),
    vendor: String(input.vendor || '').trim(),
    amount: cents(amount) / 100,
    competence_date: input.competence_date,
    status,
    due_date: status === 'a_pagar' ? input.due_date : '',
    payment_date: status === 'pago' ? input.payment_date : '',
    payment_method: status === 'pago' ? input.payment_method : '',
    invoice_number: String(input.invoice_number || '').trim(),
    receipt: input.receipt || null,
    notes: String(input.notes || '').trim(),
    responsibility,
    acquisition_role: input.kind === 'aquisicao' ? (input.acquisition_role || 'principal') : '',
    auto: Boolean(input.auto),
    recurring: Boolean(input.recurring),
    cancelled_reason: String(input.cancelled_reason || '').trim()
  };
}

function sumBy(list, predicate) {
  return round2(list.filter(predicate).reduce((total, item) => total + Number(item.amount || 0), 0));
}

export function summarizeVehicleLedger({ vehicle, entries = [], params = {} } = {}) {
  const consigned = isConsigned(vehicle);
  const all = entries.filter(item => item && String(item.vehicle_id) === String(vehicle?.id));
  const active = all.filter(item => item.status !== 'cancelado' && !item.auto);
  const group = name => active.filter(item => FINANCE_CATEGORIES[item.category]?.group === name);
  const acquisition = sumBy(active, item => item.category === 'aquisicao');
  const cmvPrep = sumBy(group('cmv'), item => item.category !== 'aquisicao');
  const cmvTotal = round2(acquisition + cmvPrep);
  const variable = sumBy(group('variavel'), () => true);
  const financial = sumBy(group('financeiro'), () => true);
  const fiRevenue = sumBy(group('receita'), () => true);
  const paid = sumBy(active, item => item.status === 'pago');
  const pending = sumBy(active, item => item.status === 'a_pagar');
  const rawPrice = vehicle?.price ?? vehicle?.preco;
  const advertisedPrice = Number(rawPrice) > 0 ? round2(rawPrice) : 0;
  const confirmed = [vehicle?.sale_price, vehicle?.actual_sale_price, vehicle?.sold_price, vehicle?.actualSalePrice]
    .find(value => Number(value) > 0);
  const hasConfirmedSale = vehicle?.status === 'vendido' && Number(confirmed) > 0;
  const salePrice = hasConfirmedSale ? round2(confirmed) : advertisedPrice;
  const discount = hasConfirmedSale && advertisedPrice > 0 ? round2(advertisedPrice - salePrice) : 0;
  const hasPurchase = acquisition > 0;
  const grossMargin = hasPurchase && salePrice > 0 ? round2(salePrice - cmvTotal) : null;
  const grossPct = grossMargin === null ? null : round2(grossMargin / salePrice * 100);
  const contribution = grossMargin === null ? null : round2(grossMargin - variable - financial + fiRevenue);
  const contributionPct = contribution === null ? null : round2(contribution / salePrice * 100);
  const roi = contribution === null || cmvTotal <= 0 ? null : round2(contribution / cmvTotal * 100);

  const commissionRate = Number(params.commissionRatePercent) || 0;
  const capitalRate = Number(params.monthlyCapitalRatePercent) || 0;
  const taxRate = Number(params.salesTaxPercent) || 0;
  const days = getDaysInStock(vehicle) ?? 0;
  const projections = {
    commission: round2(salePrice * commissionRate / 100),
    capital: round2(acquisition * capitalRate / 100 * days / 30),
    taxes: round2(salePrice * taxRate / 100)
  };
  const projectedTotal = round2(projections.commission + projections.capital + projections.taxes);
  const projectedContribution = contribution === null ? null : round2(contribution - projectedTotal);
  const projectedPct = projectedContribution === null ? null : round2(projectedContribution / salePrice * 100);

  const repasse = Number(vehicle?.consignment_payout ?? vehicle?.repasse ?? vehicle?.consignmentPayout) || 0;
  const abaterRepasse = sumBy(active, item => item.responsibility === 'repasse');
  const absorvidos = sumBy(active, item => item.responsibility !== 'repasse');
  const consignmentRevenue = fiRevenue || Number(vehicle?.consignment_revenue ?? vehicle?.store_revenue) || 0;
  const netStoreRevenue = round2(consignmentRevenue - absorvidos);

  return {
    consigned, entries: all, active, paid, pending, acquisition, cmvPrep, cmvTotal, variable, financial, fiRevenue,
    advertisedPrice, salePrice, hasConfirmedSale, discount, hasPurchase, grossMargin, grossPct,
    contribution, contributionPct, roi, projections, projectedTotal, projectedContribution, projectedPct,
    repasse, abaterRepasse, absorvidos, consignmentRevenue, netStoreRevenue, days
  };
}

export function summarizeStoreExpenses(entries = []) {
  const active = entries.filter(item => item && item.status !== 'cancelado');
  const paid = sumBy(active, item => item.status === 'pago');
  const pending = sumBy(active, item => item.status === 'a_pagar');
  const recurring = sumBy(active, item => item.recurring);
  return { entries, active, paid, pending, recurring, total: round2(paid + pending) };
}

export function mergeFixedExpenses(params = {}, ledgerEntries = []) {
  const fromLedger = ledgerEntries
    .filter(item => item && item.status !== 'cancelado' && FINANCE_CATEGORIES[item.category]?.group === 'fixa')
    .map(item => ({ label: `${FINANCE_CATEGORIES[item.category].label} — ${item.description}`, amount: Number(item.amount) || 0 }));
  if (fromLedger.length) return fromLedger;
  return Array.isArray(params.fixedExpenses) ? params.fixedExpenses : [];
}

export function toCsv(rows, headers) {
  const escape = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
  return [headers.map(escape).join(';'), ...rows.map(row => row.map(escape).join(';'))].join('\r\n');
}
