/**
 * packages/merchant-core/src/pages/FullFinancialView.jsx
 * Financeiro Completo, Comissões & Relatório Bancário (Nível 3 - A3).
 * Visível exclusivamente para Proprietário e Gerente.
 */
import React, { useState, useEffect } from 'react';
import { DollarSign, TrendingUp, Users, Download, Building, ShieldCheck, PieChart, FileSpreadsheet } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import { downloadBlob } from '../utils/storyArt.js';
import { exportVehiclesToCsv } from '../utils/catalogExport.js';
import { exportFinancialSummaryCsv } from '../utils/financialExport.js';
import { normalizeVehicle } from '../utils/vehicles.js';

export function FullFinancialView({ dealership = {}, vehicles = [], storeKey = 'autoelite' }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    loadFinancial();
  }, []);

  const loadFinancial = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.getFullFinancial({ storeKey, vehicles, storeName: dealership.nome });
      setData(res);
    } catch (failure) {
      setError(failure.message || 'Não foi possível carregar o demonstrativo financeiro.');
    } finally {
      setLoading(false);
    }
  };

  const formatBrl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const handleExportPortalsCsv = () => {
    const catalog = vehicles.map(normalizeVehicle).map(vehicle => ({ ...vehicle, photos_count: vehicle.photos.length }));
    downloadBlob(new Blob(['\uFEFF' + exportVehiclesToCsv(catalog)], { type: 'text/csv;charset=utf-8' }), 'catalogo-veiculos.csv');
  };

  const handleExportBankReport = () => {
    const report = data?.bankReport;
    if (!report) return;
    const content = exportFinancialSummaryCsv(report, dealership.nome, { demo: data.demo });
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    downloadBlob(blob, 'resumo_financeiro_12_meses.csv');
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-slate-400">
        Carregando demonstrativo financeiro e comissões...
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="p-6 rounded-2xl border border-rose-500/40 bg-rose-950/40 text-rose-200 space-y-3">
        <p>{error}</p>
        <button type="button" onClick={loadFinancial} className="min-h-11 px-4 rounded-xl bg-slate-800 text-white text-sm font-semibold">
          Tentar novamente
        </button>
      </div>
    );
  }

  const { ownStock, consignedStock, salesMetrics, sellersCommissions, bankReport, commissionRatePercent, warnings = [] } = data || {};

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-100">DRE & Comissionamento</h1>
          </div>
          <p className="text-sm text-slate-400 mt-1">
            Controle gerencial de estoque próprio e consignado, comissões da equipe e resumo dos últimos 12 meses, com base nas vendas e despesas registradas.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportPortalsCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl border border-slate-700 transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            Estoque (CSV)
          </button>
          <button
            onClick={handleExportBankReport}
            disabled={!bankReport}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 text-xs font-bold rounded-xl transition-colors shadow-lg shadow-emerald-500/20"
          >
            <Download className="w-4 h-4" />
            Resumo 12 meses (CSV)
          </button>
        </div>
      </div>

      {/* Grid de Posição de Estoque */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 shadow-xl backdrop-blur-md">
          <div className="flex items-center justify-between text-slate-400 text-xs uppercase tracking-wider font-semibold mb-2">
            <span>Estoque Próprio</span>
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-slate-100 font-mono">
            {formatBrl(ownStock?.total_invested)}
          </div>
          <div className="text-xs text-slate-400 mt-2">
            {ownStock?.count} carros próprios • Custos lançados; varejo: {formatBrl(ownStock?.total_retail_value)}
          </div>
        </div>

        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 shadow-xl backdrop-blur-md">
          <div className="flex items-center justify-between text-slate-400 text-xs uppercase tracking-wider font-semibold mb-2">
            <span>Estoque Consignado</span>
            <PieChart className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-black text-slate-100 font-mono">
            {formatBrl(consignedStock?.total_retail_value)}
          </div>
          <div className="text-xs text-slate-400 mt-2">
            {consignedStock?.count} carros de terceiros sob gestão (sem capital da loja na compra)
          </div>
        </div>

        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 shadow-xl backdrop-blur-md">
          <div className="flex items-center justify-between text-slate-400 text-xs uppercase tracking-wider font-semibold mb-2">
            <span>Resultado apurado (12 meses)</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className={`text-2xl font-black font-mono ${Number(salesMetrics?.totalRealizedProfit) < 0 ? 'text-red-400' : 'text-emerald-400'}`}>
            {salesMetrics?.totalRealizedProfit == null ? 'Sem custos lançados' : formatBrl(salesMetrics?.totalRealizedProfit)}
          </div>
          <div className="text-xs text-slate-400 mt-2">
            {salesMetrics?.totalSoldCars} vendas • Valor vendido: {formatBrl(salesMetrics?.totalSalesRevenue)}
          </div>
        </div>
      </div>

      {/* Tabela de Comissionamento por Atendente */}
      <div className="bg-slate-900/60 border border-slate-800 rounded-2xl overflow-hidden shadow-xl backdrop-blur-md">
        <div className="p-5 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-400" />
            Comissionamento por Atendente / Vendedor
          </h3>
          <span className="text-xs text-slate-400">{commissionRatePercent == null ? 'Percentual de comissão não configurado (Configurações)' : `Regra da loja: ${String(commissionRatePercent).replace('.', ',')}% sobre o valor vendido`}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-300">
            <thead className="bg-slate-800/60 text-xs uppercase tracking-wider text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-5 py-3">Atendente</th>
                <th className="px-5 py-3">E-mail</th>
                <th className="px-5 py-3">Vendas Fechadas</th>
                <th className="px-5 py-3">Volume Vendido</th>
                <th className="px-5 py-3">Comissão apurada</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {sellersCommissions?.map(s => (
                <tr key={s.sellerId} className="hover:bg-slate-800/30 transition-colors">
                  <td className="px-5 py-4 font-semibold text-slate-200">{s.name}</td>
                  <td className="px-5 py-4 text-xs text-slate-400 font-mono">{s.email}</td>
                  <td className="px-5 py-4 text-slate-200">{s.salesCount} carros</td>
                  <td className="px-5 py-4 font-mono text-slate-200">{formatBrl(s.totalSold)}</td>
                  <td className="px-5 py-4 font-mono font-bold text-emerald-400">{s.commissionAmount == null ? '—' : formatBrl(s.commissionAmount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {warnings.length > 0 && (
        <ul className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200 space-y-1" aria-label="Avisos do cálculo">
          {warnings.map(text => <li key={text}>{text}</li>)}
        </ul>
      )}

      {/* Resumo para instituições financeiras */}
      {bankReport && (
        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 shadow-xl backdrop-blur-md space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Building className="w-5 h-5 text-emerald-400" />
              <h3 className="text-base font-bold text-slate-100">Resumo financeiro dos últimos 12 meses</h3>
            </div>
          </div>

          <p className="text-xs text-slate-400">
            Resumo gerado a partir dos dados registrados pela loja, para apresentar a instituições financeiras. Não é parecer contábil nem auditoria. {data?.note || ''}
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 bg-slate-800/40 rounded-xl border border-slate-800">
            <div>
              <span className="text-[11px] text-slate-400 uppercase font-semibold">Receita da loja (12 meses)</span>
              <div className="text-base font-bold text-slate-200 font-mono mt-0.5">{formatBrl(bankReport.last12MonthsGrossRevenue)}</div>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 uppercase font-semibold">Resultado apurado 12M</span>
              <div className="text-base font-bold text-emerald-400 font-mono mt-0.5">{bankReport.last12MonthsNetProfit == null ? 'Sem custos lançados' : formatBrl(bankReport.last12MonthsNetProfit)}</div>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 uppercase font-semibold">Estoque Total</span>
              <div className="text-base font-bold text-slate-200 font-mono mt-0.5">{bankReport.activeInventoryCount} veículos</div>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 uppercase font-semibold">Valor em Pátio</span>
              <div className="text-base font-bold text-slate-200 font-mono mt-0.5">{formatBrl(bankReport.activeInventoryValue)}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

