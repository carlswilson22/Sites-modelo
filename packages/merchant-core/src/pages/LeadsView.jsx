/**
 * packages/merchant-core/src/pages/LeadsView.jsx
 * CRM operacional de Contatos e propostas.
 * Fonte única: storeSync (mesma base da Central OLX, Funil de Vendas & Giro e DRE & Comissionamento).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageSquare, Search, PhoneCall, Clock, CheckCircle2, XCircle, AlertCircle, Car,
  Trash2, Plus, Archive, ShieldOff, MoreHorizontal, UserCheck, FileText, Copy, Printer,
  ExternalLink, AlertTriangle, ChevronRight, X,
} from 'lucide-react';
import { storeSync } from '../services/storeSync';
import { readOlxHub, saveOlxHub, pauseListing } from '../services/olxHub.js';
import { readEvaluations } from '../utils/fipeHistory.js';
import { printDocument } from '../utils/printDocument.js';
import { MerchantModalTransition } from '../components/common/MerchantModalTransition';
import { FormDraftBanner } from '../components/common/FormDraftBanner';
import { useFormDraft } from '../hooks/useFormDraft';
import { MerchantProposalChat } from '../components/common/ProposalChat';
import { pendingPriceAlerts, priceAlertMessage, whatsappLink } from '../utils/priceAlerts.js';
import { leadSourceLabel, leadStatusLabels } from '../utils/leadHistory';
import { leadBooking } from '../utils/leadAgenda';
import { formatBrl, formatPct, resolveFunnelPeriod, stageOf, LOST_REASONS } from '../utils/salesFunnel.js';
import {
  CRM_STAGES, STAGE_LABELS, ORIGIN_ENTRIES, CHANNEL_FILTERS, SORT_OPTIONS, PROPOSAL_STATUSES,
  PAYMENT_METHODS, CREDIT_STATUSES, POST_SALE_ITEMS, labelOf, plural, receivedAt, firstResponseAt,
  formatElapsed, slaState, formatPhoneBR, phoneDigits, whatsappHref, channelOf, marketingSummary,
  stageCounts, hasDemoLeads, findDuplicatePhone, initialsOf, historyOf, appendHistory, isConsignedVehicle,
  vehicleOf, activeProposal, proposalSummaryLine, proposalMargin, proposalNeedsManagerApproval,
  clientProposalText, proposalClientHtml, lostReasonLabel, filterLeadsCrm, sortLeadsCrm, buildNewLead,
  markFirstResponse, buildStageChange, buildAssignment, buildProposalUpdate, buildNote, canDeleteLead,
  canCreateContract, postSaleState, originOf,
} from '../utils/leadsCrm.js';

const card = 'bg-white border border-[#e8d5a8] rounded-2xl';
const label = 'text-[11px] font-semibold uppercase tracking-wide text-[#8a6a3a]';
const btn = 'rounded-xl border border-[#c9a227] bg-[#7a4a12] px-3 py-2 text-xs font-semibold text-[#fff8ec] hover:bg-[#5f3a0e] disabled:opacity-50';
const btnGhost = 'rounded-xl border border-[#e0cba0] bg-[#fffaf0] px-3 py-2 text-xs font-semibold text-[#7a4a12] hover:bg-[#f7edd8] disabled:opacity-50';
const btnWa = 'inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50';
const input = 'rounded-xl border border-[#e0cba0] bg-white px-3 py-2 text-sm text-[#4a3218] focus:border-[#c9a227] focus:outline-none';
const PERIODS = [
  ['30d', 'Últimos 30 dias'], ['hoje', 'Hoje'], ['7d', 'Últimos 7 dias'], ['mes_atual', 'Mês atual'],
  ['mes_anterior', 'Mês anterior'], ['90d', '90 dias'], ['12m', '12 meses'], ['personalizado', 'Personalizado'],
];

const STAGE_TONE = {
  novo: 'bg-rose-50 text-rose-700 border-rose-200',
  em_atendimento: 'bg-amber-50 text-amber-800 border-amber-200',
  visita: 'bg-sky-50 text-sky-800 border-sky-200',
  proposta: 'bg-violet-50 text-violet-800 border-violet-200',
  ganho: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  perdido: 'bg-stone-100 text-stone-700 border-stone-300',
};

function maskBrlInput(value) {
  const digits = String(value || '').replace(/\D/g, '').slice(0, 12);
  if (!digits) return '';
  const cents = Number(digits) / 100;
  return cents.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function parseBrl(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits ? Number(digits) / 100 : 0;
}

function StatusBadge({ stage }) {
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${STAGE_TONE[stage] || STAGE_TONE.novo}`}>
    {STAGE_LABELS[stage] || 'Novo contato'}
  </span>;
}

function SlaPill({ state }) {
  const tone = state.tone === 'bad' ? 'bg-rose-100 text-rose-800 border-rose-300'
    : state.tone === 'warn' ? 'bg-amber-100 text-amber-900 border-amber-300'
      : state.tone === 'good' ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
        : state.tone === 'done' ? 'bg-slate-100 text-slate-700 border-slate-300'
          : 'bg-[#faf3e3] text-[#7a5a2e] border-[#e0cba0]';
  return <span data-sla={state.tone} className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${tone}`}>
    <Clock className="h-3.5 w-3.5" />{state.label}
  </span>;
}

export function LeadActionForm({ lead, storeKey, onSaved }) {
  const [action, setAction] = useState(lead.next_action || '');
  const [when, setWhen] = useState(() => {
    const date = new Date(lead.next_action_at || '');
    if (!Number.isFinite(date.getTime())) return '';
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [feedback, setFeedback] = useState('');
  const save = async (clear = false) => {
    if (!clear && (!action.trim() || !when || !Number.isFinite(Date.parse(when)))) return setFeedback('Informe a ação e a data.');
    try {
      const updated = await storeSync.updateLead(storeKey, lead.id, { next_action: clear ? '' : action.trim(), next_action_at: clear ? null : new Date(when).toISOString() });
      onSaved(updated); setFeedback(clear ? 'Ação removida.' : 'Próxima ação salva.');
    } catch (error) { setFeedback(error.message || 'Não foi possível salvar.'); }
  };
  return <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold text-[#7a4a12]">{lead.next_action ? `Próxima ação: ${lead.next_action}` : 'Definir próxima ação'}</summary>
    <div className="mt-2 grid gap-2 sm:grid-cols-2"><label className="text-[#7a5a2e]">Ação<input value={action} onChange={event => setAction(event.target.value)} maxLength={200} placeholder="Ex.: ligar para o cliente" className={`${input} mt-1 w-full`} /></label><label className="text-[#7a5a2e]">Data e hora<input type="datetime-local" value={when} onChange={event => setWhen(event.target.value)} className={`${input} mt-1 w-full`} /></label></div>
    <div className="mt-2 flex gap-2"><button type="button" onClick={() => save()} className={btn}>Salvar ação</button>{lead.next_action && <button type="button" onClick={() => save(true)} className={btnGhost}>Remover</button>}</div>{feedback && <p role="status" className="mt-1 text-[#7a5a2e]">{feedback}</p>}
  </details>;
}

export function ProposalDrawer({ lead, vehicles = [], expenses = [], commissionPolicy = {}, dealership = {}, storeKey, onClose, onSaved, onNavigateTo }) {
  const current = activeProposal(lead) || {};
  const [vehicleId, setVehicleId] = useState(current.vehicleId ?? lead.vehicle_id ?? lead.vehicleId ?? '');
  const [offered, setOffered] = useState(current.offeredValue ? maskBrlInput(String(Math.round(current.offeredValue * 100))) : '');
  const [paymentMethod, setPaymentMethod] = useState(current.paymentMethod || 'avista');
  const [downPayment, setDownPayment] = useState(current.downPayment ? maskBrlInput(String(Math.round(current.downPayment * 100))) : '');
  const [financedValue, setFinancedValue] = useState(current.financedValue ? maskBrlInput(String(Math.round(current.financedValue * 100))) : '');
  const [installments, setInstallments] = useState(current.installments || '');
  const [creditStatus, setCreditStatus] = useState(current.creditStatus || 'nao_enviada');
  const [tradeModel, setTradeModel] = useState(current.tradeIn?.model || '');
  const [tradeYear, setTradeYear] = useState(current.tradeIn?.year || '');
  const [tradeKm, setTradeKm] = useState(current.tradeIn?.km || '');
  const [tradePlate, setTradePlate] = useState(current.tradeIn?.plate || '');
  const [tradeValue, setTradeValue] = useState(current.tradeIn?.claimedValue ? maskBrlInput(String(Math.round(current.tradeIn.claimedValue * 100))) : '');
  const [tradeFipe, setTradeFipe] = useState(current.tradeIn?.fipeValue ? maskBrlInput(String(Math.round(current.tradeIn.fipeValue * 100))) : '');
  const [counterOffer, setCounterOffer] = useState(current.counterOffer ? maskBrlInput(String(Math.round(current.counterOffer * 100))) : '');
  const [validUntil, setValidUntil] = useState(current.validUntil || '');
  const [status, setStatus] = useState(current.status || 'rascunho');
  const [ownerAccepted, setOwnerAccepted] = useState(Boolean(current.ownerAccepted));
  const [note, setNote] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  const vehicle = vehicles.find(item => String(item.id) === String(vehicleId)) || null;
  const listPrice = Number(vehicle?.price ?? vehicle?.preco) || 0;
  const offeredValue = parseBrl(offered);
  const counterValue = parseBrl(counterOffer);
  const diff = listPrice && offeredValue ? listPrice - offeredValue : 0;
  const diffPct = listPrice && offeredValue ? (diff / listPrice) * 100 : null;
  const consigned = isConsignedVehicle(vehicle);
  const margin = proposalMargin({ proposal: { offeredValue, counterOffer: counterValue }, vehicle, expenses, commissionPolicy });
  const needsApproval = proposalNeedsManagerApproval(margin);

  const buildProposal = () => ({
    vehicleId: vehicle?.id ?? null,
    vehicleTitle: vehicle?.title || vehicle?.nome || lead.vehicle_title || lead.vehicleName || '',
    listPrice,
    offeredValue,
    paymentMethod,
    downPayment: parseBrl(downPayment),
    financedValue: parseBrl(financedValue),
    installments: Number(installments) || 0,
    creditStatus,
    tradeIn: paymentMethod === 'misto' ? {
      model: tradeModel, year: tradeYear, km: tradeKm, plate: tradePlate,
      claimedValue: parseBrl(tradeValue), fipeValue: parseBrl(tradeFipe),
    } : null,
    counterOffer: counterValue,
    validUntil,
    status,
    ownerAccepted: consigned ? ownerAccepted : false,
  });

  const save = async () => {
    if (lock.current) return;
    if (!vehicle && !String(lead.vehicle_title || lead.vehicleName || '').trim()) return setError('Vincule o veículo de interesse antes de salvar a proposta.');
    if (!offeredValue) return setError('Informe o valor ofertado pelo cliente.');
    if (needsApproval && status === 'aceita') return setError('Valor abaixo do piso de margem: envie para aprovação do gestor antes de aceitar.');
    if (consigned && status === 'aceita' && !ownerAccepted) return setError('Veículo consignado: registre o aceite do proprietário antes de aceitar a proposta.');
    lock.current = true; setBusy(true); setError('');
    try {
      const proposal = buildProposal();
      const updates = buildProposalUpdate(lead, proposal, { note, author: 'Painel' });
      const saved = await storeSync.updateLead(storeKey, lead.id, updates);
      onSaved(saved);
      setFeedback('Proposta salva no histórico da negociação.');
      setNote('');
    } catch (failure) { setError(failure.message || 'Não foi possível salvar a proposta.'); }
    finally { lock.current = false; setBusy(false); }
  };

  const importFipe = () => {
    try {
      const records = readEvaluations(storeKey) || [];
      const last = records[0];
      const value = Number(last?.maxPurchasePrice ?? last?.netProposal ?? 0);
      if (!value) return setError('Nenhuma avaliação FIPE salva para importar.');
      setTradeFipe(maskBrlInput(String(Math.round(value * 100))));
      setFeedback('Avaliação FIPE importada para a troca.');
    } catch { setError('Não foi possível ler o histórico FIPE.'); }
  };

  const copyWhatsapp = async () => {
    const text = clientProposalText({ lead, proposal: buildProposal(), vehicle, dealership });
    try { await navigator.clipboard.writeText(text); setFeedback('Proposta copiada para enviar no WhatsApp.'); }
    catch { setFeedback(text); }
  };

  const printPdf = () => {
    try { printDocument(proposalClientHtml({ lead, proposal: buildProposal(), vehicle, dealership }), { title: 'Proposta do cliente', onError: message => setError(message) }); }
    catch (failure) { setError(failure.message || 'Não foi possível gerar o PDF.'); }
  };

  return <div role="dialog" aria-modal="true" aria-labelledby="proposal-title" data-proposal-drawer className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4">
    <div className={`${card} my-6 w-full max-w-3xl space-y-4 p-5`}>
      <div className="flex items-start justify-between gap-3 border-b border-[#e8d5a8] pb-3">
        <div>
          <h3 id="proposal-title" className="text-lg font-black text-[#4a3218]">Proposta &amp; Negociação</h3>
          <p className="text-xs text-[#7a5a2e]">{lead.name} · {formatPhoneBR(lead.phone)}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar proposta" className={btnGhost}><X className="h-4 w-4" /></button>
      </div>

      {error && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
      {feedback && <p role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{feedback}</p>}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-[#7a5a2e]">Veículo de interesse
          <select className={`${input} mt-1 w-full`} value={vehicleId} onChange={event => setVehicleId(event.target.value)}>
            <option value="">Veículo avulso / não vinculado</option>
            {vehicles.map(item => <option key={item.id} value={item.id}>{item.title || item.nome} — {formatBrl(item.price ?? item.preco)}</option>)}
          </select>
        </label>
        <label className="text-xs text-[#7a5a2e]">Preço anunciado atual (R$)
          <input readOnly value={listPrice ? formatBrl(listPrice) : '—'} className={`${input} mt-1 w-full bg-[#faf3e3]`} />
        </label>
        <label className="text-xs text-[#7a5a2e]">Valor ofertado pelo cliente (R$)
          <input inputMode="numeric" aria-label="Valor ofertado pelo cliente" value={offered} onChange={event => setOffered(maskBrlInput(event.target.value))} placeholder="0,00" className={`${input} mt-1 w-full`} />
        </label>
        <div className="rounded-xl border border-[#e8d5a8] bg-[#fffaf0] p-3 text-xs text-[#7a5a2e]">
          <p className={label}>Diferença para o anúncio</p>
          <p className="mt-1 text-base font-black text-[#4a3218]">{formatBrl(diff)}</p>
          <p>{diffPct === null ? '—' : `${formatPct(diffPct)} de desconto pedido`}</p>
        </div>
        <label className="text-xs text-[#7a5a2e]">Forma de pagamento
          <select className={`${input} mt-1 w-full`} value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)}>
            {PAYMENT_METHODS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="text-xs text-[#7a5a2e]">Status da proposta
          <select className={`${input} mt-1 w-full`} value={status} onChange={event => setStatus(event.target.value)}>
            {PROPOSAL_STATUSES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
      </div>

      {paymentMethod === 'financiamento' && <div className="grid gap-3 rounded-xl border border-[#e8d5a8] bg-[#fffaf0] p-3 sm:grid-cols-2">
        <label className="text-xs text-[#7a5a2e]">Entrada (R$)<input inputMode="numeric" value={downPayment} onChange={event => setDownPayment(maskBrlInput(event.target.value))} className={`${input} mt-1 w-full`} /></label>
        <label className="text-xs text-[#7a5a2e]">Valor financiado (R$)<input inputMode="numeric" value={financedValue} onChange={event => setFinancedValue(maskBrlInput(event.target.value))} className={`${input} mt-1 w-full`} /></label>
        <label className="text-xs text-[#7a5a2e]">Parcelas<input type="number" min="1" max="72" value={installments} onChange={event => setInstallments(event.target.value)} className={`${input} mt-1 w-full`} /></label>
        <label className="text-xs text-[#7a5a2e]">Status da análise de crédito
          <select className={`${input} mt-1 w-full`} value={creditStatus} onChange={event => setCreditStatus(event.target.value)}>
            {CREDIT_STATUSES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
      </div>}

      {paymentMethod === 'misto' && <div className="space-y-3 rounded-xl border border-[#e8d5a8] bg-[#fffaf0] p-3">
        <p className={label}>Veículo oferecido na troca</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-[#7a5a2e]">Marca / modelo<input value={tradeModel} onChange={event => setTradeModel(event.target.value)} className={`${input} mt-1 w-full`} /></label>
          <label className="text-xs text-[#7a5a2e]">Ano<input value={tradeYear} onChange={event => setTradeYear(event.target.value)} className={`${input} mt-1 w-full`} /></label>
          <label className="text-xs text-[#7a5a2e]">KM<input value={tradeKm} onChange={event => setTradeKm(event.target.value)} className={`${input} mt-1 w-full`} /></label>
          <label className="text-xs text-[#7a5a2e]">Placa<input value={tradePlate} onChange={event => setTradePlate(event.target.value)} className={`${input} mt-1 w-full`} /></label>
          <label className="text-xs text-[#7a5a2e]">Valor pretendido pelo cliente (R$)<input inputMode="numeric" value={tradeValue} onChange={event => setTradeValue(maskBrlInput(event.target.value))} className={`${input} mt-1 w-full`} /></label>
          <label className="text-xs text-[#7a5a2e]">Avaliação FIPE / Mercado (R$)<input inputMode="numeric" value={tradeFipe} onChange={event => setTradeFipe(maskBrlInput(event.target.value))} className={`${input} mt-1 w-full`} /></label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={importFipe} className={btnGhost}>Importar última avaliação FIPE</button>
          {onNavigateTo && <button type="button" onClick={() => onNavigateTo('fipe')} className={btnGhost}>Avaliar no Precificador FIPE / Mercado</button>}
        </div>
      </div>}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-[#7a5a2e]">Contraproposta da loja (R$)<input inputMode="numeric" aria-label="Contraproposta da loja" value={counterOffer} onChange={event => setCounterOffer(maskBrlInput(event.target.value))} className={`${input} mt-1 w-full`} /></label>
        <label className="text-xs text-[#7a5a2e]">Validade da proposta<input type="date" value={validUntil} onChange={event => setValidUntil(event.target.value)} className={`${input} mt-1 w-full`} /></label>
      </div>

      <div className="rounded-xl border border-[#e8d5a8] bg-[#fffaf0] p-3 text-xs text-[#7a5a2e]" data-proposal-margin>
        <p className={label}>Trava de margem (visão interna)</p>
        <p className="mt-1">Custo do veículo: <strong>{margin.cost === null ? 'não lançado no Financeiro por veículo' : formatBrl(margin.cost)}</strong> · Comissão estimada: <strong>{formatBrl(margin.commission)}</strong></p>
        <p>Margem após desconto: <strong className={margin.belowFloor ? 'text-rose-700' : 'text-emerald-700'}>{margin.margin === null ? '—' : `${formatBrl(margin.margin)} (${formatPct(margin.marginPct)})`}</strong></p>
        {needsApproval && <p role="alert" className="mt-1 font-semibold text-rose-700">Abaixo do piso de margem: exige aprovação do gestor.</p>}
        {consigned && <label className="mt-2 flex items-center gap-2 font-semibold text-[#7a4a12]"><input type="checkbox" checked={ownerAccepted} onChange={event => setOwnerAccepted(event.target.checked)} />Consignado — exige autorização do dono (aceite registrado)</label>}
      </div>

      <label className="block text-xs text-[#7a5a2e]">Observação da versão<textarea rows={2} maxLength={500} value={note} onChange={event => setNote(event.target.value)} className={`${input} mt-1 w-full`} /></label>

      <div className="flex flex-wrap items-center gap-2 border-t border-[#e8d5a8] pt-3">
        <button type="button" disabled={busy} onClick={save} className={btn}>{busy ? 'Salvando...' : 'Salvar proposta'}</button>
        <button type="button" onClick={copyWhatsapp} className={btnGhost}><Copy className="h-4 w-4" />Copiar proposta (WhatsApp)</button>
        <button type="button" onClick={printPdf} className={btnGhost}><Printer className="h-4 w-4" />Gerar PDF da proposta</button>
        <button type="button" onClick={onClose} className={`${btnGhost} ml-auto`}>Fechar</button>
      </div>

      {Array.isArray(current.versions) && current.versions.length > 0 && <div className="rounded-xl border border-[#e8d5a8] p-3">
        <p className={label}>Histórico de versões</p>
        <ol className="mt-2 space-y-1 text-xs text-[#4a3218]">
          {[...current.versions].reverse().map((version, index) => <li key={`${version.at}-${index}`} className="flex flex-wrap gap-2 border-b border-[#f0e2c4] pb-1 last:border-0">
            <span className="text-[#8a6a3a]">{new Date(version.at).toLocaleString('pt-BR')}</span>
            <span className="font-semibold">{labelOf(PROPOSAL_STATUSES, version.status, 'Rascunho')}</span>
            <span>{formatBrl(version.counterOffer || version.offeredValue)}</span>
            {version.note && <span className="text-[#7a5a2e]">{version.note}</span>}
          </li>)}
        </ol>
      </div>}
    </div>
  </div>;
}

export function StatusModal({ lead, vehicles = [], sellers = [], onClose, onSave, busy, error }) {
  const [status, setStatus] = useState(stageOf(lead));
  const [note, setNote] = useState('');
  const [lostReason, setLostReason] = useState('');
  const [saleVehicleId, setSaleVehicleId] = useState(lead.vehicle_id ?? lead.vehicleId ?? '');
  const [saleValue, setSaleValue] = useState('');
  const [saleDate, setSaleDate] = useState(new Date().toISOString().slice(0, 10));
  const [saleSeller, setSaleSeller] = useState(lead.assignedTo || '');
  const [localError, setLocalError] = useState('');

  const submit = () => {
    setLocalError('');
    try {
      const updates = buildStageChange(lead, status, {
        note,
        lostReason,
        sale: status === 'ganho' ? { vehicleId: saleVehicleId, value: parseBrl(saleValue), date: saleDate, seller: saleSeller } : null,
        author: 'Painel',
      });
      onSave(updates);
    } catch (failure) { setLocalError(failure.message || 'Não foi possível salvar.'); }
  };

  return <div role="dialog" aria-modal="true" aria-labelledby="lead-status-title" className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 p-4">
    <div className={`${card} w-full max-w-lg space-y-4 p-5`}>
      <h3 id="lead-status-title" className="text-lg font-black text-[#4a3218]">Mudar situação</h3>
      <p className="text-xs text-[#7a5a2e]">{lead.name} · {formatPhoneBR(lead.phone)}</p>
      {(error || localError) && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">{localError || error}</p>}

      <label className="block text-xs text-[#7a5a2e]">Nova situação
        <select className={`${input} mt-1 w-full`} value={status} onChange={event => setStatus(event.target.value)}>
          {CRM_STAGES.map(stage => <option key={stage.id} value={stage.id}>{stage.long}</option>)}
        </select>
      </label>

      {status === 'perdido' && <label className="block text-xs text-[#7a5a2e]">Motivo da perda (obrigatório)
        <select aria-label="Motivo da perda" className={`${input} mt-1 w-full`} value={lostReason} onChange={event => setLostReason(event.target.value)}>
          <option value="">Selecione o motivo</option>
          {LOST_REASONS.map(reason => <option key={reason.id} value={reason.id}>{reason.label}</option>)}
        </select>
      </label>}

      {status === 'ganho' && <div className="grid gap-3 rounded-xl border border-[#e8d5a8] bg-[#fffaf0] p-3 sm:grid-cols-2">
        <label className="text-xs text-[#7a5a2e]">Veículo vendido
          <select aria-label="Veículo vendido" className={`${input} mt-1 w-full`} value={saleVehicleId} onChange={event => setSaleVehicleId(event.target.value)}>
            <option value="">Selecione</option>
            {vehicles.map(item => <option key={item.id} value={item.id}>{item.title || item.nome}</option>)}
          </select>
        </label>
        <label className="text-xs text-[#7a5a2e]">Valor final fechado (R$)
          <input inputMode="numeric" aria-label="Valor final fechado" value={saleValue} onChange={event => setSaleValue(maskBrlInput(event.target.value))} className={`${input} mt-1 w-full`} />
        </label>
        <label className="text-xs text-[#7a5a2e]">Data da venda
          <input type="date" aria-label="Data da venda" value={saleDate} onChange={event => setSaleDate(event.target.value)} className={`${input} mt-1 w-full`} />
        </label>
        <label className="text-xs text-[#7a5a2e]">Vendedor responsável
          <select aria-label="Vendedor da venda" className={`${input} mt-1 w-full`} value={saleSeller} onChange={event => setSaleSeller(event.target.value)}>
            <option value="">Selecione</option>
            {[...new Set([...sellers, saleSeller].filter(Boolean))].map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
      </div>}

      <label className="block text-xs text-[#7a5a2e]">Observação do atendimento
        <textarea rows={3} maxLength={1000} value={note} onChange={event => setNote(event.target.value)} placeholder="Registre o retorno do cliente ou o próximo passo." className={`${input} mt-1 w-full`} />
      </label>

      <div className="flex items-center justify-end gap-2 border-t border-[#e8d5a8] pt-3">
        <button type="button" onClick={onClose} className={btnGhost}>Cancelar</button>
        <button type="button" disabled={busy} onClick={submit} className={btn}>{busy ? 'Salvando...' : 'Confirmar'}</button>
      </div>
    </div>
  </div>;
}

export function CancelSaleModal({ lead, onClose, onSave, busy, error }) {
  const [reason, setReason] = useState('');
  const [manager, setManager] = useState(false);
  const [localError, setLocalError] = useState('');
  const submit = () => {
    setLocalError('');
    if (!reason.trim()) return setLocalError('Informe o motivo do cancelamento da venda.');
    if (!manager) return setLocalError('O cancelamento exige permissão de gestor.');
    try {
      const updates = {
        status: 'perdido',
        lostReason: 'outro',
        sale: null,
        closed_at: null,
        history: appendHistory(lead, { kind: 'sale_cancelled', previous: 'ganho', status: 'perdido', note: `Venda cancelada/estornada: ${reason.trim()}`, author: 'Gestor' }),
      };
      onSave(updates);
    } catch (failure) { setLocalError(failure.message || 'Não foi possível cancelar a venda.'); }
  };
  return <div role="dialog" aria-modal="true" aria-labelledby="cancel-sale-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
    <div className={`${card} w-full max-w-md space-y-3 p-5`}>
      <h3 id="cancel-sale-title" className="text-lg font-black text-[#4a3218]">Cancelar venda / Estornar</h3>
      <p className="text-xs text-[#7a5a2e]">A venda de {lead.name} está fechada. Excluir o contato quebraria a DRE e as comissões; registre o estorno com motivo.</p>
      {(error || localError) && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">{localError || error}</p>}
      <label className="block text-xs text-[#7a5a2e]">Motivo do cancelamento
        <textarea rows={3} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} className={`${input} mt-1 w-full`} />
      </label>
      <label className="flex items-center gap-2 text-xs font-semibold text-[#7a4a12]"><input type="checkbox" checked={manager} onChange={event => setManager(event.target.checked)} />Confirmo a permissão de gestor para estornar</label>
      <div className="flex justify-end gap-2 border-t border-[#e8d5a8] pt-3">
        <button type="button" onClick={onClose} className={btnGhost}>Voltar</button>
        <button type="button" disabled={busy} onClick={submit} className="rounded-xl bg-rose-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{busy ? 'Estornando...' : 'Confirmar estorno'}</button>
      </div>
    </div>
  </div>;
}

export function LeadsView({ storeKey = 'autoelite', onOpenContractWithClient, tier = 1, vehicles = [], dealership = {}, onNavigateTo }) {
  const [revision, setRevision] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [stage, setStage] = useState('todos');
  const [priority, setPriority] = useState('todos');
  const [preset, setPreset] = useState('30d');
  const [custom, setCustom] = useState({ start: '', end: '' });
  const [seller, setSeller] = useState('todos');
  const [origin, setOrigin] = useState('todos');
  const [channel, setChannel] = useState('todos');
  const [vehicleType, setVehicleType] = useState('todos');
  const [sort, setSort] = useState('recentes');
  const [now, setNow] = useState(() => Date.now());
  const [statusLeadId, setStatusLeadId] = useState(null);
  const [proposalLeadId, setProposalLeadId] = useState(null);
  const [newContactOpen, setNewContactOpen] = useState(false);
  const [deleteLeadId, setDeleteLeadId] = useState(null);
  const [cancelSaleLeadId, setCancelSaleLeadId] = useState(null);
  const [waConfirmId, setWaConfirmId] = useState(null);
  const [menuOpenId, setMenuOpenId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState('');
  const [noteDraft, setNoteDraft] = useState({});
  const deleteLock = useRef(false);

  useEffect(() => storeSync.subscribe(storeKey, () => setRevision(value => value + 1)), [storeKey]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(timer); }, []);
  useEffect(() => { setStatusLeadId(null); setProposalLeadId(null); setDeleteLeadId(null); setFeedback(''); setError(''); }, [storeKey]);

  const leads = useMemo(() => {
    try { return (storeSync.getLeads(storeKey) || []).filter(lead => !lead?.archived); } catch { return []; }
  }, [storeKey, revision]);
  const vehicleList = useMemo(() => {
    if (Array.isArray(vehicles) && vehicles.length) return vehicles;
    try { return storeSync.getVehicles(storeKey, []) || []; } catch { return []; }
  }, [storeKey, vehicles, revision]);
  const expenses = useMemo(() => {
    try { return storeSync.getRecords(storeKey, 'expenses', []) || []; } catch { return []; }
  }, [storeKey, revision]);
  const commissionPolicy = useMemo(() => {
    if (typeof window === 'undefined') return {};
    try { return JSON.parse(localStorage.getItem(`dre_params_${storeKey}`) || '{}')?.commissionPolicy || {}; } catch { return {}; }
  }, [storeKey, revision]);
  const olxHub = useMemo(() => {
    try { return readOlxHub(storeKey) || {}; } catch { return {}; }
  }, [storeKey, revision]);
  const slaTarget = 15;
  const period = useMemo(() => {
    try { return resolveFunnelPeriod(preset, custom); } catch { return resolveFunnelPeriod('30d'); }
  }, [preset, custom]);
  const sellers = useMemo(() => [...new Set(leads.map(lead => String(lead.assignedTo || '').trim()).filter(Boolean))], [leads]);
  const currentUser = String(dealership?.responsavel || dealership?.responsavelNome || sellers[0] || 'Proprietário').trim();

  const filtered = useMemo(() => filterLeadsCrm(leads, {
    search, stage, priority, period, seller, origin, channel, vehicleType, vehicles: vehicleList,
  }), [leads, search, stage, priority, period, seller, origin, channel, vehicleType, vehicleList]);
  const sorted = useMemo(() => sortLeadsCrm(filtered, sort, now), [filtered, sort, now]);
  const counts = useMemo(() => stageCounts(leads), [leads]);
  const marketing = useMemo(() => marketingSummary(leads), [leads]);
  const demo = useMemo(() => hasDemoLeads(leads), [leads]);
  const statusLead = leads.find(lead => lead.id === statusLeadId) || null;
  const proposalLead = leads.find(lead => lead.id === proposalLeadId) || null;
  const cancelLead = leads.find(lead => lead.id === cancelSaleLeadId) || null;

  const applyUpdates = async (lead, updates, message) => {
    if (!updates || !Object.keys(updates).length) return;
    setBusy(true); setModalError('');
    try {
      const saved = await storeSync.updateLead(storeKey, lead.id, updates);
      setRevision(value => value + 1);
      setFeedback(message || 'Contato atualizado.');
      return saved;
    } catch (failure) {
      setModalError(failure.message || 'Não foi possível salvar o contato.');
      throw failure;
    } finally { setBusy(false); }
  };

  const handleStatusSave = async updates => {
    try {
      await applyUpdates(statusLead, updates, 'Atendimento registrado no histórico do contato.');
      if (updates.status === 'ganho' && updates.sale?.vehicleId) await syncSaleToStore(updates.sale);
      setStatusLeadId(null);
    }
    catch { /* erro exibido no modal */ }
  };

  const syncSaleToStore = async sale => {
    const vehicle = vehicleList.find(item => String(item.id) === String(sale.vehicleId));
    if (!vehicle) return;
    try {
      await storeSync.saveVehicle(storeKey, { ...vehicle, status: 'vendido', sale_price: sale.value, sold_at: new Date(sale.date).toISOString() }, vehicleList);
    } catch { /* a venda no CRM não depende do estoque */ }
    try {
      const hub = readOlxHub(storeKey);
      if (hub) saveOlxHub(storeKey, pauseListing(hub, vehicle));
    } catch { /* pausa do anúncio é best-effort */ }
  };

  const handleCancelSale = async updates => {
    try { await applyUpdates(cancelLead, updates, 'Venda cancelada e registrada no histórico.'); setCancelSaleLeadId(null); }
    catch { /* erro exibido no modal */ }
  };

  const handleDelete = async lead => {
    if (deleteLock.current) return;
    deleteLock.current = true; setBusy(true); setModalError('');
    try {
      await storeSync.deleteLead(storeKey, lead.id);
      setRevision(value => value + 1);
      setDeleteLeadId(null);
      setFeedback('Contato excluído.');
    } catch (failure) { setModalError(failure.message || 'Não foi possível excluir o contato.'); }
    finally { deleteLock.current = false; setBusy(false); }
  };

  const handleArchive = async lead => {
    try {
      await applyUpdates(lead, {
        archived: true,
        history: appendHistory(lead, { kind: 'archived', status: lead.status, note: 'Contato arquivado pelo painel.', author: currentUser }),
      }, 'Contato arquivado. Ele sai da lista operacional e permanece no histórico.');
    } catch { /* erro exibido */ }
  };

  const handleAnonymize = async lead => {
    try {
      await applyUpdates(lead, {
        name: 'Contato anonimizado', phone: '', email: '', message: '',
        anonymized_at: new Date().toISOString(),
        history: appendHistory(lead, { kind: 'anonymized', status: lead.status, note: 'Dados pessoais anonimizados (LGPD).', author: currentUser }),
      }, 'Dados pessoais anonimizados conforme a LGPD.');
    } catch { /* erro exibido */ }
  };

  const handleAssume = async lead => {
    try { await applyUpdates(lead, buildAssignment(lead, currentUser, { author: currentUser }), `Você assumiu o atendimento de ${lead.name}.`); }
    catch { /* erro exibido */ }
  };

  const handleAssign = async (lead, name) => {
    try { await applyUpdates(lead, buildAssignment(lead, name, { author: currentUser }), name ? `Responsável: ${name}.` : 'Contato sem responsável.'); }
    catch { /* erro exibido */ }
  };

  const handleResponded = async (lead, via) => {
    try { await applyUpdates(lead, markFirstResponse(lead, { channel: via }), 'Primeira resposta registrada: cronômetro de SLA parado.'); setWaConfirmId(null); }
    catch { /* erro exibido */ }
  };

  const handleNote = async lead => {
    const draft = noteDraft[lead.id] || '';
    try {
      await applyUpdates(lead, buildNote(lead, draft, { author: currentUser }), 'Nota adicionada ao histórico.');
      setNoteDraft(current => ({ ...current, [lead.id]: '' }));
    } catch (failure) { setError(failure.message || 'Não foi possível salvar a nota.'); }
  };

  const handlePostSale = async (lead, itemId, checked) => {
    const state = postSaleState(lead);
    const checklist = { ...state.checklist, [itemId]: checked };
    try {
      await applyUpdates(lead, {
        postSale: { ...(lead.postSale || {}), checklist },
        history: appendHistory(lead, { kind: 'post_sale', status: lead.status, note: `${checked ? 'Concluído' : 'Reaberto'}: ${labelOf(POST_SALE_ITEMS, itemId)}.`, author: currentUser }),
      }, 'Pós-venda atualizado.');
    } catch { /* erro exibido */ }
  };

  const listingFor = lead => {
    const id = lead.vehicle_id ?? lead.vehicleId;
    if (id == null) return null;
    const listings = olxHub?.listings;
    if (Array.isArray(listings)) return listings.find(item => String(item.vehicleId ?? item.id) === String(id)) || null;
    if (listings && typeof listings === 'object') return listings[String(id)] || null;
    return null;
  };

  return <section data-leads-crm className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e8d5a8] pb-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-black text-[#4a3218]"><MessageSquare className="h-6 w-6 text-[#7a4a12]" />Contatos e propostas</h1>
        <p className="mt-1 text-sm text-[#7a5a2e]">CRM operacional: SLA de primeira resposta, propostas, vendedor responsável e histórico auditável.</p>
      </div>
      <button type="button" onClick={() => { setNewContactOpen(true); setModalError(''); }} className={btn}><Plus className="h-4 w-4" />Novo contato / proposta</button>
    </div>

    {demo && <p role="status" data-demo-banner className="rounded-xl border border-[#e0cba0] bg-[#fdf3dd] px-3 py-2 text-xs font-semibold text-[#7a4a12]">Modo demonstração — dados fictícios</p>}
    {feedback && <p role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{feedback}</p>}
    {error && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}

    {pendingPriceAlerts(leads).length > 0 && <section aria-labelledby="price-alerts-title" data-price-alerts className={`${card} p-4`}>
      <h2 id="price-alerts-title" className="text-sm font-bold text-[#4a3218]">Alertas de preço atingidos ({pendingPriceAlerts(leads).length})</h2>
      <p className="text-xs text-[#7a5a2e]">O preço baixou até o valor que estes clientes pediram no site. Avise agora: é a hora de maior chance de venda.</p>
      <ul className="mt-3 space-y-2">{pendingPriceAlerts(leads).map(lead => {
        const link = whatsappLink(lead.phone, priceAlertMessage(lead, dealership?.nome || 'loja'));
        return <li key={lead.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[#e8d5a8] bg-[#fffaf0] p-3 text-sm text-[#4a3218]">
          <span className="font-semibold">{lead.name}</span>
          <span className="text-[#7a5a2e]">{lead.vehicle_title || lead.vehicleName} · pediu {formatBrl(lead.targetPrice)} · agora {formatBrl(lead.price_alert_new_price)}</span>
          <span className="ml-auto flex gap-2">
            {link && <a href={link} target="_blank" rel="noopener noreferrer" onClick={() => handleResponded(lead, 'whatsapp')} className={btnWa}>Avisar no WhatsApp</a>}
            <button type="button" onClick={() => applyUpdates(lead, { price_alert_notified_at: new Date().toISOString() }, 'Alerta marcado como avisado.').catch(() => {})} className={btnGhost}>Já avisei</button>
          </span>
        </li>;
      })}</ul>
    </section>}

    <div className={`${card} space-y-3 p-4`}>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8a6a3a]" />
        <input type="text" value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar por cliente, telefone, e-mail ou veículo de interesse..." aria-label="Buscar contatos" className={`${input} w-full pl-9`} />
      </div>
      <div className="flex flex-wrap gap-1.5" data-stage-pills>
        {[{ id: 'todos', label: 'Todos' }, ...CRM_STAGES].map(item => <button key={item.id} type="button" onClick={() => setStage(item.id)} aria-pressed={stage === item.id} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${stage === item.id ? 'bg-[#7a4a12] text-[#fff8ec]' : 'bg-[#faf3e3] text-[#7a5a2e] hover:bg-[#f3e6c8]'}`}>
          {item.label} ({counts[item.id] ?? 0})
        </button>)}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {[{ id: 'todos', label: 'Sem filtro de prioridade' }, { id: 'sem_resposta', label: 'Sem 1ª resposta (SLA)' }, { id: 'sem_vendedor', label: 'Sem vendedor' }].map(item => <button key={item.id} type="button" onClick={() => setPriority(item.id)} aria-pressed={priority === item.id} className={`rounded-full border px-3 py-1 text-[11px] font-semibold ${priority === item.id ? 'border-[#7a4a12] bg-[#7a4a12] text-[#fff8ec]' : 'border-[#e0cba0] bg-white text-[#7a4a12]'}`}>{item.label}</button>)}
      </div>
    </div>

    <div className={`${card} flex flex-wrap items-end gap-3 p-4`}>
      <label className="text-xs text-[#7a5a2e]">Período
        <select className={`${input} mt-1 block`} value={preset} onChange={event => setPreset(event.target.value)}>
          {PERIODS.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
        </select>
      </label>
      {preset === 'personalizado' && <>
        <label className="text-xs text-[#7a5a2e]">Início<input type="date" className={`${input} mt-1 block`} value={custom.start} onChange={event => setCustom(current => ({ ...current, start: event.target.value }))} /></label>
        <label className="text-xs text-[#7a5a2e]">Fim<input type="date" className={`${input} mt-1 block`} value={custom.end} onChange={event => setCustom(current => ({ ...current, end: event.target.value }))} /></label>
      </>}
      <label className="text-xs text-[#7a5a2e]">Vendedor
        <select className={`${input} mt-1 block`} value={seller} onChange={event => setSeller(event.target.value)}>
          <option value="todos">Todos</option>
          {sellers.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      <label className="text-xs text-[#7a5a2e]">Origem
        <select className={`${input} mt-1 block`} value={origin} onChange={event => setOrigin(event.target.value)}>
          <option value="todos">Todas</option>
          {ORIGIN_ENTRIES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <label className="text-xs text-[#7a5a2e]">Canal / UTM
        <select className={`${input} mt-1 block`} value={channel} onChange={event => setChannel(event.target.value)}>
          <option value="todos">Todos</option>
          {CHANNEL_FILTERS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <label className="text-xs text-[#7a5a2e]">Tipo de veículo
        <select className={`${input} mt-1 block`} value={vehicleType} onChange={event => setVehicleType(event.target.value)}>
          <option value="todos">Todos</option><option value="proprio">Próprio</option><option value="consignado">Consignado</option>
        </select>
      </label>
      <label className="text-xs text-[#7a5a2e]">Ordenar por
        <select className={`${input} mt-1 block`} value={sort} onChange={event => setSort(event.target.value)}>
          {SORT_OPTIONS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
    </div>

    <div className={`${card} p-4`} data-marketing-summary>
      <p className={label}>Origem de marketing</p>
      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        <div>
          <p className="text-xs font-semibold text-[#7a4a12]">Origem de entrada</p>
          <table className="mt-1 w-full text-left text-xs">
            <thead><tr className="bg-[#faf3e3] text-[#8a6a3a]"><th className="p-2">Origem</th><th className="p-2">Contatos</th><th className="p-2">Ganhos</th><th className="p-2">Conversão</th></tr></thead>
            <tbody>{marketing.origins.map(item => <tr key={item.id} className={`cursor-pointer border-t border-[#f0e2c4] text-[#4a3218] hover:bg-[#fffaf0] ${origin === item.id ? 'bg-[#fdf3dd]' : ''}`} onClick={() => setOrigin(current => current === item.id ? 'todos' : item.id)}>
              <td className="p-2 font-semibold">{item.label}</td>
              <td className="p-2">{plural(item.total, 'contato', 'contatos')}</td>
              <td className="p-2">{plural(item.won, 'ganho', 'ganhos')}</td>
              <td className="p-2 tabular-nums">{formatPct(item.conversion)}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <div>
          <p className="text-xs font-semibold text-[#7a4a12]">Canal / UTM</p>
          <table className="mt-1 w-full text-left text-xs">
            <thead><tr className="bg-[#faf3e3] text-[#8a6a3a]"><th className="p-2">Canal</th><th className="p-2">Contatos</th><th className="p-2">Ganhos</th><th className="p-2">Conversão</th></tr></thead>
            <tbody>{marketing.channels.map(item => <tr key={item.id} className={`cursor-pointer border-t border-[#f0e2c4] text-[#4a3218] hover:bg-[#fffaf0] ${channel === item.id ? 'bg-[#fdf3dd]' : ''}`} onClick={() => setChannel(current => current === item.id ? 'todos' : item.id)}>
              <td className="p-2 font-semibold">{item.label}</td>
              <td className="p-2">{plural(item.total, 'contato', 'contatos')}</td>
              <td className="p-2">{plural(item.won, 'ganho', 'ganhos')}</td>
              <td className="p-2 tabular-nums">{formatPct(item.conversion)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </div>
    </div>

    <p role="status" className="text-xs text-[#7a5a2e]">{sorted.length} de {leads.length} contatos</p>

    {sorted.length === 0 && <div className={`${card} p-6 text-sm text-[#7a5a2e]`}>
      {leads.length ? 'Nenhum contato corresponde à busca e aos filtros selecionados.' : 'Nenhum contato recebido nesta loja. Registre o primeiro em "Novo contato / proposta".'}
    </div>}

    <div className="space-y-3">
      {sorted.map(lead => {
        const state = slaState(lead, { now, targetMinutes: slaTarget });
        const vehicle = vehicleOf(lead, vehicleList);
        const proposal = activeProposal(lead);
        const contract = canCreateContract(lead, vehicleList);
        const history = historyOf(lead);
        const booking = leadBooking(lead);
        const simulation = lead.simulation_data || lead.simulation || null;
        const listing = listingFor(lead);
        const listingPublished = Boolean(listing && ['publicado', 'sincronizando'].includes(String(listing.status)));
        const due = Date.parse(lead.next_action_at || '');
        const overdue = Number.isFinite(due) && due < now && !['ganho', 'perdido'].includes(stageOf(lead));
        const postSale = postSaleState(lead);
        const waMessage = `Olá ${lead.name}, sou da ${dealership?.nome || 'concessionária'} e vi seu interesse no ${lead.vehicle_title || lead.vehicleName || 'veículo'}. Podemos falar agora?`;
        const waHref = whatsappHref(lead.phone, waMessage);
        return <article key={lead.id} data-lead-card={lead.id} className={`${card} space-y-3 p-4 ${state.tone === 'bad' ? 'border-rose-400' : ''}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#7a4a12] text-sm font-bold text-[#fff8ec]">{initialsOf(lead.name)}</span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-[#4a3218]">{lead.name}</span>
                  <StatusBadge stage={stageOf(lead)} />
                  <SlaPill state={state} />
                </div>
                <p className="mt-1 text-xs text-[#7a5a2e]">
                  {formatPhoneBR(lead.phone)}{lead.email ? ` · ${lead.email}` : ''} · Entrada {receivedAt(lead) ? new Date(receivedAt(lead)).toLocaleString('pt-BR') : 'não informada'}
                </p>
                <p className="text-xs text-[#8a6a3a]">Origem: <strong className="text-[#4a3218]">{labelOf(ORIGIN_ENTRIES, originOf(lead), leadSourceLabel(lead.source))}</strong> · Canal: <strong className="text-[#4a3218]">{labelOf(CHANNEL_FILTERS, channelOf(lead))}</strong></p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-[11px] text-[#7a5a2e]">Vendedor responsável
                <select aria-label={`Vendedor responsável de ${lead.name}`} value={lead.assignedTo || ''} onChange={event => handleAssign(lead, event.target.value)} className={`${input} mt-1 block text-xs`}>
                  <option value="">Não atribuído</option>
                  {[...new Set([...sellers, currentUser].filter(Boolean))].map(name => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              {!lead.assignedTo && <button type="button" onClick={() => handleAssume(lead)} className={btnGhost}><UserCheck className="h-4 w-4" />Assumir</button>}
            </div>
          </div>

          <div className="rounded-xl border border-[#e8d5a8] bg-[#fffaf0] p-3 text-xs text-[#4a3218]">
            <p className={label}>Veículo de interesse</p>
            {vehicle ? <div className="mt-1 flex flex-wrap items-center gap-2">
              <Car className="h-4 w-4 text-[#7a4a12]" />
              <strong>{vehicle.title || vehicle.nome}</strong>
              <span>{formatBrl(vehicle.price ?? vehicle.preco)}</span>
              <span className="rounded-full border border-[#e0cba0] bg-white px-2 py-0.5">{String(vehicle.status || 'disponivel') === 'vendido' ? 'Vendido' : 'Disponível'}</span>
              <span className={`rounded-full px-2 py-0.5 font-semibold ${isConsignedVehicle(vehicle) ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800'}`}>{isConsignedVehicle(vehicle) ? 'Consignado' : 'Próprio'}</span>
            </div> : <p className="mt-1 flex items-center gap-1 font-semibold text-rose-700"><AlertTriangle className="h-4 w-4" />Sem veículo vinculado{lead.vehicle_title || lead.vehicleName ? ` — interesse declarado: ${lead.vehicle_title || lead.vehicleName}` : ''}</p>}
            {originOf(lead) === 'olx' && !listingPublished && <p className="mt-1 font-semibold text-amber-800">Anúncio deste veículo não publicado na Central OLX.</p>}
          </div>

          {proposal && <p className="rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-900" data-lead-proposal>{proposalSummaryLine(proposal)}</p>}

          {simulation && <div className="rounded-xl border border-[#e8d5a8] bg-[#fffaf0] px-3 py-2 text-xs text-[#4a3218]" data-lead-simulation>
            <p className="font-semibold text-[#7a4a12]">Simulação de financiamento</p>
            <p>{[simulation.banco, simulation.parcelas ? `${simulation.parcelas}x` : null,
              Number.isFinite(Number(simulation.valorParcela)) ? formatBrl(simulation.valorParcela) : null,
              Number.isFinite(Number(simulation.entrada)) ? `entrada ${formatBrl(simulation.entrada)}` : null,
              Number.isFinite(Number(simulation.valorVeiculo)) ? `veículo ${formatBrl(simulation.valorVeiculo)}` : null].filter(Boolean).join(' · ') || 'Simulação registrada'}</p>
          </div>}

          {stageOf(lead) === 'ganho' ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900" data-post-sale>
            <p className="font-semibold">Pós-venda &amp; Entrega</p>
            <div className="mt-1 grid gap-1 sm:grid-cols-2">{POST_SALE_ITEMS.map(item => <label key={item.id} className="flex items-center gap-2"><input type="checkbox" checked={Boolean(postSale.checklist[item.id])} onChange={event => handlePostSale(lead, item.id, event.target.checked)} />{item.label}</label>)}</div>
            <label className="mt-2 block">Follow-up de satisfação
              <input type="date" value={postSale.followUpAt ? String(postSale.followUpAt).slice(0, 10) : ''} onChange={event => applyUpdates(lead, { postSale: { ...(lead.postSale || {}), followUpAt: event.target.value } }, 'Follow-up de satisfação agendado.').catch(() => {})} className={`${input} mt-1 block text-xs`} />
            </label>
          </div> : <div className={`rounded-xl border px-3 py-2 text-xs ${overdue ? 'border-rose-300 bg-rose-50 text-rose-800' : 'border-[#e8d5a8] bg-white text-[#4a3218]'}`} data-next-action>
            <p className="font-semibold">Próxima ação</p>
            {lead.next_action ? <p>{lead.next_action} · {Number.isFinite(due) ? new Date(due).toLocaleString('pt-BR') : 'data não informada'}{overdue ? ' · vencida' : ''}</p> : <p className="text-[#7a5a2e]">Nenhuma próxima ação cadastrada.</p>}
            <LeadActionForm key={`${lead.id}-${lead.next_action_at || ''}`} lead={lead} storeKey={storeKey} onSaved={() => setRevision(value => value + 1)} />
          </div>}

          {lead.source === 'proposta_site' ? <MerchantProposalChat key={lead.id} lead={lead} storeKey={storeKey} /> : lead.message && <p className="whitespace-pre-wrap text-xs text-[#4a3218]">{lead.message}</p>}
          {booking && <p className="text-xs text-[#7a5a2e]">Visita agendada: {booking.date ? new Date(booking.date).toLocaleString('pt-BR') : booking.type || 'registrada'}</p>}

          <details className="text-xs text-[#4a3218]" data-lead-history>
            <summary className="cursor-pointer font-semibold text-[#7a4a12]">Histórico de atendimento ({history.length})</summary>
            <ol className="mt-2 space-y-2 border-l border-[#e8d5a8] pl-3">
              {[...history].reverse().map((entry, index) => <li key={`${entry.date}-${index}`} className="space-y-0.5">
                <p className="text-[#8a6a3a]">{Number.isNaN(Date.parse(entry.date)) ? 'Data não informada' : new Date(entry.date).toLocaleString('pt-BR')}{entry.author ? ` · ${entry.author}` : ''}</p>
                <p>{entry.kind === 'status' ? `${STAGE_LABELS[entry.previous] || leadStatusLabels[entry.previous] || 'Novo contato'} → ${STAGE_LABELS[entry.status] || leadStatusLabels[entry.status] || 'Atualizado'}` : entry.kind === 'proposal' ? 'Proposta atualizada' : entry.kind === 'assignment' ? 'Vendedor responsável alterado' : entry.kind === 'response' ? 'Resposta registrada' : entry.kind === 'note' ? 'Nota interna' : entry.kind === 'archived' ? 'Contato arquivado' : entry.kind === 'anonymized' ? 'Dados anonimizados (LGPD)' : entry.kind === 'sale_cancelled' ? 'Venda cancelada' : entry.kind === 'post_sale' ? 'Pós-venda' : 'Contato registrado'}</p>
                {entry.note && <p className="whitespace-pre-wrap text-[#7a5a2e]">{String(entry.note)}</p>}
              </li>)}
            </ol>
            <div className="mt-2 flex flex-wrap gap-2">
              <input value={noteDraft[lead.id] || ''} onChange={event => setNoteDraft(current => ({ ...current, [lead.id]: event.target.value }))} maxLength={1000} placeholder="Adicionar nota rápida" aria-label={`Nota para ${lead.name}`} className={`${input} flex-1 text-xs`} />
              <button type="button" onClick={() => handleNote(lead)} className={btnGhost}>Salvar nota</button>
            </div>
          </details>

          <div className="flex flex-wrap items-center gap-2 border-t border-[#f0e2c4] pt-3">
            {waHref && <a href={waHref} target="_blank" rel="noopener noreferrer" onClick={() => setWaConfirmId(lead.id)} className={btnWa}><PhoneCall className="h-4 w-4" />Abrir WhatsApp</a>}
            {originOf(lead) === 'olx' && onNavigateTo && <button type="button" onClick={() => onNavigateTo('olx')} className={btnGhost}><ExternalLink className="h-4 w-4" />Responder na OLX</button>}
            <button type="button" onClick={() => { setProposalLeadId(lead.id); setModalError(''); }} className={btnGhost}><FileText className="h-4 w-4" />{proposal ? 'Ver proposta' : 'Proposta'}</button>
            <button type="button" disabled={!contract.allowed} title={contract.allowed ? 'Gerar contrato' : 'Vincule o veículo e os dados do comprador'} onClick={() => onOpenContractWithClient && onOpenContractWithClient({ name: lead.name, phone: lead.phone })} className={btnGhost}>Criar contrato</button>
            <button type="button" onClick={() => { setStatusLeadId(lead.id); setModalError(''); }} className={btnGhost}>Mudar Situação</button>
            <div className="relative ml-auto">
              <button type="button" aria-label={`Mais ações de ${lead.name}`} aria-expanded={menuOpenId === lead.id} onClick={() => setMenuOpenId(current => current === lead.id ? null : lead.id)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#e0cba0] bg-[#fffaf0] text-[#7a4a12]"><MoreHorizontal className="h-4 w-4" /></button>
              <div className={menuOpenId === lead.id ? 'absolute right-0 z-10 mt-1 w-48 space-y-1 rounded-xl border border-[#e8d5a8] bg-white p-2 shadow-lg' : 'hidden'}>
                <button type="button" onClick={() => handleArchive(lead)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-[#4a3218] hover:bg-[#faf3e3]"><Archive className="h-3.5 w-3.5" />Arquivar</button>
                <button type="button" onClick={() => handleAnonymize(lead)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-[#4a3218] hover:bg-[#faf3e3]"><ShieldOff className="h-3.5 w-3.5" />Anonimizar LGPD</button>
                {canDeleteLead(lead) ? <button type="button" disabled={busy} onClick={() => { setDeleteLeadId(lead.id); setModalError(''); }} aria-label={`Excluir contato ${lead.name}`} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-rose-700 hover:bg-rose-50 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" />Excluir</button>
                  : <button type="button" onClick={() => { setCancelSaleLeadId(lead.id); setModalError(''); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-rose-700 hover:bg-rose-50"><XCircle className="h-3.5 w-3.5" />Cancelar venda / Estornar</button>}
              </div>
            </div>
          </div>

          {waConfirmId === lead.id && <div role="group" aria-label={`Registrar resposta de ${lead.name}`} className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-900">
            <p className="font-semibold">Registrar como respondido?</p>
            <p>Parar o cronômetro de SLA deste contato agora que a primeira resposta foi enviada.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => handleResponded(lead, 'whatsapp')} className={btnWa}>Sim, registrar</button>
              <button type="button" onClick={() => setWaConfirmId(null)} className={btnGhost}>Agora não</button>
            </div>
          </div>}

          {deleteLeadId === lead.id && <div role="group" aria-label={`Confirmar exclusão de ${lead.name}`} className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900">
            <p>Excluir {lead.name}? O contato e seu histórico serão removidos.</p>
            {modalError && <p role="alert" className="mt-1 font-semibold">{modalError}</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => { setDeleteLeadId(null); setModalError(''); }} className={btnGhost}>Cancelar</button>
              <button type="button" disabled={busy} onClick={() => handleDelete(lead)} className="rounded-xl bg-rose-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{busy ? 'Excluindo...' : 'Confirmar exclusão'}</button>
            </div>
          </div>}
        </article>;
      })}
    </div>

      <MerchantModalTransition open={Boolean(statusLead)}>{statusLead && <StatusModal lead={statusLead} vehicles={vehicleList} sellers={sellers} busy={busy} error={modalError} onClose={() => setStatusLeadId(null)} onSave={handleStatusSave} />}</MerchantModalTransition>
      <MerchantModalTransition open={Boolean(proposalLead)}>{proposalLead && <ProposalDrawer lead={proposalLead} vehicles={vehicleList} expenses={expenses} commissionPolicy={commissionPolicy} dealership={dealership} storeKey={storeKey} onClose={() => setProposalLeadId(null)} onSaved={() => setRevision(value => value + 1)} onNavigateTo={onNavigateTo} />}</MerchantModalTransition>
      <MerchantModalTransition open={Boolean(cancelLead)}>{cancelLead && <CancelSaleModal lead={cancelLead} busy={busy} error={modalError} onClose={() => setCancelSaleLeadId(null)} onSave={handleCancelSale} />}</MerchantModalTransition>
      <MerchantModalTransition open={newContactOpen}>{newContactOpen && <NewContactModal leads={leads} vehicles={vehicleList} sellers={sellers} storeKey={storeKey} onClose={() => setNewContactOpen(false)} onSaved={() => { setRevision(value => value + 1); setNewContactOpen(false); setFeedback('Contato registrado.'); }} onOpenExisting={lead => { setNewContactOpen(false); setStatusLeadId(lead.id); }} />}</MerchantModalTransition>
    </section>;
}

const LEAD_FORM_BASELINE = {
  name: '',
  phone: '',
  email: '',
  origin: 'balcao',
  channel: 'nao_informado',
  vehicleId: '',
  message: '',
  assignedTo: ''
};

export function NewContactModal({ leads = [], vehicles = [], sellers = [], storeKey, onClose, onSaved, onOpenExisting }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [origin, setOrigin] = useState('balcao');
  const [channel, setChannel] = useState('nao_informado');
  const [vehicleId, setVehicleId] = useState('');
  const [message, setMessage] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [duplicate, setDuplicate] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  const draftValue = useMemo(() => ({
    name, phone, email, origin, channel, vehicleId, message, assignedTo
  }), [name, phone, email, origin, channel, vehicleId, message, assignedTo]);

  const { hasDraft, quotaWarning, clearDraft, confirmDiscard } = useFormDraft({
    storeKey: storeKey || 'autoelite',
    formId: 'lead_new',
    recordId: 'novo',
    value: draftValue,
    baseline: LEAD_FORM_BASELINE,
    onRestore: restored => {
      setName(restored.name || '');
      setPhone(restored.phone || '');
      setEmail(restored.email || '');
      setOrigin(restored.origin || 'balcao');
      setChannel(restored.channel || 'nao_informado');
      setVehicleId(restored.vehicleId || '');
      setMessage(restored.message || '');
      setAssignedTo(restored.assignedTo || '');
    }
  });

  const resetDraftFields = () => confirmDiscard(() => {
    setName(''); setPhone(''); setEmail(''); setOrigin('balcao');
    setChannel('nao_informado'); setVehicleId(''); setMessage(''); setAssignedTo('');
  });

  const create = async () => {
    if (lock.current) return;
    setError('');
    const found = findDuplicatePhone(leads, phone);
    if (found && !duplicate) { setDuplicate(found); return; }
    lock.current = true; setBusy(true);
    try {
      const vehicle = vehicles.find(item => String(item.id) === String(vehicleId)) || null;
      const lead = buildNewLead({
        name, phone, email, origin, channel, vehicleId: vehicle?.id ?? null,
        vehicleTitle: vehicle?.title || vehicle?.nome || '', message, assignedTo,
      });
      await storeSync.addLead(storeKey, lead);
      clearDraft();
      onSaved();
    } catch (failure) { setError(failure.message || 'Não foi possível registrar o contato.'); }
    finally { lock.current = false; setBusy(false); }
  };

  const merge = async () => {
    if (!duplicate) return;
    setBusy(true);
    try {
      await storeSync.updateLead(storeKey, duplicate.id, {
        history: appendHistory(duplicate, { kind: 'note', status: duplicate.status, note: `Novo contato do mesmo telefone: ${message || 'sem mensagem'}.`, author: 'Painel' }),
      });
      clearDraft();
      onSaved();
    } catch (failure) { setError(failure.message || 'Não foi possível mesclar o contato.'); }
    finally { setBusy(false); }
  };

  return <div role="dialog" aria-modal="true" aria-labelledby="new-contact-title" className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4">
    <div className={`${card} my-6 w-full max-w-2xl space-y-3 p-5`}>
      <div className="flex items-start justify-between gap-3 border-b border-[#e8d5a8] pb-3">
        <div>
          <h3 id="new-contact-title" className="text-lg font-black text-[#4a3218]">Novo contato / proposta</h3>
          <p className="text-xs text-[#7a5a2e]">Balcão, telefone, indicação ou Instagram. Campos com * são obrigatórios.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar novo contato" className={btnGhost}><X className="h-4 w-4" /></button>
      </div>
      <FormDraftBanner hasDraft={hasDraft} quotaWarning={quotaWarning} onDiscard={resetDraftFields} />
      {error && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
      {duplicate && <div role="group" aria-label="Telefone já cadastrado" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
        <p className="font-semibold">Telefone já cadastrado para {duplicate.name}.</p>
        <p>Mescle o novo atendimento no histórico existente ou abra o contato atual.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={merge} className={btn}>Mesclar no contato existente</button>
          <button type="button" onClick={() => onOpenExisting(duplicate)} className={btnGhost}>Abrir histórico do contato</button>
          <button type="button" onClick={() => setDuplicate(null)} className={btnGhost}>Voltar</button>
        </div>
      </div>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-[#7a5a2e]">Nome do cliente *<input value={name} onChange={event => setName(event.target.value)} maxLength={120} className={`${input} mt-1 w-full`} /></label>
        <label className="text-xs text-[#7a5a2e]">Telefone / WhatsApp *<input value={phone} onChange={event => setPhone(event.target.value)} inputMode="tel" placeholder="(11) 97654-3210" className={`${input} mt-1 w-full`} /></label>
        <label className="text-xs text-[#7a5a2e]">E-mail<input type="email" value={email} onChange={event => setEmail(event.target.value)} className={`${input} mt-1 w-full`} /></label>
        <label className="text-xs text-[#7a5a2e]">Origem de entrada
          <select className={`${input} mt-1 w-full`} value={origin} onChange={event => setOrigin(event.target.value)}>
            {ORIGIN_ENTRIES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="text-xs text-[#7a5a2e]">Canal / UTM
          <select className={`${input} mt-1 w-full`} value={channel} onChange={event => setChannel(event.target.value)}>
            {CHANNEL_FILTERS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="text-xs text-[#7a5a2e]">Veículo de interesse
          <select className={`${input} mt-1 w-full`} value={vehicleId} onChange={event => setVehicleId(event.target.value)}>
            <option value="">Sem veículo vinculado</option>
            {vehicles.map(item => <option key={item.id} value={item.id}>{item.title || item.nome}</option>)}
          </select>
        </label>
        <label className="text-xs text-[#7a5a2e]">Vendedor responsável
          <select className={`${input} mt-1 w-full`} value={assignedTo} onChange={event => setAssignedTo(event.target.value)}>
            <option value="">Não atribuído</option>
            {sellers.map(item => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
      </div>
      <label className="block text-xs text-[#7a5a2e]">Mensagem / interesse<textarea rows={2} maxLength={1000} value={message} onChange={event => setMessage(event.target.value)} className={`${input} mt-1 w-full`} /></label>
      <div className="flex justify-end gap-2 border-t border-[#e8d5a8] pt-3">
        <button type="button" onClick={onClose} className={btnGhost}>Cancelar</button>
        <button type="button" disabled={busy} onClick={create} className={btn}>{busy ? 'Salvando...' : 'Registrar contato'}</button>
      </div>
    </div>
  </div>;
}
