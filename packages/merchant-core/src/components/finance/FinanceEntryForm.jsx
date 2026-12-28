import React, { useMemo, useRef, useState } from 'react';
import { Paperclip, Save, X } from 'lucide-react';
import {
  ACQUISITION_ROLES, FINANCE_CATEGORIES, FINANCE_KINDS, PAYMENT_METHODS, PAYMENT_STATUS, RESPONSIBILITIES,
  formatBrl, maskAmountInput, parseAmount, validateEntry
} from '../../utils/financeLedger.js';
import { useFormDraft } from '../../hooks/useFormDraft.js';
import { FormDraftBanner } from '../common/FormDraftBanner.jsx';
import { storeIsoDate } from '../../utils/exportNaming.js';
import { finField, finHint, finLabel, finPrimary, finSecondary } from './financeTheme.js';

const today = () => storeIsoDate();
const MAX_RECEIPT = 1.5 * 1024 * 1024;

export function blankEntry(scope = 'vehicle') {
  return {
    kind: 'custo', category: scope === 'store' ? 'aluguel' : 'preparacao', description: '', vendor: '',
    amount: '', competence_date: today(), status: 'pago', due_date: '', payment_date: today(),
    payment_method: 'PIX', invoice_number: '', receipt: null, notes: '', responsibility: 'loja',
    acquisition_role: 'principal', auto: false, recurring: false
  };
}

export function FinanceEntryForm({
  storeKey = 'default',
  recordId = 'novo',
  scope = 'vehicle',
  vehicleId = null,
  consigned = false,
  initial,
  onSubmit,
  onCancel,
  saving = false
}) {
  const baseline = useMemo(() => initial || blankEntry(scope), [initial, scope]);
  const [form, setForm] = useState(() => baseline);
  const [error, setError] = useState('');
  const fileRef = useRef(null);
  const set = patch => setForm(current => ({ ...current, ...patch }));
  const categories = Object.entries(FINANCE_CATEGORIES)
    .filter(([, meta]) => (scope === 'store' ? meta.group === 'fixa' : meta.group !== 'fixa'));

  const draft = useFormDraft({
    storeKey,
    formId: `finance_${scope}`,
    recordId: `${vehicleId || 'store'}_${recordId || 'novo'}`,
    value: form,
    baseline,
    onRestore: restored => setForm({ ...baseline, ...restored })
  });

  const submit = async event => {
    event.preventDefault();
    try {
      const clean = validateEntry(form, { vehicleId: scope === 'store' ? null : vehicleId, consigned });
      setError('');
      await onSubmit(clean);
      draft.clearDraft();
    } catch (failure) {
      setError(failure.message);
    }
  };

  const handleCancel = () => {
    draft.clearDraft();
    onCancel?.();
  };

  const attach = file => {
    if (!file) return;
    if (file.size > MAX_RECEIPT) { setError('O comprovante deve ter no máximo 1,5 MB.'); return; }
    const reader = new FileReader();
    reader.onload = () => set({ receipt: { name: file.name, type: file.type, size: file.size, data: String(reader.result) } });
    reader.onerror = () => setError('Não foi possível ler o comprovante selecionado.');
    reader.readAsDataURL(file);
  };

  return <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
    <div className="sm:col-span-2">
      <FormDraftBanner
        hasDraft={draft.hasDraft}
        quotaWarning={draft.quotaWarning}
        onDiscard={() => draft.discardDraft(() => setForm(baseline))}
      />
    </div>
    <label className={finLabel}>Tipo de lançamento
      <select value={form.kind} onChange={event => set({ kind: event.target.value })} className={finField}>
        {FINANCE_KINDS.filter(kind => scope === 'store' ? kind.id !== 'aquisicao' : true)
          .map(kind => <option key={kind.id} value={kind.id}>{kind.label}</option>)}
      </select>
      <span className={finHint}>{FINANCE_KINDS.find(kind => kind.id === form.kind)?.hint}</span>
    </label>
    <label className={finLabel}>Categoria (plano de contas da DRE)
      <select value={form.category} onChange={event => set({ category: event.target.value })} className={finField}>
        {categories.map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
      </select>
    </label>
    <label className={`${finLabel} sm:col-span-2`}>Descrição *
      <input required maxLength={300} value={form.description} onChange={event => set({ description: event.target.value })} className={finField} placeholder="Ex.: aquisição do veículo, revisão de entrega, aluguel do pátio" />
    </label>
    <label className={finLabel}>Fornecedor / Beneficiário
      <input maxLength={160} value={form.vendor} onChange={event => set({ vendor: event.target.value })} className={finField} placeholder="Oficina, estética, despachante, locador" />
    </label>
    <label className={finLabel}>Valor (R$) *
      <input required inputMode="numeric" value={form.amount} onChange={event => set({ amount: maskAmountInput(event.target.value) })} className={finField} placeholder="0,00" />
      <span className={finHint}>{form.amount ? formatBrl(parseAmount(form.amount)) : 'Máscara BRL aplicada automaticamente.'}</span>
    </label>
    <label className={finLabel}>Data de competência *
      <input required type="date" value={form.competence_date} onChange={event => set({ competence_date: event.target.value })} className={finField} />
    </label>
    <label className={finLabel}>Status de pagamento
      <select value={form.status} onChange={event => set({ status: event.target.value })} className={finField}>
        {PAYMENT_STATUS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
    </label>
    {form.status === 'a_pagar' && <label className={finLabel}>Data de vencimento *
      <input required type="date" value={form.due_date} onChange={event => set({ due_date: event.target.value })} className={finField} />
    </label>}
    {form.status === 'pago' && <>
      <label className={finLabel}>Data de pagamento *
        <input required type="date" value={form.payment_date} onChange={event => set({ payment_date: event.target.value })} className={finField} />
      </label>
      <label className={finLabel}>Forma de pagamento / Conta
        <select value={form.payment_method} onChange={event => set({ payment_method: event.target.value })} className={finField}>
          {PAYMENT_METHODS.map(method => <option key={method} value={method}>{method}</option>)}
        </select>
      </label>
    </>}
    <label className={finLabel}>Nº Nota Fiscal / Recibo
      <input maxLength={60} value={form.invoice_number} onChange={event => set({ invoice_number: event.target.value })} className={finField} />
    </label>
    <div className={finLabel}>Anexar comprovante
      <div className="mt-1 flex items-center gap-2">
        <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={event => attach(event.target.files?.[0])} />
        <button type="button" onClick={() => fileRef.current?.click()} className={finSecondary}><Paperclip className="h-4 w-4" />Selecionar</button>
        {form.receipt && <button type="button" onClick={() => set({ receipt: null })} className={finSecondary} aria-label="Remover comprovante"><X className="h-4 w-4" /></button>}
      </div>
      {form.receipt && <span className={finHint}>{form.receipt.name} · {(form.receipt.size / 1024).toFixed(0)} KB</span>}
    </div>
    {form.kind === 'aquisicao' && <label className={finLabel}>Papel da aquisição
      <select value={form.acquisition_role} onChange={event => set({ acquisition_role: event.target.value })} className={finField}>
        {ACQUISITION_ROLES.map(role => <option key={role.id} value={role.id}>{role.label}</option>)}
      </select>
    </label>}
    {consigned && <label className={finLabel}>Responsabilidade do gasto
      <select value={form.responsibility} onChange={event => set({ responsibility: event.target.value })} className={finField}>
        {RESPONSIBILITIES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
      <span className={finHint}>Gastos abatidos do repasse não reduzem a receita líquida da loja.</span>
    </label>}
    {form.category === 'comissao_dsr' && <label className="flex items-start gap-2 text-sm text-[#5b3a12] sm:col-span-2">
      <input type="checkbox" checked={form.auto} onChange={event => set({ auto: event.target.checked })} className="mt-1 h-4 w-4 accent-[#7a4a12]" />
      <span>Automático — já calculada na aba DRE &amp; Comissionamento<span className={finHint}>Marcado como automático, o lançamento não entra em dobro no CMV nem nas despesas variáveis da DRE.</span></span>
    </label>}
    {scope === 'store' && <label className="flex items-start gap-2 text-sm text-[#5b3a12] sm:col-span-2">
      <input type="checkbox" checked={form.recurring} onChange={event => set({ recurring: event.target.checked })} className="mt-1 h-4 w-4 accent-[#7a4a12]" />
      <span>Recorrente mensal<span className={finHint}>Gera provisão “A pagar” para o próximo mês ao salvar.</span></span>
    </label>}
    <label className={`${finLabel} sm:col-span-2`}>Comentário interno (uso exclusivo da equipe)
      <textarea rows={2} maxLength={500} aria-label="Comentário interno" value={form.notes || ''} onChange={event => set({ notes: event.target.value })} className={finField} placeholder="Anote detalhes internos de negociação/oficina. Nunca sai em fichas ou PDFs de cliente." />
    </label>
    {error && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-700 sm:col-span-2">{error}</p>}
    <div className="flex justify-end gap-3 sm:col-span-2">
      <button type="button" onClick={handleCancel} className={finSecondary}>Cancelar</button>
      <button type="submit" disabled={saving} className={finPrimary}><Save className="h-4 w-4" />{saving ? 'Salvando…' : 'Salvar lançamento'}</button>
    </div>
  </form>;
}
