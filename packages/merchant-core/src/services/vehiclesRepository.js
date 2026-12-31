/**
 * packages/merchant-core/src/services/vehiclesRepository.js
 * Repositório mestre único da Gestão de Estoque integrado às demais abas do painel:
 * - Vitrine pública / StoreSync
 * - Central OLX (marca Desatualizado ao alterar preço/fotos; pausa ao vender/devolver/arquivar)
 * - Agenda (lembrete de vencimento de reserva)
 * - Contatos e propostas (vínculo de comprador na venda)
 * - Financeiro / DRE (verificação de histórico antes de excluir)
 */
import { storeSync } from './storeSync.js';
import { isRemote } from './remote.js';
import { syncVehicleChangeToOlx } from './olxHub.js';
import { normalizeVehicle, toStoreIsoDate, vehicleLifecycleStatus } from '../utils/vehicles.js';
import { LIFECYCLE_STATUS_META, checkVehicleHistoryLinks, realPhotoCount, warrantyWindow } from '../utils/inventoryLifecycle.js';

export const vehiclesRepository = {
  getAll(storeKey, defaultVehicles = []) {
    return storeSync.getVehicles(storeKey, defaultVehicles);
  },

  subscribe(storeKey, callback) {
    return storeSync.subscribe(storeKey, detail => {
      if (detail?.type === 'VEHICLES_UPDATED') callback(detail.vehicles);
    });
  },

  async saveVehicle(storeKey, vehicle, defaultVehicles = [], options = {}) {
    const prev = this.getAll(storeKey, defaultVehicles).find(v => String(v.id) === String(vehicle.id)) || null;
    const payload = {
      ...vehicle,
      lifecycle_status: vehicle.lifecycle_status || vehicle.status || 'disponivel',
      status: ['disponivel', 'reservado', 'vendido'].includes(vehicle.status)
        ? vehicle.status
        : (['vendido', 'reservado'].includes(vehicle.lifecycle_status) ? vehicle.lifecycle_status : 'disponivel')
    };

    const nextList = await storeSync.saveVehicle(storeKey, payload, defaultVehicles, options);
    const saved = nextList.find(v => String(v.id) === String(vehicle.id || nextList[0]?.id)) || nextList[0];

    if (prev && saved) {
      const priceChanged = Number(prev.price ?? prev.preco) !== Number(saved.price ?? saved.preco);
      const photosChanged = realPhotoCount(prev) !== realPhotoCount(saved);
      if (priceChanged || photosChanged) {
        syncVehicleChangeToOlx(storeKey, saved, 'updated');
      }
      if (['vendido', 'devolvido', 'arquivado', 'em_preparacao'].includes(saved.lifecycle_status || saved.status)) {
        syncVehicleChangeToOlx(storeKey, saved, 'pause');
      }
    }
    return nextList;
  },

  async togglePublished(storeKey, vehicleId, defaultVehicles = []) {
    const current = this.getAll(storeKey, defaultVehicles).find(v => String(v.id) === String(vehicleId));
    if (!current) return this.getAll(storeKey, defaultVehicles);
    const status = vehicleLifecycleStatus(current);
    if (!['disponivel', 'reservado'].includes(status)) {
      const label = LIFECYCLE_STATUS_META[status]?.label || status;
      throw new Error(`Veículo com status "${label}" fica oculto na vitrine pública. Para publicá-lo, altere a situação para Disponível.`);
    }
    const nextPublished = current.is_published ? 0 : 1;
    return this.saveVehicle(storeKey, { ...current, is_published: nextPublished }, defaultVehicles);
  },

  async savePhotos(storeKey, vehicle, photos, photoReview, defaultVehicles = [], tier = 1) {
    const nextVehicle = {
      ...vehicle,
      cover_photo: photos[0] || '',
      photos,
      ...(!isRemote && tier >= 2 && photoReview !== undefined ? { photo_review: String(photoReview).trim() } : {})
    };
    const nextList = await this.saveVehicle(storeKey, nextVehicle, defaultVehicles);
    const saved = nextList.find(v => String(v.id) === String(vehicle.id));
    if (saved) syncVehicleChangeToOlx(storeKey, saved, 'updated');
    return nextList;
  },

  async transitionStatus(storeKey, vehicle, transition, defaultVehicles = []) {
    const { action } = transition;
    if (isRemote) {
      const { vehicles } = await storeSync.transitionVehicle(storeKey, vehicle.id, transition);
      const updated = vehicles.find(v => String(v.id) === String(vehicle.id));
      if (updated && ['vender', 'devolver', 'arquivar', 'preparar'].includes(action)) {
        syncVehicleChangeToOlx(storeKey, updated, 'pause');
      }
      return vehicles;
    }

    const mapStatus = {
      disponibilizar: 'disponivel',
      preparar: 'em_preparacao',
      reservar: 'reservado',
      vender: 'vendido',
      devolver: 'devolvido',
      arquivar: 'arquivado'
    };
    const nextLifecycle = mapStatus[action];
    if (!nextLifecycle) throw new Error('Ação de transição inválida.');
    if (nextLifecycle === 'devolvido' && vehicle.ownership_type === 'proprio') {
      throw new Error('Somente veículos consignados ou de parceiros podem ser devolvidos ao dono/parceiro.');
    }

    const patch = {
      ...vehicle,
      lifecycle_status: nextLifecycle,
      status: ['vendido', 'reservado', 'disponivel'].includes(nextLifecycle) ? nextLifecycle : nextLifecycle,
      is_published: ['em_preparacao', 'vendido', 'devolvido', 'arquivado'].includes(nextLifecycle) ? 0 : vehicle.is_published
    };

    if (nextLifecycle === 'reservado') {
      const hasReceipt = Boolean(transition.has_deposit_receipt);
      patch.reservation_data = {
        ...(vehicle.reservation_data && typeof vehicle.reservation_data === 'object' ? vehicle.reservation_data : {}),
        client_name: String(transition.client_name || '').trim(),
        expires_at: String(transition.expires_at || '').trim(),
        deposit_amount: Number(transition.deposit_amount) || 0,
        has_deposit_receipt: hasReceipt,
        ...(hasReceipt
          ? { deposit_receipt_marked_at: vehicle.reservation_data?.deposit_receipt_marked_at || new Date().toISOString() }
          : { deposit_receipt_marked_at: undefined, deposit_receipt_code: undefined })
      };
      if (transition.expires_at) {
        try {
          storeSync.saveRecord(storeKey, 'reminders', {
            type: 'retorno_lead',
            title: `Vencimento de reserva: ${vehicle.title || vehicle.nome}`,
            due_date: transition.expires_at,
            due_at: `${transition.expires_at}T10:00:00-03:00`,
            vehicle_id: vehicle.id,
            vehicle_title: vehicle.title || vehicle.nome,
            notes: transition.client_name ? `Cliente: ${transition.client_name}` : 'Conferir sinal / conclusão da venda.',
            status: 'pendente',
            source: 'crm'
          });
        } catch { /* agenda opcional no demo */ }
      }
    }

    if (nextLifecycle === 'vendido') {
      const finalPrice = Number(transition.sale_price || vehicle.price || vehicle.preco);
      if (!(finalPrice > 0)) throw new Error('Informe um valor final de venda maior que zero.');
      patch.sale_price = finalPrice;
      patch.sold_at = transition.sold_at || new Date().toISOString();
      patch.sold_by_name = String(transition.seller_name || '').trim();
      patch.seller = patch.sold_by_name;
      patch.sale_data = {
        buyer_name: String(transition.buyer_name || '').trim(),
        seller_name: String(transition.seller_name || '').trim(),
        payment_method: String(transition.payment_method || '').trim()
      };
      // Garantia legal de 90 dias (CDC): janela acompanhada e abatida da margem na DRE.
      patch.warranty = warrantyWindow(patch.sold_at);
      patch.warranty_claims = Array.isArray(vehicle.warranty_claims) ? vehicle.warranty_claims : [];
      if (transition.buyer_name && typeof window !== 'undefined') {
        try {
          const leads = storeSync.getLeads(storeKey);
          const matched = leads.find(l => String(l.name || '').toLowerCase() === String(transition.buyer_name).trim().toLowerCase());
          if (matched) {
            storeSync.updateLead(storeKey, matched.id, { status: 'ganho', vehicleId: vehicle.id, vehicleName: vehicle.title || vehicle.nome });
          } else {
            storeSync.addLead(storeKey, {
              name: transition.buyer_name.trim(),
              phone: transition.buyer_phone || '(00) 00000-0000',
              source: 'balcao',
              status: 'ganho',
              vehicleId: vehicle.id,
              vehicleName: vehicle.title || vehicle.nome,
              assignedTo: transition.seller_name || undefined,
              message: `Compra fechada no valor de R$ ${finalPrice.toLocaleString('pt-BR')}.`
            });
          }
        } catch { /* não bloqueia baixa no estoque */ }
      }
    }

    if (nextLifecycle === 'devolvido') {
      if (!String(transition.reason || '').trim()) throw new Error('Informe o motivo da devolução.');
      patch.returned_at = transition.returned_at || toStoreIsoDate();
      patch.return_reason = String(transition.reason).trim();
    }

    if (nextLifecycle === 'arquivado') {
      if (!String(transition.reason || '').trim()) throw new Error('Informe o motivo do arquivamento.');
      patch.archived_at = new Date().toISOString();
      patch.archive_reason = String(transition.reason).trim();
    }

    const updatedList = await this.saveVehicle(storeKey, normalizeVehicle(patch), defaultVehicles);
    const saved = updatedList.find(v => String(v.id) === String(vehicle.id));
    if (saved && ['vender', 'devolver', 'arquivar', 'preparar'].includes(action)) {
      syncVehicleChangeToOlx(storeKey, saved, 'pause');
    }
    return updatedList;
  },

  async toggleDepositReceipt(storeKey, vehicle, nextValue, defaultVehicles = []) {
    if (!vehicle) return this.getAll(storeKey, defaultVehicles);
    const current = vehicle.reservation_data && typeof vehicle.reservation_data === 'object' ? vehicle.reservation_data : {};
    const hasReceipt = Boolean(nextValue);
    const nextReservation = {
      ...current,
      has_deposit_receipt: hasReceipt,
      ...(hasReceipt
        ? { deposit_receipt_marked_at: current.deposit_receipt_marked_at || new Date().toISOString() }
        : { deposit_receipt_marked_at: undefined, deposit_receipt_code: undefined })
    };
    return this.saveVehicle(storeKey, { ...vehicle, reservation_data: nextReservation }, defaultVehicles);
  },

  canDeleteVehicle(storeKey, vehicle) {
    if (isRemote) return { blocked: false, reasons: [] };
    const expenses = storeSync.getRecords(storeKey, 'expenses') || [];
    const leads = storeSync.getLeads(storeKey);
    const contracts = [
      ...(storeSync.getRecords(storeKey, 'contracts') || []),
    ];
    let consignments = [];
    try {
      const rawConsign = JSON.parse(globalThis.localStorage?.getItem(`store_tool_samples_${storeKey}`) || '{}');
      consignments = Array.isArray(rawConsign?.consignments) ? rawConsign.consignments : [];
    } catch { /* ignora */ }
    return checkVehicleHistoryLinks(vehicle, { expenses, leads, contracts, consignments });
  },

  async deleteVehicle(storeKey, vehicle, defaultVehicles = []) {
    if (!isRemote) {
      const check = this.canDeleteVehicle(storeKey, vehicle);
      if (check.blocked) {
        const err = new Error('Exclusão definitiva bloqueada: este veículo possui histórico vinculado. Utilize "Arquivar / Inativar".');
        err.reasons = check.reasons;
        err.code = 'HISTORY_BLOCKED';
        throw err;
      }
    }
    return storeSync.deleteVehicle(storeKey, vehicle.id, defaultVehicles);
  },

  async duplicateVehicle(storeKey, vehicle, defaultVehicles = []) {
    const copy = {
      ...vehicle,
      id: undefined,
      internal_code: undefined,
      plate: '',
      chassis: '',
      renavam: '',
      lifecycle_status: 'em_preparacao',
      status: 'em_preparacao',
      is_published: 0,
      entry_date: toStoreIsoDate(),
      data_entrada: toStoreIsoDate(),
      title: `${vehicle.title || vehicle.nome} (Cópia)`.slice(0, 120),
      createdAt: new Date().toISOString()
    };
    delete copy.id;
    return this.saveVehicle(storeKey, copy, defaultVehicles);
  }
};
