import React, { useEffect, useRef, useState } from 'react';
import { Car, X, Upload, Shield, FileText, DollarSign, Layers, ClipboardCheck } from 'lucide-react';
import { QuickPlateRegistration } from '../common/QuickPlateRegistration';
import { VehiclePhotoInspection } from '../common/VehiclePhotoInspection';
import { FormDraftBanner } from '../common/FormDraftBanner';
import { PortalModal } from '../common/PortalModal';
import { useFormDraft } from '../../hooks/useFormDraft';
import { isRemote } from '../../services/remote';
import { toStoreIsoDate } from '../../utils/vehicles';
import { validateVehicleForm, normalizeVehicleForm, splitVehicleYear, syncVehicleYears } from '../../utils/vehicleFormValidation';
import { MAX_VEHICLE_PHOTOS, processVehiclePhotos } from '../../utils/vehiclePhotos';
import { getStoreCapabilities } from '../../utils/storeCapabilities';
import {
  ACQUISITION_ORIGINS,
  PREPARATION_CHECKLIST,
  stripDuplicateBrandFromModel,
  normalizeChassis,
  normalizePlate,
  normalizeRenavam
} from '../../utils/inventoryLifecycle';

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

const getFormTabs = (supportsArmoring) => [
  { id: 'basicos', label: '1. Dados Básicos', icon: Car },
  { id: 'modalidade', label: '2. Modalidade & Entrada', icon: Layers },
  { id: 'preco', label: '3. Preço & Vitrine', icon: DollarSign },
  { id: 'vistoria', label: supportsArmoring ? '4. Vistoria & Blindagem' : '4. Histórico & Vistoria', icon: Shield },
  { id: 'documentos', label: '5. Docs Internos', icon: FileText }
];

const FIELD_TAB_MAP = {
  marca: 'basicos', title: 'basicos', version: 'basicos', category: 'basicos', year: 'basicos',
  km: 'basicos', color: 'basicos', transmission: 'basicos', fuel: 'basicos', doors: 'basicos',
  engine: 'basicos', power: 'basicos', plate: 'basicos', chassis: 'basicos', renavam: 'basicos', notes: 'basicos',
  entry_date: 'modalidade', ownership_type: 'modalidade', status: 'modalidade',
  consignment_owner: 'modalidade', consignment_contact: 'modalidade', partner_name: 'modalidade', partner_payout: 'modalidade',
  price: 'preco', min_price: 'preco',
  armored_level: 'vistoria', armored_company: 'vistoria'
};

const CHECKLIST_ITEMS = [
  { key: 'unico_dono', label: 'Único dono' },
  { key: 'manual', label: 'Manual do proprietário' },
  { key: 'chave_reserva', label: 'Chave reserva' },
  { key: 'revisoes_em_dia', label: 'Revisões em dia' },
  { key: 'laudo_cautelar', label: 'Laudo cautelar aprovado' },
  { key: 'passagem_leilao', label: 'Passagem por leilão' },
  { key: 'sinistro', label: 'Registro de sinistro' },
  { key: 'gravame', label: 'Com gravame / alienação' }
];

const getDocSlots = (supportsArmoring) => [
  { key: 'crlv_e', label: 'CRLV-e / Documento do veículo' },
  { key: 'laudo_cautelar', label: 'Laudo cautelar (PDF/código)' },
  { key: 'nota_contrato', label: 'Nota fiscal de entrada / Contrato' },
  ...(supportsArmoring ? [{ key: 'certificado_blindagem', label: 'Certificado / Declaração de blindagem' }] : [])
];

const fieldCls = 'w-full px-3 py-2 rounded-xl border border-[#e2cfa4] bg-white text-[#4a3413] text-xs sm:text-sm focus:border-[#7a4a12] focus:outline-none focus:ring-2 focus:ring-[#f3e2b8]';
const labelCls = 'block text-xs font-semibold text-[#5b3a12] mb-1';

export function VehicleForm({
  selectedVehicle,
  vehicles,
  storeKey = '',
  supportsArmoring,
  tier,
  error,
  olxPublished = false,
  canSeeInternal = true,
  onNavigateTo,
  onClose,
  onSave
}) {
  const canShowArmoring = supportsArmoring ?? getStoreCapabilities(storeKey).supportsArmoring;
  const FORM_TABS = getFormTabs(canShowArmoring);
  const DOC_SLOTS = getDocSlots(canShowArmoring);
  const [activeTab, setActiveTab] = useState('basicos');
  const buildInitialForm = () => (selectedVehicle ? {
    plate: selectedVehicle.plate || '',
    chassis: selectedVehicle.chassis || '',
    renavam: selectedVehicle.renavam || '',
    internal_code: selectedVehicle.internal_code || '',
    marca: selectedVehicle.marca || '',
    title: selectedVehicle.title || '',
    version: selectedVehicle.version || '',
    category: selectedVehicle.category || '',
    year: selectedVehicle.year || '',
    ...splitVehicleYear(selectedVehicle.year),
    seo_slug: selectedVehicle.seo_slug || '',
    seo_short_description: selectedVehicle.seo_short_description || '',
    km: selectedVehicle.km ?? '',
    transmission: selectedVehicle.transmission || '',
    fuel: selectedVehicle.fuel || '',
    color: selectedVehicle.color || '',
    doors: selectedVehicle.doors || '',
    engine: selectedVehicle.engine || '',
    power: selectedVehicle.power || '',
    price: selectedVehicle.price ?? '',
    min_price: selectedVehicle.min_price ?? '',
    fipe_reference_price: selectedVehicle.fipe_reference_price ?? selectedVehicle.fipeReferencia ?? '',
    fipe_reference_month: selectedVehicle.fipe_reference_month || '',
    status: selectedVehicle.lifecycle_status || selectedVehicle.status || 'disponivel',
    lifecycle_status: selectedVehicle.lifecycle_status || selectedVehicle.status || 'disponivel',
    ownership_type: selectedVehicle.ownership_type || 'proprio',
    acquisition_origin: selectedVehicle.acquisition_origin || '',
    entry_date: selectedVehicle.entry_date || selectedVehicle.data_entrada || '',
    is_published: selectedVehicle.is_published ?? 1,
    highlight: Boolean(selectedVehicle.highlight ?? selectedVehicle.destaque),
    days_in_stock: selectedVehicle.days_in_stock ?? 0,
    notes: selectedVehicle.notes || '',
    features: Array.isArray(selectedVehicle.features) ? selectedVehicle.features : [],
    tags: Array.isArray(selectedVehicle.tags) ? selectedVehicle.tags : [],
    armored: Boolean(selectedVehicle.armored ?? selectedVehicle.blindado),
    armored_data: { level: '', company: '', year: '', cert_status: '', ...(selectedVehicle.armored_data || {}) },
    inspection_checklist: { ...(selectedVehicle.inspection_checklist || {}) },
    preparation_checklist: { ...(selectedVehicle.preparation_checklist || {}) },
    partner_data: { partner_name: '', phone: '', split_model: 'comissao_fixa', payout_value: '', valid_until: '', ...(selectedVehicle.partner_data || {}) },
    consignment_summary: { owner_name: '', owner_contact: '', remuneration_mode: 'percentual', deadline: '', min_floor: '', media_authorized: true, ...(selectedVehicle.consignment_summary || {}) },
    internal_docs: Array.isArray(selectedVehicle.internal_docs) ? selectedVehicle.internal_docs : []
  } : {
    plate: '',
    chassis: '',
    renavam: '',
    internal_code: '',
    marca: '',
    title: '',
    version: '',
    category: '',
    year: '',
    year_manufacture: '',
    year_model: '',
    seo_slug: '',
    seo_short_description: '',
    km: '',
    transmission: '',
    fuel: '',
    color: '',
    doors: '',
    engine: '',
    power: '',
    price: '',
    min_price: '',
    fipe_reference_price: '',
    fipe_reference_month: '',
    status: '',
    lifecycle_status: '',
    ownership_type: '',
    acquisition_origin: '',
    entry_date: toStoreIsoDate(),
    is_published: 1,
    highlight: false,
    days_in_stock: 0,
    notes: '',
    features: [],
    tags: [],
    armored: false,
    armored_data: { level: '', company: '', year: '', cert_status: '' },
    inspection_checklist: {},
    preparation_checklist: {},
    partner_data: { partner_name: '', phone: '', split_model: 'comissao_fixa', payout_value: '', valid_until: '' },
    consignment_summary: { owner_name: '', owner_contact: '', remuneration_mode: 'percentual', deadline: '', min_floor: '', media_authorized: true },
    internal_docs: []
  });
  const [baselineForm] = useState(buildInitialForm);
  const [formData, setFormData] = useState(buildInitialForm);

  const { hasDraft, quotaWarning, clearDraft, confirmDiscard } = useFormDraft({
    storeKey: storeKey || 'loja',
    formId: 'vehicle_form',
    recordId: selectedVehicle?.id ?? 'novo',
    value: formData,
    baseline: baselineForm,
    onRestore: restored => setFormData({ ...baselineForm, ...restored })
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
  const closeForm = () => {
    photoSession.current += 1;
    clearDraft();
    onClose();
  };
  const cancelWithoutSaving = () => {
    photoSession.current += 1;
    onClose();
  };
  const discardAndReset = () => confirmDiscard(() => {
    setFormData(baselineForm);
    setFormErrors({});
  });

  const validationOptions = {
    requireEntryDate: !selectedVehicle || Boolean(formData.entry_date),
    requireOwnershipDetails: false,
    supportsArmoring: canShowArmoring
  };

  useEffect(() => {
    setFormErrors(previous => {
      if (!Object.keys(previous).length) return previous;
      const remaining = validateVehicleForm(formData, undefined, validationOptions);
      const next = Object.fromEntries(Object.keys(previous).filter(field => remaining[field]).map(field => [field, remaining[field]]));
      return Object.keys(next).length === Object.keys(previous).length ? previous : next;
    });
  }, [formData]);

  const handleSaveVehicle = async event => {
    event.preventDefault();
    if (saveInProgress.current || readingPhotosRef.current || photoError) return;
    const validationErrors = validateVehicleForm(formData, undefined, validationOptions);
    if (Object.keys(validationErrors).length) {
      setFormErrors(validationErrors);
      const firstField = Object.keys(validationErrors)[0];
      if (FIELD_TAB_MAP[firstField]) setActiveTab(FIELD_TAB_MAP[firstField]);
      window.requestAnimationFrame(() => errorsRef.current?.focus());
      return;
    }
    setFormErrors({});
    saveInProgress.current = true;
    setSaving(true);
    try {
      const cleanData = normalizeVehicleForm({
        ...formData,
        lifecycle_status: formData.status || formData.lifecycle_status || 'disponivel',
        ...(canShowArmoring
          ? { blindado: Boolean(formData.armored), armored: Boolean(formData.armored) }
          : {
              blindado: Boolean(selectedVehicle?.blindado),
              armored: Boolean(selectedVehicle?.armored),
              armored_data: selectedVehicle?.armored_data
            })
      });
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

  const duplicateBrandDetected = Boolean(
    formData.marca && formData.title
    && formData.title.trim().toLowerCase().startsWith(`${formData.marca.trim().toLowerCase()} `)
  );

  const upsertDoc = (slotKey, value) => {
    const list = Array.isArray(formData.internal_docs) ? [...formData.internal_docs] : [];
    const idx = list.findIndex(item => item.slot === slotKey);
    const trimmed = value.trim();
    if (!trimmed) {
      setFormData({ ...formData, internal_docs: list.filter(item => item.slot !== slotKey) });
      return;
    }
    const nextItem = { slot: slotKey, label: DOC_SLOTS.find(s => s.key === slotKey)?.label || slotKey, reference: trimmed };
    if (idx >= 0) list[idx] = nextItem;
    else list.push(nextItem);
    setFormData({ ...formData, internal_docs: list });
  };

  const docValue = slotKey => (formData.internal_docs || []).find(item => item.slot === slotKey)?.reference || '';

  return (
    <PortalModal
      open
      onClose={closeForm}
      closeOnBackdrop={!saving}
      ariaLabel={selectedVehicle ? 'Editar Veículo' : 'Cadastrar Novo Veículo no Estoque'}
      panelClassName="my-4 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden rounded-2xl border border-[#d8bd85] bg-[#fffaf0] text-[#4a3413] shadow-2xl"
    >
        <div className="p-4 sm:p-5 border-b border-[#e8d5a8] bg-[#fdf3df] flex items-center justify-between gap-3">
          <h2 className="font-bold text-[#4a3413] text-base sm:text-lg flex items-center gap-2">
            <Car className="w-5 h-5 text-[#7a4a12]" />
            {selectedVehicle ? `Editar Veículo · ${selectedVehicle.internal_code || `#${selectedVehicle.id}`}` : 'Cadastrar Novo Veículo no Estoque'}
          </h2>
          <button
            type="button"
            onClick={closeForm} disabled={saving}
            aria-label="Fechar cadastro de veículo"
            className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-xl border border-[#d8bd85] bg-white text-[#6b4310] hover:bg-[#f7e7c6]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de abas limpas */}
        <div role="tablist" aria-label="Etapas do cadastro do veículo" className="flex flex-wrap gap-1.5 border-b border-[#e8d5a8] bg-white px-4 py-2.5">
          {FORM_TABS.map(tab => {
            const Icon = tab.icon;
            const hasTabError = Object.keys(formErrors).some(field => FIELD_TAB_MAP[field] === tab.id);
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                  active
                    ? 'border-[#7a4a12] bg-[#7a4a12] text-[#fff8ea]'
                    : hasTabError
                      ? 'border-rose-400 bg-rose-50 text-rose-800'
                      : 'border-[#e2cfa4] bg-[#fffaf0] text-[#6b4310] hover:bg-[#fdf3df]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                {tab.label}
                {hasTabError && <span aria-label="Pendência nesta aba" className="h-2 w-2 rounded-full bg-rose-600" />}
              </button>
            );
          })}
        </div>

        <form data-vehicle-form onSubmit={handleSaveVehicle} noValidate className="flex-1 overflow-y-auto p-4 sm:p-6">
          <fieldset disabled={saving} className="space-y-5">
            {error && <p role="alert" className="p-3 rounded-xl border border-rose-300 text-rose-800 bg-rose-50 text-sm">{error}</p>}
            {Object.keys(formErrors).length > 0 && (
              <div ref={errorsRef} tabIndex={-1} role="alert" className="p-3 rounded-xl border border-rose-300 text-rose-800 bg-rose-50 text-sm">
                <strong>Revise os campos obrigatórios abaixo:</strong>
                <ul className="list-disc pl-5 mt-1">{Object.values(formErrors).map(message => <li key={message}>{message}</li>)}</ul>
              </div>
            )}

            <p className="text-xs text-[#8a6a3a]">Campos marcados com * são obrigatórios. Todos os dados são integrados em tempo real ao Painel, DRE, Central OLX e Funil.</p>
            <FormDraftBanner hasDraft={hasDraft} quotaWarning={quotaWarning} onDiscard={discardAndReset} />

            {/* ABA 1: DADOS BÁSICOS & ESPECIFICAÇÕES */}
            <div className={activeTab === 'basicos' ? 'space-y-5' : 'hidden'}>
              {!selectedVehicle && <QuickPlateRegistration formData={formData} setFormData={setFormData} vehicles={vehicles} isRemote={isRemote} />}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="vehicle-brand" className={labelCls}>Marca *</label>
                  <input id="vehicle-brand" name="marca" type="text" required maxLength={60} aria-invalid={!!formErrors.marca} value={formData.marca} onChange={e => setFormData({ ...formData, marca: e.target.value })} className={fieldCls} placeholder="Ex: Chevrolet" />
                </div>
                <div>
                  <label htmlFor="vehicle-title" className={labelCls}>Modelo (sem repetir marca) *</label>
                  <input
                    id="vehicle-title" name="title" maxLength={120} aria-invalid={!!formErrors.title}
                    type="text" required value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    className={fieldCls} placeholder="Ex: Chevrolet Tracker"
                  />
                  {duplicateBrandDetected && (
                    <button type="button" onClick={() => setFormData({ ...formData, title: stripDuplicateBrandFromModel(formData.marca, formData.title) })} className="mt-1 text-[11px] font-semibold text-[#7a4a12] underline">
                      Remover marca repetida no nome do modelo
                    </button>
                  )}
                </div>
                <div>
                  <label htmlFor="vehicle-version" className={labelCls}>Versão Completa *</label>
                  <input id="vehicle-version" name="version" required maxLength={120} aria-invalid={!!formErrors.version} type="text" value={formData.version} onChange={(e) => setFormData({ ...formData, version: e.target.value })} className={fieldCls} placeholder="Ex: 1.2 Turbo Premier AT" />
                </div>
                <div>
                  <label htmlFor="vehicle-year-manufacture" className={labelCls}>Ano de fabricação *</label>
                  <input
                    id="vehicle-year-manufacture" name="year_manufacture" type="text" inputMode="numeric" maxLength={4}
                    required aria-invalid={!!formErrors.year} value={formData.year_manufacture}
                    onChange={e => setFormData({ ...formData, ...syncVehicleYears(formData, { year_manufacture: e.target.value.replace(/\D/g, '') }) })}
                    className={fieldCls} placeholder="2023"
                  />
                </div>
                <div>
                  <label htmlFor="vehicle-year-model" className={labelCls}>Ano do modelo *</label>
                  <input
                    id="vehicle-year-model" name="year_model" type="text" inputMode="numeric" maxLength={4}
                    required aria-invalid={!!formErrors.year} value={formData.year_model}
                    onChange={e => setFormData({ ...formData, ...syncVehicleYears(formData, { year_model: e.target.value.replace(/\D/g, '') }) })}
                    className={fieldCls} placeholder="2024"
                  />
                  <span className="mt-1 block text-[11px] text-[#8a6a3a]">Exibido como {formData.year || 'AAAA/AAAA'} na vitrine.</span>
                </div>
                <div>
                  <label htmlFor="vehicle-color" className={labelCls}>Cor *</label>
                  <input id="vehicle-color" name="color" required maxLength={40} aria-invalid={!!formErrors.color} type="text" value={formData.color} onChange={(e) => setFormData({ ...formData, color: e.target.value })} className={fieldCls} placeholder="Ex: Cinza Magno" />
                </div>
                <div>
                  <label htmlFor="vehicle-category" className={labelCls}>Categoria *</label>
                  <select id="vehicle-category" name="category" required aria-invalid={!!formErrors.category} value={formData.category} onChange={e => setFormData({ ...formData, category: e.target.value })} className={fieldCls}>
                    <option value="">Selecione a categoria</option>
                    {formData.category && !['sedan', 'hatch', 'suv', 'pickup', 'esportivo', 'outro'].includes(formData.category) && <option value={formData.category}>{formData.category}</option>}
                    <option value="sedan">Sedã</option><option value="hatch">Hatch</option><option value="suv">SUV</option><option value="pickup">Picape</option><option value="esportivo">Esportivo</option><option value="outro">Outro</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="vehicle-fuel" className={labelCls}>Combustível *</label>
                  <select id="vehicle-fuel" name="fuel" required aria-invalid={!!formErrors.fuel} value={formData.fuel} onChange={e => setFormData({ ...formData, fuel: e.target.value })} className={fieldCls}>
                    <option value="">Selecione o combustível</option>
                    {formData.fuel && !['Flex', 'Gasolina', 'Etanol', 'Diesel', 'Elétrico', 'Híbrido', 'GNV', 'Outro'].includes(formData.fuel) && <option value={formData.fuel}>{formData.fuel}</option>}
                    {['Flex', 'Gasolina', 'Etanol', 'Diesel', 'Elétrico', 'Híbrido', 'GNV', 'Outro'].map(value => <option key={value} value={value}>{value}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="vehicle-transmission" className={labelCls}>Câmbio *</label>
                  <input id="vehicle-transmission" name="transmission" type="text" required maxLength={40} aria-invalid={!!formErrors.transmission} value={formData.transmission} onChange={e => setFormData({ ...formData, transmission: e.target.value })} placeholder="Ex: Automático 6 marchas" className={fieldCls} />
                </div>
                <div>
                  <label htmlFor="vehicle-doors" className={labelCls}>Portas *</label>
                  <input id="vehicle-doors" name="doors" type="number" required min="1" max="10" step="1" aria-invalid={!!formErrors.doors} value={formData.doors} onChange={e => setFormData({ ...formData, doors: e.target.value })} className={fieldCls} />
                </div>
                <div>
                  <label htmlFor="vehicle-km" className={labelCls}>Quilometragem (km) *</label>
                  <input id="vehicle-km" name="km" required min="0" max="3000000" step="1" aria-invalid={!!formErrors.km} type="number" value={formData.km} onChange={(e) => setFormData({ ...formData, km: e.target.value })} className={fieldCls} />
                </div>
                <div>
                  <label htmlFor="vehicle-engine" className={labelCls}>Motor *</label>
                  <input id="vehicle-engine" name="engine" type="text" required maxLength={60} aria-invalid={!!formErrors.engine} value={formData.engine} onChange={e => setFormData({ ...formData, engine: e.target.value })} placeholder="Ex: 1.2 Turbo" className={fieldCls} />
                </div>
                <div>
                  <label htmlFor="vehicle-power" className={labelCls}>Potência *</label>
                  <input id="vehicle-power" name="power" type="text" required maxLength={40} aria-invalid={!!formErrors.power} value={formData.power} onChange={e => setFormData({ ...formData, power: e.target.value })} placeholder="Ex: 133 cv" className={fieldCls} />
                </div>
                <div>
                  <label htmlFor="vehicle-plate" className={labelCls}>Placa (antiga ou Mercosul)</label>
                  <input id="vehicle-plate" name="plate" type="text" maxLength={8} aria-invalid={!!formErrors.plate} value={formData.plate} onChange={e => setFormData({ ...formData, plate: normalizePlate(e.target.value) })} placeholder="ABC1D23" className={`${fieldCls} uppercase`} />
                  {formData.plate && <span className="mt-1 block text-[11px] text-[#8a6a3a]">Final da placa: {formData.plate.slice(-1)}</span>}
                </div>
                <div>
                  <label htmlFor="vehicle-chassis" className={labelCls}>Chassi / VIN (17 caracteres)</label>
                  <input id="vehicle-chassis" name="chassis" type="text" maxLength={17} aria-invalid={!!formErrors.chassis} value={formData.chassis} onChange={e => setFormData({ ...formData, chassis: normalizeChassis(e.target.value) })} placeholder="9BRB33BE6P1000001" className={`${fieldCls} uppercase`} />
                </div>
                <div>
                  <label htmlFor="vehicle-renavam" className={labelCls}>RENAVAM (11 dígitos)</label>
                  <input id="vehicle-renavam" name="renavam" type="text" maxLength={11} aria-invalid={!!formErrors.renavam} value={formData.renavam} onChange={e => setFormData({ ...formData, renavam: normalizeRenavam(e.target.value) })} placeholder="00639884962" className={fieldCls} />
                </div>
                <div>
                  <label htmlFor="vehicle-internal-code" className={labelCls}>Código interno</label>
                  <input id="vehicle-internal-code" name="internal_code" type="text" readOnly value={formData.internal_code || 'Gerado ao salvar (EST-0000)'} className={`${fieldCls} bg-[#f7edd8] text-[#7a5a2e]`} aria-describedby="vehicle-internal-code-hint" />
                  <span id="vehicle-internal-code-hint" className="mt-1 block text-[11px] text-[#8a6a3a]">Gerado automaticamente pelo estoque; não é editável.</span>
                </div>
              </div>

              {!selectedVehicle && (
                <section aria-label="Fotos do veículo" className="space-y-3 rounded-xl border border-[#e2cfa4] bg-white p-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[#4a3413]">Fotos iniciais do veículo</h3>
                    <p className="mt-1 text-xs text-[#7a5a2e]">Adicione até 20 fotos JPG, PNG ou WebP, de até 10 MB cada. A primeira será a capa.</p>
                  </div>
                  {isRemote ? <p className="text-xs text-[#7a5a2e]">Neste ambiente, adicione as fotos pela galeria após salvar o veículo.</p> : <>
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#d8bd85] bg-[#fdf3df] px-3 py-2 text-sm font-semibold text-[#6b4310] hover:bg-[#f7e7c6]">
                      <Upload className="h-4 w-4" aria-hidden="true" /> Selecionar fotos
                      <input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={addPhotos} disabled={readingPhotos || photos.length >= MAX_VEHICLE_PHOTOS} className="sr-only" />
                    </label>
                    <p className="text-xs text-[#7a5a2e]">{photos.length} / {MAX_VEHICLE_PHOTOS} fotos selecionadas</p>
                    {readingPhotos && <p role="status" className="text-xs text-[#6b4310]">Processando fotos…</p>}
                    {photoError && <div role="alert" className="text-xs text-rose-700"><p>{photoError}</p><button type="button" onClick={() => setPhotoError('')} className="mt-1 font-semibold underline">Descartar seleção inválida</button></div>}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {photos.map((photo, index) => (
                        <div key={photo} className="rounded-xl border border-[#e2cfa4] p-2 space-y-2 bg-[#fffaf0]">
                          <img src={photo} alt={`Foto ${index + 1} do veículo`} className="w-full aspect-video rounded-lg object-cover" />
                          <p className="text-xs font-semibold text-[#5b3a12]">{index === 0 ? 'Foto de capa' : `Foto ${index + 1}`}</p>
                          <div className="flex flex-wrap gap-2">
                            {index > 0 && <button type="button" disabled={readingPhotos} onClick={() => setPhotos(previous => [previous[index], ...previous.filter((_, position) => position !== index)])} className="text-xs font-semibold text-[#7a4a12] underline">Usar como capa</button>}
                            <button type="button" disabled={readingPhotos} onClick={() => setPhotos(previous => previous.filter((_, position) => position !== index))} className="text-xs font-semibold text-rose-700 underline" aria-label={`Remover foto ${index + 1}`}>Remover</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>}
                </section>
              )}

              {tier >= 2 && !selectedVehicle && <VehiclePhotoInspection photos={photos} vehicle={formData} note={photoReview} onNoteChange={isRemote ? undefined : setPhotoReview} />}

              <div>
                <label htmlFor="vehicle-notes" className={labelCls}>Descrição Comercial do Anúncio (opcional)</label>
                <textarea id="vehicle-notes" name="notes" maxLength={2000} aria-invalid={!!formErrors.notes} rows={3} value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} className={fieldCls} placeholder="Descreva destaques, histórico de revisões e diferenciais do veículo..." />
              </div>

              <section aria-label="SEO da vitrine" data-vehicle-seo className="space-y-3 rounded-xl border border-[#e2cfa4] bg-white p-4">
                <div>
                  <h3 className="text-sm font-semibold text-[#4a3413]">SEO da vitrine</h3>
                  <p className="mt-1 text-xs text-[#7a5a2e]">Alimenta as meta tags Open Graph, o JSON-LD do veículo e o sitemap da vitrine. Em branco, o site usa o título e a descrição padrão do estoque.</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="vehicle-seo-slug" className={labelCls}>Slug do anúncio (opcional)</label>
                    <input
                      id="vehicle-seo-slug" name="seo_slug" type="text" maxLength={80} value={formData.seo_slug}
                      onChange={e => setFormData({ ...formData, seo_slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-') })}
                      className={fieldCls} placeholder="bmw-m4-competition-2024"
                    />
                  </div>
                  <div>
                    <label htmlFor="vehicle-seo-description" className={labelCls}>Descrição curta para busca (até 160)</label>
                    <input
                      id="vehicle-seo-description" name="seo_short_description" type="text" maxLength={160} value={formData.seo_short_description}
                      onChange={e => setFormData({ ...formData, seo_short_description: e.target.value })}
                      className={fieldCls} placeholder="BMW M4 Competition 2024, 1.850 km, único dono."
                    />
                  </div>
                </div>
                <p className="text-[11px] text-[#8a6a3a]">
                  Prévia: <strong>{formData.seo_short_description || formData.notes?.slice(0, 160) || 'Sem descrição curta'}</strong>
                </p>
              </section>

              <div>
                <span className={labelCls}>Opcionais & Itens de Série</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto p-2.5 rounded-xl bg-white border border-[#e2cfa4]">
                  {STANDARD_FEATURES.map((item, idx) => {
                    const isChecked = formData.features.includes(item);
                    return (
                      <label key={idx} className={`flex items-center gap-2 p-2 rounded-lg text-xs cursor-pointer transition-colors ${isChecked ? 'bg-[#fdf3df] text-[#4a3413] font-semibold' : 'text-[#7a5a2e] hover:bg-[#fffaf0]'}`}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => setFormData({
                            ...formData,
                            features: isChecked ? formData.features.filter(f => f !== item) : [...formData.features, item]
                          })}
                        />
                        <span>{item}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* ABA 2: MODALIDADE, ORIGEM & DATAS */}
            <div className={activeTab === 'modalidade' ? 'space-y-4' : 'hidden'}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="vehicle-entry-date" className={labelCls}>Data real de entrada no pátio *</label>
                  <input id="vehicle-entry-date" name="entry_date" type="date" aria-invalid={!!formErrors.entry_date} value={formData.entry_date} onChange={e => setFormData({ ...formData, entry_date: e.target.value })} className={fieldCls} />
                  <span className="mt-1 block text-[11px] text-[#8a6a3a]">Base oficial dos dias em estoque (America/Sao_Paulo) no Estoque, Painel e Funil.</span>
                </div>
                <div>
                  <label htmlFor="vehicle-origin" className={labelCls}>Origem da Aquisição</label>
                  <select id="vehicle-origin" name="acquisition_origin" value={formData.acquisition_origin} onChange={e => setFormData({ ...formData, acquisition_origin: e.target.value })} className={fieldCls}>
                    <option value="">Não informada</option>
                    {ACQUISITION_ORIGINS.map(opt => <option key={opt.id} value={opt.id}>{opt.label}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="vehicle-ownership" className={labelCls}>Modalidade / Tipo de Estoque *</label>
                  <select id="vehicle-ownership" name="ownership_type" required aria-invalid={!!formErrors.ownership_type} value={formData.ownership_type} onChange={(e) => setFormData({ ...formData, ownership_type: e.target.value })} className={fieldCls}>
                    <option value="">Selecione o tipo de estoque</option>
                    <option value="proprio">Próprio da Loja</option>
                    <option value="consignado">Consignado de Terceiro</option>
                    <option value="parceiro">Veículo de Parceiro</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="vehicle-status" className={labelCls}>Situação Comercial *</label>
                  <select id="vehicle-status" name="status" required aria-invalid={!!formErrors.status} value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value, lifecycle_status: e.target.value })} className={fieldCls}>
                    <option value="">Selecione a situação</option>
                    <option value="disponivel">Disponível</option>
                    <option value="em_preparacao">Em preparação</option>
                    <option value="reservado">Reservado</option>
                    <option value="vendido">Vendido</option>
                    <option value="devolvido">Devolvido</option>
                  </select>
                </div>
              </div>

              {formData.ownership_type === 'proprio' && (
                <div className="rounded-xl border border-[#e2cfa4] bg-white p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-[#5b3a12]">
                    <strong className="block text-sm text-[#4a3413]">Veículo Próprio — Capital da Loja</strong>
                    Para que a margem na DRE e o capital imobilizado fiquem exatos, registre o custo de aquisição e preparação no Financeiro.
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {onNavigateTo && <button type="button" onClick={() => onNavigateTo('financial')} className="rounded-xl border border-[#d8bd85] bg-[#fdf3df] px-3 py-2 text-xs font-semibold text-[#6b4310] hover:bg-[#f7e7c6]">Lançar custo no Financeiro</button>}
                    {onNavigateTo && <button type="button" onClick={() => onNavigateTo('fipe')} className="rounded-xl border border-[#d8bd85] bg-white px-3 py-2 text-xs font-semibold text-[#6b4310] hover:bg-[#fdf3df]">Abrir Precificador FIPE</button>}
                  </div>
                </div>
              )}

              {formData.ownership_type === 'consignado' && (
                <div className="rounded-xl border border-[#e2cfa4] bg-white p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-sm text-[#4a3413]">Dados do Vínculo de Consignação</strong>
                    {onNavigateTo && <button type="button" onClick={() => onNavigateTo('consignments')} className="text-xs font-semibold text-[#7a4a12] underline">Abrir aba Consignação (PDF)</button>}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={labelCls}>Nome do Proprietário Consignante</label>
                      <input type="text" value={formData.consignment_summary.owner_name} onChange={e => setFormData({ ...formData, consignment_summary: { ...formData.consignment_summary, owner_name: e.target.value } })} className={fieldCls} placeholder="Nome completo" />
                    </div>
                    <div>
                      <label className={labelCls}>Telefone / WhatsApp do Consignante</label>
                      <input type="text" value={formData.consignment_summary.owner_contact} onChange={e => setFormData({ ...formData, consignment_summary: { ...formData.consignment_summary, owner_contact: e.target.value } })} className={fieldCls} placeholder="(11) 99999-0000" />
                    </div>
                    <div>
                      <label className={labelCls}>Remuneração Acordada</label>
                      <select value={formData.consignment_summary.remuneration_mode} onChange={e => setFormData({ ...formData, consignment_summary: { ...formData.consignment_summary, remuneration_mode: e.target.value } })} className={fieldCls}>
                        <option value="percentual">Percentual de Comissão (%)</option>
                        <option value="valor_liquido">Valor Líquido Fixo (Overprice)</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelCls}>Vigência do Contrato (Término)</label>
                      <input type="date" value={formData.consignment_summary.deadline} onChange={e => setFormData({ ...formData, consignment_summary: { ...formData.consignment_summary, deadline: e.target.value } })} className={fieldCls} />
                    </div>
                  </div>
                </div>
              )}

              {formData.ownership_type === 'parceiro' && (
                <div className="rounded-xl border border-[#e2cfa4] bg-white p-4 space-y-3">
                  <strong className="block text-sm text-[#4a3413]">Acordo com Loja / Corretor Parceiro (fora do capital próprio na DRE)</strong>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={labelCls}>Loja ou Corretor Parceiro</label>
                      <input type="text" value={formData.partner_data.partner_name} onChange={e => setFormData({ ...formData, partner_data: { ...formData.partner_data, partner_name: e.target.value } })} className={fieldCls} placeholder="Ex: Exotics Imports" />
                    </div>
                    <div>
                      <label className={labelCls}>Telefone / WhatsApp do Parceiro</label>
                      <input type="text" value={formData.partner_data.phone} onChange={e => setFormData({ ...formData, partner_data: { ...formData.partner_data, phone: e.target.value } })} className={fieldCls} placeholder="(11) 98888-0000" />
                    </div>
                    <div>
                      <label className={labelCls}>Modelo de Divisão</label>
                      <select value={formData.partner_data.split_model} onChange={e => setFormData({ ...formData, partner_data: { ...formData.partner_data, split_model: e.target.value } })} className={fieldCls}>
                        <option value="comissao_fixa">Repasse fixo ao parceiro (overprice)</option>
                        <option value="divisao_margem">Divisão da margem líquida (%)</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelCls}>Valor de Repasse ao Parceiro (R$)</label>
                      <input type="number" min="0" step="0.01" value={formData.partner_data.payout_value} onChange={e => setFormData({ ...formData, partner_data: { ...formData.partner_data, payout_value: e.target.value } })} className={fieldCls} placeholder="3500000" />
                    </div>
                    <div>
                      <label className={labelCls}>Validade do Acordo</label>
                      <input type="date" value={formData.partner_data.valid_until} onChange={e => setFormData({ ...formData, partner_data: { ...formData.partner_data, valid_until: e.target.value } })} className={fieldCls} />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* ABA 3: PREÇO & VISIBILIDADE */}
            <div className={activeTab === 'preco' ? 'space-y-4' : 'hidden'}>
              {selectedVehicle && olxPublished && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                  <strong>Integração Central OLX:</strong> este veículo está publicado na OLX. Ao alterar o preço, o anúncio será marcado automaticamente como <strong>Desatualizado</strong> para sincronização.
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="vehicle-price" className={labelCls}>Preço Anunciado na Vitrine (R$) *</label>
                  <input id="vehicle-price" name="price" aria-invalid={!!formErrors.price} type="number" required min="0.01" step="0.01" value={formData.price} onChange={(e) => setFormData({ ...formData, price: e.target.value })} className={fieldCls} placeholder="890000" />
                </div>
                {canSeeInternal && (
                  <div>
                    <label htmlFor="vehicle-min-price" className={labelCls}>Piso Mínimo de Negociação (interno — oculto no site)</label>
                    <input id="vehicle-min-price" name="min_price" type="number" min="0.01" step="0.01" aria-invalid={!!formErrors.min_price} value={formData.min_price} onChange={(e) => setFormData({ ...formData, min_price: e.target.value })} className={fieldCls} placeholder="840000" />
                  </div>
                )}
                <div>
                  <label htmlFor="vehicle-fipe-price" className={labelCls}>Preço de Referência FIPE (R$)</label>
                  <input id="vehicle-fipe-price" name="fipe_reference_price" type="number" min="0" step="0.01" value={formData.fipe_reference_price} onChange={(e) => setFormData({ ...formData, fipe_reference_price: e.target.value })} className={fieldCls} placeholder="850000" />
                </div>
                <div>
                  <label htmlFor="vehicle-fipe-month" className={labelCls}>Mês de Referência FIPE</label>
                  <input id="vehicle-fipe-month" name="fipe_reference_month" type="text" maxLength={30} value={formData.fipe_reference_month} onChange={(e) => setFormData({ ...formData, fipe_reference_month: e.target.value })} className={fieldCls} placeholder="Dezembro/2026" />
                </div>
              </div>
              <div className="rounded-xl border border-[#e2cfa4] bg-white p-4 space-y-2">
                {(() => {
                  const canPublishStatus = ['disponivel', 'reservado'].includes(formData.status || 'disponivel');
                  return (
                    <>
                      <div className="flex flex-wrap gap-6">
                        <label className={`inline-flex items-center gap-2 text-sm font-medium text-[#4a3413] ${canPublishStatus ? 'cursor-pointer' : 'opacity-65 cursor-not-allowed'}`}>
                          <input
                            type="checkbox"
                            disabled={!canPublishStatus}
                            checked={canPublishStatus && Boolean(formData.is_published)}
                            onChange={e => setFormData({ ...formData, is_published: e.target.checked ? 1 : 0 })}
                          />
                          Publicar na vitrine digital
                        </label>
                        <label className="inline-flex items-center gap-2 text-sm font-medium text-[#4a3413] cursor-pointer">
                          <input type="checkbox" checked={Boolean(formData.highlight)} onChange={e => setFormData({ ...formData, highlight: e.target.checked })} />
                          Destacar veículo na página inicial
                        </label>
                      </div>
                      {!canPublishStatus && (
                        <p className="text-xs text-[#b3261e] font-medium">
                          Veículos fora de Disponível/Reservado ficam ocultos na vitrine pública. Para publicar, selecione o status Disponível na aba 2.
                        </p>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>

            {/* ABA 4: HISTÓRICO, VISTORIA & BLINDAGEM */}
            <div className={activeTab === 'vistoria' ? 'space-y-4' : 'hidden'}>
              <div>
                <span className={labelCls}><ClipboardCheck className="inline w-4 h-4 mr-1 text-[#7a4a12]" />Checklist de Preparação (Em preparação → pronto para anúncio)</span>
                <div className="space-y-2 p-3 rounded-xl border border-[#e2cfa4] bg-white">
                  {PREPARATION_CHECKLIST.map(item => {
                    const entry = formData.preparation_checklist[item.id] || {};
                    return (
                      <div key={item.id} className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex flex-1 min-w-[180px] items-center gap-2 text-xs sm:text-sm text-[#4a3413] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(entry.done)}
                            onChange={e => setFormData({
                              ...formData,
                              preparation_checklist: { ...formData.preparation_checklist, [item.id]: { ...entry, done: e.target.checked } }
                            })}
                          />
                          <span>{item.label}</span>
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={entry.cost ?? ''}
                          onChange={e => setFormData({
                            ...formData,
                            preparation_checklist: { ...formData.preparation_checklist, [item.id]: { ...entry, cost: e.target.value } }
                          })}
                          className="w-32 rounded-lg border border-[#e2cfa4] bg-white px-2 py-1 text-xs text-[#4a3413]"
                          placeholder="Custo (R$)"
                          aria-label={`Custo de ${item.label}`}
                        />
                      </div>
                    );
                  })}
                  <p className="text-[11px] text-[#7a5a2e] pt-1 border-t border-[#efe1c4]">Cada custo informado é lançado no Financeiro por veículo ao salvar.</p>
                </div>
              </div>

              <div>
                <span className={labelCls}><ClipboardCheck className="inline w-4 h-4 mr-1 text-[#7a4a12]" />Checklist de Histórico & Vistoria</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-xl border border-[#e2cfa4] bg-white">
                  {CHECKLIST_ITEMS.map(item => (
                    <label key={item.key} className="inline-flex items-center gap-2 text-xs sm:text-sm text-[#4a3413] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(formData.inspection_checklist[item.key])}
                        onChange={e => setFormData({
                          ...formData,
                          inspection_checklist: { ...formData.inspection_checklist, [item.key]: e.target.checked }
                        })}
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {canShowArmoring && (
                <div className="rounded-xl border border-[#e2cfa4] bg-white p-4 space-y-3">
                  <label className="inline-flex items-center gap-2 text-sm font-bold text-[#4a3413] cursor-pointer">
                    <input type="checkbox" checked={Boolean(formData.armored)} onChange={e => setFormData({ ...formData, armored: e.target.checked })} />
                    Veículo Blindado (exibe selo específico no card do estoque)
                  </label>
                  {formData.armored && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#efe1c4]">
                      <div>
                        <label className={labelCls}>Nível da Blindagem</label>
                        <input type="text" value={formData.armored_data.level} onChange={e => setFormData({ ...formData, armored_data: { ...formData.armored_data, level: e.target.value } })} className={fieldCls} placeholder="Ex: Nível III-A" />
                      </div>
                      <div>
                        <label className={labelCls}>Empresa Blindadora</label>
                        <input type="text" value={formData.armored_data.company} onChange={e => setFormData({ ...formData, armored_data: { ...formData.armored_data, company: e.target.value } })} className={fieldCls} placeholder="Ex: Carbon Blindados" />
                      </div>
                      <div>
                        <label className={labelCls}>Ano da Blindagem</label>
                        <input type="text" maxLength={4} value={formData.armored_data.year} onChange={e => setFormData({ ...formData, armored_data: { ...formData.armored_data, year: e.target.value.replace(/\D/g, '') } })} className={fieldCls} placeholder="2024" />
                      </div>
                      <div>
                        <label className={labelCls}>Situação do Certificado / CRV</label>
                        <input type="text" value={formData.armored_data.cert_status} onChange={e => setFormData({ ...formData, armored_data: { ...formData.armored_data, cert_status: e.target.value } })} className={fieldCls} placeholder="Averbação concluída no CRLV-e" />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ABA 5: DOCUMENTOS & ANEXOS (INTERNO) */}
            <div className={activeTab === 'documentos' ? 'space-y-4' : 'hidden'}>
              <div className="rounded-xl border border-[#e2cfa4] bg-[#fdf3df] p-3 text-xs text-[#5b3a12]">
                <strong>Sigilo interno (LGPD):</strong> documentos e referências registradas aqui ficam cifrados em repouso no servidor e nunca são expostos na vitrine pública do site.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {DOC_SLOTS.map(slot => (
                  <div key={slot.key}>
                    <label className={labelCls}>{slot.label}</label>
                    <input
                      type="text"
                      maxLength={180}
                      value={docValue(slot.key)}
                      onChange={e => upsertDoc(slot.key, e.target.value)}
                      className={fieldCls}
                      placeholder="Protocolo, arquivo ou observação interna"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-[#e8d5a8] flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[#8a6a3a]">{selectedVehicle ? 'Alterações propagam imediatamente às demais abas.' : 'O veículo entrará no estoque assim que for salvo.'}</span>
              <div className="flex items-center gap-3">
                <button type="button" onClick={cancelWithoutSaving} disabled={saving} className="min-h-10 rounded-xl border border-[#d8bd85] bg-white px-4 py-2 text-xs font-semibold text-[#6b4310] hover:bg-[#fdf3df]">
                  Cancelar
                </button>
                <button type="submit" disabled={saving || readingPhotos || Boolean(photoError)} aria-busy={saving || undefined} className="min-h-10 rounded-xl bg-[#7a4a12] hover:bg-[#5f3a0e] px-5 py-2 text-xs sm:text-sm font-semibold text-[#fff8ea] shadow-sm disabled:opacity-50">
                  Salvar Veículo
                </button>
              </div>
            </div>
          </fieldset>
        </form>
    </PortalModal>
  );
}
