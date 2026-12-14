/**
 * server/src/routes/contractRoutes.js
 * Rotas protegidas da aba Contratos (Core em todos os pacotes).
 */
import { getDb } from '../database/db.js';
import { authenticate } from '../middlewares/authMiddleware.js';
import { clientIp } from '../security/http.js';
import { sendJson } from './util.js';
import {
  cancelContractTransaction,
  generateContractTransaction,
  getContractDetail,
  getContractPrefill,
  listContracts
} from '../services/contractService.js';

export function isContractRoute(pathname) {
  return pathname === '/api/contracts' ||
    pathname === '/api/contracts/prefill' ||
    pathname === '/api/contracts/generate' ||
    /^\/api\/contracts\/\d+$/.test(pathname) ||
    /^\/api\/contracts\/\d+\/cancel$/.test(pathname);
}

export async function handleContractRoutes(req, res, pathname, body) {
  if (!isContractRoute(pathname)) return false;

  const auth = req.auth || authenticate(req);
  if (!auth.authenticated) return sendJson(res, auth.status, { error: auth.error });
  if (auth.user.mustChangePassword) {
    return sendJson(res, 403, { error: 'Troque a senha provisória para continuar.' });
  }

  const db = getDb();
  const ip = () => clientIp(req, req.trustProxy);

  if (pathname === '/api/contracts/prefill' && req.method === 'GET') {
    return sendJson(res, 200, getContractPrefill(db));
  }

  if (pathname === '/api/contracts' && req.method === 'GET') {
    const url = new URL(req.url || pathname, 'http://localhost');
    const contracts = listContracts(db, auth.user, {
      q: url.searchParams.get('q') || '',
      type: url.searchParams.get('type') || '',
      status: url.searchParams.get('status') || ''
    });
    return sendJson(res, 200, contracts);
  }

  const detailMatch = pathname.match(/^\/api\/contracts\/(\d+)$/);
  if (detailMatch && req.method === 'GET') {
    const result = getContractDetail(db, auth.user, parseInt(detailMatch[1], 10));
    return sendJson(res, result.status, result.data);
  }

  if (pathname === '/api/contracts/generate' && req.method === 'POST') {
    const result = generateContractTransaction(db, auth.user, body || {}, ip());
    return sendJson(res, result.status, result.data);
  }

  const cancelMatch = pathname.match(/^\/api\/contracts\/(\d+)\/cancel$/);
  if (cancelMatch && req.method === 'POST') {
    const result = cancelContractTransaction(db, auth.user, parseInt(cancelMatch[1], 10), body || {}, ip());
    return sendJson(res, result.status, result.data);
  }

  return false;
}
