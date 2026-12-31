/**
 * packages/merchant-core/src/components/common/PortalModal.jsx
 * Renderiza modais diretamente em document.body para garantir overlay integral sobre toda a viewport,
 * evitando cortes por transform/overflow em contêineres pais mesmo com rolagem.
 */
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { resolveThemeVariant } from '../../utils/storeCapabilities';
import { MerchantModalTransition } from './MerchantModalTransition';

function detectActivePanelTheme(explicitTheme) {
  if (explicitTheme) return resolveThemeVariant('', explicitTheme);
  if (typeof document !== 'undefined') {
    const panelEl = document.querySelector('[data-merchant-panel]:not([data-portal-modal-backdrop])');
    const domTheme = panelEl?.getAttribute('data-merchant-theme');
    if (domTheme) return resolveThemeVariant('', domTheme);
  }
  return resolveThemeVariant('', undefined);
}

export function PortalModal({
  open,
  onClose,
  ariaLabel,
  ariaLabelledBy,
  children,
  maxWidthClass = 'max-w-lg',
  panelClassName,
  dialogProps = {},
  closeOnBackdrop = true,
  themeVariant
}) {
  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = event => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  const boxClass = panelClassName || `my-4 w-full ${maxWidthClass} rounded-2xl border border-[#e8d5a8] bg-[#fffaf0] text-[#4a3413] shadow-2xl`;
  const resolvedTheme = detectActivePanelTheme(themeVariant);

  const content = (
    <MerchantModalTransition open={open}>
      {open ? (
        <div
          data-portal-modal-backdrop
          data-merchant-panel=""
          data-merchant-theme={resolvedTheme}
          onClick={event => {
            if (closeOnBackdrop && event.target === event.currentTarget) onClose?.();
          }}
          className="fixed inset-0 z-[95] flex items-start sm:items-center justify-center overflow-y-auto bg-black/55 p-4 backdrop-blur-[1px]"
          style={{ position: 'fixed', inset: 0, width: '100vw', height: '100dvh', minHeight: '100vh' }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel}
            aria-labelledby={ariaLabelledBy}
            {...dialogProps}
            className={boxClass}
          >
            {children}
          </div>
        </div>
      ) : null}
    </MerchantModalTransition>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(content, document.body);
  }
  return content;
}
