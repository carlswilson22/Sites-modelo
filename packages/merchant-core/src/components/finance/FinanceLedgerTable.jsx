import React, { useMemo, useState } from 'react';
import { Copy, Download, FileText, MessageSquareText, Pencil, Trash2, Wallet } from 'lucide-react';
import {
  ENTRY_STATUS_STYLE, FINANCE_CATEGORIES, FINANCE_GROUPS, formatBrl, formatCount
} from '../../utils/financeLedger.js';
import { finCard, finDanger, finField, finGhost, finMuted, finNegative, finPositive, finSecondary } from './financeTheme.js';

const TYPE_FILTERS = [
  { id: 'todos', label: 'Todos' },
  { id: 'aquisicao', label: 'Aquisição' },
  { id: 'cmv', label: 'CMV' },
  { id: 'variavel', label: 'Variáveis' },
  { id: 'receita', label: 'F&I' }
];
const STATUS_FILTERS = [
  { id: 'todos', label: 'Todos' },
  { id: 'pago', label: 'Pago' },
  { id: 'a_pagar', label: 'A pagar' }
];

const displayDate = value => (/^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? String(value).split('-').reverse().join('/') : '—');

export function FinanceLedgerTable({ entries = [], scope = 'vehicle', onEdit, onPay, onDuplicate, onDelete, onExport, showInternalNotes = true }) {
  const [type, setType] = useState('todos');
  const [status, setStatus] = useState('todos');
  const [search, setSearch] = useState('');
  const [expandedNotes, setExpandedNotes] = useState({});

  const filtered = useMemo(() => entries.filter(item => {
    const meta = FINANCE_CATEGORIES[item.category];
    if (type === 'aquisicao' && item.category !== 'aquisicao') return false;
    if (type === 'cmv' && !(meta?.group === 'cmv' && item.category !== 'aquisicao')) return false;
    if (type === 'variavel' && meta?.group !== 'variavel') return false;
    if (type === 'receita' && meta?.group !== 'receita') return false;
    if (status !== 'todos' && item.status !== status) return false;
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return `${item.description} ${item.vendor} ${showInternalNotes ? (item.notes || '') : ''}`.toLowerCase().includes(term);
  }), [entries, type, status, search, showInternalNotes]);

  const total = predicate => filtered.filter(predicate).reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const paid = total(item => item.status === 'pago' && FINANCE_CATEGORIES[item.category]?.group !== 'receita');
  const pending = total(item => item.status === 'a_pagar' && FINANCE_CATEGORIES[item.category]?.group !== 'receita');
  const revenue = total(item => FINANCE_CATEGORIES[item.category]?.group === 'receita' && item.status !== 'cancelado');

  return <section className={finCard} data-finance-ledger>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[#8a6a3a]"><Wallet className="h-4 w-4" />{scope === 'store' ? 'Lançamentos da loja' : 'Lançamentos do veículo'}</h2>
      <div className="flex items-center gap-2">
        <span className={`text-sm ${finMuted}`}>{formatCount(filtered.length, 'registro', 'registros')}</span>
        <button type="button" onClick={onExport} className={finSecondary}><Download className="h-4 w-4" />Exportar Planilha (CSV)</button>
      </div>
    </div>
    <div className="mt-3 flex flex-wrap items-end gap-2">
      <label className="text-xs font-semibold text-[#6b4310]">Tipo
        <select value={type} onChange={event => setType(event.target.value)} className={`${finField} min-h-9 py-1.5 text-xs`}>
          {TYPE_FILTERS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <label className="text-xs font-semibold text-[#6b4310]">Status
        <select value={status} onChange={event => setStatus(event.target.value)} className={`${finField} min-h-9 py-1.5 text-xs`}>
          {STATUS_FILTERS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <label className="min-w-48 flex-1 text-xs font-semibold text-[#6b4310]">Buscar
        <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Descrição ou fornecedor" className={`${finField} min-h-9 py-1.5 text-xs`} />
      </label>
    </div>

    {!filtered.length ? <p className={`mt-4 rounded-xl border border-dashed border-[#e2cfa4] bg-[#fffaf0] p-4 text-sm ${finMuted}`}>Nenhum lançamento com os filtros atuais.</p>
      : <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[860px] border-collapse text-sm">
          <thead><tr className="bg-[#f7edd8] text-left text-xs uppercase tracking-wide text-[#6b4310]">
            <th className="px-3 py-2">Data (Comp./Pag.)</th><th className="px-3 py-2">Tipo / Categoria</th>
            <th className="px-3 py-2">Descrição &amp; Fornecedor</th>{scope === 'vehicle' && <th className="px-3 py-2">Responsabilidade</th>}
            <th className="px-3 py-2">Status</th><th className="px-3 py-2">Comprovante</th><th className="px-3 py-2 text-right">Valor (R$)</th><th className="px-3 py-2">Ações</th>
          </tr></thead>
          <tbody className="divide-y divide-[#efe1c4]">
            {filtered.map(item => {
              const meta = FINANCE_CATEGORIES[item.category];
              const isRevenue = meta?.group === 'receita';
              const hasNotes = showInternalNotes && Boolean(String(item.notes || '').trim());
              const noteExpanded = Boolean(expandedNotes[item.id]);
              return <tr key={item.id} data-finance-entry={item.id}>
                <td className="px-3 py-2 text-xs text-[#6b4310]">{displayDate(item.competence_date)}<br /><span className={finMuted}>{item.status === 'pago' ? displayDate(item.payment_date) : displayDate(item.due_date)}</span></td>
                <td className="px-3 py-2 text-xs"><span className="font-semibold text-[#4a3413]">{meta?.label || item.category}</span><br /><span className={finMuted}>{FINANCE_GROUPS[meta?.group] || '—'}</span></td>
                <td className="px-3 py-2">
                  <span className="font-medium text-[#4a3413]">{item.description}</span>
                  {item.vendor && <><br /><span className={`text-xs ${finMuted}`}>{item.vendor}</span></>}
                  {item.auto && <span className="ml-2 rounded-full bg-[#eee4cf] px-2 py-0.5 text-[10px] font-bold text-[#6b4310]">Automático</span>}
                  {hasNotes && (
                    <div className="mt-1">
                      <button
                        type="button"
                        onClick={() => setExpandedNotes(prev => ({ ...prev, [item.id]: !prev[item.id] }))}
                        aria-expanded={noteExpanded}
                        data-finance-internal-note-badge
                        className="inline-flex items-center gap-1 rounded-full border border-[#d8bd85] bg-[#fdf3df] px-2 py-0.5 text-[11px] font-semibold text-[#6b4310]"
                      >
                        <MessageSquareText className="h-3 w-3" aria-hidden="true" />
                        Comentário interno
                      </button>
                      <p data-finance-internal-note className={`mt-1 text-xs text-[#5b3a12] ${noteExpanded ? '' : 'line-clamp-2'}`}>
                        {item.notes}
                      </p>
                    </div>
                  )}
                </td>
                {scope === 'vehicle' && <td className="px-3 py-2 text-xs">{item.responsibility === 'repasse' ? 'Abater do repasse' : 'Loja'}</td>}
                <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${ENTRY_STATUS_STYLE[item.status] || ''}`}>{item.status === 'a_pagar' ? 'A pagar' : item.status === 'cancelado' ? 'Estornado' : 'Pago'}</span></td>
                <td className="px-3 py-2">{item.receipt ? <a href={item.receipt.data} target="_blank" rel="noreferrer" aria-label={`Comprovante de ${item.description}`} className="inline-flex text-[#7a4a12]"><FileText className="h-4 w-4" /></a> : <span className={finMuted}>—</span>}</td>
                <td className={`px-3 py-2 text-right font-semibold ${isRevenue ? finPositive : finNegative}`}>{formatBrl(item.amount)}</td>
                <td className="px-3 py-2"><div className="flex flex-wrap gap-1">
                  <button type="button" onClick={() => onEdit(item)} aria-label={`Editar ${item.description}`} className={finGhost}><Pencil className="h-3.5 w-3.5" /></button>
                  {item.status === 'a_pagar' && <button type="button" onClick={() => onPay(item)} aria-label={`Marcar como pago ${item.description}`} className={finGhost}>Pagar</button>}
                  <button type="button" onClick={() => onDuplicate(item)} aria-label={`Duplicar ${item.description}`} className={finGhost}><Copy className="h-3.5 w-3.5" /></button>
                  <button type="button" onClick={() => onDelete(item)} aria-label={`Excluir ${item.description}`} className={finDanger}><Trash2 className="h-3.5 w-3.5" /></button>
                </div></td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>}

    <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-[#efe1c4] bg-[#fffaf0] p-3 text-xs sm:grid-cols-4">
      <div><p className={finMuted}>Total pago</p><p className="font-bold text-[#4a3413]">{formatBrl(paid)}</p></div>
      <div><p className={finMuted}>Total a pagar</p><p className="font-bold text-amber-800">{formatBrl(pending)}</p></div>
      <div><p className={finMuted}>Receitas F&amp;I</p><p className={`font-bold ${finPositive}`}>{formatBrl(revenue)}</p></div>
      <div><p className={finMuted}>Saldo líquido</p><p className={`font-bold ${revenue - paid - pending >= 0 ? finPositive : finNegative}`}>{formatBrl(revenue - paid - pending)}</p></div>
    </div>
  </section>;
}
