import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseQrVersion, encodeQr, qrSvgMarkup } from '../src/utils/qrCode.js';
import { buildVehicleQrCardHtml, buildVehicleSpecSheetHtml } from '../src/utils/vehicleSpecSheet.js';

const PATIO_URL = 'https://loja.example.com/veiculo/porsche-911-gt3-rs?utm_source=qr_patio';

const vehicle = {
  id: 'v1',
  slug: 'porsche-911-gt3-rs',
  marca: 'Porsche',
  title: '911 GT3 RS',
  version: '4.0 Flat-Six PDK',
  year: '2024/2024',
  color: 'Branco',
  transmission: 'Automático',
  fuel: 'Gasolina',
  engine: '4.0',
  power: '525 cv',
  km: 1200,
  price: 2850000,
  plate: 'ABC1D23',
  internal_code: 'EST-0001',
  features: ['Ar-condicionado Digital', 'Bancos em Couro'],
  notes: 'Veículo de coleção.',
  cost_price: 2400000,
  min_price: 2700000,
  partner_data: { partner_name: 'Sócio Oculto', payout_value: 100000 }
};

test('QR Code gera matriz quadrada com localizadores e sincronismo nas três pontas', () => {
  const qr = encodeQr(PATIO_URL);
  assert.equal(qr.size, qr.version * 4 + 17);
  assert.equal(qr.modules.length, qr.size);
  for (const row of qr.modules) assert.equal(row.length, qr.size);
  const dark = (x, y) => qr.modules[y][x];
  for (const [ox, oy] of [[0, 0], [qr.size - 7, 0], [0, qr.size - 7]]) {
    assert.equal(dark(ox, oy), true, 'canto do localizador deve ser escuro');
    assert.equal(dark(ox + 1, oy + 1), false, 'anel interno do localizador deve ser claro');
    assert.equal(dark(ox + 3, oy + 3), true, 'centro do localizador deve ser escuro');
  }
  for (let i = 8; i < qr.size - 8; i += 1) {
    assert.equal(dark(i, 6), i % 2 === 0, 'linha de sincronismo alterna');
    assert.equal(dark(6, i), i % 2 === 0, 'coluna de sincronismo alterna');
  }
  assert.equal(dark(8, qr.size - 8), true, 'módulo escuro fixo');
});

test('QR Code escolhe a menor versão que cabe e recusa conteúdo acima da versão 10', () => {
  assert.equal(chooseQrVersion(1), 1);
  assert.equal(chooseQrVersion(14), 1);
  assert.equal(chooseQrVersion(15), 2);
  assert.equal(chooseQrVersion(213), 10);
  assert.equal(chooseQrVersion(214), 0);
  assert.throws(() => encodeQr('x'.repeat(400)), /capacidade/);
});

test('QR Code é determinístico e muda quando o conteúdo muda', () => {
  const first = encodeQr(PATIO_URL);
  const second = encodeQr(PATIO_URL);
  assert.deepEqual(first.modules, second.modules);
  const other = encodeQr(`${PATIO_URL}&v=2`);
  assert.notDeepEqual(first.modules, other.modules);
});

test('SVG do QR é autocontido, acessível e desenha um retângulo por módulo escuro', () => {
  const qr = encodeQr(PATIO_URL);
  const svg = qrSvgMarkup(qr, { size: 200, title: 'QR de pátio' });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /role="img"/);
  assert.match(svg, /aria-label="QR de pátio"/);
  const dark = qr.modules.flat().filter(Boolean).length;
  assert.equal((svg.match(/<rect/g) || []).length, dark + 1);
  assert.throws(() => qrSvgMarkup({ modules: [] }), /inválido/);
});

test('ficha técnica imprime dados públicos e nunca custo, piso ou dados do parceiro', () => {
  const html = buildVehicleSpecSheetHtml(vehicle, {
    storeName: 'Enterprise Premium',
    publicUrl: PATIO_URL,
    qrSvg: qrSvgMarkup(encodeQr(PATIO_URL)),
    daysInStock: 71
  });
  assert.match(html, /Enterprise Premium/);
  assert.match(html, /Porsche 911 GT3 RS/);
  assert.match(html, /71 dias/);
  assert.match(html, /R\$\s?2\.850\.000/);
  assert.match(html, /Bancos em Couro/);
  assert.match(html, /utm_source=qr_patio/);
  assert.doesNotMatch(html, /2\.400\.000/);
  assert.doesNotMatch(html, /2\.700\.000/);
  assert.doesNotMatch(html, /Sócio Oculto/);
  assert.doesNotMatch(html, /payout/i);
  assert.match(html, /sem dados internos de custo ou margem/);
});

test('ficha técnica marca Sem data quando o veículo não tem data de entrada', () => {
  const html = buildVehicleSpecSheetHtml(vehicle, { daysInStock: null });
  assert.match(html, /Sem data/);
  assert.doesNotMatch(html, /<div class="qr">/);
});

test('cartão de QR de pátio exige QR e escapa o nome do veículo', () => {
  const svg = qrSvgMarkup(encodeQr(PATIO_URL));
  const html = buildVehicleQrCardHtml({ ...vehicle, title: '911 <GT3> & RS' }, { storeName: 'Loja', publicUrl: PATIO_URL, qrSvg: svg });
  assert.match(html, /911 &lt;GT3&gt; &amp; RS/);
  assert.match(html, /utm_source=qr_patio/);
  assert.throws(() => buildVehicleQrCardHtml(vehicle, { publicUrl: PATIO_URL }), /QR Code indisponível/);
  assert.throws(() => buildVehicleSpecSheetHtml(null), /Veículo não informado/);
});
