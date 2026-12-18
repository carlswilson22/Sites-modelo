/**
 * packages/merchant-core/src/utils/leadsCrm.js
 * Motor do CRM operacional de Contatos e propostas.
 * Fonte única: as etapas vêm de salesFunnel.stageOf, a mesma usada pelo Funil de Vendas & Giro.
 */
import { LOST_REASONS, ORIGIN_FILTERS, formatBrl, formatPct, originOf, stageOf } from './salesFunnel.js';
import { summarizeVehicleFinancial } from './financial.js';
import { normalizeCommissionPolicy } from './commissionPolicy.js';

export const CRM_STAGES = [
  { id: 'novo', label: 'Novos', long: 'Novos / Sem atendimento' },
  { id: 'em_atendimento', label: 'Em atendimento', long: 'Em atendimento / Qualificação' },
  { id: 'visita', label: 'Visita agendada', long: 'Visita / Test-drive agendado' },
  { id: 'proposta', label: 'Proposta enviada', long: 'Proposta / Negociação' },
  { id: 'ganho', label: 'Ganhos', long: 'Ganhos (Vendas fechadas)' },
  { id: 'perdido', label: 'Perdidos', long: 'Perdidos / Arquivados' },
];

export const STAGE_LABELS = Object.fromEntries(CRM_STAGES.map(stage => [stage.id, stage.long]));

export const ORIGIN_ENTRIES = ORIGIN_FILTERS.filter(item => item.id !== 'todos');

export const CHANNEL_FILTERS = [
  { id: 'google_ads', label: 'Google Ads' },
  { id: 'instagram_ads', label: 'Instagram Ads' },
  { id: 'organico', label: 'Orgânico' },
  { id: 'direto', label: 'Direto' },
  { id: 'nao_informado', label: 'Não informado' },
];

export const SORT_OPTIONS = [
  { id: 'recentes', label: 'Mais recentes' },
  { id: 'sla', label: 'Maior atraso de SLA' },
  { id: 'acao', label: 'Próxima ação vencida' },
  { id: 'valor', label: 'Maior valor de proposta' },
];

export const PROPOSAL_STATUSES = [
  { id: 'rascunho', label: 'Rascunho' },
  { id: 'enviada', label: 'Enviada' },
  { id: 'contraproposta', label: 'Contraproposta' },
  { id: 'aguardando_aprovacao', label: 'Aguardando aprovação do gestor' },
  { id: 'aceita', label: 'Aceita' },
  { id: 'recusada', label: 'Recusada' },
  { id: 'expirada', label: 'Expirada' },
];

export const PAYMENT_METHODS = [
  { id: 'avista', label: 'À vista' },
  { id: 'financiamento', label: 'Financiamento' },
  { id: 'consorcio', label: 'Consórcio' },
  { id: 'misto', label: 'Misto / Com troca' },
];

export const CREDIT_STATUSES = [
  { id: 'nao_enviada', label: 'Não enviada' },
  { id: 'em_analise', label: 'Em análise' },
  { id: 'aprovada', label: 'Aprovada' },
  { id: 'recusada', label: 'Recusada' },
];

export const POST_SALE_ITEMS = [
  { id: 'vistoria', label: 'Vistoria de entrega' },
  { id: 'transferencia', label: 'Transferência / ATPV-e' },
  { id: 'entrega', label: 'Entrega e assinatura do termo' },
  { id: 'satisfacao', label: 'Follow-up de satisfação' },
];

export const labelOf = (list, id, fallback = '—') => list.find(item => item.id === id)?.label || fallback;

export function plural(count, singular, pluralForm) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export function receivedAt(lead) {
  const raw = lead?.recebido_em || lead?.received_at || lead?.created_at || lead?.createdAt;
  const at = Date.parse(raw || '');
  return Number.isFinite(at) ? at : null;
}

export function firstResponseAt(lead) {
  const raw = lead?.primeira_resposta_em || lead?.first_response_at || lead?.firstResponseAt;
  const at = Date.parse(raw || '');
  return Number.isFinite(at) ? at : null;
}

export function formatElapsed(minutes) {
  if (!Number.isFinite(Number(minutes))) return '—';
  const total = Math.max(0, Math.round(Number(minutes)));
  if (total < 60) return `${total} min`;
  if (total < 1440) {
    const hours = Math.floor(total / 60);
    const rest = total % 60;
    return rest ? `${hours}h ${rest}min` : `${hours}h`;
  }
  const days = Math.floor(total / 1440);
  return days === 1 ? '1 dia' : `${days} dias`;
}

export function slaState(lead, { now = Date.now(), targetMinutes = 15 } = {}) {
  const received = receivedAt(lead);
  const first = firstResponseAt(lead);
  if (received === null) return { pending: false, measured: false, minutes: null, tone: 'neutral', label: 'Entrada sem data registrada' };
  if (first !== null && first >= received) {
    const minutes = (first - received) / 60000;
    return { pending: false, measured: true, minutes, tone: 'done', label: `1ª resposta em ${formatElapsed(minutes)}` };
  }
  if (['ganho', 'perdido'].includes(stageOf(lead))) {
    return { pending: false, measured: false, minutes: null, tone: 'neutral', label: 'Encerrado sem 1ª resposta registrada' };
  }
  const minutes = Math.max(0, (now - received) / 60000);
  const tone = minutes <= targetMinutes ? 'good' : minutes <= targetMinutes * 2 ? 'warn' : 'bad';
  return { pending: true, measured: false, minutes, tone, label: `Sem resposta há ${formatElapsed(minutes)}` };
}

export function phoneDigits(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length > 11 && digits.startsWith('55') ? digits.slice(2) : digits;
}

export function formatPhoneBR(value) {
  const digits = phoneDigits(value);
  if (digits.length === 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return String(value || '').trim();
}

export function whatsappHref(phone, message = '') {
  const digits = phoneDigits(phone);
  if (digits.length < 10) return '';
  const text = message ? `?text=${encodeURIComponent(message)}` : '';
  return `https://wa.me/55${digits}${text}`;
}

export function channelOf(lead) {
  const source = String(lead?.marketing_source || '').toLowerCase();
  const medium = String(lead?.marketing_medium || '').toLowerCase();
  if (!source && !medium) return 'nao_informado';
  if (source.includes('google') || medium.includes('cpc') || medium.includes('google')) return 'google_ads';
  if (source.includes('instagram') || source.includes('facebook') || source.includes('meta')) return 'instagram_ads';
  if (source.includes('organ') || medium.includes('organ') || source.includes('seo')) return 'organico';
  if (source.includes('direto') || source.includes('direct') || medium.includes('direct')) return 'direto';
  return 'nao_informado';
}

export function marketingSummary(leads = []) {
  const build = (keyOf, catalog) => catalog.map(item => {
    const group = leads.filter(lead => keyOf(lead) === item.id);
    const won = group.filter(lead => stageOf(lead) === 'ganho').length;
    return { ...item, total: group.length, won, conversion: group.length ? (won / group.length) * 100 : null };
  });
  return {
    origins: build(originOf, ORIGIN_ENTRIES),
    channels: build(channelOf, CHANNEL_FILTERS),
  };
}

export function stageCounts(leads = []) {
  const counts = { todos: leads.length };
  for (const stage of CRM_STAGES) counts[stage.id] = 0;
  for (const lead of leads) {
    const stage = stageOf(lead);
    if (Object.hasOwn(counts, stage)) counts[stage] += 1;
  }
  return counts;
}

export function isDemoLead(lead) {
  return /@exemplo\.com\.br$/i.test(String(lead?.email || ''));
}

export function hasDemoLeads(leads = []) {
  return leads.some(isDemoLead);
}

export function findDuplicatePhone(leads = [], phone, exceptId = null) {
  const digits = phoneDigits(phone);
  if (digits.length < 10) return null;
  return leads.find(lead => String(lead.id) !== String(exceptId) && phoneDigits(lead.phone) === digits) || null;
}

export function initialsOf(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function historyOf(lead) {
  return Array.isArray(lead?.history) ? lead.history.filter(entry => entry && typeof entry === 'object') : [];
}

export function appendHistory(lead, entry, now = new Date()) {
  return [...historyOf(lead), { date: now.toISOString(), ...entry }];
}

export function isConsignedVehicle(vehicle) {
  return String(vehicle?.ownership_type || vehicle?.tipo || '').toLowerCase().includes('consign');
}

export function vehicleOf(lead, vehicles = []) {
  const id = lead?.vehicle_id ?? lead?.vehicleId ?? lead?.vehicle?.id ?? lead?.simulation_data?.vehicleId;
  if (id == null) return null;
  return vehicles.find(vehicle => String(vehicle.id) === String(id)) || null;
}

export function activeProposal(lead) {
  return lead?.proposal && typeof lead.proposal === 'object' && !Array.isArray(lead.proposal) ? lead.proposal : null;
}

export function proposalSummaryLine(proposal) {
  if (!proposal) return '';
  const value = Number(proposal.counterOffer ?? proposal.offeredValue) || 0;
  const payment = labelOf(PAYMENT_METHODS, proposal.paymentMethod, 'Forma não informada');
  const status = labelOf(PROPOSAL_STATUSES, proposal.status, 'Rascunho');
  return `Proposta: ${formatBrl(value)} • ${payment} • ${status}`;
}

export function proposalMargin({ proposal, vehicle, expenses = [], commissionPolicy = {}, minMarginPct = 5 } = {}) {
  const summary = vehicle ? summarizeVehicleFinancial(vehicle, expenses) : null;
  const cost = summary?.hasPurchase ? summary.totalCost : null;
  const finalValue = Number(proposal?.counterOffer ?? proposal?.offeredValue) || 0;
  const policy = normalizeCommissionPolicy(commissionPolicy || {});
  const rate = Number(policy.ratePercent) || 0;
  const fixed = Number(policy.fixedAmount) || 0;
  const commission = finalValue > 0 ? (finalValue * rate) / 100 + fixed : 0;
  const margin = cost === null || finalValue <= 0 ? null : finalValue - cost - commission;
  const marginPct = margin === null ? null : (margin / finalValue) * 100;
  return {
    cost,
    commission,
    margin,
    marginPct,
    unknownCost: cost === null,
    belowFloor: marginPct !== null && marginPct < minMarginPct,
    negative: margin !== null && margin < 0,
  };
}

export function proposalNeedsManagerApproval(margin) {
  return Boolean(margin && (margin.belowFloor || margin.negative));
}

export function clientProposalText({ lead, proposal, vehicle, dealership = {} } = {}) {
  if (!proposal) return '';
  const store = dealership.nome || dealership.name || 'Concessionária';
  const value = Number(proposal.counterOffer || proposal.offeredValue) || 0;
  const lines = [
    `${store} — Proposta comercial`,
    `Cliente: ${lead?.name || '—'}`,
    `Veículo: ${proposal.vehicleTitle || vehicle?.title || vehicle?.nome || '—'}`,
    `Valor da proposta: ${formatBrl(value)}`,
    `Forma de pagamento: ${labelOf(PAYMENT_METHODS, proposal.paymentMethod, 'A combinar')}`,
  ];
  if (proposal.paymentMethod === 'financiamento') {
    lines.push(`Entrada: ${formatBrl(proposal.downPayment || 0)}`);
    lines.push(`Valor financiado: ${formatBrl(proposal.financedValue || 0)}`);
    lines.push(`Parcelas: ${proposal.installments || '—'}x`);
  }
  if (proposal.paymentMethod === 'misto' && proposal.tradeIn?.model) {
    lines.push(`Troca: ${proposal.tradeIn.model} ${proposal.tradeIn.year || ''} — ${formatBrl(proposal.tradeIn.claimedValue || 0)}`);
  }
  if (proposal.validUntil) lines.push(`Validade da proposta: ${new Date(`${proposal.validUntil}T12:00:00`).toLocaleDateString('pt-BR')}`);
  lines.push(`Situação: ${labelOf(PROPOSAL_STATUSES, proposal.status, 'Rascunho')}`);
  lines.push('Valores sujeitos a confirmação e disponibilidade do veículo.');
  return lines.join('\n');
}

export function proposalClientHtml({ lead, proposal, vehicle, dealership = {} } = {}) {
  const store = dealership.nome || dealership.name || 'Concessionária';
  const value = Number(proposal?.counterOffer || proposal?.offeredValue) || 0;
  const trade = proposal?.paymentMethod === 'misto' && proposal?.tradeIn?.model ? proposal.tradeIn : null;
  const rows = [
    ['Cliente', lead?.name || '—'],
    ['Veículo', proposal?.vehicleTitle || vehicle?.title || vehicle?.nome || '—'],
    ['Valor da proposta', formatBrl(value)],
    ['Forma de pagamento', labelOf(PAYMENT_METHODS, proposal?.paymentMethod, 'A combinar')],
    ...(trade ? [['Veículo na troca', [trade.model, trade.year, trade.km ? `${trade.km} km` : null].filter(Boolean).join(' · ')],
      ['Valor pretendido na troca', formatBrl(Number(trade.claimedValue) || 0)]] : []),
    ['Validade', proposal?.validUntil ? new Date(`${proposal.validUntil}T12:00:00`).toLocaleDateString('pt-BR') : '—'],
  ];
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Proposta — ${store}</title>
<style>body{font-family:Arial,Helvetica,sans-serif;color:#2b2118;padding:32px}h1{font-size:20px}table{width:100%;border-collapse:collapse;margin-top:16px}td{border-bottom:1px solid #e8d5a8;padding:8px 4px;font-size:14px}td:first-child{color:#8a6a3a;width:38%}p{font-size:12px;color:#6b5a45}</style>
</head><body><h1>${store} — Proposta comercial</h1><table>${rows.map(([label, content]) => `<tr><td>${label}</td><td>${content}</td></tr>`).join('')}</table>
<p>Valores sujeitos a confirmação e disponibilidade do veículo.</p></body></html>`;
}

export function lostReasonLabel(id) {
  return labelOf(LOST_REASONS, id, 'Outro');
}

export function conversionLabel(value) {
  return formatPct(value, 1);
}

export function filterLeadsCrm(leads = [], {
  search = '', stage = 'todos', priority = 'todos', period = null, seller = 'todos',
  origin = 'todos', channel = 'todos', vehicleType = 'todos', vehicles = [],
} = {}) {
  const term = String(search || '').trim().toLowerCase();
  const digits = phoneDigits(search);
  const typeById = new Map(vehicles.map(vehicle => [String(vehicle.id), isConsignedVehicle(vehicle) ? 'consignado' : 'proprio']));
  return leads.filter(lead => {
    if (term) {
      const haystack = [lead.name, lead.email, lead.vehicle_title, lead.vehicleName, formatPhoneBR(lead.phone)]
        .map(value => String(value || '').toLowerCase()).join(' ');
      const phoneHit = digits.length >= 3 && phoneDigits(lead.phone).includes(digits);
      if (!haystack.includes(term) && !phoneHit) return false;
    }
    if (stage !== 'todos' && stageOf(lead) !== stage) return false;
    if (priority === 'sem_resposta' && !slaState(lead).pending) return false;
    if (priority === 'sem_vendedor' && String(lead.assignedTo || lead.assigned_to || '').trim()) return false;
    if (period && Number.isFinite(period.start) && Number.isFinite(period.end)) {
      const at = receivedAt(lead);
      if (at === null || at < period.start || at > period.end) return false;
    }
    if (seller !== 'todos' && String(lead.assignedTo || lead.assigned_to || '') !== seller) return false;
    if (origin !== 'todos' && originOf(lead) !== origin) return false;
    if (channel !== 'todos' && channelOf(lead) !== channel) return false;
    if (vehicleType !== 'todos') {
      const id = lead.vehicle_id ?? lead.vehicleId;
      if (id == null) return false;
      if ((typeById.get(String(id)) || 'proprio') !== vehicleType) return false;
    }
    return true;
  });
}

export function sortLeadsCrm(leads = [], sort = 'recentes', now = Date.now()) {
  const list = [...leads];
  const proposalValue = lead => Number(activeProposal(lead)?.counterOffer ?? activeProposal(lead)?.offeredValue) || 0;
  const slaMinutes = lead => {
    const state = slaState(lead, { now });
    return state.pending ? state.minutes : -1;
  };
  const dueAt = lead => {
    const at = Date.parse(lead?.next_action_at || '');
    return Number.isFinite(at) ? at : Number.POSITIVE_INFINITY;
  };
  if (sort === 'sla') return list.sort((a, b) => slaMinutes(b) - slaMinutes(a));
  if (sort === 'acao') return list.sort((a, b) => dueAt(a) - dueAt(b));
  if (sort === 'valor') return list.sort((a, b) => proposalValue(b) - proposalValue(a));
  return list.sort((a, b) => (receivedAt(b) || 0) - (receivedAt(a) || 0));
}

export function buildNewLead({ name, phone, email = '', origin = 'balcao', channel = 'nao_informado', vehicleId = null, vehicleTitle = '', message = '', assignedTo = '', now = new Date() } = {}) {
  const cleanName = String(name || '').trim();
  const digits = phoneDigits(phone);
  if (cleanName.length < 2) throw new Error('Informe o nome do contato.');
  if (digits.length < 10) throw new Error('Informe um telefone válido com DDD.');
  const iso = now.toISOString();
  return {
    name: cleanName,
    phone: formatPhoneBR(digits),
    email: String(email || '').trim(),
    source: origin === 'balcao' ? 'painel' : origin,
    marketing_source: channel === 'nao_informado' ? '' : labelOf(CHANNEL_FILTERS, channel, ''),
    status: 'novo',
    temperature: 'quente',
    vehicle_id: vehicleId ?? null,
    vehicle_title: vehicleTitle || '',
    message: String(message || '').trim(),
    assignedTo: String(assignedTo || '').trim(),
    recebido_em: iso,
    created_at: iso,
    history: [{ date: iso, kind: 'created', status: 'novo', note: 'Contato registrado no painel.' }],
  };
}

export function markFirstResponse(lead, { now = new Date(), channel = 'whatsapp', note = '' } = {}) {
  if (firstResponseAt(lead) !== null) return {};
  const iso = now.toISOString();
  const label = channel === 'olx' ? 'Resposta enviada na Central OLX.' : channel === 'nota' ? 'Primeira resposta registrada por nota interna.' : 'Primeira resposta registrada pelo WhatsApp.';
  return {
    primeira_resposta_em: iso,
    first_response_at: iso,
    history: appendHistory(lead, { kind: 'response', status: lead.status, note: note || label }, now),
  };
}

export function buildStageChange(lead, status, { note = '', lostReason = '', sale = null, now = new Date(), author = '' } = {}) {
  const valid = CRM_STAGES.some(stage => stage.id === status);
  if (!valid) throw new Error('Selecione uma situação válida.');
  const previous = stageOf(lead);
  const message = String(note || '').trim();
  if (message.length > 1000) throw new Error('A observação deve ter até 1.000 caracteres.');
  if (status === previous && !message) throw new Error('Altere a situação ou escreva uma observação para registrar o atendimento.');
  if (status === 'perdido' && !LOST_REASONS.some(reason => reason.id === lostReason)) throw new Error('Selecione o motivo da perda.');
  if (status === 'ganho') {
    if (!sale?.vehicleId) throw new Error('Informe o veículo vendido.');
    if (!(Number(sale?.value) > 0)) throw new Error('Informe o valor final fechado.');
    if (!sale?.date) throw new Error('Informe a data da venda.');
    if (!String(sale?.seller || '').trim()) throw new Error('Informe o vendedor responsável.');
  }
  const entry = {
    kind: 'status', previous, status, note: message, author,
    ...(status === 'perdido' ? { lostReason } : {}),
    ...(status === 'ganho' ? { sale: { ...sale } } : {}),
  };
  return {
    status,
    ...(status === 'perdido' ? { lostReason, lost_reason: lostReason } : {}),
    ...(status === 'ganho' ? { sale: { ...sale }, closed_at: new Date(sale.date).toISOString() } : {}),
    ...(message ? { statusNote: message } : {}),
    history: appendHistory(lead, entry, now),
  };
}

export function buildAssignment(lead, seller, { now = new Date(), author = '' } = {}) {
  const name = String(seller || '').trim();
  const previous = String(lead?.assignedTo || lead?.assigned_to || '').trim();
  if (name === previous) return {};
  return {
    assignedTo: name,
    history: appendHistory(lead, {
      kind: 'assignment', status: lead.status, previous, assignedTo: name, author,
      note: name ? `Vendedor responsável: ${name}.` : 'Contato sem vendedor responsável.',
    }, now),
  };
}

export function buildProposalUpdate(lead, proposal, { now = new Date(), author = '', note = '' } = {}) {
  const versions = Array.isArray(lead?.proposal?.versions) ? lead.proposal.versions : [];
  const snapshot = {
    at: now.toISOString(),
    status: proposal.status,
    offeredValue: Number(proposal.offeredValue) || 0,
    counterOffer: Number(proposal.counterOffer) || 0,
    note: String(note || '').trim(),
  };
  const next = { ...proposal, updatedAt: now.toISOString(), versions: [...versions, snapshot] };
  return {
    proposal: next,
    history: appendHistory(lead, {
      kind: 'proposal', status: lead.status, author,
      note: note || `Proposta ${labelOf(PROPOSAL_STATUSES, proposal.status, 'atualizada')} em ${formatBrl(snapshot.counterOffer || snapshot.offeredValue)}.`,
    }, now),
  };
}

export function buildNote(lead, note, { now = new Date(), author = '' } = {}) {
  const message = String(note || '').trim();
  if (!message) throw new Error('Escreva a nota antes de salvar.');
  if (message.length > 1000) throw new Error('A nota deve ter até 1.000 caracteres.');
  return { history: appendHistory(lead, { kind: 'note', status: lead.status, note: message, author }, now) };
}

export function canDeleteLead(lead) {
  return stageOf(lead) !== 'ganho';
}

export function canCreateContract(lead, vehicles = []) {
  const hasBuyer = Boolean(String(lead?.name || '').trim() && phoneDigits(lead?.phone).length >= 10);
  const vehicle = vehicleOf(lead, vehicles);
  const accepted = activeProposal(lead)?.status === 'aceita';
  return { allowed: hasBuyer && Boolean(vehicle || accepted), hasBuyer, hasVehicle: Boolean(vehicle), accepted };
}

export function postSaleState(lead) {
  const checklist = lead?.postSale?.checklist && typeof lead.postSale.checklist === 'object' ? lead.postSale.checklist : {};
  return {
    checklist: Object.fromEntries(POST_SALE_ITEMS.map(item => [item.id, Boolean(checklist[item.id])])),
    followUpAt: lead?.postSale?.followUpAt || '',
  };
}

export { originOf, formatPct };
