/**
 * packages/merchant-core/src/utils/vehicleSeo.js
 * Metadados de SEO do anúncio: slug, Open Graph, JSON-LD e sitemap.
 * Funções puras, sem DOM: o hook `useVehicleSeo` aplica o resultado no <head>.
 */

const MAX_DESCRIPTION = 160;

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
  const parts = [
    vehicle.marca || vehicle.brand,
    vehicle.title || vehicle.modelo || vehicle.model,
    vehicle.version,
    String(vehicle.year ?? '').replace('/', '-')
  ].filter(Boolean);
  const derived = slugify(parts.join(' '));
  if (derived) return derived;
  return vehicle.internal_code ? slugify(vehicle.internal_code) : '';
}

export function vehicleDisplayName(vehicle = {}) {
  const brand = String(vehicle.marca || vehicle.brand || '').trim();
  const model = String(vehicle.title || vehicle.modelo || vehicle.model || '').trim();
  const version = String(vehicle.version || '').trim();
  const base = [brand, model].filter(Boolean).join(' ');
  const withVersion = version && !base.toLowerCase().includes(version.toLowerCase()) ? `${base} ${version}` : base;
  return withVersion.trim() || 'Veículo';
}

export function buildVehicleDescription(vehicle = {}) {
  const explicit = String(vehicle.seo_short_description || '').trim();
  if (explicit) return explicit.slice(0, MAX_DESCRIPTION);
  const name = vehicleDisplayName(vehicle);
  const bits = [];
  if (vehicle.year) bits.push(String(vehicle.year));
  if (Number(vehicle.km) >= 0 && vehicle.km !== '' && vehicle.km != null) bits.push(`${Number(vehicle.km).toLocaleString('pt-BR')} km`);
  if (vehicle.color) bits.push(String(vehicle.color));
  if (vehicle.transmission) bits.push(String(vehicle.transmission));
  const notes = String(vehicle.notes || '').replace(/\s+/g, ' ').trim();
  const head = bits.length ? `${name} ${bits.join(' · ')}` : name;
  const text = notes ? `${head}. ${notes}` : head;
  return text.slice(0, MAX_DESCRIPTION);
}

function absoluteUrl(baseUrl, path) {
  const base = String(baseUrl || '').replace(/\/+$/, '');
  const suffix = String(path || '').replace(/^\/+/, '');
  if (!base) return suffix;
  return suffix ? `${base}/${suffix}` : base;
}

/** Monta o pacote de SEO de um veículo. `baseUrl` é a raiz pública do modelo. */
export function buildVehicleSeo(vehicle = {}, options = {}) {
  const { baseUrl = '', storeName = '', siteName = '' } = options;
  const slug = buildVehicleSlug(vehicle);
  const name = vehicleDisplayName(vehicle);
  const title = `${name}${vehicle.year ? ` ${vehicle.year}` : ''}${storeName ? ` | ${storeName}` : ''}`.slice(0, 70);
  const description = buildVehicleDescription(vehicle);
  const canonical = absoluteUrl(baseUrl, slug ? `veiculo/${slug}` : '');  const image = String(vehicle.cover_photo || (Array.isArray(vehicle.photos) ? vehicle.photos[0] : '') || '');
  const price = Number(vehicle.price);
  const available = !['vendido', 'devolvido'].includes(String(vehicle.lifecycle_status || vehicle.status || 'disponivel'));

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Vehicle',
    name,
    ...(vehicle.marca || vehicle.brand ? { brand: { '@type': 'Brand', name: String(vehicle.marca || vehicle.brand) } } : {}),
    ...(vehicle.version ? { vehicleConfiguration: String(vehicle.version) } : {}),
    ...(vehicle.year ? { vehicleModelDate: String(vehicle.year) } : {}),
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

/** Sitemap com a home, o estoque e um URL por veículo publicado. */
export function buildSitemap(vehicles = [], options = {}) {
  const { baseUrl = '', lastmod = '' } = options;
  const root = String(baseUrl || '').replace(/\/+$/, '');
  const urls = [];
  const push = (loc, priority, changefreq) => {
    if (!loc) return;
    urls.push({ loc, priority, changefreq });
  };
  push(root ? `${root}/` : '', '1.0', 'daily');
  push(root ? `${root}/#estoque` : '', '0.9', 'daily');
  const seen = new Set();
  for (const vehicle of vehicles) {
    const slug = buildVehicleSlug(vehicle);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    push(`${root}/veiculo/${slug}`, '0.8', 'weekly');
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

export function buildRobotsTxt(baseUrl = '') {
  const root = String(baseUrl || '').replace(/\/+$/, '');
  const lines = ['User-agent: *', 'Allow: /'];
  if (root) lines.push(`Sitemap: ${root}/sitemap.xml`);
  return `${lines.join('\n')}\n`;
}
