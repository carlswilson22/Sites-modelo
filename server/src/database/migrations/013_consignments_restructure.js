/**
 * 013: reestruturação da tabela consignments para suportar Contrato Estimatório completo:
 * - Qualificação PF/PJ e detalhamento estruturado/bancário cifrados em aes-256-gcm
 * - Preço anunciado, piso de negociação, carência de diária, regra da taxa de preparação,
 *   marco/multa/juros do repasse e regime de renovação
 * - Snapshot imutável cifrado do contrato emitido e código sequencial CSG-AAAA-NNNN
 */
export const MIGRATION_013 = `
ALTER TABLE consignments RENAME TO _consignments_v012;

CREATE TABLE consignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_id INTEGER UNIQUE NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  contract_code TEXT UNIQUE,
  person_type TEXT NOT NULL DEFAULT 'pf' CHECK(person_type IN ('pf', 'pj')),
  owner_name TEXT NOT NULL,
  owner_cpf_encrypted TEXT NOT NULL,
  owner_bank_data_encrypted TEXT,
  consignor_details_encrypted TEXT,
  bank_details_encrypted TEXT,
  contract_payload_encrypted TEXT,
  advertised_price REAL NOT NULL DEFAULT 0,
  min_sale_price REAL NOT NULL DEFAULT 0,
  remuneration_type TEXT NOT NULL CHECK(remuneration_type IN ('percentual', 'valor_liquido')),
  remuneration_value REAL NOT NULL,
  min_remuneration REAL DEFAULT 0,
  service_fee REAL DEFAULT 0,
  preparation_charge_rule TEXT NOT NULL DEFAULT 'on_sale_only' CHECK(preparation_charge_rule IN ('on_sale_only', 'early_unmotivated_withdrawal')),
  daily_storage_fee REAL DEFAULT 0,
  storage_grace_days INTEGER NOT NULL DEFAULT 5,
  contract_start DATE NOT NULL,
  contract_end DATE NOT NULL,
  renewal_mode TEXT NOT NULL DEFAULT 'termo_aditivo' CHECK(renewal_mode IN ('termo_aditivo', 'automatica_30d', 'sem_renovacao')),
  payout_deadline_days INTEGER DEFAULT 5,
  payout_late_penalty_pct REAL NOT NULL DEFAULT 2,
  payout_late_interest_pct REAL NOT NULL DEFAULT 1,
  advanced_expenses REAL DEFAULT 0,
  withdrawal_requested_at DATE,
  settled_at DATETIME,
  created_by INTEGER REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'ativo' CHECK(status IN ('ativo', 'liquidado', 'cancelado', 'expirado', 'devolvido')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO consignments (
  id, vehicle_id, contract_code, owner_name, owner_cpf_encrypted, owner_bank_data_encrypted,
  remuneration_type, remuneration_value, min_remuneration, service_fee, daily_storage_fee,
  contract_start, contract_end, payout_deadline_days, advanced_expenses, status, created_at, updated_at
)
SELECT
  c.id,
  c.vehicle_id,
  'CSG-' || COALESCE(strftime('%Y', c.created_at), strftime('%Y', 'now')) || '-' || printf('%04d', c.id),
  c.owner_name,
  c.owner_cpf_encrypted,
  c.owner_bank_data_encrypted,
  c.remuneration_type,
  c.remuneration_value,
  COALESCE(c.min_remuneration, 0),
  COALESCE(c.service_fee, 0),
  COALESCE(c.daily_storage_fee, 0),
  c.contract_start,
  c.contract_end,
  COALESCE(c.payout_deadline_days, 5),
  COALESCE(c.advanced_expenses, 0),
  c.status,
  COALESCE(c.created_at, CURRENT_TIMESTAMP),
  COALESCE(c.created_at, CURRENT_TIMESTAMP)
FROM _consignments_v012 c;

DROP TABLE _consignments_v012;

CREATE INDEX IF NOT EXISTS idx_consignments_status_end ON consignments(status, contract_end);
CREATE INDEX IF NOT EXISTS idx_consignments_code ON consignments(contract_code);
`;
