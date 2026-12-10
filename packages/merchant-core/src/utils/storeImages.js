/**
 * packages/merchant-core/src/utils/storeImages.js
 * Segurança de imagens no navegador: recusa SVG, limita tamanho e converte para WebP
 * via Canvas (removendo metadados EXIF/GPS antes do envio ou armazenamento local).
 */

const ALLOWED_RASTER_TYPES = new Set(['image/webp', 'image/png', 'image/jpeg']);
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const SLOT_MAX_DIMENSIONS = {
  logo: 512,
  favicon: 128,
  cover: 1600,
  gallery: 1280
};

export function validateStoreImageFile(file) {
  if (!file) return 'Selecione um arquivo de imagem.';
  const lowerName = String(file.name || '').toLowerCase();
  const mime = String(file.type || '').toLowerCase();
  if (mime.includes('svg') || lowerName.endsWith('.svg')) {
    return 'Formato SVG não é permitido. Envie uma imagem WebP, PNG ou JPEG.';
  }
  if (!ALLOWED_RASTER_TYPES.has(mime)) {
    return `Formato não aceito (${file.name || 'arquivo'}). Envie apenas WebP, PNG ou JPEG.`;
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return 'Imagem acima do limite máximo de 8 MB.';
  }
  return '';
}

export function convertStoreImageToWebp(file, slot = 'gallery', quality = 0.85) {
  const validationError = validateStoreImageFile(file);
  if (validationError) return Promise.reject(new Error(validationError));

  const maxDim = SLOT_MAX_DIMENSIONS[slot] || 1280;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo de imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem inválido ou corrompido.'));
      img.onload = () => {
        try {
          if (!img.width || !img.height) throw new Error('Dimensões inválidas na imagem.');
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const width = Math.max(1, Math.round(img.width * scale));
          const height = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Contexto gráfico indisponível para processar a imagem.');
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const webpUrl = canvas.toDataURL('image/webp', quality);
          resolve(webpUrl.startsWith('data:image/webp') ? webpUrl : canvas.toDataURL('image/png'));
        } catch (err) {
          reject(err);
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
