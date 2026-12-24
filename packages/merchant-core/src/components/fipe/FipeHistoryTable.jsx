import React from 'react';
import { Search, Trash2 } from 'lucide-react';
import { EVALUATION_STATUSES, formatBrl } from '../../utils/fipeEvaluation';
import { card, field, secondary } from './fipeTheme';

const statusStyle = {
  rascunho: 'border-[#d8bd85] bg-[#fdf3df] text-[#6b4310]',
  apresentada: 'border-[#d8bd85] bg-[#fffaf0] text-[#4a3413]',
  em_negociacao: 'border-[#e8c98a] bg-[#fdf3df] text-[#7a4a12]',
  aceita: 'border-[#7a4a12] bg-[#fdf3df] text-[#7a4a12]',
  recusada: 'border-[#b3261e] bg-[#fdeceb] text-[#b3261e]',
  expirada: 'border-[#d8c9bd] bg-[#f6f1ec] text-[#7a5a4a]',
  convertida: 'border-[#7a4a12] bg-[#fffaf0] text-[#7a4a12]'
};

const modeLabel = { captacao: 'Compra', consignacao: 'Consignação', estoque: 'Estoque' };

export function FipeHistoryTable({ records, search, onSearch, status, onStatus, onReopen, onClientProposal, onConvert, onDelete }) {
  return <section className={card} data-fipe-history>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="font-bold text-[#4a3413]">Histórico de Avaliações</h2>
        <p className="text-xs text-[#8a6a3a]">Persistido por loja: sobrevive ao recarregar a página.</p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs font-semibold text-[#5b3a12]">Buscar
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a9702a]" />
            <input aria-label="Buscar avaliações" value={search} onChange={event => onSearch(event.target.value)} placeholder="Código, veículo, cliente ou placa" className={`${field} pl-9`} />
          </div>
        </label>
        <label className="text-xs font-semibold text-[#5b3a12]">Status
          <select aria-label="Filtrar por status" value={status} onChange={event => onStatus(event.target.value)} className={field}>
            <option value="todos">Todos os status</option>
            {EVALUATION_STATUSES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
      </div>
    </div>

    {!records.length ? <p role="status" className="mt-4 rounded-xl border border-[#efe1c4] bg-white p-4 text-sm text-[#7a5a2e]">Nenhuma avaliação encontrada com os filtros atuais.</p> : <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[900px] text-sm">
        <thead><tr className="bg-[#f7ecd6] text-left text-xs uppercase tracking-wide text-[#8a6a3a]">
          <th scope="col" className="rounded-l-lg px-3 py-2">Código / Data</th>
          <th scope="col" className="px-3 py-2">Validade</th>
          <th scope="col" className="px-3 py-2">Veículo</th>
          <th scope="col" className="px-3 py-2">Cliente</th>
          <th scope="col" className="px-3 py-2">Avaliador</th>
          <th scope="col" className="px-3 py-2">Modalidade</th>
          <th scope="col" className="px-3 py-2 text-right">FIPE</th>
          <th scope="col" className="px-3 py-2 text-right">Proposta / Teto</th>
          <th scope="col" className="px-3 py-2">Status</th>
          <th scope="col" className="rounded-r-lg px-3 py-2">Ações</th>
        </tr></thead>
        <tbody>{records.map(item => <tr key={item.id} className="border-b border-[#f2e6cc]" data-fipe-record={item.code}>
          <td className="px-3 py-2"><strong className="block text-[#3f2d10]">{item.code}</strong><span className="text-xs text-[#8a6a3a]">{new Date(item.createdAt).toLocaleDateString('pt-BR')}</span></td>
          <td className="px-3 py-2 text-xs text-[#7a5a2e]">{new Date(item.expiresAt).toLocaleDateString('pt-BR')}</td>
          <td className="px-3 py-2"><span className="block text-[#3f2d10]">{item.vehicle?.description || '—'}</span><span className="text-xs text-[#8a6a3a]">{[item.vehicle?.years, item.vehicle?.km].filter(Boolean).join(' · ')}</span></td>
          <td className="px-3 py-2 text-[#5b3a12]">{item.owner?.name || '—'}</td>
          <td className="px-3 py-2 text-[#5b3a12]">{item.appraiser || '—'}</td>
          <td className="px-3 py-2 text-[#5b3a12]">{modeLabel[item.mode] || 'Compra'}</td>
          <td className="px-3 py-2 text-right tabular-nums">{formatBrl(item.fipePrice)}</td>
          <td className="px-3 py-2 text-right tabular-nums"><strong className="block">{formatBrl(item.netProposal)}</strong><span className="text-xs text-[#8a6a3a]">teto {formatBrl(item.maxPurchasePrice)}</span></td>
          <td className="px-3 py-2"><span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${statusStyle[item.status] || statusStyle.rascunho}`}>{EVALUATION_STATUSES.find(option => option.id === item.status)?.label || item.status}</span></td>
          <td className="px-3 py-2"><div className="flex flex-wrap gap-1">
            <button type="button" onClick={() => onReopen(item)} className="rounded-lg border border-[#d8bd85] bg-[#fdf3df] px-2 py-1 text-xs font-semibold text-[#6b4310]">Reabrir</button>
            <button type="button" onClick={() => onClientProposal(item)} className="rounded-lg border border-[#d8bd85] bg-[#fdf3df] px-2 py-1 text-xs font-semibold text-[#6b4310]">Proposta Cliente</button>
            <button type="button" onClick={() => onConvert(item)} className="rounded-lg border border-[#d8bd85] bg-[#fdf3df] px-2 py-1 text-xs font-semibold text-[#6b4310]">Converter</button>
            <button type="button" onClick={() => onDelete(item)} aria-label={`Excluir ${item.code}`} className={`${secondary} min-h-8 px-2 py-1 text-xs`}><Trash2 className="h-3 w-3" /></button>
          </div></td>
        </tr>)}</tbody>
      </table>
    </div>}
  </section>;
}
