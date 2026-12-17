/** Classes compartilhadas da Central OLX, alinhadas ao tema creme/âmbar do painel. */
export const olxCard = 'rounded-2xl border border-[#e8d5a8] bg-white p-5';
export const olxPrimary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#7a4a12] px-4 text-sm font-bold text-[#fff8ea] transition hover:bg-[#5f3a0e] disabled:opacity-50';
export const olxSecondary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#d8bd85] bg-[#fdf3df] px-3 text-sm font-semibold text-[#6b4310] transition hover:bg-[#f7e7c6] disabled:opacity-50';
export const olxGhost = 'inline-flex min-h-9 items-center gap-2 rounded-lg border border-[#e2cfa4] bg-white px-2.5 text-xs font-semibold text-[#6b4310] transition hover:bg-[#fdf3df] disabled:opacity-50';
export const olxField = 'mt-1 w-full rounded-xl border border-[#e2cfa4] bg-white px-3 py-2.5 text-sm text-[#4a3413] outline-none focus:border-[#a9702a] focus:ring-2 focus:ring-[#e8d5a8]';
export const olxTabActive = 'border-[#7a4a12] bg-[#7a4a12] text-[#fff8ea]';
export const olxTabIdle = 'border-[#d8bd85] bg-white text-[#6b4310] hover:bg-[#fdf3df]';

export const olxStatusStyle = {
  nao_publicado: 'bg-[#f4ead2] text-[#6b4310]',
  publicando: 'bg-[#fdf3df] text-[#8a6a3a]',
  publicado: 'bg-emerald-100 text-emerald-800',
  desatualizado: 'bg-amber-100 text-amber-900',
  pausado: 'bg-[#eee4cf] text-[#6b4310]',
  erro: 'bg-rose-100 text-rose-800',
};

export const olxSlaStyle = { ok: 'bg-emerald-500', warn: 'bg-amber-500', late: 'bg-rose-600' };
export const olxSlaLabel = { ok: 'Dentro do SLA', warn: 'Perto do limite', late: 'Atrasada' };

export const brl = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
export const km = value => `${Number(value || 0).toLocaleString('pt-BR')} km`;
export const time = value => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
};
