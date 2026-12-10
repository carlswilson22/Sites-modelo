/**
 * server/src/services/storeProfileService.js
 * Validação, persistência cifrada e cálculo de mensalidade da aba "Loja" (módulo Core store_profile).
 */
import { getDb } from '../database/db.js';
import { config } from '../config.js';
import { addonModules, currentPackage, readSetting } from '../modules.js';
import { getStoreTier } from '../middlewares/tierGate.js';
import { decryptSensitive, encryptSensitive } from '../security/crypto.js';
import { isEmail } from '../routes/util.js';

export const REGISTRATION_FIELDS = ['legal_name', 'trade_name', 'cnpj', 'responsible_name'];
export const BUSINESS_DAYS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];
export const SOCIAL_KEYS = ['instagram', 'facebook', 'website', 'youtube', 'tiktok'];
export const MAX_GALLERY_MEDIA = 6;
export const MAX_DIFFERENTIALS = 8;
export const MAX_STORE_MEDIA_BYTES = 8 * 1024 * 1024;

const VALID_UFS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
  'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
  'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'
]);

const MAPS_HOSTS = new Set(['www.google.com', 'google.com', 'maps.google.com', 'maps.app.goo.gl', 'goo.gl']);

export const MODULE_LABELS = {
  dashboard: 'Início & Indicadores',
  inventory: 'Estoque de Veículos',
  leads: 'Contatos e Propostas',
  financing: 'Simulador de Financiamento',
  contracts: 'Contratos & Termos',
  users: 'Gestão de Equipe',
  settings: 'Configurações Gerais',
  customers: 'Contas de Clientes',
  audit_lgpd: 'Auditoria & LGPD',
  store_profile: 'Aba Loja',
  clients: 'Cadastro de Clientes (CRM)',
  fipe: 'Precificador FIPE',
  financial: 'Financeiro & Margens',
  analytics: 'Métricas do Site',
  trade_in: 'Avaliação de Troca',
  services: 'Agendamento de Serviços',
  favorites: 'Favoritos de Clientes',
  funnel: 'Funil de Vendas & Giro',
  compare: 'Comparador de Veículos',
  tco: 'Calculadora TCO',
  dossier: 'Dossiê do Veículo',
  price_alert: 'Alerta de Preço',
  virtual_consultant: 'Consultor Virtual',
  consignments: 'Consignação',
  contracts_adv: 'Contratos Avançados e Aditivos',
  financial_full: 'DRE & Comissões',
  market_pricing: 'Precificador de Mercado e Leilão',
  stories: 'Estúdio de Stories 1080p',
  ai: 'IA Generativa para Anúncios'
};

const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const HTML_TAG_RE = /<\/?[a-z!/][^>]*>/i;

function isPlainText(value, maxLength, { allowNewlines = false } = {}) {
  if (typeof value !== 'string') return false;
  if (!allowNewlines && /[\r\n]/.test(value)) return false;
  if (CONTROL_CHARS_RE.test(value)) return false;
  if (HTML_TAG_RE.test(value)) return false;
  return value.trim().length <= maxLength;
}

export function isValidCnpj(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) return false;
  const calc = (base, weights) => {
    const sum = weights.reduce((acc, weight, idx) => acc + Number(base[idx]) * weight, 0);
    const mod = sum % 11;
    return mod < 2 ? 0 : 11 - mod;
  };
  const d1 = calc(digits, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = calc(digits, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return d1 === Number(digits[12]) && d2 === Number(digits[13]);
}

export function formatCnpj(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

export function normalizeBrPhone(raw) {
  const value = String(raw || '').trim();
  if (!value) return { ok: true, value: '' };
  if (!isPlainText(value, 32)) return { ok: false };
  const digits = value.replace(/\D/g, '');
  let local = digits;
  let hasCountry = false;
  if (digits.length === 12 || digits.length === 13) {
    if (!digits.startsWith('55')) return { ok: false };
    local = digits.slice(2);
    hasCountry = true;
  }
  if (![10, 11].includes(local.length) || local[0] === '0' || local[1] === '0') return { ok: false };
  const formattedLocal = local.length === 11
    ? `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`
    : `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  return { ok: true, value: hasCountry ? `+55 ${formattedLocal}` : formattedLocal };
}

export function normalizeCep(raw) {
  const value = String(raw || '').trim();
  if (!value) return { ok: true, value: '' };
  const digits = value.replace(/\D/g, '');
  if (!/^\d{8}$/.test(digits)) return { ok: false };
  return { ok: true, value: `${digits.slice(0, 5)}-${digits.slice(5)}` };
}

export function isValidHttpsUrl(raw, maxLength = 300) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > maxLength || CONTROL_CHARS_RE.test(trimmed) || /[\r\n\s]/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function isValidGoogleMapsUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (!isValidHttpsUrl(trimmed, 600)) return false;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (!MAPS_HOSTS.has(host)) return false;
    if ((host === 'www.google.com' || host === 'google.com') && !parsed.pathname.startsWith('/maps')) return false;
    if (host === 'goo.gl' && !parsed.pathname.startsWith('/maps/')) return false;
    return true;
  } catch {
    return false;
  }
}

function parseMinutes(hhmm) {
  if (typeof hhmm !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function defaultBusinessHours() {
  const days = {};
  for (const day of BUSINESS_DAYS) {
    days[day] = { closed: day === 'dom', open: day === 'dom' ? '' : '08:00', close: day === 'dom' ? '' : (day === 'sab' ? '13:00' : '18:00') };
  }
  return { ...days, notes: '' };
}

function parseJsonSafe(raw, fallback) {
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

export function ensureStoreRows(db = getDb()) {
  db.prepare('INSERT OR IGNORE INTO store_profile (id, store_name, trade_name) VALUES (1, ?, ?)').run('', '');
  db.prepare('INSERT OR IGNORE INTO store_billing (id) VALUES (1)').run();
}

export function hydrateStoreProfile(row, db = getDb()) {
  let responsible = '';
  if (row.responsible_name_encrypted) {
    try {
      responsible = decryptSensitive(row.responsible_name_encrypted) || '';
    } catch {
      responsible = '';
    }
  }
  const savedStore = readSetting('store', {}) || {};
  const fallbackName = row.store_name || (row.version === 1 && !row.updated_by ? (savedStore.name || (config.store.name !== 'Loja não configurada' ? config.store.name : '')) : '');
  const hoursRaw = parseJsonSafe(row.business_hours_json, {});
  const hours = { ...defaultBusinessHours(), ...(typeof hoursRaw === 'object' && hoursRaw ? hoursRaw : {}) };
  if (typeof hours.notes !== 'string') hours.notes = '';

  const socialRaw = parseJsonSafe(row.social_links_json, {});
  const social_links = {};
  for (const key of SOCIAL_KEYS) social_links[key] = typeof socialRaw?.[key] === 'string' ? socialRaw[key] : '';

  const differentialsRaw = parseJsonSafe(row.differentials_json, []);
  const differentials = Array.isArray(differentialsRaw) ? differentialsRaw.filter(item => typeof item === 'string') : [];

  const mediaRows = db.prepare(
    'SELECT id, slot, url, content_type, file_size, alt_text, order_index, created_at FROM store_media ORDER BY order_index, id'
  ).all();

  return {
    store_name: fallbackName,
    short_description: row.short_description || '',
    legal_name: row.legal_name || '',
    trade_name: row.trade_name || '',
    cnpj: row.cnpj || '',
    responsible_name: responsible,
    whatsapp: row.whatsapp || '',
    phone: row.phone || '',
    email: row.email || '',
    address_street: row.address_street || '',
    address_number: row.address_number || '',
    address_complement: row.address_complement || '',
    address_neighborhood: row.address_neighborhood || '',
    address_city: row.address_city || '',
    address_state: row.address_state || '',
    address_zip: row.address_zip || '',
    maps_url: row.maps_url || '',
    business_hours: hours,
    social_links,
    about_text: row.about_text || '',
    differentials,
    version: row.version,
    updated_at: row.updated_at,
    media: {
      logo: mediaRows.find(item => item.slot === 'logo') || null,
      favicon: mediaRows.find(item => item.slot === 'favicon') || null,
      cover: mediaRows.find(item => item.slot === 'cover') || null,
      gallery: mediaRows.filter(item => item.slot === 'gallery')
    }
  };
}

export function getStoreProfile(db = getDb()) {
  ensureStoreRows(db);
  const row = db.prepare('SELECT * FROM store_profile WHERE id = 1').get();
  return hydrateStoreProfile(row, db);
}

const ALLOWED_PROFILE_KEYS = new Set([
  'store_name', 'short_description',
  ...REGISTRATION_FIELDS,
  'whatsapp', 'phone', 'email',
  'address_street', 'address_number', 'address_complement', 'address_neighborhood', 'address_city', 'address_state', 'address_zip', 'maps_url',
  'business_hours', 'social_links', 'about_text', 'differentials',
  'version'
]);

export function validateProfilePayload(body) {
  const errors = [];
  const data = {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { errors: ['Dados da loja inválidos.'], data };
  }
  for (const key of Object.keys(body)) {
    if (!ALLOWED_PROFILE_KEYS.has(key)) {
      errors.push(`Campo desconhecido ou não permitido: ${key}.`);
    }
  }

  if (body.version !== undefined && (!Number.isInteger(body.version) || body.version < 1)) {
    errors.push('Versão do perfil inválida.');
  } else if (body.version !== undefined) {
    data.version = body.version;
  }

  const checkPlain = (key, max, { allowNewlines = false, label = key } = {}) => {
    if (body[key] === undefined) return;
    if (!isPlainText(body[key], max, { allowNewlines })) {
      errors.push(`${label} deve ser texto simples de até ${max} caracteres.`);
    } else {
      data[key] = body[key].trim();
    }
  };

  checkPlain('store_name', 120, { label: 'Nome da loja' });
  checkPlain('short_description', 240, { label: 'Descrição curta' });
  checkPlain('legal_name', 160, { label: 'Razão social' });
  checkPlain('trade_name', 160, { label: 'Nome fantasia' });
  checkPlain('responsible_name', 120, { label: 'Nome do responsável' });
  checkPlain('address_street', 160, { label: 'Logradouro' });
  checkPlain('address_number', 20, { label: 'Número' });
  checkPlain('address_complement', 80, { label: 'Complemento' });
  checkPlain('address_neighborhood', 100, { label: 'Bairro' });
  checkPlain('address_city', 100, { label: 'Cidade' });
  checkPlain('about_text', 2000, { allowNewlines: true, label: 'Sobre a loja' });

  if (body.cnpj !== undefined) {
    if (typeof body.cnpj !== 'string' || !isPlainText(body.cnpj, 24)) {
      errors.push('CNPJ inválido.');
    } else {
      const trimmed = body.cnpj.trim();
      if (trimmed === '') data.cnpj = '';
      else if (!isValidCnpj(trimmed)) errors.push('CNPJ inválido: verifique os dígitos verificadores.');
      else data.cnpj = formatCnpj(trimmed);
    }
  }

  if (body.whatsapp !== undefined) {
    const res = normalizeBrPhone(body.whatsapp);
    if (!res.ok) errors.push('WhatsApp inválido. Informe DDD e número brasileiro válido.');
    else data.whatsapp = res.value;
  }
  if (body.phone !== undefined) {
    const res = normalizeBrPhone(body.phone);
    if (!res.ok) errors.push('Telefone inválido. Informe DDD e número brasileiro válido.');
    else data.phone = res.value;
  }
  if (body.email !== undefined) {
    if (typeof body.email !== 'string' || !isPlainText(body.email, 160)) errors.push('E-mail inválido.');
    else {
      const trimmed = body.email.trim().toLowerCase();
      if (trimmed !== '' && !isEmail(trimmed)) errors.push('Formato de e-mail inválido.');
      else data.email = trimmed;
    }
  }

  if (body.address_state !== undefined) {
    if (typeof body.address_state !== 'string' || !isPlainText(body.address_state, 4)) errors.push('UF inválida.');
    else {
      const uf = body.address_state.trim().toUpperCase();
      if (uf !== '' && !VALID_UFS.has(uf)) errors.push('UF inválida.');
      else data.address_state = uf;
    }
  }
  if (body.address_zip !== undefined) {
    const res = normalizeCep(body.address_zip);
    if (!res.ok) errors.push('CEP inválido. Informe 8 dígitos.');
    else data.address_zip = res.value;
  }
  if (body.maps_url !== undefined) {
    if (!isValidGoogleMapsUrl(body.maps_url)) {
      errors.push('Link do Google Maps inválido: use apenas URL https oficial do Google Maps.');
    } else {
      data.maps_url = body.maps_url.trim();
    }
  }

  if (body.business_hours !== undefined) {
    const bh = body.business_hours;
    if (!bh || typeof bh !== 'object' || Array.isArray(bh)) {
      errors.push('Horário de funcionamento inválido.');
    } else {
      const allowedBhKeys = new Set([...BUSINESS_DAYS, 'notes']);
      for (const k of Object.keys(bh)) {
        if (!allowedBhKeys.has(k)) errors.push(`Dia ou campo desconhecido em horário: ${k}.`);
      }
      const cleanHours = {};
      for (const day of BUSINESS_DAYS) {
        const entry = bh[day];
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          errors.push(`Configuração inválida para ${day}.`);
          continue;
        }
        const closed = Boolean(entry.closed);
        if (closed) {
          cleanHours[day] = { closed: true, open: '', close: '' };
        } else {
          const openM = parseMinutes(entry.open);
          const closeM = parseMinutes(entry.close);
          if (openM === null || closeM === null) {
            errors.push(`Informe horários HH:MM válidos para ${day}.`);
          } else if (closeM <= openM) {
            errors.push(`Horário de fechamento deve ser posterior à abertura em ${day}.`);
          } else {
            cleanHours[day] = { closed: false, open: entry.open, close: entry.close };
          }
        }
      }
      if (bh.notes !== undefined) {
        if (!isPlainText(bh.notes, 300, { allowNewlines: true })) {
          errors.push('Observação de horário deve ser texto simples até 300 caracteres.');
        } else {
          cleanHours.notes = bh.notes.trim();
        }
      } else {
        cleanHours.notes = '';
      }
      data.business_hours = cleanHours;
    }
  }

  if (body.social_links !== undefined) {
    const sl = body.social_links;
    if (!sl || typeof sl !== 'object' || Array.isArray(sl)) {
      errors.push('Redes sociais inválidas.');
    } else {
      for (const k of Object.keys(sl)) {
        if (!SOCIAL_KEYS.includes(k)) errors.push(`Rede social não suportada: ${k}.`);
      }
      const cleanSocial = {};
      for (const key of SOCIAL_KEYS) {
        const val = sl[key] ?? '';
        if (!isValidHttpsUrl(val, 300)) {
          errors.push(`URL inválida em ${key}: use apenas endereços https:// válidos.`);
        } else {
          cleanSocial[key] = String(val).trim();
        }
      }
      data.social_links = cleanSocial;
    }
  }

  if (body.differentials !== undefined) {
    if (!Array.isArray(body.differentials) || body.differentials.length > MAX_DIFFERENTIALS) {
      errors.push(`Diferenciais devem ser uma lista de até ${MAX_DIFFERENTIALS} itens.`);
    } else {
      const cleanDiffs = [];
      for (const item of body.differentials) {
        if (!isPlainText(item, 80) || !item.trim()) {
          errors.push('Cada diferencial deve ser texto simples não vazio de até 80 caracteres.');
          break;
        }
        cleanDiffs.push(item.trim());
      }
      data.differentials = cleanDiffs;
    }
  }

  return { errors, data };
}

export function persistProfileUpdate(db, current, data, user) {
  const changed = [];
  const next = { ...current };

  const scalarCols = [
    'store_name', 'short_description',
    'legal_name', 'trade_name', 'cnpj',
    'whatsapp', 'phone', 'email',
    'address_street', 'address_number', 'address_complement', 'address_neighborhood',
    'address_city', 'address_state', 'address_zip', 'maps_url',
    'about_text'
  ];

  for (const col of scalarCols) {
    if (data[col] !== undefined && data[col] !== current[col]) {
      changed.push(col);
      next[col] = data[col];
    }
  }

  let encryptedResponsible = db.prepare('SELECT responsible_name_encrypted FROM store_profile WHERE id = 1').get()?.responsible_name_encrypted ?? null;
  if (data.responsible_name !== undefined && data.responsible_name !== current.responsible_name) {
    changed.push('responsible_name');
    encryptedResponsible = data.responsible_name ? encryptSensitive(data.responsible_name) : null;
  }

  if (data.business_hours !== undefined && JSON.stringify(data.business_hours) !== JSON.stringify(current.business_hours)) {
    changed.push('business_hours');
    next.business_hours = data.business_hours;
  }
  if (data.social_links !== undefined && JSON.stringify(data.social_links) !== JSON.stringify(current.social_links)) {
    changed.push('social_links');
    next.social_links = data.social_links;
  }
  if (data.differentials !== undefined && JSON.stringify(data.differentials) !== JSON.stringify(current.differentials)) {
    changed.push('differentials');
    next.differentials = data.differentials;
  }

  const updateRes = db.prepare(`
    UPDATE store_profile SET
      store_name = ?, short_description = ?,
      legal_name = ?, trade_name = ?, cnpj = ?, responsible_name_encrypted = ?,
      whatsapp = ?, phone = ?, email = ?,
      address_street = ?, address_number = ?, address_complement = ?, address_neighborhood = ?,
      address_city = ?, address_state = ?, address_zip = ?, maps_url = ?,
      business_hours_json = ?, social_links_json = ?,
      about_text = ?, differentials_json = ?,
      version = version + 1, updated_by = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = 1 AND version = ?
  `).run(
    next.store_name, next.short_description,
    next.legal_name, next.trade_name, next.cnpj, encryptedResponsible,
    next.whatsapp, next.phone, next.email,
    next.address_street, next.address_number, next.address_complement, next.address_neighborhood,
    next.address_city, next.address_state, next.address_zip, next.maps_url,
    JSON.stringify(next.business_hours), JSON.stringify(next.social_links),
    next.about_text, JSON.stringify(next.differentials),
    user.id, data.version ?? current.version
  );

  if (updateRes.changes === 0) {
    return { conflict: true };
  }

  return { conflict: false, changed, profile: getStoreProfile(db) };
}

export function isSvgPayload(buffer, declaredDataUrl = '') {
  if (/^data:image\/svg\+xml/i.test(declaredDataUrl)) return true;
  const sample = buffer.subarray(0, Math.min(buffer.length, 512)).toString('utf8').trimStart();
  return /^<svg[\s>]/i.test(sample) || /^<\?xml[^>]*>[\s\S]*<svg[\s>]/i.test(sample);
}

export function validateMediaAlt(altText) {
  if (altText === undefined || altText === null) return { ok: true, value: '' };
  if (!isPlainText(altText, 160)) return { ok: false };
  return { ok: true, value: altText.trim() };
}

export function calculateBillingSummary(db = getDb()) {
  ensureStoreRows(db);
  const row = db.prepare('SELECT * FROM store_billing WHERE id = 1').get();
  const invoices = db.prepare(
    'SELECT id, reference_month, amount_cents, due_date, status, paid_at, notes, created_at, updated_at FROM store_invoices ORDER BY due_date DESC, id DESC'
  ).all();

  const tier = getStoreTier();
  const pkg = currentPackage();
  const addonPrices = parseJsonSafe(row.addon_prices_json, {});
  const adjustmentsRaw = parseJsonSafe(row.adjustments_json, []);

  const activeAddons = addonModules().map(id => {
    const rawCents = addonPrices?.[id];
    const amountCents = Number.isInteger(rawCents) && rawCents >= 0 ? rawCents : null;
    return {
      id,
      name: MODULE_LABELS[id] || id,
      amount_cents: amountCents
    };
  });

  const adjustments = Array.isArray(adjustmentsRaw)
    ? adjustmentsRaw
      .filter(item => item && typeof item.label === 'string' && Number.isInteger(item.amount_cents))
      .map(item => ({ label: item.label, amount_cents: item.amount_cents }))
    : [];

  const packageCents = Number.isInteger(row.package_amount_cents) ? row.package_amount_cents : null;
  let totalCents = null;
  if (packageCents !== null) {
    const addonsSum = activeAddons.reduce((sum, item) => sum + (item.amount_cents ?? 0), 0);
    const adjustmentsSum = adjustments.reduce((sum, item) => sum + item.amount_cents, 0);
    totalCents = Math.max(0, packageCents + addonsSum + adjustmentsSum);
  }

  return {
    readonly: true,
    billing_notice: 'Os dados de plano, mensalidade e faturas são apenas informativos. Este painel não gera cobranças, boletos ou pagamentos.',
    tier,
    package_id: pkg.id,
    package_name: `Enterprise ${pkg.name}`,
    package_amount_cents: packageCents,
    addons: activeAddons,
    has_unpriced_addons: activeAddons.some(item => item.amount_cents === null),
    adjustments,
    total_cents: totalCents,
    due_day: row.due_day ?? null,
    payment_method: row.payment_method || null,
    payment_status: row.payment_status || 'nao_informado',
    provider_contact: row.provider_contact || null,
    provider_updated_at: row.provider_updated_at || null,
    version: row.version,
    invoices
  };
}
