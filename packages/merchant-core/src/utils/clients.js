/**
 * packages/merchant-core/src/utils/clients.js
 * Regras do CRM de clientes, sem dependência de tela: validação, busca e histórico (contatos e contratos).
 */
const digits = value => String(value ?? '').replace(/\D/g, '');
const folded = value => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Mesmo telefone = mesmo cliente (compara os 10 ou 11 últimos dígitos, com ou sem 55). */
export const samePhone = (a, b) => {
  const x = digits(a).replace(/^55(?=\d{10,11}$)/, '');
  const y = digits(b).replace(/^55(?=\d{10,11}$)/, '');
  return x.length >= 10 && x === y;
};

export function normalizeClientInput(input = {}, existing = []) {
  const name = String(input.name ?? '').trim();
  const phone = String(input.phone ?? '').trim();
  const email = String(input.email ?? '').trim().toLowerCase();
  if (name.length < 2 || name.length > 120) return { error: 'Informe o nome do cliente.' };
  if (digits(phone).length < 10 || digits(phone).length > 13) return { error: 'Informe um telefone com DDD.' };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'E-mail inválido.' };
  if (existing.some(client => client.id !== input.id && samePhone(client.phone, phone))) return { error: 'Este telefone já pertence a outro cliente.' };
  return { client: { ...(input.id ? { id: input.id } : {}), name, phone, email, notes: String(input.notes ?? '').trim().slice(0, 1000) } };
}

export function searchClients(clients = [], term = '') {
  const query = folded(term);
  const queryDigits = digits(term);
  const list = !query ? clients : clients.filter(client =>
    folded(client.name).includes(query) || folded(client.email).includes(query) || (queryDigits.length >= 3 && digits(client.phone).includes(queryDigits)));
  return [...list].sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR'));
}

/** Contatos (pelo telefone ou e-mail) e contratos (pelo id do cliente) de um cliente. */
export function clientHistory(client, { leads = [], contracts = [] } = {}) {
  const email = folded(client.email);
  return {
    leads: leads.filter(lead => samePhone(lead.phone, client.phone) || (email && folded(lead.email) === email)),
    contracts: contracts.filter(contract => String(contract.clientId) === String(client.id))
  };
}
