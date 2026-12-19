/**
 * server/src/services/vehicleInput.js
 * Validação e criação de veículos, compartilhadas pela API de estoque e pela importação de planilha.
 */
import { slugify } from '../routes/util.js';
import { encryptSensitive } from '../security/crypto.js';
import {
  formatPlate,
  isValidChassis,
  isValidPlate,
  isValidRenavam,
  normalizeChassis,
  normalizePlate,
  normalizeRenavam
} from '../../../packages/merchant-core/src/utils/contractRules.js';
import { normalizeEntryDate } from '../../../packages/merchant-core/src/utils/vehicles.js';

export const STATUSES = ['disponivel', 'em_preparacao', 'reservado', 'vendido', 'devolvido', 'arquivado'];
export const DB_LEGACY_STATUS = {
  disponivel: 'disponivel',
  em_preparacao: 'disponivel',
  reservado: 'reservado',
  vendido: 'vendido',
  devolvido: 'disponivel',
  arquivado: 'disponivel'
};
export const OWNERSHIPS = ['proprio', 'consignado', 'parceiro'];
export const ACQUISITIONS = ['', 'pf', 'pj', 'leilao', 'troca'];
export const JSON_FIELDS = [
  'tags', 'features', 'spec_sheet', 'report_data', 'dossier',
  'armored_data', 'inspection_checklist', 'partner_data', 'consignment_summary',
  'reservation_data', 'sale_data'
];

/** Valida e normaliza os campos do veículo. Retorna { error } ou { values }. */
export function normalizeVehicleInput(body, { partial }) {
  const values = {};
  const b = body || {};
  const str = (key, max) => {
    if (b[key] === undefined) return null;
    if (typeof b[key] !== 'string' || b[key].length > max) return `${key} inválido.`;
    values[key] = b[key].trim();
    return null;
  };
  const errors = [];
  for (const [key, max] of [
    ['title', 120], ['version', 120], ['brand', 60], ['category', 30],
    ['transmission', 40], ['fuel', 40], ['color', 40], ['engine', 60],
    ['power', 40], ['notes', 2000], ['internal_code', 40], ['fipe_reference_month', 30],
    ['fipe_code', 20], ['return_reason', 300], ['archive_reason', 300]
  ]) {
    const error = str(key, max);
    if (error) errors.push(error);
  }
  if (!partial && !values.title) errors.push('Informe o título.');
  if (partial && b.title !== undefined && !values.title) errors.push('Título não pode ficar vazio.');

  if (b.year !== undefined) {
    if (!/^\d{4}(\/\d{4})?$/.test(String(b.year))) errors.push('Ano deve ser AAAA ou AAAA/AAAA.');
    else values.year = String(b.year);
  } else if (!partial) errors.push('Informe o ano.');

  if (b.price !== undefined) {
    const price = Number(b.price);
    if (!(price > 0) || price > 100000000) errors.push('Preço inválido.');
    else values.price = price;
  } else if (!partial) errors.push('Informe o preço.');

  if (b.min_price !== undefined && b.min_price !== null && b.min_price !== '') {
    const minPrice = Number(b.min_price);
    if (!(minPrice > 0) || minPrice > 100000000) errors.push('Piso mínimo inválido.');
    else values.min_price = minPrice;
  } else if (b.min_price === null || b.min_price === '') {
    values.min_price = null;
  }

  if (b.fipe_reference_price !== undefined && b.fipe_reference_price !== null && b.fipe_reference_price !== '') {
    const fipePrice = Number(b.fipe_reference_price);
    if (!(fipePrice > 0) || fipePrice > 100000000) errors.push('Referência FIPE inválida.');
    else values.fipe_reference_price = fipePrice;
  } else if (b.fipe_reference_price === null || b.fipe_reference_price === '') {
    values.fipe_reference_price = null;
  }

  for (const [key, max] of [['km', 3000000], ['doors', 10], ['days_in_stock', 100000]]) {
    if (b[key] === undefined) continue;
    const number = Number(b[key]);
    if (!Number.isInteger(number) || number < 0 || number > max) errors.push(`${key} inválido.`);
    else values[key] = number;
  }
  if (b.original_price !== undefined && b.original_price !== null) {
    const original = Number(b.original_price);
    if (!(original > 0)) errors.push('original_price inválido.'); else values.original_price = original;
  }

  const rawEntry = b.entry_date ?? b.data_entrada;
  if (rawEntry !== undefined && rawEntry !== null && rawEntry !== '') {
    const normalized = normalizeEntryDate(rawEntry);
    if (!normalized) errors.push('Data de entrada inválida (use AAAA-MM-DD).');
    else values.entry_date = normalized;
  } else if (rawEntry === null || rawEntry === '') {
    if (b.entry_date !== undefined || b.data_entrada !== undefined) values.entry_date = null;
  }

  if (b.plate !== undefined && b.plate !== null) {
    const plate = normalizePlate(b.plate);
    if (plate && !isValidPlate(plate)) errors.push('Placa inválida.');
    else values.plate = plate ? formatPlate(plate) : '';
  }
  if (b.chassis !== undefined && b.chassis !== null) {
    const chassis = normalizeChassis(b.chassis);
    if (chassis && !isValidChassis(chassis)) errors.push('Chassi inválido (17 caracteres sem I/O/Q).');
    else values.chassis = chassis;
  }
  if (b.renavam !== undefined && b.renavam !== null) {
    const renavam = normalizeRenavam(b.renavam);
    if (renavam && !isValidRenavam(renavam)) errors.push('RENAVAM inválido.');
    else values.renavam = renavam;
  }

  const reqStatus = b.lifecycle_status ?? b.status;
  if (reqStatus !== undefined) {
    if (!STATUSES.includes(reqStatus)) errors.push('Situação inválida.');
    else {
      values.lifecycle_status = reqStatus;
      values.status = DB_LEGACY_STATUS[reqStatus] || 'disponivel';
      if (['em_preparacao', 'vendido', 'devolvido', 'arquivado'].includes(reqStatus)) {
        values.is_published = 0;
      }
    }
  }
  if (b.ownership_type !== undefined) {
    if (!OWNERSHIPS.includes(b.ownership_type)) errors.push('Tipo de propriedade inválido.');
    else values.ownership_type = b.ownership_type;
  }
  if (b.acquisition_origin !== undefined) {
    const origin = String(b.acquisition_origin || '').toLowerCase();
    if (!ACQUISITIONS.includes(origin)) errors.push('Origem de aquisição inválida.');
    else values.acquisition_origin = origin;
  }

  for (const key of ['is_published', 'highlight', 'armored']) {
    if (b[key] !== undefined && values[key] === undefined) values[key] = b[key] ? 1 : 0;
  }
  for (const key of JSON_FIELDS) {
    if (b[key] === undefined) continue;
    const json = b[key] === null ? null : JSON.stringify(b[key]);
    if (json && json.length > 20000) errors.push(`${key} grande demais.`);
    else values[key] = json;
  }
  if (b.internal_docs !== undefined) {
    if (b.internal_docs === null) values.internal_docs_encrypted = null;
    else if (!Array.isArray(b.internal_docs) || JSON.stringify(b.internal_docs).length > 30000) {
      errors.push('Documentos internos inválidos.');
    } else {
      values.internal_docs_encrypted = encryptSensitive(JSON.stringify(b.internal_docs));
    }
  }
  if (b.tags !== undefined && !Array.isArray(b.tags)) errors.push('tags deve ser uma lista.');
  if (b.features !== undefined && !Array.isArray(b.features)) errors.push('features deve ser uma lista.');
  return errors.length ? { error: errors.join(' ') } : { values };
}


const DEFAULTS = {
  version: '', category: 'sedan', km: 0, transmission: 'Automático', fuel: 'Flex', color: 'Não especificada', doors: 4,
  engine: '', power: '', status: 'disponivel', lifecycle_status: 'disponivel', ownership_type: 'proprio',
  is_published: 1, highlight: 0, armored: 0, days_in_stock: 0, notes: ''
};

/** Insere um veículo já validado e devolve { id, slug }. */
export function insertVehicle(db, values) {
  const row = { ...DEFAULTS, ...values };
  if (row.lifecycle_status === 'vendido' || row.status === 'vendido') {
    row.status = 'vendido';
    row.lifecycle_status = 'vendido';
    row.is_published = 0;
    row.sold_at = row.sold_at || new Date().toISOString();
    row.sale_price = row.sale_price ?? row.price;
  }
  const columns = Object.keys(row);
  const result = db.prepare(`INSERT INTO vehicles (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`).run(...columns.map(column => row[column]));
  const id = Number(result.lastInsertRowid);
  const slug = `${slugify(`${row.title} ${row.version} ${String(row.year).slice(0, 4)}`)}-${id}`;
  const internalCode = row.internal_code || `EST-${String(id).padStart(4, '0')}`;
  db.prepare('UPDATE vehicles SET slug = ?, internal_code = ? WHERE id = ?').run(slug, internalCode, id);
  return { id, slug, internal_code: internalCode, title: row.title };
}
