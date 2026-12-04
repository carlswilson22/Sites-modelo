const REQUIRED_TEXT = {
  marca: ['Marca', 60], title: ['Modelo / título', 120], version: ['Versão', 120],
  category: ['Categoria', 30], transmission: ['Câmbio', 40], fuel: ['Combustível', 40],
  color: ['Cor', 40], engine: ['Motor', 60], power: ['Potência', 40],
};

// Os mesmos limites numéricos do servidor, com campos essenciais obrigatórios no painel.
export function validateVehicleForm(vehicle, currentYear = new Date().getFullYear()) {
  const errors = {};
  for (const [field, [label, max]] of Object.entries(REQUIRED_TEXT)) {
    const value = String(vehicle[field] ?? '').trim();
    if (!value) errors[field] = `Informe ${label.toLowerCase()}.`;
    else if (value.length > max) errors[field] = `${label} deve ter no máximo ${max} caracteres.`;
  }
  if (!errors.power && !/\d/.test(String(vehicle.power))) errors.power = 'Informe a potência com um valor numérico, por exemplo 133 cv.';
  const year = String(vehicle.year ?? '').trim();
  const match = /^(\d{4})(?:\/(\d{4}))?$/.exec(year);
  if (!match || [match[1], match[2]].filter(Boolean).some(value => Number(value) < 1886 || Number(value) > currentYear + 2)) {
    errors.year = `Informe um ano válido em AAAA ou AAAA/AAAA, até ${currentYear + 2}.`;
  } else if (match[2] && Number(match[2]) < Number(match[1])) {
    errors.year = 'O ano do modelo não pode ser anterior ao ano de fabricação.';
  }
  const numeric = value => value !== null && value !== undefined && String(value).trim() !== '' && Number.isFinite(Number(value));
  const price = Number(vehicle.price);
  if (!numeric(vehicle.price) || price <= 0 || price > 100000000 || !/^\d+(?:\.\d{1,2})?$/.test(String(vehicle.price))) {
    errors.price = 'Informe um preço entre R$ 0,01 e R$ 100.000.000, com até duas casas decimais.';
  }
  const km = Number(vehicle.km);
  if (!numeric(vehicle.km) || !Number.isInteger(km) || km < 0 || km > 3000000) errors.km = 'Informe a quilometragem inteira entre 0 e 3.000.000 km.';
  const doors = Number(vehicle.doors);
  if (!numeric(vehicle.doors) || !Number.isInteger(doors) || doors < 1 || doors > 10) errors.doors = 'Informe uma quantidade de portas entre 1 e 10.';
  if (!['proprio', 'consignado', 'parceiro'].includes(vehicle.ownership_type)) errors.ownership_type = 'Selecione o tipo de estoque.';
  if (!['disponivel', 'reservado', 'vendido'].includes(vehicle.status)) errors.status = 'Selecione a situação de venda.';
  if (String(vehicle.notes ?? '').length > 2000) errors.notes = 'A descrição deve ter no máximo 2.000 caracteres.';
  return errors;
}

export function normalizeVehicleForm(vehicle) {
  const result = { ...vehicle };
  for (const field of [...Object.keys(REQUIRED_TEXT), 'year', 'notes']) result[field] = String(result[field] ?? '').trim();
  for (const field of ['price', 'km', 'doors']) result[field] = Number(result[field]);
  return result;
}
