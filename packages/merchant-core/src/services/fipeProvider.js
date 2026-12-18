/**
 * packages/merchant-core/src/services/fipeProvider.js
 * Camada desacoplada de referência FIPE.
 * `manual` é o modo em produção hoje: o valor é digitado pelo avaliador.
 * `oficial` fica preparado para a futura API oficial, sem scraping e sem automação de navegador.
 */

export const FIPE_PROVIDERS = {
  manual: { id: 'manual', label: 'Referência manual', badge: 'Referência manual' },
  oficial: { id: 'oficial', label: 'API oficial FIPE', badge: 'API oficial' }
};

export function createFipeProvider({ mode = 'manual', endpoint = '', token = '', fetchImpl } = {}) {
  const provider = FIPE_PROVIDERS[mode] || FIPE_PROVIDERS.manual;

  const describe = () => ({
    id: provider.id,
    label: provider.label,
    badge: provider.badge,
    automatic: provider.id === 'oficial',
    ready: provider.id === 'manual' ? true : Boolean(endpoint && token)
  });

  const assertReady = () => {
    if (provider.id === 'oficial' && !(endpoint && token)) {
      throw new Error('Consulta automática indisponível: configure endpoint e credencial da API oficial FIPE. Use a referência manual.');
    }
  };

  const lookup = async ({ fipeCode, month } = {}) => {
    assertReady();
    if (provider.id === 'manual') {
      return { source: 'manual', automatic: false, fipeCode: fipeCode || '', month: month || '', price: null };
    }
    const request = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!request) throw new Error('Consulta automática indisponível neste ambiente.');
    const url = new URL(endpoint);
    if (fipeCode) url.searchParams.set('code', fipeCode);
    if (month) url.searchParams.set('month', month);
    const response = await request(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) throw new Error(`Consulta FIPE falhou (${response.status}). Use a referência manual.`);
    const payload = await response.json();
    return { source: 'oficial', automatic: true, fipeCode: fipeCode || '', month: month || '', price: Number(payload?.price) || null };
  };

  return { describe, lookup, assertReady };
}

export const fipeProvider = createFipeProvider({ mode: 'manual' });
