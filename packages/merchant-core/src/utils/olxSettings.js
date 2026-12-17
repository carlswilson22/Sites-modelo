/**
 * Configurações da Central OLX por loja.
 * SLA, cota de anúncios, templates e horário são parâmetros editáveis: nada fica travado na UI.
 */
export const OLX_MODES = { simulacao: 'simulacao', oficial: 'oficial' };

export const OLX_HEALTH_LABELS = {
  conectado: 'Conectado',
  token_expirando: 'Token expirando',
  reautenticacao: 'Reautenticação necessária',
  erro: 'Erro',
};

export const defaultQuickReplies = () => ([
  { id: 'disponibilidade', label: 'Ainda disponível', text: 'Olá! Sim, o veículo continua disponível. Quer agendar uma visita para conhecer?' },
  { id: 'troca', label: 'Aceita troca', text: 'Aceitamos seu usado na troca. Me envie modelo, ano e quilometragem para avaliarmos.' },
  { id: 'financiamento', label: 'Opções de financiamento', text: 'Trabalhamos com financiamento. Quanto pretende dar de entrada? Já simulo as parcelas.' },
  { id: 'endereco', label: 'Endereço e horário', text: 'Estamos abertos de segunda a sábado. Posso enviar o endereço e o horário de atendimento?' },
  { id: 'test_drive', label: 'Agendar test-drive', text: 'Podemos agendar seu test-drive. Qual dia e horário ficam melhores para você?' },
]);

export const defaultOlxSettings = () => ({
  mode: OLX_MODES.simulacao,
  adQuota: 50,
  minPhotos: 3,
  sla: { firstResponseMinutes: 30, warnMinutes: 20, businessStart: '08:00', businessEnd: '18:00' },
  quickReplies: defaultQuickReplies(),
  autoPauseOnSold: true,
  webhook: { enabled: false, url: '' },
  tokenExpiresAt: null,
});

const integer = (value, fallback, min, max) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.round(parsed))) : fallback;
};
const text = (value, fallback = '') => (typeof value === 'string' ? value.trim() : fallback);

export function normalizeOlxSettings(value) {
  const base = defaultOlxSettings();
  const source = value && typeof value === 'object' ? value : {};
  const sla = source.sla && typeof source.sla === 'object' ? source.sla : {};
  const webhook = source.webhook && typeof source.webhook === 'object' ? source.webhook : {};
  const replies = Array.isArray(source.quickReplies) && source.quickReplies.length
    ? source.quickReplies
      .filter(item => item && text(item.text))
      .map((item, index) => ({ id: text(item.id) || `reply-${index}`, label: text(item.label) || `Modelo ${index + 1}`, text: text(item.text) }))
    : base.quickReplies;
  return {
    mode: source.mode === OLX_MODES.oficial ? OLX_MODES.oficial : OLX_MODES.simulacao,
    adQuota: integer(source.adQuota, base.adQuota, 1, 9999),
    minPhotos: integer(source.minPhotos, base.minPhotos, 1, 30),
    sla: {
      firstResponseMinutes: integer(sla.firstResponseMinutes, base.sla.firstResponseMinutes, 1, 2880),
      warnMinutes: integer(sla.warnMinutes, base.sla.warnMinutes, 0, 2880),
      businessStart: text(sla.businessStart, base.sla.businessStart),
      businessEnd: text(sla.businessEnd, base.sla.businessEnd),
    },
    quickReplies: replies,
    autoPauseOnSold: source.autoPauseOnSold !== false,
    webhook: { enabled: webhook.enabled === true, url: text(webhook.url) },
    tokenExpiresAt: text(source.tokenExpiresAt) || null,
  };
}
