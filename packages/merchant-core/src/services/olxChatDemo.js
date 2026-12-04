const MAX_MESSAGE_LENGTH = 1000;

export function olxDemoStorageKey(storeKey) {
  return `store_olx_demo_${storeKey}`;
}

export function readOlxDemoReplies(storeKey, storage = globalThis.localStorage) {
  const raw = storage?.getItem(olxDemoStorageKey(storeKey));
  if (raw == null) return [];
  let messages;
  try { messages = JSON.parse(raw); } catch { throw new Error('Não foi possível ler as respostas salvas neste navegador.'); }
  if (!Array.isArray(messages) || messages.some(message => !message || typeof message.conversationId !== 'string' || typeof message.text !== 'string' || typeof message.sentAt !== 'string')) {
    throw new Error('Não foi possível ler as respostas salvas neste navegador.');
  }
  return messages;
}

export function saveOlxDemoReply(storeKey, conversationId, text, storage = globalThis.localStorage) {
  const content = typeof text === 'string' ? text.trim() : '';
  if (!['interesse', 'visita'].includes(conversationId)) throw new Error('Selecione uma conversa disponível.');
  if (!content || content.length > MAX_MESSAGE_LENGTH) throw new Error('Escreva uma mensagem de até 1.000 caracteres.');
  if (!storage) throw new Error('O armazenamento do navegador está indisponível.');
  const existing = readOlxDemoReplies(storeKey, storage);
  const next = [...existing, { conversationId, text: content, sentAt: new Date().toISOString() }];
  try { storage.setItem(olxDemoStorageKey(storeKey), JSON.stringify(next)); }
  catch { throw new Error('Não foi possível salvar a resposta neste navegador.'); }
  return next;
}
