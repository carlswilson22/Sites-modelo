import React from 'react';
import { Clock, Inbox, Search, Users } from 'lucide-react';
import { CONVERSATION_FILTERS, LEAD_STAGES, averageFirstResponseMinutes, conversationSla, filterConversations, unreadTotal } from '../../utils/olxInbox.js';
import { OlxChatPanel, OlxContextPanel } from './OlxChatPanel.jsx';
import { olxField, olxSlaLabel, olxSlaStyle, time } from './olxTheme.js';

function Metric({ label, value }) {
  return <div className="rounded-xl border border-[#e8d5a8] bg-white px-3 py-2">
    <span className="block text-[0.65rem] font-semibold uppercase text-[#8a6a3a]">{label}</span>
    <strong className="text-lg text-[#4a3413]">{value}</strong>
  </div>;
}

export function OlxInboxTab({
  hub, vehicles, selectedId, filter, query, assignee, stage, currentUser, onFilter, onQuery, onAssignee, onStage,
  onSelect, onSend, onRetry, onAssign, onStageChange, onScheduleVisit, onFollowUp, onLinkProposal, onCopySummary,
  onSuggestSimilar, onOpenPortal, sendBlocked, official, sellers,
}) {
  const conversations = hub.conversations || [];
  const visible = filterConversations(conversations, { filter, query, assignee, stage, settings: hub.settings, currentUser });
  const conversation = conversations.find(item => item.id === selectedId) || null;
  const vehicle = conversation ? vehicles.find(item => String(item.id) === String(conversation.vehicleId)) : null;
  const history = conversation ? conversations.filter(item => item.phone && item.phone === conversation.phone).length : 0;
  const visits = conversations.filter(item => item.visitAt && new Date(item.visitAt).getMonth() === new Date().getMonth()).length;
  const average = averageFirstResponseMinutes(conversations);

  return <div data-olx-chat className="space-y-3">
    <div className="grid gap-2 sm:grid-cols-3">
      <Metric label="Não respondidas" value={unreadTotal(conversations)} />
      <Metric label="Tempo médio de 1ª resposta" value={average === null ? '—' : `${average} min`} />
      <Metric label="Visitas agendadas (mês)" value={visits} />
    </div>

    <div className="grid overflow-hidden rounded-2xl border border-[#e8d5a8] bg-white lg:grid-cols-[19rem_minmax(0,1fr)_17rem]">
      <div aria-label="Conversas da OLX" className="border-b border-[#f0e2c4] p-3 lg:border-b-0 lg:border-r">
        <label className="relative block text-sm">
          <span className="sr-only">Buscar conversa</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a9702a]" />
          <input value={query} onChange={event => onQuery(event.target.value)} placeholder="Comprador, mensagem ou modelo" className={`${olxField} mt-0 pl-9`} />
        </label>
        <div role="group" aria-label="Filtrar conversas" className="mt-2 flex flex-wrap gap-1">
          {CONVERSATION_FILTERS.map(item => <button key={item.id} type="button" aria-pressed={filter === item.id} onClick={() => onFilter(item.id)}
            className={`min-h-8 rounded-lg border px-2 text-[0.7rem] font-semibold ${filter === item.id ? 'border-[#7a4a12] bg-[#7a4a12] text-[#fff8ea]' : 'border-[#d8bd85] bg-white text-[#6b4310] hover:bg-[#fdf3df]'}`}>{item.label}</button>)}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1">
          <select aria-label="Filtrar por vendedor" value={assignee} onChange={event => onAssignee(event.target.value)} className={`${olxField} mt-0 min-h-8 py-1 text-xs`}>
            <option value="">Todos os vendedores</option>
            {sellers.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
          <select aria-label="Filtrar por etapa do lead" value={stage} onChange={event => onStage(event.target.value)} className={`${olxField} mt-0 min-h-8 py-1 text-xs`}>
            <option value="">Todas as etapas</option>
            {LEAD_STAGES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </div>

        <div className="mt-2 max-h-[26rem] space-y-1 overflow-y-auto">
          {!visible.length && <p className="p-2 text-xs text-[#7a5a2e]">{conversations.length ? 'Nenhuma conversa com esses filtros.' : 'Nenhuma conversa ainda. Use "Simular nova mensagem" para ver um comprador chegando.'}</p>}
          {visible.map(item => {
            const sla = conversationSla(item, hub.settings);
            return <button key={item.id} type="button" data-olx-conversation={item.id} aria-pressed={selectedId === item.id} onClick={() => onSelect(item.id)}
              className={`w-full rounded-xl border px-2.5 py-2 text-left text-sm ${selectedId === item.id ? 'border-[#a9702a] bg-[#fdf3df] text-[#4a3413]' : 'border-transparent text-[#5b3a12] hover:bg-[#fdf3df]'}`}>
              <span className="flex items-center gap-1.5">
                <span aria-label={olxSlaLabel[sla.level]} className={`h-2 w-2 shrink-0 rounded-full ${olxSlaStyle[sla.level]}`} />
                <strong className="min-w-0 flex-1 truncate">{item.buyer}</strong>
                {item.unread > 0 && <span className="rounded-full border border-amber-300 bg-amber-100 px-1.5 text-xs font-bold text-amber-900">{item.unread}</span>}
              </span>
              <span className="block truncate text-xs text-[#8a6a3a]">{item.vehicleTitle}</span>
              <span className="block truncate text-xs text-[#7a5a2e]">{item.messages.at(-1)?.text}</span>
              <span className="flex items-center justify-between text-[0.65rem] text-[#8a6a3a]">
                <span className="inline-flex items-center gap-1"><Users aria-hidden="true" className="h-3 w-3" />{item.assignee || 'sem responsável'}</span>
                <span>{time(item.updatedAt)}</span>
              </span>
            </button>;
          })}
        </div>
      </div>

      <OlxChatPanel conversation={conversation} hub={hub} official={official} sellers={sellers} vehicle={vehicle} sendBlocked={sendBlocked}
        onSend={onSend} onRetry={onRetry} onAssign={onAssign} onStage={onStageChange} onSuggestSimilar={onSuggestSimilar}
        onOpenPortal={onOpenPortal} onScheduleVisit={onScheduleVisit} onFollowUp={onFollowUp} onLinkProposal={onLinkProposal} onCopySummary={onCopySummary} />

      <OlxContextPanel conversation={conversation} vehicle={vehicle} history={history}
        onScheduleVisit={onScheduleVisit} onFollowUp={onFollowUp} onLinkProposal={onLinkProposal} onCopySummary={onCopySummary} />
    </div>
  </div>;
}
