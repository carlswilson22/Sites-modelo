/**
 * 011: controle de acessos, janela deslizante de inatividade (10 min),
 * controle de concorrência otimista em usuários e bloqueio progressivo de login.
 */
export const MIGRATION_011 = `
ALTER TABLE users ADD COLUMN last_login_at TEXT;
ALTER TABLE users ADD COLUMN version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE sessions ADD COLUMN last_seen_at TEXT;
ALTER TABLE sessions ADD COLUMN revoked_at TEXT;
ALTER TABLE sessions ADD COLUMN revoked_reason TEXT;

UPDATE sessions
SET last_seen_at = COALESCE(last_seen_at, created_at, CURRENT_TIMESTAMP)
WHERE last_seen_at IS NULL;

CREATE TABLE IF NOT EXISTS login_failures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email_normalized TEXT NOT NULL,
  ip_address TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  first_failed_at TEXT NOT NULL,
  locked_until TEXT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(email_normalized, ip_address)
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_active ON sessions(user_id, revoked_at, last_seen_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created ON audit_logs(action, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_login_failures_lookup ON login_failures(email_normalized, ip_address, locked_until);
`;
