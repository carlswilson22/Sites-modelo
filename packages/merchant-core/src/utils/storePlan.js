/**
 * packages/merchant-core/src/utils/storePlan.js
 * Pacote contratado x modelo visual (decisão de 04/12/2026): qualquer modelo visual pode ser usado com qualquer pacote.
 * O modelo define só o layout; os recursos da vitrine e do painel seguem o PACOTE, configurado por instalação em
 * VITE_STORE_TIER (1 = Basic, 2 = Expert, 3 = Premium). Sem a variável, vale o pacote de referência do modelo.
 * Espelha server/src/modules.js: um recurso fora do pacote não aparece no site.
 */

// Recursos da vitrine e o pacote mínimo de cada um (Anexo II do contrato).
export const VITRINE_FEATURES = {
  services: 2,          // financiamento independente; Serviços com agendamento está em todos os pacotes
  trade_in: 2,          // Troca Fácil
  favorites: 2,         // Favoritos do cliente
  // Reorganização de 04/12/2026: o visual panorâmico (Expert) traz estes recursos; o 360° foi retirado.
  compare: 2,           // comparador de veículos
  tco: 2,               // custo total de propriedade
  dossier: 2,           // dossiê do veículo
  price_alert: 2,       // interesse por condição de preço
  virtual_consultant: 2 // consultor virtual
};

// Páginas da vitrine que dependem de um recurso.
export const PAGE_FEATURE = {
  simulador: 'services',
  troca: 'trade_in',
  favoritos: 'favorites',
  comparador: 'compare',
  'consultor-ia': 'virtual_consultant'
};

export const normalizeTier = value => {
  const tier = parseInt(value, 10);
  return [1, 2, 3].includes(tier) ? tier : null;
};

/** Pacote da instalação: VITE_STORE_TIER, ou o pacote de referência do modelo visual. */
export function resolveStoreTier(fallback, env = import.meta.env) {
  return normalizeTier(env?.VITE_STORE_TIER) ?? normalizeTier(fallback) ?? 1;
}

export const planAllows = (tier, feature) => tier >= (VITRINE_FEATURES[feature] ?? 1);
export const pageAllowed = (tier, page) => !PAGE_FEATURE[page] || planAllows(tier, PAGE_FEATURE[page]);
export const tierName = tier => ({ 1: 'Basic', 2: 'Expert', 3: 'Premium' })[tier] || 'Basic';
