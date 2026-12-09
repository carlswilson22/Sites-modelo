/**
 * server/src/services/priceAlertNotifier.js
 * Alerta de queda de preço no sistema real: quando a loja baixa o preço de um carro, cada cliente que pediu
 * "avise-me se chegar a R$ X" (tabela price_alerts) com X igual ou acima do novo preço recebe um e-mail,
 * uma única vez. O contato ligado ao alerta volta para "novo" e ganha um registro no histórico.
 * Nunca derruba a atualização do veículo: falhas de e-mail ficam registradas na auditoria.
 */
import { getDb } from '../database/db.js';
import { config } from '../config.js';
import { readSetting } from '../modules.js';
import { sendEmail } from './emailAdapter.js';
import { audit } from '../routes/util.js';

const money = value => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

export async function notifyPriceDrop(vehicleId, previousPrice, newPrice) {
  if (!Number.isFinite(previousPrice) || !Number.isFinite(newPrice) || newPrice >= previousPrice) return { notified: 0 };
  const db = getDb();
  const vehicle = db.prepare('SELECT id, title, version, year, slug FROM vehicles WHERE id = ?').get(vehicleId);
  if (!vehicle) return { notified: 0 };
  const alerts = db.prepare(`
    SELECT pa.id, pa.lead_id, pa.desired_price, c.name, c.email
    FROM price_alerts pa JOIN customers c ON c.id = pa.customer_id
    WHERE pa.vehicle_id = ? AND pa.notified_at IS NULL AND pa.desired_price >= ? AND c.active = 1
  `).all(vehicleId, newPrice);
  const store = { name: (readSetting('store', {}) || {}).name || config.store.name };
  const site = (process.env.SITE_URL || '').replace(/\/$/, '');
  const car = [vehicle.title, vehicle.version, vehicle.year].filter(Boolean).join(' ');
  let notified = 0;
  for (const alert of alerts) {
    const first = String(alert.name || '').trim().split(/\s+/)[0] || 'tudo bem';
    const text = [
      `Olá, ${first}!`,
      '',
      `O ${car} que você acompanha na ${store.name} baixou de ${money(previousPrice)} para ${money(newPrice)}, dentro do valor que você pediu (${money(alert.desired_price)}).`,
      ...(site && vehicle.slug ? ['', `Veja o anúncio: ${site}/veiculo/${vehicle.slug}`] : []),
      '',
      'Responda este e-mail ou fale com a loja pelo WhatsApp para agendar uma visita.',
      '',
      'Você recebeu esta mensagem porque pediu o aviso de preço no site da loja.'
    ].join('\n');
    let result;
    try { result = await sendEmail({ to: alert.email, subject: `Baixou o preço: ${car}`, text }); }
    catch { result = { sent: false, status: 'erro' }; }
    db.prepare('UPDATE price_alerts SET notified_at = ?, notified_price = ? WHERE id = ?').run(new Date().toISOString(), newPrice, alert.id);
    if (alert.lead_id) {
      db.prepare("UPDATE leads SET status = CASE WHEN status IN ('ganho', 'perdido') THEN status ELSE 'novo' END, temperature = 'quente', updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(alert.lead_id);
      db.prepare('INSERT INTO lead_history (lead_id, user_id, action, note) VALUES (?, NULL, ?, ?)').run(alert.lead_id, 'alerta_preco_disparado', `Preço baixou para ${money(newPrice)}; cliente avisado por e-mail (${result.status || (result.sent ? 'enviado' : 'não enviado')}).`);
    }
    if (result.sent) notified += 1;
  }
  if (alerts.length) audit(null, 'ALERTA_PRECO_DISPARADO', 'vehicles', vehicleId, { alertas: alerts.length, enviados: notified, novo_preco: newPrice }, null);
  return { notified, matched: alerts.length };
}
