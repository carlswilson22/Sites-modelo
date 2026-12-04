export function validateTradePhotos(photos) {
  if (photos == null) return [];
  if (!Array.isArray(photos) || photos.length > 4 || photos.some(photo => typeof photo !== 'string' || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(photo) || photo.length > 2800000)) throw new Error('As fotos da avaliação são inválidas ou excedem o limite permitido.');
  return photos;
}
