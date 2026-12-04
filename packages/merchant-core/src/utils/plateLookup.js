// Dados fictícios para demonstrar o cadastro, sem conexão a bases oficiais.
const samples = {
  ABC1234: { plate: 'ABC1234', title: 'Toyota Corolla Cross', marca: 'Toyota', version: '2.0 XRE DirectShift', category: 'suv', year: '2023/2024', transmission: 'Automático', fuel: 'Flex', color: 'Branco', doors: 4, engine: '2.0', power: '177 cv', referencePrice: 142500, checks: { theft: 'Nenhum registro', restrictions: 'Nenhuma pendência', auction: 'Sem histórico' } },
  BRA2E19: { plate: 'BRA2E19', title: 'Chevrolet Tracker', marca: 'Chevrolet', version: '1.2 Turbo Premier', category: 'suv', year: '2023/2023', transmission: 'Automático', fuel: 'Flex', color: 'Azul', doors: 4, engine: '1.2 Turbo', power: '133 cv', referencePrice: 119900, checks: { theft: 'Nenhum registro', restrictions: 'Pendência administrativa', auction: 'Sem histórico' } },
};

export const normalizePlate = value => String(value ?? '').toUpperCase().replace(/[\s-]/g, '');
export const isValidPlate = value => /^[A-Z]{3}(?:\d{4}|\d[A-Z]\d{2})$/.test(normalizePlate(value));
export const lookupDemoPlate = value => {
  const sample = samples[normalizePlate(value)];
  return sample ? { ...sample, checks: { ...sample.checks } } : null;
};
export const findVehicleByPlate = (vehicles, plate, excludeId = null) => {
  const normalized = normalizePlate(plate);
  if (!normalized) return undefined;
  return vehicles.find(vehicle => vehicle.id !== excludeId && normalizePlate(vehicle.plate) === normalized);
};
export const applyPlateSample = (vehicle, sample) => {
  const { referencePrice, checks, ...data } = sample;
  return { ...vehicle, ...data };
};
