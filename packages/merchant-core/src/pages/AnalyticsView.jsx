import React, { useEffect, useMemo, useState } from 'react';
import { analyticsAdapter } from '../services/analyticsAdapter.js';
import { storeSync } from '../services/storeSync';
import { useAuth } from '../context/AuthContext';
import {
  PERIOD_PRESETS, CHANNEL_LABELS, INTENTION_LABELS, DEFAULT_THRESHOLDS,
  resolvePeriod, previousPeriod, summarizeMetrics, formatBrl, formatPct, formatNumber, formatVariation,
} from '../utils/siteMetrics.js';
import { buildExportFilename, resolveStoreDisplayName } from '../utils/exportNaming.js';

const card = 'bg-white border border-[#e8d5a8] rounded-2xl';
const label = 'text-[11px] font-semibold uppercase tracking-wide text-[#8a6a3a]';
const btn = 'rounded-xl border border-[#c9a227] bg-[#7a4a12] px-3 py-2 text-xs font-semibold text-[#fff8ec] hover:bg-[#5f3a0e]';
const btnGhost = 'rounded-xl border border-[#e0cba0] bg-[#fffaf0] px-3 py-2 text-xs font-semibold text-[#7a4a12] hover:bg-[#f7edd8]';
const input = 'rounded-xl border border-[#e0cba0] bg-white px-3 py-2 text-sm text-[#4a3218]';

function Tooltip({ text }) {
  return <span title={text} aria-label={text} className="ml-1 inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-[#c9a227] text-[10px] font-bold text-[#8a6a3a]">?</span>;
}

function Kpi({ title, value, detail, variation, hint }) {
  const tone = variation === null || variation === undefined ? 'text-[#8a6a3a]' : variation >= 0 ? 'text-emerald-700' : 'text-rose-700';
  return <div className={`${card} p-4`}>
    <p className={label}>{title}<Tooltip text={hint} /></p>
    <p className="mt-1 text-2xl font-black text-[#4a3218]">{value}</p>
    <p className="mt-1 text-xs text-[#7a5a2e]">{detail}</p>
    <p className={`mt-1 text-xs font-semibold ${tone}`}>{formatVariation(variation)} vs. período anterior</p>
  </div>;
}

function TrendChart({ trend }) {
  if (!trend.length) return <p className="p-6 text-sm text-[#7a5a2e]">Sem movimento no período selecionado.</p>;
  const max = Math.max(1, ...trend.map(item => Math.max(item.views, item.contacts)));
  return <div className="flex h-40 items-end gap-1 overflow-x-auto px-2 pb-2">
    {trend.map(item => <div key={item.key} className="flex min-w-[14px] flex-1 flex-col items-center gap-1" title={`${item.label}: ${item.views} anúncios, ${item.contacts} contatos`}>
      <div className="flex h-32 w-full items-end justify-center gap-[2px]">
        <div className="w-1/2 rounded-t bg-[#c9a227]" style={{ height: `${(item.views / max) * 100}%` }} />
        <div className="w-1/2 rounded-t bg-[#7a4a12]" style={{ height: `${(item.contacts / max) * 100}%` }} />
      </div>
      <span className="text-[9px] text-[#8a6a3a]">{item.label}</span>
    </div>)}
  </div>;
}

export function AnalyticsView({ storeKey = 'autoelite', vehicles = [], dealership = {} }) {
  const { hasRole } = useAuth();
  const allowed = hasRole(['gerente']);
  const storeName = resolveStoreDisplayName(dealership, storeKey);
  const [events, setEvents] = useState([]);
  const [preset, setPreset] = useState('30d');
  const [custom, setCustom] = useState({ start: '', end: '' });
  const [channel, setChannel] = useState('todos');
  const [device, setDevice] = useState('todos');
  const [vehicleStatus, setVehicleStatus] = useState('todos');
  const [compare, setCompare] = useState(true);
  const [ignoreInternal, setIgnoreInternal] = useState(true);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState({ key: 'views', dir: 'desc' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [thresholds, setThresholds] = useState(DEFAULT_THRESHOLDS);

  useEffect(() => {
    if (!allowed) return;
    try {
      setEvents(analyticsAdapter.getEvents(storeKey));
      setThresholds(analyticsAdapter.settings(storeKey).thresholds || DEFAULT_THRESHOLDS);
      setError('');
    } catch { setError('Não foi possível carregar as métricas deste navegador.'); }
    return storeSync.subscribe(storeKey, detail => {
      if (detail.type === 'ANALYTICS_UPDATED') { setEvents(detail.analytics); setError(''); }
    });
  }, [storeKey, allowed]);

  const period = useMemo(() => resolvePeriod(preset, custom), [preset, custom]);
  const previous = useMemo(() => (compare ? previousPeriod(period) : null), [period, compare]);
  const summary = useMemo(() => summarizeMetrics(events, vehicles, { period, previous, thresholds, ignoreInternal, channel, device, vehicleStatus }), [events, vehicles, period, previous, thresholds, ignoreInternal, channel, device, vehicleStatus]);
  const quota = useMemo(() => analyticsAdapter.quota(storeKey), [events, storeKey]);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = term ? summary.vehicles.filter(item => `${item.title} ${item.plate} ${item.id}`.toLowerCase().includes(term)) : summary.vehicles;
    const factor = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((first, second) => {
      const a = first[sort.key]; const b = second[sort.key];
      if (typeof a === 'string' || typeof b === 'string') return String(a ?? '').localeCompare(String(b ?? '')) * factor;
      return ((a ?? -1) - (b ?? -1)) * factor;
    });
  }, [summary.vehicles, search, sort]);

  if (!allowed) return <p role="alert" className="p-6 text-[#7a4a12]">Métricas disponíveis para gerente e proprietário.</p>;

  const mode = analyticsAdapter.mode();
  const toggleSort = key => setSort(current => ({ key, dir: current.key === key && current.dir === 'desc' ? 'asc' : 'desc' }));
  const download = (name, content, type = 'text/csv;charset=utf-8') => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = name; anchor.click();
    URL.revokeObjectURL(url);
  };
  const exportCsv = () => {
    const header = ['veiculo', 'placa', 'status', 'dias_patio', 'views', 'views_unicas', 'whatsapp', 'outras_acoes', 'conversao_pct', 'origem', 'diagnostico'];
    const lines = rows.map(item => [item.title, item.plate, item.status, item.days, item.views, item.uniqueViews, item.whatsapp, item.otherTotal, item.conversion === null ? '' : item.conversion.toFixed(1).replace('.', ','), item.topChannel ? CHANNEL_LABELS[item.topChannel] : '', item.diagnosis.label]);
    download(buildExportFilename({ dealership, storeKey, docType: 'metricas', periodLabel: preset, ext: 'csv' }), [header, ...lines].map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(';')).join('\n'));
  };
  const exportPdf = () => {
    const html = `<!doctype html><meta charset="utf-8"><title>${storeName} — Resumo de métricas</title><style>body{font-family:system-ui;padding:32px;color:#4a3218}h1{font-size:20px}table{width:100%;border-collapse:collapse;font-size:12px}td,th{border-bottom:1px solid #e8d5a8;padding:6px;text-align:left}</style><h1>${storeName} · Resumo de métricas (${period.label})</h1><p>Páginas ${formatNumber(summary.kpis.pageViews.total)} · Anúncios ${formatNumber(summary.kpis.vehicleViews.total)} · WhatsApp ${formatNumber(summary.kpis.whatsapp.total)} · Conversão ${formatPct(summary.kpis.conversion.value)}</p><table><tr><th>Veículo</th><th>Views</th><th>WhatsApp</th><th>Conversão</th><th>Diagnóstico</th></tr>${rows.map(item => `<tr><td>${item.title}</td><td>${item.views}</td><td>${item.whatsapp}</td><td>${formatPct(item.conversion)}</td><td>${item.diagnosis.label}</td></tr>`).join('')}</table>`;
    download(buildExportFilename({ dealership, storeKey, docType: 'resumo-metricas', periodLabel: preset, ext: 'html' }), html, 'text/html;charset=utf-8');
  };
  const copyUtm = async item => {
    const link = `${typeof window !== 'undefined' ? window.location.origin : ''}/?utm_source=instagram&utm_medium=social&utm_campaign=estoque&veiculo=${item.id}`;
    try { await navigator.clipboard.writeText(link); setNotice('Link rastreável copiado.'); } catch { setNotice(link); }
  };

  return <section data-analytics-view className="space-y-5">
    <div className={`rounded-2xl border px-4 py-3 text-sm ${mode === 'server' ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-amber-300 bg-amber-50 text-amber-900'}`} role="status">
      {mode === 'server' ? 'Coleta ativa do site — eventos recebidos por endpoint first-party.' : 'Modo local (teste) — registra apenas acessos deste navegador. Conecte a coleta do site para ver visitantes reais.'}
    </div>

    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e8d5a8] pb-4">
      <div>
        <h1 className="text-2xl font-black text-[#4a3218]">Métricas do site</h1>
        <p className="mt-1 text-sm text-[#7a5a2e]">Tráfego, conversão, origem de leads e inteligência de estoque da vitrine.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnGhost} onClick={exportCsv}>Exportar (CSV)</button>
        <button type="button" className={btnGhost} onClick={exportPdf}>Gerar Resumo (PDF)</button>
        <button type="button" className={btn} onClick={() => setSettingsOpen(value => !value)}>Configurações / UTMs</button>
      </div>
    </div>

    {error && <p role="alert" className="text-rose-700">{error}</p>}
    {notice && <p role="status" className="text-xs text-[#7a4a12]">{notice}</p>}

    {settingsOpen && <div className={`${card} space-y-3 p-4`} data-analytics-settings>
      <p className={label}>Limiares de diagnóstico e UTMs</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {[['highViews', 'Views altas'], ['lowViews', 'Views baixas'], ['lowConversionPct', 'Conversão mínima (%)'], ['agingDays', 'Dias de alerta'], ['agingCriticalDays', 'Dias críticos'], ['sessionWindowMinutes', 'Janela de sessão (min)']].map(([key, text]) => <label key={key} className="text-xs text-[#7a5a2e]">{text}
          <input type="number" className={`${input} mt-1 w-full`} value={thresholds[key]} onChange={event => setThresholds(current => ({ ...current, [key]: Number(event.target.value) }))} />
        </label>)}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={() => { analyticsAdapter.saveSettings(storeKey, { thresholds }); setNotice('Limiares salvos.'); }}>Salvar limiares</button>
        <button type="button" className={btnGhost} onClick={() => { download(buildExportFilename({ dealership, storeKey, docType: 'backup-metricas', ext: 'csv' }), analyticsAdapter.exportCsv(storeKey)); }}>Exportar eventos</button>
        <button type="button" className={btnGhost} onClick={() => { analyticsAdapter.clear(storeKey); setEvents([]); setNotice('Eventos locais limpos.'); }}>Limpar eventos</button>
      </div>
      <p className="text-xs text-[#8a6a3a]">Links rastreáveis: use <code>?utm_source=instagram&amp;utm_medium=social&amp;utm_campaign=estoque</code> nas campanhas e QR Codes do pátio.</p>
    </div>}

    <div className={`${card} flex flex-wrap items-end gap-3 p-4`}>
      <label className="text-xs text-[#7a5a2e]">Período
        <select className={`${input} mt-1 block`} value={preset} onChange={event => setPreset(event.target.value)}>
          {PERIOD_PRESETS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      {preset === 'personalizado' && <>
        <label className="text-xs text-[#7a5a2e]">Início<input type="date" className={`${input} mt-1 block`} value={custom.start} onChange={event => setCustom(current => ({ ...current, start: event.target.value }))} /></label>
        <label className="text-xs text-[#7a5a2e]">Fim<input type="date" className={`${input} mt-1 block`} value={custom.end} onChange={event => setCustom(current => ({ ...current, end: event.target.value }))} /></label>
      </>}
      <label className="text-xs text-[#7a5a2e]">Canal / Origem
        <select className={`${input} mt-1 block`} value={channel} onChange={event => setChannel(event.target.value)}>
          <option value="todos">Todos</option>
          {Object.entries(CHANNEL_LABELS).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
        </select>
      </label>
      <label className="text-xs text-[#7a5a2e]">Dispositivo
        <select className={`${input} mt-1 block`} value={device} onChange={event => setDevice(event.target.value)}>
          <option value="todos">Todos</option><option value="mobile">Mobile</option><option value="desktop">Desktop</option>
        </select>
      </label>
      <label className="text-xs text-[#7a5a2e]">Status do veículo
        <select className={`${input} mt-1 block`} value={vehicleStatus} onChange={event => setVehicleStatus(event.target.value)}>
          <option value="todos">Todos</option><option value="disponivel">Em estoque</option><option value="reservado">Reservado</option><option value="vendido">Vendido</option><option value="consignado">Consignado</option>
        </select>
      </label>
      <label className="flex items-center gap-2 text-xs text-[#7a5a2e]"><input type="checkbox" checked={compare} onChange={event => setCompare(event.target.checked)} />Comparar com período anterior</label>
      <label className="flex items-center gap-2 text-xs text-[#7a5a2e]"><input type="checkbox" checked={ignoreInternal} onChange={event => setIgnoreInternal(event.target.checked)} />Ignorar acessos da equipe / pré-visualização</label>
    </div>

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      <Kpi title="Visualizações de páginas" value={formatNumber(summary.kpis.pageViews.total)} detail={`${formatNumber(summary.kpis.pageViews.unique)} sessões únicas estimadas`} variation={summary.kpis.pageViews.variation} hint="Total de page_view no período; sessões únicas deduplicadas pela janela de sessão." />
      <Kpi title="Visualizações de anúncios" value={formatNumber(summary.kpis.vehicleViews.total)} detail={`${formatPct(summary.kpis.vehicleViews.shareOfVisits)} dos acessos abriram um carro`} variation={summary.kpis.vehicleViews.variation} hint="vehicle_view ÷ page_view × 100." />
      <Kpi title="Cliques no WhatsApp" value={formatNumber(summary.kpis.whatsapp.total)} detail={`Veículos: ${formatNumber(summary.kpis.whatsapp.vehicle)} · Contato geral: ${formatNumber(summary.kpis.whatsapp.general)}`} variation={summary.kpis.whatsapp.variation} hint="Clique não confirma mensagem enviada." />
      <Kpi title="Outras intenções" value={formatNumber(summary.kpis.intentions.total)} detail={summary.kpis.intentions.breakdown.filter(item => item.count).map(item => `${item.label}: ${item.count}`).join(' · ') || 'Nenhuma microconversão'} variation={summary.kpis.intentions.variation} hint="Soma de financiamento, troca, visita e telefone." />
      <Kpi title="Conversão de anúncio" value={formatPct(summary.kpis.conversion.value)} detail="Cliques de contato em veículos ÷ views de anúncios" variation={summary.kpis.conversion.previous === null ? null : (summary.kpis.conversion.value ?? 0) - summary.kpis.conversion.previous} hint="(cliques WhatsApp em veículos ÷ visualizações de anúncios) × 100." />
    </div>

    <div className={`${card} p-4`} data-analytics-funnel>
      <p className={label}>Funil de conversão</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {summary.funnel.map((step, index) => <React.Fragment key={step.id}>
          <div className="rounded-xl border border-[#e8d5a8] bg-[#fffaf0] px-3 py-2">
            <p className="text-[11px] text-[#8a6a3a]">{step.label}</p>
            <p className="text-lg font-black text-[#4a3218]">{formatNumber(step.value)}</p>
            <p className="text-[11px] text-[#7a5a2e]">{formatPct(step.share)}</p>
          </div>
          {index < summary.funnel.length - 1 && <span className="text-[#c9a227]">→</span>}
        </React.Fragment>)}
      </div>
    </div>

    <div className="grid gap-4 lg:grid-cols-2">
      <div className={`${card} p-4`}>
        <p className={label}>Evolução no período</p>
        <div className="mt-2 flex gap-3 text-[11px] text-[#7a5a2e]"><span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded bg-[#c9a227]" />Anúncios</span><span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded bg-[#7a4a12]" />Contatos</span></div>
        <TrendChart trend={summary.trend} />
      </div>
      <div className={`${card} p-4`}>
        <p className={label}>Origem do tráfego e dispositivo</p>
        <table className="mt-2 w-full text-left text-xs">
          <thead><tr className="text-[#8a6a3a]"><th className="py-1">Canal</th><th className="py-1">Views</th><th className="py-1">Contatos</th><th className="py-1">Conversão</th></tr></thead>
          <tbody>{summary.channels.length ? summary.channels.map(item => <tr key={item.id} className="border-t border-[#f0e2c4] text-[#4a3218]"><td className="py-1">{item.label}</td><td className="py-1">{formatNumber(item.views)}</td><td className="py-1">{formatNumber(item.contacts)}</td><td className="py-1">{formatPct(item.conversion)}</td></tr>) : <tr><td colSpan={4} className="py-2 text-[#7a5a2e]">Sem dados no período.</td></tr>}</tbody>
        </table>
        <p className="mt-3 text-xs text-[#7a5a2e]">Mobile {formatPct(summary.devices.mobile)} · Desktop {formatPct(summary.devices.desktop)}</p>
      </div>
    </div>

    <div className={`${card} overflow-x-auto p-4`} data-analytics-vehicles>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={label}>Interações por veículo</p>
        <input className={input} placeholder="Buscar modelo, placa ou código" value={search} onChange={event => setSearch(event.target.value)} />
      </div>
      <table className="mt-3 w-full text-left text-xs">
        <thead><tr className="bg-[#faf3e3] text-[#8a6a3a]">
          {[['title', 'Veículo'], ['price', 'Preço'], ['days', 'Dias em pátio'], ['views', 'Views'], ['whatsapp', 'WhatsApp'], ['otherTotal', 'Outras ações'], ['conversion', 'Conversão']].map(([key, text]) => <th key={key} className="cursor-pointer p-2" onClick={() => toggleSort(key)}>{text}{sort.key === key ? (sort.dir === 'desc' ? ' ↓' : ' ↑') : ''}</th>)}
          <th className="p-2">Origem</th><th className="p-2">Diagnóstico</th><th className="p-2">Ações</th>
        </tr></thead>
        <tbody>
          {rows.length ? rows.map(item => <tr key={item.id} className="border-t border-[#f0e2c4] text-[#4a3218]">
            <td className="p-2"><span className="font-semibold">{item.title}</span><br /><span className="text-[11px] text-[#8a6a3a]">{item.plate || item.id} · {item.consigned ? 'Consignado' : 'Próprio'}</span></td>
            <td className="p-2">{formatBrl(item.price)}<br /><span className="text-[11px] text-[#8a6a3a]">{item.status}</span></td>
            <td className={`p-2 ${item.days >= thresholds.agingCriticalDays ? 'font-bold text-rose-700' : item.days >= thresholds.agingDays ? 'font-semibold text-amber-700' : ''}`}>{item.days}</td>
            <td className="p-2">{formatNumber(item.views)}<br /><span className="text-[11px] text-[#8a6a3a]">{formatNumber(item.uniqueViews)} únicas</span></td>
            <td className="p-2">{formatNumber(item.whatsapp)}</td>
            <td className="p-2" title={Object.entries(item.actions).map(([type, value]) => `${INTENTION_LABELS[type] || type}: ${value}`).join(' · ') || 'Sem outras ações'}>{formatNumber(item.otherTotal)}</td>
            <td className="p-2">{formatPct(item.conversion)}</td>
            <td className="p-2">{item.topChannel ? CHANNEL_LABELS[item.topChannel] : '—'}</td>
            <td className="p-2"><span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${item.diagnosis.tone === 'warn' ? 'bg-amber-100 text-amber-800' : item.diagnosis.tone === 'good' ? 'bg-emerald-100 text-emerald-800' : 'bg-[#f3ead6] text-[#7a5a2e]'}`}>{item.diagnosis.label}</span></td>
            <td className="p-2"><div className="flex flex-wrap gap-1"><button type="button" className={btnGhost} onClick={() => copyUtm(item)}>UTM</button></div></td>
          </tr>) : <tr><td colSpan={10} className="p-6 text-center text-[#7a5a2e]">Nenhuma interação com anúncios neste período. Abra a vitrine e um veículo para começar.<div className="mt-2"><button type="button" className={btn} onClick={() => copyUtm({ id: 'vitrine' })}>Abrir vitrine / Copiar link</button></div></td></tr>}
        </tbody>
        <tfoot><tr className="border-t-2 border-[#e8d5a8] bg-[#faf3e3] font-semibold text-[#4a3218]">
          <td className="p-2">Totais</td><td className="p-2">—</td><td className="p-2">—</td>
          <td className="p-2">{formatNumber(summary.totals.vehicleViews)}</td>
          <td className="p-2">{formatNumber(summary.totals.vehicleWhatsapp)}</td>
          <td className="p-2">{formatNumber(rows.reduce((total, item) => total + item.otherTotal, 0))}</td>
          <td className="p-2">{formatPct(summary.kpis.conversion.value)}</td><td className="p-2">—</td><td className="p-2">—</td><td className="p-2">—</td>
        </tr></tfoot>
      </table>
      <p className="mt-2 text-[11px] text-[#8a6a3a]">Cliques em veículos ({formatNumber(summary.totals.vehicleWhatsapp)}) + contato geral da loja ({formatNumber(summary.totals.generalWhatsapp)}) = {formatNumber(summary.totals.whatsappClicks)} no card de WhatsApp.</p>
    </div>

    <div className={`${card} p-4`} data-analytics-searches>
      <p className={label}>O que os clientes estão buscando</p>
      {summary.searches.length ? <ul className="mt-2 space-y-1 text-xs text-[#4a3218]">{summary.searches.map(item => <li key={item.term} className="flex justify-between border-b border-[#f0e2c4] py-1"><span>{item.term}</span><span>{formatNumber(item.count)} buscas{item.zeroResults ? ` · ${item.zeroResults} sem resultado` : ''}</span></li>)}</ul> : <p className="mt-2 text-xs text-[#7a5a2e]">Nenhuma busca registrada no período.</p>}
    </div>

    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8a6a3a]">
      <p>Registramos apenas evento, página, código do veículo, UTM/dispositivo, sessão anônima temporária e data. Nomes, telefones e mensagens não entram nas métricas.</p>
      <p>{formatNumber(quota.used)} / {formatNumber(quota.max)} eventos ({formatPct(quota.pct)})</p>
    </div>
    <p className="text-[11px] text-[#8a6a3a]">Em produção com cookies, GA4 ou Meta Pixel, configure banner de consentimento e Política de Privacidade conforme a LGPD.</p>
  </section>;
}
