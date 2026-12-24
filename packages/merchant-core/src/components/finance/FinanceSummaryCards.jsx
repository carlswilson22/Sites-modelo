import React from 'react';
import { AlertTriangle, ArrowUpRight, BadgeCheck, Car, Wallet } from 'lucide-react';
import { formatBrl, formatPct } from '../../utils/financeLedger.js';
import { finCard, finMuted, finNegative, finPositive, finPrimary, finSubCard } from './financeTheme.js';

const Metric = ({ label, value, detail, tone = '' }) => <div className={finSubCard}>
  <p className="text-xs font-semibold uppercase tracking-wide text-[#8a6a3a]">{label}</p>
  <p className={`mt-1 text-2xl font-black ${tone}`}>{value}</p>
  {detail && <p className="mt-1 text-xs leading-relaxed text-[#8a6a3a]">{detail}</p>}
</div>;

export function FinanceSummaryCards({ vehicle, summary, budget = null, onLaunchAcquisition }) {
  const pct = (part, base) => (base > 0 ? formatPct(part / base * 100) : '—');

  if (summary.consigned) {
    return <section className={finCard} data-finance-summary="consignado">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[#8a6a3a]"><Car className="h-4 w-4" />Consignado — patrimônio de terceiros</h2>
        <span className="rounded-full bg-[#f4ead2] px-2.5 py-1 text-xs font-bold text-[#6b4310]">Sem capital de compra da loja</span>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Valor anunciado / venda" value={formatBrl(summary.salePrice)} detail={summary.hasConfirmedSale ? 'Venda confirmada no cadastro' : 'Preço anunciado no estoque'} />
        <Metric label="Repasse contratado ao dono" value={summary.repasse > 0 ? formatBrl(summary.repasse) : '—'} detail="Valor do contrato de consignação" />
        <Metric label="Gastos a abater do repasse" value={formatBrl(summary.abaterRepasse)} detail={`Absorvidos pela loja: ${formatBrl(summary.absorvidos)}`} />
        <Metric label="Receita líquida estimada da loja" value={formatBrl(summary.netStoreRevenue)} tone={summary.netStoreRevenue >= 0 ? finPositive : finNegative} detail={`Comissão/overprice ${formatBrl(summary.consignmentRevenue)} − absorvidos ${formatBrl(summary.absorvidos)}`} />
      </div>
      <p className={`mt-3 text-xs ${finMuted}`}>Gastos marcados como “Abater do repasse” não reduzem a receita líquida da loja; eles apenas diminuem o valor pago ao consignante.</p>
    </section>;
  }

  return <section className={finCard} data-finance-summary="proprio">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[#8a6a3a]"><Wallet className="h-4 w-4" />Resultado do veículo</h2>
      <span className="inline-flex items-center gap-1 rounded-full border border-[#d8bd85] bg-[#fdf3df] px-2.5 py-1 text-xs font-bold text-[#6b4310]">
        <BadgeCheck className="h-3.5 w-3.5" />{summary.hasConfirmedSale ? 'Resultado Realizado (base: preço efetivo de venda)' : 'Resultado Projetado (base: preço anunciado)'}
      </span>
    </div>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Metric label="Valor base" value={formatBrl(summary.salePrice)} detail={summary.discount > 0 ? `Desconto concedido vs. anúncio: ${formatBrl(summary.discount)}` : 'Preço anunciado no estoque'} />
      <Metric label="CMV (custo direto)" value={formatBrl(summary.cmvTotal)} detail={`Aquisição ${formatBrl(summary.acquisition)} · Preparo ${formatBrl(summary.cmvPrep)} · ${pct(summary.cmvTotal, summary.salePrice)} do preço`} />
      <Metric label="Despesas variáveis & financeiro" value={formatBrl(summary.variable + summary.financial)} detail={`Lançado: ${formatBrl(summary.variable + summary.financial)} · Estimado: ${formatBrl(summary.projectedTotal)}`} />
      <Metric label="Margem bruta & contribuição" value={summary.grossMargin === null ? 'Aguardando aquisição' : formatBrl(summary.grossMargin)} tone={summary.grossMargin !== null && summary.grossMargin < 0 ? finNegative : finPositive}
        detail={summary.grossMargin === null ? 'Lance a aquisição para calcular.' : `Bruta ${formatPct(summary.grossPct)} · Contribuição ${formatBrl(summary.contribution)} (${formatPct(summary.contributionPct)}) · Projetada ${formatBrl(summary.projectedContribution)} (${formatPct(summary.projectedPct)}) · ROI ${formatPct(summary.roi)}`} />
    </div>

    {budget !== null && budget > 0 && <div className="mt-3 rounded-xl border border-[#efe1c4] bg-[#fffaf0] p-3">
      <div className="flex items-center justify-between text-xs font-semibold text-[#6b4310]">
        <span>Preparação orçada {formatBrl(budget)}</span>
        <span className={summary.cmvPrep > budget ? finNegative : finPositive}>Realizada {formatBrl(summary.cmvPrep)}</span>
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#efe1c4]">
        <div className={`h-full rounded-full ${summary.cmvPrep > budget ? 'bg-[#b3261e]' : 'bg-[#7a4a12]'}`} style={{ width: `${Math.min(100, budget > 0 ? summary.cmvPrep / budget * 100 : 0)}%` }} />
      </div>
      <p className="mt-1 text-xs text-[#8a6a3a]">{summary.cmvPrep > budget ? `Estouro de orçamento: ${formatBrl(summary.cmvPrep - budget)} acima do previsto.` : 'Dentro do orçamento previsto na avaliação.'}</p>
    </div>}

    {!summary.hasPurchase && <div role="alert" className="mt-3 flex flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
      <span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4" />O custo de aquisição ainda não foi registrado. O resultado fica bloqueado até o lançamento.</span>
      <button type="button" onClick={onLaunchAcquisition} className={finPrimary}><ArrowUpRight className="h-4 w-4" />Lançar aquisição agora</button>
    </div>}
  </section>;
}
