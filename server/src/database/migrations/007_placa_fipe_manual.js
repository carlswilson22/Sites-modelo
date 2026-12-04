/**
 * 007: consulta por placa (cache de 30 dias) e tabela FIPE mantida manualmente pela loja.
 * vehicle_lookups guarda só dados do veículo: nunca dados do proprietário (LGPD).
 */
export const MIGRATION_007 = `
CREATE TABLE IF NOT EXISTS fipe_references (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  year_model INTEGER NOT NULL,
  match_key TEXT NOT NULL UNIQUE,
  fipe_code TEXT,
  value REAL NOT NULL CHECK (value > 0),
  reference_month TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  created_by INTEGER,
  updated_by INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS fipe_references_brand_year_idx ON fipe_references(brand, year_model);

CREATE TABLE IF NOT EXISTS vehicle_lookups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plate TEXT NOT NULL UNIQUE,
  provider TEXT NOT NULL,
  data TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  created_by INTEGER
);
`;
