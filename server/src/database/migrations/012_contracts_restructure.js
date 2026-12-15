/**
 * 012: reestruturação de contratos (veículo opcional para fora do estoque,
 * snapshot pessoal cifrado em aes-256-gcm, valores em centavos, cancelamento
 * auditável) e extensão cifrada da carteira de clientes.
 */
export const MIGRATION_012 = `
ALTER TABLE clients ADD COLUMN document_type TEXT NOT NULL DEFAULT 'cpf' CHECK(document_type IN ('cpf', 'cnpj'));
ALTER TABLE clients ADD COLUMN rg_encrypted TEXT;
ALTER TABLE clients ADD COLUMN details_encrypted TEXT;

ALTER TABLE contracts RENAME TO _contracts_v011;

CREATE TABLE contracts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('compra_venda', 'recibo_sinal', 'vistoria_simples', 'consignacao', 'compra_venda_troca', 'termo_aditivo')),
  vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE SET NULL,
  client_id INTEGER NOT NULL REFERENCES clients(id),
  parent_contract_id INTEGER REFERENCES contracts(id),
  terms_data TEXT NOT NULL DEFAULT '{}',
  snapshot_encrypted TEXT,
  total_cents INTEGER NOT NULL DEFAULT 0 CHECK(total_cents >= 0),
  deposit_cents INTEGER NOT NULL DEFAULT 0 CHECK(deposit_cents >= 0),
  buyer_name TEXT NOT NULL DEFAULT '',
  vehicle_title TEXT NOT NULL DEFAULT '',
  plate TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'emitido' CHECK(status IN ('rascunho', 'emitido', 'assinado', 'cancelado')),
  pdf_path TEXT,
  created_by INTEGER REFERENCES users(id),
  issued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cancelled_at TEXT,
  cancelled_by INTEGER REFERENCES users(id),
  cancel_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO contracts (
  id, code, type, vehicle_id, client_id, parent_contract_id, terms_data,
  status, pdf_path, created_by, issued_at, created_at, updated_at
)
SELECT
  c.id,
  c.code,
  c.type,
  c.vehicle_id,
  c.client_id,
  c.parent_contract_id,
  c.terms_data,
  c.status,
  c.pdf_path,
  c.created_by,
  COALESCE(c.created_at, CURRENT_TIMESTAMP),
  COALESCE(c.created_at, CURRENT_TIMESTAMP),
  COALESCE(c.created_at, CURRENT_TIMESTAMP)
FROM _contracts_v011 c
ORDER BY CASE WHEN c.parent_contract_id IS NULL THEN 0 ELSE 1 END, c.id ASC;

UPDATE contracts
SET
  buyer_name = COALESCE((SELECT cl.name FROM clients cl WHERE cl.id = contracts.client_id), ''),
  vehicle_title = COALESCE((SELECT v.title FROM vehicles v WHERE v.id = contracts.vehicle_id), '');

DROP TABLE _contracts_v011;

CREATE INDEX IF NOT EXISTS idx_contracts_status_created ON contracts(status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_contracts_type_created ON contracts(type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contracts_plate ON contracts(plate);
CREATE INDEX IF NOT EXISTS idx_contracts_created_by ON contracts(created_by, id DESC);
`;
