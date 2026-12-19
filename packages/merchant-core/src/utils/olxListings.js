/** Regras de anúncio da Central OLX: status, pré-validação, divergência de preço e filtros. */
import { normalizeOlxSettings } from './olxSettings.js';
import { getDaysInStock, vehicleLifecycleStatus, vehicleOwnershipType } from './vehicles.js';

export const listingStatusLabels = {
  nao_publicado: 'Não publicado',
  publicando: 'Publicando',
  publicado: 'Publicado',
  desatualizado: 'Desatualizado',
  pausado: 'Pausado',
  erro: 'Com erro',
};

export const OLX_STATUS_FILTERS = [
  { id: 'todos', label: 'Todos' },
  { id: 'publicado', label: 'Publicados' },
  { id: 'nao_publicado', label: 'Não publicados' },
  { id: 'desatualizado', label: 'Desatualizados' },
  { id: 'pausado', label: 'Pausados/Vendidos' },
  { id: 'erro', label: 'Com erro' },
];

const pick = (vehicle, ...names) => {
  for (const name of names) {
    const value = vehicle?.[name];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return '';
};

export const vehicleId = vehicle => String(vehicle?.id ?? '');
export const vehicleTitle = vehicle => String(pick(vehicle, 'title', 'nome') || 'Veículo do estoque');
export const vehicleVersion = vehicle => String(pick(vehicle, 'version', 'versao') || '');
export const vehiclePrice = vehicle => Number(pick(vehicle, 'price', 'preco')) || 0;
export const vehicleKm = vehicle => Math.max(0, Number(pick(vehicle, 'km')) || 0);
export const vehicleYear = vehicle => String(pick(vehicle, 'year', 'ano') || '');
export const vehiclePlate = vehicle => String(pick(vehicle, 'plate', 'placa') || '');
export const vehicleDaysInStock = vehicle => getDaysInStock(vehicle) ?? 0;
export const vehicleStatus = vehicle => vehicleLifecycleStatus(vehicle);
export const vehicleOrigin = vehicle => ({ proprio: 'Próprio', consignado: 'Consignado', parceiro: 'Parceiro' }[vehicleOwnershipType(vehicle)] || 'Próprio');
export const vehiclePhotos = vehicle => (Array.isArray(vehicle?.photos) ? vehicle.photos : Array.isArray(vehicle?.imagens) ? vehicle.imagens : []);
export const vehicleUpdatedAt = vehicle => Date.parse(vehicle?.updatedAt || vehicle?.updated_at || '') || 0;

export function listingStatus(vehicle, listing) {
  if (!listing) return 'nao_publicado';
  if (listing.status === 'erro' || listing.status === 'publicando' || listing.status === 'pausado') return listing.status;
  const changed = Number(listing.price) !== vehiclePrice(vehicle)
    || Number(listing.photoCount) !== vehiclePhotos(vehicle).length
    || vehicleUpdatedAt(vehicle) > (Date.parse(listing.syncedAt) || 0);
  return changed ? 'desatualizado' : 'publicado';
}

export function listingPriceDivergence(vehicle, listing) {
  const stockPrice = vehiclePrice(vehicle);
  if (!listing) return { diverged: false, stockPrice, publishedPrice: null };
  const publishedPrice = Number(listing.price) || 0;
  return { diverged: stockPrice !== publishedPrice, stockPrice, publishedPrice };
}

export function listingCompleteness(vehicle, settings) {
  const config = normalizeOlxSettings(settings);
  const pending = [];
  if (!vehicleTitle(vehicle) || vehicleTitle(vehicle) === 'Veículo do estoque') pending.push({ key: 'title', label: 'informe o título' });
  if (!String(pick(vehicle, 'notes', 'descricao') || '').trim()) pending.push({ key: 'description', label: 'informe a descrição' });
  if (!(vehiclePrice(vehicle) > 0)) pending.push({ key: 'price', label: 'informe o preço' });
  if (!vehicleYear(vehicle)) pending.push({ key: 'year', label: 'informe o ano-modelo' });
  if (!(vehicleKm(vehicle) > 0)) pending.push({ key: 'km', label: 'informe a quilometragem' });
  if (!String(pick(vehicle, 'transmission', 'cambio') || '').trim()) pending.push({ key: 'transmission', label: 'informe o câmbio' });
  if (!String(pick(vehicle, 'fuel', 'combustivel') || '').trim()) pending.push({ key: 'fuel', label: 'informe o combustível' });
  if (!String(pick(vehicle, 'color', 'cor') || '').trim()) pending.push({ key: 'color', label: 'informe a cor' });
  const photos = vehiclePhotos(vehicle).filter(photo => !String(photo).includes('placeholder'));
  if (photos.length < config.minPhotos) pending.push({ key: 'photos', label: `adicione ao menos ${config.minPhotos} fotos` });
  if (['vendido', 'reservado', 'devolvido', 'arquivado', 'em_preparacao'].includes(vehicleStatus(vehicle))) pending.push({ key: 'status', label: 'o veículo precisa estar Disponível' });
  return { ready: pending.length === 0, pending };
}

export function filterListings(vehicles, hub, { status = 'todos', query = '' } = {}) {
  const term = String(query || '').trim().toLowerCase();
  return (vehicles || []).filter(vehicle => {
    const current = listingStatus(vehicle, hub?.listings?.[vehicleId(vehicle)]);
    if (status !== 'todos' && current !== status) return false;
    if (!term) return true;
    return [vehicleTitle(vehicle), vehicleVersion(vehicle), vehiclePlate(vehicle), vehicleYear(vehicle), vehicleId(vehicle)]
      .some(value => String(value).toLowerCase().includes(term));
  });
}

export function listingMetrics(listing) {
  return {
    views: Number(listing?.views) || 0,
    clicks: Number(listing?.clicks) || 0,
    favorites: Number(listing?.favorites) || 0,
    leads: Number(listing?.leads) || 0,
  };
}
