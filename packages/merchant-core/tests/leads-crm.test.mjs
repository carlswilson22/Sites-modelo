import test from 'node:test';
import assert from 'node:assert/strict';
import {
  slaState, formatElapsed, formatPhoneBR, phoneDigits, marketingSummary, plural, formatPct,
  clientProposalText, proposalClientHtml, proposalMargin, canDeleteLead, canCreateContract,
  buildStageChange, buildNewLead, markFirstResponse, findDuplicatePhone, filterLeadsCrm, sortLeadsCrm,
  stageCounts, channelOf, originOf, activeProposal, proposalSummaryLine, postSaleState,
} from '../src/utils/leadsCrm.js';
import { stageOf } from '../src/utils/salesFunnel.js';

const NOW = Date.parse('2026-12-18T12:00:00-03:00');

test('SLA real: contatos de 15/12/2026 mostram dias, nunca 60 min fixos', () => {
  const rafael = { name: 'Rafael Mendes', status: 'novo', recebido_em: '2026-12-15T14:05:00-03:00' };
  const mariana = { name: 'Mariana Costa', status: 'em_atendimento', created_at: '2026-12-15T10:20:00-03:00' };
  for (const lead of [rafael, mariana]) {
    const state = slaState(lead, { now: NOW, targetMinutes: 15 });
    assert.equal(state.pending, true);
    assert.equal(state.tone, 'bad');
    assert.match(state.label, /dias/);
    assert(!state.label.includes('60 min'));
  }
  assert.equal(formatElapsed(45), '45 min');
  assert.equal(formatElapsed(150), '2h 30min');
  assert.equal(formatElapsed(4320), '3 dias');
});

test('SLA para o cronômetro ao registrar a primeira resposta', () => {
  const lead = { status: 'novo', recebido_em: '2026-12-18T11:00:00-03:00' };
  assert.equal(slaState(lead, { now: NOW }).pending, true);
  const updates = markFirstResponse(lead, { now: new Date('2026-12-18T11:12:00-03:00'), channel: 'whatsapp' });
  assert.equal(updates.primeira_resposta_em, '2026-12-18T14:12:00.000Z');
  const state = slaState({ ...lead, ...updates }, { now: NOW });
  assert.equal(state.pending, false);
  assert.equal(state.tone, 'done');
  assert.equal(state.label, '1ª resposta em 12 min');
  assert.equal(updates.history.at(-1).kind, 'response');
});

test('telefones brasileiros são formatados e o link usa DDI apenas no wa.me', () => {
  assert.equal(formatPhoneBR('11976543210'), '(11) 97654-3210');
  assert.equal(formatPhoneBR('11987654321'), '(11) 98765-4321');
  assert.equal(formatPhoneBR('(11) 9888-0001'), '(11) 9888-0001');
  assert.equal(phoneDigits('+55 (11) 97654-3210'), '11976543210');
});

test('origem de marketing separa entrada de canal e não joga formulário do site em "Não informada"', () => {
  const leads = [
    { name: 'Roberto Alves', source: 'formulario_site', status: 'novo' },
    { name: 'Marcelo Teixeira', source: 'whatsapp_site', status: 'ganho' },
    { name: 'Lead OLX', source: 'olx', status: 'em_atendimento', marketing_source: 'Google' },
  ];
  const summary = marketingSummary(leads);
  const site = summary.origins.find(item => item.id === 'site');
  assert.equal(site.total, 1);
  assert.equal(site.won, 0);
  assert.equal(formatPct(site.conversion), '0,0%');
  assert.equal(originOf(leads[0]), 'site');
  assert(!summary.origins.some(item => item.label === 'Não informada'));
  const whatsapp = summary.origins.find(item => item.id === 'whatsapp');
  assert.equal(formatPct(whatsapp.conversion), '100,0%');
  const google = summary.channels.find(item => item.id === 'google_ads');
  assert.equal(google.total, 1);
  assert.equal(channelOf(leads[0]), 'nao_informado');
});

test('concordância dinâmica em contatos e ganhos', () => {
  assert.equal(plural(1, 'contato', 'contatos'), '1 contato');
  assert.equal(plural(2, 'contato', 'contatos'), '2 contatos');
  assert.equal(plural(0, 'ganho', 'ganhos'), '0 ganhos');
  assert.equal(plural(2, 'ganho', 'ganhos'), '2 ganhos');
});

test('proposta do cliente não vaza custo, margem ou comissão', () => {
  const vehicle = { id: 7, title: 'Mercedes-AMG G 63 Magno', price: 2450000 };
  const proposal = {
    vehicleTitle: vehicle.title, offeredValue: 2350000, counterOffer: 2400000,
    paymentMethod: 'misto', status: 'enviada', validUntil: '2026-12-31',
    tradeIn: { model: 'BMW M4', year: '2021', claimedValue: 300000 },
  };
  const margin = proposalMargin({ proposal, vehicle, expenses: [{ vehicle_id: 7, category: 'compra', amount: 2000000 }], commissionPolicy: { ratePercent: 1.5 }, minMarginPct: 5 });
  assert.equal(margin.cost, 2000000);
  assert.equal(margin.belowFloor, false);
  const text = clientProposalText({ lead: { name: 'Ana' }, proposal, vehicle, dealership: { nome: 'DriveNow' } });
  const html = proposalClientHtml({ lead: { name: 'Ana' }, proposal, vehicle, dealership: { nome: 'DriveNow' } });
  for (const secret of [/custo/i, /margem/i, /lucro/i, /comiss/i]) {
    assert(!secret.test(text), `texto do cliente vazou ${secret}`);
    assert(!secret.test(html), `PDF do cliente vazou ${secret}`);
  }
  assert(text.includes('R$ 2.400.000,00'));
  assert(text.includes('DriveNow'));
});

test('trava de margem sinaliza piso e veículo consignado exige aceite', () => {
  const vehicle = { id: 9, title: 'Carro', price: 100000, ownership_type: 'consignado' };
  const margin = proposalMargin({ proposal: { offeredValue: 90000 }, vehicle, expenses: [{ vehicle_id: 9, category: 'compra', amount: 95000 }], commissionPolicy: { ratePercent: 1.5 }, minMarginPct: 5 });
  assert.equal(margin.belowFloor, true);
  assert.equal(margin.negative, true);
});

test('exclusão de venda fechada é bloqueada e o estorno exige motivo', () => {
  assert.equal(canDeleteLead({ status: 'ganho' }), false);
  assert.equal(canDeleteLead({ status: 'novo' }), true);
  assert.throws(() => buildStageChange({ status: 'em_atendimento' }, 'perdido', { note: 'x' }), /motivo/i);
  const lost = buildStageChange({ status: 'em_atendimento' }, 'perdido', { lostReason: 'preco' });
  assert.equal(lost.lostReason, 'preco');
  assert.equal(lost.history.at(-1).lostReason, 'preco');
});

test('mover para ganho exige veículo, valor, data e vendedor e alimenta o Funil', () => {
  const lead = { status: 'em_atendimento', assignedTo: 'Marcos Oliveira (Atendente)' };
  assert.throws(() => buildStageChange(lead, 'ganho', { sale: { vehicleId: 1, value: 0, date: '2026-12-18', seller: 'Marcos' } }), /valor/i);
  assert.throws(() => buildStageChange(lead, 'ganho', { sale: { vehicleId: 1, value: 100, date: '', seller: 'Marcos' } }), /data/i);
  assert.throws(() => buildStageChange(lead, 'ganho', { sale: { vehicleId: 1, value: 100, date: '2026-12-18', seller: '' } }), /vendedor/i);
  const won = buildStageChange(lead, 'ganho', { sale: { vehicleId: 1, value: 2750000, date: '2026-12-18', seller: 'Marcos Oliveira (Atendente)' } });
  assert.equal(won.status, 'ganho');
  assert.equal(won.sale.value, 2750000);
  assert.equal(stageOf({ ...lead, ...won }), 'ganho');
});

test('novo contato valida telefone, detecta duplicidade e entra como Novo', () => {
  assert.throws(() => buildNewLead({ name: 'A', phone: '11976543210' }), /nome/i);
  assert.throws(() => buildNewLead({ name: 'Ana', phone: '123' }), /telefone/i);
  const lead = buildNewLead({ name: 'Ana Souza', phone: '11976543210', origin: 'instagram', channel: 'instagram_ads' });
  assert.equal(lead.phone, '(11) 97654-3210');
  assert.equal(lead.status, 'novo');
  assert.equal(lead.recebido_em, lead.created_at);
  assert.equal(stageOf(lead), 'novo');
  const duplicate = findDuplicatePhone([{ id: 1, phone: '(11) 97654-3210' }], '11976543210');
  assert.equal(duplicate.id, 1);
});

test('filtros, contadores e ordenação usam a mesma etapa do Funil', () => {
  const leads = [
    { id: 1, name: 'A', status: 'novo', recebido_em: '2026-12-18T11:00:00-03:00' },
    { id: 2, name: 'B', status: 'ganho', recebido_em: '2026-12-17T11:00:00-03:00' },
    { id: 3, name: 'C', status: 'perdido', lostReason: 'preco', recebido_em: '2026-12-16T11:00:00-03:00' },
    { id: 4, name: 'D', status: 'em_atendimento', stage: 'visita', recebido_em: '2026-12-15T11:00:00-03:00' },
  ];
  const counts = stageCounts(leads);
  assert.equal(counts.todos, 4);
  assert.equal(counts.novo, 1);
  assert.equal(counts.visita, 1);
  assert.equal(counts.ganho, 1);
  assert.equal(counts.perdido, 1);
  assert.equal(filterLeadsCrm(leads, { stage: 'visita' }).length, 1);
  assert.equal(filterLeadsCrm(leads, { priority: 'sem_resposta' }).length, 2);
  const sorted = sortLeadsCrm(leads, 'sla', NOW);
  assert.equal(sorted[0].id, 4);
  assert.equal(sortLeadsCrm(leads, 'recentes', NOW)[0].id, 1);
});

test('resumo da proposta e pós-venda ficam legíveis no card', () => {
  const lead = { proposal: { offeredValue: 2750000, counterOffer: 2750000, paymentMethod: 'avista', status: 'enviada' } };
  assert.equal(proposalSummaryLine(activeProposal(lead)), 'Proposta: R$ 2.750.000,00 • À vista • Enviada');
  const state = postSaleState({ postSale: { checklist: { vistoria: true }, followUpAt: '2027-01-05' } });
  assert.equal(state.checklist.vistoria, true);
  assert.equal(state.checklist.entrega, false);
  assert.equal(state.followUpAt, '2027-01-05');
});

test('contrato exige comprador e veículo ou proposta aceita', () => {
  const vehicles = [{ id: 5, title: 'Carro' }];
  assert.equal(canCreateContract({ name: 'Ana', phone: '11976543210', vehicle_id: 5 }, vehicles).allowed, true);
  assert.equal(canCreateContract({ name: 'Ana', phone: '11976543210' }, vehicles).allowed, false);
  assert.equal(canCreateContract({ name: 'Ana', phone: '11976543210', proposal: { status: 'aceita' } }, vehicles).allowed, true);
});
