/**
 * packages/merchant-core/src/utils/storeCapabilities.js
 * Capacidades e paleta P6 por modelo visual (classic / workspace / editorial).
 */
import { getAccountTheme } from '../components/common/accountThemes.js';

const CAPABILITIES_BY_VARIANT = {
  classic: {
    variant: 'classic',
    supportsArmoring: false,
    actionColor: '#1759b5',
    actionHover: '#0e4494',
    chartAltColor: '#5b94e6',
    urgentColor: '#b3261e',
    inkColor: '#10243e',
    mutedColor: '#415773',
    borderColor: '#a7c6ed'
  },
  workspace: {
    variant: 'workspace',
    supportsArmoring: false,
    actionColor: '#285a76',
    actionHover: '#1e465d',
    chartAltColor: '#6897b2',
    urgentColor: '#b3261e',
    inkColor: '#1d303e',
    mutedColor: '#405565',
    borderColor: '#a8b7c2'
  },
  editorial: {
    variant: 'editorial',
    supportsArmoring: false,
    actionColor: '#8d560d',
    actionHover: '#5f3a0e',
    chartAltColor: '#c9a227',
    urgentColor: '#b3261e',
    inkColor: '#372a19',
    mutedColor: '#614d34',
    borderColor: '#e2bd7d'
  }
};

export function resolveThemeVariant(storeKey = '', explicitVariant = '') {
  if (explicitVariant && CAPABILITIES_BY_VARIANT[explicitVariant]) return explicitVariant;
  if (typeof document !== 'undefined') {
    const domVariant = document.querySelector('[data-merchant-theme]')?.getAttribute('data-merchant-theme')
      || document.querySelector('[data-store-theme]')?.getAttribute('data-store-theme');
    if (domVariant && CAPABILITIES_BY_VARIANT[domVariant]) return domVariant;
  }
  return getAccountTheme(storeKey).variant || 'classic';
}

export function getStoreCapabilities(storeKey = '', explicitVariant = '') {
  const variant = resolveThemeVariant(storeKey, explicitVariant);
  return CAPABILITIES_BY_VARIANT[variant] || CAPABILITIES_BY_VARIANT.classic;
}
