import React from 'react';
import { CalendarDays, Check, Gauge, Palette } from 'lucide-react';
import { vehicleCardFacts } from '../../utils/storeExperience';

export const MAX_CARD_OPTIONS = 2;

/**
 * Corpo compartilhado de especificações dos cards de vitrine (classic, workspace e editorial).
 * Organiza os dados em 3 camadas limpas sobre o fundo padrão do card, sem pílulas ou caixas coloridas.
 */
export function VehicleCardDetails({ vehicle, themeVariant = '', maxOptions = MAX_CARD_OPTIONS }) {
  const mileage = vehicle.km == null ? 'Não informado' : `${Number(vehicle.km).toLocaleString('pt-BR')} km`;
  const essentialFacts = [
    { label: 'Ano', value: vehicle.ano || vehicle.year || 'Não informado', Icon: CalendarDays },
    { label: 'Quilometragem', value: mileage, Icon: Gauge },
    { label: 'Cor', value: vehicle.cor || vehicle.color || 'Não informada', Icon: Palette },
  ];

  const techFacts = vehicleCardFacts(vehicle);
  const visibleTechFacts = techFacts.filter(fact => fact.value !== 'Não informado');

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
  const extraOptionsCount = Math.max(0, uniqueOptions.length - visibleOptions.length);

  return (
    <div
      data-card-details
      className="mt-3 space-y-2.5 border-t pt-3"
      style={{ borderColor: 'var(--store-border)', color: 'var(--store-copy)' }}
    >
      {/* Camada 1 — Dados essenciais em faixa única horizontal sem fundo ou caixas */}
      <dl
        data-card-layer="essential"
        className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs leading-snug"
        style={{ color: 'var(--store-ink)' }}
      >
        {essentialFacts.map(({ label, value, Icon }, index) => (
          <div key={label} className="inline-flex max-w-full items-center gap-1.5 whitespace-nowrap">
            {index > 0 && (
              <span aria-hidden="true" className="mr-0.5 text-[10px]" style={{ color: 'var(--store-copy)' }}>
                •
              </span>
            )}
            <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--store-copy)' }} />
            <dt className="sr-only">{label}</dt>
            <dd title={String(value)} className="truncate font-semibold">
              {value}
            </dd>
          </div>
        ))}
      </dl>

      {/* Camada 2 — Resumo técnico em linha contínua simples */}
      <dl
        data-card-layer="technical"
        className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs leading-relaxed"
        style={{ color: 'var(--store-copy)' }}
      >
        {techFacts.map(fact => {
          const isMissing = fact.value === 'Não informado';
          const visibleIndex = visibleTechFacts.findIndex(item => item.label === fact.label);
          return (
            <div key={fact.label} className={isMissing ? 'sr-only' : 'inline-flex items-center gap-1.5 whitespace-nowrap'}>
              {!isMissing && visibleIndex > 0 && <span aria-hidden="true">·</span>}
              <dt className="sr-only">{fact.label}</dt>
              <dd className="font-medium">{fact.value}</dd>
            </div>
          );
        })}
      </dl>

      {/* Camada 3 — Opcionais em lista vertical compacta sem pílulas */}
      {visibleOptions.length > 0 && (
        <div data-card-layer="options" className="space-y-1 pt-0.5">
          <ul
            aria-label="Opcionais em destaque"
            className="space-y-1 text-xs leading-snug"
            style={{ color: 'var(--store-copy)' }}
          >
            {visibleOptions.map(option => (
              <li key={option} className="flex items-start gap-2 text-left">
                <Check aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: 'var(--store-copy)' }} />
                <span className="min-w-0 break-words">{option}</span>
              </li>
            ))}
          </ul>
          {extraOptionsCount > 0 && (
            <p className="pl-[22px] text-[11px] font-medium" style={{ color: 'var(--store-copy)' }}>
              +{extraOptionsCount} {extraOptionsCount === 1 ? 'item no anúncio' : 'itens no anúncio'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
