import React, { useEffect, useMemo, useRef, useState } from 'react';
import { storeSync } from '../services/storeSync';
import { reminders } from '../services/reminders';
import { apiClient } from '../services/apiClient';
import {
  AGENDA_SOURCES, AGENDA_STATUSES, AGENDA_TYPES, agendaKpis, buildAgendaItems, buildIcs,
  calendarCells, confirmationMessage, detectConflicts, filterAgendaItems, formatAgendaDay, formatAgendaTime,
  formatAgendaWhen, groupAgendaItems, labelOf, monthDays, nextOccurrence, plural, readAgendaSettings,
  resolveAgendaSettings, sellerOf, slaContacts, slaHeadline, stageLabelOf, suggestionMessage, vehicleOfLead, weekDays, whatsappHref,
  writeAgendaSettings,
} from '../utils/agendaCrm.js';
import { appendHistory, formatPhoneBR, markFirstResponse } from '../utils/leadsCrm.js';
import { buildExportFilename } from '../utils/exportNaming.js';
import {
  BookingForm, CancelSheet, CompleteSheet, NextActionForm, ReminderForm, RescheduleSheet, SettingsForm,
  field, ghost, label, primary, secondary,
} from './agenda/AgendaForms.jsx';

const emptyReminder = () => ({
  title: '', type: 'retorno_lead', due_at: '', durationMinutes: 30, seller: '', priority: 'normal',
  recurrence: 'unica', leadId: '', vehicleId: '', notes: '', source: 'crm', status: 'pendente',
});
const emptyBooking = () => ({
  type: 'visita', starts_at: '', durationMinutes: 45, seller: '', vehicleId: '', leadId: '',
  status: 'solicitada', checklist: {}, source: 'visita',
});
const toLocalInput = value => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
};

export function AgendaView({ storeKey, vehicles = [], dealership = {} }) {
  const [leads, setLeads] = useState(() => storeSync.getLeads(storeKey));
  const [items, setItems] = useState([]);
  const [consignments, setConsignments] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [settings, setSettings] = useState(() => readAgendaSettings(storeKey));
  const [now, setNow] = useState(() => new Date());
  const [view, setView] = useState('prioridades');
  const [calendarMode, setCalendarMode] = useState('semana');
  const [cursor, setCursor] = useState(() => new Date());
  const [filters, setFilters] = useState({ seller: 'todos', type: 'todos', status: 'pendentes', search: '', source: 'todos', vehicle: 'todos' });
  const [kpiFilter, setKpiFilter] = useState('');
  const [slaOpen, setSlaOpen] = useState(false);
  const [selectedLead, setSelectedLead] = useState('');
  const [leadSearch, setLeadSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [reminderForm, setReminderForm] = useState(null);
  const [bookingForm, setBookingForm] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [completeTarget, setCompleteTarget] = useState(null);
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);

  const refresh = async () => {
    try { setItems(await reminders.list(storeKey)); setError(''); }
    catch (failure) { setError(failure.message || 'Não foi possível carregar os lembretes.'); }
  };

  useEffect(() => {
    setLeads(storeSync.getLeads(storeKey));
    setSettings(readAgendaSettings(storeKey));
    refresh();
    try { setExpenses(storeSync.getRecords(storeKey, 'expenses')); } catch { setExpenses([]); }
    let active = true;
    apiClient.getConsignments(storeKey, vehicles)
      .then(list => { if (active) setConsignments(Array.isArray(list) ? list : []); })
      .catch(() => { if (active) setConsignments([]); });
    const unsubscribe = storeSync.subscribe(storeKey, detail => {
      if (detail.type === 'LEADS_UPDATED') setLeads(detail.leads);
      if (detail.type === 'REMINDERS_UPDATED') setItems(detail.reminders);
    });
    const onStorage = event => { if (event.key === `store_reminders_${storeKey}`) refresh(); };
    window.addEventListener('storage', onStorage);
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => { active = false; unsubscribe(); window.removeEventListener('storage', onStorage); clearInterval(timer); };
  }, [storeKey, vehicles]);

  const sellers = useMemo(() => {
    const names = new Set();
    leads.forEach(lead => { const name = sellerOf(lead); if (name) names.add(name); });
    items.forEach(item => { if (item.seller) names.add(item.seller); });
    return [...names].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [leads, items]);

  const allItems = useMemo(() => buildAgendaItems({ leads, vehicles, reminders: items, consignments, expenses, settings }), [leads, vehicles, items, consignments, expenses, settings]);
  const kpis = useMemo(() => agendaKpis({ items: allItems, leads, settings, now }), [allItems, leads, settings, now]);

  const filtered = useMemo(() => {
    let list = filterAgendaItems(allItems, filters);
    if (filters.vehicle !== 'todos') list = list.filter(item => String(item.vehicleId) === String(filters.vehicle));
    if (kpiFilter === 'atrasados') list = list.filter(item => item.at < now.getTime() && !['concluido', 'cancelado'].includes(item.status));
    if (kpiFilter === 'hoje') {
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
      list = list.filter(item => item.at >= now.getTime() && item.at < end);
    }
    if (kpiFilter === 'visitas') list = list.filter(item => ['visita', 'test_drive'].includes(item.type));
    return list;
  }, [allItems, filters, kpiFilter, now]);

  const groups = useMemo(() => groupAgendaItems(filtered, now), [filtered, now]);
  const bookings = useMemo(() => allItems.filter(item => ['visita', 'test_drive'].includes(item.type) && item.editable), [allItems]);
  const completedItems = useMemo(() => allItems.filter(item => item.editable && item.status === 'concluido'), [allItems]);

  const run = async action => {
    if (saving.current) return '';
    saving.current = true; setBusy(true); setError(''); setFeedback('');
    try { return await action(); }
    catch (failure) { setError(failure.message || 'Não foi possível concluir a ação.'); return ''; }
    finally { saving.current = false; setBusy(false); }
  };

  const saveReminder = form => run(async () => {
    if (!String(form.title || '').trim()) throw new Error('Informe o título do lembrete.');
    if (!form.due_at || !Number.isFinite(Date.parse(form.due_at))) throw new Error('Informe a data e a hora.');
    const lead = leads.find(item => String(item.id) === String(form.leadId)) || null;
    const vehicle = vehicles.find(item => String(item.id) === String(form.vehicleId)) || null;
    await reminders.save(storeKey, {
      ...form,
      due_at: new Date(form.due_at).toISOString(),
      durationMinutes: Number(form.durationMinutes) || 30,
      leadId: lead?.id ?? null,
      leadName: lead?.name || '',
      phone: lead?.phone || '',
      vehicleId: vehicle?.id ?? null,
      vehicleTitle: vehicle?.title || vehicle?.nome || '',
      consigned: String(vehicle?.ownership_type || '').toLowerCase().includes('consign'),
      status: form.status || 'pendente',
      completed: false,
    });
    await refresh();
    setReminderForm(null);
    setFeedback('Lembrete salvo na agenda.');
    return 'Lembrete salvo na agenda.';
  });

  const saveBooking = form => run(async () => {
    const candidate = {
      id: form.id ? `reminder-${form.id}` : 'novo',
      type: form.type, at: Date.parse(form.starts_at), durationMinutes: Number(form.durationMinutes) || settings.visitDurationMinutes,
      seller: form.seller, vehicleId: form.vehicleId || null, status: form.status,
    };
    const conflicts = detectConflicts({ candidate, items: allItems, vehicles, settings });
    if (conflicts.length) throw new Error(conflicts[0].message);
    const lead = leads.find(item => String(item.id) === String(form.leadId)) || null;
    const vehicle = vehicles.find(item => String(item.id) === String(form.vehicleId)) || null;
    await reminders.save(storeKey, {
      ...form,
      title: `${form.type === 'test_drive' ? 'Test-drive' : 'Visita'} · ${lead?.name || vehicle?.title || 'cliente'}`,
      due_at: new Date(form.starts_at).toISOString(),
      durationMinutes: Number(form.durationMinutes) || settings.visitDurationMinutes,
      leadId: lead?.id ?? null,
      leadName: lead?.name || '',
      phone: lead?.phone || '',
      vehicleId: vehicle?.id ?? null,
      vehicleTitle: vehicle?.title || vehicle?.nome || '',
      consigned: String(vehicle?.ownership_type || '').toLowerCase().includes('consign'),
      source: 'visita',
      completed: false,
    });
    if (lead && ['confirmada', 'realizada'].includes(form.status)) {
      const updates = { status: 'em_atendimento', stage: 'visita', history: appendHistory(lead, { kind: 'status', previous: lead.status, status: 'visita', note: `Visita ${form.status} na agenda para ${formatAgendaWhen(form.starts_at)}.` }) };
      storeSync.updateLead(storeKey, lead.id, updates);
    }
    await refresh();
    setBookingForm(null);
    setFeedback('Agendamento salvo.');
    return 'Agendamento salvo.';
  });

  const completeItem = (item, payload) => run(async () => {
    if (item.editable) {
      await reminders.save(storeKey, { ...item.raw, completed: true, status: 'concluido' });
    } else if (item.leadId != null) {
      const lead = leads.find(entry => String(entry.id) === String(item.leadId));
      if (lead) storeSync.updateLead(storeKey, lead.id, { next_action: '', next_action_at: null, history: appendHistory(lead, { kind: 'note', status: lead.status, note: `Compromisso concluído na agenda: ${item.title}.` }) });
    }
    if (payload?.mode === 'proxima' && payload.nextAt) {
      const lead = leads.find(entry => String(entry.id) === String(item.leadId)) || null;
      await reminders.save(storeKey, {
        title: `${labelOf(AGENDA_TYPES, payload.nextType, 'Retorno')} · ${item.leadName || item.title}`,
        type: payload.nextType, due_at: new Date(payload.nextAt).toISOString(), durationMinutes: 30,
        seller: item.seller, priority: 'normal', recurrence: 'unica', source: 'crm', status: 'pendente', completed: false,
        leadId: lead?.id ?? null, leadName: lead?.name || item.leadName || '', phone: lead?.phone || item.phone || '',
        vehicleId: item.vehicleId ?? null, vehicleTitle: item.vehicleTitle || '',
      });
    }
    if (payload?.mode === 'estagio' && payload.stage && item.leadId != null) {
      const lead = leads.find(entry => String(entry.id) === String(item.leadId));
      if (lead) storeSync.updateLead(storeKey, lead.id, { status: payload.stage === 'perdido' ? 'perdido' : payload.stage === 'ganho' ? 'ganho' : lead.status, stage: payload.stage === 'visita' || payload.stage === 'proposta' ? payload.stage : lead.stage, history: appendHistory(lead, { kind: 'status', previous: lead.status, status: payload.stage, note: 'Estágio atualizado ao concluir compromisso na agenda.' }) });
    }
    await refresh();
    setCompleteTarget(null);
    setFeedback('Compromisso concluído.');
    return 'Compromisso concluído.';
  });

  const rescheduleItem = (item, payload) => run(async () => {
    if (!payload.when || !Number.isFinite(Date.parse(payload.when))) throw new Error('Informe a nova data e hora.');
    const iso = new Date(payload.when).toISOString();
    if (item.editable) await reminders.save(storeKey, { ...item.raw, due_at: iso, status: 'pendente', completed: false });
    else if (item.leadId != null) {
      const lead = leads.find(entry => String(entry.id) === String(item.leadId));
      if (lead) storeSync.updateLead(storeKey, lead.id, { next_action_at: iso, history: appendHistory(lead, { kind: 'note', status: lead.status, note: `Reagendado para ${formatAgendaWhen(iso)}${payload.reason ? ` — ${payload.reason}` : ''}.` }) });
    }
    await refresh();
    setRescheduleTarget(null);
    setFeedback('Compromisso reagendado.');
    return 'Compromisso reagendado.';
  });

  const cancelItem = (item, payload) => run(async () => {
    if (!String(payload.reason || '').trim()) throw new Error('Informe o motivo do cancelamento.');
    if (item.editable) await reminders.save(storeKey, { ...item.raw, status: 'cancelado', completed: false, notes: `${item.notes || ''} Cancelado: ${payload.reason}`.trim() });
    else if (item.leadId != null) {
      const lead = leads.find(entry => String(entry.id) === String(item.leadId));
      if (lead) storeSync.updateLead(storeKey, lead.id, { next_action: '', next_action_at: null, history: appendHistory(lead, { kind: 'note', status: lead.status, note: `Compromisso cancelado: ${payload.reason}.` }) });
    }
    await refresh();
    setCancelTarget(null);
    setFeedback('Compromisso cancelado.');
    return 'Compromisso cancelado.';
  });

  const saveNextAction = async payload => {
    const lead = leads.find(item => String(item.id) === String(selectedLead));
    if (!lead) return 'Selecione um contato.';
    if (!payload) {
      storeSync.updateLead(storeKey, lead.id, { next_action: '', next_action_at: null, history: appendHistory(lead, { kind: 'note', status: lead.status, note: 'Próxima ação removida pela agenda.' }) });
      return 'Próxima ação removida.';
    }
    const iso = new Date(payload.when).toISOString();
    storeSync.updateLead(storeKey, lead.id, {
      next_action: payload.notes || labelOf(AGENDA_TYPES, payload.type, 'Retorno'),
      next_action_at: iso,
      next_action_type: payload.type,
      next_action_priority: payload.priority,
      ...(payload.seller ? { assignedTo: payload.seller } : {}),
      history: appendHistory(lead, { kind: 'note', status: lead.status, note: `Próxima ação agendada: ${payload.notes || labelOf(AGENDA_TYPES, payload.type, 'Retorno')} em ${formatAgendaWhen(iso)}.` }),
    });
    return 'Próxima ação salva.';
  };

  const assignSeller = (lead, name) => run(async () => {
    storeSync.updateLead(storeKey, lead.id, { assignedTo: name, history: appendHistory(lead, { kind: 'assignment', status: lead.status, previous: sellerOf(lead), assignedTo: name, note: name ? `Vendedor responsável: ${name}.` : 'Contato sem vendedor responsável.' }) });
    setFeedback(name ? `Contato atribuído a ${name}.` : 'Contato sem responsável.');
    return '';
  });

  const markResponded = (lead, channel) => run(async () => {
    storeSync.updateLead(storeKey, lead.id, markFirstResponse(lead, { channel }));
    setFeedback('Primeira resposta registrada.');
    return '';
  });

  const downloadIcs = item => {
    const blob = new Blob([buildIcs([item], { dealership })], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = buildExportFilename({
      dealership,
      storeKey,
      docType: `agenda-${item.id}`,
      ext: 'ics'
    });
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const leadOptions = useMemo(() => {
    const needle = leadSearch.trim().toLowerCase();
    const digits = leadSearch.replace(/\D/g, '');
    return leads.filter(lead => {
      if (!needle) return true;
      const haystack = [lead.name, formatPhoneBR(lead.phone), lead.vehicle_title, lead.vehicleName].map(value => String(value || '').toLowerCase()).join(' ');
      return haystack.includes(needle) || (digits.length >= 3 && String(lead.phone || '').replace(/\D/g, '').includes(digits));
    }).slice(0, 6);
  }, [leads, leadSearch]);

  const selected = leads.find(lead => String(lead.id) === String(selectedLead)) || null;
  const pendingConflicts = bookingForm && Number.isFinite(Date.parse(bookingForm.starts_at || '')) ? detectConflicts({
    candidate: { id: bookingForm.id ? `reminder-${bookingForm.id}` : 'novo', type: bookingForm.type, at: Date.parse(bookingForm.starts_at), durationMinutes: Number(bookingForm.durationMinutes) || settings.visitDurationMinutes, seller: bookingForm.seller, vehicleId: bookingForm.vehicleId || null, status: bookingForm.status },
    items: allItems, vehicles, settings,
  }) : [];

  const renderItem = item => {
    const late = item.at < now.getTime() && !['concluido', 'cancelado'].includes(item.status);
    const type = AGENDA_TYPES.find(entry => entry.id === item.type) || AGENDA_TYPES[0];
    const lead = leads.find(entry => String(entry.id) === String(item.leadId)) || null;
    const message = confirmationMessage({ item, lead, dealership });
    return <li key={item.id} data-agenda-item data-agenda-id={item.id} className={`rounded-xl border bg-white p-3 ${late ? 'border-red-300' : 'border-[#e8d5a8]'}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-xs font-semibold text-[#8a6a3a]"><span aria-hidden="true" className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: type.color }} />{formatAgendaTime(item.at)} · {type.label}</p>
          <p className="mt-1 text-sm font-semibold text-[#4a3218]">{item.title}</p>
          <p className="text-xs text-[#7a5a2e]">
            {item.leadName || 'Sem contato vinculado'}
            {item.vehicleTitle ? ` · ${item.vehicleTitle}` : ''}
            {item.consigned ? ' · Consignado' : item.vehicleTitle ? ' · Próprio' : ''}
            {item.seller ? ` · ${item.seller}` : ' · Sem responsável'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span className="rounded-full border border-[#e8d5a8] bg-[#fffaf0] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#7a4a12]">{labelOf(AGENDA_SOURCES, item.source, 'CRM')}</span>
          <span className="rounded-full border border-[#e8d5a8] px-2 py-0.5 text-[10px] text-[#7a5a2e]">{labelOf(AGENDA_STATUSES, item.status, 'Pendente')}</span>
          {late && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-800">Atrasado</span>}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => setCompleteTarget(item)} className={ghost}>Concluir</button>
        <button type="button" onClick={() => setRescheduleTarget(item)} className={ghost}>Reagendar</button>
        {item.phone && <a href={whatsappHref(item.phone, message)} target="_blank" rel="noreferrer" className={`${ghost} inline-flex items-center`}>WhatsApp</a>}
        {item.editable && <button type="button" onClick={() => setReminderForm({ ...emptyReminder(), ...item.raw, due_at: toLocalInput(item.at), leadId: item.leadId ?? '', vehicleId: item.vehicleId ?? '' })} className={ghost}>Editar</button>}
        <button type="button" onClick={() => setCancelTarget(item)} className={ghost}>Cancelar</button>
        <button type="button" onClick={() => downloadIcs(item)} className={ghost}>Baixar .ics</button>
      </div>
    </li>;
  };

  const column = (key, title, list, tone) => <section data-agenda-column={key} className={`rounded-2xl border bg-white p-4 ${tone}`}>
    <h2 className="flex items-center justify-between font-bold text-[#4a3218]"><span>{title}</span><span className="text-sm text-[#8a6a3a]">({list.length})</span></h2>
    {list.length === 0 ? <p className="mt-3 text-sm text-[#8a6a3a]">Nenhum compromisso.</p> : <ul className="mt-3 space-y-2">{list.map(renderItem)}</ul>}
  </section>;

  const calendarItems = filtered.filter(item => !['cancelado'].includes(item.status));
  const dayCell = (day, compact = false) => {
    const cells = calendarCells(day, settings);
    return <div className="space-y-1">{cells.map(cell => {
      const slot = calendarItems.filter(item => item.at >= cell.at && item.at < cell.at + 3600000);
      return <button key={cell.at} type="button" onClick={() => setReminderForm({ ...emptyReminder(), due_at: toLocalInput(cell.at) })} className={`flex w-full items-start gap-2 rounded-lg border px-2 py-1 text-left text-[11px] ${slot.length ? 'border-[#c9a227] bg-[#fffaf0]' : 'border-dashed border-[#e8d5a8]'}`}>
        <span className="w-10 shrink-0 font-semibold text-[#8a6a3a]">{cell.label}</span>
        <span className="min-w-0 flex-1 text-[#4a3218]">{slot.length ? slot.map(item => item.title).join(' · ') : compact ? '' : 'Livre'}</span>
      </button>;
    })}</div>;
  };

  return <div className="space-y-6" data-merchant-agenda>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-bold text-[#4a3218]">Agenda e próximas ações</h1><p className="mt-1 text-sm text-[#7a5a2e]">Centro de comando da loja: SLA de primeira resposta, compromissos, visitas e test-drives.</p></div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setBookingForm({ ...emptyBooking(), durationMinutes: settings.visitDurationMinutes })} className={secondary}>+ Agendar visita / test-drive</button>
        <button type="button" onClick={() => setReminderForm(emptyReminder())} className={primary}>+ Novo lembrete / ação</button>
        <button type="button" onClick={() => setSettingsOpen(true)} className={secondary}>Configurações</button>
      </div>
    </div>
    {error && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {feedback && <p role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">{feedback}</p>}

    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {[['sla', 'SLA vencido', kpis.sla, 'Contatos novos acima da meta'], ['atrasados', 'Atrasados', kpis.atrasados, 'Compromissos vencidos'], ['hoje', 'Hoje', kpis.hoje, 'Pendentes para hoje'], ['visitas', 'Visitas a confirmar', kpis.visitas, 'Solicitações pendentes']].map(([id, title, value, hint]) => <button key={id} type="button" data-agenda-kpi={id} onClick={() => setKpiFilter(current => current === id ? '' : id)} className={`rounded-2xl border bg-white p-3 text-left transition hover:border-[#c9a227] hover:bg-[#fdf3df] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] ${kpiFilter === id ? 'border-[#c9a227] ring-1 ring-[#c9a227]' : id === 'sla' && value ? 'border-red-300' : 'border-[#e8d5a8]'}`}>
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8a6a3a]">{title}</p>
        <p className={`mt-1 text-2xl font-bold ${id === 'sla' && value ? 'text-red-700' : 'text-[#4a3218]'}`}>{value}</p>
        <p className="text-[11px] text-[#8a6a3a]">{hint}</p>
      </button>)}
    </div>

    <section data-agenda-sla className={`rounded-2xl border bg-white p-4 ${kpis.sla ? 'border-red-300' : 'border-[#e8d5a8]'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className={`font-bold ${kpis.sla ? 'text-red-800' : 'text-[#4a3218]'}`}>{slaHeadline(kpis.sla, settings.slaMinutes)}</h2>
          <p className="text-xs text-[#8a6a3a]">Meta de {settings.slaMinutes} min · {plural(kpis.slaContacts.length, 'contato aguardando', 'contatos aguardando')} primeira resposta</p>
        </div>
        {kpis.sla > 0 && <button type="button" onClick={() => setSlaOpen(value => !value)} className={secondary}>{slaOpen ? 'Ocultar' : 'Ver todos'}</button>}
      </div>
      {slaOpen && kpis.slaContacts.length > 0 && <ul className="mt-3 space-y-2">
        {kpis.slaContacts.map(({ lead, sla }) => {
          const vehicle = vehicleOfLead(lead, vehicles);
          return <li key={lead.id} data-agenda-sla-item className="rounded-xl border border-red-200 bg-red-50/60 p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#4a3218]">{lead.name}</p>
                <p className="text-xs text-[#7a5a2e]">{vehicle?.title || vehicle?.nome || lead.vehicle_title || lead.vehicleName || 'Sem veículo'} · {formatPhoneBR(lead.phone)} · {sellerOf(lead) || 'Sem responsável'}</p>
              </div>
              <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800">{sla.label}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => assignSeller(lead, sellers[0] || 'Atendimento')} className={ghost}>Assumir</button>
              <a href={whatsappHref(lead.phone, `Olá, ${String(lead.name).split(' ')[0]}! Sobre o ${vehicle?.title || 'veículo de seu interesse'}:`)} target="_blank" rel="noreferrer" className={`${ghost} inline-flex items-center`} onClick={() => markResponded(lead, 'whatsapp')}>Abrir WhatsApp</a>
              <button type="button" onClick={() => setReminderForm({ ...emptyReminder(), title: `Retornar ${lead.name}`, leadId: lead.id, vehicleId: vehicle?.id ?? '', due_at: toLocalInput(Date.now() + 3600000) })} className={ghost}>Agendar retorno</button>
            </div>
          </li>;
        })}
      </ul>}
    </section>

    <section className="rounded-2xl border border-[#e8d5a8] bg-white p-4">
      <h2 className="font-bold text-[#4a3218]">Próxima ação de um contato</h2>
      <p className="mt-1 text-sm text-[#7a5a2e]">Busque por nome, telefone ou veículo para criar ou alterar a próxima ação sem sair da agenda.</p>
      <label className={`${label} mt-3 block max-w-lg`}>Contato<input aria-label="Contato para próxima ação" value={leadSearch} onChange={event => setLeadSearch(event.target.value)} placeholder="Buscar contato" className={field} /></label>
      <div className="mt-1 max-h-44 max-w-lg overflow-y-auto rounded-xl border border-[#e8d5a8] bg-[#fffaf0]">
        {leadOptions.length === 0 && <p className="p-2 text-xs text-[#8a6a3a]">Nenhum contato encontrado.</p>}
        {leadOptions.map(lead => <button key={lead.id} type="button" onClick={() => setSelectedLead(String(lead.id))} className={`block w-full px-3 py-2 text-left text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] ${String(lead.id) === String(selectedLead) ? 'bg-[#f6e7c1] font-semibold text-[#4a3218]' : 'text-[#4a3218] hover:bg-[#f7e7c6]'}`}>
          {lead.name} · {lead.vehicle_title || lead.vehicleName || 'sem veículo'} · {stageLabelOf(lead)}
        </button>)}
      </div>
      {selected && <div className="mt-3">
        <p className="text-sm text-[#4a3218]">{selected.name} · {formatPhoneBR(selected.phone)} · {stageLabelOf(selected)}</p>
        {selected.next_action_at && <p className="text-xs text-[#7a5a2e]">Próxima ação atual: {selected.next_action || 'Retorno'} em {formatAgendaWhen(selected.next_action_at)}</p>}
        <NextActionForm key={`${selected.id}-${selected.next_action_at || ''}`} lead={selected} sellers={sellers} onSave={saveNextAction} busy={busy} />
      </div>}
    </section>

    <div className="flex flex-wrap items-center gap-2">
      <div className="flex rounded-xl border border-[#e8d5a8] bg-white p-1">
        <button type="button" data-agenda-view="prioridades" onClick={() => setView('prioridades')} className={`rounded-lg px-3 py-1 text-xs font-semibold transition hover:bg-[#f7e7c6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] ${view === 'prioridades' ? 'bg-[#7a4a12] text-white hover:bg-[#5f3a0e]' : 'text-[#7a4a12]'}`}>Prioridades (Lista)</button>
        <button type="button" data-agenda-view="calendario" onClick={() => setView('calendario')} className={`rounded-lg px-3 py-1 text-xs font-semibold transition hover:bg-[#f7e7c6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] ${view === 'calendario' ? 'bg-[#7a4a12] text-white hover:bg-[#5f3a0e]' : 'text-[#7a4a12]'}`}>Calendário</button>
      </div>
      <label className={`${label} flex items-center gap-1`}>Responsável<select aria-label="Filtrar responsável" value={filters.seller} onChange={event => setFilters({ ...filters, seller: event.target.value })} className={`${field} mt-0 w-auto`}><option value="todos">Todos</option><option value="minhas">Minhas ações</option>{sellers.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
      <label className={`${label} flex items-center gap-1`}>Tipo<select aria-label="Filtrar tipo" value={filters.type} onChange={event => setFilters({ ...filters, type: event.target.value })} className={`${field} mt-0 w-auto`}><option value="todos">Todos</option>{AGENDA_TYPES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <label className={`${label} flex items-center gap-1`}>Status<select aria-label="Filtrar status" value={filters.status} onChange={event => setFilters({ ...filters, status: event.target.value })} className={`${field} mt-0 w-auto`}><option value="todos">Todos</option><option value="pendentes">Pendentes</option><option value="confirmados">Confirmados</option><option value="concluidos">Concluídos</option><option value="no_show">No-show</option><option value="cancelados">Cancelados</option></select></label>
      <label className={`${label} flex items-center gap-1`}>Origem<select aria-label="Filtrar origem" value={filters.source} onChange={event => setFilters({ ...filters, source: event.target.value })} className={`${field} mt-0 w-auto`}><option value="todos">Todas</option>{AGENDA_SOURCES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <label className={`${label} flex items-center gap-1`}>Veículo<select aria-label="Filtrar veículo" value={filters.vehicle} onChange={event => setFilters({ ...filters, vehicle: event.target.value })} className={`${field} mt-0 w-auto`}><option value="todos">Todos</option>{vehicles.map(vehicle => <option key={vehicle.id} value={vehicle.id}>{vehicle.title || vehicle.nome}</option>)}</select></label>
      <label className={`${label} flex items-center gap-1`}>Busca<input aria-label="Buscar na agenda" value={filters.search} onChange={event => setFilters({ ...filters, search: event.target.value })} placeholder="Cliente, telefone, veículo" className={`${field} mt-0 w-48`} /></label>
    </div>

    {view === 'prioridades' ? <div className="grid gap-4 lg:grid-cols-3">
      {column('atrasados', 'Atrasados', groups.atrasados, 'border-red-300')}
      {column('hoje', 'Hoje', groups.hoje, 'border-[#e8d5a8]')}
      <section data-agenda-column="proximos" className="rounded-2xl border border-[#e8d5a8] bg-white p-4">
        <h2 className="flex items-center justify-between font-bold text-[#4a3218]"><span>Próximos dias</span><span className="text-sm text-[#8a6a3a]">({groups.proximos.amanha.length + groups.proximos.semana.length + groups.proximos.depois.length})</span></h2>
        {[['amanha', 'Amanhã'], ['semana', 'Esta semana'], ['depois', 'Depois']].map(([key, title]) => <div key={key} className="mt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8a6a3a]">{title} ({groups.proximos[key].length})</p>
          {groups.proximos[key].length === 0 ? <p className="mt-1 text-sm text-[#8a6a3a]">Nenhum compromisso.</p> : <ul className="mt-2 space-y-2">{groups.proximos[key].map(renderItem)}</ul>}
        </div>)}
      </section>
    </div> : <section className="rounded-2xl border border-[#e8d5a8] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-xl border border-[#e8d5a8] p-1">{[['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês']].map(([id, text]) => <button key={id} type="button" onClick={() => setCalendarMode(id)} className={`rounded-lg px-3 py-1 text-xs font-semibold transition hover:bg-[#f7e7c6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] ${calendarMode === id ? 'bg-[#7a4a12] text-white hover:bg-[#5f3a0e]' : 'text-[#7a4a12]'}`}>{text}</button>)}</div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setCursor(new Date(cursor.getTime() - (calendarMode === 'mes' ? 30 : calendarMode === 'semana' ? 7 : 1) * 86400000))} className={ghost}>Anterior</button>
          <span className="text-xs font-semibold text-[#4a3218]">{cursor.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</span>
          <button type="button" onClick={() => setCursor(new Date(cursor.getTime() + (calendarMode === 'mes' ? 30 : calendarMode === 'semana' ? 7 : 1) * 86400000))} className={ghost}>Próximo</button>
        </div>
      </div>
      {calendarMode === 'dia' && <div className="mt-3">{dayCell(cursor)}</div>}
      {calendarMode === 'semana' && <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-7">{weekDays(cursor).map(day => <div key={day.toISOString()} className="rounded-xl border border-[#e8d5a8] p-2"><p className="text-xs font-semibold text-[#4a3218]">{day.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit' })}</p>{dayCell(day, true)}</div>)}</div>}
      {calendarMode === 'mes' && <div className="mt-3 grid grid-cols-7 gap-1">{monthDays(cursor).map(day => {
        const count = calendarItems.filter(item => new Date(item.at).toDateString() === day.toDateString()).length;
        return <button key={day.toISOString()} type="button" onClick={() => { setCursor(day); setCalendarMode('dia'); }} className={`rounded-lg border p-2 text-left text-[11px] transition hover:border-[#c9a227] hover:bg-[#fdf3df] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] ${day.getMonth() === cursor.getMonth() ? 'border-[#e8d5a8] text-[#4a3218]' : 'border-dashed border-[#e8d5a8] text-[#b9a68a]'}`}><span className="font-semibold">{day.getDate()}</span>{count > 0 && <span className="ml-1 rounded-full bg-[#7a4a12] px-1 text-[10px] text-white">{count}</span>}</button>;
      })}</div>}
    </section>}

    {completedItems.length > 0 && <details className="rounded-2xl border border-[#e8d5a8] bg-white p-4">
      <summary className="cursor-pointer font-bold text-[#4a3218]">Lembretes concluídos ({completedItems.length})</summary>
      <ul className="mt-3 space-y-2">{completedItems.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#f0e3c8] pt-2 text-sm text-[#4a3218]">
        <span>{item.title} · {formatAgendaWhen(item.at)}</span>
        <span className="flex gap-2">
          <button type="button" disabled={busy} onClick={() => run(async () => { await reminders.save(storeKey, { ...item.raw, completed: false, status: 'pendente' }); await refresh(); setFeedback('Lembrete reaberto.'); return ''; })} className={ghost}>Reabrir</button>
          <button type="button" disabled={busy} onClick={() => run(async () => { await reminders.remove(storeKey, item.raw.id); await refresh(); setFeedback('Lembrete excluído.'); return ''; })} className={ghost}>Excluir</button>
        </span>
      </li>)}</ul>
    </details>}

    <section className="rounded-2xl border border-[#e8d5a8] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold text-[#4a3218]">Solicitações de visita e test-drive</h2><button type="button" onClick={() => setBookingForm({ ...emptyBooking(), durationMinutes: settings.visitDurationMinutes })} className={secondary}>+ Agendar visita / test-drive</button></div>
      <p className="mt-1 text-xs text-[#8a6a3a]">Pedidos recebidos não reservam horários automaticamente; confirme o horário com o cliente.</p>
      {bookings.length === 0 ? <p className="mt-3 text-sm text-[#8a6a3a]">Nenhuma solicitação recebida.</p> : <ul className="mt-3 space-y-2">{bookings.map(item => <li key={item.id} className="rounded-xl border border-[#e8d5a8] p-3 text-sm text-[#4a3218]">
        <p className="font-semibold">{labelOf(AGENDA_TYPES, item.type, 'Visita')} · {item.leadName || 'Cliente'} · {formatAgendaWhen(item.at)}</p>
        <p className="text-xs text-[#7a5a2e]">{item.vehicleTitle || 'Veículo a definir'} · {item.seller || 'Sem responsável'} · {labelOf(AGENDA_STATUSES, item.status, 'Pendente')}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => run(async () => { await reminders.save(storeKey, { ...item.raw, status: 'confirmada' }); await refresh(); setFeedback('Horário confirmado.'); return ''; })} className={ghost}>Confirmar horário</button>
          <a href={whatsappHref(item.phone, confirmationMessage({ item, lead: leads.find(lead => String(lead.id) === String(item.leadId)), dealership }))} target="_blank" rel="noreferrer" className={`${ghost} inline-flex items-center`}>Copiar confirmação (WhatsApp)</a>
          <a href={whatsappHref(item.phone, suggestionMessage({ item, lead: leads.find(lead => String(lead.id) === String(item.leadId)), dealership }))} target="_blank" rel="noreferrer" className={`${ghost} inline-flex items-center`}>Sugerir outro horário</a>
          <button type="button" onClick={() => downloadIcs(item)} className={ghost}>Baixar .ics</button>
          <button type="button" disabled={busy} onClick={() => run(async () => { await reminders.save(storeKey, { ...item.raw, status: 'realizada', completed: true }); await refresh(); setFeedback('Visita registrada como realizada.'); return ''; })} className={ghost}>Registrar desfecho: Realizada</button>
          <button type="button" disabled={busy} onClick={() => run(async () => { await reminders.save(storeKey, { ...item.raw, status: 'no_show' }); await refresh(); setFeedback('No-show registrado.'); return ''; })} className={ghost}>No-show</button>
        </div>
      </li>)}</ul>}
    </section>

    <ReminderForm open={Boolean(reminderForm)} storeKey={storeKey} initial={reminderForm || emptyReminder()} leads={leads} vehicles={vehicles} sellers={sellers} onClose={() => setReminderForm(null)} onSave={saveReminder} busy={busy} />
    <BookingForm open={Boolean(bookingForm)} storeKey={storeKey} initial={bookingForm || emptyBooking()} leads={leads} vehicles={vehicles} sellers={sellers} settings={settings} conflicts={pendingConflicts} onClose={() => setBookingForm(null)} onSave={saveBooking} busy={busy} />
    <SettingsForm open={settingsOpen} settings={settings} onClose={() => setSettingsOpen(false)} onSave={value => { setSettings(writeAgendaSettings(storeKey, value)); setSettingsOpen(false); setFeedback('Configurações da agenda salvas.'); }} />
    <CompleteSheet open={Boolean(completeTarget)} item={completeTarget} onClose={() => setCompleteTarget(null)} onComplete={payload => completeItem(completeTarget, payload)} busy={busy} />
    <RescheduleSheet open={Boolean(rescheduleTarget)} item={rescheduleTarget} onClose={() => setRescheduleTarget(null)} onSave={payload => rescheduleItem(rescheduleTarget, payload)} busy={busy} />
    <CancelSheet open={Boolean(cancelTarget)} item={cancelTarget} onClose={() => setCancelTarget(null)} onSave={payload => cancelItem(cancelTarget, payload)} busy={busy} />
  </div>;
}
