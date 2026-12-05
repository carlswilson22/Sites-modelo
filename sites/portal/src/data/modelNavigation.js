export function findSelectedModel(search, models) {
  const id = new URLSearchParams(search).get('modelo');
  return models.find(model => model.id === id && model.status === 'available') || null;
}

// Compatibilidade com os links antigos do portal, agora sem página intermediária.
export function legacyModelHref(base, search, hash, models) {
  const model = findSelectedModel(search, models);
  if (!model) return null;
  const params = new URLSearchParams(search);
  params.delete('modelo');
  const remaining = params.toString();
  return `${base}${model.path}${remaining ? `?${remaining}` : ''}${hash || ''}`;
}
