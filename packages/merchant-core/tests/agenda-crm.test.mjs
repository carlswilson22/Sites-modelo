import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_AGENDA_SETTINGS, agendaKpis, buildAgendaItems, buildIcs, calendarCells, confirmationMessage,
  detectConflicts, filterAgendaItems, formatAgendaWhen, groupAgendaItems, monthDays, nextOccurrence, plural,
  resolveAgendaSettings, slaContacts, slaHeadline, suggestionMessage, weekDays, withinBusinessHours,
} from '../src/utils/agendaCrm.js';

const NOW = new Date('2026-12-18T12:00:00-03:00');
const at = value => new Date(value).getTime();

const lead = (overrides = {}) => ({
  id: 1, name: 'Rafael Mendes', phone: '11976543210', status: 'novo',
  recebido_em: '2026-12-15T14:05:00-03:00', ...overrides,
});

test('resolveAgendaSettings aplica padrões e limita valores extremos', () => {
  assert.deepEqual(resolveAgendaSettings(), DEFAULT_AGENDA_SETTINGS);
  const resolved = resolveAgendaSettings({ slaMinutes: 0, openTime: '25:00', closeTime: '19:30', visitDurationMinutes: 5, consignmentAlertDays: 999, workdays: [1, 1, 9] });
  assert.equal(resolved.slaMinutes, 1);
  assert.equal(resolved.openTime, DEFAULT_AGENDA_SETTINGS.openTime);
  assert.equal(resolved.closeTime, '19:30');
  assert.equal(resolved.visitDurationMinutes, 15);
  assert.equal(resolved.consignmentAlertDays, 90);
  assert.deepEqual(resolved.workdays, [1]);
  assert.equal(resolved.notifications, 'local');
});

test('plural e slaHeadline usam concordância real', () => {
  assert.equal(plural(1, 'contato novo', 'contatos novos'), '1 contato novo');
  assert.equal(plural(4, 'contato novo', 'contatos novos'), '4 contatos novos');
  assert.equal(slaHeadline(1, 15), '1 contato novo aguardando 1ª resposta (acima da meta de 15 min)');
  assert.equal(slaHeadline(4, 60), '4 contatos novos aguardando 1ª resposta (acima da meta de 60 min)');
  assert.match(slaHeadline(0, 15), /Nenhum contato novo/);
});

test('slaContacts mede atraso real em dias e ordena do maior para o menor', () => {
  const leads = [
    lead({ id: 1, name: 'Rafael Mendes', recebido_em: '2026-12-15T14:05:00-03:00' }),
    lead({ id: 2, name: 'Fernanda Lima', recebido_em: '2026-12-18T11:00:00-03:00' }),
    lead({ id: 3, name: 'Mariana Costa', recebido_em: '2026-12-16T09:40:00-03:00' }),
    lead({ id: 4, name: 'Já respondido', recebido_em: '2026-12-15T08:00:00-03:00', primeira_resposta_em: '2026-12-15T08:10:00-03:00' }),
  ];
  const result = slaContacts(leads, { now: NOW.getTime(), targetMinutes: 15 });
  assert.deepEqual(result.map(item => item.lead.name), ['Rafael Mendes', 'Mariana Costa', 'Fernanda Lima']);
  assert.match(result[0].sla.label, /dias/);
  assert.ok(result[0].sla.minutes > 4000);
  assert.equal(result[0].sla.label.includes('60 min'), false);
  assert.equal(result[2].sla.label, 'Sem resposta há 1h');
});

test('groupAgendaItems separa atrasados, hoje e próximos dias', () => {
  const items = [
    { id: 'a', at: at('2026-12-17T10:00:00-03:00'), status: 'pendente' },
    { id: 'b', at: at('2026-12-18T15:00:00-03:00'), status: 'pendente' },
    { id: 'c', at: at('2026-12-19T09:00:00-03:00'), status: 'pendente' },
    { id: 'd', at: at('2026-12-22T09:00:00-03:00'), status: 'pendente' },
    { id: 'e', at: at('2027-01-10T09:00:00-03:00'), status: 'pendente' },
    { id: 'f', at: at('2026-12-18T09:00:00-03:00'), status: 'concluido' },
  ];
  const groups = groupAgendaItems(items, NOW);
  assert.deepEqual(groups.atrasados.map(item => item.id), ['a']);
  assert.deepEqual(groups.hoje.map(item => item.id), ['b']);
  assert.deepEqual(groups.proximos.amanha.map(item => item.id), ['c']);
  assert.deepEqual(groups.proximos.semana.map(item => item.id), ['d']);
  assert.deepEqual(groups.proximos.depois.map(item => item.id), ['e']);
  assert.equal(groups.total, 5);
});

test('agendaKpis conta SLA, atrasados, hoje e visitas a confirmar', () => {
  const items = [
    { id: 'a', type: 'visita', at: at('2026-12-17T10:00:00-03:00'), status: 'pendente', durationMinutes: 45 },
    { id: 'b', type: 'test_drive', at: at('2026-12-18T15:00:00-03:00'), status: 'pendente', durationMinutes: 45 },
    { id: 'c', type: 'test_drive', at: at('2026-12-18T16:00:00-03:00'), status: 'confirmado', durationMinutes: 45 },
  ];
  const kpis = agendaKpis({ items, leads: [lead()], settings: { slaMinutes: 15 }, now: NOW });
  assert.equal(kpis.sla, 1);
  assert.equal(kpis.atrasados, 1);
  assert.equal(kpis.hoje, 2);
  assert.equal(kpis.visitas, 2);
});

test('detectConflicts bloqueia mesmo veículo, vendedor, veículo vendido e fora do horário', () => {
  const settings = resolveAgendaSettings({ openTime: '08:00', closeTime: '18:00' });
  const items = [{ id: 'reminder-1', type: 'test_drive', at: at('2026-12-18T10:00:00-03:00'), durationMinutes: 45, vehicleId: 7, seller: 'Lucas Lima', status: 'confirmado', title: 'Test-drive' }];
  const vehicles = [{ id: 7, title: 'Porsche 911 GT3 RS', status: 'disponivel' }, { id: 8, title: 'Ferrari F8', status: 'vendido' }];
  const sameVehicle = detectConflicts({ candidate: { id: 'novo', type: 'test_drive', at: at('2026-12-18T10:30:00-03:00'), durationMinutes: 45, vehicleId: 7, seller: 'Renata Souza' }, items, vehicles, settings });
  assert.ok(sameVehicle.some(item => item.code === 'veiculo'));
  const sameSeller = detectConflicts({ candidate: { id: 'novo', type: 'visita', at: at('2026-12-18T10:15:00-03:00'), durationMinutes: 30, vehicleId: 9, seller: 'Lucas Lima' }, items, vehicles, settings });
  assert.ok(sameSeller.some(item => item.code === 'vendedor'));
  const sold = detectConflicts({ candidate: { id: 'novo', type: 'test_drive', at: at('2026-12-18T14:00:00-03:00'), durationMinutes: 45, vehicleId: 8, seller: '' }, items, vehicles, settings });
  assert.ok(sold.some(item => item.code === 'vendido'));
  const outside = detectConflicts({ candidate: { id: 'novo', type: 'visita', at: at('2026-12-18T21:00:00-03:00'), durationMinutes: 30, vehicleId: 9, seller: '' }, items, vehicles, settings });
  assert.ok(outside.some(item => item.code === 'fora_horario'));
  const sunday = detectConflicts({ candidate: { id: 'novo', type: 'visita', at: at('2026-12-20T10:00:00-03:00'), durationMinutes: 30, vehicleId: 9, seller: '' }, items, vehicles, settings });
  assert.ok(sunday.some(item => item.code === 'fora_horario'));
});

test('withinBusinessHours respeita horário e dias de funcionamento', () => {
  const settings = resolveAgendaSettings({ openTime: '09:00', closeTime: '18:00', workdays: [1, 2, 3, 4, 5] });
  assert.equal(withinBusinessHours('2026-12-18T10:00:00-03:00', settings), true);
  assert.equal(withinBusinessHours('2026-12-18T08:30:00-03:00', settings), false);
  assert.equal(withinBusinessHours('2026-12-19T10:00:00-03:00', settings), false);
});

test('buildIcs gera evento com início, fim e resumo', () => {
  const ics = buildIcs([{ id: 'reminder-9', title: 'Visita · Roberto Alves', at: at('2026-12-18T15:00:00-03:00'), durationMinutes: 45, leadName: 'Roberto Alves', vehicleTitle: 'Porsche 911' }], { dealership: { nome: 'Enterprise Premium' } });
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /DTSTART:20261218T180000Z/);
  assert.match(ics, /DTEND:20261218T184500Z/);
  assert.match(ics, /SUMMARY:Visita · Roberto Alves/);
  assert.match(ics, /END:VCALENDAR/);
});

test('mensagens de confirmação e sugestão não vazam custo, margem ou comissão', () => {
  const item = { id: 'reminder-9', type: 'test_drive', at: at('2026-12-18T15:00:00-03:00'), vehicleTitle: 'Porsche 911 GT3 RS' };
  const lead = { name: 'Roberto Alves', phone: '11988880001' };
  const dealership = { nome: 'Enterprise Premium', endereco: 'SIA Trecho 2, Brasília/DF' };
  const confirmation = confirmationMessage({ item, lead, dealership });
  const suggestion = suggestionMessage({ item, lead, dealership });
  for (const text of [confirmation, suggestion]) {
    assert.equal(/custo|margem|lucro|comiss/i.test(text), false);
    assert.equal(/R\$/.test(text), false);
  }
  assert.match(confirmation, /18\/12\/2026/);
  assert.match(confirmation, /SIA Trecho 2/);
});

test('nextOccurrence calcula recorrências e ignora única', () => {
  assert.equal(nextOccurrence('2026-12-18T15:00:00-03:00', 'unica'), null);
  assert.match(nextOccurrence('2026-12-18T15:00:00-03:00', 'diaria'), /^2026-12-19T18:00:00/);
  assert.match(nextOccurrence('2026-12-18T15:00:00-03:00', 'semanal'), /^2026-12-25T18:00:00/);
  assert.match(nextOccurrence('2026-12-18T15:00:00-03:00', 'mensal'), /^2027-01-18T18:00:00/);
});

test('filterAgendaItems filtra por busca, tipo, status e origem', () => {
  const items = [
    { id: 'a', type: 'visita', status: 'pendente', source: 'visita', seller: 'Lucas Lima', title: 'Visita', leadName: 'Roberto Alves', phone: '11988880001', vehicleTitle: 'Tracker' },
    { id: 'b', type: 'consignacao', status: 'pendente', source: 'consignacao', seller: '', title: 'Vigência', leadName: 'Dono', phone: '', vehicleTitle: 'Macan' },
  ];
  assert.deepEqual(filterAgendaItems(items, { search: 'roberto' }).map(item => item.id), ['a']);
  assert.deepEqual(filterAgendaItems(items, { search: '1198888' }).map(item => item.id), ['a']);
  assert.deepEqual(filterAgendaItems(items, { type: 'consignacao' }).map(item => item.id), ['b']);
  assert.deepEqual(filterAgendaItems(items, { source: 'visita' }).map(item => item.id), ['a']);
  assert.deepEqual(filterAgendaItems(items, { seller: 'minhas' }).map(item => item.id), ['a']);
  assert.deepEqual(filterAgendaItems(items, { status: 'concluidos' }), []);
});

test('buildAgendaItems une leads, lembretes, consignações e financeiro', () => {
  const items = buildAgendaItems({
    leads: [lead({ id: 5, next_action: 'Retornar', next_action_at: '2026-12-18T15:00:00-03:00', vehicle_id: 7 })],
    vehicles: [{ id: 7, title: 'Porsche 911', ownership_type: 'proprio' }],
    reminders: [{ id: 'r1', title: 'Conferir preços', due_at: '2026-12-18T09:00:00-03:00', type: 'retorno_lead' }],
    consignments: [{ id: 'c1', contract_end: '2026-12-20', vehicle_title: 'Macan', owner_name: 'Dono', status: 'ativo' }],
    expenses: [{ id: 'e1', description: 'Aluguel', amount: 12000, due_date: '2026-12-19', status: 'pendente' }],
    settings: { consignmentAlertDays: 7 },
  });
  assert.deepEqual(items.map(item => item.source), ['crm', 'crm', 'financeiro', 'consignacao']);
  assert.equal(items[0].title, 'Conferir preços');
  assert.equal(items[1].vehicleTitle, 'Porsche 911');
  assert.equal(items[1].consigned, false);
  assert.match(items[2].title, /Aluguel/);
});

test('calendarCells e weekDays respeitam o horário configurado', () => {
  const cells = calendarCells(new Date('2026-12-18T00:00:00-03:00'), { openTime: '08:00', closeTime: '12:00' });
  assert.deepEqual(cells.map(cell => cell.label), ['08:00', '09:00', '10:00', '11:00']);
  const week = weekDays(new Date('2026-12-18T12:00:00-03:00'));
  assert.equal(week.length, 7);
  assert.equal(week[0].getDay(), 1);
  assert.equal(monthDays(new Date('2026-12-18T12:00:00-03:00')).length, 42);
});

test('formatAgendaWhen usa data e hora pt-BR', () => {
  assert.equal(formatAgendaWhen('2026-12-18T15:00:00-03:00'), '18/12/2026, 15:00');
  assert.equal(formatAgendaWhen('inválido'), 'Data não informada');
});
