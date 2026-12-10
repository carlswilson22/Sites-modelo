/**
 * server/src/app.js
 * Ponto de entrada do servidor de API para o Painel do Lojista.
 * Construído nativamente com Node 22 (node:http).
 */
import http from 'node:http';
import { parse as parseUrl } from 'node:url';
import { handleAuthRoutes } from './routes/authRoutes.js';
import { handleDashboardRoutes } from './routes/dashboardRoutes.js';
import { handleInventoryRoutes } from './routes/inventoryRoutes.js';
import { handleLeadRoutes } from './routes/leadRoutes.js';
import { handleReminderRoutes } from './routes/reminderRoutes.js';
import { handleTier2Routes } from './routes/tier2Routes.js';
import { handleTier3Routes } from './routes/tier3Routes.js';
import { getStoreTier } from './middlewares/tierGate.js';
import { config } from './config.js';
import { findPolicy } from './policy.js';
import { isModuleEnabled } from './modules.js';
import { authenticate } from './middlewares/authMiddleware.js';
import { authenticateCustomer, handleCustomerRoutes } from './routes/customerRoutes.js';
import { handleSettingsRoutes } from './routes/settingsRoutes.js';
import { handleUserRoutes } from './routes/userRoutes.js';
import { handleMediaRoutes } from './routes/mediaRoutes.js';
import { handleSiteRoutes } from './routes/siteRoutes.js';
import { handleVehicleDataRoutes } from './routes/vehicleDataRoutes.js';
import { handleStoreProfileRoutes } from './routes/storeProfileRoutes.js';
import { handleAccessRoutes } from './routes/accessRoutes.js';
import { sessionCookie } from './routes/authRoutes.js';
import { allowedOrigin, clientIp, readJsonBody, BodyTooLargeError } from './security/http.js';
import { adminKeyValid } from './security/adminKey.js';
import { recordAccess } from './services/accessLog.js';
import { createLogger, resolveRequestId } from './logger.js';

export function createServer(settings = config) {
  const log = settings.logger || createLogger({ installationId: settings.installationId, enabled: settings.logRequests !== false });
  return http.createServer(async (req, res) => {
    // 0. Identificador da requisição (devolvido ao front e presente em todos os logs) e log estruturado ao terminar.
    const started = process.hrtime.bigint();
    const requestId = resolveRequestId(req.headers['x-request-id']);
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    res.on('finish', () => {
      // Registro legal de acesso (Marco Civil, art. 15): fica no banco da instalação, com IP, por 6 meses.
      if (settings.accessLog !== false) {
        recordAccess({ ip: clientIp(req, settings.trustProxy), method: req.method, path: String(req.url || '').split('?')[0], status: res.statusCode,
          actor: req.authUser ? 'staff' : req.authCustomer ? 'customer' : 'public', userId: req.authUser?.id ?? null, requestId });
      }
      // Log operacional: só metadados, sem IP, query string, corpo, cabeçalhos ou dados pessoais.
      log.info('http_request', {
        request_id: requestId,
        method: req.method,
        path: String(req.url || '').split('?')[0],
        status: res.statusCode,
        duration_ms: Number((process.hrtime.bigint() - started) / 1000n) / 1000
      });
    });

    // 1. CORS por lista de origens (nunca reflete qualquer origem) e cabeçalhos de segurança
    const origin = allowedOrigin(req.headers.origin, settings);
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Expose-Headers', 'X-Request-Id');
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (settings.isProduction) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    req.trustProxy = settings.trustProxy;
    req.settings = settings;

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }

    const { pathname } = parseUrl(req.url, true);

    // 2. Leitura do corpo JSON com limite de tamanho
    let body = null;
    if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
      try {
        const isUpload = /^\/api\/(vehicles\/\d+|store)\/media$/.test(pathname) || pathname === '/api/ai/photo-inspection';
        body = await readJsonBody(req, isUpload ? settings.maxUploadBytes : settings.maxBodyBytes);
      } catch (err) {
        const tooLarge = err instanceof BodyTooLargeError;
        res.writeHead(tooLarge ? 413 : 400, { 'Content-Type': 'application/json', ...(tooLarge ? { Connection: 'close' } : {}) });
        res.end(JSON.stringify({ error: tooLarge ? 'Conteúdo grande demais.' : 'Payload JSON inválido.' }));
        // Só fecha a conexão depois que a resposta foi entregue.
        if (tooLarge) res.on('finish', () => req.destroy());
        return;
      }
    }

    try {
      // 2.5 Política central de acesso (negar por padrão) e módulos contratados
      const rule = findPolicy(req.method, pathname);
      const deny = (status, error, extra = {}) => {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error, ...extra }));
      };
      if (!rule) return deny(404, 'Endpoint não encontrado ou não disponível neste modelo.');
      if (rule.module && !isModuleEnabled(rule.module)) return deny(404, 'Recurso não contratado nesta instalação.');
      req.moduleApproved = Boolean(rule.module);
      if (rule.access === 'staff') {
        const auth = authenticate(req);
        if (!auth.authenticated) {
          if (auth.clearCookie) res.setHeader('Set-Cookie', sessionCookie('', 0, settings.isProduction));
          return deny(auth.status, auth.error, auth.code ? { code: auth.code } : undefined);
        }
        req.auth = auth;
        req.authUser = auth.user;
        req.authSessionId = auth.sessionId;
        // Senha provisória: nada funciona até a troca.
        if (auth.user.mustChangePassword && !['/api/auth/me', '/api/auth/change-password'].includes(pathname)) {
          return deny(403, 'Troque a senha provisória para continuar.');
        }
        if (rule.roles && auth.user.role !== 'proprietario' && !rule.roles.includes(auth.user.role)) {
          return deny(403, `Acesso negado: perfil '${auth.user.role}' sem permissão para esta operação.`);
        }
      } else if (rule.access === 'customer') {
        if (!authenticateCustomer(req)) return deny(401, 'Entre na sua conta para continuar.');
        req.authCustomer = true;
      } else if (rule.access === 'provider') {
        if (!adminKeyValid(req)) return deny(403, 'Acesso restrito à empresa fornecedora.');
        req.isProvider = true;
      }

      // 2.6 Rotas da fase M2, aba Loja e aba Acessos
      for (const handler of [handleVehicleDataRoutes, handleSettingsRoutes, handleStoreProfileRoutes, handleAccessRoutes, handleUserRoutes, handleMediaRoutes, handleCustomerRoutes, handleSiteRoutes]) {
        if (await handler(req, res, pathname, body)) return;
      }

      // 3. Rota de Health Check e status da loja
      if (pathname === '/api/health' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
          status: 'ok',
          tier: getStoreTier(),
          engine: 'Auto-Dealership Merchant API',
          timestamp: new Date().toISOString()
        }));
      }

      // 4. Roteamento de Autenticação (E1 - Nível 1)
      const authHandled = await handleAuthRoutes(req, res, pathname, body);
      if (authHandled) return;

      // 5. Roteamento de Dashboard e Métricas (E2 / I5 / A5)
      const dashboardHandled = await handleDashboardRoutes(req, res, pathname);
      if (dashboardHandled) return;

      // 6. Roteamento de Estoque e Fotos (E3, E4, E5 - Nível 1)
      const inventoryHandled = await handleInventoryRoutes(req, res, pathname, body);
      if (inventoryHandled) return;

      // 7. Roteamento de Contatos e Leads (E6 - Nível 1)
      const leadHandled = await handleLeadRoutes(req, res, pathname, body);
      if (leadHandled) return;
      if (await handleReminderRoutes(req, res, pathname, body)) return;

      // 8. Roteamento de Recursos Avançados do Nível 2 (I1 a I8)
      const tier2Handled = await handleTier2Routes(req, res, pathname, body);
      if (tier2Handled) return;

      // 9. Roteamento de Recursos Exclusivos do Nível 3 (A1 a A8)
      const tier3Handled = await handleTier3Routes(req, res, pathname, body);
      if (tier3Handled) return;

      // 10. Rota não encontrada
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Endpoint não encontrado ou não disponível neste modelo.' }));
    } catch (err) {
      log.error('unhandled_error', { request_id: requestId, method: req.method, path: pathname, error: err?.name || 'Error', message: String(err?.message || err).slice(0, 300), stack: err?.stack });
      if (res.headersSent) return res.end();
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Erro interno do servidor.', request_id: requestId }));
    }
  });
}
