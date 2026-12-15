/**
 * packages/merchant-core/src/pages/OlxHubView.jsx
 * Central OLX: conexão da conta profissional, anúncios do estoque (Expert e Premium)
 * e chat com compradores ligado ao funil (Premium). Demonstração local: nada é enviado à OLX.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link2, Megaphone, MessageCircle, Send, RefreshCw, PauseCircle, UploadCloud, BellRing, Lock, CheckCircle2 } from 'lucide-react';
import { VehicleImage } from '../components/common/VehicleImage';
import { getVehicleGallery } from '../utils/vehicleGallery';
import { isRemote } from '../services/remote';
import { storeSync } from '../services/storeSync';
import { buildLeadStatusUpdates } from '../utils/leadHistory';
import {
  OLX_TIERS, olxQuickReplies, readOlxHub, saveOlxHub, connectOlx, disconnectOlx, listingStatus, listingStatusLabels,
  listingProblems, publishListing, pauseListing, activeListings, unreadCount, simulateIncomingMessage,
  linkConversationLead, markConversationRead, replyToConversation, leadFromConversation,
} from '../services/olxHub';

const brl = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const time = value => { const date = new Date(value); return Number.isFinite(date.getTime()) ? date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''; };
const statusStyle = {
  nao_publicado: 'bg-slate-100 text-slate-700', publicado: 'bg-emerald-100 text-emerald-800',
  desatualizado: 'bg-amber-100 text-amber-900', pausado: 'bg-slate-200 text-slate-700',
};

function firstVehiclePhoto(vehicle) {
  const fromGallery = getVehicleGallery(vehicle)[0];
  if (fromGallery) return fromGallery;
  const raw = vehicle?.cover_photo || vehicle?.imagemPrincipal || vehicle?.photos?.[0] || vehicle?.imagens?.[0];
  if (typeof raw === 'string') return raw.trim();
  if (raw && typeof raw === 'object' && typeof raw.url === 'string') return raw.url.trim();
  return '';
}

export function OlxHubView({ storeKey = 'autoelite', vehicles = [], tier = 1, dealership = {}, onNavigateTo }) {
  const [hub, setHub] = useState(null);
  const [tab, setTab] = useState('anuncios');
  const [selected, setSelected] = useState(null);
  const [text, setText] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const chatAllowed = tier >= OLX_TIERS.chat;

  useEffect(() => {
    if (isRemote) return;
    try { setHub(readOlxHub(storeKey)); setError(''); } catch (failure) { setError(failure.message); }
  }, [storeKey]);

  const commit = (next, message = '') => {
    try { saveOlxHub(storeKey, next); setHub(next); setError(''); setFeedback(message); return true; }
    catch (failure) { setError(failure.message); setFeedback(''); return false; }
  };
  const run = (action, message) => { try { commit(action(), message); } catch (failure) { setError(failure.message); setFeedback(''); } };

  const conversation = useMemo(() => hub?.conversations.find(item => item.id === selected) || null, [hub, selected]);

  if (isRemote) return <section className="space-y-3 text-slate-900"><h1 className="text-2xl font-bold">Central OLX</h1>
    <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm">A conexão com a OLX ainda não está configurada para esta loja. Ela exige parceria aprovada com a OLX, autorização da conta e homologação da integração.</p></section>;
  if (!hub) return <section className="space-y-3 text-slate-900"><h1 className="text-2xl font-bold">Central OLX</h1>{error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : <p role="status">Carregando…</p>}</section>;

  const listed = activeListings(hub, vehicles);
  const unread = unreadCount(hub);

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

  const openConversation = id => { setSelected(id); setText(''); commit(markConversationRead(hub, id)); };

  const reply = event => {
    event.preventDefault();
    try {
      const result = replyToConversation(hub, selected, text);
      if (result.firstReply && result.conversation.leadId) {
        const lead = storeSync.getLeads(storeKey).find(item => item.id === result.conversation.leadId);
        if (lead && lead.status === 'novo') storeSync.updateLead(storeKey, lead.id, buildLeadStatusUpdates(lead, 'em_atendimento', 'Primeira resposta pelo chat OLX'));
      }
      if (commit(result.hub, result.firstReply ? 'Resposta enviada. O lead passou para "Em atendimento" e o tempo de resposta foi registrado.' : 'Resposta enviada.')) setText('');
    } catch (failure) { setError(failure.message); setFeedback(''); }
  };

  const tabs = [
    { id: 'anuncios', label: 'Anúncios', icon: Megaphone },
    { id: 'conversas', label: unread ? `Conversas (${unread})` : 'Conversas', icon: MessageCircle },
  ];

  return <section data-olx-hub className="space-y-5 text-slate-900">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-bold text-slate-900">Central OLX</h1>
        <p className="mt-1 text-sm text-slate-600">Publique o estoque e responda compradores da OLX sem sair do painel.</p></div>
      {hub.connected && <button type="button" onClick={simulate} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-500"><BellRing aria-hidden="true" className="h-4 w-4" />Simular nova mensagem</button>}
    </div>
    <p className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"><strong>Demonstração.</strong> A conexão, os anúncios e as conversas são simulados e ficam só neste navegador; nada é enviado à OLX. A operação real exige parceria aprovada com a OLX e homologação da integração.</p>
    {error && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
    {feedback && <p role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{feedback}</p>}

    {/* Conexão */}
    <div data-olx-connection className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5">
      <span className={`flex h-12 w-12 items-center justify-center rounded-xl ${hub.connected ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{hub.connected ? <CheckCircle2 aria-hidden="true" className="h-6 w-6" /> : <Link2 aria-hidden="true" className="h-6 w-6" />}</span>
      <div className="min-w-0 flex-1">
        {hub.connected ? <><strong className="block">Conectado: {hub.account?.name}</strong>
          <span className="text-sm text-slate-600">{listed.length} {listed.length === 1 ? 'anúncio ativo' : 'anúncios ativos'} · última sincronização {time(hub.lastSyncAt)}</span></>
          : <><strong className="block">Conta OLX não conectada</strong><span className="text-sm text-slate-600">Conecte a conta profissional da loja para publicar o estoque{chatAllowed ? ' e receber as conversas aqui' : ''}.</span></>}
      </div>
      {hub.connected
        ? <button type="button" onClick={() => run(() => disconnectOlx(hub), 'Conta OLX desconectada. Os anúncios e conversas ficam guardados.')} className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Desconectar</button>
        : <button type="button" onClick={() => run(() => connectOlx(hub, dealership.nome), 'Conta OLX conectada (simulação).')} className="min-h-11 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-500">Conectar conta profissional OLX</button>}
    </div>

    {hub.connected && <>
      <div role="tablist" aria-label="Central OLX" className="flex flex-wrap gap-2">
        {tabs.map(({ id, label, icon: Icon }) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold ${tab === id ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-500' : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'}`}><Icon aria-hidden="true" className="h-4 w-4" />{label}</button>)}
      </div>

      {tab === 'anuncios' && <div data-olx-listings className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {!vehicles.length && <p className="p-5 text-sm text-slate-600">Cadastre veículos no estoque para anunciar na OLX.</p>}
        <ul className="divide-y divide-slate-200">{vehicles.map(vehicle => {
          const id = String(vehicle.id);
          const listing = hub.listings[id];
          const status = listingStatus(vehicle, listing);
          const problems = listingProblems(vehicle);
          const photo = firstVehiclePhoto(vehicle);
          return <li key={id} data-olx-vehicle={id} className="flex flex-wrap items-center gap-3 p-4">
            <VehicleImage src={photo} alt={vehicle.title || vehicle.nome || 'Veículo do estoque'} className="h-14 w-20 shrink-0 rounded-lg bg-slate-100 object-cover" />
            <div className="min-w-0 flex-1"><strong className="block truncate">{vehicle.title || vehicle.nome}</strong>
              <span className="text-sm text-slate-600">{brl(vehicle.price ?? vehicle.preco)}{listing ? ` · anúncio ${listing.adId} · ${listing.views || 0} visualizações` : ''}</span>
              {problems.length > 0 && status === 'nao_publicado' && <span className="block text-xs text-amber-800">Antes de anunciar: {problems.join(' e ')}.</span>}</div>
            <span data-olx-status={status} className={`rounded-full px-3 py-1 text-xs font-semibold ${statusStyle[status]}`}>{listingStatusLabels[status]}</span>
            <span className="flex gap-2">
              {status === 'nao_publicado' && <button type="button" onClick={() => run(() => publishListing(hub, vehicle), `${vehicle.title || vehicle.nome} publicado na OLX (simulação).`)} className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-500"><UploadCloud aria-hidden="true" className="h-4 w-4" />Publicar na OLX</button>}
              {(status === 'desatualizado' || status === 'pausado') && <button type="button" onClick={() => run(() => publishListing(hub, vehicle), status === 'pausado' ? 'Anúncio reativado.' : 'Preço e fotos atualizados na OLX.')} className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-500"><RefreshCw aria-hidden="true" className="h-4 w-4" />{status === 'pausado' ? 'Reativar' : 'Atualizar preço/fotos'}</button>}
              {(status === 'publicado' || status === 'desatualizado') && <button type="button" onClick={() => run(() => pauseListing(hub, vehicle), 'Anúncio pausado na OLX.')} className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><PauseCircle aria-hidden="true" className="h-4 w-4" />Pausar</button>}
            </span>
          </li>;
        })}</ul>
      </div>}

      {tab === 'conversas' && !chatAllowed && <div data-olx-chat-locked className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm">
        <Lock aria-hidden="true" className="mt-0.5 h-5 w-5 text-slate-500" />
        <div><strong className="block">Chat OLX no painel faz parte do pacote Premium.</strong>
          <span className="text-slate-600">No seu pacote, as mensagens dos compradores continuam chegando no app da OLX. No Premium, elas aparecem aqui, viram leads no funil e são respondidas sem sair do painel.</span></div>
      </div>}

      {tab === 'conversas' && chatAllowed && <div data-olx-chat className="grid overflow-hidden rounded-2xl border border-slate-200 bg-white md:grid-cols-[18rem_minmax(0,1fr)]">
        <div aria-label="Conversas da OLX" className="border-b border-slate-200 p-3 md:border-b-0 md:border-r">
          {!hub.conversations.length && <p className="p-3 text-sm text-slate-600">Nenhuma conversa ainda. {listed.length ? 'Use "Simular nova mensagem" para ver um comprador chegando.' : 'Publique um veículo em Anúncios para receber mensagens.'}</p>}
          {hub.conversations.map(item => <button key={item.id} type="button" aria-pressed={selected === item.id} onClick={() => openConversation(item.id)} className={`mb-1 w-full rounded-xl border px-3 py-3 text-left text-sm ${selected === item.id ? 'border-blue-500 bg-slate-100 text-slate-900' : 'border-transparent text-slate-700 hover:bg-slate-100'}`}>
            <span className="flex items-center justify-between gap-2"><strong className="truncate">{item.buyer}</strong>{item.unread > 0 && <span className="rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">{item.unread}</span>}</span>
            <span className="block truncate text-xs">{item.vehicleTitle}</span>
            <span className="block truncate text-xs text-slate-500">{item.messages[item.messages.length - 1]?.text}</span>
          </button>)}
        </div>
        <div className="min-w-0 p-4 sm:p-5">
          {!conversation ? <p className="text-sm text-slate-600">Selecione uma conversa.</p> : <>
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
              <MessageCircle aria-hidden="true" className="h-5 w-5 text-blue-600" />
              <div className="min-w-0 flex-1"><h2 className="font-bold">{conversation.buyer}</h2><p className="text-xs text-slate-600">{conversation.vehicleTitle} · {brl(conversation.price)} · anúncio {conversation.adId}</p></div>
              {conversation.leadId && <button type="button" onClick={() => onNavigateTo?.('leads')} className="min-h-11 rounded-xl border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">Ver lead no funil</button>}
            </div>
            <ol aria-label="Mensagens" aria-live="polite" className="my-4 max-h-80 space-y-3 overflow-y-auto">
              {conversation.messages.map((message, index) => <li key={`${message.at}-${index}`} className={message.from === 'loja' ? 'ml-8 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900' : 'mr-8 rounded-2xl bg-slate-100 p-3 text-sm text-slate-900'}>
                <strong className={`block text-xs ${message.from === 'loja' ? 'text-blue-600' : 'text-slate-600'}`}>{message.from === 'loja' ? 'Loja' : conversation.buyer} · {time(message.at)}</strong>
                <span className="whitespace-pre-wrap break-words">{message.text}</span></li>)}
            </ol>
            <div className="mb-3 flex flex-wrap gap-2" aria-label="Respostas rápidas">{olxQuickReplies.map(item => <button key={item.id} type="button" onClick={() => setText(item.text)} className="min-h-9 rounded-full border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:border-blue-500 hover:bg-slate-50">{item.label}</button>)}</div>
            <form onSubmit={reply} className="space-y-3"><label className="block text-sm font-semibold">Resposta<textarea value={text} onChange={event => setText(event.target.value)} required maxLength={1000} rows={3} placeholder="Escreva para o comprador" className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900" /></label>
              <button type="submit" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-500"><Send aria-hidden="true" className="h-4 w-4" />Enviar pela OLX</button></form>
          </>}
        </div>
      </div>}
    </>}
  </section>;
}
