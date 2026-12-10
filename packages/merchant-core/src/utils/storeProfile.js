/**
 * packages/merchant-core/src/utils/storeProfile.js
 * Máscaras, validações, montagem segura de mapa, formatação monetária e
 * repositório demonstrativo isolado por loja (localStorage) para a aba "Loja".
 */
import { createRecordId } from './recordId.js';

export const STORE_BUSINESS_DAYS = [
  { key: 'seg', label: 'Segunda-feira' },
  { key: 'ter', label: 'Terça-feira' },
  { key: 'qua', label: 'Quarta-feira' },
  { key: 'qui', label: 'Quinta-feira' },
  { key: 'sex', label: 'Sexta-feira' },
  { key: 'sab', label: 'Sábado' },
  { key: 'dom', label: 'Domingo' }
];

export const STORE_SOCIAL_FIELDS = [
  { key: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/sualoja' },
  { key: 'facebook', label: 'Facebook', placeholder: 'https://facebook.com/sualoja' },
  { key: 'website', label: 'Site da loja', placeholder: 'https://www.sualoja.com.br' },
  { key: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/@sualoja' },
  { key: 'tiktok', label: 'TikTok', placeholder: 'https://tiktok.com/@sualoja' }
];

export const STORE_UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
  'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
  'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'
];

export const STORE_REGISTRATION_FIELDS = ['legal_name', 'trade_name', 'cnpj', 'responsible_name'];
export const MAX_STORE_GALLERY = 6;
export const MAX_STORE_DIFFERENTIALS = 8;

const MAPS_HOSTS = new Set(['www.google.com', 'google.com', 'maps.google.com', 'maps.app.goo.gl', 'goo.gl']);
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const HTML_TAG_RE = /<\/?[a-z!/][^>]*>/i;

const DEMO_TIER_PRICES_CENTS = {
  1: { name: 'Enterprise Basic', cents: 19700 },
  2: { name: 'Enterprise Expert', cents: 34700 },
  3: { name: 'Enterprise Premium', cents: 59700 }
};

export function formatCurrencyFromCents(cents) {
  if (cents === null || cents === undefined || !Number.isFinite(Number(cents))) {
    return 'Valor não informado';
  }
  return (Number(cents) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function isPlainStoreText(value, maxLength, { allowNewlines = false } = {}) {
  if (typeof value !== 'string') return false;
  if (!allowNewlines && /[\r\n]/.test(value)) return false;
  if (CONTROL_CHARS_RE.test(value)) return false;
  if (HTML_TAG_RE.test(value)) return false;
  return value.trim().length <= maxLength;
}

export function maskCnpjInput(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 14);
  if (digits.length <= 2) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
  if (digits.length <= 8) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
  if (digits.length <= 12) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

export function isValidCnpj(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) return false;
  const calc = (base, weights) => {
    const sum = weights.reduce((acc, w, idx) => acc + Number(base[idx]) * w, 0);
    const mod = sum % 11;
    return mod < 2 ? 0 : 11 - mod;
  };
  const d1 = calc(digits, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = calc(digits, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return d1 === Number(digits[12]) && d2 === Number(digits[13]);
}

export function maskCepInput(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 8);
  return digits.length <= 5 ? digits : `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export function maskBrPhoneInput(raw) {
  const rawDigits = String(raw || '').replace(/\D/g, '').slice(0, 13);
  if (!rawDigits) return '';
  let prefix = '';
  let local = rawDigits;
  if (rawDigits.length > 11 && rawDigits.startsWith('55')) {
    prefix = '+55 ';
    local = rawDigits.slice(2, 13);
  } else {
    local = rawDigits.slice(0, 11);
  }
  if (local.length <= 2) return `${prefix}(${local}`;
  if (local.length <= 6) return `${prefix}(${local.slice(0, 2)}) ${local.slice(2)}`;
  if (local.length <= 10) return `${prefix}(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  return `${prefix}(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
}

export function isValidBrPhone(raw) {
  const text = String(raw || '').trim();
  if (!text) return true;
  const digits = text.replace(/\D/g, '');
  let local = digits;
  if (digits.length === 12 || digits.length === 13) {
    if (!digits.startsWith('55')) return false;
    local = digits.slice(2);
  }
  return (local.length === 10 || local.length === 11) && local[0] !== '0' && local[1] !== '0';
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
  const result = { notes: '' };
  for (const { key } of STORE_BUSINESS_DAYS) {
    result[key] = {
      closed: key === 'dom',
      open: key === 'dom' ? '' : '08:00',
      close: key === 'dom' ? '' : (key === 'sab' ? '13:00' : '18:00')
    };
  }
  return result;
}

export function resolveStoreMapData(profile = {}) {
  const streetLine = [profile.address_street, profile.address_number].filter(Boolean).join(', ');
  const detailLine = [streetLine, profile.address_complement, profile.address_neighborhood].filter(Boolean).join(' — ');
  const cityUf = [profile.address_city, profile.address_state].filter(Boolean).join('/');
  const cepPart = profile.address_zip ? `CEP ${profile.address_zip}` : '';
  const formattedAddress = [detailLine, cityUf, cepPart].filter(Boolean).join(' · ');

  const rawMaps = String(profile.maps_url || '').trim();
  const safeMapsUrl = rawMaps && isValidGoogleMapsUrl(rawMaps) ? rawMaps : '';
  const hasAddressLocation = Boolean(
    String(profile.address_street || '').trim()
    || String(profile.address_zip || '').trim()
    || (String(profile.address_city || '').trim() && String(profile.address_state || '').trim())
  );
  const hasLocation = hasAddressLocation || Boolean(safeMapsUrl);

  if (!hasLocation) {
    return { hasLocation: false, formattedAddress: '', externalUrl: '', embedUrl: '' };
  }

  const queryTerm = formattedAddress || safeMapsUrl;
  const externalUrl = safeMapsUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(queryTerm)}`;

  let embedUrl = '';
  if (safeMapsUrl) {
    try {
      const parsed = new URL(safeMapsUrl);
      const isDirectEmbed = (parsed.hostname === 'www.google.com' || parsed.hostname === 'google.com')
        && (parsed.pathname.startsWith('/maps/embed') || parsed.searchParams.get('output') === 'embed');
      embedUrl = isDirectEmbed
        ? safeMapsUrl
        : `https://www.google.com/maps?q=${encodeURIComponent(formattedAddress || safeMapsUrl)}&output=embed`;
    } catch {
      embedUrl = `https://www.google.com/maps?q=${encodeURIComponent(queryTerm)}&output=embed`;
    }
  } else {
    embedUrl = `https://www.google.com/maps?q=${encodeURIComponent(formattedAddress)}&output=embed`;
  }

  return { hasLocation: true, formattedAddress, externalUrl, embedUrl };
}

export function validateStoreForm(form = {}) {
  const errors = {};
  const checkText = (field, max, label, opts) => {
    if (!isPlainStoreText(String(form[field] ?? ''), max, opts)) {
      errors[field] = `${label} deve ser texto simples de até ${max} caracteres.`;
    }
  };

  checkText('store_name', 120, 'Nome da loja');
  checkText('short_description', 240, 'Descrição curta');
  checkText('legal_name', 160, 'Razão social');
  checkText('trade_name', 160, 'Nome fantasia');
  checkText('responsible_name', 120, 'Responsável');
  checkText('address_street', 160, 'Logradouro');
  checkText('address_number', 20, 'Número');
  checkText('address_complement', 80, 'Complemento');
  checkText('address_neighborhood', 100, 'Bairro');
  checkText('address_city', 100, 'Cidade');
  checkText('about_text', 2000, 'Sobre a loja', { allowNewlines: true });

  const cnpj = String(form.cnpj || '').trim();
  if (cnpj && !isValidCnpj(cnpj)) {
    errors.cnpj = 'CNPJ inválido: confira os dígitos verificadores.';
  }

  if (!isValidBrPhone(form.whatsapp)) {
    errors.whatsapp = 'WhatsApp inválido. Informe DDD e número brasileiro.';
  }
  if (!isValidBrPhone(form.phone)) {
    errors.phone = 'Telefone inválido. Informe DDD e número brasileiro.';
  }

  const email = String(form.email || '').trim();
  if (email && (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    errors.email = 'E-mail inválido.';
  }

  const uf = String(form.address_state || '').trim().toUpperCase();
  if (uf && !STORE_UFS.includes(uf)) {
    errors.address_state = 'UF inválida.';
  }

  const cepDigits = String(form.address_zip || '').replace(/\D/g, '');
  if (String(form.address_zip || '').trim() && !/^\d{8}$/.test(cepDigits)) {
    errors.address_zip = 'CEP inválido (8 dígitos).';
  }

  if (!isValidGoogleMapsUrl(String(form.maps_url || ''))) {
    errors.maps_url = 'Informe um link https oficial do Google Maps.';
  }

  const hours = form.business_hours || {};
  for (const { key, label } of STORE_BUSINESS_DAYS) {
    const day = hours[key] || {};
    if (!day.closed) {
      const openM = parseMinutes(day.open);
      const closeM = parseMinutes(day.close);
      if (openM === null || closeM === null) {
        errors[`hours_${key}`] = `Informe horários válidos para ${label}.`;
      } else if (closeM <= openM) {
        errors[`hours_${key}`] = `Fechamento deve ser posterior à abertura em ${label}.`;
      }
    }
  }
  if (!isPlainStoreText(String(hours.notes ?? ''), 300, { allowNewlines: true })) {
    errors.hours_notes = 'Observação de horário deve ter até 300 caracteres sem HTML.';
  }

  const social = form.social_links || {};
  for (const { key, label } of STORE_SOCIAL_FIELDS) {
    if (!isValidHttpsUrl(String(social[key] ?? ''), 300)) {
      errors[`social_${key}`] = `${label}: informe uma URL https:// válida.`;
    }
  }

  const diffs = Array.isArray(form.differentials) ? form.differentials : [];
  if (diffs.length > MAX_STORE_DIFFERENTIALS) {
    errors.differentials = `Informe no máximo ${MAX_STORE_DIFFERENTIALS} diferenciais.`;
  } else if (diffs.some(item => !isPlainStoreText(String(item || ''), 80) || !String(item || '').trim())) {
    errors.differentials = 'Cada diferencial deve ser texto simples não vazio de até 80 caracteres.';
  }

  return errors;
}

const demoStorageKey = storeKey => `store_profile_${storeKey}`;

export function emptyStoreProfile(fallbackName = '') {
  return {
    store_name: fallbackName,
    short_description: '',
    legal_name: '',
    trade_name: '',
    cnpj: '',
    responsible_name: '',
    whatsapp: '',
    phone: '',
    email: '',
    address_street: '',
    address_number: '',
    address_complement: '',
    address_neighborhood: '',
    address_city: '',
    address_state: '',
    address_zip: '',
    maps_url: '',
    business_hours: defaultBusinessHours(),
    social_links: { instagram: '', facebook: '', website: '', youtube: '', tiktok: '' },
    about_text: '',
    differentials: [],
    version: 1,
    updated_at: null,
    media: { logo: null, favicon: null, cover: null, gallery: [] }
  };
}

function readDemoStoreState(storeKey, dealership = {}) {
  if (typeof window === 'undefined' || !window.localStorage) {
    return emptyStoreProfile(dealership?.nome || '');
  }
  const raw = window.localStorage.getItem(demoStorageKey(storeKey));
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch { /* preserva fallback limpo */ }
  }
  const addr = dealership?.endereco || {};
  return {
    ...emptyStoreProfile(dealership?.nome || 'Loja de Demonstração'),
    short_description: dealership?.slogan || '',
    trade_name: dealership?.nome || '',
    whatsapp: dealership?.whatsappFormatado || '',
    phone: dealership?.telefone || '',
    email: dealership?.email || '',
    address_street: addr.logradouro || '',
    address_neighborhood: addr.bairro || '',
    address_city: addr.cidade || '',
    address_state: addr.uf || '',
    address_zip: addr.cep || '',
    maps_url: '',
    differentials: Array.isArray(dealership?.beneficios)
      ? dealership.beneficios.slice(0, MAX_STORE_DIFFERENTIALS).map(item => String(item?.titulo || '').slice(0, 80)).filter(Boolean)
      : []
  };
}

function writeDemoStoreState(storeKey, state) {
  if (typeof window === 'undefined' || !window.localStorage) return state;
  try {
    window.localStorage.setItem(demoStorageKey(storeKey), JSON.stringify(state));
  } catch {
    throw new Error('Armazenamento do navegador cheio neste modo de demonstração. Reduza o tamanho ou remova algumas imagens.');
  }
  return state;
}

export function getDemoStoreProfile(storeKey, dealership) {
  return readDemoStoreState(storeKey, dealership);
}

export function saveDemoStoreProfile(storeKey, payload, dealership) {
  const current = readDemoStoreState(storeKey, dealership);
  if (payload.version !== undefined && payload.version !== current.version) {
    const err = new Error('Conflito de edição: os dados foram atualizados em outra guia. Recarregue antes de salvar.');
    err.status = 409;
    throw err;
  }
  const merged = {
    ...current,
    ...payload,
    business_hours: payload.business_hours || current.business_hours,
    social_links: payload.social_links || current.social_links,
    differentials: payload.differentials ?? current.differentials
  };
  const errors = validateStoreForm(merged);
  const firstError = Object.values(errors)[0];
  if (firstError) throw new Error(firstError);

  const next = {
    ...merged,
    cnpj: merged.cnpj ? maskCnpjInput(merged.cnpj) : '',
    address_state: String(merged.address_state || '').trim().toUpperCase(),
    address_zip: merged.address_zip ? maskCepInput(merged.address_zip) : '',
    whatsapp: merged.whatsapp ? maskBrPhoneInput(merged.whatsapp) : '',
    phone: merged.phone ? maskBrPhoneInput(merged.phone) : '',
    email: String(merged.email || '').trim().toLowerCase(),
    version: current.version + 1,
    updated_at: new Date().toISOString()
  };
  writeDemoStoreState(storeKey, next);
  return { message: 'Dados da loja salvos na demonstração.', profile: next };
}

export function uploadDemoStoreMedia(storeKey, { slot, data, alt_text = '' }, dealership) {
  const current = readDemoStoreState(storeKey, dealership);
  const nextMedia = {
    logo: current.media?.logo || null,
    favicon: current.media?.favicon || null,
    cover: current.media?.cover || null,
    gallery: [...(current.media?.gallery || [])]
  };
  if (slot === 'gallery' && nextMedia.gallery.length >= MAX_STORE_GALLERY) {
    throw new Error(`Limite de ${MAX_STORE_GALLERY} fotos na galeria atingido.`);
  }
  const item = {
    id: createRecordId(),
    slot,
    url: data,
    content_type: 'image/webp',
    file_size: data.length,
    alt_text: String(alt_text || '').trim().slice(0, 160),
    order_index: slot === 'gallery' ? nextMedia.gallery.length : 0,
    created_at: new Date().toISOString()
  };
  if (slot === 'gallery') nextMedia.gallery.push(item);
  else nextMedia[slot] = item;

  const next = { ...current, media: nextMedia, updated_at: new Date().toISOString() };
  writeDemoStoreState(storeKey, next);
  return { media: item, profile: next };
}

export function updateDemoStoreMedia(storeKey, mediaId, { alt_text, order_index }, dealership) {
  const current = readDemoStoreState(storeKey, dealership);
  const nextMedia = { ...current.media };
  let updated = null;
  for (const slot of ['logo', 'favicon', 'cover']) {
    if (nextMedia[slot]?.id === mediaId) {
      nextMedia[slot] = { ...nextMedia[slot], ...(alt_text !== undefined ? { alt_text: String(alt_text).trim().slice(0, 160) } : {}) };
      updated = nextMedia[slot];
    }
  }
  nextMedia.gallery = (nextMedia.gallery || []).map(item => {
    if (item.id !== mediaId) return item;
    updated = {
      ...item,
      ...(alt_text !== undefined ? { alt_text: String(alt_text).trim().slice(0, 160) } : {}),
      ...(order_index !== undefined ? { order_index } : {})
    };
    return updated;
  });
  if (!updated) throw new Error('Imagem não encontrada.');
  const next = { ...current, media: nextMedia };
  writeDemoStoreState(storeKey, next);
  return { media: updated, profile: next };
}

export function deleteDemoStoreMedia(storeKey, mediaId, dealership) {
  const current = readDemoStoreState(storeKey, dealership);
  const nextMedia = { ...current.media };
  for (const slot of ['logo', 'favicon', 'cover']) {
    if (nextMedia[slot]?.id === mediaId) nextMedia[slot] = null;
  }
  nextMedia.gallery = (nextMedia.gallery || []).filter(item => item.id !== mediaId);
  const next = { ...current, media: nextMedia };
  writeDemoStoreState(storeKey, next);
  return { message: 'Imagem removida.', profile: next };
}

export function getDemoStoreBilling(tier = 1) {
  const pkg = DEMO_TIER_PRICES_CENTS[tier] || DEMO_TIER_PRICES_CENTS[1];
  const sampleAddons = tier >= 2 ? [{ id: 'ai', name: 'IA Generativa para Anúncios', amount_cents: 5900 }] : [];
  const totalCents = pkg.cents + sampleAddons.reduce((acc, item) => acc + item.amount_cents, 0);
  return {
    readonly: true,
    demo: true,
    billing_label: 'valores de exemplo (demonstração)',
    billing_notice: 'Os dados de plano, mensalidade e faturas são apenas informativos (valores de exemplo para demonstração). Este painel não gera cobranças, boletos ou pagamentos.',
    tier,
    package_name: pkg.name,
    package_amount_cents: pkg.cents,
    addons: sampleAddons,
    has_unpriced_addons: false,
    adjustments: [],
    total_cents: totalCents,
    due_day: 10,
    payment_method: 'Pix / Boleto (exemplo)',
    payment_status: 'em_dia',
    provider_contact: 'suporte@fornecedor-demo.invalid (exemplo)',
    provider_updated_at: '2026-12-01T12:00:00Z',
    invoices: [
      {
        id: 'demo-inv-1',
        reference_month: '2026-12',
        amount_cents: totalCents,
        due_date: '2026-12-10',
        status: 'paga',
        paid_at: '2026-12-08',
        notes: 'Fatura ilustrativa da demonstração'
      },
      {
        id: 'demo-inv-2',
        reference_month: '2026-11',
        amount_cents: totalCents,
        due_date: '2026-11-10',
        status: 'paga',
        paid_at: '2026-11-09',
        notes: 'Fatura ilustrativa da demonstração'
      }
    ]
  };
}
