/**
 * packages/merchant-core/src/utils/vehicleSeo.js
 * Metadados de SEO do anúncio: slug, Open Graph, JSON-LD e sitemap.
 * Funções puras, sem DOM: o hook `useVehicleSeo` aplica o resultado no <head>.
 */

const MAX_DESCRIPTION = 160;
const MAX_TITLE = 70;

const fold = value => String(value ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .trim();

/** Corta o texto no limite sem quebrar palavra; acrescenta reticências quando sobra conteúdo. */
function truncateWords(value, limit) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (text.length <= limit) return text;
  const slice = text.slice(0, limit - 1);
  const cut = slice.lastIndexOf(' ');
  const head = (cut > limit * 0.6 ? slice.slice(0, cut) : slice).replace(/[\s,;:.\-·|]+$/, '');
  return `${head}…`;
}

function brandName(vehicle = {}) {
  return String(vehicle.marca || vehicle.brand || '').trim();
}

function modelName(vehicle = {}) {
  return String(vehicle.title || vehicle.modelo || vehicle.model || vehicle.nome || '').trim();
}

function versionName(vehicle = {}) {
  return String(vehicle.version || vehicle.versao || '').trim();
}

function yearName(vehicle = {}) {
  return String(vehicle.year ?? vehicle.ano ?? '').trim();
}

export function slugify(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/** Slug do anúncio: usa `seo_slug` quando informado, senão deriva de marca/modelo/versão/ano. */
export function buildVehicleSlug(vehicle = {}) {
  const explicit = slugify(vehicle.seo_slug);
  if (explicit) return explicit;
  const brand = brandName(vehicle);
  const model = modelName(vehicle);
  const parts = [
    brand && !fold(model).startsWith(fold(brand)) ? brand : '',
    model,
    versionName(vehicle),
    yearName(vehicle).replace('/', '-')
  ].filter(Boolean);
  const derived = slugify(parts.join(' '));
  if (derived) return derived;
  return vehicle.internal_code ? slugify(vehicle.internal_code) : '';
}

export function vehicleDisplayName(vehicle = {}) {
  const brand = brandName(vehicle);
  const model = modelName(vehicle);
  const version = versionName(vehicle);
  const base = [brand && !fold(model).startsWith(fold(brand)) ? brand : '', model].filter(Boolean).join(' ').trim() || brand;
  const withVersion = version && !fold(base).includes(fold(version)) ? `${base} ${version}` : base;
  return withVersion.trim() || 'Veículo';
}

export function buildVehicleDescription(vehicle = {}) {
  const explicit = String(vehicle.seo_short_description || '').trim();
  if (explicit) return truncateWords(explicit, MAX_DESCRIPTION);
  const name = vehicleDisplayName(vehicle);
  const bits = [];
  const year = yearName(vehicle);
  if (year) bits.push(year);
  if (Number(vehicle.km) >= 0 && vehicle.km !== '' && vehicle.km != null) bits.push(`${Number(vehicle.km).toLocaleString('pt-BR')} km`);
  if (vehicle.color) bits.push(String(vehicle.color));
  if (vehicle.transmission) bits.push(String(vehicle.transmission));
  const notes = String(vehicle.notes || '').replace(/\s+/g, ' ').trim();
  const head = bits.length ? `${name} ${bits.join(' · ')}` : name;
  const text = notes ? `${head}. ${notes}` : head;
  return truncateWords(text, MAX_DESCRIPTION);
}

function absoluteUrl(baseUrl, path) {
  const base = String(baseUrl || '').replace(/\/+$/, '');
  const suffix = String(path || '').replace(/^\/+/, '');
  if (!base) return suffix;
  return suffix ? `${base}/${suffix}` : base;
}

/** Prefixa a origem quando o valor é relativo; crawlers de Open Graph exigem URL absoluta. */
function withOrigin(origin, value) {
  const loc = String(value || '');
  const site = String(origin || '').replace(/\/+$/, '');
  if (!loc || !site || /^https?:\/\//i.test(loc)) return loc;
  return `${site}${loc.startsWith('/') ? '' : '/'}${loc}`;
}

/** Monta o pacote de SEO de um veículo. `baseUrl` é a raiz pública do modelo. */
export function buildVehicleSeo(vehicle = {}, options = {}) {
  const { baseUrl = '', storeName = '', siteName = '', origin = '' } = options;
  const slug = buildVehicleSlug(vehicle);
  const name = vehicleDisplayName(vehicle);
  const year = yearName(vehicle);
  const baseTitle = `${name}${year ? ` ${year}` : ''}`;
  const withStore = storeName ? `${baseTitle} | ${storeName}` : baseTitle;
  const title = withStore.length <= MAX_TITLE ? withStore : truncateWords(baseTitle, MAX_TITLE);
  const description = buildVehicleDescription(vehicle);
  const canonical = withOrigin(origin, absoluteUrl(baseUrl, slug ? `veiculo/${slug}` : ''));
  const image = withOrigin(origin, String(vehicle.cover_photo || (Array.isArray(vehicle.photos) ? vehicle.photos[0] : '') || ''));
  const price = Number(vehicle.price ?? vehicle.preco);
  const available = !['vendido', 'devolvido'].includes(String(vehicle.lifecycle_status || vehicle.status || 'disponivel'));

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Vehicle',
    name,
    ...(brandName(vehicle) ? { brand: { '@type': 'Brand', name: brandName(vehicle) } } : {}),
    ...(versionName(vehicle) ? { vehicleConfiguration: versionName(vehicle) } : {}),
    ...(year ? { vehicleModelDate: year } : {}),
    ...(vehicle.color ? { color: String(vehicle.color) } : {}),
    ...(vehicle.fuel ? { fuelType: String(vehicle.fuel) } : {}),
    ...(vehicle.transmission ? { vehicleTransmission: String(vehicle.transmission) } : {}),
    ...(Number(vehicle.km) >= 0 && vehicle.km !== '' && vehicle.km != null ? { mileageFromOdometer: { '@type': 'QuantitativeValue', value: Number(vehicle.km), unitCode: 'KMT' } } : {}),
    ...(vehicle.plate ? { vehicleIdentificationNumber: String(vehicle.plate) } : {}),
    ...(image ? { image: [image] } : {}),
    ...(description ? { description } : {}),
    ...(Number.isFinite(price) && price > 0
      ? {
          offers: {
            '@type': 'Offer',
            price: price.toFixed(2),
            priceCurrency: 'BRL',
            availability: available ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
            ...(canonical ? { url: canonical } : {}),
            ...(storeName ? { seller: { '@type': 'AutoDealer', name: storeName } } : {})
          }
        }
      : {})
  };

  return {
    slug,
    title,
    description,
    canonical,
    image,
    jsonLd,
    og: {
      'og:type': 'product',
      'og:title': title,
      'og:description': description,
      'og:url': canonical,
      ...(image ? { 'og:image': image } : {}),
      ...(Number.isFinite(price) && price > 0 ? { 'product:price:amount': price.toFixed(2), 'product:price:currency': 'BRL' } : {}),
      ...(siteName ? { 'og:site_name': siteName } : {})
    },
    twitter: {
      'twitter:card': image ? 'summary_large_image' : 'summary',
      'twitter:title': title,
      'twitter:description': description,
      ...(image ? { 'twitter:image': image } : {})
    }
  };
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Sitemap com a home e um URL por veículo publicado. `origin` torna as URLs absolutas. */
export function buildSitemap(vehicles = [], options = {}) {
  const { baseUrl = '', lastmod = '', origin = '' } = options;
  const root = String(baseUrl || '').replace(/\/+$/, '');
  const site = String(origin || '').replace(/\/+$/, '');
  const absolute = value => {
    const loc = String(value || '');
    if (!loc || !site || /^https?:\/\//i.test(loc)) return loc;
    return `${site}${loc.startsWith('/') ? '' : '/'}${loc}`;
  };
  const urls = [];
  const push = (loc, priority, changefreq) => {
    if (!loc) return;
    urls.push({ loc, priority, changefreq });
  };
  push(absolute(root ? `${root}/` : ''), '1.0', 'daily');
  const seen = new Set();
  for (const vehicle of vehicles) {
    const slug = buildVehicleSlug(vehicle);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    push(absolute(`${root}/veiculo/${slug}`), '0.8', 'weekly');
  }
  const body = urls.map(item => [
    '  <url>',
    `    <loc>${escapeXml(item.loc)}</loc>`,
    lastmod ? `    <lastmod>${escapeXml(lastmod)}</lastmod>` : '',
    `    <changefreq>${item.changefreq}</changefreq>`,
    `    <priority>${item.priority}</priority>`,
    '  </url>'
  ].filter(Boolean).join('\n')).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

export function buildRobotsTxt(baseUrl = '', options = {}) {
  const { origin = '' } = options;
  const root = String(baseUrl || '').replace(/\/+$/, '');
  const site = String(origin || '').replace(/\/+$/, '');
  const lines = ['User-agent: *', 'Allow: /'];
  if (root) {
    const sitemap = `${root}/sitemap.xml`;
    lines.push(`Sitemap: ${site && !/^https?:\/\//i.test(sitemap) ? `${site}${sitemap}` : sitemap}`);
  }
  return `${lines.join('\n')}\n`;
}
