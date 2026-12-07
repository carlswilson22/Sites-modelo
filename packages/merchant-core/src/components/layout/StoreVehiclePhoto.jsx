import React from 'react';
import { VehicleImage } from '../common/VehicleImage';

export function StoreVehiclePhoto({ vehicle, storeName, imageClassName }) {
  if (!vehicle) return null;
  return <figure data-store-photo={vehicle.id}>
    <VehicleImage src={vehicle.imagemPrincipal} alt={`${vehicle.nome} · ${storeName}`} loading="lazy" width={1200} height={800} className={imageClassName || 'w-full aspect-[3/2] object-cover rounded-2xl border border-slate-700'} />
  </figure>;
}
