/**
 * packages/merchant-core/src/pages/FullFinancialView.jsx
 * DRE gerencial em cascata, comissionamento parametrizável e controle de integridade.
 * Todos os percentuais e custos vêm dos parâmetros da loja; nada é travado no código.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, ChevronDown, ChevronRight, Coins, Download, FileSpreadsheet, Info,
  Settings2, ShieldAlert, TrendingUp, Users, Wallet, X
} from 'lucide-react';
import { downloadBlob } from '../utils/storyArt.js';
import { PortalModal } from '../components/common/PortalModal.jsx';
import { summarizeVehicleFinancial } from '../utils/financial.js';
import { mergeFixedExpenses } from '../utils/financeLedger.js';
import { storeSync } from '../services/storeSync.js';
import {
  buildDreStatement, DRE_PERIODS, DRE_REGIMES, DRE_ORIGINS, TAX_REGIMES
} from '../utils/dreStatement.js';
import {
  COMMISSION_MODELS, COMMISSION_STATUSES, ESTORNO_REASONS, ESTORNO_LEGAL_WARNING,
  buildSellerExtract, commissionPolicySummary, computeDsr, computeSaleCommission, emptyCommissionPolicy,
  formatCarCount, nextCommissionStatus, normalizeCommissionPolicy, validateEstorno
} from '../utils/commissionPolicy.js';
import { buildExportFilename, resolveStoreDisplayName } from '../utils/exportNaming.js';
import { exportCommissionsCsv, exportDreCsv, exportInventoryCsv } from '../utils/financialExport.js';
import { buildCommissionExtractPdfBlob } from '../utils/pdfReport.js';
import { getStoreCapabilities } from '../utils/storeCapabilities.js';

const money = value => (value === null || value === undefined ? '—' : Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const percent = value => (value === null || value === undefined ? '—' : `${Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);
const field = 'mt-1 w-full rounded-xl border border-[#e2cfa4] bg-white px-3 py-2 text-sm text-[#4a3413] outline-none focus:border-[#a9702a] focus:ring-2 focus:ring-[#e8d5a8]';
const card = 'rounded-2xl border border-[#e8d5a8] bg-white p-5';
const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#7a4a12] px-4 text-sm font-bold text-[#fff8ea] transition hover:bg-[#5f3a0e] disabled:opacity-50';
const secondary = 'inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#d8bd85] bg-[#fdf3df] px-3 text-xs font-semibold text-[#6b4310] hover:bg-[#f7e7c6]';

const emptyParams = () => ({
  taxRegime: 'presumido',
  taxRates: { salesTaxPercent: '' },
  deductions: { returns: '', cancellations: '', transactionFees: '' },
  variableExpenses: { marketingPerVehicle: '', marketing: '', warranty: '', documentation: '' },
  fixedExpenses: [],
  financialResult: { loanInterest: '', cardFees: '', floorPlan: '', income: '' },
  commissionPolicy: emptyCommissionPolicy(),
  demo: false
});

function NumberField({ label, value, onChange, hint, suffix }) {
  return <label className="block text-xs font-semibold text-[#5b3a12]">{label}
    <div className="relative">
      <input inputMode="decimal" className={field} placeholder="0,00" value={value ?? ''} onChange={event => onChange(event.target.value.replace(/[^\d.,-]/g, ''))} />
      {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#8a6a3a]">{suffix}</span>}
    </div>
    {hint && <span className="mt-1 block text-[11px] font-normal text-[#8a6a3a]">{hint}</span>}
  </label>;
}

function Modal({ title, subtitle, onClose, children, wide }) {
  return <PortalModal open onClose={onClose} ariaLabel={title} maxWidthClass={wide ? 'max-w-4xl' : 'max-w-2xl'}>
    <div>
      <div className="flex items-start justify-between gap-4 border-b border-[#f0e2c4] p-5">
        <div>
          <h2 className="text-lg font-bold text-[#4a3413]">{title}</h2>
          {subtitle && <p className="mt-1 text-xs text-[#7a5a2e]">{subtitle}</p>}
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-2 text-[#6b4310] hover:bg-[#f7e7c6]"><X className="h-4 w-4" /></button>
      </div>
      <div className="max-h-[70vh] overflow-y-auto p-5">{children}</div>
    </div>
  </PortalModal>;
}

export function FullFinancialView({ dealership = {}, vehicles = [], storeKey = 'autoelite' }) {
  const paramsKey = `dre_params_${storeKey}`;
  const statusKey = `commission_status_${storeKey}`;
  const [params, setParams] = useState(() => {
    try {
      const saved = typeof localStorage === 'undefined' ? null : localStorage.getItem(paramsKey);
      return saved ? { ...emptyParams(), ...JSON.parse(saved) } : emptyParams();
    } catch { return emptyParams(); }
  });
  const [periodId, setPeriodId] = useState('current_month');
  const [custom, setCustom] = useState({ start: '', end: '' });
  const [comparison, setComparison] = useState('consolidated');
  const [regime, setRegime] = useState('competencia');
  const [origin, setOrigin] = useState('all');
  const [expanded, setExpanded] = useState({});
  const [showParams, setShowParams] = useState(false);
  const [showPolicy, setShowPolicy] = useState(false);
  const [detailSeller, setDetailSeller] = useState(null);
  const [estorno, setEstorno] = useState(null);
  const [statuses, setStatuses] = useState(() => {
    try { return JSON.parse(localStorage.getItem(statusKey) || '{}'); } catch { return {}; }
  });
  const [notice, setNotice] = useState('');

  const expenses = useMemo(() => {
    try { return storeSync.getRecords(storeKey, 'expenses'); } catch { return []; }
  }, [storeKey]);

  const ledgerFixed = useMemo(() => {
    try { return storeSync.getRecords(storeKey, 'fixed_expenses'); } catch { return []; }
  }, [storeKey]);

  const statement = useMemo(() => {
    try {
      const merged = { ...params, fixedExpenses: mergeFixedExpenses(params, ledgerFixed) };
      return buildDreStatement({ vehicles, expenses, params: merged, period: { id: periodId, ...custom }, regime, origin });
    } catch (failure) {
      return { error: failure.message };
    }
  }, [vehicles, expenses, params, ledgerFixed, periodId, custom, regime, origin]);

  const policy = useMemo(() => normalizeCommissionPolicy(params.commissionPolicy), [params.commissionPolicy]);

  const sellers = useMemo(() => {
    if (statement.error) return [];
    const range = statement.period;
    const bySeller = new Map();
    for (const vehicle of vehicles) {
      if (vehicle.status !== 'vendido') continue;
      const when = Date.parse(vehicle.sold_at || vehicle.soldAt || vehicle.updated_at || '');
      if (!Number.isFinite(when) || when < range.start || when > range.end) continue;
      const summary = summarizeVehicleFinancial(vehicle, expenses);
      const name = vehicle.sold_by_name || vehicle.seller_name || vehicle.vendedor || 'Equipe de vendas';
      const entry = bySeller.get(name) || { name, sales: [] };
      entry.sales.push({
        id: vehicle.id,
        vehicle: vehicle.title || vehicle.nome || 'Veículo',
        plate: vehicle.plate || '',
        date: new Date(when).toLocaleDateString('pt-BR'),
        consigned: ['consignado', 'consignacao'].includes(String(vehicle.ownership_type || '').toLowerCase()),
        condition: vehicle.payment_condition || '',
        salePrice: summary.salePrice,
        totalCost: summary.hasPurchase ? summary.totalCost : null,
        tradeInValue: Number(vehicle.trade_in_value) || 0,
        fiRevenue: Number(vehicle.fi_revenue) || 0,
        consignmentRevenue: Number(vehicle.consignment_revenue ?? vehicle.store_revenue) || 0,
        status: statuses[vehicle.id] || 'prevista'
      });
      bySeller.set(name, entry);
    }
    return [...bySeller.values()].map(entry => {
      let units = 0;
      let revenue = 0;
      let base = 0;
      let volume = 0;
      let marginSum = 0;
      let marginCount = 0;
      let configured = false;
      for (const sale of entry.sales) {
        units += 1;
        revenue += sale.salePrice;
        volume += sale.salePrice;
        const commission = computeSaleCommission(sale, policy, { unitsSoFar: units, revenueSoFar: revenue });
        if (commission.amount !== null) { base += commission.amount; configured = true; }
        base += commission.fiBonus + commission.consignmentBonus;
        if (commission.margin !== null && sale.salePrice > 0) { marginSum += commission.margin / sale.salePrice * 100; marginCount += 1; }
      }
      const dsr = computeDsr(base, policy.dsr);
      return {
        name: entry.name,
        salesCount: entry.sales.length,
        totalSold: volume,
        ticket: entry.sales.length ? volume / entry.sales.length : 0,
        marginPct: marginCount ? marginSum / marginCount : null,
        commissionBase: configured ? base : null,
        dsr,
        totalGross: configured ? base + (dsr ?? 0) : null,
        status: entry.sales.every(sale => sale.status === 'paga') ? 'paga' : entry.sales.some(sale => sale.status === 'aceita') ? 'aceita' : 'prevista',
        sales: entry.sales
      };
    }).sort((a, b) => b.totalSold - a.totalSold);
  }, [vehicles, expenses, statement, policy, statuses]);

  const totals = useMemo(() => sellers.reduce((acc, seller) => ({
    salesCount: acc.salesCount + seller.salesCount,
    totalSold: acc.totalSold + seller.totalSold,
    commissionBase: acc.commissionBase + (seller.commissionBase ?? 0),
    dsr: acc.dsr + (seller.dsr ?? 0),
    totalGross: acc.totalGross + (seller.totalGross ?? 0)
  }), { salesCount: 0, totalSold: 0, commissionBase: 0, dsr: 0, totalGross: 0 }), [sellers]);

  useEffect(() => {
    try { localStorage.setItem(statusKey, JSON.stringify(statuses)); } catch { /* armazenamento indisponível */ }
  }, [statuses, statusKey]);

  const saveParams = next => {
    setParams(next);
    try { localStorage.setItem(paramsKey, JSON.stringify(next)); setNotice('Parâmetros da loja salvos.'); }
    catch { setNotice('Não foi possível salvar os parâmetros neste navegador.'); }
  };
  const updateParam = (path, value) => {
    const next = structuredClone(params);
    let cursor = next;
    for (const key of path.slice(0, -1)) cursor = cursor[key];
    cursor[path.at(-1)] = value;
    saveParams(next);
  };

  const download = (content, name) => downloadBlob(new Blob([content], { type: 'text/csv;charset=utf-8' }), name);
  const inventoryRows = () => vehicles.map(vehicle => {
    const summary = summarizeVehicleFinancial(vehicle, expenses);
    return {
      consigned: ['consignado', 'consignacao'].includes(String(vehicle.ownership_type || '').toLowerCase()),
      acquisitionOrigin: vehicle.acquisition_origin || vehicle.origin || '',
      entryDate: vehicle.entry_date || vehicle.created_at || '',
      daysInStock: vehicle.days_in_stock ?? vehicle.daysInStock ?? '',
      acquisition: summary.acquisition,
      preparation: summary.operatingCosts,
      totalCost: summary.totalCost,
      advertised: Number(vehicle.price ?? vehicle.preco) || 0,
      plate: vehicle.plate || '',
      title: vehicle.title || vehicle.nome || ''
    };
  });

  const advanceStatus = (seller, sale) => {
    const next = nextCommissionStatus(sale.status);
    if (!next) return;
    setStatuses(previous => ({ ...previous, [sale.id]: next }));
  };

  if (statement.error) {
    return <div role="alert" className="rounded-2xl border border-rose-300 bg-rose-50 p-6 text-sm text-rose-800">{statement.error}</div>;
  }

  const { kpis, stock, alerts, meta, lines, months } = statement;
  const showMonthly = comparison === 'monthly';
  const watermark = meta.demo || meta.hasEstimates;

  const storeDisplayName = resolveStoreDisplayName(dealership, storeKey);

  return <div className="space-y-6 bg-[#fdf6e7] p-1 text-[#4a3413]">
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
      <div>
        <h1 className="text-2xl font-bold">DRE &amp; Comissionamento</h1>
        <p className="mt-1 max-w-3xl text-sm text-[#7a5a2e]">DRE gerencial em cascata alimentada por Vendas, Estoque e Financeiro &amp; Margens. Não substitui parecer contábil, auditoria nem apuração fiscal oficial.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={secondary} onClick={() => download(exportInventoryCsv(inventoryRows(), { demo: meta.demo }), buildExportFilename({ dealership, storeKey, docType: 'estoque', ext: 'csv' }))}><FileSpreadsheet className="h-4 w-4" />Estoque (CSV)</button>
        <button type="button" className={secondary} onClick={() => download(exportDreCsv(statement, storeDisplayName, { demo: meta.demo }), buildExportFilename({ dealership, storeKey, docType: 'dre-gerencial', periodLabel: statement.period.label, ext: 'csv' }))}><Download className="h-4 w-4" />DRE Gerencial (CSV)</button>
        <button type="button" className={secondary} onClick={() => download(exportCommissionsCsv(sellers, storeDisplayName, { demo: meta.demo, period: statement.period.label }), buildExportFilename({ dealership, storeKey, docType: 'comissoes', periodLabel: statement.period.label, ext: 'csv' }))}><Download className="h-4 w-4" />Comissões (CSV)</button>
        <button type="button" className={primary} onClick={() => setShowParams(true)}><Settings2 className="h-4 w-4" />Parâmetros da Loja</button>
      </div>
    </div>

    {watermark && <div role="status" className="flex items-start gap-3 rounded-2xl border border-amber-400 bg-amber-50 p-4 text-sm text-amber-900">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
      <div>
        <strong>{meta.demo ? 'DADOS DE DEMONSTRAÇÃO' : 'CUSTOS ESTIMADOS'}</strong>
        <p className="mt-1 text-xs">{meta.missingCostSales ? `${meta.missingCostSales} venda(s) sem custo real lançado usam apenas o que foi registrado. ` : ''}Exportações saem com a marca “DEMONSTRAÇÃO — NÃO VÁLIDO PARA BANCOS”.</p>
      </div>
    </div>}

    <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-[#e8d5a8] bg-[#fffaf0] p-4">
      <label className="text-xs font-semibold text-[#5b3a12]">Período
        <select className={field} value={periodId} onChange={event => setPeriodId(event.target.value)}>
          {DRE_PERIODS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      {periodId === 'custom' && <>
        <label className="text-xs font-semibold text-[#5b3a12]">Data inicial<input type="date" className={field} value={custom.start} onChange={event => setCustom(previous => ({ ...previous, start: event.target.value }))} /></label>
        <label className="text-xs font-semibold text-[#5b3a12]">Data final<input type="date" className={field} value={custom.end} onChange={event => setCustom(previous => ({ ...previous, end: event.target.value }))} /></label>
      </>}
      <label className="text-xs font-semibold text-[#5b3a12]">Visão
        <select className={field} value={comparison} onChange={event => setComparison(event.target.value)}>
          <option value="consolidated">Consolidado do período</option>
          <option value="monthly">Mês a mês</option>
        </select>
      </label>
      <label className="text-xs font-semibold text-[#5b3a12]">Regime
        <select className={field} value={regime} onChange={event => setRegime(event.target.value)}>
          {DRE_REGIMES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <label className="text-xs font-semibold text-[#5b3a12]">Origem
        <select className={field} value={origin} onChange={event => setOrigin(event.target.value)}>
          {DRE_ORIGINS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <span className="ml-auto text-xs text-[#8a6a3a]">{statement.period.label}</span>
    </div>

    <section aria-label="Resultado do período">
      <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#8a6a3a]">Resultado do período</h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className={card}><span className="text-xs font-semibold uppercase text-[#8a6a3a]">Receita Líquida</span><div className="mt-1 text-2xl font-black">{money(kpis.netRevenue)}</div><span className="text-xs text-[#7a5a2e]">AH {percent(kpis.netRevenueAh)} vs. período anterior</span></div>
        <div className={card}><span className="text-xs font-semibold uppercase text-[#8a6a3a]">Margem Bruta</span><div className="mt-1 text-2xl font-black text-emerald-700">{money(kpis.grossProfit)}</div><span className="text-xs text-[#7a5a2e]">{percent(kpis.grossProfitPct)} sobre a Receita Líquida</span></div>
        <div className={card}><span className="text-xs font-semibold uppercase text-[#8a6a3a]">Resultado Líquido</span><div className={`mt-1 text-2xl font-black ${kpis.netResult < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{money(kpis.netResult)}</div><span className="text-xs text-[#7a5a2e]">{percent(kpis.netResultPct)} sobre a Receita Líquida</span></div>
        <div className={card}><span className="text-xs font-semibold uppercase text-[#8a6a3a]">Giro e tempo médio</span><div className="mt-1 text-2xl font-black">{kpis.soldDaysAverage === null ? '—' : `${kpis.soldDaysAverage} dias`}</div><span className="text-xs text-[#7a5a2e]">{formatCarCount(kpis.salesCount)} {kpis.salesCount === 1 ? 'vendido' : 'vendidos'} · pátio {kpis.stockDaysAverage === null ? '—' : `${kpis.stockDaysAverage} dias`}</span></div>
      </div>
    </section>

    <section aria-label="Posição de pátio">
      <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#8a6a3a]">Posição de pátio (patrimônio, fora da DRE)</h2>
      <div className={`grid gap-4 ${stock.partner?.count > 0 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
        <div className={card}>
          <div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase text-[#8a6a3a]">Estoque Próprio</span><Wallet className="h-4 w-4 text-[#a9702a]" /></div>
          <div className="mt-1 text-xl font-black">{formatCarCount(stock.own.count)}</div>
          <dl className="mt-2 space-y-1 text-xs text-[#5b3a12]">
            <div className="flex justify-between"><dt>Custo Real (aquisição + preparação)</dt><dd className="font-semibold">{money(stock.own.realCost)}</dd></div>
            <div className="flex justify-between"><dt>Valor Anunciado (varejo)</dt><dd className="font-semibold">{money(stock.own.advertised)}</dd></div>
            <div className="flex justify-between"><dt>Dias médios em pátio (aging)</dt><dd className="font-semibold">{stock.own.average === null ? '—' : `${stock.own.average} dias`}</dd></div>
          </dl>
          {(stock.own.over45 > 0 || stock.own.over60 > 0) && <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1 text-[11px] text-amber-800">{stock.own.over45} acima de 45 dias · {stock.own.over60} acima de 60 dias</p>}
        </div>
        <div className={card}>
          <div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase text-[#8a6a3a]">Estoque Consignado</span><Coins className="h-4 w-4 text-[#a9702a]" /></div>
          <div className="mt-1 text-xl font-black">{formatCarCount(stock.consigned.count)}</div>
          <dl className="mt-2 space-y-1 text-xs text-[#5b3a12]">
            <div className="flex justify-between"><dt>GMV sob gestão (patrimônio de terceiros)</dt><dd className="font-semibold">{money(stock.consigned.gmv)}</dd></div>
            <div className="flex justify-between"><dt>Comissão / overprice estimado (receita da loja)</dt><dd className="font-semibold">{money(stock.consigned.commissionEstimate)}</dd></div>
            <div className="flex justify-between"><dt>Dias médios em pátio</dt><dd className="font-semibold">{stock.consigned.average === null ? '—' : `${stock.consigned.average} dias`}</dd></div>
          </dl>
        </div>
        {stock.partner?.count > 0 && (
          <div className={card}>
            <div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase text-[#8a6a3a]">Estoque Parceiro</span><Coins className="h-4 w-4 text-[#a9702a]" /></div>
            <div className="mt-1 text-xl font-black">{formatCarCount(stock.partner.count)}</div>
            <dl className="mt-2 space-y-1 text-xs text-[#5b3a12]">
              <div className="flex justify-between"><dt>GMV de parceiros (fora do capital próprio)</dt><dd className="font-semibold">{money(stock.partner.gmv)}</dd></div>
              <div className="flex justify-between"><dt>Dias médios em pátio</dt><dd className="font-semibold">{stock.partner.average === null ? '—' : `${stock.partner.average} dias`}</dd></div>
            </dl>
          </div>
        )}
      </div>
    </section>

    <section className={card} aria-label="DRE gerencial em cascata">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-bold"><TrendingUp className="h-4 w-4 text-[#a9702a]" />DRE Gerencial em cascata</h2>
        <span className="text-xs text-[#8a6a3a]">AV% sobre a Receita Líquida · AH% vs. período anterior</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#f7ecd6] text-[11px] uppercase tracking-wider text-[#6b4310]">
            <tr>
              <th className="px-3 py-2">Linha / Conta</th>
              <th className="px-3 py-2 text-right">Valor (R$)</th>
              <th className="px-3 py-2 text-right">AV%</th>
              <th className="px-3 py-2 text-right">AH%</th>
              {showMonthly && months.map(month => <th key={month.key} className="px-3 py-2 text-right">{month.label}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f0e2c4]">
            {lines.map(line => {
              const hasChildren = Boolean(line.children?.length);
              const open = expanded[line.id];
              const monthlyValues = showMonthly ? months.map(month => month.lines.find(item => item.id === line.id)?.value) : [];
              return <React.Fragment key={line.id}>
                <tr className={line.kind === 'total' ? 'bg-[#fdf6e7] font-bold' : line.kind === 'info' ? 'text-[#8a6a3a]' : ''}>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1">
                      {hasChildren ? <button type="button" aria-label={open ? `Recolher ${line.label}` : `Expandir ${line.label}`} onClick={() => setExpanded(previous => ({ ...previous, [line.id]: !open }))} className="rounded p-0.5 hover:bg-[#f7e7c6]">{open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}</button> : <span className="w-4" />}
                      <span>{line.label}</span>
                    </div>
                  </td>
                  <td className={`px-3 py-2 text-right font-mono ${line.value < 0 ? 'text-rose-700' : line.kind === 'total' ? 'text-emerald-700' : ''}`}>{money(line.value)}</td>
                  <td className="px-3 py-2 text-right font-mono text-xs">{percent(line.av)}</td>
                  <td className="px-3 py-2 text-right font-mono text-xs">{percent(line.ah)}</td>
                  {showMonthly && monthlyValues.map((value, index) => <td key={months[index].key} className="px-3 py-2 text-right font-mono text-xs">{money(value)}</td>)}
                </tr>
                {open && line.children?.map(child => <tr key={child.id} className="text-xs text-[#5b3a12]">
                  <td className="px-3 py-1.5 pl-9">{child.label}</td>
                  <td className={`px-3 py-1.5 text-right font-mono ${child.value < 0 ? 'text-rose-700' : ''}`}>{money(child.value)}</td>
                  <td className="px-3 py-1.5 text-right font-mono">{percent(child.av)}</td>
                  <td className="px-3 py-1.5 text-right font-mono">{percent(child.ah)}</td>
                  {showMonthly && months.map(month => <td key={month.key} className="px-3 py-1.5 text-right font-mono">{money(month.lines.find(item => item.id === line.id)?.children?.find(item => item.id === child.id)?.value)}</td>)}
                </tr>)}
              </React.Fragment>;
            })}
          </tbody>
        </table>
      </div>
    </section>

    {alerts.length > 0 && <ul className="space-y-2" aria-label="Alertas ativos">
      {alerts.map(alert => <li key={alert.id} className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${alert.tone === 'warning' ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-sky-300 bg-sky-50 text-sky-900'}`}>
        {alert.tone === 'warning' ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <Info className="mt-0.5 h-4 w-4 shrink-0" />}<span>{alert.text}</span>
      </li>)}
    </ul>}

    <section className={card} aria-label="Comissionamento">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-bold"><Users className="h-4 w-4 text-[#a9702a]" />Comissionamento por Atendente / Vendedor</h2>
        <div className="flex items-center gap-2">
          <span className="text-xs text-[#8a6a3a]">{commissionPolicySummary(policy)}</span>
          <button type="button" className={secondary} onClick={() => setShowPolicy(true)}><Settings2 className="h-3.5 w-3.5" />Configurar Política de Comissão</button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#f7ecd6] text-[11px] uppercase tracking-wider text-[#6b4310]">
            <tr>
              <th className="px-3 py-2">Atendente</th>
              <th className="px-3 py-2">Vendas Fechadas</th>
              <th className="px-3 py-2 text-right">Volume Vendido</th>
              <th className="px-3 py-2 text-right">Ticket Médio</th>
              <th className="px-3 py-2 text-right">Margem Média</th>
              <th className="px-3 py-2 text-right">Comissão Base</th>
              <th className="px-3 py-2 text-right">DSR Estimado</th>
              <th className="px-3 py-2 text-right">Total Bruto</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f0e2c4]">
            {sellers.length === 0 && <tr><td colSpan={10} className="px-3 py-6 text-center text-xs text-[#8a6a3a]">Nenhuma venda registrada no período selecionado.</td></tr>}
            {sellers.map(seller => <tr key={seller.name}>
              <td className="px-3 py-2 font-semibold">{seller.name}</td>
              <td className="px-3 py-2">{formatCarCount(seller.salesCount)}</td>
              <td className="px-3 py-2 text-right font-mono">{money(seller.totalSold)}</td>
              <td className="px-3 py-2 text-right font-mono">{money(seller.ticket)}</td>
              <td className="px-3 py-2 text-right font-mono">{percent(seller.marginPct)}</td>
              <td className="px-3 py-2 text-right font-mono">{money(seller.commissionBase)}</td>
              <td className="px-3 py-2 text-right font-mono">{money(seller.dsr)}</td>
              <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700">{money(seller.totalGross)}</td>
              <td className="px-3 py-2 text-xs">{COMMISSION_STATUSES.find(item => item.id === seller.status)?.label || seller.status}</td>
              <td className="px-3 py-2"><button type="button" className="text-xs font-semibold text-[#7a4a12] underline" onClick={() => setDetailSeller(seller)}>Extrato</button></td>
            </tr>)}
          </tbody>
          <tfoot className="bg-[#fdf6e7] font-bold">
            <tr>
              <td className="px-3 py-2">TOTAL GERAL</td>
              <td className="px-3 py-2">{formatCarCount(totals.salesCount)}</td>
              <td className="px-3 py-2 text-right font-mono">{money(totals.totalSold)}</td>
              <td className="px-3 py-2" />
              <td className="px-3 py-2" />
              <td className="px-3 py-2 text-right font-mono">{money(totals.commissionBase)}</td>
              <td className="px-3 py-2 text-right font-mono">{money(totals.dsr)}</td>
              <td className="px-3 py-2 text-right font-mono text-emerald-700">{money(totals.totalGross)}</td>
              <td className="px-3 py-2" colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-[#8a6a3a]">A soma de Comissão Base e DSR alimenta as linhas correspondentes da DRE no mesmo período. Férias, 13º e FGTS são encargos adicionais configuráveis à parte.</p>
    </section>

    {notice && <p role="status" className="text-xs text-[#6b4310]">{notice}</p>}

    <p className="text-[11px] text-[#8a6a3a]">Regras fiscais (Lei 9.716/98, Simples Nacional, LC 214/2025) e trabalhistas (CLT, Lei 3.207/1957, Súmula 27 do TST e convenções coletivas) devem ser validadas pelo contador e pelo advogado da loja.</p>

    {showParams && <Modal title="Parâmetros da Loja" subtitle="Alíquotas, despesas e regime tributário configuráveis. Nada é travado no código." onClose={() => setShowParams(false)} wide>
      <div className="space-y-5">
        <label className="block text-xs font-semibold text-[#5b3a12]">Regime tributário
          <select className={field} value={params.taxRegime} onChange={event => updateParam(['taxRegime'], event.target.value)}>
            {TAX_REGIMES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        {params.taxRegime === 'simples' && <p className="rounded-xl border border-sky-300 bg-sky-50 p-3 text-xs text-sky-900">Receitas de intermediação/consignação no Simples Nacional: valide com o contador a vedação do art. 17, XI, da LC 123/2006 e a diferença frente à Lei 9.716/98.</p>}
        <div className="grid gap-3 sm:grid-cols-3">
          <NumberField label="Impostos sobre vendas" suffix="%" value={params.taxRates.salesTaxPercent} onChange={value => updateParam(['taxRates', 'salesTaxPercent'], value)} />
          <NumberField label="Devoluções" suffix="R$" value={params.deductions.returns} onChange={value => updateParam(['deductions', 'returns'], value)} />
          <NumberField label="Cancelamentos" suffix="R$" value={params.deductions.cancellations} onChange={value => updateParam(['deductions', 'cancellations'], value)} />
          <NumberField label="Taxas diretas de transação" suffix="R$" value={params.deductions.transactionFees} onChange={value => updateParam(['deductions', 'transactionFees'], value)} />
          <NumberField label="Mídia por veículo" suffix="R$" value={params.variableExpenses.marketingPerVehicle} onChange={value => updateParam(['variableExpenses', 'marketingPerVehicle'], value)} />
          <NumberField label="Marketing variável" suffix="R$" value={params.variableExpenses.marketing} onChange={value => updateParam(['variableExpenses', 'marketing'], value)} />
          <NumberField label="Garantia / pós-venda" suffix="R$" value={params.variableExpenses.warranty} onChange={value => updateParam(['variableExpenses', 'warranty'], value)} />
          <NumberField label="Documentação e transferência" suffix="R$" value={params.variableExpenses.documentation} onChange={value => updateParam(['variableExpenses', 'documentation'], value)} />
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between"><h3 className="text-xs font-bold uppercase text-[#8a6a3a]">Despesas fixas operacionais</h3><button type="button" className={secondary} onClick={() => updateParam(['fixedExpenses'], [...params.fixedExpenses, { label: '', amount: '' }])}>+ Adicionar</button></div>
          {params.fixedExpenses.map((item, index) => <div key={index} className="mb-2 flex gap-2">
            <input className={field} placeholder="Aluguel, folha fixa, CRM…" value={item.label} onChange={event => { const next = structuredClone(params); next.fixedExpenses[index].label = event.target.value; saveParams(next); }} />
            <input className={`${field} max-w-32`} placeholder="0,00" value={item.amount} onChange={event => { const next = structuredClone(params); next.fixedExpenses[index].amount = event.target.value.replace(/[^\d.,]/g, ''); saveParams(next); }} />
            <button type="button" className={secondary} onClick={() => updateParam(['fixedExpenses'], params.fixedExpenses.filter((_, position) => position !== index))}>Remover</button>
          </div>)}
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <NumberField label="Juros de empréstimos" suffix="R$" value={params.financialResult.loanInterest} onChange={value => updateParam(['financialResult', 'loanInterest'], value)} />
          <NumberField label="Taxas de cartão" suffix="R$" value={params.financialResult.cardFees} onChange={value => updateParam(['financialResult', 'cardFees'], value)} />
          <NumberField label="Floor plan / carregamento" suffix="R$" value={params.financialResult.floorPlan} onChange={value => updateParam(['financialResult', 'floorPlan'], value)} />
          <NumberField label="Rendimentos financeiros" suffix="R$" value={params.financialResult.income} onChange={value => updateParam(['financialResult', 'income'], value)} />
        </div>
      </div>
    </Modal>}

    {showPolicy && <Modal title="Configurar Política de Comissão" subtitle="Novas regras valem apenas para vendas futuras (art. 468 da CLT)." onClose={() => setShowPolicy(false)} wide>
      <div className="space-y-4">
        <label className="block text-xs font-semibold text-[#5b3a12]">Modelo
          <select className={field} value={policy.model} onChange={event => updateParam(['commissionPolicy', 'model'], event.target.value)}>
            {COMMISSION_MODELS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          {policy.model === 'percentual_venda' && <NumberField label="% sobre a venda" suffix="%" value={policy.ratePercent ?? ''} onChange={value => updateParam(['commissionPolicy', 'ratePercent'], value)} />}
          {policy.model === 'percentual_margem' && <NumberField label="% sobre a margem bruta" suffix="%" value={policy.marginRatePercent ?? ''} onChange={value => updateParam(['commissionPolicy', 'marginRatePercent'], value)} />}
          {policy.model === 'percentual_entrada' && <NumberField label="% sobre a entrada" suffix="%" value={policy.downPaymentRatePercent ?? ''} onChange={value => updateParam(['commissionPolicy', 'downPaymentRatePercent'], value)} />}
          {policy.model === 'valor_fixo' && <NumberField label="Valor fixo por unidade" suffix="R$" value={policy.fixedAmount ?? ''} onChange={value => updateParam(['commissionPolicy', 'fixedAmount'], value)} />}
          <NumberField label="Dias úteis trabalhados" value={policy.dsr.businessDays ?? ''} onChange={value => updateParam(['commissionPolicy', 'dsr', 'businessDays'], value)} />
          <NumberField label="Domingos e feriados" value={policy.dsr.sundaysAndHolidays ?? ''} onChange={value => updateParam(['commissionPolicy', 'dsr', 'sundaysAndHolidays'], value)} />
        </div>
        {policy.model === 'faixas_meta' && <div>
          <div className="mb-2 flex items-center justify-between"><h3 className="text-xs font-bold uppercase text-[#8a6a3a]">Faixas por meta</h3><button type="button" className={secondary} onClick={() => updateParam(['commissionPolicy', 'tiers'], [...policy.tiers, { minUnits: '', minRevenue: '', ratePercent: '', fixedAmount: '' }])}>+ Adicionar faixa</button></div>
          {policy.tiers.map((tier, index) => <div key={index} className="mb-2 grid gap-2 sm:grid-cols-5">
            <NumberField label="Mín. unidades" value={tier.minUnits ?? ''} onChange={value => { const next = structuredClone(params); next.commissionPolicy.tiers[index].minUnits = value; saveParams(next); }} />
            <NumberField label="Mín. receita" suffix="R$" value={tier.minRevenue ?? ''} onChange={value => { const next = structuredClone(params); next.commissionPolicy.tiers[index].minRevenue = value; saveParams(next); }} />
            <NumberField label="%" suffix="%" value={tier.ratePercent ?? ''} onChange={value => { const next = structuredClone(params); next.commissionPolicy.tiers[index].ratePercent = value; saveParams(next); }} />
            <NumberField label="Fixo" suffix="R$" value={tier.fixedAmount ?? ''} onChange={value => { const next = structuredClone(params); next.commissionPolicy.tiers[index].fixedAmount = value; saveParams(next); }} />
            <button type="button" className={`${secondary} self-end`} onClick={() => updateParam(['commissionPolicy', 'tiers'], policy.tiers.filter((_, position) => position !== index))}>Remover</button>
          </div>)}
        </div>}
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="block text-xs font-semibold text-[#5b3a12]">Bônus F&I
            <select className={field} value={policy.fiBonusMode} onChange={event => updateParam(['commissionPolicy', 'fiBonusMode'], event.target.value)}>
              <option value="none">Sem bônus</option><option value="brl">R$ por venda</option><option value="percent">% sobre F&I</option>
            </select>
          </label>
          <NumberField label="Valor do bônus F&I" value={policy.fiBonusValue ?? ''} onChange={value => updateParam(['commissionPolicy', 'fiBonusValue'], value)} />
          <label className="block text-xs font-semibold text-[#5b3a12]">Bônus consignação
            <select className={field} value={policy.consignmentBonusMode} onChange={event => updateParam(['commissionPolicy', 'consignmentBonusMode'], event.target.value)}>
              <option value="none">Sem bônus</option><option value="brl">R$ por venda</option><option value="percent">% sobre a receita</option>
            </select>
          </label>
          <NumberField label="Valor do bônus consignação" value={policy.consignmentBonusValue ?? ''} onChange={value => updateParam(['commissionPolicy', 'consignmentBonusValue'], value)} />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <NumberField label="FGTS sobre comissão" suffix="%" value={policy.charges.fgtsPercent ?? ''} onChange={value => updateParam(['commissionPolicy', 'charges', 'fgtsPercent'], value)} />
          <NumberField label="Férias" suffix="%" value={policy.charges.vacationPercent ?? ''} onChange={value => updateParam(['commissionPolicy', 'charges', 'vacationPercent'], value)} />
          <NumberField label="13º" suffix="%" value={policy.charges.thirteenthPercent ?? ''} onChange={value => updateParam(['commissionPolicy', 'charges', 'thirteenthPercent'], value)} />
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between"><h3 className="text-xs font-bold uppercase text-[#8a6a3a]">Divisão de comissão (soma 100%)</h3><button type="button" className={secondary} onClick={() => updateParam(['commissionPolicy', 'split'], [...policy.split, { role: '', name: '', percent: '' }])}>+ Adicionar</button></div>
          {policy.split.map((item, index) => <div key={index} className="mb-2 grid gap-2 sm:grid-cols-4">
            <input className={field} placeholder="Captação / venda" value={item.role} onChange={event => { const next = structuredClone(params); next.commissionPolicy.split[index].role = event.target.value; saveParams(next); }} />
            <input className={field} placeholder="Nome" value={item.name} onChange={event => { const next = structuredClone(params); next.commissionPolicy.split[index].name = event.target.value; saveParams(next); }} />
            <NumberField label="%" suffix="%" value={item.percent ?? ''} onChange={value => { const next = structuredClone(params); next.commissionPolicy.split[index].percent = value; saveParams(next); }} />
            <button type="button" className={`${secondary} self-end`} onClick={() => updateParam(['commissionPolicy', 'split'], policy.split.filter((_, position) => position !== index))}>Remover</button>
          </div>)}
          {policy.split.length > 0 && <p className={`text-xs ${policy.split.reduce((sum, item) => sum + (Number(item.percent) || 0), 0) === 100 ? 'text-emerald-700' : 'text-amber-800'}`}>Soma atual: {policy.split.reduce((sum, item) => sum + (Number(item.percent) || 0), 0)}%</p>}
        </div>
        <p className="text-[11px] text-[#8a6a3a]">DSR = (comissão base do mês ÷ dias úteis) × domingos e feriados (Súmula 27 do TST). Férias, 13º e FGTS entram como encargos configuráveis à parte.</p>
      </div>
    </Modal>}

    {detailSeller && <Modal title={`Extrato de ${detailSeller.name}`} subtitle="Demonstrativo mensal detalhado (Lei 3.207/1957)." onClose={() => setDetailSeller(null)} wide>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#f7ecd6] uppercase tracking-wider text-[#6b4310]">
            <tr><th className="px-2 py-2">Data</th><th className="px-2 py-2">Veículo</th><th className="px-2 py-2">Tipo</th><th className="px-2 py-2">Condição</th><th className="px-2 py-2 text-right">Venda</th><th className="px-2 py-2 text-right">Margem</th><th className="px-2 py-2 text-right">Base</th><th className="px-2 py-2">Regra</th><th className="px-2 py-2 text-right">Bônus F&amp;I</th><th className="px-2 py-2 text-right">Comissão</th><th className="px-2 py-2 text-right">DSR</th><th className="px-2 py-2">Status</th><th className="px-2 py-2">Ações</th></tr>
          </thead>
          <tbody className="divide-y divide-[#f0e2c4]">
            {detailSeller.sales.map(sale => {
              const commission = computeSaleCommission(sale, policy, {});
              return <tr key={sale.id}>
                <td className="px-2 py-1.5">{sale.date}</td>
                <td className="px-2 py-1.5">{sale.vehicle}{sale.plate ? ` · ${sale.plate}` : ''}</td>
                <td className="px-2 py-1.5">{sale.consigned ? 'Consignado' : 'Próprio'}</td>
                <td className="px-2 py-1.5">{sale.condition || '—'}</td>
                <td className="px-2 py-1.5 text-right font-mono">{money(sale.salePrice)}</td>
                <td className="px-2 py-1.5 text-right font-mono">{money(commission.margin)}</td>
                <td className="px-2 py-1.5 text-right font-mono">{money(commission.base)}</td>
                <td className="px-2 py-1.5">{commission.rule || '—'}</td>
                <td className="px-2 py-1.5 text-right font-mono">{money(commission.fiBonus)}</td>
                <td className="px-2 py-1.5 text-right font-mono">{money(commission.amount)}</td>
                <td className="px-2 py-1.5 text-right font-mono">{money(detailSeller.dsr === null ? null : detailSeller.dsr / Math.max(1, detailSeller.sales.length))}</td>
                <td className="px-2 py-1.5">{COMMISSION_STATUSES.find(item => item.id === sale.status)?.label}</td>
                <td className="px-2 py-1.5 space-x-2 whitespace-nowrap">
                  {nextCommissionStatus(sale.status) && <button type="button" className="font-semibold text-[#7a4a12] underline" onClick={() => advanceStatus(detailSeller, sale)}>Avançar</button>}
                  <button type="button" className="font-semibold text-rose-700 underline" onClick={() => setEstorno(sale)}>Estornar</button>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#8a6a3a]">Comissão base {money(detailSeller.commissionBase)} · DSR {money(detailSeller.dsr)} · Total {money(detailSeller.totalGross)}</p>
        <div className="flex gap-2">
          <button type="button" className={secondary} onClick={() => download(exportCommissionsCsv([detailSeller], storeDisplayName, { demo: meta.demo, period: statement.period.label }), buildExportFilename({ dealership, storeKey, docType: `extrato-${detailSeller.name}`, periodLabel: statement.period.label, ext: 'csv' }))}>Exportar Extrato (CSV)</button>
          <button type="button" className={secondary} onClick={() => {
            const themeVariant = getStoreCapabilities(storeKey).variant;
            const salesRows = detailSeller.sales.map(sale => {
              const commission = computeSaleCommission(sale, policy, {});
              return {
                date: sale.date,
                vehicle: `${sale.vehicle}${sale.plate ? ` · ${sale.plate}` : ''}`,
                origin: sale.consigned ? 'Consignado' : 'Próprio',
                salePrice: sale.salePrice,
                margin: commission.margin,
                commissionAmount: commission.amount,
                fiBonus: commission.fiBonus,
                statusLabel: COMMISSION_STATUSES.find(item => item.id === sale.status)?.label || '—'
              };
            });
            const blob = buildCommissionExtractPdfBlob({
              seller: detailSeller,
              periodLabel: statement.period.label,
              storeName: storeDisplayName,
              themeVariant,
              salesRows
            });
            downloadBlob(blob, buildExportFilename({ dealership, storeKey, docType: `extrato-${detailSeller.name}`, periodLabel: statement.period.label, ext: 'pdf' }));
          }}>Exportar Extrato (PDF)</button>
        </div>
      </div>
    </Modal>}

    {estorno && <Modal title="Registrar estorno de comissão" subtitle="Motivo restrito e confirmação manual obrigatória." onClose={() => setEstorno(null)}>
      <EstornoForm sale={estorno} onCancel={() => setEstorno(null)} onConfirm={() => { setStatuses(previous => ({ ...previous, [estorno.id]: 'prevista' })); setEstorno(null); setNotice('Estorno registrado com motivo e confirmação.'); }} />
    </Modal>}
  </div>;
}

function EstornoForm({ sale, onCancel, onConfirm }) {
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const result = reason ? validateEstorno(reason, confirmed) : null;
  const submit = () => {
    try {
      const validation = validateEstorno(reason, confirmed);
      if (!validation.allowed) { setError('Confirme a ciência do alerta jurídico para prosseguir.'); return; }
      onConfirm();
    } catch (failure) { setError(failure.message); }
  };
  return <div className="space-y-4">
    <p className="text-xs text-[#5b3a12]">Venda: <strong>{sale.vehicle}</strong> · {money(sale.salePrice)}</p>
    <label className="block text-xs font-semibold text-[#5b3a12]">Motivo
      <select className={field} value={reason} onChange={event => { setReason(event.target.value); setError(''); }}>
        <option value="">Selecione o motivo</option>
        {ESTORNO_REASONS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
    </label>
    {result?.legalAlert && <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /><span>{ESTORNO_LEGAL_WARNING}</span></div>}
    {result?.legalAlert && <label className="flex items-start gap-2 text-xs text-[#5b3a12]"><input type="checkbox" checked={confirmed} onChange={event => { setConfirmed(event.target.checked); setError(''); }} className="mt-0.5" />Confirmo que consultei o advogado trabalhista e assumo o estorno.</label>}
    {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
    <div className="flex justify-end gap-2"><button type="button" className={secondary} onClick={onCancel}>Cancelar</button><button type="button" className={primary} onClick={submit}>Registrar estorno</button></div>
  </div>;
}
