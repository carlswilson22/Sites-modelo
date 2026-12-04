import React, { useEffect, useMemo, useState } from 'react';
import { MessageCircle, Send } from 'lucide-react';
import { isRemote } from '../../services/remote';
import { readOlxDemoReplies, saveOlxDemoReply } from '../../services/olxChatDemo';

export function OlxChatDemo({ storeKey, vehicles = [] }) {
  const conversations = useMemo(() => [
    { id: 'interesse', name: 'Cliente de exemplo', vehicle: vehicles[0]?.nome || vehicles[0]?.title || 'Veículo do estoque', message: 'Olá! O veículo ainda está disponível?' },
    { id: 'visita', name: 'Outro contato de exemplo', vehicle: vehicles[1]?.nome || vehicles[1]?.title || 'Outro veículo do estoque', message: 'Gostaria de saber mais detalhes e combinar uma visita.' },
  ], [vehicles]);
  const [selected, setSelected] = useState('interesse');
  const [replies, setReplies] = useState([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (isRemote) return;
    try { setReplies(readOlxDemoReplies(storeKey)); setError(''); }
    catch (failure) { setError(failure.message); }
  }, [storeKey]);
  const conversation = conversations.find(item => item.id === selected);
  const submit = event => {
    event.preventDefault();
    try { setReplies(saveOlxDemoReply(storeKey, selected, text)); setText(''); setError(''); }
    catch (failure) { setError(failure.message || 'Não foi possível salvar a resposta.'); }
  };
  if (isRemote) return <section className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-800"><h2 className="font-bold">Chat OLX</h2><p className="mt-2 text-sm">A conexão com a OLX ainda não está configurada para esta loja.</p></section>;
  return <section data-olx-demo className="space-y-4 text-slate-900">
    <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"><strong>Demonstração do chat OLX.</strong> As conversas são exemplos e as respostas ficam somente neste navegador; nenhuma mensagem é enviada à OLX.</div>
    <div className="grid overflow-hidden rounded-2xl border border-slate-200 bg-white md:grid-cols-[16rem_minmax(0,1fr)]">
      <div aria-label="Conversas de exemplo" className="border-b border-slate-200 p-3 md:border-b-0 md:border-r">
        <h2 className="px-2 py-2 text-sm font-bold">Conversas</h2>
        {conversations.map(item => <button type="button" key={item.id} aria-pressed={selected === item.id} onClick={() => { setSelected(item.id); setText(''); setError(''); }} className={`w-full rounded-xl px-3 py-3 text-left text-sm ${selected === item.id ? 'bg-blue-100 text-blue-950' : 'text-slate-700 hover:bg-slate-100'}`}><strong className="block">{item.name}</strong><span className="block truncate text-xs">{item.vehicle}</span></button>)}
      </div>
      <div className="min-w-0 p-4 sm:p-5">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3"><MessageCircle aria-hidden="true" className="h-5 w-5 text-blue-700" /><div><h2 className="font-bold">{conversation.name}</h2><p className="text-xs text-slate-600">{conversation.vehicle}</p></div></div>
        <ol aria-label="Mensagens da conversa de exemplo" aria-live="polite" className="my-4 max-h-72 space-y-3 overflow-y-auto"><li className="mr-6 rounded-2xl bg-slate-100 p-3 text-sm"><strong className="block text-xs text-slate-600">Cliente de exemplo</strong>{conversation.message}</li>{replies.filter(message => message.conversationId === selected).map((message, index) => <li key={`${message.sentAt}-${index}`} className="ml-6 rounded-2xl bg-blue-100 p-3 text-sm"><strong className="block text-xs text-blue-800">Sua resposta de exemplo</strong><span className="whitespace-pre-wrap break-words">{message.text}</span></li>)}</ol>
        <form onSubmit={submit} className="space-y-3"><label className="block text-sm font-semibold">Resposta<textarea value={text} onChange={event => setText(event.target.value)} required maxLength={1000} rows={3} placeholder="Escreva uma resposta de exemplo" className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900" /></label>{error && <p role="alert" className="text-sm text-rose-700">{error}</p>}<button type="submit" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"><Send aria-hidden="true" className="h-4 w-4" />Salvar resposta de exemplo</button></form>
      </div>
    </div>
  </section>;
}
