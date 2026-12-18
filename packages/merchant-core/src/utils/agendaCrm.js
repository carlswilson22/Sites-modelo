/**
 * packages/merchant-core/src/utils/agendaCrm.js
 * Motor do centro de comando operacional (Agenda e próximas ações).
 * Fonte única: leads de storeSync.getLeads (mesma base de Contatos e propostas e Funil de Vendas & Giro),
 * lembretes da coleção `reminders`, consignações e contas do financeiro.
 */
import { formatBrl, formatPct, stageOf } from './salesFunnel.js';
import { formatElapsed, formatPhoneBR, slaState, whatsappHref } from './leadsCrm.js';

export const AGENDA_TYPES = [
  { id: 'retorno_lead', label: 'Retorno / Lead', color: '#7a4a12' },
  { id: 'visita', label: 'Visita', color: '#0f766e' },
  { id: 'test_drive', label: 'Test-drive', color: '#0e7490' },
  { id: 'proposta', label: 'Proposta', color: '#a16207' },
  { id: 'entrega', label: 'Entrega / Pós-venda', color: '#15803d' },
  { id: 'oficina', label: 'Oficina / Vistoria', color: '#b45309' },
  { id: 'documentacao', label: 'Documentação / Detran', color: '#6d28d9' },
  { id: 'consignacao', label: 'Consignação', color: '#9a3412' },
  { id: 'financeiro', label: 'Financeiro', color: '#b91c1c' },
];

export const AGENDA_STATUSES = [
  { id: 'pendente', label: 'Pendente' },
  { id: 'confirmado', label: 'Confirmado' },
  { id: 'concluido', label: 'Concluído' },
  { id: 'no_show', label: 'No-show' },
  { id: 'cancelado', label: 'Cancelado' },
];

export const AGENDA_SOURCES = [
  { id: 'crm', label: 'CRM' },
  { id: 'visita', label: 'Visita' },
  { id: 'consignacao', label: 'Consignação' },
  { id: 'pos_venda', label: 'Pós-venda' },
  { id: 'financeiro', label: 'Financeiro' },
];

export const AGENDA_PRIORITIES = [
  { id: 'alta', label: 'Alta' },
  { id: 'normal', label: 'Normal' },
  { id: 'baixa', label: 'Baixa' },
];

export const AGENDA_RECURRENCES = [
  { id: 'unica', label: 'Única' },
  { id: 'diaria', label: 'Diária' },
  { id: 'semanal', label: 'Semanal' },
  { id: 'mensal', label: 'Mensal' },
];

export const BOOKING_STATUSES = [
  { id: 'solicitada', label: 'Solicitada' },
  { id: 'confirmada', label: 'Confirmada' },
  { id: 'realizada', label: 'Realizada' },
  { id: 'reagendada', label: 'Reagendada' },
  { id: 'no_show', label: 'Não compareceu (No-show)' },
  { id: 'cancelada', label: 'Cancelada' },
];

export const TEST_DRIVE_CHECKLIST = [
  { id: 'acompanhante', label: 'Vendedor acompanhante definido' },
  { id: 'cnh', label: 'CNH válida conferida no local' },
  { id: 'termo', label: 'Termo de responsabilidade assinado' },
];

export const DEFAULT_AGENDA_SETTINGS = {
  slaMinutes: 15,
  openTime: '08:00',
  closeTime: '18:00',
  visitDurationMinutes: 45,
  consignmentAlertDays: 7,
  workdays: [1, 2, 3, 4, 5, 6],
  timeZone: 'America/Sao_Paulo',
  notifications: 'local',
};

export const labelOf = (list, id, fallback = '—') => list.find(item => item.id === id)?.label || fallback;

export function plural(count, singular, pluralForm) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export function resolveAgendaSettings(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const clamp = (value, min, max, fallback) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : fallback;
  };
  const time = (value, fallback) => {
    const match = /^(\d\d):(\d\d)$/.exec(String(value || ''));
    if (!match) return fallback;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    return hour <= 23 && minute <= 59 ? String(value) : fallback;
  };
  const workdays = Array.isArray(source.workdays) && source.workdays.length
    ? [...new Set(source.workdays.map(Number).filter(day => day >= 0 && day <= 6))].sort((a, b) => a - b)
    : DEFAULT_AGENDA_SETTINGS.workdays;
  return {
    slaMinutes: clamp(source.slaMinutes, 1, 1440, DEFAULT_AGENDA_SETTINGS.slaMinutes),
    openTime: time(source.openTime, DEFAULT_AGENDA_SETTINGS.openTime),
    closeTime: time(source.closeTime, DEFAULT_AGENDA_SETTINGS.closeTime),
    visitDurationMinutes: clamp(source.visitDurationMinutes, 15, 240, DEFAULT_AGENDA_SETTINGS.visitDurationMinutes),
    consignmentAlertDays: clamp(source.consignmentAlertDays, 0, 90, DEFAULT_AGENDA_SETTINGS.consignmentAlertDays),
    workdays: workdays.length ? workdays : DEFAULT_AGENDA_SETTINGS.workdays,
    timeZone: typeof source.timeZone === 'string' && source.timeZone.trim() ? source.timeZone.trim() : DEFAULT_AGENDA_SETTINGS.timeZone,
    notifications: 'local',
  };
}

export function agendaSettingsKey(storeKey) {
  return `store_agenda_settings_${storeKey}`;
}

export function readAgendaSettings(storeKey) {
  if (typeof window === 'undefined') return resolveAgendaSettings();
  try {
    return resolveAgendaSettings(JSON.parse(localStorage.getItem(agendaSettingsKey(storeKey)) || '{}'));
  } catch {
    return resolveAgendaSettings();
  }
}

export function writeAgendaSettings(storeKey, settings) {
  const resolved = resolveAgendaSettings(settings);
  if (typeof window !== 'undefined') localStorage.setItem(agendaSettingsKey(storeKey), JSON.stringify(resolved));
  return resolved;
}

export function formatAgendaWhen(value, timeZone = DEFAULT_AGENDA_SETTINGS.timeZone) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Data não informada';
  return date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone });
}

export function formatAgendaDay(value, timeZone = DEFAULT_AGENDA_SETTINGS.timeZone) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone });
}

export function formatAgendaTime(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function slaContacts(leads = [], { now = Date.now(), targetMinutes = 15 } = {}) {
  return leads
    .map(lead => ({ lead, sla: slaState(lead, { now, targetMinutes }) }))
    .filter(entry => entry.sla.pending && entry.sla.minutes > targetMinutes)
    .sort((a, b) => b.sla.minutes - a.sla.minutes);
}

export function slaHeadline(count, targetMinutes) {
  if (!count) return 'Nenhum contato novo acima da meta de 1ª resposta';
  return `${plural(count, 'contato novo aguardando', 'contatos novos aguardando')} 1ª resposta (acima da meta de ${targetMinutes} min)`;
}

export function sellerOf(lead) {
  return String(lead?.assignedTo || lead?.assigned_to || '').trim();
}

export function vehicleOfLead(lead, vehicles = []) {
  const id = lead?.vehicle_id ?? lead?.vehicleId ?? lead?.vehicle?.id ?? lead?.simulation_data?.vehicleId;
  if (id == null) return null;
  return vehicles.find(vehicle => String(vehicle.id) === String(id)) || null;
}

export function isConsigned(vehicle) {
  return String(vehicle?.ownership_type || vehicle?.tipo || '').toLowerCase().includes('consign');
}

export function itemFromLead(lead, vehicles = []) {
  const at = Date.parse(lead?.next_action_at || '');
  if (!Number.isFinite(at)) return null;
  const vehicle = vehicleOfLead(lead, vehicles);
  return {
    id: `lead-${lead.id}`,
    source: 'crm',
    type: 'retorno_lead',
    status: 'pendente',
    priority: 'normal',
    title: lead.next_action || 'Retornar contato',
    at,
    durationMinutes: 30,
    seller: sellerOf(lead),
    leadId: lead.id,
    leadName: lead.name,
    phone: lead.phone,
    vehicleId: vehicle?.id ?? null,
    vehicleTitle: vehicle?.title || vehicle?.nome || lead.vehicle_title || lead.vehicleName || '',
    consigned: isConsigned(vehicle),
    editable: false,
  };
}

export function itemFromReminder(reminder) {
  const at = Date.parse(reminder?.due_at || '');
  if (!Number.isFinite(at)) return null;
  return {
    id: `reminder-${reminder.id}`,
    source: reminder.source || 'crm',
    type: reminder.type || 'retorno_lead',
    status: reminder.completed ? 'concluido' : reminder.status || 'pendente',
    priority: reminder.priority || 'normal',
    title: reminder.title || 'Compromisso',
    at,
    durationMinutes: Number(reminder.durationMinutes) || 30,
    seller: String(reminder.seller || '').trim(),
    leadId: reminder.leadId ?? null,
    leadName: reminder.leadName || '',
    phone: reminder.phone || '',
    vehicleId: reminder.vehicleId ?? null,
    vehicleTitle: reminder.vehicleTitle || '',
    consigned: Boolean(reminder.consigned),
    notes: reminder.notes || '',
    recurrence: reminder.recurrence || 'unica',
    checklist: reminder.checklist || {},
    editable: true,
    raw: reminder,
  };
}

export function itemsFromConsignments(consignments = [], { alertDays = 7, now = Date.now() } = {}) {
  const limit = now + alertDays * 86400000;
  return consignments
    .filter(item => item && item.contract_end && item.status !== 'encerrado' && item.status !== 'cancelado')
    .map(item => {
      const at = Date.parse(`${item.contract_end}T09:00:00`);
      if (!Number.isFinite(at) || at > limit) return null;
      return {
        id: `consignment-${item.id}`,
        source: 'consignacao',
        type: 'consignacao',
        status: 'pendente',
        priority: at < now ? 'alta' : 'normal',
        title: at < now ? `Vigência vencida — ${item.vehicle_title || 'veículo consignado'}` : `Vigência vence em ${formatAgendaDay(at)}`,
        at,
        durationMinutes: 30,
        seller: '',
        leadId: null,
        leadName: item.owner_name || '',
        phone: item.owner_phone || '',
        vehicleId: item.vehicle_id ?? null,
        vehicleTitle: item.vehicle_title || '',
        consigned: true,
        editable: false,
      };
    })
    .filter(Boolean);
}

export function itemsFromFinance(expenses = [], { now = Date.now() } = {}) {
  return expenses
    .filter(item => item && (item.due_date || item.due_at) && item.status !== 'pago' && item.status !== 'cancelado')
    .map(item => {
      const at = Date.parse(String(item.due_date || item.due_at).length === 10 ? `${item.due_date || item.due_at}T09:00:00` : item.due_date || item.due_at);
      if (!Number.isFinite(at)) return null;
      return {
        id: `finance-${item.id}`,
        source: 'financeiro',
        type: 'financeiro',
        status: 'pendente',
        priority: at < now ? 'alta' : 'normal',
        title: `${item.description || item.label || 'Conta a pagar'} · ${formatBrl(Number(item.amount) || 0)}`,
        at,
        durationMinutes: 15,
        seller: '',
        leadId: null,
        leadName: '',
        phone: '',
        vehicleId: null,
        vehicleTitle: '',
        consigned: false,
        editable: false,
      };
    })
    .filter(Boolean);
}

export function buildAgendaItems({ leads = [], vehicles = [], reminders: reminderList = [], consignments = [], expenses = [], settings } = {}) {
  const resolved = resolveAgendaSettings(settings);
  const fromLeads = leads.map(lead => itemFromLead(lead, vehicles)).filter(Boolean);
  const fromReminders = reminderList.map(itemFromReminder).filter(Boolean);
  const fromConsignments = itemsFromConsignments(consignments, { alertDays: resolved.consignmentAlertDays });
  const fromFinance = itemsFromFinance(expenses);
  return [...fromReminders, ...fromLeads, ...fromConsignments, ...fromFinance].sort((a, b) => a.at - b.at);
}

export function groupAgendaItems(items = [], now = new Date()) {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTomorrow = startOfToday + 86400000;
  const endOfWeek = startOfToday + 7 * 86400000;
  const open = items.filter(item => !['concluido', 'cancelado'].includes(item.status));
  const atrasados = open.filter(item => item.at < now.getTime()).sort((a, b) => a.at - b.at);
  const hoje = open.filter(item => item.at >= now.getTime() && item.at < startOfTomorrow).sort((a, b) => a.at - b.at);
  const futuros = open.filter(item => item.at >= startOfTomorrow).sort((a, b) => a.at - b.at);
  const proximos = {
    amanha: futuros.filter(item => item.at < startOfTomorrow + 86400000),
    semana: futuros.filter(item => item.at >= startOfTomorrow + 86400000 && item.at < endOfWeek),
    depois: futuros.filter(item => item.at >= endOfWeek),
  };
  return { atrasados, hoje, proximos, total: atrasados.length + hoje.length + futuros.length };
}

export function agendaKpis({ items = [], leads = [], settings, now = new Date() } = {}) {
  const resolved = resolveAgendaSettings(settings);
  const groups = groupAgendaItems(items, now);
  const sla = slaContacts(leads, { now: now.getTime(), targetMinutes: resolved.slaMinutes });
  const visitas = items.filter(item => ['visita', 'test_drive'].includes(item.type) && item.status === 'pendente');
  return {
    sla: sla.length,
    atrasados: groups.atrasados.length,
    hoje: groups.hoje.length,
    visitas: visitas.length,
    slaContacts: sla,
    groups,
  };
}

export function zonedParts(date, timeZone = DEFAULT_AGENDA_SETTINGS.timeZone) {
  if (!Number.isFinite(date?.getTime?.())) return null;
  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(date);
  } catch {
    parts = new Intl.DateTimeFormat('en-US', { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(date);
  }
  const read = type => parts.find(part => part.type === type)?.value || '';
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(read('weekday'));
  const hour = Number(read('hour')) % 24;
  const minute = Number(read('minute'));
  if (weekday < 0 || !Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  return { weekday, hour, minute };
}

export function withinBusinessHours(value, settings) {
  const resolved = resolveAgendaSettings(settings);
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return false;
  const parts = zonedParts(date, resolved.timeZone);
  if (!parts) return false;
  if (!resolved.workdays.includes(parts.weekday)) return false;
  const [openHour, openMinute] = resolved.openTime.split(':').map(Number);
  const [closeHour, closeMinute] = resolved.closeTime.split(':').map(Number);
  const minutes = parts.hour * 60 + parts.minute;
  return minutes >= openHour * 60 + openMinute && minutes <= closeHour * 60 + closeMinute;
}

export function detectConflicts({ candidate, items = [], vehicles = [], settings } = {}) {
  const resolved = resolveAgendaSettings(settings);
  const conflicts = [];
  if (!candidate) return conflicts;
  const start = Number(candidate.at);
  const duration = Number(candidate.durationMinutes) || resolved.visitDurationMinutes;
  const end = start + duration * 60000;
  const active = items.filter(item => item.id !== candidate.id && !['cancelado', 'concluido', 'no_show'].includes(item.status));
  if (!withinBusinessHours(start, resolved)) {
    conflicts.push({ code: 'fora_horario', message: `Horário fora do funcionamento da loja (${resolved.openTime} às ${resolved.closeTime}).` });
  }
  if (candidate.vehicleId != null) {
    const vehicle = vehicles.find(item => String(item.id) === String(candidate.vehicleId));
    const status = String(vehicle?.status || '').toLowerCase();
    if (status.includes('vendid')) conflicts.push({ code: 'vendido', message: 'Veículo vendido — não é possível agendar visita ou test-drive.' });
    else if (status.includes('reserv')) conflicts.push({ code: 'reservado', message: 'Veículo reservado para outro cliente.' });
    else if (status.includes('oficina') || status.includes('prepar')) conflicts.push({ code: 'oficina', message: 'Veículo em oficina/preparação.' });
    if (vehicle && isConsigned(vehicle) && String(vehicle.consignment_status || '').toLowerCase().includes('encerr')) {
      conflicts.push({ code: 'consignacao', message: 'Consignação encerrada — veículo indisponível para agendamento.' });
    }
    const sameVehicle = active.find(item => String(item.vehicleId) === String(candidate.vehicleId)
      && item.at < end && item.at + (Number(item.durationMinutes) || 30) * 60000 > start);
    if (sameVehicle) conflicts.push({ code: 'veiculo', message: `Veículo já reservado em ${formatAgendaWhen(sameVehicle.at)} (${sameVehicle.title}).` });
  }
  if (candidate.seller) {
    const sameSeller = active.find(item => item.seller === candidate.seller
      && item.at < end && item.at + (Number(item.durationMinutes) || 30) * 60000 > start);
    if (sameSeller) conflicts.push({ code: 'vendedor', message: `${candidate.seller} já tem compromisso em ${formatAgendaWhen(sameSeller.at)}.` });
  }
  return conflicts;
}

export function nextOccurrence(value, recurrence = 'unica') {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const next = new Date(date.getTime());
  if (recurrence === 'diaria') next.setDate(next.getDate() + 1);
  else if (recurrence === 'semanal') next.setDate(next.getDate() + 7);
  else if (recurrence === 'mensal') next.setMonth(next.getMonth() + 1);
  else return null;
  return next.toISOString();
}

function icsStamp(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const pad = number => String(number).padStart(2, '0');
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}00Z`;
}

export function buildIcs(items = [], { dealership = {} } = {}) {
  const list = Array.isArray(items) ? items : [items];
  const store = dealership.nome || dealership.name || 'Concessionária';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sites Modelo//Agenda//PT-BR', 'CALSCALE:GREGORIAN'];
  for (const item of list) {
    if (!item || !Number.isFinite(Number(item.at))) continue;
    const end = Number(item.at) + (Number(item.durationMinutes) || 30) * 60000;
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${item.id}@sites-modelo`);
    lines.push(`DTSTAMP:${icsStamp(Date.now())}`);
    lines.push(`DTSTART:${icsStamp(item.at)}`);
    lines.push(`DTEND:${icsStamp(end)}`);
    lines.push(`SUMMARY:${String(item.title || 'Compromisso').replace(/[\r\n]+/g, ' ')}`);
    lines.push(`DESCRIPTION:${[store, item.leadName, item.vehicleTitle].filter(Boolean).join(' · ').replace(/[\r\n]+/g, ' ')}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function confirmationMessage({ item, lead, vehicle, dealership = {} } = {}) {
  const store = dealership.nome || dealership.name || 'Concessionária';
  const address = dealership.endereco || dealership.address || '';
  const type = labelOf(AGENDA_TYPES, item?.type, 'Visita');
  const lines = [
    `Olá${lead?.name ? `, ${lead.name.split(' ')[0]}` : ''}! Confirmamos seu ${type.toLowerCase()} na ${store}.`,
    `Data e hora: ${formatAgendaWhen(item?.at)}`,
    `Veículo: ${item?.vehicleTitle || vehicle?.title || vehicle?.nome || 'a definir'}`,
  ];
  if (address) lines.push(`Endereço: ${address}`);
  lines.push('Qualquer imprevisto, responda por aqui que reagendamos.');
  return lines.join('\n');
}

export function suggestionMessage({ item, lead, dealership = {} } = {}) {
  const store = dealership.nome || dealership.name || 'Concessionária';
  return [
    `Olá${lead?.name ? `, ${lead.name.split(' ')[0]}` : ''}! Sobre o ${labelOf(AGENDA_TYPES, item?.type, 'atendimento').toLowerCase()} na ${store}:`,
    `o horário de ${formatAgendaWhen(item?.at)} não está mais disponível.`,
    'Podemos encaixar você em outro horário hoje ou amanhã. Qual fica melhor?',
  ].join('\n');
}

export function bookingSummaryLine(item) {
  return `${labelOf(AGENDA_TYPES, item.type, 'Compromisso')} · ${formatAgendaWhen(item.at)}${item.vehicleTitle ? ` · ${item.vehicleTitle}` : ''}`;
}

export function agendaSearchIndex(item) {
  return [item.title, item.leadName, formatPhoneBR(item.phone), item.vehicleTitle, item.seller]
    .map(value => String(value || '').toLowerCase()).join(' ');
}

export function filterAgendaItems(items = [], { search = '', seller = 'todos', type = 'todos', status = 'todos', source = 'todos' } = {}) {
  const term = String(search || '').trim().toLowerCase();
  const digits = String(search || '').replace(/\D/g, '');
  return items.filter(item => {
    if (term) {
      const hit = agendaSearchIndex(item).includes(term);
      const phoneHit = digits.length >= 3 && String(item.phone || '').replace(/\D/g, '').includes(digits);
      if (!hit && !phoneHit) return false;
    }
    if (seller === 'minhas') { if (!item.seller) return false; }
    else if (seller !== 'todos' && item.seller !== seller) return false;
    if (type !== 'todos' && item.type !== type) return false;
    if (status !== 'todos') {
      if (status === 'pendentes' && !['pendente', 'confirmado'].includes(item.status)) return false;
      if (status === 'confirmados' && item.status !== 'confirmado') return false;
      if (status === 'concluidos' && item.status !== 'concluido') return false;
      if (status === 'no_show' && item.status !== 'no_show') return false;
      if (status === 'cancelados' && item.status !== 'cancelado') return false;
    }
    if (source !== 'todos' && item.source !== source) return false;
    return true;
  });
}

export function calendarCells(day, settings) {
  const resolved = resolveAgendaSettings(settings);
  const [openHour, openMinute] = resolved.openTime.split(':').map(Number);
  const [closeHour, closeMinute] = resolved.closeTime.split(':').map(Number);
  const cells = [];
  let cursor = openHour * 60 + openMinute;
  const limit = closeHour * 60 + closeMinute;
  while (cursor < limit) {
    const hour = Math.floor(cursor / 60);
    const minute = cursor % 60;
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, 0, 0);
    cells.push({ at: at.getTime(), label: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}` });
    cursor += 60;
  }
  return cells;
}

export function weekDays(reference) {
  const base = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate());
  const offset = (base.getDay() + 6) % 7;
  const monday = new Date(base.getTime() - offset * 86400000);
  return Array.from({ length: 7 }, (_, index) => new Date(monday.getTime() + index * 86400000));
}

export function monthDays(reference) {
  const first = new Date(reference.getFullYear(), reference.getMonth(), 1);
  const start = new Date(first.getTime() - ((first.getDay() + 6) % 7) * 86400000);
  return Array.from({ length: 42 }, (_, index) => new Date(start.getTime() + index * 86400000));
}

export function slaDelayLabel(minutes) {
  return formatElapsed(minutes);
}

export function conversionText(won, total) {
  return formatPct(total ? (won / total) * 100 : 0, 1);
}

export function stageLabelOf(lead) {
  const stage = stageOf(lead);
  return { novo: 'Novo', em_atendimento: 'Em atendimento', visita: 'Visita agendada', proposta: 'Proposta enviada', ganho: 'Ganho', perdido: 'Perdido' }[stage] || 'Novo';
}

export { whatsappHref, formatPhoneBR, formatElapsed };
