/**
 * server/src/routes/tier2Routes.js
 * Endpoints Exclusivos do Nível 2 (I1 a I8 - Tier Pro e Enterprise)
 * Bloqueados com 404 Not Found se a loja estiver configurada no Nível 1.
 */
import { getDb } from '../database/db.js';
import { authenticate } from '../middlewares/authMiddleware.js';
import { checkRole } from '../middlewares/rbacMiddleware.js';
import { assertTier } from '../middlewares/tierGate.js';
import { config } from '../config.js';
import { readSetting } from '../modules.js';
import { checkUsage, PAUSED_MESSAGE, recordUsage } from '../services/usage.js';
import { encryptSensitive, decryptSensitive, maskCPF } from '../security/crypto.js';
import { calculatePriceFinancing } from '../services/financeCalculator.js';
import { generateVehicleDescription, estimateVehicleCosts } from '../services/aiDescriptionAdapter.js';
import { lookupFipe, calculatePricing } from '../services/fipeAdapter.js';
import { handleContractRoutes, isContractRoute } from './contractRoutes.js';

export async function handleTier2Routes(req, res, pathname, body) {
  // Financiamento e documentos básicos fazem parte do atendimento em todas as edições.
  const basicService = pathname === '/api/financing/calculate' || isContractRoute(pathname);
  const tierCheck = assertTier(basicService ? 1 : 2);
  if (!tierCheck.allowed && !req.moduleApproved) {
    // Retorna false para cair no 404 geral ou envia 404 explícito
    return false;
  }

  if (isContractRoute(pathname)) {
    return handleContractRoutes(req, res, pathname, body);
  }

  const db = getDb();

  // 1. I1: POST /api/ai/description - Gerar descrição por IA
  if (pathname === '/api/ai/description' && req.method === 'POST') {
    const auth = authenticate(req);
    if (!auth.authenticated) return sendJson(res, auth.status, { error: auth.error });

    const vehicleData = body || {};
    // Teto mensal de excedente atingido: pausa até o mês seguinte (contrato, item 3.4).
    if (!checkUsage('ai').allowed) return sendJson(res, 429, { error: PAUSED_MESSAGE('ai'), status: 'pausado' });
    recordUsage('ai', 1, auth.user.id);
    const description = await generateVehicleDescription(vehicleData);
    const costsEstimate = estimateVehicleCosts(vehicleData);

    return sendJson(res, 200, {
      description,
      costsEstimate,
      disclaimer: 'Descrição gerada por IA como rascunho. Revise antes de publicar.'
    });
  }

  // 2. I1: GET/POST /api/vehicles/:id/costs - Custos do carro
  const costsMatch = pathname.match(/^\/api\/vehicles\/(\d+)\/costs$/);
  if (costsMatch) {
    const vehicleId = parseInt(costsMatch[1], 10);

    if (req.method === 'GET') {
      const authCosts = authenticate(req);
      if (!authCosts.authenticated) return sendJson(res, authCosts.status, { error: authCosts.error });
      const costs = db.prepare('SELECT * FROM vehicle_costs WHERE vehicle_id = ?').get(vehicleId);
      return sendJson(res, 200, costs || {});
    }

    if (req.method === 'POST') {
      const auth = authenticate(req);
      if (!auth.authenticated) return sendJson(res, auth.status, { error: auth.error });

      if (!db.prepare('SELECT id FROM vehicles WHERE id = ?').get(vehicleId)) {
        return sendJson(res, 404, { error: 'Veículo não encontrado.' });
      }
      const { city_consumption, road_consumption, tank_capacity, avg_maintenance, annual_insurance } = body || {};
      const numOrNull = (val, max) => {
        if (val === undefined || val === null || val === '') return { ok: true, value: null };
        const n = Number(val);
        return Number.isFinite(n) && n >= 0 && n <= max ? { ok: true, value: n } : { ok: false };
      };
      const fields = {
        city_consumption: numOrNull(city_consumption, 100),
        road_consumption: numOrNull(road_consumption, 100),
        tank_capacity: numOrNull(tank_capacity, 1000),
        avg_maintenance: numOrNull(avg_maintenance, 1000000),
        annual_insurance: numOrNull(annual_insurance, 1000000)
      };
      if (Object.values(fields).some(item => !item.ok)) {
        return sendJson(res, 400, { error: 'Informe valores numéricos válidos para os custos operacionais.' });
      }

      db.prepare(`
        INSERT INTO vehicle_costs (vehicle_id, city_consumption, road_consumption, tank_capacity, avg_maintenance, annual_insurance)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(vehicle_id) DO UPDATE SET
          city_consumption = excluded.city_consumption,
          road_consumption = excluded.road_consumption,
          tank_capacity = excluded.tank_capacity,
          avg_maintenance = excluded.avg_maintenance,
          annual_insurance = excluded.annual_insurance,
          updated_at = CURRENT_TIMESTAMP
      `).run(vehicleId, fields.city_consumption.value, fields.road_consumption.value, fields.tank_capacity.value, fields.avg_maintenance.value, fields.annual_insurance.value);

      return sendJson(res, 200, { message: 'Custos operacionais salvos com sucesso!' });
    }
  }

  // 3. I2: GET/POST /api/clients - CRM e Cadastro de Clientes (com criptografia LGPD)
  if (pathname === '/api/clients' && req.method === 'GET') {
    const auth = authenticate(req);
    if (!auth.authenticated) return sendJson(res, auth.status, { error: auth.error });

    const clients = db.prepare('SELECT id, name, cpf_encrypted, phone, email, notes, created_at FROM clients ORDER BY created_at DESC').all();
    const formatted = clients.map(c => {
      const rawCpf = decryptSensitive(c.cpf_encrypted);
      return {
        id: c.id,
        name: c.name,
        phone: c.phone,
        email: c.email,
        notes: c.notes,
        cpfMasked: maskCPF(rawCpf),
        created_at: c.created_at
      };
    });

    return sendJson(res, 200, formatted);
  }

  if (pathname === '/api/clients' && req.method === 'POST') {
    const auth = authenticate(req);
    if (!auth.authenticated) return sendJson(res, auth.status, { error: auth.error });

    const { name, cpf, phone, email, address, notes } = body || {};
    if (typeof name !== 'string' || typeof cpf !== 'string' || typeof phone !== 'string' || !name.trim() || !cpf.trim() || !phone.trim()) {
      return sendJson(res, 400, { error: 'Nome, CPF e telefone são obrigatórios.' });
    }
    if (name.trim().length > 120 || phone.trim().length > 30) {
      return sendJson(res, 400, { error: 'Nome ou telefone inválido.' });
    }
    const digits = cpf.replace(/\D/g, '');
    const cpfValid = digits.length === 11 && !/^(\d)\1{10}$/.test(digits) && [9, 10].every(len => {
      let sum = 0;
      for (let i = 0; i < len; i += 1) sum += Number(digits[i]) * (len + 1 - i);
      return ((sum * 10) % 11) % 10 === Number(digits[len]);
    });
    if (!cpfValid) {
      return sendJson(res, 400, { error: 'CPF inválido.' });
    }
    if (email !== undefined && email !== null && (typeof email !== 'string' || email.length > 160 || (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())))) {
      return sendJson(res, 400, { error: 'E-mail inválido.' });
    }
    if ((address !== undefined && address !== null && (typeof address !== 'string' || address.length > 300)) ||
        (notes !== undefined && notes !== null && (typeof notes !== 'string' || notes.length > 2000))) {
      return sendJson(res, 400, { error: 'Endereço ou observações inválidos.' });
    }

    const cpfEncrypted = encryptSensitive(cpf.trim());
    const addressEncrypted = encryptSensitive(address ? address.trim() : '');

    const result = db.prepare(`
      INSERT INTO clients (name, cpf_encrypted, phone, email, address_encrypted, notes)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(name.trim(), cpfEncrypted, phone.trim(), email ? email.trim().toLowerCase() : '', addressEncrypted, notes ? notes.trim() : '');

    return sendJson(res, 201, { id: result.lastInsertRowid, message: 'Cliente cadastrado com segurança.' });
  }

  // 4. I2: POST /api/leads/:id/timeline - Histórico por contato
  const leadTimelineMatch = pathname.match(/^\/api\/leads\/(\d+)\/timeline$/);
  if (leadTimelineMatch && req.method === 'POST') {
    const auth = authenticate(req);
    if (!auth.authenticated) return sendJson(res, auth.status, { error: auth.error });

    const leadId = parseInt(leadTimelineMatch[1], 10);
    if (!db.prepare('SELECT id FROM leads WHERE id = ?').get(leadId)) {
      return sendJson(res, 404, { error: 'Contato não encontrado.' });
    }
    const { action, note } = body || {};
    if ((action !== undefined && (typeof action !== 'string' || action.length > 60)) ||
        (note !== undefined && note !== null && (typeof note !== 'string' || note.length > 2000))) {
      return sendJson(res, 400, { error: 'Ação ou anotação inválida.' });
    }

    db.prepare(`
      INSERT INTO lead_history (lead_id, user_id, action, note)
      VALUES (?, ?, ?, ?)
    `).run(leadId, auth.user.id, (action && action.trim()) || 'anotacao', note || '');

    return sendJson(res, 201, { message: 'Histórico registrado com sucesso.' });
  }

  // 5. I4: POST /api/financing/calculate - Cálculo de Financiamento (Tabela Price)
  if (pathname === '/api/financing/calculate' && req.method === 'POST') {
    const simulation = calculatePriceFinancing(body || {});
    return sendJson(res, 200, simulation);
  }

  // 6. I6: GET /api/fipe/lookup & POST /api/fipe/calculate-margin - Precificador
  if (pathname === '/api/fipe/lookup' && req.method === 'GET') {
    const authFipe = authenticate(req);
    if (!authFipe.authenticated) return sendJson(res, authFipe.status, { error: authFipe.error });
    const url = new URL(req.url, 'http://localhost');
    const brand = url.searchParams.get('brand') || '';
    const model = url.searchParams.get('model') || '';
    const year = url.searchParams.get('year') || '2023';

    const fipeData = await lookupFipe({ brand, model, year });
    return sendJson(res, 200, fipeData);
  }

  if (pathname === '/api/fipe/calculate-margin' && req.method === 'POST') {
    const pricing = calculatePricing(body || {});
    return sendJson(res, 200, pricing);
  }

  // 8. I8: GET/POST /api/financial/vehicles/:id - Despesas e Margem (Apenas PROPRIETÁRIO)
  const finVehicleMatch = pathname.match(/^\/api\/financial\/vehicles\/(\d+)$/);
  if (finVehicleMatch) {
    const auth = authenticate(req);
    if (!auth.authenticated) return sendJson(res, auth.status, { error: auth.error });

    // Regra I8: Resultado financeiro visível apenas para o proprietário
    const roleCheck = checkRole(auth.user, ['proprietario']);
    if (!roleCheck.allowed) return sendJson(res, roleCheck.status, { error: 'Resultado financeiro restrito ao perfil de Proprietário.' });

    const vehicleId = parseInt(finVehicleMatch[1], 10);
    const vehicle = db.prepare('SELECT id, title, price, sale_price, status, lifecycle_status FROM vehicles WHERE id = ?').get(vehicleId);
    if (!vehicle) return sendJson(res, 404, { error: 'Veículo não encontrado.' });

    const expenses = db.prepare(`
      SELECT * FROM vehicle_expenses WHERE vehicle_id = ? ORDER BY expense_date DESC
    `).all(vehicleId);

    const totalCost = expenses.reduce((acc, curr) => acc + curr.amount, 0);
    const isSold = (vehicle.lifecycle_status || vehicle.status) === 'vendido';
    const effectivePrice = Number(isSold && Number(vehicle.sale_price) > 0 ? vehicle.sale_price : vehicle.price) || 0;
    const expectedProfit = Math.round((effectivePrice - totalCost) * 100) / 100;

    return sendJson(res, 200, {
      vehicle,
      expenses,
      summary: {
        salePrice: effectivePrice,
        totalExpenses: totalCost,
        netMargin: expectedProfit,
        marginPct: effectivePrice > 0 ? Math.round((expectedProfit / effectivePrice) * 1000) / 10 : 0
      }
    });
  }

  if (pathname === '/api/financial/expenses' && req.method === 'POST') {
    const auth = authenticate(req);
    if (!auth.authenticated) return sendJson(res, auth.status, { error: auth.error });

    const roleCheck = checkRole(auth.user, ['proprietario']);
    if (!roleCheck.allowed) return sendJson(res, roleCheck.status, { error: 'Lançamento financeiro restrito ao Proprietário.' });

    const validated = validateExpensePayload(body, { requireVehicleId: true });
    if (validated.error) return sendJson(res, 400, { error: validated.error });
    const data = validated.data;
    if (!db.prepare('SELECT id FROM vehicles WHERE id = ?').get(data.vehicle_id)) return sendJson(res, 404, { error: 'Veículo não encontrado.' });

    const resExp = db.prepare(`
      INSERT INTO vehicle_expenses (vehicle_id, category, description, amount, expense_date, notes, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(data.vehicle_id, data.category, data.description, data.amount, data.expense_date, data.notes, auth.user.id);

    return sendJson(res, 201, { id: resExp.lastInsertRowid, notes: data.notes, message: 'Despesa lançada com sucesso!' });
  }

  const updateExpMatch = pathname.match(/^\/api\/financial\/expenses\/(\d+)$/);
  if (updateExpMatch && req.method === 'PUT') {
    const auth = authenticate(req);
    if (!auth.authenticated) return sendJson(res, auth.status, { error: auth.error });

    const roleCheck = checkRole(auth.user, ['proprietario']);
    if (!roleCheck.allowed) return sendJson(res, roleCheck.status, { error: 'Edição financeira restrita ao Proprietário.' });

    const expenseId = parseInt(updateExpMatch[1], 10);
    const existing = db.prepare('SELECT * FROM vehicle_expenses WHERE id = ?').get(expenseId);
    if (!existing) return sendJson(res, 404, { error: 'Lançamento financeiro não encontrado.' });

    const validated = validateExpensePayload({
      vehicle_id: existing.vehicle_id,
      category: body?.category ?? existing.category,
      description: body?.description ?? existing.description,
      amount: body?.amount ?? existing.amount,
      expense_date: body?.expense_date ?? existing.expense_date,
      notes: body?.notes ?? existing.notes ?? ''
    }, { requireVehicleId: false });
    if (validated.error) return sendJson(res, 400, { error: validated.error });
    const data = validated.data;

    db.prepare(`
      UPDATE vehicle_expenses
      SET category = ?, description = ?, amount = ?, expense_date = ?, notes = ?
      WHERE id = ?
    `).run(data.category, data.description, data.amount, data.expense_date, data.notes, expenseId);

    const updated = db.prepare('SELECT * FROM vehicle_expenses WHERE id = ?').get(expenseId);
    return sendJson(res, 200, { expense: updated, message: 'Lançamento atualizado com sucesso!' });
  }

  return false;
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
  return true;
}

const EXPENSE_CATEGORIES = ['compra', 'documentacao', 'funilaria', 'mecanica', 'pecas', 'estetica', 'outros'];
const LEDGER_CATEGORY_MAP = {
  aquisicao: 'compra',
  aquisicao_veiculo: 'compra',
  preparacao: 'estetica',
  pneus_vidros: 'pecas',
  laudo: 'documentacao',
  frete_compra: 'outros',
  debitos_entrada: 'documentacao',
  anuncios: 'outros',
  garantia: 'outros',
  comissao_dsr: 'outros',
  impostos_diretos: 'outros',
  taxas_pagamento: 'outros',
  juros_floorplan: 'outros',
  retorno_bancario: 'outros',
  comissao_consignacao: 'outros',
  seguro_acessorios: 'outros'
};

function validateExpensePayload(body, { requireVehicleId = true } = {}) {
  const { vehicle_id, category, description, amount, expense_date, competence_date, notes } = body || {};
  const mappedCategory = EXPENSE_CATEGORIES.includes(category) ? category : LEDGER_CATEGORY_MAP[category];
  const rawDate = expense_date ?? competence_date;
  const value = Number(amount);
  if ((requireVehicleId && !Number.isInteger(vehicle_id)) || !EXPENSE_CATEGORIES.includes(mappedCategory) || !Number.isFinite(value) || value <= 0 || value > 100000000) {
    return { error: `Informe o veículo, uma categoria (${EXPENSE_CATEGORIES.join(', ')}) e um valor maior que zero.` };
  }
  if ((description !== undefined && (typeof description !== 'string' || description.length > 300)) ||
      (rawDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(rawDate))) {
    return { error: 'Descrição (até 300 caracteres) ou data (AAAA-MM-DD) inválida.' };
  }
  if (notes !== undefined && notes !== null) {
    if (typeof notes !== 'string' || notes.length > 500 || /<[^>]*>/.test(notes) || /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(notes)) {
      return { error: 'Comentário interno inválido (texto simples até 500 caracteres, sem HTML).' };
    }
  }
  return {
    data: {
      vehicle_id,
      category: mappedCategory,
      description: description || '',
      amount: value,
      expense_date: rawDate || new Date().toISOString().split('T')[0],
      notes: typeof notes === 'string' ? notes.trim() : ''
    }
  };
}

