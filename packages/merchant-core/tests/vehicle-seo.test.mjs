import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRobotsTxt,
  buildSitemap,
  buildVehicleDescription,
  buildVehicleSeo,
  buildVehicleSlug,
  slugify,
  vehicleDisplayName
} from '../src/utils/vehicleSeo.js';
import { DEFAULT_PLATE_REGION, normalizePlateRegion } from '../src/utils/vehiclePhotos.js';

const bmw = {
  marca: 'BMW',
  title: 'M4 Competition',
  version: '3.0 Turbo',
  year: '2024/2024',
  km: 1850,
  color: 'Preto',
  transmission: 'Automático',
  price: 890000,
  plate: 'BRA2E19',
  internal_code: 'EST-0001',
  cover_photo: '/images/m4.jpg',
  lifecycle_status: 'disponivel'
};

test('slugify remove acentos e pontuação', () => {
  assert.equal(slugify('Citroën C4 Cactus XTR Ágil'), 'citroen-c4-cactus-xtr-agil');
});

test('slug explícito tem prioridade sobre o derivado', () => {
  assert.equal(buildVehicleSlug({ ...bmw, seo_slug: 'bmw-m4-2024' }), 'bmw-m4-2024');
});

test('slug derivado usa marca, modelo, versão e ano', () => {
  assert.equal(buildVehicleSlug(bmw), 'bmw-m4-competition-3-0-turbo-2024-2024');
});

test('sem dados suficientes o slug cai no código interno', () => {
  assert.equal(buildVehicleSlug({ internal_code: 'EST-0007' }), 'est-0007');
  assert.equal(buildVehicleSlug({}), '');
});

test('descrição curta explícita é respeitada e limitada a 160', () => {
  const long = 'a'.repeat(300);
  assert.equal(buildVehicleDescription({ ...bmw, seo_short_description: long }).length, 160);
  assert.equal(buildVehicleDescription({ ...bmw, seo_short_description: 'BMW M4 2024 único dono.' }), 'BMW M4 2024 único dono.');
});

test('descrição derivada cita ano, km, cor e câmbio', () => {
  const text = buildVehicleDescription(bmw);
  assert.ok(text.includes('2024/2024'));
  assert.ok(text.includes('1.850 km'));
  assert.ok(text.includes('Preto'));
  assert.ok(text.length <= 160);
});

test('SEO monta canonical, Open Graph e Twitter Card', () => {
  const seo = buildVehicleSeo(bmw, { baseUrl: 'https://loja.test/premium', storeName: 'DriveNow', siteName: 'Premium' });
  assert.equal(seo.canonical, 'https://loja.test/premium/veiculo/bmw-m4-competition-3-0-turbo-2024-2024');
  assert.equal(seo.og['og:type'], 'product');
  assert.equal(seo.og['og:url'], seo.canonical);
  assert.equal(seo.og['product:price:amount'], '890000.00');
  assert.equal(seo.og['product:price:currency'], 'BRL');
  assert.equal(seo.twitter['twitter:card'], 'summary_large_image');
  assert.ok(seo.title.includes('DriveNow'));
});

test('JSON-LD descreve o veículo com oferta em BRL', () => {
  const { jsonLd } = buildVehicleSeo(bmw, { baseUrl: 'https://loja.test/premium', storeName: 'DriveNow' });
  assert.equal(jsonLd['@type'], 'Vehicle');
  assert.equal(jsonLd.brand.name, 'BMW');
  assert.equal(jsonLd.mileageFromOdometer.value, 1850);
  assert.equal(jsonLd.offers.price, '890000.00');
  assert.equal(jsonLd.offers.priceCurrency, 'BRL');
  assert.equal(jsonLd.offers.availability, 'https://schema.org/InStock');
});

test('veículo vendido aparece como esgotado no JSON-LD', () => {
  const { jsonLd } = buildVehicleSeo({ ...bmw, lifecycle_status: 'vendido' });
  assert.equal(jsonLd.offers.availability, 'https://schema.org/SoldOut');
});

test('veículo sem preço não inventa oferta', () => {
  const { jsonLd, og } = buildVehicleSeo({ ...bmw, price: 0 });
  assert.equal(jsonLd.offers, undefined);
  assert.equal(og['product:price:amount'], undefined);
});

test('sitemap inclui home e um URL por veículo publicado', () => {
  const xml = buildSitemap([bmw, { ...bmw, seo_slug: 'outro-carro' }], { baseUrl: 'https://loja.test/premium', lastmod: '2026-12-22' });
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('<loc>https://loja.test/premium/</loc>'));
  assert.ok(!xml.includes('#estoque'));
  assert.ok(xml.includes('/veiculo/bmw-m4-competition-3-0-turbo-2024-2024'));
  assert.ok(xml.includes('/veiculo/outro-carro'));
  assert.ok(xml.includes('<lastmod>2026-12-22</lastmod>'));
});

test('sitemap com origem publica URLs absolutas', () => {
  const xml = buildSitemap([bmw], { baseUrl: '/Sites-modelo/premium', origin: 'https://loja.test' });
  assert.ok(xml.includes('<loc>https://loja.test/Sites-modelo/premium/</loc>'));
  assert.ok(xml.includes('<loc>https://loja.test/Sites-modelo/premium/veiculo/bmw-m4-competition-3-0-turbo-2024-2024</loc>'));
});

test('sitemap não repete slug duplicado', () => {
  const xml = buildSitemap([bmw, { ...bmw }], { baseUrl: 'https://loja.test' });
  const matches = xml.match(/bmw-m4-competition-3-0-turbo-2024-2024/g) || [];
  assert.equal(matches.length, 1);
});

test('sitemap escapa caracteres especiais da base', () => {
  const xml = buildSitemap([bmw], { baseUrl: 'https://loja.test/a&b' });
  assert.ok(xml.includes('a&amp;b/veiculo/'));
});

test('robots.txt aponta o sitemap quando há base', () => {
  assert.equal(buildRobotsTxt('https://loja.test/premium'), 'User-agent: *\nAllow: /\nSitemap: https://loja.test/premium/sitemap.xml\n');
  assert.equal(buildRobotsTxt(''), 'User-agent: *\nAllow: /\n');
  assert.equal(buildRobotsTxt('/Sites-modelo/premium', { origin: 'https://loja.test' }), 'User-agent: *\nAllow: /\nSitemap: https://loja.test/Sites-modelo/premium/sitemap.xml\n');
});

test('nome exibido não repete a marca já presente no modelo', () => {
  const ferrari = { marca: 'Ferrari', title: 'Ferrari F8 Tributo', version: '3.9 V8 Biturbo F1', year: '2023/2023' };
  assert.equal(vehicleDisplayName(ferrari), 'Ferrari F8 Tributo 3.9 V8 Biturbo F1');
  assert.equal(buildVehicleSlug(ferrari), 'ferrari-f8-tributo-3-9-v8-biturbo-f1-2023-2023');
  assert.equal(vehicleDisplayName(bmw), 'BMW M4 Competition 3.0 Turbo');
});

test('catálogo legado (nome/versao/ano/preco) gera slug e oferta', () => {
  const legacy = { marca: 'Porsche', nome: 'Porsche 911 GT3 RS', versao: '4.0 Weissach Package PDK', ano: '2024/2024', preco: 2850000 };
  assert.equal(buildVehicleSlug(legacy), 'porsche-911-gt3-rs-4-0-weissach-package-pdk-2024-2024');
  assert.equal(buildVehicleSeo(legacy).jsonLd.offers.price, '2850000.00');
});

test('título e descrição não cortam palavra ao meio', () => {
  const longDescription = 'BMW M4 Competition 2024 com pacote carbono completo, teto panorâmico, bancos esportivos em couro merino, escapamento esportivo original de fábrica e histórico de revisões na concessionária autorizada';
  const seo = buildVehicleSeo({ ...bmw, seo_short_description: longDescription }, { storeName: 'Enterprise Premium' });
  assert.ok(seo.title.length <= 70);
  assert.ok(seo.description.length <= 160);
  assert.ok(seo.description.endsWith('…'));
  assert.ok(!seo.description.slice(0, -1).endsWith(' '));
  assert.ok(!/\s\S{1,2}…$/.test(seo.description));
});

test('região do borrão é normalizada entre 0 e 1', () => {
  assert.deepEqual(normalizePlateRegion({ x: -1, y: 2, width: 5, height: -3 }), { x: 0, y: 1, width: 1, height: DEFAULT_PLATE_REGION.height });
  assert.deepEqual(normalizePlateRegion({}), DEFAULT_PLATE_REGION);
});

test('região do borrão nunca ultrapassa a borda da imagem', () => {
  const area = normalizePlateRegion({ x: 0.9, y: 0.9, width: 0.5, height: 0.5 });
  assert.ok(area.x + area.width <= 1.0000001);
  assert.ok(area.y + area.height <= 1.0000001);
});

test('canonical, og:url e imagens saem absolutos quando a origem é informada', () => {
  const seo = buildVehicleSeo({ marca: 'BMW', modelo: 'M4 Competition', year: '2024/2024', cover_photo: '/images/m4.jpg', price: 890000 }, {
    baseUrl: '/Sites-modelo/luxury-dealership/', origin: 'https://carlswilson22.github.io'
  });
  assert.equal(seo.canonical, 'https://carlswilson22.github.io/Sites-modelo/luxury-dealership/veiculo/bmw-m4-competition-2024-2024');
  assert.equal(seo.og['og:url'], seo.canonical);
  assert.equal(seo.og['og:image'], 'https://carlswilson22.github.io/images/m4.jpg');
  assert.equal(seo.twitter['twitter:image'], 'https://carlswilson22.github.io/images/m4.jpg');
  assert.equal(seo.jsonLd.image[0], 'https://carlswilson22.github.io/images/m4.jpg');
  assert.equal(seo.jsonLd.offers.url, seo.canonical);
});

test('sem origem informada o canonical continua relativo e não duplica barra', () => {
  const seo = buildVehicleSeo({ marca: 'BMW', modelo: 'M4 Competition', year: '2024/2024' }, { baseUrl: '/Sites-modelo/luxury-dealership/' });
  assert.equal(seo.canonical, '/Sites-modelo/luxury-dealership/veiculo/bmw-m4-competition-2024-2024');
  assert.ok(!seo.canonical.includes('//veiculo'));
});
