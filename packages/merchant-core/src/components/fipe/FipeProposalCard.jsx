import React, { useState } from 'react';
import { Calculator, ChevronDown, ChevronRight, Copy, FileText, Lock, Save, Share2 } from 'lucide-react';
import { buildCalculationMemory, formatBrl, formatPercent } from '../../utils/fipeEvaluation';
import { card, primary, secondary, subCard } from './fipeTheme';

const ladderByMode = mode => {
  if (mode === 'consignacao') {
    return [
      { key: 'ownerPayout', label: 'Repasse líquido ao proprietário', hint: 'Venda menos comissão, custos e débitos' },
      { key: 'consignmentCommission', label: 'Comissão bruta da loja', hint: 'Remuneração pela intermediação' },
      { key: 'storeConsignmentNet', label: 'Resultado líquido da loja', hint: 'Comissão menos despesas operacionais' },
      { key: 'salePrice', label: 'Preço anunciado / venda', hint: 'Base para cálculo de repasse' }
    ];
  }
  if (mode === 'estoque') {
    return [
      { key: 'suggestedReprice', label: 'Novo preço sugerido', hint: 'Anúncio ajustado pelo desconto de giro' },
      { key: 'stockProjectedMargin', label: 'Margem projetada no pátio', hint: 'Novo preço menos investido e custos' },
      { key: 'stockBreakEven', label: 'Equilíbrio no estoque', hint: 'Valor mínimo sem prejuízo' },
      { key: 'salePrice', label: 'Preço base anterior', hint: 'Referência antes do ajuste de giro' }
    ];
  }
  return [
    { key: 'initialProposal', label: 'Proposta inicial (âncora)', hint: 'Valor recomendado para abrir a conversa' },
    { key: 'maxPurchasePrice', label: 'Compra ideal / alvo', hint: 'Preserva a margem alvo sobre a venda' },
    { key: 'maxPurchaseAtMinMargin', label: 'Teto máximo de compra', hint: 'Preserva a margem mínima' },
    { key: 'breakEven', label: 'Ponto de equilíbrio', hint: 'Lucro líquido de R$ 0,00' }
  ];
};

export function FipeProposalCard({
  result,
  evaluation,
  proposal,
  view,
  onViewChange,
  canViewInternal = true,
  onSave,
  onCopy,
  onPdf,
  onConvert,
  saved
}) {
  const [openMemory, setOpenMemory] = useState(false);
  const memory = buildCalculationMemory(result);
  const effectiveView = canViewInternal ? view : 'cliente';
  const mode = evaluation?.mode || result?.mode || 'captacao';
  const activeLadder = ladderByMode(mode);

  return <section aria-live="polite" className={`${card} lg:sticky lg:top-4`} data-fipe-proposal>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 font-bold text-[#4a3413]"><Calculator aria-hidden="true" className="h-5 w-5 text-[#7a4a12]" />Proposta de negociação</h2>
      <div role="tablist" aria-label="Visão da proposta" className="flex rounded-xl border border-[#d8bd85] bg-[#fdf3df] p-1">
        {canViewInternal && (
          <button type="button" role="tab" aria-selected={effectiveView === 'interna'} onClick={() => onViewChange('interna')} className={`min-h-9 rounded-lg px-3 text-xs font-bold ${effectiveView === 'interna' ? 'bg-[#7a4a12] text-[#fff8ea]' : 'text-[#6b4310]'}`}>Visão Interna (Equipe)</button>
        )}
        <button type="button" role="tab" aria-selected={effectiveView === 'cliente'} onClick={() => onViewChange('cliente')} className={`min-h-9 rounded-lg px-3 text-xs font-bold ${effectiveView === 'cliente' ? 'bg-[#7a4a12] text-[#fff8ea]' : 'text-[#6b4310]'}`}>Visão Cliente (Apresentação)</button>
      </div>
    </div>

    {!canViewInternal && (
      <p data-fipe-internal-restricted className="mt-3 flex items-center gap-2 rounded-xl border border-[#e8d5a8] bg-white px-3 py-2 text-xs text-[#7a5a2e]">
        <Lock className="h-3.5 w-3.5 shrink-0 text-[#7a4a12]" aria-hidden="true" />
        Custos internos, piso de compra e margens ficam restritos à gerência e ao proprietário. Exibindo exclusivamente a Visão Cliente.
      </p>
    )}

    {!result ? <p className="mt-4 text-sm text-[#7a5a2e]">Informe a referência FIPE e a margem alvo para ver a proposta.</p> : effectiveView === 'interna' ? <>
      {result.modeRecommendation && (
        <div data-fipe-recommendation className="mt-4 rounded-xl border border-[#e2cfa4] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#4a3413]">
          {result.modeRecommendation}
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {activeLadder.map((step, index) => <div key={step.key} className={index === 1 ? `${subCard} border-[#7a4a12]` : subCard} data-fipe-ladder={step.key}>
          <span className="text-xs font-semibold uppercase tracking-wide text-[#8a6a3a]">{step.label}</span>
          <strong data-fipe-value={step.key} className="mt-1 block text-xl font-black text-[#3f2d10]">{formatBrl(result[step.key])}</strong>
          <span className="text-xs text-[#8a6a3a]">{step.hint}</span>
          {step.key === 'maxPurchaseAtMinMargin' && <span className="mt-1 block text-xs font-semibold text-[#6b4310]">{formatPercent(result.maxPurchaseToFipePct)} da FIPE</span>}
        </div>)}
      </div>

      <div className="mt-4 grid gap-2 rounded-xl border border-[#efe1c4] bg-white p-4 text-sm sm:grid-cols-2">
        <p className="flex justify-between gap-2"><span className="text-[#7a5a2e]">Preço sugerido de venda</span><strong>{formatBrl(result.salePrice)}</strong></p>
        <p className="flex justify-between gap-2"><span className="text-[#7a5a2e]">Total de custos da loja</span><strong>{formatBrl(result.totalCosts)}</strong></p>
        <p className="flex justify-between gap-2"><span className="text-[#7a5a2e]">Débitos a abater do vendedor</span><strong>{formatBrl(result.debts)}</strong></p>
        <p className="flex justify-between gap-2"><span className="text-[#7a5a2e]">Lucro líquido estimado</span><strong className="text-[#7a4a12]" data-fipe-value="targetProfit">{formatBrl(result.targetProfit)} · {formatPercent(result.targetMarginPct)}</strong></p>
        <p className="flex justify-between gap-2"><span className="text-[#7a5a2e]">ROI sobre capital investido</span><strong data-fipe-value="roiPercent">{formatPercent(result.roiPercent, 2)}</strong></p>
        <p className="flex justify-between gap-2"><span className="text-[#7a5a2e]">Teto em % da FIPE</span><strong data-fipe-value="purchaseToFipePct">{formatPercent(result.purchaseToFipePct)}</strong></p>
      </div>

      {evaluation?.internalNotes && (
        <div data-fipe-internal-notes className="mt-3 rounded-xl border border-[#e2cfa4] bg-[#fdf3df] px-3.5 py-2.5 text-xs text-[#4a3413]">
          <strong className="block uppercase tracking-wide text-[10px] text-[#8a6a3a]">Comentários internos (não sai para o cliente)</strong>
          <p className="mt-1 whitespace-pre-wrap">{evaluation.internalNotes}</p>
        </div>
      )}

      {result.askingPrice !== null && <p data-fipe-asking className={`mt-3 rounded-xl border px-4 py-3 text-sm font-semibold ${result.askingDifference > 0 ? 'border-[#b3261e] bg-[#fdeceb] text-[#b3261e]' : 'border-[#d8bd85] bg-[#fdf3df] text-[#4a3413]'}`}>
        {result.askingDifference > 0 ? `Pedido está ${formatBrl(result.askingDifference)} acima do teto` : result.askingDifference < 0 ? `Pedido está ${formatBrl(Math.abs(result.askingDifference))} abaixo do teto` : 'Pedido exatamente no teto'}
      </p>}

      <button type="button" onClick={() => setOpenMemory(current => !current)} aria-expanded={openMemory} className="mt-4 flex w-full items-center gap-2 rounded-xl border border-[#efe1c4] bg-white px-4 py-3 text-sm font-semibold text-[#6b4310]">
        {openMemory ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}Memória de cálculo
      </button>
      {openMemory && <table className="mt-2 w-full text-sm" data-fipe-memory>
        <tbody>{memory.map(row => <tr key={row.label} className={row.kind === 'total' ? 'border-t-2 border-[#d8bd85] font-bold' : 'border-b border-[#f2e6cc]'}>
          <th scope="row" className="py-2 pr-3 text-left font-medium text-[#5b3a12]">{row.label}{row.hint && <span className="block text-xs font-normal text-[#8a6a3a]">{row.hint}</span>}</th>
          <td className="py-2 text-right tabular-nums">{row.kind === 'percent' ? formatPercent(row.value) : formatBrl(row.value)}</td>
        </tr>)}</tbody>
      </table>}
    </> : <div className="mt-4 rounded-xl border border-[#d8bd85] bg-white p-5" data-fipe-client-view>
      <p className="text-xs font-semibold uppercase tracking-wide text-[#8a6a3a]">{proposal.storeName || 'Avaliação de veículo'} · {proposal.modeLabel}</p>
      <h3 className="mt-1 text-lg font-black text-[#3f2d10]">{proposal.vehicle.description || '—'}</h3>
      <p className="text-sm text-[#7a5a2e]">{[proposal.vehicle.years, proposal.vehicle.km, proposal.vehicle.plate].filter(Boolean).join(' · ')}</p>
      <dl className="mt-4 space-y-2 text-sm">
        <div className="flex justify-between gap-2"><dt className="text-[#7a5a2e]">Referência FIPE{proposal.fipe.month ? ` (${proposal.fipe.month})` : ''}</dt><dd className="font-semibold">{formatBrl(proposal.fipe.value)}</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-[#7a5a2e]">Condição de pagamento</dt><dd className="font-semibold">{proposal.paymentCondition}</dd></div>
        {proposal.installmentSummary && <div className="flex justify-between gap-2"><dt className="text-[#7a5a2e]">Entrada / Parcelas</dt><dd className="font-semibold">{proposal.installmentSummary}</dd></div>}
        {proposal.tradeInSummary && <div className="flex justify-between gap-2"><dt className="text-[#7a5a2e]">Avaliação da troca</dt><dd className="font-semibold">{proposal.tradeInSummary}</dd></div>}
        {proposal.deductions.map(item => <div key={item.label} className="flex justify-between gap-2"><dt className="text-[#7a5a2e]">(-) {item.label}</dt><dd className="font-semibold">{formatBrl(item.value)}</dd></div>)}
      </dl>
      {proposal.approvedNotes && (
        <div className="mt-3 rounded-lg border border-[#efe1c4] bg-[#fffaf0] p-3 text-xs text-[#4a3413]">
          <strong className="block uppercase tracking-wide text-[10px] text-[#8a6a3a]">Observações comerciais</strong>
          <p className="mt-1 whitespace-pre-wrap">{proposal.approvedNotes}</p>
        </div>
      )}
      <div className="mt-4 rounded-xl border border-[#d8bd85] bg-[#fdf3df] p-4">
        <span className="text-xs font-semibold uppercase tracking-wide text-[#8a6a3a]">Valor líquido da proposta</span>
        <strong data-fipe-value="netProposal" className="mt-1 block text-2xl font-black text-[#3f2d10]">{formatBrl(proposal.netProposal)}</strong>
      </div>
      <p className="mt-3 text-xs text-[#8a6a3a]">Emitida em {new Date(proposal.issuedAt).toLocaleDateString('pt-BR')} · válida por {proposal.validityDays} dias (até {new Date(proposal.expiresAt).toLocaleDateString('pt-BR')}).</p>
      <p className="mt-1 text-xs text-[#8a6a3a]">{proposal.condition}</p>
    </div>}

    <div className="mt-4 flex flex-wrap gap-2">
      <button type="button" onClick={onSave} disabled={!result} className={primary}><Save className="h-4 w-4" />Salvar avaliação</button>
      <button type="button" onClick={onCopy} disabled={!result} className={secondary}><Copy className="h-4 w-4" />Copiar proposta (WhatsApp)</button>
      <button type="button" onClick={onPdf} disabled={!result} className={secondary}><FileText className="h-4 w-4" />Gerar PDF da proposta</button>
      <button type="button" onClick={onConvert} disabled={!result} className={secondary}><Share2 className="h-4 w-4" />Converter em Compra / Consignação</button>
    </div>
    {saved && <p role="status" className="mt-2 text-xs font-semibold text-[#7a4a12]">{saved}</p>}
  </section>;
}
