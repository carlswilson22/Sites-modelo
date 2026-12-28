import React, { useMemo, useState } from 'react';
import { QrCode, X, Copy, Printer, Check } from 'lucide-react';
import { PortalModal } from '../common/PortalModal';
import { encodeQr, qrSvgMarkup } from '../../utils/qrCode';
import { formatVehicleDisplayName } from '../../utils/inventoryLifecycle';

export function VehicleQrModal({ open, vehicle, url = '', onClose, onPrint }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const qr = useMemo(() => {
    if (!open || !url) return null;
    try {
      return encodeQr(url);
    } catch (failure) {
      return { error: failure.message || 'Não foi possível gerar o QR Code.' };
    }
  }, [open, url]);

  const svg = useMemo(() => {
    if (!qr || qr.error) return '';
    return qrSvgMarkup(qr, { size: 232, title: `QR Code de pátio de ${formatVehicleDisplayName(vehicle)}` });
  }, [qr, vehicle]);

  const handleCopy = async () => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
      setCopied(true);
      setError('');
    } catch {
      setError('Não foi possível copiar automaticamente. Selecione o endereço abaixo.');
    }
  };

  return (
    <PortalModal
      open={open}
      onClose={onClose}
      ariaLabel="QR Code de pátio"
      panelClassName="my-4 w-full max-w-md overflow-hidden rounded-2xl border border-[#d8bd85] bg-[#fffaf0] text-[#4a3413] shadow-2xl"
      dialogProps={{ 'data-vehicle-qr-modal': '' }}
    >
            <div className="flex items-center justify-between gap-3 border-b border-[#e8d5a8] bg-[#fdf3df] p-4">
              <h2 className="flex items-center gap-2 text-base font-bold">
                <QrCode className="h-5 w-5 text-[#7a4a12]" aria-hidden="true" />
                QR Code de pátio
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar QR Code de pátio"
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-[#d8bd85] bg-white text-[#6b4310] hover:bg-[#f7e7c6]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 p-4">
              <p className="text-xs text-[#7a5a2e]">
                {formatVehicleDisplayName(vehicle)} · aponte a câmera para abrir o anúncio com rastreio de pátio.
              </p>

              {qr?.error && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800">{qr.error}</p>}
              {error && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}

              {svg && (
                <div
                  data-vehicle-qr-image
                  className="mx-auto w-fit rounded-xl border border-[#e2cfa4] bg-white p-3"
                  dangerouslySetInnerHTML={{ __html: svg }}
                />
              )}

              <p data-vehicle-qr-url className="break-all rounded-xl border border-[#e8d5a8] bg-white p-2.5 text-[11px] text-[#5b3a12]">{url}</p>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#d8bd85] bg-white px-3 py-2 text-xs font-semibold text-[#6b4310] hover:bg-[#fdf3df]"
                >
                  {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                  {copied ? 'Link copiado' : 'Copiar link'}
                </button>
                <button
                  type="button"
                  onClick={onPrint}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#7a4a12] px-4 py-2 text-xs font-semibold text-[#fff8ea] hover:bg-[#5f3a0e]"
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  Imprimir cartão
                </button>
              </div>
            </div>
    </PortalModal>
  );
}
