/**
 * server/src/index.js
 * Inicialização do serviço de backend da loja individual.
 */
import { assertProductionReady, config } from './config.js';
assertProductionReady();

const { createServer } = await import('./app.js');
const { logger } = await import('./logger.js');
const { runSeed } = await import('./database/seed.js');
const { getStoreTier } = await import('./middlewares/tierGate.js');
const { startLeadReports } = await import('./services/leadReports.js');

const TIER = getStoreTier();

// Dados fictícios só em desenvolvimento ou na instalação de demonstração (SEED_DEMO=true).
if (config.seedDemo) {
  try {
    await runSeed(TIER);
    logger.info('database_ready', { seed_demo: true, tier: TIER });
  } catch (err) {
    logger.error('seed_failed', { message: String(err?.message || err).slice(0, 300) });
  }
} else {
  const { getDb } = await import('./database/db.js');
  getDb();
  logger.info('database_ready', { seed_demo: false, tier: TIER });
}

const server = createServer();
startLeadReports();
const { startAccessLogRetention } = await import('./services/accessLog.js');
startAccessLogRetention();

server.listen(config.port, () => {
  // Sempre registrado (mesmo com LOG_REQUESTS=false): o provisionamento e os testes esperam esta linha.
  process.stdout.write(`${JSON.stringify({ ts: new Date().toISOString(), level: 'info', event: 'server_started', installation_id: config.installationId, port: config.port, tier: TIER })}
`);
});
