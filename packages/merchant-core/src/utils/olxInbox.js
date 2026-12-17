/** Inbox da Central OLX: SLA, filtros, métricas, risco de golpe e payload de saída. */

export const LEAD_STAGES = [
  { id: 'novo', label: 'Novo' },
  { id: 'em_atendimento', label: 'Em atendimento' },
  { id: 'visita_agendada', label: 'Visita agendada' },
  { id: 'proposta', label: 'Proposta' },
  { id: 'perdido', label: 'Perdido' },
  { id: 'vendido', label: 'Vendido' },
];
export const leadStageLabels = Object.fromEntries(LEAD_STAGES.map(item => [item.id, item.label]));

export const CONVERSATION_FILTERS = [
  { id: 'todas', label: 'Todas' },
  { id: 'nao_lidas', label: 'Não lidas' },
  { id: 'sem_responsavel', label: 'Sem responsável' },
  { id: 'minhas', label: 'Minhas conversas' },
  { id: 'atrasadas', label: 'Atrasadas (SLA)' },
];

export const MESSAGE_STATUS_LABELS = { enviando: 'Enviando', enviada: 'Enviada', lida: 'Lida', falhou: 'Falhou', recebida: 'Recebida', nota: 'Nota interna' };

const kindOf = message => message?.kind || (message?.from === 'loja' ? 'loja' : message?.from === 'nota' ? 'nota' : 'cliente');

export function conversationSla(conversation, settings, now = new Date()) {
  const target = Number(settings?.sla?.firstResponseMinutes) || 30;
  const warn = Number.isFinite(Number(settings?.sla?.warnMinutes)) ? Number(settings.sla.warnMinutes) : Math.round(target * 0.66);
  const messages = Array.isArray(conversation?.messages) ? conversation.messages : [];
  const lastCustomer = [...messages].reverse().find(message => kindOf(message) === 'cliente');
  const lastStore = [...messages].reverse().find(message => kindOf(message) === 'loja');
  const pending = Boolean(lastCustomer) && (!lastStore || Date.parse(lastCustomer.at) > Date.parse(lastStore.at));
  if (!pending) return { level: 'ok', pending: false, minutes: 0, target, warn };
  const minutes = Math.max(0, Math.round((now.getTime() - Date.parse(lastCustomer.at)) / 60000));
  const level = minutes >= target ? 'late' : minutes >= warn ? 'warn' : 'ok';
  return { level, pending: true, minutes, target, warn };
}

export function filterConversations(conversations = [], { filter = 'todas', query = '', assignee = '', stage = '', settings, now = new Date(), currentUser = '' } = {}) {
  const term = String(query || '').trim().toLowerCase();
  return conversations.filter(item => {
    if (filter === 'nao_lidas' && !(Number(item.unread) > 0)) return false;
    if (filter === 'sem_responsavel' && item.assignee) return false;
    if (filter === 'minhas' && (!currentUser || item.assignee !== currentUser)) return false;
    if (filter === 'atrasadas' && conversationSla(item, settings, now).level !== 'late') return false;
    if (assignee && item.assignee !== assignee) return false;
    if (stage && (item.leadStage || 'novo') !== stage) return false;
    if (!term) return true;
    return [item.buyer, item.vehicleTitle, item.messages?.at(-1)?.text]
      .some(value => String(value || '').toLowerCase().includes(term));
  });
}

export function unreadTotal(conversations = []) {
  return conversations.reduce((sum, item) => sum + (Number(item.unread) || 0), 0);
}

export function averageFirstResponseMinutes(conversations = []) {
  const values = conversations.map(item => {
    const messages = Array.isArray(item.messages) ? item.messages : [];
    const firstCustomer = messages.find(message => kindOf(message) === 'cliente');
    const firstStore = messages.find(message => kindOf(message) === 'loja');
    if (!firstCustomer || !firstStore) return null;
    const diff = (Date.parse(firstStore.at) - Date.parse(firstCustomer.at)) / 60000;
    return Number.isFinite(diff) && diff >= 0 ? diff : null;
  }).filter(value => value !== null);
  if (!values.length) return null;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

const RISK_PATTERNS = [
  { key: 'link', label: 'link encurtado ou externo', regex: /(bit\.ly|tinyurl|encurtador|linktr\.ee|https?:\/\/[^\s]*\.(ru|tk|ml|ga|cf))/i },
  { key: 'codigo', label: 'pedido de código por SMS/WhatsApp', regex: /(c[oó]digo|token).{0,40}(sms|whatsapp|zap)/i },
  { key: 'pagamento', label: 'pagamento fora do padrão', regex: /(pix.{0,20}(pessoal|particular)|dep[oó]sito.{0,20}(conta|pessoal)|cripto|bitcoin)/i },
  { key: 'intermediario', label: 'intermediário pedindo para ocultar valor', regex: /((n[aã]o|sem) (declare|informe|fale)).{0,30}(valor|pre[cç]o)|(ocultar|esconder).{0,20}(valor|pre[cç]o)/i },
];

export function detectRisk(text) {
  const value = String(text || '');
  const reasons = RISK_PATTERNS.filter(pattern => pattern.regex.test(value)).map(pattern => pattern.label);
  return { risky: reasons.length > 0, reasons };
}

/** Payload enviado ao comprador: notas internas nunca saem da loja. */
export function outboundPayload(messages = []) {
  return messages
    .filter(message => kindOf(message) !== 'nota')
    .map(message => ({ text: message.text, at: message.at, author: message.author || null }));
}
