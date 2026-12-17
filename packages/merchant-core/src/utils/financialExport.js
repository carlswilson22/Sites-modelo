// CSV com separador e decimal usados pelo Excel em configurações pt-BR.
const textCell = value => {
  const text = String(value ?? '');
  // Impede que dados da loja sejam interpretados como fórmulas na planilha.
  const safe = /^[\s\u0000-\u001f]*[=+@-]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

const numberCell = value => {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value.trim()))) return '';
  const number = Number(value);
  return Number.isFinite(number) ? String(number).replace('.', ',') : '';
};

export const DEMO_WATERMARK = 'DEMONSTRAÇÃO — NÃO VÁLIDO PARA BANCOS';

const brl = value => (value === null || value === undefined || value === '' ? '' : Number(value).toFixed(2).replace('.', ','));

/** DRE gerencial em cascata, com AV%, AH%, período, regime e aviso de responsabilidade. */
export function exportDreCsv(statement, storeName, { demo = false } = {}) {
  const watermark = demo || statement?.meta?.hasEstimates ? DEMO_WATERMARK : '';
  const rows = [
    ['Informações', 'Loja', storeName || 'Loja', ''],
    ['Informações', 'Período', statement?.period?.label || '', ''],
    ['Informações', 'Regime', statement?.regime === 'caixa' ? 'Caixa' : 'Competência', ''],
    ['Informações', 'Origem', statement?.origin || 'all', ''],
    ...(watermark ? [['Informações', 'Natureza dos dados', watermark, '']] : []),
    ...(statement?.lines || []).flatMap(line => [
      [line.level ? `Subconta ${line.level}` : 'Linha', line.label, brl(line.value), 'BRL', true, line.av === null ? '' : brl(line.av), line.ah === null ? '' : brl(line.ah)],
      ...(line.children || []).map(child => [`Subconta ${child.level}`, child.label, brl(child.value), 'BRL', true, child.av === null ? '' : brl(child.av), child.ah === null ? '' : brl(child.ah)])
    ]),
    ['Observações', 'Responsabilidade', 'DRE gerencial: não substitui parecer contábil, auditoria nem apuração fiscal oficial.', '']
  ];
  const headers = ['Seção', 'Linha / Conta', 'Valor (R$)', 'Unidade', 'Numérico', 'AV%', 'AH%'].map(textCell).join(';');
  const body = rows.map(row => row.slice(0, 7).map((value, index) => (index === 2 && row[4] ? numberCell(value) : textCell(value))).join(';'));
  return '\uFEFF' + [headers, ...body].join('\r\n');
}

/** Fechamento de comissões da equipe com total geral e DSR. */
export function exportCommissionsCsv(sellers, storeName, { demo = false, period = '' } = {}) {
  const watermark = demo ? DEMO_WATERMARK : '';
  const rows = [
    ['Informações', 'Loja', storeName || 'Loja', ''],
    ['Informações', 'Período', period, ''],
    ...(watermark ? [['Informações', 'Natureza dos dados', watermark, '']] : []),
    ...(sellers || []).map(seller => [
      'Comissão', seller.name, brl(seller.commissionBase), 'BRL', true,
      String(seller.salesCount ?? ''), brl(seller.totalSold), brl(seller.dsr), brl(seller.totalGross), seller.status || ''
    ]),
    ['Total', 'TOTAL GERAL', brl((sellers || []).reduce((sum, seller) => sum + (Number(seller.commissionBase) || 0), 0)), 'BRL', true,
      String((sellers || []).reduce((sum, seller) => sum + (Number(seller.salesCount) || 0), 0)), '', brl((sellers || []).reduce((sum, seller) => sum + (Number(seller.dsr) || 0), 0)), brl((sellers || []).reduce((sum, seller) => sum + (Number(seller.totalGross) || 0), 0)), '']
  ];
  const headers = ['Seção', 'Atendente', 'Comissão Base (R$)', 'Unidade', 'Numérico', 'Vendas', 'Volume', 'DSR', 'Total Bruto', 'Status'].map(textCell).join(';');
  const body = rows.map(row => row.slice(0, 10).map((value, index) => (index === 2 && row[4] ? numberCell(value) : textCell(value))).join(';'));
  return '\uFEFF' + [headers, ...body].join('\r\n');
}

/** Inventário com tipo, origem da aquisição, aging e custos separados. */
export function exportInventoryCsv(vehicles, { demo = false } = {}) {
  const watermark = demo ? DEMO_WATERMARK : '';
  const headers = ['Tipo', 'Origem da Aquisição', 'Data de Entrada', 'Dias em Estoque', 'Custo de Aquisição', 'Custos de Preparação', 'Custo Total', 'Valor Anunciado', 'Placa', 'Veículo', 'Aviso'].map(textCell).join(';');
  const body = (vehicles || []).map(vehicle => [
    vehicle.consigned ? 'Consignado' : 'Próprio',
    vehicle.acquisitionOrigin || '',
    vehicle.entryDate || '',
    vehicle.daysInStock ?? '',
    brl(vehicle.acquisition),
    brl(vehicle.preparation),
    brl(vehicle.totalCost),
    brl(vehicle.advertised),
    vehicle.plate || '',
    vehicle.title || '',
    watermark
  ].map((value, index) => (index >= 4 && index <= 7 ? numberCell(value) : textCell(value))).join(';'));
  return '\uFEFF' + [headers, ...body].join('\r\n');
}

/** Exporta os indicadores agregados disponíveis, sem estimar dados mensais. */
export function exportFinancialSummaryCsv(report, storeName, { demo = false } = {}) {
  const date = new Date(report.generatedAt || NaN);
  const generatedAt = Number.isNaN(date.getTime()) ? 'Não informada' : date.toLocaleDateString('pt-BR');
  const rows = [
    ['Informações', 'Loja', storeName || report.storeName || 'Loja', ''],
    ['Informações', 'Data de emissão', generatedAt, ''],
    ...(demo ? [['Informações', 'Natureza dos dados', 'Demonstração — valores de exemplo', '']] : []),
    ['Estoque', 'Veículos em pátio', report.activeInventoryCount, 'veículos', true],
    ['Estoque', 'Valor total a preço de varejo', report.activeInventoryValue, 'BRL', true],
    ['Estoque', 'Capital próprio imobilizado', report.ownStockInvestedCapital, 'BRL', true],
    ['Últimos 12 meses', 'Receita da loja nas vendas registradas', report.last12MonthsGrossRevenue, 'BRL', true],
    ['Últimos 12 meses', 'Resultado apurado (vendas menos custos lançados)', report.last12MonthsNetProfit, 'BRL', true],
    ['Observações', 'Origem', 'Calculado apenas com as vendas e despesas registradas no sistema.', ''],
    ['Observações', 'Limitação', 'Não é balanço, parecer contábil nem auditoria.', ''],
  ];
  const headers = ['Seção', 'Indicador', 'Valor', 'Unidade'].map(textCell).join(';');
  const body = rows.map(row => row.slice(0, 4).map((value, index) => (
    index === 2 && row[4] ? numberCell(value) : textCell(value)
  )).join(';'));
  return '\uFEFF' + [headers, ...body].join('\r\n');
}
