/**
 * 010: dados da aba "Loja" (perfil institucional/cadastral, mídias da loja,
 * cobrança do plano/avulsos configurada pelo fornecedor e faturas somente leitura).
 * Nenhum campo desta migração é exposto publicamente nesta etapa.
 */
export const MIGRATION_010 = `
CREATE TABLE IF NOT EXISTS store_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  store_name TEXT NOT NULL DEFAULT '',
  short_description TEXT NOT NULL DEFAULT '',
  legal_name TEXT NOT NULL DEFAULT '',
  trade_name TEXT NOT NULL DEFAULT '',
  cnpj TEXT NOT NULL DEFAULT '',
  responsible_name_encrypted TEXT,
  whatsapp TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address_street TEXT NOT NULL DEFAULT '',
  address_number TEXT NOT NULL DEFAULT '',
  address_complement TEXT NOT NULL DEFAULT '',
  address_neighborhood TEXT NOT NULL DEFAULT '',
  address_city TEXT NOT NULL DEFAULT '',
  address_state TEXT NOT NULL DEFAULT '',
  address_zip TEXT NOT NULL DEFAULT '',
  maps_url TEXT NOT NULL DEFAULT '',
  business_hours_json TEXT NOT NULL DEFAULT '{}',
  social_links_json TEXT NOT NULL DEFAULT '{}',
  about_text TEXT NOT NULL DEFAULT '',
  differentials_json TEXT NOT NULL DEFAULT '[]',
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS store_media (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot TEXT NOT NULL CHECK (slot IN ('logo', 'favicon', 'cover', 'gallery')),
  storage_key TEXT NOT NULL,
  url TEXT NOT NULL,
  content_type TEXT NOT NULL CHECK (content_type IN ('image/webp', 'image/png', 'image/jpeg')),
  file_size INTEGER NOT NULL CHECK (file_size > 0),
  alt_text TEXT NOT NULL DEFAULT '',
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_store_media_singleton
  ON store_media(slot) WHERE slot IN ('logo', 'favicon', 'cover');
CREATE INDEX IF NOT EXISTS idx_store_media_slot_order
  ON store_media(slot, order_index, id);

CREATE TABLE IF NOT EXISTS store_billing (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  package_amount_cents INTEGER NULL CHECK (package_amount_cents IS NULL OR package_amount_cents >= 0),
  addon_prices_json TEXT NOT NULL DEFAULT '{}',
  adjustments_json TEXT NOT NULL DEFAULT '[]',
  due_day INTEGER NULL CHECK (due_day IS NULL OR (due_day >= 1 AND due_day <= 31)),
  payment_method TEXT NOT NULL DEFAULT '',
  payment_status TEXT NOT NULL DEFAULT 'nao_informado' CHECK (payment_status IN ('em_dia', 'em_atraso', 'nao_informado')),
  provider_contact TEXT NOT NULL DEFAULT '',
  provider_updated_at TEXT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS store_invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reference_month TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  due_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('paga', 'aberta', 'atrasada')),
  paid_at TEXT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_store_invoices_due ON store_invoices(due_date DESC, id DESC);

INSERT OR IGNORE INTO store_profile (id, store_name, trade_name) VALUES (1, '', '');
INSERT OR IGNORE INTO store_billing (id) VALUES (1);
`;
