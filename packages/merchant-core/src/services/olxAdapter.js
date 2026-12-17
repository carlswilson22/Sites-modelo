/**
 * Adaptador da Central OLX.
 * Separa o modo Simulação/Homologação da API Oficial (OAuth 2.0 + Webhooks).
 * Nunca usa scraping nem automação não oficial de navegador.
 */
import { OLX_MODES } from '../utils/olxSettings.js';

export const OLX_ADAPTER_ERRORS = {
  noCredentials: 'Informe as credenciais OAuth 2.0 da conta profissional para usar a API oficial da OLX.',
  notHomologated: 'A integração oficial da OLX não está homologada para esta loja. Use o modo simulação ou conclua a homologação.',
  noTransport: 'O transporte da API oficial da OLX não está configurado neste ambiente.',
};

export function adapterMode(settings) {
  return settings?.mode === OLX_MODES.oficial ? OLX_MODES.oficial : OLX_MODES.simulacao;
}

export function isOfficialMode(settings) {
  return adapterMode(settings) === OLX_MODES.oficial;
}

export function assertOfficialReady({ credentials, homologated } = {}) {
  if (!credentials?.accessToken) throw new Error(OLX_ADAPTER_ERRORS.noCredentials);
  if (!homologated) throw new Error(OLX_ADAPTER_ERRORS.notHomologated);
  return true;
}

export function createOlxAdapter({ mode = OLX_MODES.simulacao, credentials = null, homologated = false, transport = null } = {}) {
  const official = mode === OLX_MODES.oficial;
  if (official) assertOfficialReady({ credentials, homologated });

  const call = async (action, payload) => {
    if (!official) return { mode: OLX_MODES.simulacao, delivered: false, action, payload };
    if (typeof transport !== 'function') throw new Error(OLX_ADAPTER_ERRORS.noTransport);
    return transport(action, payload);
  };

  return {
    mode: official ? OLX_MODES.oficial : OLX_MODES.simulacao,
    official,
    connect: () => call('connect'),
    disconnect: () => call('disconnect'),
    syncNow: () => call('sync'),
    publish: listing => call('publish', listing),
    update: listing => call('update', listing),
    pause: listing => call('pause', listing),
    resume: listing => call('resume', listing),
    sendMessage: message => call('sendMessage', message),
    markRead: conversationId => call('markRead', { conversationId }),
    health: hub => {
      if (!hub?.connected) return 'erro';
      if (!official) return 'conectado';
      const expiresAt = Date.parse(credentials?.expiresAt || '');
      if (!Number.isFinite(expiresAt)) return 'conectado';
      return expiresAt <= Date.now() ? 'reautenticacao' : expiresAt - Date.now() < 86400000 ? 'token_expirando' : 'conectado';
    },
  };
}
