// Dados para preencher o comparador dos veículos de exemplo; não são consultas oficiais.
export function addDemoComparisonData(vehicle, index = 0) {
  const price = Number(vehicle.preco ?? vehicle.price) || 0;
  const sports = vehicle.categoria === 'esportivo' || vehicle.category === 'esportivo';
  return {
    ...vehicle,
    demoComparison: {
      identity: { id: String(vehicle.id), name: vehicle.title ?? vehicle.nome },
      referencePrice: Number(vehicle.fipeReferencia) || Math.round(price * (0.95 + (index % 4) * 0.02) / 100) * 100,
      dossieOficial: {
        leilao: false, sinistros: [], recallPendente: false, quilometragemAutentica: true,
        proprietarios: (index % 2) + 1, dataUltimaRevisao: `${String(8 + index).padStart(2, '0')}/03/2026`,
        cidadeRegistro: 'Brasília - DF', documentacao: 'Regular (simulação)', debitos: 0,
      },
      laudoCautelar: { status: 'Aprovado em simulação', estrutura: 'Sem ressalvas na simulação', pintura: 'Condição ilustrativa', mecanica: 'Revisão ilustrativa' },
      fichaTecnica: {
        consumoUrbano: sports ? '7,0 km/l (simulação)' : '10,5 km/l (simulação)',
        consumoRodoviario: sports ? '9,5 km/l (simulação)' : '13,0 km/l (simulação)',
        portaMalas: sports ? '200 litros (simulação)' : '400 litros (simulação)',
        airbags: '6 airbags (simulação)',
      },
      tcoEstimadoAnual: { total: Math.round(price * 0.065 / 100) * 100 },
    },
  };
}

const missing = value => value == null || value === '' || (typeof value === 'string' && /^não informad[oa]s?$/i.test(value.trim()));
const fillMissing = (actual, example) => {
  const current = actual && typeof actual === 'object' && !Array.isArray(actual) ? actual : {};
  const fallback = example && typeof example === 'object' && !Array.isArray(example) ? example : {};
  return Object.fromEntries([...new Set([...Object.keys(fallback), ...Object.keys(current)])].map(key => [key, missing(current[key]) ? fallback[key] : current[key]]));
};

// Apenas anúncios originais de exemplo recebem dados simulados, inclusive após edição.
export function demoComparisonVehicle(vehicle) {
  const data = vehicle.demoComparison;
  const identity = data?.identity;
  const example = !vehicle.createdAt && identity
    && identity.id === String(vehicle.id) && identity.name === (vehicle.title ?? vehicle.nome) ? data : null;
  if (!example) return vehicle;
  return {
    ...vehicle,
    fipeReferencia: missing(vehicle.fipeReferencia) ? example.referencePrice : vehicle.fipeReferencia,
    dossieOficial: fillMissing(vehicle.dossieOficial, example.dossieOficial),
    laudoCautelar: fillMissing(vehicle.laudoCautelar, example.laudoCautelar),
    fichaTecnica: fillMissing(vehicle.fichaTecnica, example.fichaTecnica),
    tcoEstimadoAnual: fillMissing(vehicle.tcoEstimadoAnual, example.tcoEstimadoAnual),
    isDemoComparison: true,
  };
}
