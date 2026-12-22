/**
 * Central OLX: conexão da conta profissional, anúncios do estoque e inbox comercial.
 * Demonstração local: nada é enviado à OLX. A operação oficial exige OAuth 2.0 + Webhooks homologados.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { BellRing, Lock, Megaphone, MessageCircle } from 'lucide-react';
import { isRemote } from '../services/remote';
import { storeSync } from '../services/storeSync';
import { buildLeadStatusUpdates } from '../utils/leadHistory';
import {
  OLX_TIERS, readOlxHub, saveOlxHub, connectOlx, disconnectOlx, updateOlxSettings, publishListing, pauseListing,
  activeListings, unreadCount, simulateIncomingMessage, linkConversationLead, markConversationRead, sendStoreMessage,
  retryMessage, assignConversation, setLeadStage, scheduleVisit, setFollowUp, autoPauseSoldListings, syncHub,
  leadFromConversation,
} from '../services/olxHub';
import { filterListings, vehicleId, vehicleTitle, vehiclePrice } from '../utils/olxListings.js';
import { isOfficialMode } from '../services/olxAdapter.js';
import { useOptionalAuth } from '../context/AuthContext';
import { OlxConnectionCard, OlxEnvironmentBanner } from '../components/olx/OlxConnectionCard';
import { OlxListingsTab } from '../components/olx/OlxListingsTab';
import { OlxInboxTab } from '../components/olx/OlxInboxTab';
import { OlxDisconnectModal, OlxPublishReviewModal } from '../components/olx/OlxModals';
import { OlxSettingsModal } from '../components/olx/OlxSettingsModal';
import { olxPrimary, olxTabActive, olxTabIdle } from '../components/olx/olxTheme.js';

export function OlxHubView({ storeKey = 'autoelite', vehicles = [], tier = 1, dealership = {}, onNavigateTo }) {
  const auth = useOptionalAuth();
  // Atendente opera anúncios, mas não desconecta a conta da loja.
  const canDisconnect = auth?.hasRole ? auth.hasRole('proprietario', 'gerente') : true;
  const [hub, setHub] = useState(null);
  const [tab, setTab] = useState('anuncios');
  const [selectedId, setSelectedId] = useState(null);
  const [selected, setSelected] = useState([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('todos');
  const [inboxFilter, setInboxFilter] = useState('todas');
  const [inboxQuery, setInboxQuery] = useState('');
  const [inboxAssignee, setInboxAssignee] = useState('');
  const [inboxStage, setInboxStage] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [publishTarget, setPublishTarget] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const chatAllowed = tier >= OLX_TIERS.chat;

  useEffect(() => {
    if (isRemote) return;
    try {
      const loaded = readOlxHub(storeKey);
      const paused = autoPauseSoldListings(loaded, vehicles);
      if (paused !== loaded) saveOlxHub(storeKey, paused);
      setHub(paused);
      setError('');
    } catch (failure) { setError(failure.message); }
  }, [storeKey]);

  const commit = (next, message = '') => {
    try { saveOlxHub(storeKey, next); setHub(next); setError(''); setFeedback(message); return true; }
    catch (failure) { setError(failure.message); setFeedback(''); return false; }
  };
  const run = (action, message) => {
    try { commit(action(), message); }
    catch (failure) { setError(failure.message); setFeedback(''); }
  };

  const sellers = useMemo(() => {
    const fromDealership = Array.isArray(dealership?.equipe)
      ? dealership.equipe.map(item => (typeof item === 'string' ? item : item?.nome)).filter(Boolean) : [];
    const fromConversations = (hub?.conversations || []).map(item => item.assignee).filter(Boolean);
    return [...new Set([...fromDealership, ...fromConversations, 'Equipe'])];
  }, [dealership, hub]);
  const currentUser = dealership?.responsavel || sellers[0];

  if (isRemote) return <section className="space-y-3 text-[#4a3413]"><h1 className="text-2xl font-bold">Central OLX</h1>
    <p className="rounded-2xl border border-[#e8d5a8] bg-white p-5 text-sm">A conexão com a OLX ainda não está configurada para esta loja. Ela exige parceria aprovada com a OLX, autorização da conta e homologação da integração.</p></section>;
  if (!hub) return <section className="space-y-3 text-[#4a3413]"><h1 className="text-2xl font-bold">Central OLX</h1>{error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : <p role="status">Carregando...</p>}</section>;

  const listed = activeListings(hub, vehicles);
  const unread = unreadCount(hub);
  const official = isOfficialMode(hub.settings);
  const visibleVehicles = filterListings(vehicles, hub, { status: statusFilter, query });
  const conversation = hub.conversations.find(item => item.id === selectedId) || null;
  const sendBlocked = Boolean(conversation?.sendBlocked);

  const simulate = () => {
    try {
      const result = simulateIncomingMessage(hub, vehicles);
      let next = result.hub;
      if (result.isNew) {
        const leads = storeSync.addLead(storeKey, leadFromConversation(result.conversation));
        if (leads?.[0]?.id) next = linkConversationLead(next, result.conversation.id, leads[0].id);
      }
      if (commit(next, result.isNew ? `Nova conversa de ${result.conversation.buyer}. O contato já entrou no funil como lead da OLX.` : `Nova mensagem de ${result.conversation.buyer}.`)) {
        if (chatAllowed) setTab('conversas');
      }
    } catch (failure) { setError(failure.message); setFeedback(''); }
  };

  const openConversation = id => {
    setSelectedId(id);
    commit(markConversationRead(hub, id));
  };

  const confirmPublish = () => {
    const vehicle = publishTarget;
    setPublishTarget(null);
    if (!vehicle) return;
    run(() => publishListing(hub, vehicle), `${vehicleTitle(vehicle)} publicado na OLX (simulação).`);
  };

  const batchPublish = () => {
    let next = hub; let count = 0; let blocked = 0;
    for (const vehicle of vehicles.filter(item => selected.includes(vehicleId(item)))) {
      try { next = publishListing(next, vehicle); count += 1; } catch { blocked += 1; }
    }
    commit(next, `${count} anúncio${count === 1 ? '' : 's'} publicado${count === 1 ? '' : 's'}.${blocked ? ` ${blocked} bloqueado${blocked === 1 ? '' : 's'} por pendência.` : ''}`);
    setSelected([]);
  };

  const batchPrice = () => {
    let next = hub; let count = 0;
    for (const vehicle of vehicles.filter(item => selected.includes(vehicleId(item)))) {
      if (!next.listings[vehicleId(vehicle)]) continue;
      try { next = publishListing(next, vehicle); count += 1; } catch { /* pendência mantém o anúncio como está */ }
    }
    commit(next, `${count} preço${count === 1 ? '' : 's'} sincronizado${count === 1 ? '' : 's'} com o estoque.`);
    setSelected([]);
  };

  const batchPause = () => {
    let next = hub; let count = 0;
    for (const vehicle of vehicles.filter(item => selected.includes(vehicleId(item)))) {
      if (!next.listings[vehicleId(vehicle)]) continue;
      try { next = pauseListing(next, vehicle); count += 1; } catch { /* já pausado */ }
    }
    commit(next, `${count} anúncio${count === 1 ? '' : 's'} pausado${count === 1 ? '' : 's'}.`);
    setSelected([]);
  };

  const send = ({ text, kind }) => {
    try {
      const result = sendStoreMessage(hub, selectedId, { text, kind, author: currentUser });
      let next = result.hub;
      if (result.firstReply && result.conversation.leadId) {
        const lead = storeSync.getLeads(storeKey).find(item => item.id === result.conversation.leadId);
        if (lead && lead.status === 'novo') storeSync.updateLead(storeKey, lead.id, buildLeadStatusUpdates(lead, 'em_atendimento', 'Primeira resposta pelo chat OLX'));
      }
      if (kind !== 'nota' && (result.conversation.leadStage || 'novo') === 'novo') next = setLeadStage(next, selectedId, 'em_atendimento');
      commit(next, kind === 'nota' ? 'Nota interna registrada (não enviada ao comprador).' : 'Resposta enviada.');
    } catch (failure) { setError(failure.message); setFeedback(''); }
  };

  const linkProposal = () => {
    if (!conversation) return;
    try {
      let next = hub;
      let leadId = conversation.leadId;
      if (!leadId) {
        const leads = storeSync.addLead(storeKey, { ...leadFromConversation(conversation), status: 'proposta', seller: conversation.assignee || currentUser });
        leadId = leads?.[0]?.id || null;
        if (leadId) next = linkConversationLead(next, conversation.id, leadId);
      }
      next = setLeadStage(next, conversation.id, 'proposta');
      commit(next, 'Proposta vinculada ao funil com origem OLX.');
    } catch (failure) { setError(failure.message); setFeedback(''); }
  };

  const copySummary = () => {
    if (!conversation) return;
    const summary = [
      `Comprador: ${conversation.buyer} (${conversation.phone || 'telefone não informado'})`,
      `Veículo: ${conversation.vehicleTitle} · ${vehiclePrice({ price: conversation.price }) ? conversation.price : 0}`,
      `Etapa: ${conversation.leadStage || 'novo'} · Responsável: ${conversation.assignee || 'sem responsável'}`,
      ...conversation.messages.map(message => `${message.from}: ${message.text}`),
    ].join('\n');
    try { navigator.clipboard?.writeText(summary); setFeedback('Resumo do atendimento copiado.'); }
    catch { setFeedback('Não foi possível copiar o resumo neste navegador.'); }
  };

  const suggestSimilar = () => {
    const similar = vehicles.filter(item => String(item.id) !== String(conversation?.vehicleId)).slice(0, 3);
    setFeedback(similar.length ? `Sugestões do estoque: ${similar.map(vehicleTitle).join(', ')}.` : 'Nenhum veículo semelhante disponível no estoque.');
  };

  const tabs = [
    { id: 'anuncios', label: `Anúncios (${vehicles.length})`, icon: Megaphone },
    { id: 'conversas', label: `Conversas (${unread})`, icon: MessageCircle },
  ];

  return <section data-olx-hub className="space-y-5 text-[#4a3413]">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-bold text-[#4a3413]">Central OLX</h1>
        <p className="mt-1 text-sm text-[#7a5a2e]">Publique o estoque e responda compradores da OLX sem sair do painel.</p></div>
      {hub.connected && <button type="button" onClick={simulate} className={olxPrimary}><BellRing aria-hidden="true" className="h-4 w-4" />Simular nova mensagem</button>}
    </div>

    <OlxEnvironmentBanner official={official} connected={hub.connected} />
    {error && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
    {feedback && <p role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{feedback}</p>}

    <OlxConnectionCard hub={hub} listedCount={listed.length} unread={unread} health={hub.health || 'conectado'}
      onConnect={() => run(() => connectOlx(hub, dealership.nome), 'Conta OLX conectada (simulação).')}
      onSync={() => run(() => syncHub(hub), 'Sincronização concluída.')}
      onSettings={() => setSettingsOpen(true)}
      canDisconnect={canDisconnect}
      onDisconnect={() => setDisconnectOpen(true)} />

    {hub.connected && <>
      <div role="tablist" aria-label="Central OLX" className="flex flex-wrap gap-2">
        {tabs.map(({ id, label, icon: Icon }) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
          className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold ${tab === id ? olxTabActive : olxTabIdle}`}>
          <Icon aria-hidden="true" className="h-4 w-4" />{label}</button>)}
      </div>

      {tab === 'anuncios' && <OlxListingsTab vehicles={visibleVehicles} hub={hub} selected={selected} query={query} statusFilter={statusFilter}
        onQuery={setQuery} onStatusFilter={setStatusFilter}
        onToggle={id => setSelected(previous => previous.includes(id) ? previous.filter(item => item !== id) : [...previous, id])}
        onToggleAll={checked => setSelected(checked ? visibleVehicles.map(vehicleId) : [])}
        onPublish={vehicle => setPublishTarget(vehicle)}
        onUpdate={vehicle => run(() => publishListing(hub, vehicle), 'Anúncio sincronizado com o estoque.')}
        onPause={vehicle => run(() => pauseListing(hub, vehicle), 'Anúncio pausado na OLX.')}
        onResume={vehicle => run(() => publishListing(hub, vehicle), 'Anúncio reativado.')}
        onRetry={vehicle => run(() => publishListing(hub, vehicle), 'Publicação tentada novamente.')}
        onOpenConversations={id => { setTab('conversas'); const first = hub.conversations.find(item => item.vehicleId === id); if (first) setSelectedId(first.id); }}
        onBatchPublish={batchPublish} onBatchPause={batchPause} onBatchPrice={batchPrice} />}

      {tab === 'conversas' && !chatAllowed && <div data-olx-chat-locked className="flex items-start gap-3 rounded-2xl border border-[#e8d5a8] bg-white p-5 text-sm">
        <Lock aria-hidden="true" className="mt-0.5 h-5 w-5 text-[#a9702a]" />
        <div><strong className="block text-[#4a3413]">Chat OLX no painel faz parte do pacote Premium.</strong>
          <span className="text-[#7a5a2e]">No seu pacote, as mensagens dos compradores continuam chegando no app da OLX. No Premium, elas aparecem aqui, viram leads no funil e são respondidas sem sair do painel.</span></div>
      </div>}

      {tab === 'conversas' && chatAllowed && <OlxInboxTab hub={hub} vehicles={vehicles} selectedId={selectedId} filter={inboxFilter} query={inboxQuery}
        assignee={inboxAssignee} stage={inboxStage} currentUser={currentUser} official={official} sellers={sellers} sendBlocked={sendBlocked}
        onFilter={setInboxFilter} onQuery={setInboxQuery} onAssignee={setInboxAssignee} onStage={setInboxStage}
        onSelect={openConversation}
        onSend={send}
        onRetry={messageId => run(() => retryMessage(hub, selectedId, messageId).hub, 'Mensagem reenviada.')}
        onAssign={name => run(() => assignConversation(hub, selectedId, name), 'Responsável atualizado.')}
        onStageChange={stage => run(() => setLeadStage(hub, selectedId, stage), 'Etapa do lead atualizada.')}
        onScheduleVisit={when => run(() => scheduleVisit(hub, selectedId, when), 'Visita agendada.')}
        onFollowUp={when => run(() => setFollowUp(hub, selectedId, when), 'Follow-up marcado.')}
        onLinkProposal={linkProposal} onCopySummary={copySummary}
        onSuggestSimilar={suggestSimilar}
        onOpenPortal={() => { try { window.open('https://www.olx.com.br/', '_blank', 'noopener'); } catch { setFeedback('Abra o portal da OLX em uma nova aba.'); } }} />}
    </>}

    <OlxPublishReviewModal open={Boolean(publishTarget)} vehicle={publishTarget} settings={hub.settings}
      onClose={() => setPublishTarget(null)} onConfirm={confirmPublish} />
    <OlxSettingsModal open={settingsOpen} settings={hub.settings} auditLog={hub.auditLog || []}
      onClose={() => setSettingsOpen(false)}
      onSave={draft => { run(() => updateOlxSettings(hub, draft), 'Parâmetros da Central OLX atualizados.'); setSettingsOpen(false); }} />
    <OlxDisconnectModal open={disconnectOpen} onClose={() => setDisconnectOpen(false)}
      onConfirm={() => { run(() => disconnectOlx(hub), 'Conta OLX desconectada. Os anúncios e conversas ficam guardados.'); setDisconnectOpen(false); }} />
  </section>;
}
