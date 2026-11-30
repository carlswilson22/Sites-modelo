import { isPublishedVehicle } from './vehicles.js';

export const hasVehicle360 = dealership => dealership?.features?.vehicle360 === true;

export function selectPublicVehicles(vehicles = [], random = Math.random) {
  const available = vehicles.filter(isPublishedVehicle);
  const candidates = [...available];
  const count = Math.min(2, candidates.length);
  for (let index = 0; index < count; index += 1) {
    const chosen = index + Math.floor(random() * (candidates.length - index));
    [candidates[index], candidates[chosen]] = [candidates[chosen], candidates[index]];
  }
  const featuredIds = new Set(candidates.slice(0, count).map(vehicle => String(vehicle.id)));
  return available.map(vehicle => ({ ...vehicle, destaque: featuredIds.has(String(vehicle.id)) }));
}

export function selectFixedPublicVehicles(vehicles = []) {
  const available = vehicles.filter(isPublishedVehicle);
  const featured = new Set([
    ...available.filter(vehicle => vehicle.destaque),
    ...available.filter(vehicle => !vehicle.destaque),
  ].slice(0, 2));
  return available.map(vehicle => ({ ...vehicle, destaque: featured.has(vehicle) }));
}

export function selectHomeVehicles(vehicles = []) {
  const available = vehicles.filter(isPublishedVehicle);
  return [...available.filter(vehicle => vehicle.destaque), ...available.filter(vehicle => !vehicle.destaque)].slice(0, 6);
}

export function vehicleCardFacts(vehicle = {}) {
  return [
    { label: 'Combustível', value: vehicle.combustivel || vehicle.fuel || 'Não informado' },
    { label: 'Motor', value: vehicle.motor || vehicle.engine || 'Não informado' },
    { label: 'Potência', value: vehicle.potencia || vehicle.power || 'Não informado' },
  ];
}
