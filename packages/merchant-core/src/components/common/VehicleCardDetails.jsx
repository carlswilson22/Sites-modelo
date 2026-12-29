import React from 'react';

export const MAX_CARD_OPTIONS = 4;

/**
 * Corpo compartilhado de especificações dos cards de vitrine (classic, workspace e editorial).
 * Exibe os 4 dados principais (Ano, Quilometragem, Câmbio e Combustível) em grade 2x2 limpa,
 * sem fundo cinza/pílulas nem ícones, seguido dos opcionais em destaque.
 */
export function VehicleCardDetails({ vehicle, themeVariant = '', maxOptions = MAX_CARD_OPTIONS }) {
  const mileage = vehicle.km == null ? 'Não informado' : `${Number(vehicle.km).toLocaleString('pt-BR')} km`;
  const essentialFacts = [
    { label: 'Ano', value: vehicle.ano || vehicle.year || 'Não informado', nowrap: true },
    { label: 'Quilometragem', value: mileage, nowrap: true },
    { label: 'Câmbio', value: vehicle.cambio || vehicle.transmission || 'Não informado', nowrap: false },
    { label: 'Combustível', value: vehicle.combustivel || vehicle.fuel || 'Não informado', nowrap: false },
  ];

  const rawFeatures = Array.isArray(vehicle.opcionais)
    ? vehicle.opcionais
    : Array.isArray(vehicle.features)
      ? vehicle.features
      : [];

  const isEditorial = themeVariant === 'editorial'
    || (typeof document !== 'undefined' && document.querySelector('[data-store-theme]')?.getAttribute('data-store-theme') === 'editorial');

  const uniqueOptions = [...new Set(
    rawFeatures
      .filter(value => typeof value === 'string')
      .map(value => value.trim())
      .filter(Boolean)
      .filter(value => (!isEditorial || !/blindag|blindad|armor/i.test(value)))
  )];

  const visibleOptions = uniqueOptions.slice(0, maxOptions);

  return (
    <div
      data-card-details
      className="mt-2 space-y-2 border-t pt-2"
      style={{ borderColor: 'var(--store-border)', color: 'var(--store-copy)' }}
    >
      {/* Bloco principal 2x2 sem fundo cinza e sem ícones */}
      <dl
        data-card-layer="essential"
        className="grid w-fit max-w-full grid-cols-2 gap-x-5 gap-y-1 text-xs leading-snug"
        style={{ color: 'var(--store-ink)' }}
      >
        {essentialFacts.map(({ label, value, nowrap }) => (
          <div key={label} className={`min-w-0 ${nowrap ? 'whitespace-nowrap' : 'break-words'}`}>
            <dt className="sr-only">{label}</dt>
            <dd title={String(value)} className="font-medium">
              {value}
            </dd>
          </div>
        ))}
      </dl>

      {/* Opcionais em lista vertical compacta sem pílulas nem ícones de verificado */}
      {visibleOptions.length > 0 && (
        <div data-card-layer="options" className="border-t pt-1.5" style={{ borderColor: 'var(--store-border)' }}>
          <ul
            aria-label="Opcionais em destaque"
            className="space-y-0.5 text-xs leading-snug"
            style={{ color: 'var(--store-copy)' }}
          >
            {visibleOptions.map(option => (
              <li key={option} className="text-left break-words">
                {option}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
