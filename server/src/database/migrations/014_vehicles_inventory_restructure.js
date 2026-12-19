/**
 * 014: reestruturação da tabela vehicles para Gestão de Estoque como fonte única:
 * - entry_date (data real de entrada no fuso America/Sao_Paulo), código interno, placa, chassi, RENAVAM
 * - lifecycle_status (disponivel, em_preparacao, reservado, vendido, devolvido, arquivado) sem romper FKs
 * - piso mínimo, referência FIPE, blindagem, vistoria, parceiro/consignado e anexos cifrados (AES-256-GCM)
 */
export const MIGRATION_014 = `
ALTER TABLE vehicles ADD COLUMN entry_date TEXT;
ALTER TABLE vehicles ADD COLUMN internal_code TEXT;
ALTER TABLE vehicles ADD COLUMN plate TEXT;
ALTER TABLE vehicles ADD COLUMN chassis TEXT;
ALTER TABLE vehicles ADD COLUMN renavam TEXT;
ALTER TABLE vehicles ADD COLUMN lifecycle_status TEXT NOT NULL DEFAULT 'disponivel' CHECK(lifecycle_status IN ('disponivel', 'em_preparacao', 'reservado', 'vendido', 'devolvido', 'arquivado'));
ALTER TABLE vehicles ADD COLUMN acquisition_origin TEXT DEFAULT '';
ALTER TABLE vehicles ADD COLUMN min_price REAL;
ALTER TABLE vehicles ADD COLUMN fipe_reference_month TEXT DEFAULT '';
ALTER TABLE vehicles ADD COLUMN armored INTEGER NOT NULL DEFAULT 0;
ALTER TABLE vehicles ADD COLUMN armored_data TEXT;
ALTER TABLE vehicles ADD COLUMN inspection_checklist TEXT;
ALTER TABLE vehicles ADD COLUMN partner_data TEXT;
ALTER TABLE vehicles ADD COLUMN consignment_summary TEXT;
ALTER TABLE vehicles ADD COLUMN internal_docs_encrypted TEXT;
ALTER TABLE vehicles ADD COLUMN reservation_data TEXT;
ALTER TABLE vehicles ADD COLUMN sale_data TEXT;
ALTER TABLE vehicles ADD COLUMN returned_at TEXT;
ALTER TABLE vehicles ADD COLUMN return_reason TEXT DEFAULT '';
ALTER TABLE vehicles ADD COLUMN archived_at TEXT;
ALTER TABLE vehicles ADD COLUMN archive_reason TEXT DEFAULT '';

UPDATE vehicles
SET
  lifecycle_status = CASE
    WHEN status IN ('disponivel', 'em_preparacao', 'reservado', 'vendido', 'devolvido', 'arquivado') THEN status
    ELSE 'disponivel'
  END,
  internal_code = COALESCE(internal_code, 'EST-' || printf('%04d', id));

CREATE INDEX IF NOT EXISTS idx_vehicles_lifecycle ON vehicles(lifecycle_status, is_published);
CREATE INDEX IF NOT EXISTS idx_vehicles_plate ON vehicles(plate);
CREATE INDEX IF NOT EXISTS idx_vehicles_internal_code ON vehicles(internal_code);
CREATE INDEX IF NOT EXISTS idx_vehicles_entry_date ON vehicles(entry_date);
`;
