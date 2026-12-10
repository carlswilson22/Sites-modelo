/**
 * server/src/cli/billing.js
 * Utilitário de linha de comando da empresa fornecedora para registrar
 * valores do plano/módulos avulsos, vencimento, status e faturas da loja.
 *
 * Exemplos:
 *   node --env-file=.env server/src/cli/billing.js show
 *   node --env-file=.env server/src/cli/billing.js billing --package-cents 19700 --addon ai=5900 --due-day 10 --method Pix --status em_dia --contact "financeiro@empresa.com.br"
 *   node --env-file=.env server/src/cli/billing.js invoice-add --ref 2026-12 --amount-cents 25600 --due 2026-12-10 --status paga --paid-at 2026-12-08
 *   node --env-file=.env server/src/cli/billing.js invoice-update --id 1 --status paga --paid-at 2026-12-09
 */
import { closeDb, getDb } from '../database/db.js';
import {
  calculateBillingSummary,
  createProviderInvoice,
  updateProviderInvoice,
  upsertProviderBilling,
  validateInvoicePayload,
  validateProviderBillingPayload
} from '../services/storeProfileService.js';

const argv = process.argv.slice(2);
const command = argv[0];
const arg = name => {
  const idx = argv.indexOf(`--${name}`);
  return idx >= 0 && argv[idx + 1] && !argv[idx + 1].startsWith('--') ? argv[idx + 1] : undefined;
};
const multiArg = name => argv.flatMap((item, idx) => (item === `--${name}` && argv[idx + 1] ? [argv[idx + 1]] : []));
const fail = msg => { console.error(`Erro: ${msg}`); closeDb(); process.exit(1); };

const db = getDb();

if (command === 'show') {
  console.log(JSON.stringify(calculateBillingSummary(db), null, 2));
  closeDb();
  process.exit(0);
}

if (command === 'billing') {
  const payload = {};
  const pkgRaw = arg('package-cents');
  if (argv.includes('--package-null')) payload.package_amount_cents = null;
  else if (pkgRaw !== undefined) payload.package_amount_cents = Number(pkgRaw);

  const addonPairs = multiArg('addon');
  if (addonPairs.length) {
    payload.addon_prices = {};
    for (const pair of addonPairs) {
      const [mod, val] = pair.split('=');
      payload.addon_prices[mod] = val === 'null' ? null : Number(val);
    }
  }

  const adjPairs = multiArg('adjustment');
  if (adjPairs.length) {
    payload.adjustments = adjPairs.map(pair => {
      const sep = pair.lastIndexOf('=');
      return { label: sep > 0 ? pair.slice(0, sep) : '', amount_cents: sep > 0 ? Number(pair.slice(sep + 1)) : NaN };
    });
  }

  if (arg('due-day') !== undefined) payload.due_day = arg('due-day') === 'null' ? null : Number(arg('due-day'));
  if (arg('method') !== undefined) payload.payment_method = arg('method');
  if (arg('status') !== undefined) payload.payment_status = arg('status');
  if (arg('contact') !== undefined) payload.provider_contact = arg('contact');

  if (Object.keys(payload).length === 0) fail('Informe pelo menos um campo para atualizar (--package-cents, --addon, --due-day, --method, --status, --contact).');
  const { errors, data } = validateProviderBillingPayload(payload);
  if (errors.length) fail(errors.join(' '));
  const summary = upsertProviderBilling(db, data, null);
  console.log(JSON.stringify({ ok: true, billing: summary }, null, 2));
  closeDb();
  process.exit(0);
}

if (command === 'invoice-add') {
  const payload = {
    reference_month: arg('ref'),
    amount_cents: arg('amount-cents') !== undefined ? Number(arg('amount-cents')) : undefined,
    due_date: arg('due'),
    status: arg('status') || 'aberta',
    ...(arg('paid-at') !== undefined ? { paid_at: arg('paid-at') } : {}),
    ...(arg('notes') !== undefined ? { notes: arg('notes') } : {})
  };
  const { errors, data } = validateInvoicePayload(payload, { partial: false });
  if (errors.length) fail(errors.join(' '));
  const invoice = createProviderInvoice(db, data, null);
  console.log(JSON.stringify({ ok: true, invoice }, null, 2));
  closeDb();
  process.exit(0);
}

if (command === 'invoice-update') {
  const id = Number(arg('id'));
  if (!Number.isInteger(id) || id < 1) fail('Informe --id numérico válido da fatura.');
  const payload = {};
  if (arg('ref') !== undefined) payload.reference_month = arg('ref');
  if (arg('amount-cents') !== undefined) payload.amount_cents = Number(arg('amount-cents'));
  if (arg('due') !== undefined) payload.due_date = arg('due');
  if (arg('status') !== undefined) payload.status = arg('status');
  if (arg('paid-at') !== undefined) payload.paid_at = arg('paid-at') === 'null' ? null : arg('paid-at');
  if (arg('notes') !== undefined) payload.notes = arg('notes');

  if (Object.keys(payload).length === 0) fail('Informe pelo menos um campo para atualizar na fatura.');
  const { errors, data } = validateInvoicePayload(payload, { partial: true });
  if (errors.length) fail(errors.join(' '));
  const updated = updateProviderInvoice(db, id, data, null);
  if (!updated) fail(`Fatura #${id} não encontrada.`);
  console.log(JSON.stringify({ ok: true, invoice: updated }, null, 2));
  closeDb();
  process.exit(0);
}

fail('Comando inválido. Use: show | billing | invoice-add | invoice-update.');
