/**
 * Ficha técnica e cartão de QR de pátio para impressão/PDF.
 * Somente dados públicos do anúncio: nunca custo, piso, margem ou dados do consignante.
 */
import { formatVehicleDisplayName } from './inventoryLifecycle.js';

const escapeHtml = value => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const brl = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

const SHELL_STYLE = `
  * { box-sizing: border-box; }
  body { margin: 0; padding: 24px; font-family: "Segoe UI", Arial, sans-serif; color: #4a3413; background: #fffaf0; }
  .sheet { max-width: 760px; margin: 0 auto; border: 1px solid #d8bd85; border-radius: 16px; overflow: hidden; background: #fff; }
  header { background: #fdf3df; border-bottom: 1px solid #e8d5a8; padding: 18px 22px; }
  header h1 { margin: 0; font-size: 18px; }
  header p { margin: 4px 0 0; font-size: 12px; color: #7a5a2e; }
  main { padding: 20px 22px; }
  h2 { font-size: 15px; margin: 0 0 6px; }
  .price { font-size: 22px; font-weight: 800; margin: 8px 0 2px; }
  dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 18px; margin: 16px 0 0; }
  dt { font-size: 10px; text-transform: uppercase; letter-spacing: .06em; color: #8a6a3a; }
  dd { margin: 2px 0 0; font-size: 13px; font-weight: 600; }
  ul { margin: 8px 0 0; padding-left: 18px; font-size: 12px; columns: 2; column-gap: 22px; }
  .qr { display: flex; align-items: center; gap: 16px; margin-top: 18px; border-top: 1px dashed #d8bd85; padding-top: 14px; }
  .qr svg { width: 132px; height: 132px; }
  .qr p { margin: 0; font-size: 11px; color: #5b3a12; word-break: break-all; }
  footer { border-top: 1px solid #e8d5a8; padding: 10px 22px; font-size: 10px; color: #8a6a3a; background: #fdf3df; }
  @media print { body { padding: 0; background: #fff; } .sheet { border: 0; border-radius: 0; } }
`;

function shell({ title, headerTitle, headerSubtitle, body, footer }) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${SHELL_STYLE}</style></head>`
    + `<body><div class="sheet"><header><h1>${escapeHtml(headerTitle)}</h1><p>${escapeHtml(headerSubtitle)}</p></header>`
    + `<main>${body}</main><footer>${escapeHtml(footer)}</footer></div></body></html>`;
}

export function buildVehicleSpecSheetHtml(vehicle, {
  storeName = 'Loja',
  publicUrl = '',
  qrSvg = '',
  daysInStock = null,
  generatedAt = new Date(),
  supportsArmoring = true
} = {}) {
  if (!vehicle) throw new Error('Veículo não informado para a ficha técnica.');
  const name = formatVehicleDisplayName(vehicle);
  const rows = [
    ['Versão', vehicle.version || '—'],
    ['Ano fab./modelo', vehicle.year || '—'],
    ['Cor', vehicle.color || '—'],
    ['Câmbio', vehicle.transmission || '—'],
    ['Combustível', vehicle.fuel || '—'],
    ['Motor', vehicle.engine || '—'],
    ['Potência', vehicle.power || '—'],
    ['Quilometragem', `${Number(vehicle.km || 0).toLocaleString('pt-BR')} km`],
    ['Placa', vehicle.plate || '—'],
    ['Código interno', vehicle.internal_code || '—'],
    ['Dias em pátio', daysInStock === null || daysInStock === undefined ? 'Sem data' : `${daysInStock} dias`],
    ...(supportsArmoring ? [['Blindagem', vehicle.armored || vehicle.blindado ? (vehicle.armored_data?.level || 'Blindado') : 'Não blindado']] : [])
  ];
  const features = Array.isArray(vehicle.features) ? vehicle.features.filter(Boolean) : [];
  const body = `<h2>${escapeHtml(name)}</h2>`
    + `<div class="price">${escapeHtml(brl(vehicle.price))}</div>`
    + `<p style="margin:0;font-size:12px;color:#7a5a2e;">${escapeHtml(vehicle.notes || 'Ficha técnica gerada a partir do estoque da loja.')}</p>`
    + `<dl>${rows.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>`
    + (features.length ? `<h2 style="margin-top:18px;">Opcionais e itens de série</h2><ul>${features.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : '')
    + (qrSvg ? `<div class="qr">${qrSvg}<p><strong>Ficha digital</strong><br>${escapeHtml(publicUrl)}</p></div>` : '');
  return shell({
    title: `Ficha técnica · ${name}`,
    headerTitle: storeName,
    headerSubtitle: 'Ficha técnica do veículo · dados públicos do anúncio',
    body,
    footer: `Emitida em ${generatedAt.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} · documento sem dados internos de custo ou margem.`
  });
}

export function buildVehicleQrCardHtml(vehicle, { storeName = 'Loja', publicUrl = '', qrSvg = '', generatedAt = new Date() } = {}) {
  if (!vehicle) throw new Error('Veículo não informado para o QR de pátio.');
  if (!qrSvg) throw new Error('QR Code indisponível para este veículo.');
  const name = formatVehicleDisplayName(vehicle);
  const body = `<h2>${escapeHtml(name)}</h2>`
    + `<p style="margin:0;font-size:12px;color:#7a5a2e;">${escapeHtml(vehicle.internal_code || '')} · ${escapeHtml(brl(vehicle.price))}</p>`
    + `<div class="qr">${qrSvg}<p><strong>Aponte a câmera para abrir o anúncio</strong><br>${escapeHtml(publicUrl)}</p></div>`;
  return shell({
    title: `QR de pátio · ${name}`,
    headerTitle: storeName,
    headerSubtitle: 'QR Code de pátio · rastreio utm_source=qr_patio',
    body,
    footer: `Emitido em ${generatedAt.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.`
  });
}
