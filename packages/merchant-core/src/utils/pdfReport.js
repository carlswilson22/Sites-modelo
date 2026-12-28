/**
 * packages/merchant-core/src/utils/pdfReport.js
 * Gerador vetorial de relatórios e documentos A4 em PDF real (via jsPDF),
 * respeitando a regra P6 (cor de ação do modelo + neutros de alto contraste para papel branco)
 * e datas no fuso America/Sao_Paulo.
 */
import { jsPDF } from 'jspdf';
import { getStoreCapabilities } from './storeCapabilities.js';
import { storeDateBr, storeDateTimeBr } from './exportNaming.js';
import { assertClientSafe, formatBrl } from './fipeEvaluation.js';

function hexToRgb(hex) {
  const clean = String(hex || '#1759b5').replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  if (!Number.isFinite(num)) return [23, 89, 181];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/** Normaliza caracteres fora da tabela WinAnsi padrão da fonte Helvetica no PDF. */
export function pdfText(value) {
  return String(value ?? '')
    .replace(/\u00A0/g, ' ')
    .replace(/[—–]/g, '-')
    .replace(/•/g, '|')
    .replace(/→/g, '->')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

function createPdfContext({ title, subtitle, storeName, themeVariant, footerNote, issuedAt = new Date() }) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const caps = getStoreCapabilities('', themeVariant);
  const accentRgb = hexToRgb(caps.actionColor);
  const urgentRgb = hexToRgb(caps.urgentColor);
  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  const drawHeader = () => {
    doc.setFillColor(...accentRgb);
    doc.rect(0, 0, pageWidth, 24, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(pdfText(storeName || 'Loja'), margin, 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(pdfText(title), margin, 16.5);
    doc.setFontSize(8);
    doc.text(pdfText(`Emitido em ${storeDateTimeBr(issuedAt)} (BRT)`), pageWidth - margin, 10, { align: 'right' });
    if (subtitle) {
      doc.text(pdfText(subtitle).slice(0, 72), pageWidth - margin, 16.5, { align: 'right' });
    }
    doc.setTextColor(30, 41, 59);
    y = 32;
  };

  const ensureSpace = (neededMm = 18) => {
    if (y + neededMm <= pageHeight - 20) return;
    doc.addPage();
    drawHeader();
  };

  const sectionHeading = (heading) => {
    ensureSpace(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...accentRgb);
    doc.text(pdfText(heading).toUpperCase(), margin, y);
    y += 2;
    doc.setDrawColor(...accentRgb);
    doc.setLineWidth(0.35);
    doc.line(margin, y, pageWidth - margin, y);
    y += 5;
    doc.setTextColor(30, 41, 59);
  };

  const drawTable = (headers, rows, { colWidths, rightAlignCols = [] } = {}) => {
    if (!rows.length) {
      ensureSpace(10);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text('Nenhum registro.', margin, y);
      y += 7;
      doc.setTextColor(30, 41, 59);
      return;
    }

    const widths = colWidths || headers.map(() => contentWidth / headers.length);
    const drawHead = () => {
      ensureSpace(12);
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y - 4.2, contentWidth, 6.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(51, 65, 85);
      let x = margin + 1.5;
      headers.forEach((head, idx) => {
        const alignRight = rightAlignCols.includes(idx);
        const textX = alignRight ? x + widths[idx] - 3 : x;
        doc.text(pdfText(head), textX, y, { align: alignRight ? 'right' : 'left' });
        x += widths[idx];
      });
      y += 4.5;
      doc.setTextColor(30, 41, 59);
    };

    drawHead();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);

    rows.forEach((row, rowIndex) => {
      const wrappedCells = row.map((cell, idx) => {
        const w = Math.max(12, widths[idx] - 3);
        return doc.splitTextToSize(pdfText(cell ?? '-'), w);
      });
      const lineCount = Math.max(...wrappedCells.map(lines => lines.length));
      const rowHeight = Math.max(5.5, lineCount * 3.8 + 1.8);

      if (y + rowHeight > pageHeight - 20) {
        doc.addPage();
        drawHeader();
        drawHead();
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.2);
      }

      if (rowIndex % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y - 3.6, contentWidth, rowHeight, 'F');
      }

      let x = margin + 1.5;
      wrappedCells.forEach((lines, idx) => {
        const alignRight = rightAlignCols.includes(idx);
        const textX = alignRight ? x + widths[idx] - 3 : x;
        doc.text(lines, textX, y, { align: alignRight ? 'right' : 'left' });
        x += widths[idx];
      });
      y += rowHeight;
    });
    y += 3;
  };

  const drawKeyValueGrid = (pairs) => {
    const colW = contentWidth / 2;
    doc.setFontSize(8.5);
    for (let i = 0; i < pairs.length; i += 2) {
      const left = pairs[i];
      const right = pairs[i + 1];
      const leftLines = doc.splitTextToSize(pdfText(left[1] ?? 'Não informado'), colW - 6);
      const rightLines = right ? doc.splitTextToSize(pdfText(right[1] ?? 'Não informado'), colW - 6) : [];
      const rowH = Math.max(10, Math.max(leftLines.length, rightLines.length) * 3.8 + 6);
      ensureSpace(rowH + 2);

      [left, right].forEach((pair, idx) => {
        if (!pair) return;
        const x = margin + idx * colW;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(x, y, colW - 2.5, rowH, 1.5, 1.5, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(100, 116, 139);
        doc.text(pdfText(pair[0]).toUpperCase(), x + 3, y + 4);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(30, 41, 59);
        doc.text(idx === 0 ? leftLines : rightLines, x + 3, y + 8.5);
      });
      y += rowH + 2;
    }
    y += 2;
  };

  const finalize = () => {
    const totalPages = doc.getNumberOfPages();
    for (let page = 1; page <= totalPages; page += 1) {
      doc.setPage(page);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(pdfText(footerNote || ''), margin, pageHeight - 9.5, { maxWidth: contentWidth - 28 });
      doc.text(`Página ${page} de ${totalPages}`, pageWidth - margin, pageHeight - 9.5, { align: 'right' });
    }
    return doc.output('blob');
  };

  drawHeader();
  return {
    doc,
    margin,
    contentWidth,
    accentRgb,
    urgentRgb,
    getY: () => y,
    setY: next => { y = next; },
    ensureSpace,
    sectionHeading,
    drawTable,
    drawKeyValueGrid,
    finalize
  };
}

/** Relatório Executivo A4 do Painel de Controle (sem sidebar, botões ou print de tela). */
export function buildDashboardPdfBlob({
  summary,
  storeName = 'Loja',
  themeVariant = 'classic',
  tier = 1,
  canSeeMargin = false,
  canSeeGross = false,
  actorName = 'Equipe',
  chartMetric = 'qtd'
} = {}) {
  if (!summary) throw new Error('Resumo do painel indisponível para gerar PDF.');
  const ctx = createPdfContext({
    title: `Relatório Executivo de Indicadores (${summary.period?.label || 'Período'})`,
    subtitle: `Responsável: ${actorName}`,
    storeName,
    themeVariant,
    footerNote: 'Relatório gerencial interno gerado a partir dos registros do painel. Não substitui apuração contábil ou fiscal.'
  });

  const brl = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const num = value => Number(value || 0).toLocaleString('pt-BR');
  const pct = value => (Number.isFinite(Number(value)) ? `${Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%` : '-');
  const showNetDre = tier >= 3 && canSeeMargin;
  const showGross = showNetDre || (tier >= 2 && canSeeGross);
  const showMargin = showGross;

  ctx.sectionHeading('Indicadores Gerais (KPIs)');
  const kpiPairs = [
    ['Vendas no período', `${num(summary.sales.current.length)} unidade(s)`],
    ['Faturamento no período', brl(summary.sales.revenue)],
    ['Ticket médio', brl(summary.sales.current.length ? summary.sales.revenue / summary.sales.current.length : 0)],
    ...(showNetDre
      ? [['Margem / Resultado líquido DRE', `${brl(summary.dre.netResult)} (bruta ${brl(summary.dre.gross)})`]]
      : showGross
        ? [['Margem bruta', brl(summary.dre.gross)]]
        : []),
    ['Estoque ativo', `${num(summary.stock.total)} veículos (${summary.stock.own} próprios, ${summary.stock.consigned} consignados${summary.stock.partner ? `, ${summary.stock.partner} parceiros` : ''})`],
    ...(showGross ? [['Capital imobilizado (próprio)', brl(summary.stock.ownCost)]] : []),
    ['Valor anunciado em estoque', brl(summary.stock.retail)],
    ['Tempo médio / Parados > meta', `${summary.stock.averageDays} dias · ${summary.stock.stale} acima de ${summary.goals?.staleDays || 60}d`],
    ['Contatos recebidos / Ganhos', `${num(summary.leads.received)} recebidos · ${num(summary.leads.ganho)} ganhos (${pct(summary.leads.conversion)})`],
    ['SLA vencido / Aguardando 1ª resposta', `${num(summary.alerts.sla)} vencido(s) · ${num(summary.leads.awaiting.length)} aguardando`]
  ];
  ctx.drawKeyValueGrid(kpiPairs);

  // Gráfico vetorial + tabela numérica da Evolução de Vendas
  ctx.sectionHeading('Evolução de Vendas');
  const buckets = Array.isArray(summary.buckets) ? summary.buckets : [];
  const metricKey = showMargin && chartMetric === 'margem' ? 'margin' : chartMetric === 'receita' ? 'revenue' : 'count';
  const peak = Math.max(1, ...buckets.map(b => Number(b[metricKey]) || 0));

  if (buckets.length) {
    ctx.ensureSpace(44);
    const chartTop = ctx.getY();
    const chartHeight = 28;
    const chartBottom = chartTop + chartHeight;
    const { doc, margin, contentWidth, accentRgb } = ctx;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(margin, chartBottom, margin + contentWidth, chartBottom);

    const slotW = contentWidth / buckets.length;
    const barW = Math.min(14, slotW * 0.58);
    buckets.forEach((bucket, index) => {
      const val = Number(bucket[metricKey]) || 0;
      const barH = val > 0 ? Math.max(2, (val / peak) * (chartHeight - 6)) : 0;
      const bx = margin + index * slotW + (slotW - barW) / 2;
      if (barH > 0) {
        doc.setFillColor(...accentRgb);
        doc.rect(bx, chartBottom - barH, barW, barH, 'F');
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(30, 41, 59);
      const valLabel = metricKey === 'count' ? String(val) : (val ? brl(val) : '0');
      doc.text(pdfText(valLabel), bx + barW / 2, chartBottom - barH - 1.5, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text(pdfText(bucket.label), bx + barW / 2, chartBottom + 4, { align: 'center' });
    });
    ctx.setY(chartBottom + 9);
  }

  ctx.drawTable(
    showMargin ? ['Bloco / Período', 'Qtd. Vendas', 'Faturamento', 'Margem'] : ['Bloco / Período', 'Qtd. Vendas', 'Faturamento'],
    buckets.map(b => (showMargin
      ? [b.label, String(b.count), brl(b.revenue), brl(b.margin)]
      : [b.label, String(b.count), brl(b.revenue)])),
    {
      colWidths: showMargin ? [52, 30, 50, 50] : [72, 40, 70],
      rightAlignCols: showMargin ? [1, 2, 3] : [1, 2]
    }
  );

  ctx.sectionHeading('Vendas do Período');
  ctx.drawTable(
    showMargin ? ['Data', 'Veículo', 'Vendedor', 'Tipo', 'Valor vendido', 'Margem'] : ['Data', 'Veículo', 'Vendedor', 'Tipo', 'Valor vendido'],
    (summary.sales.current || []).map(sale => {
      const base = [
        storeDateBr(sale.soldAt),
        sale.model,
        sale.seller || 'Não informado',
        sale.consigned ? 'Consignado' : (sale.ownershipType === 'parceiro' ? 'Parceiro' : 'Próprio'),
        brl(sale.value)
      ];
      return showMargin ? [...base, sale.margin === null ? '-' : brl(sale.margin)] : base;
    }),
    {
      colWidths: showMargin ? [24, 58, 34, 24, 24, 18] : [26, 68, 36, 24, 28],
      rightAlignCols: showMargin ? [4, 5] : [4]
    }
  );

  ctx.sectionHeading('Aging do Estoque e Funil de Contatos');
  const agingRows = (summary.stock.aging || []).map(item => [`Faixa ${item.label} dias`, `${item.count} veículo(s)`]);
  ctx.drawTable(['Faixa de Aging no Pátio', 'Quantidade'], agingRows, { colWidths: [120, 62], rightAlignCols: [1] });
  ctx.drawTable(
    ['Etapa do Funil / Contato', 'Quantidade'],
    [
      ['Novos / Aguardando', String(summary.leads.novo || 0)],
      ['Em atendimento', String(summary.leads.em_atendimento || 0)],
      ['Visita / Test-drive', String(summary.leads.visita || 0)],
      ['Proposta / Negociação', String(summary.leads.proposta || 0)],
      ['Ganhos (Fechados)', String(summary.leads.ganho || 0)],
      ['Perdidos', String(summary.leads.perdido || 0)]
    ],
    { colWidths: [120, 62], rightAlignCols: [1] }
  );

  return ctx.finalize();
}

/** Relatório LGPD do Titular (Art. 18) em PDF diagramado em 5 seções legíveis. */
export function buildLgpdPdfBlob({
  report,
  storeName = 'Loja',
  themeVariant = 'classic',
  actorName = 'Proprietário',
  protocol = '',
  showConsignments = false
} = {}) {
  if (!report || typeof report !== 'object') throw new Error('Dados do titular indisponíveis para gerar PDF.');
  const titular = report.titular || {};
  const proto = protocol || `LGPD-${titular.id || '0'}-${Date.now().toString(36).toUpperCase()}`;

  const ctx = createPdfContext({
    title: 'Relatório de Dados Pessoais do Titular (LGPD)',
    subtitle: `Protocolo: ${proto}`,
    storeName,
    themeVariant,
    footerNote: 'Documento informativo para atendimento ao Art. 18 da LGPD. Recomenda-se revisão jurídica pela loja controladora antes do uso comercial/formal.'
  });

  const orEmpty = value => {
    const clean = String(value ?? '').trim();
    return clean || 'Não informado';
  };
  const maskDoc = doc => {
    const d = String(doc || '').replace(/\D/g, '');
    if (!d) return 'Não informado';
    if (d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
    if (d.length === 14) return `**.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-**`;
    return `${d.slice(0, 2)}***${d.slice(-2)}`;
  };

  ctx.sectionHeading('1. Dados Cadastrais do Titular');
  ctx.drawKeyValueGrid([
    ['Nome completo', orEmpty(titular.nome || titular.name)],
    ['CPF / CNPJ (mascarado)', maskDoc(titular.cpf_completo || titular.cpf_masked || titular.cpf)],
    ['Telefone / WhatsApp', orEmpty(titular.telefone || titular.phone)],
    ['E-mail', orEmpty(titular.email)],
    ['Endereço cadastrado', orEmpty(titular.endereco || titular.address)],
    ['Data de cadastro', titular.cadastrado_em ? storeDateTimeBr(titular.cadastrado_em) : 'Não informado'],
    ['Responsável pela emissão', orEmpty(actorName)],
    ['Situação do titular', report.anonimizado ? 'Anonimizado' : 'Ativo no cadastro']
  ]);

  const contacts = Array.isArray(report.contatos_comerciais) ? report.contatos_comerciais : [];
  ctx.sectionHeading('2. Contatos, Leads e Atendimentos');
  ctx.drawTable(
    ['Data / Hora', 'Canal / Origem', 'Situação', 'Resumo do Contato'],
    contacts.map(c => [
      c.created_at ? storeDateTimeBr(c.created_at) : 'Não informado',
      orEmpty(c.source),
      orEmpty(c.status),
      orEmpty(c.message || c.vehicle_title || c.name)
    ]),
    { colWidths: [36, 38, 30, 78] }
  );

  const vehiclesList = Array.isArray(report.veiculos_vinculados) ? report.veiculos_vinculados : [];
  const consignmentsList = showConsignments && Array.isArray(report.consignacoes_vinculadas) ? report.consignacoes_vinculadas : [];
  ctx.sectionHeading(showConsignments ? '3. Veículos, Reservas, Compras e Consignações' : '3. Veículos de Interesse, Reservas e Compras');
  const combinedVehicleRows = [
    ...vehiclesList.map(v => ['Veículo / Operação', orEmpty(v.title || v.nome), orEmpty(v.plate), orEmpty(v.status)]),
    ...consignmentsList.map(c => ['Consignação', orEmpty(c.vehicle_title), orEmpty(c.contract_code), orEmpty(c.status)])
  ];
  ctx.drawTable(
    ['Vínculo', 'Veículo', 'Referência / Placa', 'Status'],
    combinedVehicleRows,
    { colWidths: [38, 66, 42, 36] }
  );

  const contractsList = Array.isArray(report.contratos_vinculados) ? report.contratos_vinculados : [];
  ctx.sectionHeading('4. Contratos e Termos Registrados');
  ctx.drawTable(
    ['Código', 'Tipo de Documento', 'Status', 'Data de Emissão'],
    contractsList.map(item => [
      orEmpty(item.code),
      orEmpty(item.type),
      orEmpty(item.status),
      item.created_at ? storeDateTimeBr(item.created_at) : 'Não informado'
    ]),
    { colWidths: [38, 62, 36, 46] }
  );

  const auditList = Array.isArray(report.trilha_auditoria) ? report.trilha_auditoria : [];
  ctx.sectionHeading('5. Consentimento e Trilha de Auditoria');
  ctx.drawKeyValueGrid([
    ['Base e observação do controlador', orEmpty(report.observacao)],
    ['Conta na vitrine digital', report.conta_no_site ? `${orEmpty(report.conta_no_site.email)} (${orEmpty(report.conta_no_site.name)})` : 'Nenhum registro']
  ]);
  ctx.drawTable(
    ['Data / Hora (BRT)', 'Ação Registrada', 'Origem', 'Responsável'],
    auditList.map(item => [
      item.created_at ? storeDateTimeBr(item.created_at) : 'Não informado',
      orEmpty(item.action_label || item.action),
      orEmpty(item.entity_label || item.entity),
      orEmpty(item.user_name || 'Sistema')
    ]),
    { colWidths: [38, 66, 38, 40] }
  );

  return ctx.finalize();
}

/** Proposta da Avaliação FIPE em PDF para o Cliente (whitelist restrita; zero dados internos). */
export function buildFipeProposalPdfBlob({ proposal, storeName = 'Loja', themeVariant = 'classic' } = {}) {
  const safeProposal = assertClientSafe(proposal);
  const ctx = createPdfContext({
    title: safeProposal.title || 'Proposta de avaliação de veículo',
    subtitle: safeProposal.modeLabel || 'Apresentação ao Cliente',
    storeName: safeProposal.storeName || storeName,
    themeVariant,
    footerNote: `Emitida em ${storeDateBr(safeProposal.issuedAt)} · válida por ${safeProposal.validityDays} dias (até ${storeDateBr(safeProposal.expiresAt)}). ${safeProposal.condition}`
  });

  ctx.sectionHeading('Identificação do Veículo');
  ctx.drawKeyValueGrid([
    ['Veículo', safeProposal.vehicle?.description || 'Não informado'],
    ['Ano fab. / modelo', safeProposal.vehicle?.years || 'Não informado'],
    ['Quilometragem', safeProposal.vehicle?.km || 'Não informado'],
    ['Placa', safeProposal.vehicle?.plate || 'Não informada'],
    ['Referência FIPE', `${formatBrl(safeProposal.fipe?.value)}${safeProposal.fipe?.month ? ` (${safeProposal.fipe.month})` : ''}`],
    ['Condição de pagamento', safeProposal.paymentCondition || 'A combinar na loja']
  ]);

  if (safeProposal.installmentSummary || safeProposal.tradeInSummary) {
    ctx.sectionHeading('Condições Comerciais e Troca');
    ctx.drawKeyValueGrid([
      ...(safeProposal.installmentSummary ? [['Resumo de entrada / parcelas', safeProposal.installmentSummary]] : []),
      ...(safeProposal.tradeInSummary ? [['Veículo na troca', safeProposal.tradeInSummary]] : [])
    ]);
  }

  if (Array.isArray(safeProposal.deductions) && safeProposal.deductions.length) {
    ctx.sectionHeading('Deduções Informadas');
    ctx.drawTable(
      ['Item', 'Valor'],
      safeProposal.deductions.map(item => [item.label, formatBrl(item.value)]),
      { colWidths: [130, 52], rightAlignCols: [1] }
    );
  }

  ctx.sectionHeading('Proposta Final');
  ctx.drawKeyValueGrid([
    ['Valor líquido proposto', formatBrl(safeProposal.netProposal)],
    ['Validade da proposta', `${safeProposal.validityDays} dias (até ${storeDateBr(safeProposal.expiresAt)})`],
    ...(safeProposal.approvedNotes ? [['Observações comerciais', safeProposal.approvedNotes]] : [])
  ]);

  return ctx.finalize();
}

/** Extrato individual de comissionamento em PDF A4 (substitui window.print() do navegador). */
export function buildCommissionExtractPdfBlob({
  seller,
  periodLabel = 'Período',
  storeName = 'Loja',
  themeVariant = 'classic',
  salesRows = [],
  summary = {}
} = {}) {
  if (!seller) throw new Error('Dados do vendedor indisponíveis para gerar extrato.');
  const brl = value => (value === null || value === undefined ? '-' : Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
  const ctx = createPdfContext({
    title: `Extrato de Comissionamento — ${seller.name || 'Consultor'}`,
    subtitle: `Período: ${periodLabel}`,
    storeName,
    themeVariant,
    footerNote: 'Extrato gerencial gerado pelo painel administrativo. Valores sujeitos à conferência contábil e regras vigentes da loja.'
  });

  ctx.sectionHeading('Resumo do Período');
  ctx.drawKeyValueGrid([
    ['Consultor / Vendedor', seller.name || 'Não informado'],
    ['Unidades vendidas', `${Number(seller.sales?.length || 0)}`],
    ['Comissão base', brl(summary.commissionBase ?? seller.commissionBase)],
    ['DSR estimado', brl(summary.dsr ?? seller.dsr)],
    ['Total bruto do extrato', brl(summary.totalGross ?? seller.totalGross)]
  ]);

  ctx.sectionHeading('Vendas e Apuração');
  ctx.drawTable(
    ['Data', 'Veículo', 'Origem', 'Venda', 'Margem', 'Comissão', 'F&I', 'Situação'],
    (salesRows || []).map(row => [
      orEmpty(row.date),
      orEmpty(row.vehicle),
      orEmpty(row.origin),
      brl(row.salePrice),
      brl(row.margin),
      brl(row.commissionAmount),
      brl(row.fiBonus),
      orEmpty(row.statusLabel)
    ]),
    { colWidths: [20, 44, 20, 24, 24, 22, 16, 12], rightAlignCols: [3, 4, 5, 6] }
  );

  return ctx.finalize();
}

/** Relatório de Métricas do Site em PDF A4 (substitui exportação em HTML). */
export function buildAnalyticsPdfBlob({
  summary,
  rows = [],
  periodLabel = 'Período',
  channelLabels = {},
  storeName = 'Loja',
  themeVariant = 'classic'
} = {}) {
  if (!summary) throw new Error('Resumo de métricas indisponível para gerar PDF.');
  const num = value => Number(value || 0).toLocaleString('pt-BR');
  const pct = value => (value === null || value === undefined || !Number.isFinite(Number(value))
    ? '-'
    : `${Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
  const ctx = createPdfContext({
    title: `Relatório de Métricas da Vitrine (${periodLabel})`,
    subtitle: 'Tráfego, conversão e desempenho por anúncio',
    storeName,
    themeVariant,
    footerNote: 'Indicadores consolidados de eventos registrados na vitrine da loja.'
  });

  ctx.sectionHeading('Indicadores Gerais');
  ctx.drawKeyValueGrid([
    ['Páginas acessadas', num(summary.kpis?.pageViews?.total)],
    ['Anúncios abertos', num(summary.kpis?.vehicleViews?.total)],
    ['Cliques em WhatsApp', num(summary.kpis?.whatsapp?.total)],
    ['Intenções de contato', num(summary.kpis?.intentions?.total)],
    ['Conversão geral', pct(summary.kpis?.conversion?.value)]
  ]);

  ctx.sectionHeading('Desempenho por Veículo');
  ctx.drawTable(
    ['Veículo', 'Views', 'Únicas', 'WhatsApp', 'Conversão', 'Origem', 'Diagnóstico'],
    (rows || []).slice(0, 60).map(item => [
      orEmpty(item.title),
      num(item.views),
      num(item.uniqueViews),
      num(item.whatsapp),
      pct(item.conversion),
      orEmpty(item.topChannel ? channelLabels[item.topChannel] || item.topChannel : '-'),
      orEmpty(item.diagnosis?.label || '-')
    ]),
    { colWidths: [54, 16, 16, 20, 20, 24, 32], rightAlignCols: [1, 2, 3, 4] }
  );

  return ctx.finalize();
}
