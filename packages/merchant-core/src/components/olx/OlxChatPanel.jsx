import React, { useState } from 'react';
import { AlertTriangle, CheckCheck, Clock, ExternalLink, MessageCircle, Send, ShieldAlert, StickyNote, UserRound } from 'lucide-react';
import { detectRisk, LEAD_STAGES, MESSAGE_STATUS_LABELS, leadStageLabels } from '../../utils/olxInbox.js';
import { brl, km as kmText, olxField, olxGhost, olxPrimary, olxSecondary, time } from './olxTheme.js';

const kindOf = message => message?.kind || (message?.from === 'loja' ? 'loja' : message?.from === 'nota' ? 'nota' : 'cliente');

export function OlxChatPanel({
  conversation, hub, official, sellers = [], vehicle, sendBlocked, onSend, onRetry, onAssign, onStage,
  onSuggestSimilar, onOpenPortal, onScheduleVisit, onFollowUp, onLinkProposal, onCopySummary,
}) {
  const [text, setText] = useState('');
  const [internal, setInternal] = useState(false);
  if (!conversation) return <div className="flex min-h-[20rem] items-center justify-center p-6 text-sm text-[#7a5a2e]">Selecione uma conversa para atender o comprador.</div>;

  const messages = conversation.messages || [];
  const lastCustomer = [...messages].reverse().find(message => kindOf(message) === 'cliente');
  const risk = detectRisk(lastCustomer?.text);
  const unavailable = vehicle && ['vendido', 'reservado', 'devolvido'].includes(String(vehicle.status || '').toLowerCase());

  const submit = event => {
    event.preventDefault();
    if (!text.trim()) return;
    onSend({ text, kind: internal ? 'nota' : 'loja' });
    setText('');
  };

  return <div data-olx-chat-panel className="flex min-w-0 flex-col">
    <div className="flex flex-wrap items-center gap-2 border-b border-[#f0e2c4] p-3">
      <MessageCircle aria-hidden="true" className="h-5 w-5 text-[#a9702a]" />
      <div className="min-w-0 flex-1">
        <h2 className="truncate font-bold text-[#4a3413]">{conversation.buyer}</h2>
        <p className="truncate text-xs text-[#7a5a2e]">{conversation.vehicleTitle} · {brl(conversation.price)} · anúncio {conversation.adId}</p>
      </div>
      <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${official ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>
        {official ? 'OLX Real' : 'Simulação'}
      </span>
      <label className="text-xs font-semibold text-[#6b4310]">Responsável
        <select aria-label="Vendedor responsável" value={conversation.assignee || ''} onChange={event => onAssign(event.target.value)} className={`${olxField} mt-0 min-h-9 py-1`}>
          <option value="">Sem responsável</option>
          {sellers.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      <label className="text-xs font-semibold text-[#6b4310]">Etapa do lead
        <select aria-label="Etapa do lead" value={conversation.leadStage || 'novo'} onChange={event => onStage(event.target.value)} className={`${olxField} mt-0 min-h-9 py-1`}>
          {LEAD_STAGES.map(stage => <option key={stage.id} value={stage.id}>{stage.label}</option>)}
        </select>
      </label>
    </div>

    {unavailable && <div className="flex flex-wrap items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
      <AlertTriangle aria-hidden="true" className="h-4 w-4" />
      <span>O veículo desta conversa não está mais disponível ({vehicle.status}).</span>
      <button type="button" onClick={onSuggestSimilar} className={olxGhost}>Sugerir veículos semelhantes do estoque</button>
    </div>}

    {risk.risky && <div className="flex items-start gap-2 border-b border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900">
      <ShieldAlert aria-hidden="true" className="mt-0.5 h-4 w-4" />
      <span><strong>Atenção:</strong> a mensagem do comprador tem sinais de risco ({risk.reasons.join('; ')}). Confirme os dados antes de prosseguir.</span>
    </div>}

    <ol aria-label="Mensagens" aria-live="polite" className="max-h-80 flex-1 space-y-3 overflow-y-auto p-3">
      {messages.map(message => {
        const kind = kindOf(message);
        return <li key={message.id || `${message.at}-${message.text}`} className={kind === 'loja' ? 'ml-8 rounded-2xl border border-[#e8d5a8] bg-[#fdf3df] p-3 text-sm text-[#4a3413]' : kind === 'nota' ? 'rounded-2xl border border-dashed border-[#d8bd85] bg-[#fffaf0] p-3 text-sm text-[#6b4310]' : 'mr-8 rounded-2xl bg-[#f4ead2] p-3 text-sm text-[#4a3413]'}>
          <strong className="flex items-center gap-1 text-xs text-[#8a6a3a]">
            {kind === 'loja' ? <><UserRound aria-hidden="true" className="h-3 w-3" />Loja{message.author ? ` · ${message.author}` : ''}</> : kind === 'nota' ? <><StickyNote aria-hidden="true" className="h-3 w-3" />Nota interna (não enviada)</> : conversation.buyer} · {time(message.at)}
          </strong>
          <span className="whitespace-pre-wrap break-words">{message.text}</span>
          {kind === 'loja' && <span className="mt-1 flex items-center gap-1 text-xs text-[#8a6a3a]">
            {message.status === 'falhou' ? <>
              <AlertTriangle aria-hidden="true" className="h-3 w-3 text-rose-600" />{MESSAGE_STATUS_LABELS.falhou}
              <button type="button" onClick={() => onRetry(message.id)} className={olxGhost}>Tentar novamente</button>
            </> : <><CheckCheck aria-hidden="true" className="h-3 w-3" />{MESSAGE_STATUS_LABELS[message.status] || MESSAGE_STATUS_LABELS.enviada}</>}
          </span>}
        </li>;
      })}
    </ol>

    {sendBlocked && <div className="flex flex-wrap items-center gap-2 border-t border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
      <AlertTriangle aria-hidden="true" className="h-4 w-4" />
      <span>O envio direto está indisponível para esta conversa na API homologada.</span>
      <button type="button" onClick={onOpenPortal} className={olxGhost}><ExternalLink aria-hidden="true" className="h-3 w-3" />Abrir conversa no portal OLX</button>
    </div>}

    <div className="flex flex-wrap gap-2 px-3 pt-3" aria-label="Respostas rápidas">
      {(hub.settings?.quickReplies || []).map(item => <button key={item.id} type="button" onClick={() => setText(item.text)} className="min-h-9 rounded-full border border-[#d8bd85] bg-white px-3 text-xs font-semibold text-[#6b4310] hover:bg-[#fdf3df]">{item.label}</button>)}
    </div>

    <form onSubmit={submit} className="space-y-2 p-3">
      <div className="flex items-center gap-2 text-xs font-semibold text-[#6b4310]">
        <button type="button" aria-pressed={!internal} onClick={() => setInternal(false)} className={internal ? olxGhost : olxPrimary}>Resposta ao cliente (OLX)</button>
        <button type="button" aria-pressed={internal} onClick={() => setInternal(true)} className={internal ? olxPrimary : olxGhost}>Nota interna da equipe</button>
      </div>
      <label className="block text-sm font-semibold text-[#5b3a12]">{internal ? 'Nota interna' : 'Resposta'}
        <textarea value={text} onChange={event => setText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) submit(event); }}
          maxLength={1000} rows={3} placeholder={internal ? 'Registre uma nota visível apenas para a equipe' : 'Escreva para o comprador'} className={olxField} />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-xs text-[#8a6a3a]"><Clock aria-hidden="true" className="h-3 w-3" />Enter envia · Shift+Enter quebra linha{!official ? ' · modo simulação' : ''}</span>
        <button type="submit" disabled={sendBlocked} className={olxPrimary}><Send aria-hidden="true" className="h-4 w-4" />{internal ? 'Salvar nota' : 'Enviar pela OLX'}</button>
      </div>
    </form>
  </div>;
}

export function OlxContextPanel({ conversation, vehicle, history, onScheduleVisit, onFollowUp, onLinkProposal, onCopySummary }) {
  const [visit, setVisit] = useState('');
  const [followUp, setFollowUp] = useState('');
  if (!conversation) return null;
  return <aside data-olx-context className="space-y-3 border-t border-[#f0e2c4] p-3 md:border-l md:border-t-0">
    <section>
      <h3 className="text-xs font-bold uppercase text-[#8a6a3a]">Veículo</h3>
      <p className="mt-1 text-sm font-semibold text-[#4a3413]">{conversation.vehicleTitle}</p>
      {vehicle ? <p className="text-xs text-[#7a5a2e]">{vehicle.year || 'ano —'} · {kmText(vehicle.km)} · {brl(vehicle.price)} · {vehicle.ownership_type === 'consignado' ? 'Consignado' : 'Próprio'} · {Number(vehicle.days_in_stock) || 0} dias em estoque</p>
        : <p className="text-xs text-[#7a5a2e]">Veículo não está mais no estoque ativo.</p>}
    </section>
    <section>
      <h3 className="text-xs font-bold uppercase text-[#8a6a3a]">Comprador</h3>
      <p className="mt-1 text-sm font-semibold text-[#4a3413]">{conversation.buyer}</p>
      <p className="text-xs text-[#7a5a2e]">{conversation.phone || 'telefone não informado'} · {conversation.city || 'origem não informada'}</p>
      <p className="text-xs text-[#7a5a2e]">{history} outra{history === 1 ? '' : 's'} conversa{history === 1 ? '' : 's'} deste contato</p>
      <p className="text-xs text-[#7a5a2e]">Etapa: {leadStageLabels[conversation.leadStage || 'novo']}</p>
    </section>
    <section className="space-y-2">
      <h3 className="text-xs font-bold uppercase text-[#8a6a3a]">Ações comerciais</h3>
      <label className="block text-xs font-semibold text-[#6b4310]">Agendar visita / test-drive
        <input type="datetime-local" value={visit} onChange={event => setVisit(event.target.value)} className={olxField} />
      </label>
      <button type="button" onClick={() => onScheduleVisit(visit)} disabled={!visit} className={olxSecondary}>Agendar visita</button>
      <label className="block text-xs font-semibold text-[#6b4310]">Marcar follow-up
        <input type="datetime-local" value={followUp} onChange={event => setFollowUp(event.target.value)} className={olxField} />
      </label>
      <button type="button" onClick={() => onFollowUp(followUp)} disabled={!followUp} className={olxSecondary}>Marcar follow-up</button>
      <button type="button" onClick={onLinkProposal} className={olxPrimary}>Vincular proposta / venda</button>
      <button type="button" onClick={onCopySummary} className={olxGhost}>Copiar resumo do atendimento</button>
    </section>
  </aside>;
}
