import { storeSync } from './storeSync';
import { validateStoreRequest } from '../utils/concierge';
import { validateTradePhotos } from '../utils/tradePhotos';

export async function submitTradeInLead(storeKey, data) {
  const contact = validateStoreRequest({ name: data.nome, phone: data.telefone });
  if (!data.consent) throw new Error('Autorize o contato da loja para continuar.');
  if (!String(data.marca || '').trim() || !String(data.modelo || '').trim()) throw new Error('Informe a marca e o modelo do veículo.');
  const photos = validateTradePhotos(data.photos);
  if (storeSync.isRemote && photos.length) throw new Error('Envio de fotos para avaliação indisponível neste ambiente.');
  await storeSync.addLead(storeKey, {
    ...contact, source: 'avaliacao_troca', consent: true, vehicle_title: String(data.interesse || '').trim(),
    trade_photos: photos,
    message: `Veículo na troca: ${data.marca} ${data.modelo} ${data.ano || ''} (${data.km || 'não informado'} km).${data.blindado ? ' Blindado.' : ''} Interesse: ${data.interesse || 'em aberto'}. Observações: ${data.observacoes || 'nenhuma'}`,
  });
}
