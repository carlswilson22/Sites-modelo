/**
 * 008: registros de acesso à aplicação (Marco Civil da Internet, art. 15): data e hora, IP, rota e resultado.
 * Guardados por pelo menos 6 meses e depois eliminados (services/accessLog.js). Sem query string nem corpo.
 */
export const MIGRATION_008 = `
CREATE TABLE IF NOT EXISTS access_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  ip TEXT NOT NULL,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  status INTEGER NOT NULL,
  actor TEXT NOT NULL,
  user_id INTEGER,
  request_id TEXT
);
CREATE INDEX IF NOT EXISTS access_logs_ts_idx ON access_logs(ts);
`;
