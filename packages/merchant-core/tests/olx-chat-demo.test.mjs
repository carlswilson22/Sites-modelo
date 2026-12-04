import test from 'node:test';
import assert from 'node:assert/strict';
import { olxDemoStorageKey, readOlxDemoReplies, saveOlxDemoReply } from '../src/services/olxChatDemo.js';

function memoryStorage() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}

test('respostas de exemplo são isoladas por loja e conversa', () => {
  const storage = memoryStorage();
  saveOlxDemoReply('luxury', 'interesse', '  Ainda está disponível.  ', storage);
  saveOlxDemoReply('luxury', 'visita', 'Podemos combinar.', storage);
  assert.deepEqual(readOlxDemoReplies('luxury', storage).map(({ conversationId, text }) => [conversationId, text]), [['interesse', 'Ainda está disponível.'], ['visita', 'Podemos combinar.']]);
  assert.deepEqual(readOlxDemoReplies('other', storage), []);
});

test('rejeita respostas inválidas sem sobrescrever dados anteriores', () => {
  const storage = memoryStorage();
  const key = olxDemoStorageKey('luxury');
  storage.setItem(key, '{inválido');
  assert.throws(() => saveOlxDemoReply('luxury', 'interesse', 'Resposta', storage), /ler as respostas/);
  assert.equal(storage.getItem(key), '{inválido');
  assert.throws(() => saveOlxDemoReply('luxury', 'inexistente', 'Resposta', storage), /conversa/);
  assert.throws(() => saveOlxDemoReply('luxury', 'interesse', ' ', storage), /mensagem/);
  assert.throws(() => saveOlxDemoReply('luxury', 'interesse', 'x'.repeat(1001), storage), /mensagem/);
});

test('não informa sucesso se o armazenamento falha', () => {
  const storage = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
  assert.throws(() => saveOlxDemoReply('luxury', 'visita', 'Resposta', storage), /salvar/);
});
