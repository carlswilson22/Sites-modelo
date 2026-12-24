import React, { useEffect, useMemo, useState } from 'react';
import { Clock, AlertTriangle, ArrowRight, X } from 'lucide-react';
import { storeSync } from '../services/storeSync';
import { analyticsAdapter } from '../services/analyticsAdapter.js';
import { readOlxHub } from '../services/olxHub.js';
import { readGoals, saveGoals } from '../utils/storeMetrics.js';
import { PortalModal } from '../components/common/PortalModal.jsx';
import {
  FUNNEL_STAGES, LOST_REASONS, ORIGIN_FILTERS, DEFAULT_GIRO_PARAMS,
  resolveFunnelPeriod, summarizeFunnel, slaMetrics, sellerRanking, staleAlerts,
  simulateDiscount, formatBrl, formatPct, formatMinutes, stageOf,
} from '../utils/salesFunnel.js';

const card = 'bg-white border border-[#e8d5a8] rounded-2xl';
const label = 'text-[11px] font-semibold uppercase tracking-wide text-[#8a6a3a]';
const btn = 'rounded-xl border border-[#c9a227] bg-[#7a4a12] px-3 py-2 text-xs font-semibold text-[#fff8ec] hover:bg-[#5f3a0e]';
const btnGhost = 'rounded-xl border border-[#e0cba0] bg-[#fffaf0] px-3 py-2 text-xs font-semibold text-[#7a4a12] hover:bg-[#f7edd8]';
const input = 'rounded-xl border border-[#e0cba0] bg-white px-3 py-2 text-sm text-[#4a3218]';
const PERIODS = [
  ['hoje', 'Hoje'], ['7d', 'Últimos 7 dias'], ['30d', 'Últimos 30 dias'], ['mes_atual', 'Mês atual'],
  ['mes_anterior', 'Mês anterior'], ['90d', '90 dias'], ['12m', '12 meses'], ['personalizado', 'Personalizado'],
];

function Kpi({ title, value, detail, tone = 'neutral', onClick }) {
  const toneClass = tone === 'good' ? 'text-[#7a4a12]' : tone === 'warn' ? 'text-[#8a6a3a]' : tone === 'bad' ? 'text-[#b3261e]' : 'text-[#4a3218]';
  return <button type="button" onClick={onClick} className={`${card} p-4 text-left ${onClick ? 'hover:border-[#c9a227]' : ''}`}>
    <p className={label}>{title}</p>
    <p className={`mt-1 text-2xl font-black ${toneClass}`}>{value}</p>
    <p className="mt-1 text-xs text-[#7a5a2e]">{detail}</p>
  </button>;
}

export function SalesFunnelView({ storeKey = 'autoelite', defaultVehicles = [], onNavigateTo }) {
  const [revision, setRevision] = useState(0);
  const [preset, setPreset] = useState('30d');
  const [custom, setCustom] = useState({ start: '', end: '' });
  const [origin, setOrigin] = useState('todos');
  const [seller, setSeller] = useState('todos');
  const [vehicleType, setVehicleType] = useState('todos');
  const [band, setBand] = useState('todos');
  const [drawer, setDrawer] = useState(null);
  const [rankingOpen, setRankingOpen] = useState(false);
  const [paramsOpen, setParamsOpen] = useState(false);
  const [params, setParams] = useState(DEFAULT_GIRO_PARAMS);
  const [staleGoalDays, setStaleGoalDays] = useState(() => Number(readGoals(storeKey).staleDays) || 60);
  const [simPct, setSimPct] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => storeSync.subscribe(storeKey, () => {
    setRevision(value => value + 1);
    setStaleGoalDays(Number(readGoals(storeKey).staleDays) || 60);
  }), [storeKey]);

  const leads = useMemo(() => { try { return storeSync.getLeads(storeKey) || []; } catch { return []; } }, [storeKey, revision]);
  const vehicles = useMemo(() => { try { return storeSync.getVehicles(storeKey, defaultVehicles) || []; } catch { return defaultVehicles; } }, [storeKey, defaultVehicles, revision]);
  const olxListings = useMemo(() => {
    try {
      const listings = readOlxHub(storeKey).listings;
      if (Array.isArray(listings)) return listings;
      if (listings && typeof listings === 'object') return Object.entries(listings).map(([vehicleId, item]) => ({ vehicleId, ...item }));
      return [];
    } catch { return []; }
  }, [storeKey, revision]);
  const metrics = useMemo(() => {
    try {
      const events = analyticsAdapter.getEvents(storeKey);
      const map = new Map();
      for (const event of events) {
        if (event.vehicle_id == null) continue;
        const item = map.get(String(event.vehicle_id)) || { id: String(event.vehicle_id), views: 0, whatsapp: 0 };
        if (event.type === 'vehicle_view') item.views++;
        if (event.type === 'whatsapp_click') item.whatsapp++;
        map.set(String(event.vehicle_id), item);
      }
      return { vehicles: [...map.values()] };
    } catch { return { vehicles: [] }; }
  }, [storeKey, revision]);

  const period = useMemo(() => resolveFunnelPeriod(preset, custom), [preset, custom]);
  const filtered = useMemo(() => summarizeFunnel(leads, { period, origin, seller, vehicleType, vehicles }), [leads, period, origin, seller, vehicleType, vehicles]);
  const sla = useMemo(() => slaMetrics(leads.filter(lead => {
    const at = Date.parse(lead.created_at || '');
    return Number.isFinite(at) && at >= period.start && at <= period.end;
  }), { slaTargetMinutes: params.slaTargetMinutes }), [leads, period, params.slaTargetMinutes]);
  const ranking = useMemo(() => sellerRanking(leads, { slaTargetMinutes: params.slaTargetMinutes }), [leads, params.slaTargetMinutes]);
  const alerts = useMemo(() => staleAlerts(vehicles, { params, olxListings, metrics, band, staleDays: staleGoalDays }), [vehicles, params, olxListings, metrics, band, staleGoalDays]);
  const sellers = useMemo(() => [...new Set(leads.map(lead => String(lead.assignedTo || 'Sem responsável')))], [leads]);

  const openInventoryItem = (searchHint = '') => {
    try {
      if (searchHint) globalThis.sessionStorage?.setItem(`inventory_focus_${storeKey}`, String(searchHint));
    } catch { /* opcional */ }
    if (onNavigateTo) onNavigateTo('inventory');
    else setNotice(`Acesse a aba Gestão de Estoque para gerenciar ${searchHint || 'os veículos afetados'}.`);
  };

  const drawerLeads = useMemo(() => {
    if (!drawer) return [];
    return leads.filter(lead => {
      const at = Date.parse(lead.created_at || '');
      if (!Number.isFinite(at) || at < period.start || at > period.end) return false;
      return drawer === 'perdido' ? stageOf(lead) === 'perdido' : stageOf(lead) === drawer;
    });
  }, [drawer, leads, period]);

  const applyPrice = item => {
    if (item.consigned) { setNotice('Consignado — exige autorização do dono. Gere a mensagem de alinhamento ao proprietário.'); return; }
    setNotice(`Novo preço de ${item.title}: ${formatBrl(item.simulation.newPrice)} (${formatPct(item.simulation.marginPct)} de margem). Confirme no estoque para aplicar.`);
  };

  return <section data-sales-funnel className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e8d5a8] pb-4">
      <div>
        <h1 className="text-2xl font-black text-[#4a3218]">Funil de Vendas &amp; Giro</h1>
        <p className="mt-1 text-sm text-[#7a5a2e]">Conversão dos contatos recebidos, SLA de primeira resposta e alertas de giro com diagnóstico cruzado.</p>
      </div>
      <button type="button" className={btn} onClick={() => setParamsOpen(value => !value)}>Parâmetros de Giro</button>
    </div>

    {notice && <p role="status" className="rounded-xl border border-[#e0cba0] bg-[#fffaf0] px-3 py-2 text-xs text-[#7a4a12]">{notice}</p>}

    {(alerts.aboveGoalTotal > 0 || alerts.missingEntryCount > 0) && (
      <div
        data-giro-top-alert
        role="region"
        aria-label="Alerta de giro de estoque"
        className="rounded-2xl border-2 border-[#b3261e] bg-white p-4 shadow-sm space-y-3"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-[#b3261e] mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <h2 className="text-sm font-extrabold text-[#b3261e]">
                {alerts.aboveGoalTotal > 0
                  ? `${alerts.aboveGoalTotal} veículo(s) ativo(s) acima da meta de giro (${alerts.staleDays} dias)`
                  : 'Pendência de data de entrada no estoque ativo'}
              </h2>
              <p className="text-xs text-[#4a3218]">
                Apenas veículos ativos em estoque entram neste alerta (vendidos, devolvidos e arquivados são desconsiderados).
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {alerts.missingEntryCount > 0 && (
              <span data-giro-missing-entry className="inline-flex items-center gap-1 rounded-full border border-[#b3261e] bg-[#fffaf0] px-2.5 py-1 text-[11px] font-bold text-[#b3261e]">
                {alerts.missingEntryCount} {alerts.missingEntryCount === 1 ? 'veículo sem data de entrada' : 'veículos sem data de entrada'}
              </span>
            )}
            <button type="button" onClick={() => openInventoryItem()} className={btn}>
              Abrir Gestão de Estoque
            </button>
          </div>
        </div>

        {alerts.aboveGoalRows.length > 0 && (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {alerts.aboveGoalRows.slice(0, 6).map(item => (
              <li key={item.id} className="flex items-center justify-between gap-2 rounded-xl border border-[#e8d5a8] bg-[#fffaf0] px-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-[#4a3218] truncate">{item.title}</p>
                  <p className="text-[11px] text-[#7a5a2e] truncate">
                    {item.plate || item.internalCode || `ID ${item.id}`} · {item.ownershipLabel} · <strong className="text-[#b3261e]">{item.days} dias</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openInventoryItem(item.plate || item.title)}
                  className="shrink-0 rounded-lg border border-[#d8bd85] bg-white px-2 py-1 text-[11px] font-semibold text-[#7a4a12] hover:bg-[#fdf3df]"
                >
                  Abrir
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    )}

    {paramsOpen && <div className={`${card} space-y-3 p-4`} data-giro-params>
      <p className={label}>Limites de giro e SLA</p>
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="text-xs text-[#7a5a2e]">Meta de giro da loja (dias)
          <input
            type="number"
            min="1"
            max="365"
            className={`${input} mt-1 w-full`}
            value={staleGoalDays}
            onChange={event => {
              const val = Math.max(1, Number(event.target.value) || 60);
              setStaleGoalDays(val);
              saveGoals(storeKey, { staleDays: val });
            }}
          />
        </label>
        {[['slaTargetMinutes', 'Meta de SLA (min)'], ['reviewStepDays', 'Passo de revisão (dias)'], ['reviewMinPct', 'Revisão mínima (%)'], ['reviewMaxPct', 'Revisão máxima (%)'], ['capitalRateMonthlyPct', 'Capital mensal (%)'], ['commissionRatePct', 'Comissão (%)'], ['costRatio', 'Custo sobre preço (0-1)'], ['minMarginPct', 'Margem mínima (%)']].map(([key, text]) => <label key={key} className="text-xs text-[#7a5a2e]">{text}
          <input type="number" step="0.1" className={`${input} mt-1 w-full`} value={params[key]} onChange={event => setParams(current => ({ ...current, [key]: Number(event.target.value) }))} />
        </label>)}
      </div>
      <p className="text-xs text-[#8a6a3a]">Faixas por categoria: Popular {params.byCategory.popular.attention}/{params.byCategory.popular.critical}/{params.byCategory.popular.severe} · Médio {params.byCategory.medio.attention}/{params.byCategory.medio.critical}/{params.byCategory.medio.severe} · SUV {params.byCategory.suv.attention}/{params.byCategory.suv.critical}/{params.byCategory.suv.severe} · Premium {params.byCategory.premium.attention}/{params.byCategory.premium.critical}/{params.byCategory.premium.severe} dias.</p>
      <p className="text-xs text-[#8a6a3a]">Sugestão progressiva de {params.reviewMinPct}% a {params.reviewMaxPct}% a cada {params.reviewStepDays} dias sem contato qualificado. Valide sempre no Precificador de Mercado antes de aplicar.</p>
    </div>}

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
      <label className="text-xs text-[#7a5a2e]">Origem / Canal
        <select className={`${input} mt-1 block`} value={origin} onChange={event => setOrigin(event.target.value)}>
          {ORIGIN_FILTERS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <label className="text-xs text-[#7a5a2e]">Vendedor
        <select className={`${input} mt-1 block`} value={seller} onChange={event => setSeller(event.target.value)}>
          <option value="todos">Todos</option>
          {sellers.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      <label className="text-xs text-[#7a5a2e]">Tipo de veículo
        <select className={`${input} mt-1 block`} value={vehicleType} onChange={event => setVehicleType(event.target.value)}>
          <option value="todos">Todos</option><option value="proprio">Próprio</option><option value="consignado">Consignado</option>
        </select>
      </label>
    </div>

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi title="Tempo médio de 1ª resposta" value={formatMinutes(sla.averageMinutes)} detail={`Mediana ${formatMinutes(sla.medianMinutes)}`} tone={sla.tone} />
      <Kpi title="Meta de SLA" value={formatMinutes(sla.targetMinutes)} detail={sla.measured ? (sla.tone === 'good' ? 'Dentro da meta' : sla.tone === 'warn' ? 'Atenção' : 'Fora da meta') : 'Ainda não medido'} tone={sla.tone} />
      <Kpi title="Contatos sem 1ª resposta" value={String(sla.unanswered)} detail="Clique para abrir a fila atrasada" tone={sla.unanswered ? 'warn' : 'good'} onClick={() => setDrawer('novo')} />
      <Kpi title="Taxa de conversão geral" value={formatPct(sla.conversion)} detail={`${sla.won} ganhos de ${sla.received} recebidos`} tone="neutral" />
    </div>

    {!sla.measured && <div className={`${card} flex flex-wrap items-center gap-2 p-3 text-xs text-[#7a5a2e]`}>
      <Clock className="h-4 w-4 text-[#c9a227]" />
      <span>Ainda não medido. O cálculo roda automaticamente quando o sistema registrar <code>data_recebimento</code> e <code>data_primeira_resposta</code> (Central OLX, WhatsApp rastreado ou registro manual no contato).</span>
    </div>}

    <div className={`${card} p-4`}>
      <button type="button" className="flex w-full items-center justify-between text-left" onClick={() => setRankingOpen(value => !value)}>
        <span className={label}>Mini-ranking por vendedor</span>
        <span className="text-xs text-[#7a4a12]">{rankingOpen ? 'Recolher' : 'Expandir'}</span>
      </button>
      {rankingOpen && <table className="mt-3 w-full text-left text-xs">
        <thead><tr className="bg-[#faf3e3] text-[#8a6a3a]"><th className="p-2">Atendente</th><th className="p-2">Atendidos</th><th className="p-2">Ganhos</th><th className="p-2">Conversão</th><th className="p-2">1ª resposta</th></tr></thead>
        <tbody>{ranking.map(item => <tr key={item.name} className="border-t border-[#f0e2c4] text-[#4a3218]"><td className="p-2">{item.name}</td><td className="p-2">{item.received}</td><td className="p-2">{item.won}</td><td className="p-2">{formatPct(item.conversion)}</td><td className={`p-2 ${item.tone === 'good' ? 'text-[#7a4a12] font-semibold' : item.tone === 'warn' ? 'text-[#b3261e] font-semibold' : ''}`}>{formatMinutes(item.averageMinutes)}</td></tr>)}</tbody>
      </table>}
    </div>

    <div className={`${card} p-4`} data-funnel-stages>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={label}>Etapas de conversão comercial</p>
        <p className="text-xs text-[#7a5a2e]">{filtered.total} contatos recebidos · gargalo: {filtered.bottleneck ? FUNNEL_STAGES.find(stage => stage.id === filtered.bottleneck)?.label : '—'}</p>
      </div>
      {filtered.total === 0 ? <p className="mt-3 text-xs text-[#7a5a2e]">Ainda não há contatos no período selecionado.</p> : <div className="mt-3 space-y-3">
        {filtered.stages.map(stage => <button key={stage.id} type="button" onClick={() => setDrawer(stage.id)} className="block w-full text-left">
          <div className="flex flex-wrap justify-between gap-2 text-xs font-semibold text-[#4a3218]">
            <span>{stage.label}{filtered.bottleneck === stage.id ? <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] text-amber-800">maior queda</span> : null}</span>
            <span className="tabular-nums">{stage.count} · {formatPct(stage.share)} do total · {formatPct(stage.pass)} da etapa anterior</span>
          </div>
          <div className="mt-1 h-3 w-full overflow-hidden rounded-full bg-[#f3ead6]">
            <div className="h-3 rounded-full bg-[#7a4a12] transition-all" style={{ width: `${Math.max(2, stage.share ?? 0)}%` }} />
          </div>
        </button>)}
      </div>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-[#e8d5a8] bg-[#fffaf0] p-3">
          <button type="button" className="w-full text-left" onClick={() => setDrawer('perdido')}>
            <p className={label}>Perdidos / Arquivados</p>
            <p className="text-lg font-black text-[#4a3218]">{filtered.lost.count} · {formatPct(filtered.lost.share)}</p>
          </button>
          <ul className="mt-2 space-y-1 text-[11px] text-[#7a5a2e]">{filtered.lost.byReason.filter(item => item.count).map(item => <li key={item.id} className="flex justify-between"><span>{item.label}</span><span>{item.count} · {formatPct(item.share)}</span></li>)}</ul>
        </div>
        <div className="rounded-xl border border-[#e8d5a8] bg-[#fffaf0] p-3">
          <p className={label}>Ações paralelas de compra</p>
          <p className="mt-1 text-xs text-[#4a3218]">Simulações de financiamento: <strong>{filtered.parallel.financing.count}</strong> ({formatPct(filtered.parallel.financing.share)})</p>
          <p className="text-xs text-[#4a3218]">Avaliações de troca: <strong>{filtered.parallel.trade.count}</strong> ({formatPct(filtered.parallel.trade.share)})</p>
          <p className="mt-1 text-[11px] text-[#8a6a3a]">Não bloqueiam o funil linear.</p>
        </div>
      </div>
      <p className="mt-3 text-[11px] text-[#8a6a3a]">Reconciliação: {filtered.closed} venda(s) originada(s) de contato no funil. Vendas diretas/balcão sem lead prévio aparecem apenas na DRE &amp; Comissionamento.</p>
    </div>

    <div className={`${card} p-4`} data-giro-alerts>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[#7a4a12]"><AlertTriangle className="h-5 w-5" /><p className={label}>Alertas de giro</p></div>
        <div className="flex flex-wrap gap-1">
          {[['todos', 'Todos em alerta'], ['atencao', 'Atenção'], ['critico', 'Crítico'], ['severo', 'Muito crítico']].map(([id, text]) => <button key={id} type="button" onClick={() => setBand(id)} className={band === id ? btn : btnGhost}>{text}</button>)}
        </div>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-3 text-xs text-[#4a3218]">
        <p>Carros acima da meta: <strong>{alerts.total}</strong></p>
        <p>Capital imobilizado: <strong>{formatBrl(alerts.capital)}</strong></p>
        <p>Custo mensal estimado: <strong>{formatBrl(alerts.monthly)}</strong></p>
      </div>
      <label className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#7a5a2e]">Simular desconto (%)
        <input type="number" step="0.5" min="0" max="100" className={`${input} w-24`} value={simPct} placeholder="sugerido" onChange={event => setSimPct(event.target.value)} aria-label="Simular desconto" />
        <span className="text-[11px] text-[#8a6a3a]">vazio usa a sugestão progressiva da loja</span>
      </label>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {alerts.rows.length ? alerts.rows.map(item => {
          const sim = simPct === '' ? item.simulation : simulateDiscount(item.price, Number(simPct), { costRatio: params.costRatio, commissionRatePct: params.commissionRatePct, days: item.days, capitalRateMonthlyPct: params.capitalRateMonthlyPct, minMarginPct: params.minMarginPct });
          return <div key={item.id} className="space-y-2 rounded-xl border border-[#e8d5a8] bg-[#fffaf0] p-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-[#4a3218]">{item.title}</p>
              <p className="text-[11px] text-[#8a6a3a]">{item.year} · {item.plate || item.id} · {item.consigned ? 'Consignado' : 'Próprio'} · {item.days} dias</p>
            </div>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">{item.band}</span>
          </div>
          <div className="flex flex-wrap gap-1 text-[10px]">
            <span className={`rounded-full border px-2 py-0.5 font-semibold ${item.published ? 'border-[#d8bd85] bg-[#fffaf0] text-[#7a4a12]' : 'border-[#b3261e] bg-white text-[#b3261e]'}`}>{item.published ? 'Publicado na OLX' : 'Não publicado na OLX'}</span>
            <span className="rounded-full bg-[#f3ead6] px-2 py-0.5 text-[#7a5a2e]">{item.views} views · {item.contacts} contatos</span>
            <span className="rounded-full bg-[#f3ead6] px-2 py-0.5 text-[#7a5a2e]">Custo/dia {formatBrl(item.costPerDay)} (estimado)</span>
          </div>
          <p className={`text-[11px] font-semibold ${item.priority.tone === 'warn' ? 'text-amber-800' : 'text-[#7a5a2e]'}`}>{item.priority.label}</p>
          <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums text-[#4a3218]">
            <span className="line-through">{formatBrl(sim.currentPrice)}</span>
            <ArrowRight className="h-3 w-3 text-[#c9a227]" />
            <span className="font-bold text-[#7a4a12]">{formatBrl(sim.newPrice)}</span>
            <span className="text-[#8a6a3a]">-{formatPct(sim.discountPct)} / -{formatBrl(sim.discountValue)}</span>
          </div>
          <p className={`text-[11px] ${sim.belowFloor || sim.negative ? 'text-[#b3261e] font-semibold' : 'text-[#7a5a2e]'}`}>Margem após desconto: {formatBrl(sim.margin)} ({formatPct(sim.marginPct)}) · comissão {formatBrl(sim.commission)}</p>
          {item.consigned && <p className="rounded-lg bg-amber-100 px-2 py-1 text-[10px] font-semibold text-amber-900">Consignado — exige autorização do dono</p>}
          <div className="flex flex-wrap gap-1">
            <button type="button" className={btnGhost} onClick={() => openInventoryItem(item.plate || item.title)}>Abrir no Estoque</button>
            <button type="button" className={btnGhost} onClick={() => onNavigateTo ? onNavigateTo('olx') : setNotice(`Publicar ${item.title} na Central OLX.`)}>Central OLX</button>
            <button type="button" className={btnGhost} onClick={() => onNavigateTo ? onNavigateTo('fipe') : setNotice(`Abrir ${item.title} no Precificador.`)}>Precificador</button>
            <button type="button" disabled={!item.canApplyPrice} onClick={() => applyPrice({ ...item, simulation: sim })} className={`${btn} ${item.canApplyPrice ? '' : 'cursor-not-allowed opacity-50'}`}>{item.canApplyPrice ? 'Aplicar novo preço' : 'Aguardando autorização'}</button>
          </div>
        </div>; }) : <p className="text-xs text-[#7a5a2e]">Nenhum veículo na faixa selecionada.</p>}
      </div>
    </div>

    <PortalModal open={Boolean(drawer)} onClose={() => setDrawer(null)} ariaLabel="Contatos da etapa" maxWidthClass="max-w-2xl">
      <div className={`${card} max-h-[80vh] w-full overflow-y-auto p-4`} data-funnel-drawer>
        <div className="flex items-center justify-between">
          <p className={label}>{drawer === 'perdido' ? 'Perdidos / Arquivados' : FUNNEL_STAGES.find(stage => stage.id === drawer)?.label} · {drawerLeads.length}</p>
          <button type="button" aria-label="Fechar" onClick={() => setDrawer(null)} className={btnGhost}><X className="h-4 w-4" /></button>
        </div>
        <ul className="mt-3 space-y-2 text-xs text-[#4a3218]">
          {drawerLeads.length ? drawerLeads.map(lead => <li key={lead.id} className="rounded-xl border border-[#e8d5a8] bg-[#fffaf0] p-2">
            <p className="font-semibold">{lead.name || lead.nome || 'Contato'}</p>
            <p className="text-[11px] text-[#8a6a3a]">{lead.vehicleName || lead.vehicle_name || '—'} · {lead.assignedTo || 'Sem responsável'} · {lead.phone || ''}</p>
          </li>) : <li className="text-[#7a5a2e]">Nenhum contato nesta etapa.</li>}
        </ul>
      </div>
    </PortalModal>
  </section>;
}
