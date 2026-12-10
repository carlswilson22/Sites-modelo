/**
 * packages/merchant-core/src/utils/priceAlerts.js
 * Alerta de queda de preço: o cliente pede "avise-me se chegar a R$ X" no anúncio (contato com origem
 * `alerta_preco` e `targetPrice`). Quando a loja baixa o preço do carro até esse valor, o alerta DISPARA:
 * o contato volta ao topo da lista como quente e a equipe avisa o cliente pelo WhatsApp com a mensagem pronta.
 * Regras puras, sem tela, para testar em Node e reutilizar no servidor.
 */
export const vehiclePrice = vehicle => {
  const value = Number(vehicle?.preco ?? vehicle?.price);
  return Number.isFinite(value) && value > 0 ? value : null;
};

const money = value => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

/** Alertas que o novo preço atinge e que ainda não dispararam. */
export function matchPriceAlerts(leads = [], vehicle, newPrice) {
  if (!vehicle || !Number.isFinite(newPrice)) return [];
  return leads.filter(lead => lead.source === 'alerta_preco'
    && String(lead.vehicle_id ?? lead.vehicleId) === String(vehicle.id)
    && !lead.price_alert_triggered_at
    && Number(lead.targetPrice) >= newPrice);
}

/**
 * Aplica a queda de preço aos contatos: devolve a lista atualizada e quantos alertas dispararam.
 * Só dispara quando o preço CAI (subir ou manter não avisa ninguém).
 */
export function applyPriceDrop(leads = [], vehicle, previousPrice, newPrice, now = new Date()) {
  if (!Number.isFinite(previousPrice) || !Number.isFinite(newPrice) || newPrice >= previousPrice) return { leads, triggered: [] };
  const hits = new Set(matchPriceAlerts(leads, vehicle, newPrice).map(lead => lead.id));
  if (!hits.size) return { leads, triggered: [] };
  const at = now.toISOString();
  const updated = leads.map(lead => (hits.has(lead.id) ? {
    ...lead,
    status: lead.status === 'ganho' || lead.status === 'perdido' ? lead.status : 'novo',
    temperature: 'quente',
    price_alert_triggered_at: at,
    price_alert_previous_price: previousPrice,
    price_alert_new_price: newPrice,
    updatedAt: at
  } : lead));
  return { leads: updated, triggered: updated.filter(lead => hits.has(lead.id)) };
}

/** Alertas disparados que a equipe ainda não avisou. */
export const pendingPriceAlerts = (leads = []) => leads
  .filter(lead => lead.source === 'alerta_preco' && lead.price_alert_triggered_at && !lead.price_alert_notified_at)
  .sort((a, b) => String(b.price_alert_triggered_at).localeCompare(String(a.price_alert_triggered_at)));

export function priceAlertMessage(lead, storeName = 'a loja') {
  const name = String(lead?.name || '').trim().split(/\s+/)[0] || 'tudo bem';
  const car = lead?.vehicle_title || lead?.vehicleName || 'o veículo que você acompanha';
  const price = lead?.price_alert_new_price ? money(lead.price_alert_new_price) : 'o valor que você pediu';
  return `Olá, ${name}! Aqui é da ${storeName}. Boa notícia: o ${car} baixou para ${price}, dentro do valor que você pediu no nosso site. Quer agendar uma visita ou um test drive?`;
}

export function whatsappLink(phone, text) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  const full = digits.length <= 11 ? `55${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}
