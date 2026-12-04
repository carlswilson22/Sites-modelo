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
