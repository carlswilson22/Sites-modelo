// Pacote desta instalação (VITE_STORE_TIER). Sem a variável, vale o pacote de referência deste visual (3).
import { resolveStoreTier, planAllows, pageAllowed } from '../../../../packages/merchant-core/src/utils/storePlan.js';

export const storeTier = resolveStoreTier(3);
export const allows = feature => planAllows(storeTier, feature);
export const allowsPage = page => pageAllowed(storeTier, page);
