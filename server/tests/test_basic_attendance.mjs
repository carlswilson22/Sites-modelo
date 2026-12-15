import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { getDb, closeDb } from '../src/database/db.js';
import { runSeed } from '../src/database/seed.js';
import { hashToken } from '../src/security/http.js';
import { handleTier2Routes } from '../src/routes/tier2Routes.js';
import { calculatePriceFinancing } from '../src/services/financeCalculator.js';
import { CONTRACT_INSPECTION_ITEMS } from '../../packages/merchant-core/src/utils/contractRules.js';

before(async () => {
  await runSeed(1);
  const db = getDb();
  db.prepare(`
    UPDATE store_profile
    SET legal_name = 'Loja Exemplo Automóveis LTDA', cnpj = '12.345.678/0001-95'
    WHERE id = 1
  `).run();
  const user = db.prepare("SELECT id FROM users WHERE role = 'atendente'").get();
  db.prepare("INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES ('attendance-test', ?, ?, ?)").run(user.id, hashToken('attendance-test'), new Date(Date.now() + 86400000).toISOString());
});
after(() => closeDb());

const validContractPayload = (type, vehicleId) => ({
  documentType: type,
  buyer: {
    mode: 'new',
    name: 'Comprador Atendimento',
    cpfCnpj: '529.982.247-25',
    phone: '(61) 98888-1122',
    email: 'comprador@exemplo.com.br',
    address: {
      zip: '71200-030',
      street: 'SIA Trecho 3',
      number: '10',
      neighborhood: 'Guará',
      city: 'Brasília',
      state: 'DF'
    }
  },
  vehicle: {
    source: 'stock',
    vehicleId,
    brand: 'Toyota',
    model: 'Corolla Cross',
    version: 'XRE 2.0',
    yearFab: 2022,
    yearModel: 2023,
    plate: 'ABC1D23',
    renavam: '00639884962',
    chassis: '9BRB33BE6P1000001',
    color: 'Prata',
    fuel: 'Flex',
    km: 28500,
    keysCount: 2
  },
  commercial: {
    totalCents: type === 'vistoria_simples' ? 0 : 8500000,
    depositCents: type === 'recibo_sinal' ? 500000 : 0,
    depositDate: '2026-12-10',
    balanceDueDate: '2026-12-17',
    paymentMethod: 'pix',
    paymentNotes: 'Saldo via PIX no ato da entrega.'
  },
  inspection: {
    attachToSale: type === 'vistoria_simples',
    items: CONTRACT_INSPECTION_ITEMS.map(item => ({ key: item.key, status: 'conforme', note: '' })),
    generalNotes: 'Vistoria padrão.'
  },
  closing: {
    signatureDate: '2026-12-10',
    signaturePlace: 'Brasília/DF',
    jurisdictionForum: 'Brasília/DF'
  }
});

test('API libera recibo de sinal e vistoria ao atendente e restringe compra e venda a gerente/proprietário', async () => {
  const previousTier = process.env.MERCHANT_TIER;
  const db = getDb();
  const vehicle = db.prepare("SELECT id FROM vehicles WHERE status = 'disponivel' LIMIT 1").get();
  const request = async (path, method, body, authenticated = true) => {
    const response = { status: null, data: null, writeHead(status) { this.status = status; }, end(payload) { this.data = JSON.parse(payload); } };
    const handled = await handleTier2Routes({ url: path, method, headers: authenticated ? { authorization: 'Bearer attendance-test' } : {} }, response, path, body);
    return { ...response, handled };
  };
  try {
    for (const tier of [1, 2, 3]) {
      process.env.MERCHANT_TIER = String(tier);
      for (const type of ['recibo_sinal', 'vistoria_simples']) {
        const result = await request('/api/contracts/generate', 'POST', validContractPayload(type, vehicle.id));
        assert.equal(result.status, 201);
        assert.equal(result.data.document.type, type);
      }
      const blockedSale = await request('/api/contracts/generate', 'POST', validContractPayload('compra_venda', vehicle.id));
      assert.equal(blockedSale.status, 403);
      assert.equal((await request('/api/contracts', 'GET', null, false)).status, 401);
      assert.equal((await request('/api/contracts/generate', 'POST', { documentType: 'consignacao', vehicleId: vehicle.id })).status, 400);
      if (tier > 1) assert.equal((await request(`/api/financial/vehicles/${vehicle.id}`, 'GET')).status, 403);
      else assert.equal((await request('/api/clients', 'GET')).handled, false);
    }
    assert.equal(db.prepare('SELECT COUNT(DISTINCT code) as count FROM contracts WHERE created_by = (SELECT id FROM users WHERE role = ?)').get('atendente').count, 6);
  } finally {
    if (previousTier === undefined) delete process.env.MERCHANT_TIER;
    else process.env.MERCHANT_TIER = previousTier;
  }
});

test('API respeita financiamento com taxa zero explícita', () => {
  const result = calculatePriceFinancing({ vehiclePrice: 60000, downPayment: 12000, months: 24, monthlyInterestRate: 0 });
  assert.equal(result.installmentValue, 2000);
  assert.equal(result.totalInterest, 0);
  assert.equal(result.totalPaid, 60000);
});
