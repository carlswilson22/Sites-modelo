/**
 * packages/merchant-core/src/hooks/useVehicleSeo.js
 * Aplica no <head> o título, a descrição, o canonical, o Open Graph, o Twitter Card e o
 * JSON-LD do veículo em exibição. Ao desmontar (ou trocar de veículo), restaura o estado anterior.
 */
import { useEffect } from 'react';
import { buildVehicleSeo } from '../utils/vehicleSeo';

const MANAGED = 'data-vehicle-seo-managed';

function setMeta(attribute, key, content) {
  if (!content) return;
  let tag = document.head.querySelector(`meta[${attribute}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attribute, key);
    tag.setAttribute(MANAGED, 'true');
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function setLink(rel, href) {
  if (!href) return;
  let tag = document.head.querySelector(`link[rel="${rel}"]`);
  if (!tag) {
    tag = document.createElement('link');
    tag.setAttribute('rel', rel);
    tag.setAttribute(MANAGED, 'true');
    document.head.appendChild(tag);
  }
  tag.setAttribute('href', href);
}

function setJsonLd(payload) {
  let script = document.head.querySelector('script[type="application/ld+json"][data-vehicle-seo]');
  if (!script) {
    script = document.createElement('script');
    script.setAttribute('type', 'application/ld+json');
    script.setAttribute('data-vehicle-seo', 'true');
    script.setAttribute(MANAGED, 'true');
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(payload);
}

/**
 * @param {object|null} vehicle veículo em exibição; `null` restaura o padrão da página
 * @param {{ baseUrl?: string, storeName?: string, siteName?: string }} options
 */
export function useVehicleSeo(vehicle, options = {}) {
  const { baseUrl = '', storeName = '', siteName = '' } = options;

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const previousTitle = document.title;
    const previousDescription = document.head.querySelector('meta[name="description"]')?.getAttribute('content') || '';

    if (!vehicle) {
      document.title = previousTitle;
      return undefined;
    }

    const origin = typeof window !== 'undefined' && window.location ? window.location.origin : '';
    const seo = buildVehicleSeo(vehicle, { baseUrl, storeName, siteName, origin });
    document.title = seo.title;
    setMeta('name', 'description', seo.description);
    setLink('canonical', seo.canonical);
    for (const [key, value] of Object.entries(seo.og)) setMeta('property', key, value);
    for (const [key, value] of Object.entries(seo.twitter)) setMeta('name', key, value);
    setJsonLd(seo.jsonLd);

    return () => {
      document.title = previousTitle;
      if (previousDescription) setMeta('name', 'description', previousDescription);
      document.head.querySelectorAll(`[${MANAGED}]`).forEach(tag => tag.remove());
    };
  }, [vehicle, baseUrl, storeName, siteName]);
}
