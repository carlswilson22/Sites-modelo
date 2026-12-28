/**
 * Gerador do Contrato de Consignação Mercantil de Veículo (Contrato Estimatório)
 * formatado para impressão limpa e gravação em PDF nativo (@media print).
 * Todos os campos interpolados são escapados contra XSS antes da renderização.
 */
import { formatDateBR, escapeContractHtml, CONTRACT_LEGAL_DISCLAIMER } from './contractRules.js';
import { storeIsoDate } from './exportNaming.js';

const money = (value) => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const RENEWAL_LABELS = {
  termo_aditivo: 'Somente mediante assinatura de Termo Aditivo entre as partes',
  automatica_30d: 'Renovação automática por períodos sucessivos de 30 (trinta) dias, salvo oposição prévia por escrito',
  sem_renovacao: 'Sem renovação automática após o vencimento'
};

const PAYMENT_METHOD_LABELS = {
  avista: 'À vista (PIX/TED/dinheiro)',
  financiamento: 'Financiamento bancário',
  consorcio: 'Carta de crédito / Consórcio',
  troca: 'Veículo usado na troca'
};

const TRADE_RULE_LABELS = {
  repasse_integral_dinheiro_loja: 'Repasse integral em moeda corrente (dinheiro/PIX/TED) pela CONSIGNATÁRIA após avaliação e absorção do veículo dado na troca',
  condicionado_aprovacao_consignante: 'Condicionado à aprovação formal e expressa do CONSIGNANTE sobre o valor atribuído ao veículo da troca'
};

const DISCOUNT_AUTH_LABELS = {
  pre_approved_floor: 'Descontos pré-autorizados pela loja até o Piso Mínimo de Negociação estipulado neste instrumento',
  formal_owner_consent: 'Qualquer redução sobre o Preço Anunciado depende de aceite prévio e formal do CONSIGNANTE'
};

const PREP_RULE_LABELS = {
  on_sale_only: 'Abatida do repasse exclusivamente se o veículo for vendido (isenta em caso de devolução no prazo)',
  early_unmotivated_withdrawal: 'Cobrada apenas em caso de retirada antecipada imotivada solicitada pelo CONSIGNANTE antes do término da vigência'
};

const END_OPTION_LABELS = {
  devolucao_vistoria: 'Devolução do veículo ao CONSIGNANTE mediante vistoria técnica de saída e assinatura de termo de entrega',
  proposta_compra_direta: 'Possibilidade de oferta de compra direta pela CONSIGNATÁRIA ou prorrogação por escrito'
};

function formatConsignorAddress(c) {
  const parts = [
    [c.address_street, c.address_number].filter(Boolean).join(', '),
    c.address_complement,
    c.address_neighborhood,
    [c.address_city, c.address_state].filter(Boolean).join('/'),
    c.address_zip ? `CEP ${c.address_zip}` : ''
  ].filter(Boolean);
  return parts.join(' — ');
}

function buildChecklistRows(v) {
  const items = [
    ['Chave reserva', v.has_spare_key ? 'Entregue' : 'Não entregue'],
    ['Manual do proprietário', v.has_manual ? 'Entregue' : 'Não entregue'],
    ['Estepe, macaco e chave de roda', v.has_spare_tire_jack ? 'Entregue / Conferido' : 'Não entregue / Ressalva'],
    ['Laudo cautelar aprovado', v.has_inspection_report ? 'Apresentado e aprovado' : 'Não apresentado']
  ];
  return items
    .map(([label, status]) => `<tr><td><strong>${escapeContractHtml(label)}</strong></td><td>${escapeContractHtml(status)}</td></tr>`)
    .join('');
}

export function generateConsignmentContractHtml({
  code = 'CSG-PREVIEW',
  issuedAt = storeIsoDate(),
  store = {},
  contract = {},
  settlement = null
}) {
  const e = escapeContractHtml;
  const c = contract;
  const blank = '[a preencher]';

  const storeName = e(store.legal_name || store.name || store.trade_name || blank);
  const storeCnpj = e(store.cnpj || blank);
  const storeAddress = e(store.address || [store.city, store.state].filter(Boolean).join('/') || blank);
  const storeRep = e(store.responsible_name || blank);

  const isPj = c.person_type === 'pj';
  const consignorAddress = e(formatConsignorAddress(c) || blank);
  const paymentMethodsText = Array.isArray(c.accepted_payment_methods) && c.accepted_payment_methods.length
    ? c.accepted_payment_methods.map(item => PAYMENT_METHOD_LABELS[item] || item).join('; ')
    : blank;

  const remunerationClause = c.remuneration_type === 'valor_liquido'
    ? `Valor Líquido Fixo Garantido ao CONSIGNANTE (Modalidade Overprice): <strong>${e(money(c.remuneration_value))}</strong>. Eventual valor excedente obtido na venda efetiva acima do montante líquido estipulado pertencerá integralmente à CONSIGNATÁRIA a título de remuneração pela intermediação.`
    : `Percentual de Comissão da CONSIGNATÁRIA: <strong>${e(String(c.remuneration_value))}%</strong> sobre o valor efetivo da venda${Number(c.min_remuneration) > 0 ? `, respeitada a remuneração mínima garantida de <strong>${e(money(c.min_remuneration))}</strong>` : ''}.`;

  const encumbranceText = c.encumbrance_status === 'alienado'
    ? `Veículo com alienação fiduciária / gravame junto à instituição <strong>${e(c.encumbrance_bank || blank)}</strong>, com saldo estimado para quitação de <strong>${e(money(c.encumbrance_balance || 0))}</strong>, cuja liquidação e baixa do gravame são condições para transferência ao comprador.`
    : 'Veículo livre e desembaraçado de ônus, gravames fiduciários, penhoras ou restrições judiciais/administrativas.';

  const tradeClause = (c.accepted_payment_methods || []).includes('troca')
    ? `<li><strong>Liquidação quando houver veículo na troca:</strong> ${e(TRADE_RULE_LABELS[c.trade_settlement_rule] || c.trade_settlement_rule || blank)}.</li>`
    : '';

  const estimatedComm = settlement ? money(settlement.storeCommission) : '-';
  const estimatedNet = settlement ? money(settlement.ownerNetPayout) : '-';
  const cityUf = e([c.address_city, c.address_state].filter(Boolean).join('/') || [store.city, store.state].filter(Boolean).join('/') || 'Comarca da Loja');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>Contrato de Consignação Mercantil - ${e(code)}</title>
  <style>
    @page { size: A4 portrait; margin: 16mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Georgia', 'Times New Roman', serif; line-height: 1.48; color: #111827; margin: 0; padding: 24px; font-size: 10.5pt; background: #fff; }
    .doc { max-width: 820px; margin: 0 auto; }
    .header { text-align: center; border-bottom: 2px solid #1e293b; padding-bottom: 10px; margin-bottom: 16px; }
    .header h1 { font-size: 14.5pt; margin: 0; text-transform: uppercase; letter-spacing: 0.4px; }
    .header .subtitle { font-size: 10pt; color: #475569; margin-top: 3px; }
    .header .code { font-size: 10pt; font-weight: bold; color: #0f172a; margin-top: 4px; }
    .legal-alert { background: #fffbeb; border: 1px solid #d97706; color: #78350f; padding: 8px 12px; font-size: 8.8pt; margin-bottom: 14px; border-radius: 4px; }
    .section { margin-bottom: 14px; page-break-inside: avoid; }
    .section h2 { font-size: 10.5pt; text-transform: uppercase; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; margin: 0 0 8px; color: #0f172a; }
    p, li { margin: 0 0 6px; text-align: justify; }
    ul { margin: 4px 0 6px 18px; padding: 0; }
    table { width: 100%; border-collapse: collapse; margin: 6px 0 8px; font-size: 9.8pt; }
    td, th { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f8fafc; font-weight: bold; }
    .notes-box { background: #f8fafc; border: 1px solid #cbd5e1; padding: 8px 10px; border-radius: 4px; font-size: 9.8pt; }
    .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 26px 24px; margin-top: 26px; page-break-inside: avoid; }
    .sig-box { border-top: 1px solid #334155; padding-top: 6px; text-align: center; font-size: 9.3pt; }
    .footer-meta { margin-top: 18px; font-size: 8.5pt; color: #475569; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 8px; }
    @media print {
      body { padding: 0; }
      .legal-alert { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <main class="doc">
    <header class="header">
      <h1>Contrato de Consignação Mercantil de Veículo</h1>
      <div class="subtitle">Contrato Estimatório — Código Civil Brasileiro (Arts. 534 a 537)</div>
      <div class="code">Registro nº ${e(code)} · Emitido em ${e(formatDateBR(issuedAt))}</div>
    </header>

    <div class="legal-alert">
      <strong>Aviso de Revisão Jurídica:</strong> ${e(CONTRACT_LEGAL_DISCLAIMER)}
    </div>

    <section class="section">
      <h2>1. Qualificação das Partes Contratantes</h2>
      <table>
        <tr>
          <th style="width: 50%">CONSIGNANTE (${isPj ? 'Pessoa Jurídica' : 'Pessoa Física / Proprietário'})</th>
          <th style="width: 50%">CONSIGNATÁRIA (Loja Intermediadora)</th>
        </tr>
        <tr>
          <td>
            <strong>${isPj ? 'Razão Social' : 'Nome Completo'}:</strong> ${e(c.owner_name)}<br>
            <strong>${isPj ? 'CNPJ' : 'CPF'}:</strong> ${e(c.owner_document)}<br>
            ${isPj
              ? `<strong>Representante Legal:</strong> ${e(c.legal_rep_name)} (CPF ${e(c.legal_rep_cpf)})<br>`
              : `<strong>RG / Órgão Emissor:</strong> ${e(c.owner_rg)} — ${e(c.owner_rg_issuer)}<br>`}
            <strong>Telefone / WhatsApp:</strong> ${e(c.owner_phone)}<br>
            <strong>E-mail:</strong> ${e(c.owner_email)}<br>
            <strong>Endereço:</strong> ${consignorAddress}
          </td>
          <td>
            <strong>Razão Social:</strong> ${storeName}<br>
            <strong>CNPJ:</strong> ${storeCnpj}<br>
            <strong>Responsável Legal:</strong> ${storeRep}<br>
            <strong>Endereço da Sede:</strong> ${storeAddress}
          </td>
        </tr>
      </table>
    </section>

    <section class="section">
      <h2>2. Identificação do Veículo e Vistoria de Entrega</h2>
      <table>
        <tr><td><strong>Marca / Modelo:</strong> ${e(c.vehicle_brand_model)}</td><td><strong>Ano Fab./Mod.:</strong> ${e(c.vehicle_year)}</td></tr>
        <tr><td><strong>Placa:</strong> ${e(c.vehicle_plate)}</td><td><strong>Cor:</strong> ${e(c.vehicle_color)}</td></tr>
        <tr><td><strong>RENAVAM:</strong> ${e(c.vehicle_renavam)}</td><td><strong>Chassi (VIN):</strong> ${e(c.vehicle_chassis)}</td></tr>
        <tr><td><strong>Quilometragem na Entrega:</strong> ${Number(c.vehicle_km || 0).toLocaleString('pt-BR')} km</td><td><strong>Prazo de Vigência:</strong> ${e(formatDateBR(c.contract_start))} a ${e(formatDateBR(c.contract_end))}</td></tr>
        <tr><td colspan="2"><strong>Regime de Renovação:</strong> ${e(RENEWAL_LABELS[c.renewal_mode] || c.renewal_mode)}</td></tr>
      </table>
      <table>
        <thead><tr><th colspan="2">Termo Rápido de Vistoria de Entrega</th></tr></thead>
        <tbody>${buildChecklistRows(c)}</tbody>
      </table>
      ${c.inspection_notes ? `<div class="notes-box"><strong>Observações do Estado de Conservação e Avarias Pré-existentes:</strong> ${e(c.inspection_notes)}</div>` : ''}
    </section>

    <section class="section">
      <h2>3. Condições Comerciais, Remuneração, Taxas e Repasse</h2>
      <ul>
        <li><strong>Preço de Venda Anunciado:</strong> ${e(money(c.advertised_price))} | <strong>Piso Mínimo de Negociação:</strong> ${e(money(c.min_sale_price))}.</li>
        <li><strong>Autorização de Descontos:</strong> ${e(DISCOUNT_AUTH_LABELS[c.discount_auth_rule] || blank)}.</li>
        <li><strong>Formas de Pagamento Autorizadas:</strong> ${e(paymentMethodsText)}.</li>
        ${tradeClause}
        <li><strong>Remuneração Acordada:</strong> ${remunerationClause}</li>
        <li><strong>Projeção na Venda pelo Preço Anunciado:</strong> Comissão estimada da loja de <strong>${e(estimatedComm)}</strong> e repasse líquido projetado ao CONSIGNANTE de <strong>${e(estimatedNet)}</strong> (considerando diária de guarda zerada durante o período ativo de exposição).</li>
        <li><strong>Diária de Guarda e Carência:</strong> R$ ${Number(c.daily_storage_fee || 0).toFixed(2).replace('.', ',')}/dia. <strong>Não há cobrança de diária durante o período ativo de exposição nem durante o prazo de carência de ${Number(c.storage_grace_days ?? 5)} dia(s) corrido(s)</strong> após o vencimento ou após notificação formal para retirada. A diária incidirá exclusivamente a partir do término da carência sem retirada do bem.</li>
        <li><strong>Taxa de Preparação / Higienização:</strong> ${e(money(c.preparation_fee))} (${e(c.preparation_scope || 'Serviços de preparação comercial')}) — regra aplicada: <strong>${e(PREP_RULE_LABELS[c.preparation_charge_rule] || blank)}</strong>.</li>
        <li><strong>Prazo, Marco Inicial e Forma de Repasse:</strong> O repasse ao CONSIGNANTE será efetuado em até <strong>${Number(c.payout_deadline_days ?? 5)} dia(s) útil(is)</strong>, <strong>${e(c.payout_trigger_milestone)}</strong>. <strong>É expressamente vedado à CONSIGNATÁRIA parcelar unilateralmente o repasse devido ao CONSIGNANTE</strong>, devendo a liquidação ocorrer à vista, salvo acordo formal por escrito em sentido contrário. Em caso de mora no repasse, incidirá multa de <strong>${Number(c.payout_late_penalty_pct ?? 2).toFixed(2).replace('.', ',')}%</strong> acrescida de juros de mora de <strong>${Number(c.payout_late_interest_pct ?? 1).toFixed(2).replace('.', ',')}% ao mês pro rata die</strong>.</li>
      </ul>
      <table>
        <thead><tr><th colspan="2">Dados Bancários Vinculados para Repasse (Titularidade Validada)</th></tr></thead>
        <tbody>
          <tr><td><strong>Banco / Agência:</strong> ${e(c.bank_name)} · Ag. ${e(c.bank_branch)}</td><td><strong>Conta:</strong> ${e(c.bank_account)} (${c.bank_account_type === 'poupanca' ? 'Poupança' : 'Corrente'})</td></tr>
          <tr><td><strong>CPF/CNPJ do Titular:</strong> ${e(c.bank_holder_document)} (idêntico ao Consignante)</td><td><strong>Chave PIX:</strong> ${e(c.pix_key || 'Não informada')}</td></tr>
        </tbody>
      </table>
    </section>

    <section class="section">
      <h2>4. Situação Jurídica, Débitos, Custódia e Documentação (Detran)</h2>
      <ul>
        <li><strong>Propriedade e Evicção:</strong> O CONSIGNANTE declara sob as penas da lei ser o legítimo proprietário do veículo, respondendo pela evicção de direito, autenticidade documental e origem lícita do bem.</li>
        <li><strong>Gravame / Situação Financeira:</strong> ${encumbranceText}</li>
        <li><strong>Regra de Débitos (IPVA, Multas e Licenciamento):</strong> Débitos cujo fato gerador seja anterior à efetiva data da venda são de integral responsabilidade do CONSIGNANTE, autorizada a retenção e quitação direta no ato do repasse para liberação do CRLV-e/transferência; débitos posteriores cabem à loja ou ao comprador.</li>
        <li><strong>Custódia, Seguro e Multas no Pátio:</strong> ${e(c.custody_insurance_coverage)}. <strong>Test-drive:</strong> ${e(c.test_drive_rule)}. A CONSIGNATÁRIA assume integral responsabilidade civil e administrativa por eventuais infrações de trânsito, avarias ou multas ocorridas enquanto o veículo estiver sob sua guarda ou condução.</li>
        <li><strong>Documentação e Comunicação Detran:</strong> O CONSIGNANTE compromete-se a disponibilizar CRV/CRLV-e atualizado e assinar a ATPV-e ou outorgar procuração específica no ato da venda concretizada, observando-se o prazo de <strong>${Number(c.detran_notice_days ?? 30)} dias</strong> para comunicação de venda ao Detran conforme legislação vigente.</li>
      </ul>
    </section>

    <section class="section">
      <h2>5. Cláusulas Legais (Arts. 535 a 537 do CC), Encerramento, Mídia e LGPD</h2>
      <ul>
        <li><strong>Responsabilidade pela Guarda (Art. 535 do Código Civil):</strong> A CONSIGNATÁRIA assume obrigação de guarda, conservação e vigilância do veículo consignado desde o termo de entrega até a venda ou efetiva devolução, respondendo pela perda, deterioração ou danos ocorridos sob sua custódia.</li>
        <li><strong>Impenhorabilidade (Art. 536 do Código Civil):</strong> O veículo entregue em consignação não integra o patrimônio da CONSIGNATÁRIA e não pode ser objeto de penhora, arresto ou sequestro por dívidas desta ou de seus sócios enquanto não pago integralmente o preço ao CONSIGNANTE.</li>
        <li><strong>Exclusividade e Devolução (Art. 537 do Código Civil):</strong> Durante a vigência contratual e com o veículo sob guarda da CONSIGNATÁRIA, o CONSIGNANTE não poderá alienar nem dispor do bem diretamente a terceiros sem prévia notificação de retirada com antecedência mínima de <strong>${Number(c.early_withdrawal_notice_hours ?? 72)} horas</strong>, eventual reembolso de despesas comprovadas aplicáveis e assinatura de termo de devolução.</li>
        <li><strong>Encerramento da Vigência:</strong> ${e(END_OPTION_LABELS[c.end_of_term_option] || blank)}.</li>
        <li><strong>Autorização de Mídia e Proteção de Dados (LGPD):</strong> O CONSIGNANTE autoriza a CONSIGNATÁRIA a fotografar, filmar e divulgar o veículo (com proteção da placa quando aplicável) em portal próprio, redes sociais e classificados automotivos exclusivamente durante a consignação, bem como consente com o tratamento de seus documentos e dados bancários nos termos da Lei nº 13.709/2018 (LGPD) estritamente para execução contratual, prestação de contas e obrigações fiscais.</li>
        <li><strong>Foro de Eleição:</strong> As partes elegem o foro da comarca de <strong>${cityUf}</strong> para dirimir eventuais litígios decorrentes deste contrato, com renúncia a qualquer outro, ressalvadas hipóteses legais obrigatórias.</li>
      </ul>
    </section>

    <p style="margin-top: 12px;">E, por estarem justas e contratadas, as partes assinam o presente instrumento em 2 (duas) vias de igual teor na presença das testemunhas abaixo, em ${cityUf}, ${e(formatDateBR(issuedAt))}.</p>

    <section class="signatures">
      <div class="sig-box">
        <strong>CONSIGNANTE</strong><br>
        ${e(c.owner_name)}<br>
        ${isPj ? `CNPJ: ${e(c.owner_document)} · Rep.: ${e(c.legal_rep_name)}` : `CPF: ${e(c.owner_document)}`}
      </div>
      <div class="sig-box">
        <strong>CONSIGNATÁRIA</strong><br>
        ${storeName}<br>
        CNPJ: ${storeCnpj}
      </div>
      <div class="sig-box">
        <strong>1ª TESTEMUNHA</strong><br>
        ${e(c.witness1_name || 'Nome: ________________________________')}<br>
        CPF: ${e(c.witness1_cpf || '__________________________')}
      </div>
      <div class="sig-box">
        <strong>2ª TESTEMUNHA</strong><br>
        ${e(c.witness2_name || 'Nome: ________________________________')}<br>
        CPF: ${e(c.witness2_cpf || '__________________________')}
      </div>
    </section>

    <footer class="footer-meta">
      Documento gerado pelo painel administrativo em ${e(formatDateBR(issuedAt))} · Registro ${e(code)}
    </footer>
  </main>
</body>
</html>`;
}
