// Mantém a digitação em reais legível sem converter centavos em reais inteiros.
export function formatRealInput(value) {
  const text = String(value).trim().replace(/^R\$\s*/i, '').replace(/\s/g, '');
  if (!text) return '';
  if (!/^[\d.]*?(?:,\d{0,2})?$/.test(text)) return null;
  const [integer, fraction] = text.split(',');
  const digits = integer.replace(/\./g, '');
  if (digits.length > 13 || (!digits && fraction === undefined)) return null;
  const grouped = (digits || '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return fraction === undefined ? grouped : `${grouped},${fraction}`;
}

export function parseRealInput(value) {
  const formatted = formatRealInput(value);
  if (formatted === null || formatted === '') return null;
  const amount = Number(formatted.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(amount) ? amount : null;
}
