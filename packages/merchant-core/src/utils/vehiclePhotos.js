export const MAX_VEHICLE_PHOTOS = 20;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function validatePhotoFiles(files, existingCount = 0) {
  if (existingCount + files.length > MAX_VEHICLE_PHOTOS) return 'Limite excedido: selecione no máximo 20 fotos por veículo.';
  for (const file of files) {
    if (!ALLOWED_TYPES.includes(file.type)) return `Arquivo inválido (${file.name}). Apenas JPEG, PNG e WebP são aceitos.`;
    if (file.size > MAX_PHOTO_BYTES) return `Arquivo muito pesado (${file.name}). Tamanho máximo: 10MB.`;
  }
  return '';
}

function processPhoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Falha ao ler ${file.name}.`));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error(`A imagem ${file.name} não pôde ser aberta.`));
      image.onload = () => {
        try {
          if (!image.width || !image.height) throw new Error(`A imagem ${file.name} é inválida.`);
          const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(image.width * scale));
          canvas.height = Math.max(1, Math.round(image.height * scale));
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Não foi possível processar a imagem.');
          context.fillStyle = '#ffffff';
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.8));
        } catch (error) { reject(error); }
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// Processa uma imagem por vez e só devolve o lote completo.
export async function processVehiclePhotos(files, existingCount = 0, isCancelled = () => false) {
  const error = validatePhotoFiles(files, existingCount);
  if (error) throw new Error(error);
  const results = [];
  for (const file of files) {
    if (isCancelled()) throw new Error('Processamento de fotos cancelado.');
    results.push(await processPhoto(file));
    if (isCancelled()) throw new Error('Processamento de fotos cancelado.');
  }
  return results;
}

/**
 * Região padrão do borrão de placa, em fração da imagem (0–1).
 * É um retângulo configurável pela loja: não há detecção automática de placa no cliente.
 */
export const DEFAULT_PLATE_REGION = { x: 0.3, y: 0.68, width: 0.4, height: 0.16 };

export function normalizePlateRegion(region = {}) {
  const clamp = value => Math.min(1, Math.max(0, Number(value) || 0));
  const x = clamp(region.x ?? DEFAULT_PLATE_REGION.x);
  const y = clamp(region.y ?? DEFAULT_PLATE_REGION.y);
  const width = Math.min(1 - x, clamp(region.width ?? DEFAULT_PLATE_REGION.width)) || DEFAULT_PLATE_REGION.width;
  const height = Math.min(1 - y, clamp(region.height ?? DEFAULT_PLATE_REGION.height)) || DEFAULT_PLATE_REGION.height;
  return { x, y, width, height };
}

/**
 * Aplica borrão (ou tarja sólida) sobre a região da placa em um data URL.
 * Client-side, sem upload: a imagem original nunca sai do navegador.
 * @param {string} dataUrl imagem em data URL
 * @param {{ region?: object, mode?: 'blur'|'bar', strength?: number }} options
 * @returns {Promise<string>} novo data URL em JPEG
 */
export function blurPlateRegion(dataUrl, options = {}) {
  const { region, mode = 'blur', strength = 12 } = options;
  const area = normalizePlateRegion(region);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onerror = () => reject(new Error('A imagem não pôde ser aberta para o borrão de placa.'));
    image.onload = () => {
      try {
        if (!image.width || !image.height) throw new Error('A imagem é inválida.');
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Não foi possível processar a imagem.');
        context.drawImage(image, 0, 0);
        const px = Math.round(area.x * canvas.width);
        const py = Math.round(area.y * canvas.height);
        const pw = Math.max(1, Math.round(area.width * canvas.width));
        const ph = Math.max(1, Math.round(area.height * canvas.height));
        if (mode === 'bar') {
          context.fillStyle = '#111111';
          context.fillRect(px, py, pw, ph);
        } else {
          const patch = document.createElement('canvas');
          patch.width = pw;
          patch.height = ph;
          const patchContext = patch.getContext('2d');
          if (!patchContext) throw new Error('Não foi possível processar a imagem.');
          patchContext.drawImage(canvas, px, py, pw, ph, 0, 0, pw, ph);
          context.save();
          context.beginPath();
          context.rect(px, py, pw, ph);
          context.clip();
          context.filter = `blur(${Math.max(1, Number(strength) || 12)}px)`;
          context.drawImage(patch, px, py, pw, ph);
          context.restore();
        }
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      } catch (error) { reject(error); }
    };
    image.src = dataUrl;
  });
}

