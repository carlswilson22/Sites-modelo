/**
 * server/src/logger.js
 * Logs estruturados (uma linha JSON por evento), sempre com installation_id e, nas requisições, request_id.
 * installation_id é o equivalente ao workspace_id do prompt mestre: cada cliente tem a sua instalação (D5).
 * Regra LGPD: nunca registrar corpo, query string, cabeçalhos, tokens ou dados pessoais. Só metadados.
 */
import crypto from 'node:crypto';

const VALID_ID = /^[A-Za-z0-9_-]{8,64}$/;

/** Usa o X-Request-Id recebido do proxy (Caddy) se for seguro; senão gera um novo. */
export const resolveRequestId = header => (VALID_ID.test(String(header || '')) ? String(header) : crypto.randomUUID());

export function createLogger({ installationId = 'local', enabled = true, write = line => process.stdout.write(`${line}\n`) } = {}) {
  const emit = (level, event, fields = {}) => {
    if (!enabled) return;
    write(JSON.stringify({ ts: new Date().toISOString(), level, event, installation_id: installationId, ...fields }));
  };
  return {
    info: (event, fields) => emit('info', event, fields),
    warn: (event, fields) => emit('warn', event, fields),
    error: (event, fields) => emit('error', event, fields)
  };
}

/** Logger padrão da instalação, para código fora de requisição (tarefas, auditoria, inicialização). */
export const logger = createLogger({ installationId: process.env.INSTALLATION_ID || 'local', enabled: process.env.LOG_REQUESTS !== 'false' });
