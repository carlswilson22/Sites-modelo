import React, { useEffect, useRef, useState } from 'react';
import { Car, X, Upload } from 'lucide-react';
import { QuickPlateRegistration } from '../common/QuickPlateRegistration';
import { VehiclePhotoInspection } from '../common/VehiclePhotoInspection';
import { isRemote } from '../../services/remote';
import { validateVehicleForm, normalizeVehicleForm } from '../../utils/vehicleFormValidation';
import { MAX_VEHICLE_PHOTOS, processVehiclePhotos } from '../../utils/vehiclePhotos';

// Itens de série padronizados para marcação rápida (E5)
const STANDARD_FEATURES = [
  'Ar-condicionado Digital',
  'Direção Elétrica Progressiva',
  'Central Multimídia com Apple CarPlay / Android Auto',
  'Câmera de Ré com Linhas Guias',
  'Sensor de Estacionamento Traseiro',
  'Controle Eletrônico de Estabilidade (ESP)',
  'Assistente de Partida em Rampas (Hill Assist)',
  'Faróis e Lanternas Full LED',
  'Rodas de Liga Leve Diamantadas',
  'Bancos em Couro com Ajuste de Altura',
  'Chave Presencial com Partida por Botão (Start/Stop)',
  'Airbags Frontais, Laterais e de Cortina',
  'Freios ABS com Distribuição Eletrônica (EBD)',
  'Piloto Automático Adaptativo / Cruise Control'
];

export function VehicleForm({ selectedVehicle, vehicles, tier, error, onClose, onSave }) {
  const [formData, setFormData] = useState(() => selectedVehicle ? {
        plate: selectedVehicle.plate || '',
        marca: selectedVehicle.marca || '',
        title: selectedVehicle.title,
        version: selectedVehicle.version,
        category: selectedVehicle.category || '',
        year: selectedVehicle.year,
        km: selectedVehicle.km,
        transmission: selectedVehicle.transmission,
        fuel: selectedVehicle.fuel,
        color: selectedVehicle.color,
        doors: selectedVehicle.doors || '',
        engine: selectedVehicle.engine || '',
        power: selectedVehicle.power || '',
        price: selectedVehicle.price,
        status: selectedVehicle.status,
        ownership_type: selectedVehicle.ownership_type,
        is_published: selectedVehicle.is_published,
        days_in_stock: selectedVehicle.days_in_stock,
        notes: selectedVehicle.notes || '',
        features: selectedVehicle.features || [],
        tags: selectedVehicle.tags || []
      } : {
        plate: '',
        marca: '',
        title: '',
        version: '',
        category: '',
        year: '',
        km: '',
        transmission: '',
        fuel: '',
        color: '',
        doors: '',
        engine: '',
        power: '',
        price: '',
        status: '',
        ownership_type: '',
        is_published: 1,
        days_in_stock: 0,
        notes: '',
        features: [],
        tags: []
      });
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [photos, setPhotos] = useState([]);
  const [photoReview, setPhotoReview] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [readingPhotos, setReadingPhotos] = useState(false);
  const saveInProgress = useRef(false);
  const errorsRef = useRef(null);
  const readingPhotosRef = useRef(false);
  const photoSession = useRef(0);
  useEffect(() => () => { photoSession.current += 1; }, []);
  const closeForm = () => { photoSession.current += 1; onClose(); };
  useEffect(() => {
    setFormErrors(previous => {
      if (!Object.keys(previous).length) return previous;
      const remaining = validateVehicleForm(formData);
      const next = Object.fromEntries(Object.keys(previous).filter(field => remaining[field]).map(field => [field, remaining[field]]));
      return Object.keys(next).length === Object.keys(previous).length ? previous : next;
    });
  }, [formData]);

  const handleSaveVehicle = async event => {
    event.preventDefault();
    if (saveInProgress.current || readingPhotosRef.current || photoError) return;
    const validationErrors = validateVehicleForm(formData);
    if (Object.keys(validationErrors).length) {
      setFormErrors(validationErrors);
      window.requestAnimationFrame(() => errorsRef.current?.focus());
      return;
    }
    setFormErrors({});
    saveInProgress.current = true;
    setSaving(true);
    try {
      const cleanData = normalizeVehicleForm(formData);
      const vehicle = selectedVehicle ? { ...selectedVehicle, ...cleanData } : {
        ...cleanData,
        ...(photoReview.trim() ? { photo_review: photoReview.trim() } : {}),
        cover_photo: photos[0] || '/images/placeholder-carro.jpg',
        photos: photos.length ? photos : ['/images/placeholder-carro.jpg']
      };
      if (await onSave(vehicle)) closeForm();
    } finally {
      saveInProgress.current = false;
      setSaving(false);
    }
  };

  const addPhotos = async event => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length || readingPhotosRef.current) return;
    const session = photoSession.current;
    readingPhotosRef.current = true;
    setReadingPhotos(true);
    setPhotoError('');
    try {
      const added = await processVehiclePhotos(files, photos.length, () => photoSession.current !== session);
      if (photoSession.current === session) setPhotos(previous => [...new Set([...previous, ...added])]);
    } catch (failure) {
      if (photoSession.current === session) setPhotoError(failure.message || 'Não foi possível processar as fotos.');
    } finally {
      if (photoSession.current === session) {
        readingPhotosRef.current = false;
        setReadingPhotos(false);
      }
    }
  };

  return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 animate-fadeIn">
          <div className="bg-[#0b1324] border border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between">
              <h2 className="font-bold text-white text-base sm:text-lg flex items-center gap-2">
                <Car className="w-5 h-5 text-blue-400" />
                {selectedVehicle ? 'Editar Veículo' : 'Cadastrar Novo Veículo no Estoque'}
              </h2>
              <button
                type="button"
                onClick={closeForm} disabled={saving}
                aria-label="Fechar cadastro de veículo"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form data-vehicle-form onSubmit={handleSaveVehicle} noValidate className="flex-1 overflow-y-auto p-4 sm:p-6">
              <fieldset disabled={saving} className="space-y-5">
              {error && <p role="alert" className="p-3 rounded-xl border border-rose-700 text-rose-200 bg-rose-950/40">{error}</p>}
              {Object.keys(formErrors).length > 0 && <div ref={errorsRef} tabIndex={-1} role="alert" className="p-3 rounded-xl border border-rose-700 text-rose-200 bg-rose-950/40 text-sm"><strong>Revise os campos abaixo:</strong><ul className="list-disc pl-5 mt-1">{Object.values(formErrors).map(message => <li key={message}>{message}</li>)}</ul></div>}
              {!selectedVehicle && <QuickPlateRegistration formData={formData} setFormData={setFormData} vehicles={vehicles} isRemote={isRemote} />}
              <p className="text-xs text-slate-400">Os campos com * são obrigatórios.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="vehicle-brand" className="block text-xs font-semibold text-slate-300 mb-1">Marca *</label>
                  <input id="vehicle-brand" name="marca" type="text" required maxLength={60} aria-invalid={!!formErrors.marca} value={formData.marca} onChange={e => setFormData({ ...formData, marca: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none" placeholder="Ex: Chevrolet" />
                </div>
                <div>
                  <label htmlFor="vehicle-title" className="block text-xs font-semibold text-slate-300 mb-1">Modelo / Título *</label>
                  <input
                    id="vehicle-title" name="title" maxLength={120} aria-invalid={!!formErrors.title}
                    type="text"
                    required
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                    placeholder="Ex: Chevrolet Tracker"
                  />
                </div>

                <div>
                  <label htmlFor="vehicle-version" className="block text-xs font-semibold text-slate-300 mb-1">Versão Completa *</label>
                  <input
                    id="vehicle-version" name="version" required maxLength={120} aria-invalid={!!formErrors.version}
                    type="text"
                    value={formData.version}
                    onChange={(e) => setFormData({ ...formData, version: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                    placeholder="Ex: 1.2 Turbo Premier AT"
                  />
                </div>

                <div>
                  <label htmlFor="vehicle-price" className="block text-xs font-semibold text-slate-300 mb-1">Preço de Venda (R$) *</label>
                  <input
                    id="vehicle-price" name="price" aria-invalid={!!formErrors.price}
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    value={formData.price}
                    onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                    placeholder="119900"
                  />
                </div>

                <div>
                  <label htmlFor="vehicle-year" className="block text-xs font-semibold text-slate-300 mb-1">Ano de fabricação / modelo *</label>
                  <input
                    id="vehicle-year" name="year" required maxLength={9} aria-invalid={!!formErrors.year}
                    type="text"
                    value={formData.year}
                    onChange={(e) => setFormData({ ...formData, year: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                    placeholder="2023/2023"
                  />
                </div>

                <div>
                  <label htmlFor="vehicle-km" className="block text-xs font-semibold text-slate-300 mb-1">Quilometragem (km) *</label>
                  <input
                    id="vehicle-km" name="km" required min="0" max="3000000" step="1" aria-invalid={!!formErrors.km}
                    type="number"
                    value={formData.km}
                    onChange={(e) => setFormData({ ...formData, km: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="vehicle-color" className="block text-xs font-semibold text-slate-300 mb-1">Cor *</label>
                  <input
                    id="vehicle-color" name="color" required maxLength={40} aria-invalid={!!formErrors.color}
                    type="text"
                    value={formData.color}
                    onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="vehicle-category" className="block text-xs font-semibold text-slate-300 mb-1">Categoria *</label>
                  <select id="vehicle-category" name="category" required aria-invalid={!!formErrors.category} value={formData.category} onChange={e => setFormData({ ...formData, category: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none">
                    <option value="">Selecione a categoria</option>
                    {formData.category && !['sedan', 'hatch', 'suv', 'pickup', 'esportivo', 'outro'].includes(formData.category) && <option value={formData.category}>{formData.category}</option>}
                    <option value="sedan">Sedã</option><option value="hatch">Hatch</option><option value="suv">SUV</option><option value="pickup">Picape</option><option value="esportivo">Esportivo</option><option value="outro">Outro</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="vehicle-transmission" className="block text-xs font-semibold text-slate-300 mb-1">Câmbio *</label>
                  <input id="vehicle-transmission" name="transmission" type="text" required maxLength={40} aria-invalid={!!formErrors.transmission} value={formData.transmission} onChange={e => setFormData({ ...formData, transmission: e.target.value })} placeholder="Ex: Automático 6 marchas" className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none" />
                </div>
                <div>
                  <label htmlFor="vehicle-fuel" className="block text-xs font-semibold text-slate-300 mb-1">Combustível *</label>
                  <select id="vehicle-fuel" name="fuel" required aria-invalid={!!formErrors.fuel} value={formData.fuel} onChange={e => setFormData({ ...formData, fuel: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none">
                    <option value="">Selecione o combustível</option>
                    {formData.fuel && !['Flex', 'Gasolina', 'Etanol', 'Diesel', 'Elétrico', 'Híbrido', 'GNV', 'Outro'].includes(formData.fuel) && <option value={formData.fuel}>{formData.fuel}</option>}
                    {['Flex', 'Gasolina', 'Etanol', 'Diesel', 'Elétrico', 'Híbrido', 'GNV', 'Outro'].map(value => <option key={value} value={value}>{value}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="vehicle-doors" className="block text-xs font-semibold text-slate-300 mb-1">Portas *</label>
                  <input id="vehicle-doors" name="doors" type="number" required min="1" max="10" step="1" aria-invalid={!!formErrors.doors} value={formData.doors} onChange={e => setFormData({ ...formData, doors: e.target.value })} className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none" />
                </div>
                <div>
                  <label htmlFor="vehicle-engine" className="block text-xs font-semibold text-slate-300 mb-1">Motor *</label>
                  <input id="vehicle-engine" name="engine" type="text" required maxLength={60} aria-invalid={!!formErrors.engine} value={formData.engine} onChange={e => setFormData({ ...formData, engine: e.target.value })} placeholder="Ex: 1.2 Turbo" className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none" />
                </div>
                <div>
                  <label htmlFor="vehicle-power" className="block text-xs font-semibold text-slate-300 mb-1">Potência *</label>
                  <input id="vehicle-power" name="power" type="text" required maxLength={40} aria-invalid={!!formErrors.power} value={formData.power} onChange={e => setFormData({ ...formData, power: e.target.value })} placeholder="Ex: 133 cv" className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none" />
                </div>
                <div>
                  <label htmlFor="vehicle-ownership" className="block text-xs font-semibold text-slate-300 mb-1">Tipo de Estoque *</label>
                  <select
                    id="vehicle-ownership" name="ownership_type" required aria-invalid={!!formErrors.ownership_type}
                    value={formData.ownership_type}
                    onChange={(e) => setFormData({ ...formData, ownership_type: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">Selecione o tipo de estoque</option>
                    <option value="proprio">Próprio da Loja</option>
                    <option value="consignado">Consignado de Terceiro</option>
                    <option value="parceiro">Veículo de parceiro</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="vehicle-status" className="block text-xs font-semibold text-slate-300 mb-1">Situação de Venda *</label>
                  <select
                    id="vehicle-status" name="status" required aria-invalid={!!formErrors.status}
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">Selecione a situação</option>
                    <option value="disponivel">Disponível</option>
                    <option value="reservado">Reservado</option>
                    <option value="vendido">Vendido</option>
                  </select>
                </div>
              </div>

              {!selectedVehicle && <section aria-label="Fotos do veículo" className="space-y-3 rounded-xl border border-slate-700 bg-slate-900/40 p-4">
                <div><h3 className="text-sm font-semibold text-white">Fotos do veículo</h3><p className="mt-1 text-xs text-slate-400">Adicione até 20 fotos JPG, PNG ou WebP, de até 10 MB cada. A primeira será a capa.</p></div>
                {isRemote ? <p className="text-xs text-slate-400">Neste ambiente, adicione as fotos pela galeria após salvar o veículo.</p> : <>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-sm font-semibold text-slate-200">
                    <Upload className="h-4 w-4" aria-hidden="true" /> Selecionar fotos
                    <input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={addPhotos} disabled={readingPhotos || photos.length >= MAX_VEHICLE_PHOTOS} className="sr-only" />
                  </label>
                  <p className="text-xs text-slate-400">{photos.length} / {MAX_VEHICLE_PHOTOS} fotos selecionadas</p>
                  {readingPhotos && <p role="status" className="text-xs text-slate-300">Processando fotos…</p>}
                  {photoError && <div role="alert" className="text-xs text-rose-700"><p>{photoError}</p><button type="button" onClick={() => setPhotoError('')} className="mt-1 font-semibold underline">Descartar seleção inválida</button></div>}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {photos.map((photo, index) => <div key={photo} className="rounded-xl border border-slate-700 p-2 space-y-2">
                      <img src={photo} alt={`Foto ${index + 1} do veículo`} className="w-full aspect-video rounded-lg object-cover" />
                      <p className="text-xs font-semibold text-slate-300">{index === 0 ? 'Foto de capa' : `Foto ${index + 1}`}</p>
                      <div className="flex flex-wrap gap-2">
                        {index > 0 && <button type="button" disabled={readingPhotos} onClick={() => setPhotos(previous => [previous[index], ...previous.filter((_, position) => position !== index)])} className="text-xs font-semibold text-blue-600 underline">Usar como capa</button>}
                        <button type="button" disabled={readingPhotos} onClick={() => setPhotos(previous => previous.filter((_, position) => position !== index))} className="text-xs font-semibold text-rose-700 underline" aria-label={`Remover foto ${index + 1}`}>Remover</button>
                      </div>
                    </div>)}
                  </div>
                </>}
              </section>}

              {tier >= 2 && !selectedVehicle && <VehiclePhotoInspection photos={photos} vehicle={formData} note={photoReview} onNoteChange={isRemote ? undefined : setPhotoReview} />}

              {/* Ficha do Anúncio (E5): Descrição Editável */}
              <div>
                <label htmlFor="vehicle-notes" className="block text-xs font-semibold text-slate-300 mb-1">Descrição do Anúncio (opcional)</label>
                <textarea
                  id="vehicle-notes" name="notes" maxLength={2000} aria-invalid={!!formErrors.notes}
                  rows={3}
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                  placeholder="Descreva destaques, revisões e diferenciais do carro..."
                />
              </div>

              {/* Ficha do Anúncio (E5): Itens de Série com Lista de Marcação */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-2">Itens de Série (Marcação Rápida - E5)</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto p-2 rounded-xl bg-slate-950/60 border border-slate-800">
                  {STANDARD_FEATURES.map((item, idx) => {
                    const isChecked = formData.features.includes(item);
                    return (
                      <label
                        key={idx}
                        className={`flex items-center gap-2 p-2 rounded-lg text-xs cursor-pointer transition-colors ${
                          isChecked ? 'bg-blue-600/10 text-blue-300 font-semibold' : 'text-slate-400 hover:bg-slate-900'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {
                            if (isChecked) {
                              setFormData({ ...formData, features: formData.features.filter(f => f !== item) });
                            } else {
                              setFormData({ ...formData, features: [...formData.features, item] });
                            }
                          }}
                          className="rounded text-blue-600 focus:ring-0"
                        />
                        <span>{item}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={closeForm} disabled={saving}
                  className="px-4 py-2 rounded-xl text-slate-400 hover:text-white text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving || readingPhotos || Boolean(photoError)}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs sm:text-sm shadow-lg shadow-blue-600/30"
                >
                  {saving ? 'Salvando…' : 'Salvar Veículo'}
                </button>
              </div>
              </fieldset>
            </form>
          </div>
        </div>
  );
}
