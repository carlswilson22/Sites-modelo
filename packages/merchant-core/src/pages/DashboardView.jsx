/**
 * packages/merchant-core/src/pages/DashboardView.jsx
 * Painel de Controle — indicadores gerais da loja.
 * Fonte única: storeMetricsService (mesmos registros de Estoque, DRE, Financeiro,
 * Contatos, Funil, Agenda, Central OLX e Métricas do site).
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2, Clock, MessageSquare, AlertTriangle, ArrowRight, Sparkles, PhoneCall,
  Wallet, Settings2, Download, Target, X, TrendingUp,
} from 'lucide-react';
import { TierGate } from '../components/common/TierGate';
import { storeSync } from '../services/storeSync';
import { financeRepository } from '../services/financeRepository';
import { apiClient } from '../services/apiClient';
import { useTier } from '../context/TierContext';
import { useAuth } from '../context/AuthContext';
import { isRemote } from '../services/remote';
import { whatsappHref, formatElapsed, formatPhoneBR } from '../utils/leadsCrm';
import {
  buildStoreMetrics, DASHBOARD_PERIODS, CHART_METRICS, readGoals, saveGoals,
  periodLabelFor, brl, num, pct, formatVariation, dashboardCsv, originLabel,
} from '../utils/storeMetrics';
import { PortalModal } from '../components/common/PortalModal';
import { buildDashboardPdfBlob } from '../utils/pdfReport';
import { buildExportFilename, resolveStoreDisplayName, storeDateBr } from '../utils/exportNaming';
import { getStoreCapabilities } from '../utils/storeCapabilities';
import { downloadBlob } from '../utils/storyArt';

const EMPTY = [];
const card = 'rounded-2xl border border-[#e8d5a8] bg-white';
const ghost = 'inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#e0cba0] bg-[#fffaf0] px-3 text-xs font-semibold text-[#7a4a12] hover:bg-[#f7edd8]';
const primary = 'inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#7a4a12] px-3 text-xs font-semibold text-white hover:bg-[#5f3a0e]';
const label = 'text-[11px] font-semibold uppercase tracking-wider text-[#8a6a3a]';
const muted = 'text-xs text-[#7a5a2e]';

const variationTone = value => (value === null || !Number.isFinite(value) ? 'text-[#8a6a3a]' : value < 0 ? 'text-[#b3261e]' : 'text-[#4a3413]');

function Kpi({ title, value, hint, variation, tone = 'neutral', onClick, badge }) {
  const tones = {
    neutral: 'text-[#4a3413]',
    rose: 'text-[#b3261e]',
  };
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`${card} p-4 text-left ${onClick ? 'transition-colors hover:bg-[#fffaf0]' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className={label}>{title}</span>
        {badge ? <span className="rounded-full border border-[#e0cba0] bg-[#fdf3df] px-2 py-0.5 text-[10px] font-semibold text-[#7a4a12]">{badge}</span> : null}
      </div>
      <div className={`mt-1 text-2xl font-black tabular-nums ${tones[tone]}`}>{value}</div>
      <div className="mt-1 flex items-center justify-between gap-2">
        {hint ? <span className={muted}>{hint}</span> : <span />}
        {variation !== undefined ? <span className={`text-xs font-bold tabular-nums ${variationTone(variation)}`}>{formatVariation(variation)}</span> : null}
      </div>
    </Tag>
  );
}

function AlertRow({ icon: Icon, text, count, onClick }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#f0dcc0] bg-[#fffaf0] px-3 py-2 text-left hover:bg-[#fdf3df]">
      <span className="flex items-center gap-2 text-sm text-[#4a3413]">
        <Icon className="h-4 w-4 text-[#b3261e]" />
        {text}
      </span>
      <span className="rounded-full bg-[#b3261e] px-2 py-0.5 text-xs font-bold tabular-nums" style={{ color: '#ffffff' }}>{count}</span>
    </button>
  );
}

export function DashboardView({ onNavigateTo, storeKey = 'autoelite', defaultVehicles = EMPTY, dealership = {} }) {
  const { tier } = useTier();
  const { hasRole, user } = useAuth();
  const canSeeDreNet = tier >= 3 && hasRole(['proprietario']);
  const canSeeGross = canSeeDreNet || (tier >= 2 && hasRole(['gerente']));
  const storeName = resolveStoreDisplayName(dealership, storeKey);
  const storeCaps = getStoreCapabilities(storeKey);
  const [raw, setRaw] = useState({ vehicles: [], leads: [], expenses: [], consignments: [], reminders: [] });
  const [syncKey, setSyncKey] = useState(0);
  const [periodId, setPeriodId] = useState('mes');
  const [custom, setCustom] = useState({ start: '', end: '' });
  const [chartMetric, setChartMetric] = useState('qtd');
  const [contactTab, setContactTab] = useState('novos');
  const [goals, setGoals] = useState(() => readGoals(storeKey));
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFeedback, setExportFeedback] = useState('');

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const vehicles = storeSync.getVehicles(storeKey, defaultVehicles);
        const leads = storeSync.getLeads(storeKey);
        const expenses = financeRepository.list(storeKey, 'vehicle');
        const reminders = storeSync.getRecords(storeKey, 'reminders');
        const consignments = await apiClient.getConsignments(storeKey, vehicles);
        if (alive) setRaw({ vehicles, leads, expenses, consignments: Array.isArray(consignments) ? consignments : [], reminders });
      } catch (error) {
        console.error('Erro ao carregar dados do painel:', error);
      }
    }
    load();
    const unsub = storeSync.subscribe(storeKey, () => setSyncKey(key => key + 1));
    return () => { alive = false; unsub?.(); };
  }, [storeKey, syncKey, defaultVehicles]);

  const effectiveChartMetric = !canSeeGross && chartMetric === 'margem' ? 'qtd' : chartMetric;
  const visibleChartMetrics = useMemo(
    () => CHART_METRICS.filter(item => item.id !== 'margem' || canSeeGross),
    [canSeeGross]
  );

  const summary = useMemo(() => {
    const base = {
      storeKey, vehicles: raw.vehicles, leads: raw.leads, expenses: raw.expenses,
      consignments: raw.consignments, reminders: raw.reminders, chartMetric: effectiveChartMetric, demo: !isRemote,
    };
    try {
      return buildStoreMetrics({ ...base, periodId, custom });
    } catch {
      return buildStoreMetrics({ ...base, periodId: 'mes' });
    }
  }, [raw, storeKey, periodId, custom, effectiveChartMetric]);

  const { period, stock, leads: leadStats, sales, dre, site, alerts } = summary;
  const ticket = sales.current.length ? sales.revenue / sales.current.length : 0;
  const metricKey = effectiveChartMetric === 'qtd' ? 'count' : effectiveChartMetric === 'receita' ? 'revenue' : 'margin';
  const peak = Math.max(1, ...summary.buckets.map(bucket => Number(bucket[metricKey]) || 0));
  const novos = leadStats.awaiting;
  const emAtendimento = raw.leads.filter(lead => String(lead.status || '') === 'em_atendimento');
  const contacts = contactTab === 'novos' ? novos : emAtendimento;
  const go = view => () => onNavigateTo?.(view);

  const exportCsv = () => {
    const content = dashboardCsv(summary, { dealership, storeKey, tier, canSeeMargin: canSeeDreNet, canSeeGross });
    const filename = buildExportFilename({
      dealership,
      storeKey,
      docType: 'painel-resumo',
      periodLabel: period.id,
      ext: 'csv'
    });
    downloadBlob(new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8;' }), filename);
    setExportOpen(false);
    setExportFeedback(`Planilha estruturada (${filename}) gerada.`);
  };

  const exportPdf = () => {
    const blob = buildDashboardPdfBlob({
      summary,
      storeName,
      themeVariant: storeCaps.variant,
      tier,
      canSeeMargin: canSeeDreNet,
      canSeeGross,
      actorName: user?.name || user?.email || 'Equipe',
      chartMetric: effectiveChartMetric
    });
    const filename = buildExportFilename({
      dealership,
      storeKey,
      docType: 'painel-executivo',
      periodLabel: period.id,
      ext: 'pdf'
    });
    downloadBlob(blob, filename);
    setExportOpen(false);
    setExportFeedback(`Relatório executivo em PDF (${filename}) gerado.`);
  };

  return (
    <div className="space-y-6 bg-[#fdf6e7] p-1 text-[#4a3413]">
      <div className="flex flex-col gap-3 border-b border-[#e8d5a8] pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-[#4a3413] sm:text-2xl">Painel de Controle</h1>
          <p className={muted}>{storeName} · Indicadores gerais · {period.label} · posição de {storeDateBr(new Date())}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 rounded-xl border border-[#e0cba0] bg-[#fffaf0] p-1" role="group" aria-label="Período do painel">
            {DASHBOARD_PERIODS.map(item => (
              <button
                key={item.id}
                type="button"
                aria-pressed={periodId === item.id}
                onClick={() => {
                  if (item.id === 'personalizado' && (!custom.start || !custom.end)) {
                    const iso = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
                    const today = new Date();
                    setCustom({ start: iso(new Date(today.getTime() - 29 * 86400000)), end: iso(today) });
                  }
                  setPeriodId(item.id);
                }}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${periodId === item.id ? 'bg-[#7a4a12] text-white' : 'text-[#7a4a12] hover:bg-[#f7edd8]'}`}
              >
                {item.label}
              </button>
            ))}
          </div>
          {periodId === 'personalizado' && (
            <div className="flex items-center gap-1">
              <input type="date" aria-label="Data inicial" value={custom.start} onChange={event => setCustom(prev => ({ ...prev, start: event.target.value }))} className="rounded-lg border border-[#e0cba0] bg-white px-2 py-1.5 text-xs" />
              <span className={muted}>a</span>
              <input type="date" aria-label="Data final" value={custom.end} onChange={event => setCustom(prev => ({ ...prev, end: event.target.value }))} className="rounded-lg border border-[#e0cba0] bg-white px-2 py-1.5 text-xs" />
            </div>
          )}
          <button type="button" className={ghost} onClick={() => setGoalsOpen(true)}><Settings2 className="h-3.5 w-3.5" />Configurar metas</button>
          <div className="relative">
            <button type="button" className={primary} onClick={() => setExportOpen(open => !open)}><Download className="h-3.5 w-3.5" />Exportar resumo</button>
            {exportOpen && (
              <div className="absolute right-0 z-20 mt-1 w-52 rounded-xl border border-[#e8d5a8] bg-white p-1 shadow-lg">
                <button type="button" onClick={exportCsv} className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#7a4a12] hover:bg-[#f7edd8]">Planilha estruturada (CSV)</button>
                <button type="button" onClick={exportPdf} className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#7a4a12] hover:bg-[#f7edd8]">Relatório Executivo (PDF)</button>
              </div>
            )}
          </div>
        </div>
      </div>

      {exportFeedback && (
        <p role="status" className="rounded-xl border border-[#e0cba0] bg-[#fffaf0] px-3 py-2 text-xs font-semibold text-[#4a3413] flex items-center justify-between gap-2">
          <span>{exportFeedback}</span>
          <button type="button" onClick={() => setExportFeedback('')} className="underline">Fechar</button>
        </p>
      )}

      {(!isRemote || dre.estimated) && (
        <div className="rounded-xl border border-[#e8c98a] bg-[#fdf3df] px-3 py-2 text-xs text-[#7a4a12]">
          <strong className="font-bold">Dados de demonstração{ dre.estimated ? ' e custos estimados' : '' }.</strong>{' '}
          {dre.estimated ? 'Há venda sem custo real lançado: a margem usa apenas o que foi registrado. ' : ''}
          Os números não representam faturamento real.
        </div>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#4a3413]">Pulso da loja</h2>
          <span className={muted}>{periodLabelFor(period, 'Fluxo')} · posição atual separada</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <Kpi title={periodLabelFor(period, 'Vendas')} value={num(sales.current.length)} hint="unidades fechadas" variation={sales.countVariation} tone="neutral" onClick={go('funnel')} />
          <Kpi title={periodLabelFor(period, 'Faturamento')} value={brl(sales.revenue)} hint="valor vendido" variation={sales.variation} tone="neutral" onClick={go('financial_full')} />
          {canSeeDreNet ? (
            <Kpi title="Margem / Resultado DRE" value={brl(dre.netResult)} hint={`bruta ${brl(dre.gross)} · ${pct(dre.grossPct)}`} tone="neutral" onClick={go('financial_full')} />
          ) : canSeeGross ? (
            <Kpi title="Margem bruta" value={brl(dre.gross)} hint={`${pct(dre.grossPct)} sobre vendas`} tone="neutral" onClick={go('financial')} />
          ) : null}
          <Kpi title="Contatos novos / SLA vencido" value={`${num(leadStats.novo)} / ${num(alerts.sla)}`} hint={`meta ${summary.sla.targetMinutes} min`} tone="rose" onClick={go('leads')} />
          <Kpi title="Carros em estoque" value={num(stock.total)} hint={`${stock.own} próprios · ${stock.consigned} consignados${stock.partner ? ` · ${stock.partner} parceiros` : ''}`} tone="neutral" badge="Posição atual" onClick={go('inventory')} />
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-[#7a5a2e]">
          <span>Tempo médio em estoque: <strong className="text-[#4a3413]">{stock.averageDays} dias</strong></span>
          <span>Parados &gt; {summary.goals.staleDays} dias: <strong className="text-[#4a3413]">{stock.stale}</strong></span>
          {stock.missingEntry > 0 && <span className="rounded-full border border-[#e0cba0] bg-[#fdf3df] px-2 py-0.5 font-semibold text-[#7a4a12]">{stock.missingEntry} veículos sem data de entrada</span>}
        </div>
      </section>

      <section className={`${card} p-4`}>
        <div className="mb-3 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-[#b3261e]" />
          <h2 className="text-sm font-bold text-[#4a3413]">Atenção hoje</h2>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {alerts.sla > 0 && <AlertRow icon={Clock} text="SLA de 1ª resposta vencido" count={alerts.sla} onClick={go('leads')} />}
          {alerts.visitsToday > 0 && <AlertRow icon={CheckCircle2} text="Visitas e test-drives hoje" count={alerts.visitsToday} onClick={go('agenda')} />}
          {alerts.olx > 0 && <AlertRow icon={MessageSquare} text="Anúncios não publicados ou desatualizados na OLX" count={alerts.olx} onClick={go('olx')} />}
          {alerts.missingCost > 0 && <AlertRow icon={Wallet} text="Veículos sem custo de aquisição" count={alerts.missingCost} onClick={go('financial')} />}
          {alerts.consignmentDue > 0 && <AlertRow icon={Clock} text="Consignações vencendo em até 5 dias" count={alerts.consignmentDue} onClick={go('consignments')} />}
          {alerts.sla + alerts.visitsToday + alerts.olx + alerts.missingCost + alerts.consignmentDue === 0 && (
            <p className={muted}>Nenhuma pendência crítica agora.</p>
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-bold text-[#4a3413]">Vendas e resultados</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi title="Ticket médio" value={brl(ticket)} hint={periodLabelFor(period, 'no período')} tone="neutral" />
          {canSeeGross && (
            <Kpi title="Capital imobilizado" value={brl(stock.ownCost)} hint="custo real do estoque próprio" tone="neutral" badge="Posição atual" />
          )}
          <Kpi title="Valor anunciado" value={brl(stock.retail)} hint={`próprio ${brl(stock.ownRetail)} · consignado ${brl(stock.consignedGmv)}${stock.partnerGmv ? ` · parceiro ${brl(stock.partnerGmv)}` : ''}`} tone="neutral" badge="Posição atual" />
          <div className={`${card} p-4`}>
            <span className={label}>Aging do pátio</span>
            <div className="mt-2 grid grid-cols-4 gap-1 text-center">
              {stock.aging.map(item => (
                <div key={item.label} className="rounded-lg border border-[#f0dcc0] bg-[#fffaf0] py-1">
                  <div className="text-[10px] text-[#8a6a3a]">{item.label}</div>
                  <div className="text-sm font-bold tabular-nums text-[#4a3413]">{item.count}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div className={`${card} p-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#4a3413]">Evolução de vendas</h3>
                <p className={muted}>{periodLabelFor(period, 'Vendas')} por {period.id === 'hoje' ? 'faixa de hora' : period.id === 'semana' ? 'dia' : period.id === 'mes' ? 'semana' : 'mês'}</p>
              </div>
              <div className="flex gap-1 rounded-lg border border-[#e0cba0] bg-[#fffaf0] p-1">
                {visibleChartMetrics.map(item => (
                  <button key={item.id} type="button" aria-pressed={effectiveChartMetric === item.id} onClick={() => setChartMetric(item.id)} className={`rounded px-2 py-1 text-[11px] font-semibold ${effectiveChartMetric === item.id ? 'bg-[#7a4a12] text-white' : 'text-[#7a4a12] hover:bg-[#f7edd8]'}`}>{item.label}</button>
                ))}
              </div>
            </div>
            <div data-sales-evolution-chart className="mt-4 flex items-end gap-2" role="img" aria-label={`Evolução de vendas: ${summary.buckets.map(bucket => `${bucket.label} ${bucket.count}`).join(', ')}`}>
              {summary.buckets.map(bucket => {
                const value = Number(bucket[metricKey]) || 0;
                const barHeightPx = value <= 0 ? 0 : Math.max(8, Math.round((value / peak) * 96));
                const vehiclesTooltip = Array.isArray(bucket.sales) && bucket.sales.length
                  ? ` — ${bucket.sales.map(s => s.model).join(', ')}`
                  : '';
                return (
                  <div key={`${bucket.label}-${bucket.start}`} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1">
                    <span className="text-[10px] font-semibold tabular-nums text-[#4a3413]">
                      {effectiveChartMetric === 'qtd' ? value : value ? brl(value) : '0'}
                    </span>
                    <div className="flex h-24 w-full items-end justify-center border-b border-[#e8d5a8]">
                      <div
                        data-chart-bar
                        className="w-full max-w-[44px] rounded-t transition-all"
                        style={{
                          height: `${barHeightPx}px`,
                          backgroundColor: barHeightPx > 0 ? storeCaps.chartAltColor : 'transparent'
                        }}
                        title={`${bucket.label}: ${bucket.count} venda(s) · ${brl(bucket.revenue)}${canSeeGross ? ` · margem ${brl(bucket.margin)}` : ''}${vehiclesTooltip}`}
                      />
                    </div>
                    <span className="text-center text-[10px] text-[#8a6a3a]">{bucket.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className={`${card} p-4`}>
            <h3 className="text-sm font-bold text-[#4a3413]">Últimas vendas</h3>
            <p className={muted}>{periodLabelFor(period, 'Vendas')}</p>
            {sales.current.length === 0 ? (
              <p className={`${muted} py-6`}>Nenhuma venda registrada neste período.</p>
            ) : (
              <ul className="mt-2 divide-y divide-[#f0dcc0]">
                {[...sales.current].sort((a, b) => b.soldAt - a.soldAt).slice(0, 6).map(sale => (
                  <li key={sale.id} className="flex items-center justify-between gap-3 py-2">
                    <button type="button" onClick={go('inventory')} className="min-w-0 text-left">
                      <span className="block truncate text-sm font-semibold text-[#4a3413]">{sale.model}</span>
                      <span className="text-[11px] text-[#8a6a3a]">
                        {new Date(sale.soldAt).toLocaleDateString('pt-BR')} · {formatElapsed(Math.max(0, Math.round((Date.now() - sale.soldAt) / 60000)))} · {sale.seller || 'sem vendedor'} · {sale.consigned ? 'Consignado' : 'Próprio'}
                      </span>
                    </button>
                    <div className="text-right">
                      <div className="text-sm font-bold tabular-nums text-[#4a3413]">{brl(sale.value)}</div>
                      {canSeeGross && (
                        <div className="text-[11px] tabular-nums text-[#8a6a3a]">margem {sale.margin === null ? '—' : brl(sale.margin)}</div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {summary.team.length > 0 && (
          <div className={`${card} p-4`}>
            <h3 className="text-sm font-bold text-[#4a3413]">Ranking da equipe</h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase tracking-wider text-[#8a6a3a]">
                  <tr><th className="py-1">Vendedor</th><th className="py-1">Ganhos</th><th className="py-1">Contatos</th><th className="py-1">Conversão</th><th className="py-1">SLA médio</th></tr>
                </thead>
                <tbody className="divide-y divide-[#f0dcc0]">
                  {summary.team.slice(0, 5).map(member => (
                    <tr key={member.seller}>
                      <td className="py-1.5 font-semibold text-[#4a3413]">{member.seller}</td>
                      <td className="py-1.5 tabular-nums">{member.won}</td>
                      <td className="py-1.5 tabular-nums">{member.received}</td>
                      <td className="py-1.5 tabular-nums">{member.conversion === null ? '—' : pct(member.conversion)}</td>
                      <td className="py-1.5 tabular-nums">{member.slaMinutes === null ? '—' : `${member.slaMinutes} min`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <section className={`${card} p-4`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[#7a4a12]" />
            <h2 className="text-sm font-bold text-[#4a3413]">Contatos para acompanhar</h2>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex gap-1 rounded-lg border border-[#e0cba0] bg-[#fffaf0] p-1">
              <button type="button" aria-pressed={contactTab === 'novos'} onClick={() => setContactTab('novos')} className={`rounded px-2 py-1 text-[11px] font-semibold ${contactTab === 'novos' ? 'bg-[#7a4a12] text-white' : 'text-[#7a4a12] hover:bg-[#f7edd8]'}`}>Novos ({novos.length})</button>
              <button type="button" aria-pressed={contactTab === 'atendimento'} onClick={() => setContactTab('atendimento')} className={`rounded px-2 py-1 text-[11px] font-semibold ${contactTab === 'atendimento' ? 'bg-[#7a4a12] text-white' : 'text-[#7a4a12] hover:bg-[#f7edd8]'}`}>Em atendimento ({emAtendimento.length})</button>
            </div>
            {onNavigateTo && <button type="button" onClick={go('leads')} className={ghost}>Ver todos <ArrowRight className="h-3.5 w-3.5" /></button>}
          </div>
        </div>
        {contacts.length === 0 ? (
          <p className={muted}>Nenhum contato nesta situação.</p>
        ) : (
          <ul className="divide-y divide-[#f0dcc0]">
            {contacts.slice(0, 6).map(lead => {
              const item = contactTab === 'novos'
                ? lead
                : { id: lead.id, name: lead.name, phone: formatPhoneBR(lead.phone), origin: originLabel(lead.source), vehicle: lead.vehicle_title || lead.vehicleName || '', seller: lead.seller || lead.assignedTo || lead.assigned_to || '', minutes: null, duplicate: false };
              return (
                <li key={item.id} className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={go('leads')} className="text-sm font-semibold text-[#4a3413] hover:underline">{item.name}</button>
                      <span className="rounded-full border border-[#e0cba0] bg-[#fdf3df] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#7a4a12]">{contactTab === 'novos' ? 'Novo' : 'Em atendimento'}</span>
                      {item.duplicate && <span className="rounded-full border border-[#e8c98a] bg-[#fdf3df] px-2 py-0.5 text-[10px] font-semibold text-[#7a4a12]">possível duplicado</span>}
                    </div>
                    <span className="block text-[11px] text-[#8a6a3a]">
                      {item.phone} · {item.origin} · {item.vehicle || 'veículo não informado'} · {item.seller || 'sem vendedor'}
                      {item.minutes !== null ? ` · aguardando ${formatElapsed(item.minutes)}` : ''}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <a
                      href={whatsappHref(item.phone, `Olá ${item.name}, sou da loja e recebi seu contato!`)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 px-2.5 text-[11px] font-semibold text-white"
                    >
                      <PhoneCall className="h-3.5 w-3.5" />Abrir WhatsApp
                    </a>
                    {String(item.origin).toUpperCase() === 'OLX' && (
                      <button type="button" onClick={go('olx')} className={ghost}>Responder na OLX</button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {tier >= 2 && hasRole(['gerente']) && (
        <details open className={`${card} p-4`}>
          <summary className="cursor-pointer text-sm font-bold text-[#4a3413]">Mais análises</summary>
          <div className="mt-4 space-y-3">
            <TierGate requiredTier={2}>
              <div className="rounded-xl border border-[#f0dcc0] bg-[#fffaf0] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-[#7a4a12]" />
                    <h3 className="text-sm font-bold text-[#4a3413]">Métricas do site</h3>
                    {site.mode === 'local' && <span className="rounded-full border border-[#e0cba0] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#7a4a12]">modo local/teste</span>}
                  </div>
                  {onNavigateTo && <button type="button" onClick={go('analytics')} className={ghost}>Abrir métricas <ArrowRight className="h-3.5 w-3.5" /></button>}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { title: 'Views de páginas', value: site.pageviews ? num(site.pageviews) : '—' },
                    { title: 'Views de anúncios', value: site.adViews ? num(site.adViews) : '—' },
                    { title: 'Cliques no WhatsApp', value: site.whatsapp ? num(site.whatsapp) : '—' },
                    { title: 'Taxa de conversão', value: site.conversion === null ? '—' : pct(site.conversion) },
                  ].map(item => (
                    <div key={item.title} className="rounded-lg border border-[#f0dcc0] bg-white p-2">
                      <span className="block text-[10px] uppercase tracking-wider text-[#8a6a3a]">{item.title}</span>
                      <span className="text-base font-bold tabular-nums text-[#4a3413]">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </TierGate>
            <TierGate requiredTier={3}>
              <div className="rounded-xl border border-[#f0dcc0] bg-[#fffaf0] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[#7a4a12]" />
                    <h3 className="text-sm font-bold text-[#4a3413]">Acompanhamento de contatos</h3>
                  </div>
                  {onNavigateTo && <button type="button" onClick={go('funnel')} className={ghost}>Abrir funil e giro <ArrowRight className="h-3.5 w-3.5" /></button>}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-6">
                  {[
                    { title: 'Recebidos', value: leadStats.received },
                    { title: 'Em atendimento', value: leadStats.em_atendimento },
                    { title: 'Visita/Proposta', value: leadStats.visita + leadStats.proposta },
                    { title: 'Ganhos', value: leadStats.ganho },
                    { title: 'Perdidos', value: leadStats.perdido },
                    { title: 'Conversão', value: leadStats.conversion === null ? '—' : pct(leadStats.conversion) },
                  ].map(item => (
                    <div key={item.title} className="rounded-lg border border-[#f0dcc0] bg-white p-2 text-center">
                      <span className="block text-[10px] uppercase tracking-wider text-[#8a6a3a]">{item.title}</span>
                      <span className="text-base font-bold tabular-nums text-[#4a3413]">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </TierGate>
          </div>
        </details>
      )}

      <PortalModal open={goalsOpen} onClose={() => setGoalsOpen(false)} ariaLabel="Configurar metas" maxWidthClass="max-w-md">
        <div className="w-full rounded-2xl border border-[#e8d5a8] bg-[#fffaf0] p-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#4a3413]"><Target className="h-4 w-4" />Configurar metas</h2>
            <button type="button" aria-label="Fechar metas" onClick={() => setGoalsOpen(false)} className="rounded-lg p-1.5 text-[#6b4310] hover:bg-[#f7e7c6]"><X className="h-4 w-4" /></button>
          </div>
          <p className={`${muted} mt-1`}>Sem valores travados no código: as metas ficam salvas nesta loja.</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {[
              { key: 'unitsMonth', title: 'Unidades / mês' },
              { key: 'revenueMonth', title: 'Faturamento / mês (R$)' },
              { key: 'netMarginMonth', title: 'Margem líquida / mês (R$)' },
              { key: 'slaMinutes', title: 'SLA de resposta (min)' },
              { key: 'staleDays', title: 'Parado a partir de (dias)' },
            ].map(field => (
              <label key={field.key} className="text-[11px] font-semibold text-[#7a5a2e]">
                {field.title}
                <input
                  type="number"
                  min="0"
                  value={goals[field.key]}
                  onChange={event => setGoals(prev => ({ ...prev, [field.key]: Number(event.target.value) || 0 }))}
                  className="mt-1 w-full rounded-lg border border-[#e0cba0] bg-white px-2 py-1.5 text-sm text-[#4a3413]"
                />
              </label>
            ))}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={ghost} onClick={() => setGoalsOpen(false)}>Cancelar</button>
            <button type="button" className={primary} onClick={() => { setGoals(saveGoals(storeKey, goals)); setGoalsOpen(false); }}>Salvar metas</button>
          </div>
        </div>
      </PortalModal>
    </div>
  );
}
