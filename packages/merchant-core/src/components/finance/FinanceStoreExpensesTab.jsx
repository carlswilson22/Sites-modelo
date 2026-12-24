import React, { useState } from 'react';
import { Plus, Store } from 'lucide-react';
import { formatBrl, summarizeStoreExpenses } from '../../utils/financeLedger.js';
import { FinanceEntryForm, blankEntry } from './FinanceEntryForm.jsx';
import { FinanceLedgerTable } from './FinanceLedgerTable.jsx';
import { finCard, finMuted, finPrimary, finSubCard } from './financeTheme.js';

export function FinanceStoreExpensesTab({ storeKey = 'default', entries = [], onSave, onDelete, onPay, onExport, saving = false }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const summary = summarizeStoreExpenses(entries);

  const submit = async payload => {
    await onSave(payload, editing?.id ?? null);
    setOpen(false);
    setEditing(null);
  };

  return <div className="space-y-4" data-finance-store>
    <section className={finCard}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[#8a6a3a]"><Store className="h-4 w-4" />Despesas da loja (fixas)</h2>
          <p className={`mt-1 text-xs ${finMuted}`}>Aluguel, folha fixa, sistemas, utilidades e demais contas administrativas. Alimentam a DRE sem entrar no custo de um carro.</p>
        </div>
        <button type="button" onClick={() => { setEditing(null); setOpen(true); }} className={finPrimary}><Plus className="h-4 w-4" />Novo lançamento</button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className={finSubCard}><p className={`text-xs ${finMuted}`}>Total pago</p><p className="text-lg font-black text-[#7a4a12]">{formatBrl(summary.paid)}</p></div>
        <div className={finSubCard}><p className={`text-xs ${finMuted}`}>A pagar</p><p className="text-lg font-black text-[#6b4310]">{formatBrl(summary.pending)}</p></div>
        <div className={finSubCard}><p className={`text-xs ${finMuted}`}>Recorrentes/mês</p><p className="text-lg font-black text-[#4a3413]">{formatBrl(summary.recurring)}</p></div>
        <div className={finSubCard}><p className={`text-xs ${finMuted}`}>Total do período</p><p className="text-lg font-black text-[#4a3413]">{formatBrl(summary.total)}</p></div>
      </div>
      <p className={`mt-3 text-xs ${finMuted}`}>Regra anti-duplicação: estes lançamentos substituem a lista manual de despesas fixas da DRE enquanto houver registros aqui. Comissões apuradas na DRE não devem ser lançadas novamente.</p>
    </section>

    {open && <section className={finCard} data-finance-form>
      <h2 className="mb-3 text-lg font-semibold text-[#4a3413]">{editing ? 'Editar lançamento' : 'Novo lançamento da loja'}</h2>
      <FinanceEntryForm storeKey={storeKey} recordId={editing?.id ?? 'novo'} scope="store" initial={editing ? { ...blankEntry('store'), ...editing, notes: editing.notes || '', amount: formatBrl(editing.amount).replace('R$', '').trim() } : blankEntry('store')}
        onSubmit={submit} onCancel={() => { setOpen(false); setEditing(null); }} saving={saving} />
    </section>}

    <FinanceLedgerTable scope="store" entries={entries} onExport={onExport}
      onEdit={item => { setEditing(item); setOpen(true); }}
      onPay={item => onPay(item)} onDuplicate={item => onSave({ ...item, id: undefined, description: `${item.description} (cópia)` }, null)}
      onDelete={item => onDelete(item)} />
  </div>;
}
