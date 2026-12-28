/**
 * server/src/database/seed.js
 * Carga de dados de demonstração 100% FICTÍCIOS para testes e modo de exibição.
 * Nunca utiliza nomes, documentos ou contatos reais.
 */
import { backfillSlugs } from '../services/slug.js';
import { storeIsoDate } from '../../../packages/merchant-core/src/utils/exportNaming.js';
import { getDb } from './db.js';
import { hashPassword, encryptSensitive } from '../security/crypto.js';
import {
  DEFAULT_TRANSFER_DEADLINE_DAYS,
  DEFAULT_WARRANTY_DAYS,
  buildStructuredContractModel
} from '../services/contractGenerator.js';

export async function runSeed(tier = 1) {
  const db = getDb();

  // Verifica se já existem usuários para não duplicar seed
  const existingUsers = db.prepare('SELECT COUNT(*) as count FROM users').get();
  if (existingUsers.count > 0) {
    return { message: 'Banco já contém registros. Seed ignorado.' };
  }

  // 1. Usuários Fictícios com Perfis Distintos (RBAC)
  const defaultPassword = await hashPassword('Admin@123456');
  const insertUser = db.prepare(`
    INSERT INTO users (name, email, password_hash, role, tier, active)
    VALUES (?, ?, ?, ?, ?, 1)
  `);

  insertUser.run('Carlos Silva (Proprietário)', 'proprietario@lojaexemplo.com.br', defaultPassword, 'proprietario', tier);
  insertUser.run('Renata Souza (Gerente)', 'gerente@lojaexemplo.com.br', defaultPassword, 'gerente', tier);
  insertUser.run('Lucas Lima (Atendente)', 'atendente@lojaexemplo.com.br', defaultPassword, 'atendente', tier);

  // 2. Veículos Fictícios de Demonstração
  const isoDaysAgo = (days) => storeIsoDate(new Date(Date.now() - days * 86400000));
  const insertVehicle = db.prepare(`
    INSERT INTO vehicles (title, version, category, year, km, transmission, fuel, color, doors, engine, power, price, status, lifecycle_status, ownership_type, is_published, days_in_stock, entry_date, notes, fipe_reference_price, fipe_code)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Carro 1: Estoque próprio, ativo
  const c1 = insertVehicle.run(
    'Sedan Urbano Confort', '1.0 Flex Manual', 'sedan', '2022/2023', 28500,
    'Manual', 'Flex', 'Prata Sirius', 4, '1.0 3 cil.', '82 cv', 68900,
    'disponivel', 'disponivel', 'proprio', 1, 14, isoDaysAgo(14), 'Veículo de único dono, revisões em concessionária.', 69500, '001234-5'
  );

  // Carro 2: SUV Premium, estoque há 68 dias (alerta de parado > 60d)
  const c2 = insertVehicle.run(
    'Aventureiro Cross Pro', '1.6 16V Automático', 'suv', '2021/2022', 49200,
    'Automático', 'Flex', 'Cinza Chumbo', 4, '1.6 16V', '118 cv', 89900,
    'disponivel', 'disponivel', 'proprio', 1, 68, isoDaysAgo(68), 'Requer revisão de preço sugerida pelo sistema de giro.', 91200, '002345-6'
  );

  // Carro 3: Hatch Econômico, Consignado (Nível 3)
  const c3 = insertVehicle.run(
    'Compacto Smart Plus', '1.0 Turbo AT', 'hatch', '2023/2024', 12300,
    'Automático', 'Flex', 'Branco Polar', 4, '1.0 Turbo', '105 cv', 77500,
    'disponivel', 'disponivel', 'consignado', 1, 8, isoDaysAgo(8), 'Consignação com proprietário particular.', 78000, '003456-7'
  );

  // Carro 4: Vendido no mês (para métricas)
  const c4 = insertVehicle.run(
    'Executivo Sport Line', '2.0 Turbo AWD', 'sedan', '2022/2022', 34000,
    'Automático', 'Gasolina', 'Preto Obsidian', 4, '2.0 Turbo', '211 cv', 145000,
    'vendido', 'vendido', 'proprio', 0, 42, isoDaysAgo(42), 'Venda fechada com financiamento aprovado.', 144500, '004567-8'
  );

  // 3. Fotos: a demonstração não carrega fotos fictícias (as imagens dos protótipos antigos não existem no servidor).
  //    Envie fotos pelo painel ou pela API de mídia.

  // 4. Custos e Gastos Fictícios (Nível 2 e 3)
  const insertCosts = db.prepare(`
    INSERT INTO vehicle_costs (vehicle_id, city_consumption, road_consumption, tank_capacity, avg_maintenance, annual_insurance)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertCosts.run(c1.lastInsertRowid, 12.8, 14.5, 52, 650.00, 2400.00);
  insertCosts.run(c2.lastInsertRowid, 9.4, 11.8, 60, 920.00, 3100.00);

  const insertExpense = db.prepare(`
    INSERT INTO vehicle_expenses (vehicle_id, category, description, amount, expense_date, created_by)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertExpense.run(c1.lastInsertRowid, 'compra', 'Aquisição do veículo em leilão/troca', 58000.00, '2026-10-10', 1);
  insertExpense.run(c1.lastInsertRowid, 'estetica', 'Polimento técnico e higienização interna', 450.00, '2026-10-12', 1);
  insertExpense.run(c1.lastInsertRowid, 'documentacao', 'Transferência e vistoria cautelar', 380.00, '2026-10-14', 1);

  // 5. Contatos (Leads Fictícios)
  const insertLead = db.prepare(`
    INSERT INTO leads (vehicle_id, name, phone, email, source, temperature, status, assigned_to, simulation_data, consent_lgpd)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  insertLead.run(
    c1.lastInsertRowid, 'Roberto Alves (Fictício)', '(11) 98888-0001', 'roberto.ficticio@exemplo.com',
    'site_formulario', 'quente', 'novo', 3,
    JSON.stringify({ entrada: 20000, parcelas: 48, valorParcela: 1420 }),
  );

  insertLead.run(
    c2.lastInsertRowid, 'Mariana Costa (Fictício)', '(11) 97777-0002', 'mariana.ficticia@exemplo.com',
    'site_whatsapp', 'morno', 'em_atendimento', 3, null
  );

  // 6. Cliente Fictício com Criptografia LGPD
  const insertClient = db.prepare(`
    INSERT INTO clients (name, document_type, cpf_encrypted, phone, email, rg_encrypted, address_encrypted, details_encrypted, notes)
    VALUES (?, 'cpf', ?, ?, ?, ?, ?, ?, ?)
  `);
  const demoCpf = '529.982.247-25';
  const demoAddrObj = {
    zip: '71200-030',
    street: 'Rua das Amostras Fictícias',
    number: '100',
    complement: 'Bloco B',
    neighborhood: 'Bairro Modelo',
    city: 'Brasília',
    state: 'DF'
  };
  const cpfEncrypted = encryptSensitive(demoCpf);
  const rgEncrypted = encryptSensitive('1234567');
  const addressEncrypted = encryptSensitive('Rua das Amostras Fictícias, 100 - Bloco B - Bairro Modelo - Brasília/DF - CEP 71200-030');
  const detailsEncrypted = encryptSensitive(JSON.stringify({
    rgIssuer: 'SSP/DF',
    maritalStatus: 'Solteira',
    profession: 'Analista',
    address: demoAddrObj
  }));
  const client1 = insertClient.run(
    'Juliana Mendes (Fictícia)',
    cpfEncrypted,
    '(11) 96666-0003',
    'juliana.ficticia@exemplo.com',
    rgEncrypted,
    addressEncrypted,
    detailsEncrypted,
    'Cliente pré-aprovada para crédito.'
  );

  // 7. Contratos de Demonstração com Snapshot Cifrado (LGPD)
  const storeName = process.env.STORE_NAME || 'Loja Exemplo Multimarcas';
  const demoStoreCnpj = (process.env.STORE_CNPJ && /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(process.env.STORE_CNPJ))
    ? process.env.STORE_CNPJ
    : '12.345.678/0001-95';
  const demoSellerSnapshot = {
    storeName,
    legalName: `${storeName} LTDA (Demonstração)`,
    tradeName: storeName,
    cnpj: demoStoreCnpj,
    responsibleName: 'Carlos Silva (Proprietário)',
    phone: '(61) 99999-0000',
    email: 'contato@lojaexemplo.com.br',
    address: 'SIA Trecho 3, Lote 10 - Guará - Brasília/DF - CEP 71200-030',
    city: 'Brasília',
    state: 'DF'
  };
  const demoBuyerSnapshot = {
    mode: 'existing',
    clientId: Number(client1.lastInsertRowid),
    name: 'Juliana Mendes (Fictícia)',
    documentType: 'cpf',
    cpfCnpj: demoCpf,
    cpfCnpjDigits: '52998224725',
    phone: '(11) 96666-0003',
    email: 'juliana.ficticia@exemplo.com',
    rg: '1234567',
    rgIssuer: 'SSP/DF',
    maritalStatus: 'Solteira',
    profession: 'Analista',
    address: demoAddrObj,
    formattedAddress: 'Rua das Amostras Fictícias, 100 - Bloco B - Bairro Modelo - Brasília/DF - CEP 71200-030'
  };

  const cvInput = {
    documentType: 'compra_venda',
    seller: demoSellerSnapshot,
    buyer: demoBuyerSnapshot,
    vehicle: {
      source: 'stock',
      vehicleId: Number(c4.lastInsertRowid),
      title: 'Executivo Sport Line',
      brand: 'Executivo',
      model: 'Sport Line',
      version: '2.0 Turbo AWD',
      yearFab: 2022,
      yearModel: 2022,
      plate: 'BRA2E19',
      renavam: '00639884962',
      chassis: '9BRB33BE6P1000004',
      color: 'Preto Obsidian',
      fuel: 'Gasolina',
      km: 34000,
      keysCount: 2
    },
    declarations: {
      debitsStatus: 'livre', debitsNote: '',
      encumbranceStatus: 'sem_gravame', encumbranceNote: '',
      historyStatus: 'sem_sinistro', historyNote: '',
      recallStatus: 'sem_recall', recallNote: ''
    },
    inspection: { attachToSale: false, items: [], generalNotes: '' },
    commercial: {
      totalCents: 14500000,
      depositCents: 1500000,
      balanceCents: 13000000,
      depositDate: '2026-11-10',
      balanceDueDate: '2026-11-15',
      paymentMethod: 'financiamento',
      financeInstitution: 'Banco Exemplo S/A',
      tradeInDescription: '',
      paymentNotes: 'Financiamento aprovado + entrada via PIX.',
      transferCostResponsibility: 'comprador',
      transferDeadlineDays: DEFAULT_TRANSFER_DEADLINE_DAYS,
      warrantyMode: 'motor_cambio',
      warrantyDays: DEFAULT_WARRANTY_DAYS,
      warrantyKmLimit: 5000,
      deliveryDate: '2026-11-15',
      deliveryLocation: demoSellerSnapshot.address
    },
    closing: {
      signatureDate: '2026-11-10',
      signaturePlace: 'Brasília/DF',
      jurisdictionForum: 'Brasília/DF',
      witnesses: []
    },
    clauses: {}
  };
  const cvModel = buildStructuredContractModel(cvInput, { code: 'CTR-2026-0001', issuedAt: '2026-11-10T14:00:00Z' });
  const cvSnapshotEnc = encryptSensitive(JSON.stringify({ ...cvInput, model: cvModel }));

  const insertContract = db.prepare(`
    INSERT INTO contracts (
      code, type, vehicle_id, client_id, terms_data, snapshot_encrypted,
      total_cents, deposit_cents, buyer_name, vehicle_title, plate,
      status, created_by, issued_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertContract.run(
    'CTR-2026-0001', 'compra_venda', c4.lastInsertRowid, client1.lastInsertRowid,
    JSON.stringify({
      documentType: 'compra_venda',
      totalCents: 14500000,
      depositCents: 1500000,
      balanceCents: 13000000,
      paymentMethod: 'financiamento',
      transferDeadlineDays: DEFAULT_TRANSFER_DEADLINE_DAYS,
      warrantyMode: 'motor_cambio',
      warrantyDays: DEFAULT_WARRANTY_DAYS,
      observacoes: 'Modelo de referência para homologação interna.'
    }),
    cvSnapshotEnc,
    14500000,
    1500000,
    'Juliana Mendes (Fictícia)',
    'Executivo Sport Line',
    'BRA2E19',
    'assinado',
    1,
    '2026-11-10T14:00:00Z'
  );

  // 8. Consignação de Teste (Nível 3)
  const insertConsignment = db.prepare(`
    INSERT INTO consignments (vehicle_id, contract_code, person_type, owner_name, owner_cpf_encrypted, owner_bank_data_encrypted, advertised_price, min_sale_price, remuneration_type, remuneration_value, service_fee, daily_storage_fee, storage_grace_days, contract_start, contract_end, payout_deadline_days, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertConsignment.run(
    c3.lastInsertRowid, 'CSG-2026-0001', 'pf', 'Fernando Prado (Exemplo)',
    encryptSensitive('529.982.247-25'),
    encryptSensitive('Banco do Brasil (001) - Ag 1234 - CC 56789-0'),
    77500, 73000, 'percentual', 6.0, 350.00, 15.00, 5, '2026-11-01', '2026-12-01', 5, 'ativo'
  );

  // 9. Dados iniciais da aba "Loja" (perfil institucional + cobrança demonstrativa só quando SEED_DEMO=true)
  db.prepare(`
    UPDATE store_profile SET
      store_name = CASE WHEN store_name = '' THEN ? ELSE store_name END,
      trade_name = CASE WHEN trade_name = '' THEN ? ELSE trade_name END,
      short_description = CASE WHEN short_description = '' THEN 'Seminovos selecionados (dados de demonstração)' ELSE short_description END,
      whatsapp = CASE WHEN whatsapp = '' THEN '(61) 99999-0000' ELSE whatsapp END,
      phone = CASE WHEN phone = '' THEN '(61) 3333-0000' ELSE phone END,
      email = CASE WHEN email = '' THEN 'contato@lojaexemplo.com.br' ELSE email END,
      address_street = CASE WHEN address_street = '' THEN 'SIA Trecho 3' ELSE address_street END,
      address_number = CASE WHEN address_number = '' THEN 'Lote 10' ELSE address_number END,
      address_neighborhood = CASE WHEN address_neighborhood = '' THEN 'Guará' ELSE address_neighborhood END,
      address_city = CASE WHEN address_city = '' THEN 'Brasília' ELSE address_city END,
      address_state = CASE WHEN address_state = '' THEN 'DF' ELSE address_state END,
      address_zip = CASE WHEN address_zip = '' THEN '71200-030' ELSE address_zip END,
      about_text = CASE WHEN about_text = '' THEN 'Cadastro demonstrativo para exibição do painel administrativo.' ELSE about_text END
    WHERE id = 1
  `).run(storeName, storeName);

  if (process.env.SEED_DEMO === 'true') {
    db.prepare(`
      UPDATE store_profile SET
        legal_name = CASE WHEN legal_name = '' THEN ? ELSE legal_name END,
        cnpj = CASE WHEN cnpj = '' THEN ? ELSE cnpj END,
        responsible_name_encrypted = COALESCE(responsible_name_encrypted, ?)
      WHERE id = 1
    `).run(demoSellerSnapshot.legalName, demoStoreCnpj, encryptSensitive('Carlos Silva (Demonstração)'));

    const vistoriaInput = {
      documentType: 'vistoria_simples',
      seller: demoSellerSnapshot,
      buyer: demoBuyerSnapshot,
      vehicle: {
        source: 'stock',
        vehicleId: Number(c1.lastInsertRowid),
        title: 'Sedan Urbano Confort',
        brand: 'Sedan',
        model: 'Urbano Confort',
        version: '1.0 Flex Manual',
        yearFab: 2022,
        yearModel: 2023,
        plate: 'ABC1D23',
        renavam: '00639884962',
        chassis: '9BRB33BE6P1000001',
        color: 'Prata Sirius',
        fuel: 'Flex',
        km: 28500,
        keysCount: 2
      },
      declarations: { debitsStatus: 'livre', debitsNote: '', encumbranceStatus: 'sem_gravame', encumbranceNote: '', historyStatus: 'sem_sinistro', historyNote: '', recallStatus: 'sem_recall', recallNote: '' },
      inspection: {
        attachToSale: true,
        items: [
          { key: 'estrutura_lataria', label: 'Estrutura e Lataria', status: 'conforme', note: '' },
          { key: 'pintura', label: 'Pintura', status: 'conforme', note: '' },
          { key: 'pneus_rodas', label: 'Pneus e Rodas', status: 'conforme', note: '' },
          { key: 'motor_cambio', label: 'Motor e Câmbio', status: 'conforme', note: '' },
          { key: 'eletrica_ar', label: 'Parte Elétrica e Ar-Condicionado', status: 'conforme', note: '' },
          { key: 'vidros_farois', label: 'Vidros e Faróis', status: 'conforme', note: '' },
          { key: 'itens_obrigatorios', label: 'Estepe, Macaco, Chave de Roda e Triângulo', status: 'conforme', note: '' },
          { key: 'documentacao_manual', label: 'Manual do Proprietário e CRLV', status: 'conforme', note: '' }
        ],
        generalNotes: 'Vistoria demonstrativa de entrega realizada sem ressalvas.'
      },
      commercial: {
        totalCents: 0, depositCents: 0, balanceCents: 0, depositDate: '', balanceDueDate: '',
        paymentMethod: 'pix', financeInstitution: '', tradeInDescription: '', paymentNotes: '',
        transferCostResponsibility: 'comprador', transferDeadlineDays: DEFAULT_TRANSFER_DEADLINE_DAYS,
        warrantyMode: 'motor_cambio', warrantyDays: DEFAULT_WARRANTY_DAYS, warrantyKmLimit: null,
        deliveryDate: '2026-12-01', deliveryLocation: demoSellerSnapshot.address
      },
      closing: { signatureDate: '2026-12-01', signaturePlace: 'Brasília/DF', jurisdictionForum: 'Brasília/DF', witnesses: [] },
      clauses: {}
    };
    const vistoriaModel = buildStructuredContractModel(vistoriaInput, { code: 'CTR-2026-0002', issuedAt: '2026-12-01T10:00:00Z' });
    insertContract.run(
      'CTR-2026-0002', 'vistoria_simples', c1.lastInsertRowid, client1.lastInsertRowid,
      JSON.stringify({ documentType: 'vistoria_simples', demo: true }),
      encryptSensitive(JSON.stringify({ ...vistoriaInput, model: vistoriaModel })),
      0, 0, 'Juliana Mendes (Fictícia)', 'Sedan Urbano Confort', 'ABC1D23', 'emitido', 3, '2026-12-01T10:00:00Z'
    );

    const demoNow = new Date().toISOString();
    db.prepare('UPDATE users SET last_login_at = COALESCE(last_login_at, ?)').run(demoNow);

    const hasAccessAudit = db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE entity IN ('auth', 'users')").get().n;
    if (hasAccessAudit === 0) {
      db.prepare(`
        INSERT INTO audit_logs (user_id, user_name, user_role, action, entity, entity_id, details, ip_address)
        VALUES (?, ?, ?, 'USUARIO_CRIADO', 'users', '3', '{"role":"atendente","demo":true}', '127.0.0.1')
      `).run(1, 'Carlos Silva (Proprietário)', 'proprietario');
      db.prepare(`
        INSERT INTO audit_logs (user_id, user_name, user_role, action, entity, entity_id, details, ip_address)
        VALUES (?, ?, ?, 'SENHA_ALTERADA', 'auth', '2', '{"revokedOthers":true,"demo":true}', '127.0.0.1')
      `).run(2, 'Renata Souza (Gerente)', 'gerente');
      db.prepare(`
        INSERT INTO audit_logs (user_id, user_name, user_role, action, entity, entity_id, details, ip_address)
        VALUES (?, ?, ?, 'login', 'auth', '1', '{"demo":true}', '127.0.0.1')
      `).run(1, 'Carlos Silva (Proprietário)', 'proprietario');
    }

    const demoPackageCents = { 1: 19700, 2: 34700, 3: 59700 }[tier] || 19700;
    db.prepare(`
      UPDATE store_billing SET
        package_amount_cents = COALESCE(package_amount_cents, ?),
        due_day = COALESCE(due_day, 10),
        payment_method = CASE WHEN payment_method = '' THEN 'Pix (exemplo)' ELSE payment_method END,
        payment_status = CASE WHEN payment_status = 'nao_informado' THEN 'em_dia' ELSE payment_status END,
        provider_contact = CASE WHEN provider_contact = '' THEN 'financeiro@fornecedor-demo.invalid (exemplo)' ELSE provider_contact END,
        provider_updated_at = COALESCE(provider_updated_at, CURRENT_TIMESTAMP)
      WHERE id = 1
    `).run(demoPackageCents);

    const invCount = db.prepare('SELECT COUNT(*) AS n FROM store_invoices').get().n;
    if (invCount === 0) {
      db.prepare(`
        INSERT INTO store_invoices (reference_month, amount_cents, due_date, status, paid_at, notes)
        VALUES ('2026-12', ?, '2026-12-10', 'paga', '2026-12-08', 'Fatura de exemplo (demonstração)')
      `).run(demoPackageCents);
      db.prepare(`
        INSERT INTO store_invoices (reference_month, amount_cents, due_date, status, paid_at, notes)
        VALUES ('2026-11', ?, '2026-11-10', 'paga', '2026-11-09', 'Fatura de exemplo (demonstração)')
      `).run(demoPackageCents);
    }
  }

  backfillSlugs(db);
  return { message: 'Seed de demonstração fictícia inserido com sucesso!' };
}
