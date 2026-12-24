import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AGENDA_PRIORITIES, AGENDA_RECURRENCES, AGENDA_TYPES, BOOKING_STATUSES, TEST_DRIVE_CHECKLIST,
  formatAgendaWhen, labelOf, plural, resolveAgendaSettings,
} from '../../utils/agendaCrm.js';
import { formatPhoneBR } from '../../utils/leadsCrm.js';
import { FormDraftBanner } from '../../components/common/FormDraftBanner.jsx';
import { useFormDraft } from '../../hooks/useFormDraft.js';

export const field = 'mt-1 w-full rounded-xl border border-[#e8d5a8] bg-white px-3 py-2 text-sm text-[#4a3218] outline-none focus:border-[#c9a227]';
export const label = 'text-xs font-semibold uppercase tracking-wide text-[#8a6a3a]';
export const primary = 'min-h-11 rounded-xl bg-[#7a4a12] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#5f3a0e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] focus-visible:ring-offset-2 disabled:opacity-60';
export const secondary = 'min-h-11 rounded-xl border border-[#e8d5a8] bg-[#fffaf0] px-4 py-2 text-sm font-semibold text-[#7a4a12] transition hover:border-[#c9a227] hover:bg-[#f7e7c6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] disabled:opacity-60';
export const ghost = 'min-h-9 rounded-lg border border-[#e8d5a8] bg-white px-3 py-1 text-xs font-semibold text-[#7a4a12] transition hover:border-[#c9a227] hover:bg-[#f7e7c6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] disabled:opacity-60';

export function Sheet({ open, title, subtitle, onClose, children, labelledBy = 'agenda-sheet' }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const onKey = event => { if (event.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!open) return null;
  return <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-3 sm:p-6" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={labelledBy} tabIndex={-1} className="w-full max-w-3xl rounded-2xl border border-[#e8d5a8] bg-[#fffaf0] p-4 shadow-xl sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div><h2 id={labelledBy} className="text-lg font-bold text-[#4a3218]">{title}</h2>{subtitle && <p className="mt-1 text-xs text-[#8a6a3a]">{subtitle}</p>}</div>
        <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg border border-[#e8d5a8] px-2 py-1 text-sm text-[#7a4a12]">✕</button>
      </div>
      <div className="mt-4">{children}</div>
    </div>
  </div>;
}

function LeadPicker({ leads, value, onChange, labelText = 'Contato vinculado (opcional)' }) {
  const [term, setTerm] = useState('');
  const selected = leads.find(lead => String(lead.id) === String(value)) || null;
  const options = useMemo(() => {
    const needle = term.trim().toLowerCase();
    const digits = term.replace(/\D/g, '');
    return leads.filter(lead => {
      if (!needle) return true;
      const haystack = [lead.name, formatPhoneBR(lead.phone), lead.vehicle_title, lead.vehicleName].map(item => String(item || '').toLowerCase()).join(' ');
      return haystack.includes(needle) || (digits.length >= 3 && String(lead.phone || '').replace(/\D/g, '').includes(digits));
    }).slice(0, 8);
  }, [leads, term]);
  return <div>
    <span className={label}>{labelText}</span>
    <input value={term} onChange={event => setTerm(event.target.value)} placeholder="Buscar por nome, telefone ou veículo" aria-label="Buscar contato" className={field} />
    {selected && <p className="mt-1 text-xs text-[#7a5a2e]">Selecionado: {selected.name} · {formatPhoneBR(selected.phone)} <button type="button" onClick={() => onChange('')} className="ml-1 font-semibold text-[#7a4a12] underline">limpar</button></p>}
    <div className="mt-1 max-h-40 overflow-y-auto rounded-xl border border-[#e8d5a8] bg-white">
      {options.length === 0 && <p className="p-2 text-xs text-[#8a6a3a]">Nenhum contato encontrado.</p>}
      {options.map(lead => <button key={lead.id} type="button" onClick={() => { onChange(lead.id); setTerm(''); }} className={`block w-full px-3 py-2 text-left text-xs ${String(lead.id) === String(value) ? 'bg-[#f6e7c1] font-semibold text-[#4a3218]' : 'text-[#4a3218] hover:bg-[#fffaf0]'}`}>
        {lead.name} · {lead.vehicle_title || lead.vehicleName || 'sem veículo'} · {formatPhoneBR(lead.phone)}
      </button>)}
    </div>
  </div>;
}

export function ReminderForm({ open, initial, storeKey = 'default', leads = [], vehicles = [], sellers = [], onClose, onSave, busy }) {
  const [form, setForm] = useState(initial);
  useEffect(() => { if (open) setForm(initial); }, [open]);
  const { hasDraft, quotaWarning, clearDraft, confirmDiscard } = useFormDraft({
    storeKey,
    formId: 'agenda_reminder',
    recordId: initial?.id ?? 'novo',
    value: form,
    baseline: initial,
    enabled: Boolean(open),
    onRestore: restored => setForm({ ...initial, ...restored })
  });
  const update = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const submit = async event => {
    event.preventDefault();
    const ok = await onSave(form);
    if (ok !== false) clearDraft();
  };
  return <Sheet open={open} title={form.id ? 'Editar lembrete / ação' : 'Novo lembrete / ação'} subtitle="Compromissos internos da loja, com contato e veículo opcionais." onClose={onClose} labelledBy="agenda-reminder-title">
    <FormDraftBanner hasDraft={hasDraft} quotaWarning={quotaWarning} onDiscard={() => confirmDiscard(() => setForm(initial))} className="mb-3" />
    <form aria-label="Lembrete da agenda" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <label className={`${label} sm:col-span-2`}>Título<input name="title" required maxLength={200} value={form.title} onChange={event => update('title', event.target.value)} placeholder="Ex.: conferir preços dos anúncios" className={field} /></label>
      <label className={label}>Tipo / Categoria<select name="type" value={form.type} onChange={event => update('type', event.target.value)} className={field}>{AGENDA_TYPES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <label className={label}>Data e hora<input name="due_at" type="datetime-local" required value={form.due_at} onChange={event => update('due_at', event.target.value)} className={field} /></label>
      <label className={label}>Duração (min)<input name="durationMinutes" type="number" min="15" max="240" step="15" value={form.durationMinutes} onChange={event => update('durationMinutes', event.target.value)} className={field} /></label>
      <label className={label}>Responsável<select name="seller" value={form.seller} onChange={event => update('seller', event.target.value)} className={field}><option value="">Não atribuído</option>{sellers.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
      <label className={label}>Prioridade<select name="priority" value={form.priority} onChange={event => update('priority', event.target.value)} className={field}>{AGENDA_PRIORITIES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <label className={label}>Recorrência<select name="recurrence" value={form.recurrence} onChange={event => update('recurrence', event.target.value)} className={field}>{AGENDA_RECURRENCES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <div className="sm:col-span-2"><LeadPicker leads={leads} value={form.leadId} onChange={value => update('leadId', value)} /></div>
      <label className={`${label} sm:col-span-2`}>Veículo vinculado (opcional)<select name="vehicleId" value={form.vehicleId} onChange={event => update('vehicleId', event.target.value)} className={field}><option value="">Sem veículo</option>{vehicles.map(vehicle => <option key={vehicle.id} value={vehicle.id}>{vehicle.title || vehicle.nome} · {vehicle.plate || 'sem placa'}</option>)}</select></label>
      <label className={`${label} sm:col-span-2`}>Observações<textarea name="notes" rows={2} maxLength={1000} value={form.notes} onChange={event => update('notes', event.target.value)} className={field} /></label>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button type="submit" disabled={busy} className={primary}>Salvar lembrete</button>
        <button type="button" onClick={onClose} className={secondary}>Cancelar</button>
      </div>
    </form>
  </Sheet>;
}

export function SettingsForm({ open, settings, onClose, onSave }) {
  const [form, setForm] = useState(settings);
  useEffect(() => { if (open) setForm(settings); }, [open]);
  const update = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const toggleDay = day => setForm(current => ({ ...current, workdays: current.workdays.includes(day) ? current.workdays.filter(item => item !== day) : [...current.workdays, day].sort((a, b) => a - b) }));
  const days = [['1', 'Seg'], ['2', 'Ter'], ['3', 'Qua'], ['4', 'Qui'], ['5', 'Sex'], ['6', 'Sáb'], ['0', 'Dom']];
  return <Sheet open={open} title="Configurações da Agenda" subtitle="Nada aqui fica travado no código: meta de SLA, horário da loja e duração padrão são da loja." onClose={onClose} labelledBy="agenda-settings-title">
    <form aria-label="Configurações da agenda" onSubmit={event => { event.preventDefault(); onSave(resolveAgendaSettings(form)); }} className="grid gap-3 sm:grid-cols-2">
      <label className={label}>Meta de SLA (min)<input name="slaMinutes" type="number" min="1" max="1440" value={form.slaMinutes} onChange={event => update('slaMinutes', event.target.value)} className={field} /></label>
      <label className={label}>Duração padrão de visita (min)<input name="visitDurationMinutes" type="number" min="15" max="240" step="15" value={form.visitDurationMinutes} onChange={event => update('visitDurationMinutes', event.target.value)} className={field} /></label>
      <label className={label}>Abertura<input name="openTime" type="time" value={form.openTime} onChange={event => update('openTime', event.target.value)} className={field} /></label>
      <label className={label}>Fechamento<input name="closeTime" type="time" value={form.closeTime} onChange={event => update('closeTime', event.target.value)} className={field} /></label>
      <label className={label}>Alerta de consignação (dias antes)<input name="consignmentAlertDays" type="number" min="0" max="90" value={form.consignmentAlertDays} onChange={event => update('consignmentAlertDays', event.target.value)} className={field} /></label>
      <fieldset className="sm:col-span-2"><legend className={label}>Dias de funcionamento</legend><div className="mt-1 flex flex-wrap gap-2">{days.map(([value, text]) => <label key={value} className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-xs ${form.workdays.includes(Number(value)) ? 'border-[#c9a227] bg-[#f6e7c1] text-[#4a3218]' : 'border-[#e8d5a8] text-[#8a6a3a]'}`}><input type="checkbox" checked={form.workdays.includes(Number(value))} onChange={() => toggleDay(Number(value))} />{text}</label>)}</div></fieldset>
      <p className="rounded-xl border border-[#e8d5a8] bg-white p-3 text-xs text-[#7a5a2e] sm:col-span-2">Os alertas aparecem apenas dentro do sistema enquanto o painel estiver aberto. Não há envio de push nem integração com Google Calendar: use o arquivo .ics e o link de WhatsApp para levar o compromisso para fora.</p>
      <div className="flex flex-wrap gap-2 sm:col-span-2"><button type="submit" className={primary}>Salvar configurações</button><button type="button" onClick={onClose} className={secondary}>Cancelar</button></div>
    </form>
  </Sheet>;
}

export function BookingForm({ open, initial, storeKey = 'default', leads = [], vehicles = [], sellers = [], settings, conflicts = [], onClose, onSave, busy }) {
  const [form, setForm] = useState(initial);
  useEffect(() => { if (open) setForm(initial); }, [open]);
  const { hasDraft, quotaWarning, clearDraft, confirmDiscard } = useFormDraft({
    storeKey,
    formId: 'agenda_booking',
    recordId: initial?.id ?? 'novo',
    value: form,
    baseline: initial,
    enabled: Boolean(open),
    onRestore: restored => setForm({ ...initial, ...restored })
  });
  const update = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const toggleCheck = key => setForm(current => ({ ...current, checklist: { ...current.checklist, [key]: !current.checklist[key] } }));
  return <Sheet open={open} title={form.id ? 'Editar visita / test-drive' : 'Agendar visita / test-drive'} subtitle="Agendamento manual feito por WhatsApp, telefone ou balcão." onClose={onClose} labelledBy="agenda-booking-title">
    <FormDraftBanner hasDraft={hasDraft} quotaWarning={quotaWarning} onDiscard={() => confirmDiscard(() => setForm(initial))} className="mb-3" />
    <form aria-label="Agendamento de visita" onSubmit={async event => { event.preventDefault(); const ok = await onSave(form); if (ok !== false) clearDraft(); }} className="grid gap-3 sm:grid-cols-2">
      <label className={label}>Tipo<select name="type" value={form.type} onChange={event => update('type', event.target.value)} className={field}><option value="visita">Visita</option><option value="test_drive">Test-drive</option></select></label>
      <label className={label}>Data e hora<input name="starts_at" type="datetime-local" required value={form.starts_at} onChange={event => update('starts_at', event.target.value)} className={field} /></label>
      <label className={label}>Duração (min)<input name="durationMinutes" type="number" min="15" max="240" step="15" value={form.durationMinutes} onChange={event => update('durationMinutes', event.target.value)} className={field} /></label>
      <label className={label}>Responsável<select name="seller" value={form.seller} onChange={event => update('seller', event.target.value)} className={field}><option value="">Não atribuído</option>{sellers.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
      <label className={label}>Veículo<select name="vehicleId" value={form.vehicleId} onChange={event => update('vehicleId', event.target.value)} className={field}><option value="">Sem veículo</option>{vehicles.map(vehicle => <option key={vehicle.id} value={vehicle.id}>{vehicle.title || vehicle.nome} · {vehicle.plate || 'sem placa'}</option>)}</select></label>
      <label className={label}>Status<select name="status" value={form.status} onChange={event => update('status', event.target.value)} className={field}>{BOOKING_STATUSES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <div className="sm:col-span-2"><LeadPicker leads={leads} value={form.leadId} onChange={value => update('leadId', value)} /></div>
      {form.type === 'test_drive' && <fieldset className="sm:col-span-2"><legend className={label}>Checklist de segurança do test-drive</legend><div className="mt-1 grid gap-2">{TEST_DRIVE_CHECKLIST.map(item => <label key={item.id} className="flex items-center gap-2 text-xs text-[#4a3218]"><input type="checkbox" checked={Boolean(form.checklist?.[item.id])} onChange={() => toggleCheck(item.id)} />{item.label}</label>)}</div><p className="mt-1 text-[11px] text-[#8a6a3a]">A CNH é conferida no local; o número do documento não é exibido na listagem.</p></fieldset>}
      {conflicts.length > 0 && <div data-agenda-conflict role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-800 sm:col-span-2"><p className="font-semibold">Conflito de agenda</p><ul className="mt-1 list-disc pl-4">{conflicts.map(item => <li key={item.code}>{item.message}</li>)}</ul></div>}
      <div className="flex flex-wrap gap-2 sm:col-span-2"><button type="submit" disabled={busy || conflicts.length > 0} className={primary}>Salvar agendamento</button><button type="button" onClick={onClose} className={secondary}>Cancelar</button></div>
    </form>
  </Sheet>;
}

export function CompleteSheet({ open, item, onClose, onComplete, busy }) {
  const [mode, setMode] = useState('proxima');
  const [nextAt, setNextAt] = useState('');
  const [nextType, setNextType] = useState('retorno_lead');
  const [stage, setStage] = useState('');
  useEffect(() => {
    if (!open) return;
    setMode('proxima');
    setNextAt('');
    setNextType('retorno_lead');
    setStage('');
  }, [open, item?.id]);
  if (!item) return null;
  return <Sheet open={open} title="Concluir compromisso" subtitle={item.title} onClose={onClose} labelledBy="agenda-complete-title">
    <div data-agenda-complete className="space-y-3">
      <p className="text-sm text-[#4a3218]">Deseja agendar a próxima ação?</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setMode('proxima')} className={mode === 'proxima' ? primary : secondary}>Agendar próxima ação</button>
        <button type="button" onClick={() => setMode('estagio')} className={mode === 'estagio' ? primary : secondary}>Atualizar estágio do funil</button>
        <button type="button" onClick={() => setMode('apenas')} className={mode === 'apenas' ? primary : secondary}>Apenas concluir</button>
      </div>
      {mode === 'proxima' && <div className="grid gap-2 sm:grid-cols-2">
        <label className={label}>Tipo<select value={nextType} onChange={event => setNextType(event.target.value)} className={field}>{AGENDA_TYPES.map(type => <option key={type.id} value={type.id}>{type.label}</option>)}</select></label>
        <label className={label}>Data e hora<input type="datetime-local" value={nextAt} onChange={event => setNextAt(event.target.value)} className={field} /></label>
      </div>}
      {mode === 'estagio' && <div className="grid gap-2 sm:grid-cols-2">
        <label className={label}>Novo estágio<select value={stage} onChange={event => setStage(event.target.value)} className={field}><option value="">Selecione</option><option value="visita">Visita / Test-drive</option><option value="proposta">Proposta / Negociação</option><option value="ganho">Ganho</option><option value="perdido">Perdido</option></select></label>
        <p className="self-end text-xs text-[#8a6a3a]">Ganho e Perdido pedem os campos obrigatórios em Contatos e propostas.</p>
      </div>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => onComplete({ mode, nextAt, nextType, stage })} className={primary}>Confirmar conclusão</button>
        <button type="button" onClick={onClose} className={secondary}>Cancelar</button>
      </div>
    </div>
  </Sheet>;
}

export function RescheduleSheet({ open, item, onClose, onSave, busy }) {
  const [when, setWhen] = useState('');
  const [reason, setReason] = useState('');
  useEffect(() => { if (open) { setWhen(''); setReason(''); } }, [open, item?.id]);
  if (!item) return null;
  return <Sheet open={open} title="Reagendar compromisso" subtitle={formatAgendaWhen(item.at)} onClose={onClose} labelledBy="agenda-reschedule-title">
    <form aria-label="Reagendar compromisso" onSubmit={event => { event.preventDefault(); onSave({ when, reason }); }} className="grid gap-3 sm:grid-cols-2">
      <label className={label}>Nova data e hora<input name="when" type="datetime-local" required value={when} onChange={event => setWhen(event.target.value)} className={field} /></label>
      <label className={label}>Motivo (opcional)<input name="reason" maxLength={200} value={reason} onChange={event => setReason(event.target.value)} className={field} /></label>
      <div className="flex flex-wrap gap-2 sm:col-span-2"><button type="submit" disabled={busy} className={primary}>Salvar novo horário</button><button type="button" onClick={onClose} className={secondary}>Cancelar</button></div>
    </form>
  </Sheet>;
}

export function CancelSheet({ open, item, onClose, onSave, busy }) {
  const [reason, setReason] = useState('');
  useEffect(() => { if (open) setReason(''); }, [open, item?.id]);
  if (!item) return null;
  return <Sheet open={open} title="Cancelar compromisso" subtitle={item.title} onClose={onClose} labelledBy="agenda-cancel-title">
    <form aria-label="Cancelar compromisso" onSubmit={event => { event.preventDefault(); onSave({ reason }); }} className="grid gap-3">
      <label className={label}>Motivo do cancelamento<input name="reason" required maxLength={200} value={reason} onChange={event => setReason(event.target.value)} className={field} /></label>
      <div className="flex flex-wrap gap-2"><button type="submit" disabled={busy || !reason.trim()} className={primary}>Confirmar cancelamento</button><button type="button" onClick={onClose} className={secondary}>Voltar</button></div>
    </form>
  </Sheet>;
}

export function NextActionForm({ lead, sellers = [], onSave, busy }) {
  const [type, setType] = useState('retorno_lead');
  const [when, setWhen] = useState(() => {
    const date = new Date(lead?.next_action_at || '');
    return Number.isFinite(date.getTime()) ? new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
  });
  const [seller, setSeller] = useState(lead?.assignedTo || '');
  const [priority, setPriority] = useState(lead?.next_action_priority || 'normal');
  const [notes, setNotes] = useState(lead?.next_action || '');
  const [feedback, setFeedback] = useState('');
  const submit = async event => {
    event.preventDefault();
    if (!when || !Number.isFinite(Date.parse(when))) return setFeedback('Informe a data e a hora.');
    const result = await onSave({ type, when, seller, priority, notes });
    setFeedback(result || 'Próxima ação salva.');
  };
  return <form aria-label="Próxima ação do contato" onSubmit={submit} className="mt-3 grid gap-2 sm:grid-cols-2">
    <label className={label}>Tipo de ação<select name="type" value={type} onChange={event => setType(event.target.value)} className={field}>{AGENDA_TYPES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
    <label className={label}>Data e hora<input name="when" type="datetime-local" value={when} onChange={event => setWhen(event.target.value)} className={field} /></label>
    <label className={label}>Responsável<select name="seller" value={seller} onChange={event => setSeller(event.target.value)} className={field}><option value="">Não atribuído</option>{sellers.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
    <label className={label}>Prioridade<select name="priority" value={priority} onChange={event => setPriority(event.target.value)} className={field}>{AGENDA_PRIORITIES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
    <label className={`${label} sm:col-span-2`}>Observações<input name="notes" maxLength={200} value={notes} onChange={event => setNotes(event.target.value)} placeholder="Ex.: retornar com a contraproposta" className={field} /></label>
    <div className="flex flex-wrap gap-2 sm:col-span-2"><button type="submit" disabled={busy} className={primary}>Salvar próxima ação</button><button type="button" onClick={() => onSave(null)} className={secondary}>Remover</button></div>
    {feedback && <p role="status" className="text-xs text-[#7a5a2e] sm:col-span-2">{feedback}</p>}
  </form>;
}

export function slaSummary(count, targetMinutes) {
  return `${plural(count, 'contato novo', 'contatos novos')} acima da meta de ${targetMinutes} min`;
}

export { labelOf };
