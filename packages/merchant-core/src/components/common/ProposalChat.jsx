import React, { useEffect, useRef, useState } from 'react';
import { storeSync } from '../../services/storeSync';
import { getProposal, replyToProposal, sendProposalMessage } from '../../services/proposalChat';

const input = 'mt-1 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-sm text-slate-900';

function Messages({ messages }) {
  return <ol aria-label="Mensagens da conversa" aria-live="polite" className="max-h-64 space-y-2 overflow-y-auto">
    {(messages || []).map(message => <li key={message.id} className={`rounded-xl px-3 py-2 text-sm ${message.sender === 'loja' ? 'bg-blue-100 text-slate-900' : 'bg-slate-100 text-slate-900'}`}>
      <strong className="block text-xs">{message.sender === 'loja' ? 'Loja' : 'Cliente'}</strong><span className="whitespace-pre-wrap break-words">{message.text}</span>
    </li>)}
  </ol>;
}

export function ProposalChat({ vehicle, storeKey }) {
  const [lead, setLead] = useState(() => getProposal(storeKey, vehicle.id));
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState('');
  useEffect(() => storeSync.subscribe(storeKey, detail => {
    if (detail.type === 'LEADS_UPDATED') setLead(getProposal(storeKey, vehicle.id));
  }), [storeKey, vehicle.id]);
  const submit = async event => {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { await sendProposalMessage(storeKey, { vehicle, name, text }); setLead(getProposal(storeKey, vehicle.id)); setText(''); }
    catch (failure) { setError(failure.message || 'Não foi possível enviar a proposta.'); }
    finally { lock.current = false; setBusy(false); }
  };
  if (storeSync.isRemote) return <p role="status" className="text-sm text-slate-300">O chat de propostas ainda não está conectado ao servidor da loja.</p>;
  return <div className="space-y-3" data-proposal-chat={vehicle.id}>
    <p className="text-xs text-slate-300">Demonstração: a conversa fica neste navegador e aparece no painel da loja aberto aqui. Não envie dados pessoais reais.</p>
    <Messages messages={lead?.messages} />
    <form onSubmit={submit} className="space-y-3">
      {!lead && <label className="block text-sm text-slate-200">Nome para a conversa<input required minLength={2} maxLength={100} value={name} onChange={event => setName(event.target.value)} className={input} /></label>}
      <label className="block text-sm text-slate-200">{lead ? 'Sua mensagem' : 'Sua proposta'}<textarea required maxLength={1000} rows={3} value={text} onChange={event => setText(event.target.value)} className={input} /></label>
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      <button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Enviando…' : lead ? 'Enviar mensagem' : 'Enviar proposta'}</button>
    </form>
  </div>;
}

export function MerchantProposalChat({ lead, storeKey }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const submit = async event => {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { await replyToProposal(storeKey, lead.id, text); setText(''); }
    catch (failure) { setError(failure.message || 'Não foi possível responder.'); }
    finally { lock.current = false; setBusy(false); }
  };
  return <details className="mt-3 rounded-xl border border-slate-300 bg-white p-3 text-slate-900" data-merchant-proposal={lead.id}>
    <summary className="cursor-pointer font-semibold text-blue-700">Conversa da proposta ({lead.messages?.length || 0})</summary>
    <div className="mt-3 space-y-3"><Messages messages={lead.messages} /><form onSubmit={submit} className="space-y-2">
      <label className="block text-sm">Resposta da loja<textarea required rows={2} maxLength={1000} value={text} onChange={event => setText(event.target.value)} className={input} /></label>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      <button disabled={busy} type="submit" className="min-h-11 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Enviando…' : 'Responder no site'}</button>
    </form></div>
  </details>;
}
