/**
 * packages/merchant-core/src/pages/StoreView.jsx
 * Aba "Loja" do Painel do Lojista (módulo Core, sempre ativo em Basic, Expert e Premium).
 * Reutilizada pelos 3 visuais sem alterar nem expor dados no site público.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2, Clock, ExternalLink, FileCheck2, Globe, ImagePlus,
  Loader2, Lock, MapPin, Phone, Plus, Receipt, RefreshCw, Save,
  ShieldCheck, Store, Trash2, AlertTriangle
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTier } from '../context/TierContext';
import { apiClient } from '../services/apiClient';
import { storeMediaUrl } from '../services/remote';
import { convertStoreImageToWebp } from '../utils/storeImages';
import {
  MAX_STORE_DIFFERENTIALS,
  MAX_STORE_GALLERY,
  STORE_BUSINESS_DAYS,
  STORE_REGISTRATION_FIELDS,
  STORE_SOCIAL_FIELDS,
  STORE_UFS,
  defaultBusinessHours,
  emptyStoreProfile,
  formatCurrencyFromCents,
  maskBrPhoneInput,
  maskCepInput,
  maskCnpjInput,
  resolveStoreMapData,
  validateStoreForm
} from '../utils/storeProfile';

const PAYMENT_STATUS_META = {
  em_dia: { label: 'Em dia', className: 'bg-emerald-950/60 text-emerald-300 border-emerald-700/60' },
  em_atraso: { label: 'Em atraso', className: 'bg-rose-950/60 text-rose-300 border-rose-700/60' },
  nao_informado: { label: 'Não informado', className: 'bg-slate-800 text-slate-300 border-slate-700' }
};

const INVOICE_STATUS_META = {
  paga: { label: 'Paga', className: 'bg-emerald-950/60 text-emerald-300 border-emerald-700/60' },
  aberta: { label: 'Em aberto', className: 'bg-blue-500/20 text-blue-300 border-blue-500/40' },
  atrasada: { label: 'Atrasada', className: 'bg-rose-950/60 text-rose-300 border-rose-700/60' }
};

const MEDIA_SLOTS = [
  { slot: 'logo', label: 'Logo principal', hint: 'Recomendado WebP até 512px (sem EXIF).' },
  { slot: 'favicon', label: 'Favicon / Ícone', hint: 'Recomendado WebP quadrado até 128px.' },
  { slot: 'cover', label: 'Imagem de capa / banner', hint: 'Recomendado WebP horizontal até 1600px.' }
];

function toFormState(profile) {
  const base = emptyStoreProfile();
  return {
    ...base,
    ...(profile || {}),
    business_hours: {
      ...defaultBusinessHours(),
      ...(profile?.business_hours || {})
    },
    social_links: {
      ...base.social_links,
      ...(profile?.social_links || {})
    },
    differentials: Array.isArray(profile?.differentials) ? [...profile.differentials] : [],
    media: profile?.media || base.media
  };
}

function comparablePayload(form) {
  return {
    store_name: String(form.store_name || '').trim(),
    short_description: String(form.short_description || '').trim(),
    legal_name: String(form.legal_name || '').trim(),
    trade_name: String(form.trade_name || '').trim(),
    cnpj: String(form.cnpj || '').trim(),
    responsible_name: String(form.responsible_name || '').trim(),
    whatsapp: String(form.whatsapp || '').trim(),
    phone: String(form.phone || '').trim(),
    email: String(form.email || '').trim().toLowerCase(),
    address_street: String(form.address_street || '').trim(),
    address_number: String(form.address_number || '').trim(),
    address_complement: String(form.address_complement || '').trim(),
    address_neighborhood: String(form.address_neighborhood || '').trim(),
    address_city: String(form.address_city || '').trim(),
    address_state: String(form.address_state || '').trim().toUpperCase(),
    address_zip: String(form.address_zip || '').trim(),
    maps_url: String(form.maps_url || '').trim(),
    business_hours: form.business_hours,
    social_links: form.social_links,
    about_text: String(form.about_text || '').trim(),
    differentials: (form.differentials || []).map(item => String(item || '').trim())
  };
}

const EMPTY_DEALERSHIP = {};

export function StoreView({ storeKey = 'autoelite', dealership = EMPTY_DEALERSHIP, onDirtyChange }) {
  const { role, isDemoMode } = useAuth();
  const { tier } = useTier();
  const isOwner = role === 'proprietario';
  const canEditGeneral = role === 'proprietario' || role === 'gerente';
  const canEditRegistration = role === 'proprietario';
  const dealershipRef = useRef(dealership);
  dealershipRef.current = dealership;

  const [savedProfile, setSavedProfile] = useState(() => toFormState(emptyStoreProfile(dealership?.nome || '')));
  const [form, setForm] = useState(() => toFormState(emptyStoreProfile(dealership?.nome || '')));
  const [billing, setBilling] = useState(null);
  const [loading, setLoading] = useState(typeof window !== 'undefined');
  const [saving, setSaving] = useState(false);
  const [mediaBusy, setMediaBusy] = useState('');
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [conflictError, setConflictError] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [mediaError, setMediaError] = useState('');
  const [newDifferential, setNewDifferential] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const dirty = useMemo(
    () => JSON.stringify(comparablePayload(form)) !== JSON.stringify(comparablePayload(savedProfile)),
    [form, savedProfile]
  );

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  useEffect(() => {
    if (!dirty || typeof window === 'undefined') return undefined;
    const handleBeforeUnload = event => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    setConflictError(false);
    try {
      const profileData = await apiClient.getStoreProfile(storeKey, dealershipRef.current);
      const next = toFormState(profileData);
      setSavedProfile(next);
      setForm(next);
      if (isOwner) {
        const billingData = await apiClient.getStoreBilling(tier);
        setBilling(billingData);
      } else {
        setBilling(null);
      }
    } catch (error) {
      setLoadError(error?.message || 'Não foi possível carregar os dados da loja.');
    } finally {
      setLoading(false);
    }
  }, [storeKey, isOwner, tier]);

  useEffect(() => {
    if (typeof window !== 'undefined') loadData();
  }, [loadData]);

  const mapData = useMemo(() => resolveStoreMapData(form), [form]);

  const updateField = (name, value) => {
    setSuccessMsg('');
    setSaveError('');
    setFieldErrors(prev => {
      if (!prev[name]) return prev;
      const copy = { ...prev };
      delete copy[name];
      return copy;
    });
    setForm(prev => ({ ...prev, [name]: value }));
  };

  const updateHours = (dayKey, patch) => {
    setSuccessMsg('');
    setSaveError('');
    setFieldErrors(prev => {
      const copy = { ...prev };
      delete copy[`hours_${dayKey}`];
      delete copy.hours_notes;
      return copy;
    });
    setForm(prev => ({
      ...prev,
      business_hours: {
        ...prev.business_hours,
        [dayKey]: dayKey === 'notes' ? patch : { ...prev.business_hours[dayKey], ...patch }
      }
    }));
  };

  const updateSocial = (key, value) => {
    setSuccessMsg('');
    setSaveError('');
    setFieldErrors(prev => {
      if (!prev[`social_${key}`]) return prev;
      const copy = { ...prev };
      delete copy[`social_${key}`];
      return copy;
    });
    setForm(prev => ({
      ...prev,
      social_links: { ...prev.social_links, [key]: value }
    }));
  };

  const handleAddDifferential = () => {
    const trimmed = newDifferential.trim();
    if (!trimmed) return;
    if (form.differentials.length >= MAX_STORE_DIFFERENTIALS) {
      setFieldErrors(prev => ({ ...prev, differentials: `Máximo de ${MAX_STORE_DIFFERENTIALS} diferenciais.` }));
      return;
    }
    if (trimmed.length > 80 || /<\/?[a-z!/][^>]*>/i.test(trimmed)) {
      setFieldErrors(prev => ({ ...prev, differentials: 'Use texto simples de até 80 caracteres.' }));
      return;
    }
    setFieldErrors(prev => {
      const copy = { ...prev };
      delete copy.differentials;
      return copy;
    });
    setForm(prev => ({ ...prev, differentials: [...prev.differentials, trimmed] }));
    setNewDifferential('');
  };

  const handleRemoveDifferential = index => {
    setForm(prev => ({
      ...prev,
      differentials: prev.differentials.filter((_, idx) => idx !== index)
    }));
  };

  const handleSave = async event => {
    event?.preventDefault();
    if (!canEditGeneral || saving) return;

    const validation = validateStoreForm(form);
    if (Object.keys(validation).length > 0) {
      setFieldErrors(validation);
      setSaveError('Corrija os campos destacados antes de salvar.');
      return;
    }

    setSaving(true);
    setSaveError('');
    setSuccessMsg('');
    setConflictError(false);

    try {
      const payload = {
        ...comparablePayload(form),
        version: savedProfile.version
      };
      if (!canEditRegistration) {
        for (const regField of STORE_REGISTRATION_FIELDS) {
          payload[regField] = savedProfile[regField];
        }
      }
      const res = await apiClient.updateStoreProfile(storeKey, payload, dealership);
      const updated = toFormState(res.profile || form);
      setSavedProfile(updated);
      setForm(prev => ({ ...updated, media: updated.media || prev.media }));
      setSuccessMsg('Dados da loja salvos com sucesso.');
    } catch (error) {
      if (error?.status === 409) {
        setConflictError(true);
      }
      setSaveError(error?.message || 'Não foi possível salvar os dados da loja.');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadMedia = async (slot, fileList) => {
    const file = fileList?.[0];
    if (!file || !canEditGeneral) return;
    setMediaError('');
    setMediaBusy(slot);
    try {
      const webpDataUrl = await convertStoreImageToWebp(file, slot);
      const res = await apiClient.uploadStoreMedia(
        storeKey,
        { slot, data: webpDataUrl, alt_text: form.store_name ? `${form.store_name} - ${slot}` : slot },
        dealership
      );
      if (res.profile) {
        const nextMedia = res.profile.media;
        setSavedProfile(prev => ({ ...prev, media: nextMedia }));
        setForm(prev => ({ ...prev, media: nextMedia }));
      } else if (res.media) {
        const applyMedia = current => {
          const nextMedia = { ...current.media };
          if (slot === 'gallery') nextMedia.gallery = [...(nextMedia.gallery || []), res.media];
          else nextMedia[slot] = res.media;
          return { ...current, media: nextMedia };
        };
        setSavedProfile(applyMedia);
        setForm(applyMedia);
      }
      setSuccessMsg('Imagem enviada e convertida para WebP sem metadados.');
    } catch (error) {
      setMediaError(error?.message || 'Não foi possível enviar a imagem.');
    } finally {
      setMediaBusy('');
    }
  };

  const handleUpdateAlt = async (mediaItem, altText) => {
    if (!canEditGeneral || !mediaItem?.id) return;
    setMediaError('');
    try {
      const res = await apiClient.updateStoreMedia(storeKey, mediaItem.id, { alt_text: altText }, dealership);
      const updatedItem = res.media || { ...mediaItem, alt_text: altText };
      const applyUpdate = current => {
        const nextMedia = { ...current.media };
        if (updatedItem.slot === 'gallery') {
          nextMedia.gallery = (nextMedia.gallery || []).map(item => (item.id === updatedItem.id ? updatedItem : item));
        } else {
          nextMedia[updatedItem.slot] = updatedItem;
        }
        return { ...current, media: nextMedia };
      };
      setSavedProfile(applyUpdate);
      setForm(applyUpdate);
    } catch (error) {
      setMediaError(error?.message || 'Não foi possível atualizar o texto alternativo.');
    }
  };

  const handleDeleteMedia = async mediaItem => {
    if (!canEditGeneral || !mediaItem?.id) return;
    setMediaError('');
    setMediaBusy(String(mediaItem.id));
    try {
      await apiClient.deleteStoreMedia(storeKey, mediaItem.id, dealership);
      const applyDelete = current => {
        const nextMedia = { ...current.media };
        if (mediaItem.slot === 'gallery') {
          nextMedia.gallery = (nextMedia.gallery || []).filter(item => item.id !== mediaItem.id);
        } else {
          nextMedia[mediaItem.slot] = null;
        }
        return { ...current, media: nextMedia };
      };
      setSavedProfile(applyDelete);
      setForm(applyDelete);
    } catch (error) {
      setMediaError(error?.message || 'Não foi possível remover a imagem.');
    } finally {
      setMediaBusy('');
    }
  };

  if (loading) {
    return (
      <div data-merchant-store role="status" className="p-8 rounded-2xl bg-slate-900/80 border border-slate-700/80 flex items-center gap-3 text-slate-300">
        <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
        <span>Carregando informações da loja…</span>
      </div>
    );
  }

  if (loadError) {
    return (
      <div data-merchant-store role="alert" className="p-6 rounded-2xl bg-rose-950/60 border border-rose-700/60 space-y-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-white">Erro ao carregar a aba Loja</h1>
            <p className="text-sm text-rose-200">{loadError}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-500"
        >
          <RefreshCw className="w-4 h-4" />
          Tentar novamente
        </button>
      </div>
    );
  }

  const inputClass = invalid => `w-full rounded-xl border ${invalid ? 'border-rose-500' : 'border-slate-700'} bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-400 disabled:opacity-65`;

  return (
    <form data-merchant-store onSubmit={handleSave} className="space-y-6 pb-10">
      {/* Cabeçalho e barra de salvamento */}
      <header className="rounded-2xl bg-slate-900/80 border border-slate-700/80 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Store className="w-5 h-5 text-blue-400" />
            <h1 className="text-2xl font-bold text-white">Loja</h1>
            {dirty && (
              <span data-store-dirty className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                Alterações não salvas
              </span>
            )}
          </div>
          <p className="text-sm text-slate-400">
            Cadastro institucional, imagens, canais e localização da loja no painel. Estes dados permanecem restritos ao painel e não alteram a vitrine pública de demonstração.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canEditGeneral ? (
            <button
              type="submit"
              disabled={saving || !dirty}
              className="inline-flex items-center gap-2 min-h-11 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {saving ? 'Salvando…' : 'Salvar alterações'}
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-700 bg-slate-800/60 text-xs text-slate-300">
              <Lock className="w-3.5 h-3.5" />
              Modo somente leitura para atendente
            </span>
          )}
        </div>
      </header>

      {saveError && (
        <div role="alert" className="rounded-2xl border border-rose-700/60 bg-rose-950/60 p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-rose-200">{saveError}</p>
          {conflictError && (
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Recarregar dados
            </button>
          )}
        </div>
      )}

      {successMsg && (
        <div role="status" className="rounded-2xl border border-emerald-700/60 bg-emerald-950/60 p-4 text-sm text-emerald-200">
          {successMsg}
        </div>
      )}

      {/* A) Identidade e Imagens */}
      <section aria-labelledby="store-identity-heading" className="rounded-2xl bg-slate-900/80 border border-slate-700/80 p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Building2 className="w-5 h-5 text-blue-400" />
          <h2 id="store-identity-heading" className="text-lg font-bold text-white">Identidade e Imagens</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1.5 text-sm">
            <span className="font-medium text-slate-200">Nome da loja</span>
            <input
              type="text"
              maxLength={120}
              disabled={!canEditGeneral}
              value={form.store_name}
              onChange={e => updateField('store_name', e.target.value)}
              aria-invalid={Boolean(fieldErrors.store_name)}
              className={inputClass(fieldErrors.store_name)}
              placeholder="Ex.: Auto Silva Veículos"
            />
            {fieldErrors.store_name && <span className="block text-xs text-rose-400">{fieldErrors.store_name}</span>}
          </label>

          <label className="space-y-1.5 text-sm">
            <span className="font-medium text-slate-200">Descrição curta ({String(form.short_description || '').length}/240)</span>
            <input
              type="text"
              maxLength={240}
              disabled={!canEditGeneral}
              value={form.short_description}
              onChange={e => updateField('short_description', e.target.value)}
              aria-invalid={Boolean(fieldErrors.short_description)}
              className={inputClass(fieldErrors.short_description)}
              placeholder="Seminovos selecionados e atendimento consultivo"
            />
            {fieldErrors.short_description && <span className="block text-xs text-rose-400">{fieldErrors.short_description}</span>}
          </label>
        </div>

        <p className="text-xs text-slate-400">
          Imagens são convertidas automaticamente para <strong>WebP</strong> no navegador com remoção de metadados EXIF/GPS antes do envio. Formatos aceitos: WebP, PNG e JPEG (SVG é proibido).
        </p>

        {mediaError && <p role="alert" className="text-xs text-rose-400 font-medium">{mediaError}</p>}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {MEDIA_SLOTS.map(({ slot, label, hint }) => {
            const media = form.media?.[slot];
            return (
              <div key={slot} className="rounded-xl border border-slate-700/80 bg-slate-800/40 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white">{label}</h3>
                    <p className="text-xs text-slate-400">{hint}</p>
                  </div>
                  {media && canEditGeneral && (
                    <button
                      type="button"
                      onClick={() => handleDeleteMedia(media)}
                      disabled={mediaBusy === String(media.id)}
                      aria-label={`Remover ${label}`}
                      className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-950/60"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {media ? (
                  <div className="space-y-2">
                    <img
                      src={storeMediaUrl(media.url)}
                      alt={media.alt_text || label}
                      className="w-full h-28 object-contain rounded-lg bg-slate-950 border border-slate-700/60 p-1"
                    />
                    <input
                      type="text"
                      maxLength={160}
                      disabled={!canEditGeneral}
                      defaultValue={media.alt_text || ''}
                      onBlur={e => {
                        if (e.target.value !== (media.alt_text || '')) handleUpdateAlt(media, e.target.value);
                      }}
                      aria-label={`Texto alternativo para ${label}`}
                      placeholder="Texto alternativo da imagem"
                      className={inputClass(false)}
                    />
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic py-4 text-center border border-dashed border-slate-700 rounded-lg">Nenhuma imagem enviada</p>
                )}

                {canEditGeneral && (
                  <label className="inline-flex items-center justify-center gap-2 w-full px-3 py-2 rounded-xl border border-slate-600 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer">
                    <ImagePlus className="w-4 h-4" />
                    <span>{mediaBusy === slot ? 'Processando…' : media ? `Substituir ${label}` : `Enviar ${label}`}</span>
                    <input
                      type="file"
                      accept="image/webp,image/png,image/jpeg"
                      disabled={Boolean(mediaBusy)}
                      onChange={e => {
                        handleUploadMedia(slot, e.target.files);
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>
                )}
              </div>
            );
          })}
        </div>

        {/* Galeria da loja */}
        <div className="space-y-3 pt-2 border-t border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">Galeria da loja ({form.media?.gallery?.length || 0}/{MAX_STORE_GALLERY})</h3>
              <p className="text-xs text-slate-400">Fotos de fachada, equipe ou ambiente interno.</p>
            </div>
            {canEditGeneral && (form.media?.gallery?.length || 0) < MAX_STORE_GALLERY && (
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold cursor-pointer hover:bg-blue-500">
                <ImagePlus className="w-4 h-4" />
                <span>{mediaBusy === 'gallery' ? 'Enviando…' : 'Adicionar foto à galeria'}</span>
                <input
                  type="file"
                  accept="image/webp,image/png,image/jpeg"
                  disabled={Boolean(mediaBusy)}
                  onChange={e => {
                    handleUploadMedia('gallery', e.target.files);
                    e.target.value = '';
                  }}
                  className="sr-only"
                />
              </label>
            )}
          </div>

          {form.media?.gallery?.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {form.media.gallery.map((photo, index) => (
                <div key={photo.id} className="rounded-xl border border-slate-700/80 bg-slate-800/40 p-3 space-y-2">
                  <img
                    src={storeMediaUrl(photo.url)}
                    alt={photo.alt_text || `Foto da loja ${index + 1}`}
                    className="w-full h-36 object-cover rounded-lg bg-slate-950"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={160}
                      disabled={!canEditGeneral}
                      defaultValue={photo.alt_text || ''}
                      onBlur={e => {
                        if (e.target.value !== (photo.alt_text || '')) handleUpdateAlt(photo, e.target.value);
                      }}
                      aria-label={`Texto alternativo da foto ${index + 1}`}
                      placeholder="Descrição alternativa da foto"
                      className={inputClass(false)}
                    />
                    {canEditGeneral && (
                      <button
                        type="button"
                        onClick={() => handleDeleteMedia(photo)}
                        disabled={mediaBusy === String(photo.id)}
                        aria-label={`Excluir foto ${index + 1} da galeria`}
                        className="p-2 rounded-lg text-rose-400 hover:bg-rose-950/60 shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400">Nenhuma foto cadastrada na galeria da loja.</p>
          )}
        </div>
      </section>

      {/* B) Dados cadastrais */}
      <section aria-labelledby="store-registration-heading" className="rounded-2xl bg-slate-900/80 border border-slate-700/80 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileCheck2 className="w-5 h-5 text-blue-400" />
            <h2 id="store-registration-heading" className="text-lg font-bold text-white">Dados Cadastrais</h2>
          </div>
          {!canEditRegistration && (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
              <Lock className="w-3.5 h-3.5" />
              Alteração exclusiva do proprietário
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1.5 text-sm">
            <span className="font-medium text-slate-200">Razão social</span>
            <input
              type="text"
              maxLength={160}
              readOnly={!canEditRegistration}
              disabled={!canEditRegistration}
              value={form.legal_name}
              onChange={e => updateField('legal_name', e.target.value)}
              aria-invalid={Boolean(fieldErrors.legal_name)}
              className={inputClass(fieldErrors.legal_name)}
              placeholder="Razão social completa Ltda"
            />
            {fieldErrors.legal_name && <span className="block text-xs text-rose-400">{fieldErrors.legal_name}</span>}
          </label>

          <label className="space-y-1.5 text-sm">
            <span className="font-medium text-slate-200">Nome fantasia</span>
            <input
              type="text"
              maxLength={160}
              readOnly={!canEditRegistration}
              disabled={!canEditRegistration}
              value={form.trade_name}
              onChange={e => updateField('trade_name', e.target.value)}
              aria-invalid={Boolean(fieldErrors.trade_name)}
              className={inputClass(fieldErrors.trade_name)}
              placeholder="Nome fantasia da empresa"
            />
            {fieldErrors.trade_name && <span className="block text-xs text-rose-400">{fieldErrors.trade_name}</span>}
          </label>

          <label className="space-y-1.5 text-sm">
            <span className="font-medium text-slate-200">CNPJ</span>
            <input
              type="text"
              inputMode="numeric"
              maxLength={18}
              readOnly={!canEditRegistration}
              disabled={!canEditRegistration}
              value={form.cnpj}
              onChange={e => updateField('cnpj', maskCnpjInput(e.target.value))}
              aria-invalid={Boolean(fieldErrors.cnpj)}
              className={inputClass(fieldErrors.cnpj)}
              placeholder="00.000.000/0000-00"
            />
            {fieldErrors.cnpj && <span className="block text-xs text-rose-400">{fieldErrors.cnpj}</span>}
          </label>

          <label className="space-y-1.5 text-sm">
            <span className="font-medium text-slate-200">Nome do responsável</span>
            <input
              type="text"
              maxLength={120}
              readOnly={!canEditRegistration}
              disabled={!canEditRegistration}
              value={form.responsible_name}
              onChange={e => updateField('responsible_name', e.target.value)}
              aria-invalid={Boolean(fieldErrors.responsible_name)}
              className={inputClass(fieldErrors.responsible_name)}
              placeholder="Nome do responsável legal"
            />
            {fieldErrors.responsible_name && <span className="block text-xs text-rose-400">{fieldErrors.responsible_name}</span>}
          </label>
        </div>
      </section>

      {/* C) Contato */}
      <section aria-labelledby="store-contact-heading" className="rounded-2xl bg-slate-900/80 border border-slate-700/80 p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Phone className="w-5 h-5 text-blue-400" />
          <h2 id="store-contact-heading" className="text-lg font-bold text-white">Contato</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="space-y-1.5 text-sm">
            <span className="font-medium text-slate-200">WhatsApp</span>
            <input
              type="tel"
              maxLength={20}
              disabled={!canEditGeneral}
              value={form.whatsapp}
              onChange={e => updateField('whatsapp', maskBrPhoneInput(e.target.value))}
              aria-invalid={Boolean(fieldErrors.whatsapp)}
              className={inputClass(fieldErrors.whatsapp)}
              placeholder="(61) 99999-8888"
            />
            {fieldErrors.whatsapp && <span className="block text-xs text-rose-400">{fieldErrors.whatsapp}</span>}
          </label>

          <label className="space-y-1.5 text-sm">
            <span className="font-medium text-slate-200">Telefone fixo / comercial</span>
            <input
              type="tel"
              maxLength={20}
              disabled={!canEditGeneral}
              value={form.phone}
              onChange={e => updateField('phone', maskBrPhoneInput(e.target.value))}
              aria-invalid={Boolean(fieldErrors.phone)}
              className={inputClass(fieldErrors.phone)}
              placeholder="(61) 3333-4444"
            />
            {fieldErrors.phone && <span className="block text-xs text-rose-400">{fieldErrors.phone}</span>}
          </label>

          <label className="space-y-1.5 text-sm">
            <span className="font-medium text-slate-200">E-mail de atendimento</span>
            <input
              type="email"
              maxLength={160}
              disabled={!canEditGeneral}
              value={form.email}
              onChange={e => updateField('email', e.target.value)}
              aria-invalid={Boolean(fieldErrors.email)}
              className={inputClass(fieldErrors.email)}
              placeholder="contato@sualoja.com.br"
            />
            {fieldErrors.email && <span className="block text-xs text-rose-400">{fieldErrors.email}</span>}
          </label>
        </div>
      </section>

      {/* D) Endereço e Mapa */}
      <section aria-labelledby="store-address-heading" className="rounded-2xl bg-slate-900/80 border border-slate-700/80 p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <MapPin className="w-5 h-5 text-blue-400" />
          <h2 id="store-address-heading" className="text-lg font-bold text-white">Endereço e Mapa</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <label className="md:col-span-6 space-y-1.5 text-sm">
            <span className="font-medium text-slate-200">Logradouro</span>
            <input type="text" maxLength={160} disabled={!canEditGeneral} value={form.address_street} onChange={e => updateField('address_street', e.target.value)} className={inputClass(fieldErrors.address_street)} />
          </label>
          <label className="md:col-span-2 space-y-1.5 text-sm">
            <span className="font-medium text-slate-200">Número</span>
            <input type="text" maxLength={20} disabled={!canEditGeneral} value={form.address_number} onChange={e => updateField('address_number', e.target.value)} className={inputClass(fieldErrors.address_number)} />
          </label>
          <label className="md:col-span-4 space-y-1.5 text-sm">
            <span className="font-medium text-slate-200">Complemento</span>
            <input type="text" maxLength={80} disabled={!canEditGeneral} value={form.address_complement} onChange={e => updateField('address_complement', e.target.value)} className={inputClass(fieldErrors.address_complement)} />
          </label>
          <label className="md:col-span-4 space-y-1.5 text-sm">
            <span className="font-medium text-slate-200">Bairro</span>
            <input type="text" maxLength={100} disabled={!canEditGeneral} value={form.address_neighborhood} onChange={e => updateField('address_neighborhood', e.target.value)} className={inputClass(fieldErrors.address_neighborhood)} />
          </label>
          <label className="md:col-span-4 space-y-1.5 text-sm">
            <span className="font-medium text-slate-200">Cidade</span>
            <input type="text" maxLength={100} disabled={!canEditGeneral} value={form.address_city} onChange={e => updateField('address_city', e.target.value)} className={inputClass(fieldErrors.address_city)} />
          </label>
          <label className="md:col-span-2 space-y-1.5 text-sm">
            <span className="font-medium text-slate-200">UF</span>
            <select disabled={!canEditGeneral} value={form.address_state} onChange={e => updateField('address_state', e.target.value)} aria-invalid={Boolean(fieldErrors.address_state)} className={inputClass(fieldErrors.address_state)}>
              <option value="">UF</option>
              {STORE_UFS.map(uf => <option key={uf} value={uf}>{uf}</option>)}
            </select>
            {fieldErrors.address_state && <span className="block text-xs text-rose-400">{fieldErrors.address_state}</span>}
          </label>
          <label className="md:col-span-2 space-y-1.5 text-sm">
            <span className="font-medium text-slate-200">CEP</span>
            <input type="text" inputMode="numeric" maxLength={9} disabled={!canEditGeneral} value={form.address_zip} onChange={e => updateField('address_zip', maskCepInput(e.target.value))} aria-invalid={Boolean(fieldErrors.address_zip)} className={inputClass(fieldErrors.address_zip)} placeholder="00000-000" />
            {fieldErrors.address_zip && <span className="block text-xs text-rose-400">{fieldErrors.address_zip}</span>}
          </label>
          <label className="md:col-span-12 space-y-1.5 text-sm">
            <span className="font-medium text-slate-200">Link do Google Maps (HTTPS oficial)</span>
            <input
              type="url"
              maxLength={600}
              disabled={!canEditGeneral}
              value={form.maps_url}
              onChange={e => updateField('maps_url', e.target.value)}
              aria-invalid={Boolean(fieldErrors.maps_url)}
              className={inputClass(fieldErrors.maps_url)}
              placeholder="https://www.google.com/maps/place/..."
            />
            {fieldErrors.maps_url && <span className="block text-xs text-rose-400">{fieldErrors.maps_url}</span>}
          </label>
        </div>

        {/* Localização exibida junta após informar endereço ou link */}
        {mapData.hasLocation ? (
          <div data-store-map-preview className="grid grid-cols-1 lg:grid-cols-12 gap-4 rounded-xl border border-slate-700/80 bg-slate-800/40 p-4 items-center">
            <div className="lg:col-span-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">Localização cadastrada</h3>
              {mapData.formattedAddress && (
                <p className="text-sm text-slate-300 leading-relaxed">{mapData.formattedAddress}</p>
              )}
              <a
                href={mapData.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500"
              >
                <ExternalLink className="w-4 h-4" />
                Abrir no Google Maps
              </a>
            </div>
            <div className="lg:col-span-7">
              <iframe
                title="Mapa da localização da loja"
                src={mapData.embedUrl}
                sandbox="allow-scripts allow-same-origin"
                referrerPolicy="no-referrer"
                loading="lazy"
                className="w-full h-56 rounded-xl border border-slate-700 bg-slate-950"
              />
            </div>
          </div>
        ) : (
          <div data-store-map-empty className="rounded-xl border border-dashed border-slate-700 p-4 text-sm text-slate-400">
            Preencha o endereço estruturado ou informe um link oficial do Google Maps para visualizar o link de rota e o mapa incorporado nesta tela.
          </div>
        )}
      </section>

      {/* E) Horário de funcionamento */}
      <section aria-labelledby="store-hours-heading" className="rounded-2xl bg-slate-900/80 border border-slate-700/80 p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Clock className="w-5 h-5 text-blue-400" />
          <h2 id="store-hours-heading" className="text-lg font-bold text-white">Horário de Funcionamento</h2>
        </div>

        <div className="space-y-2.5">
          {STORE_BUSINESS_DAYS.map(({ key, label }) => {
            const entry = form.business_hours?.[key] || { closed: false, open: '08:00', close: '18:00' };
            return (
              <div key={key} className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:items-center rounded-xl border border-slate-800 bg-slate-800/30 p-3">
                <span className="sm:col-span-3 text-sm font-medium text-slate-200">{label}</span>
                <label className="sm:col-span-3 inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEditGeneral}
                    checked={Boolean(entry.closed)}
                    onChange={e => updateHours(key, { closed: e.target.checked })}
                  />
                  <span>Fechado</span>
                </label>
                {!entry.closed ? (
                  <>
                    <label className="sm:col-span-3 flex items-center gap-2 text-xs text-slate-300">
                      <span>Abre</span>
                      <input
                        type="time"
                        disabled={!canEditGeneral}
                        value={entry.open || ''}
                        onChange={e => updateHours(key, { open: e.target.value })}
                        className={inputClass(fieldErrors[`hours_${key}`])}
                      />
                    </label>
                    <label className="sm:col-span-3 flex items-center gap-2 text-xs text-slate-300">
                      <span>Fecha</span>
                      <input
                        type="time"
                        disabled={!canEditGeneral}
                        value={entry.close || ''}
                        onChange={e => updateHours(key, { close: e.target.value })}
                        className={inputClass(fieldErrors[`hours_${key}`])}
                      />
                    </label>
                  </>
                ) : (
                  <span className="sm:col-span-6 text-xs text-slate-400 italic">Sem atendimento presencial</span>
                )}
                {fieldErrors[`hours_${key}`] && (
                  <p className="sm:col-span-12 text-xs text-rose-400">{fieldErrors[`hours_${key}`]}</p>
                )}
              </div>
            );
          })}
        </div>

        <label className="block space-y-1.5 text-sm">
          <span className="font-medium text-slate-200">Observações (feriados e exceções)</span>
          <textarea
            rows={2}
            maxLength={300}
            disabled={!canEditGeneral}
            value={form.business_hours?.notes || ''}
            onChange={e => updateHours('notes', e.target.value)}
            aria-invalid={Boolean(fieldErrors.hours_notes)}
            className={inputClass(fieldErrors.hours_notes)}
            placeholder="Ex.: Feriados atendemos apenas mediante agendamento."
          />
          {fieldErrors.hours_notes && <span className="block text-xs text-rose-400">{fieldErrors.hours_notes}</span>}
        </label>
      </section>

      {/* F) Redes sociais e links */}
      <section aria-labelledby="store-social-heading" className="rounded-2xl bg-slate-900/80 border border-slate-700/80 p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Globe className="w-5 h-5 text-blue-400" />
          <h2 id="store-social-heading" className="text-lg font-bold text-white">Redes Sociais e Links</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {STORE_SOCIAL_FIELDS.map(({ key, label, placeholder }) => (
            <label key={key} className="space-y-1.5 text-sm">
              <span className="font-medium text-slate-200">{label}</span>
              <input
                type="url"
                maxLength={300}
                disabled={!canEditGeneral}
                value={form.social_links?.[key] || ''}
                onChange={e => updateSocial(key, e.target.value)}
                aria-invalid={Boolean(fieldErrors[`social_${key}`])}
                className={inputClass(fieldErrors[`social_${key}`])}
                placeholder={placeholder}
              />
              {fieldErrors[`social_${key}`] && <span className="block text-xs text-rose-400">{fieldErrors[`social_${key}`]}</span>}
            </label>
          ))}
        </div>
      </section>

      {/* G) Sobre a loja */}
      <section aria-labelledby="store-about-heading" className="rounded-2xl bg-slate-900/80 border border-slate-700/80 p-5 sm:p-6 space-y-4">
        <h2 id="store-about-heading" className="text-lg font-bold text-white">Sobre a Loja</h2>

        <label className="block space-y-1.5 text-sm">
          <span className="font-medium text-slate-200">Texto institucional ({String(form.about_text || '').length}/2000)</span>
          <textarea
            rows={4}
            maxLength={2000}
            disabled={!canEditGeneral}
            value={form.about_text}
            onChange={e => updateField('about_text', e.target.value)}
            aria-invalid={Boolean(fieldErrors.about_text)}
            className={inputClass(fieldErrors.about_text)}
            placeholder="Conte a história da loja, política de garantia e diferenciais de atendimento."
          />
          {fieldErrors.about_text && <span className="block text-xs text-rose-400">{fieldErrors.about_text}</span>}
        </label>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-200">
              Diferenciais e serviços oferecidos ({form.differentials.length}/{MAX_STORE_DIFFERENTIALS})
            </span>
          </div>

          {canEditGeneral && (
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                maxLength={80}
                value={newDifferential}
                onChange={e => setNewDifferential(e.target.value)}
                aria-label="Novo diferencial da loja"
                placeholder="Ex.: Laudo cautelar em todo o estoque"
                className={inputClass(fieldErrors.differentials)}
              />
              <button
                type="button"
                onClick={handleAddDifferential}
                disabled={form.differentials.length >= MAX_STORE_DIFFERENTIALS || !newDifferential.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-500 disabled:opacity-50 shrink-0"
              >
                <Plus className="w-4 h-4" />
                Adicionar
              </button>
            </div>
          )}

          {fieldErrors.differentials && <p className="text-xs text-rose-400">{fieldErrors.differentials}</p>}

          {form.differentials.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {form.differentials.map((item, idx) => (
                <li key={`${item}-${idx}`} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-slate-700 bg-slate-800/60 text-xs font-medium text-slate-200">
                  <span>{item}</span>
                  {canEditGeneral && (
                    <button
                      type="button"
                      onClick={() => handleRemoveDifferential(idx)}
                      aria-label={`Remover diferencial ${item}`}
                      className="text-rose-400 hover:text-rose-300"
                    >
                      ×
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-400">Nenhum diferencial cadastrado.</p>
          )}
        </div>
      </section>

      {/* H) Plano e mensalidade — SOMENTE proprietário e SOMENTE LEITURA */}
      {isOwner && billing && (
        <section data-store-billing aria-labelledby="store-billing-heading" className="rounded-2xl bg-slate-900/80 border border-slate-700/80 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-blue-400" />
              <h2 id="store-billing-heading" className="text-lg font-bold text-white">Plano e Mensalidade</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-slate-700 bg-slate-800/60 text-xs font-medium text-slate-300">
                <Lock className="w-3 h-3" />
                Somente leitura (informado pelo fornecedor)
              </span>
              {(isDemoMode || billing.demo) && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-full border border-amber-500/40 bg-amber-500/15 text-xs font-semibold text-amber-300">
                  {billing.billing_label || 'valores de exemplo (demonstração)'}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Detalhamento da mensalidade */}
            <div className="lg:col-span-7 rounded-xl border border-slate-700/80 bg-slate-800/40 p-4 space-y-3">
              <h3 className="text-sm font-semibold text-white">Detalhamento mensal</h3>
              <dl className="space-y-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-300">Pacote contratado: <strong>{billing.package_name}</strong></dt>
                  <dd className="font-semibold text-white">{formatCurrencyFromCents(billing.package_amount_cents)}</dd>
                </div>

                {billing.addons?.length > 0 ? (
                  billing.addons.map(addon => (
                    <div key={addon.id} className="flex items-center justify-between gap-2 pl-3 border-l-2 border-slate-700">
                      <dt className="text-slate-300">Módulo avulso: {addon.name}</dt>
                      <dd className="font-medium text-slate-200">{formatCurrencyFromCents(addon.amount_cents)}</dd>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-400">Nenhum módulo avulso contratado.</p>
                )}

                {billing.adjustments?.map((adj, idx) => (
                  <div key={`${adj.label}-${idx}`} className="flex items-center justify-between gap-2 pl-3 border-l-2 border-slate-700">
                    <dt className="text-slate-300">{adj.label}</dt>
                    <dd className="font-medium text-slate-200">{formatCurrencyFromCents(adj.amount_cents)}</dd>
                  </div>
                ))}

                <div className="pt-2 border-t border-slate-700 flex items-center justify-between gap-2 text-base font-bold">
                  <dt className="text-white">Total mensal</dt>
                  <dd className="text-blue-400">{formatCurrencyFromCents(billing.total_cents)}</dd>
                </div>
              </dl>
            </div>

            {/* Status e canal */}
            <div className="lg:col-span-5 rounded-xl border border-slate-700/80 bg-slate-800/40 p-4 space-y-3 text-sm">
              <h3 className="text-sm font-semibold text-white">Condições e situação</h3>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Status do pagamento:</span>
                  <span className={`px-2.5 py-0.5 rounded-full border text-xs font-semibold ${(PAYMENT_STATUS_META[billing.payment_status] || PAYMENT_STATUS_META.nao_informado).className}`}>
                    {(PAYMENT_STATUS_META[billing.payment_status] || PAYMENT_STATUS_META.nao_informado).label}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Dia de vencimento:</span>
                  <span className="text-white font-medium">{billing.due_day ? `Todo dia ${billing.due_day}` : 'Não informado'}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Forma de pagamento:</span>
                  <span className="text-white font-medium">{billing.payment_method || 'Não informado'}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Atualizado pelo fornecedor:</span>
                  <span className="text-slate-300 text-xs">
                    {billing.provider_updated_at ? new Date(billing.provider_updated_at).toLocaleDateString('pt-BR') : 'Não informado'}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-700">
                  <span className="block text-xs text-slate-400">Canal do fornecedor (suporte / financeiro):</span>
                  <span className="text-sm font-medium text-white">{billing.provider_contact || 'Não informado'}</span>
                </div>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-400 rounded-xl border border-slate-800 bg-slate-800/30 p-3">
            {billing.billing_notice}
          </p>

          {/* Histórico de faturas */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-blue-400" />
              <h3 className="text-sm font-semibold text-white">Histórico de faturas</h3>
            </div>
            {billing.invoices?.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-slate-700/80">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-800/60 text-slate-300">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Referência</th>
                      <th className="px-3 py-2.5 font-semibold">Valor</th>
                      <th className="px-3 py-2.5 font-semibold">Vencimento</th>
                      <th className="px-3 py-2.5 font-semibold">Situação</th>
                      <th className="px-3 py-2.5 font-semibold">Pagamento</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {billing.invoices.map(inv => {
                      const st = INVOICE_STATUS_META[inv.status] || { label: inv.status, className: 'bg-slate-800 text-slate-300 border-slate-700' };
                      return (
                        <tr key={inv.id} className="text-slate-200">
                          <td className="px-3 py-2.5 font-medium">{inv.reference_month}</td>
                          <td className="px-3 py-2.5">{formatCurrencyFromCents(inv.amount_cents)}</td>
                          <td className="px-3 py-2.5">{inv.due_date}</td>
                          <td className="px-3 py-2.5">
                            <span className={`inline-flex px-2 py-0.5 rounded-full border text-xs font-semibold ${st.className}`}>{st.label}</span>
                          </td>
                          <td className="px-3 py-2.5 text-slate-400">{inv.paid_at || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-400">Nenhuma fatura registrada.</p>
            )}
          </div>
        </section>
      )}
    </form>
  );
}
