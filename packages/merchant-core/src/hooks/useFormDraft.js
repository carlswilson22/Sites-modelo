/**
 * packages/merchant-core/src/hooks/useFormDraft.js
 * Hook reutilizável para persistência automática de rascunhos entre abas e recarregamentos.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { clearFormDraft, readFormDraft, writeFormDraft } from '../utils/draftStorage.js';

export function useFormDraft({
  storeKey = 'default',
  formId,
  recordId = 'novo',
  value,
  baseline,
  onRestore,
  enabled = true,
  debounceMs = 280
}) {
  const scopeKey = `${storeKey}:${formId}:${recordId ?? 'novo'}`;
  const initialRecord = useRef(recordId ?? 'novo');
  initialRecord.current = recordId ?? 'novo';

  const latestValue = useRef(value);
  latestValue.current = value;

  const latestBaseline = useRef(baseline);
  latestBaseline.current = baseline;

  const dirtyRef = useRef(false);
  const suppressedRef = useRef(false);
  const restoredScopeRef = useRef('');

  const [hasDraft, setHasDraft] = useState(false);
  const [savedAt, setSavedAt] = useState('');
  const [quotaWarning, setQuotaWarning] = useState(false);

  const isDifferentFromBaseline = useCallback((candidate) => {
    try {
      return JSON.stringify(candidate) !== JSON.stringify(latestBaseline.current);
    } catch {
      return true;
    }
  }, []);

  // Carrega rascunho existente ao montar ou ao trocar o registro alvo
  useEffect(() => {
    if (!enabled || !formId) return;
    if (restoredScopeRef.current === scopeKey) return;
    restoredScopeRef.current = scopeKey;
    suppressedRef.current = false;

    const existing = readFormDraft(storeKey, formId, recordId ?? 'novo');
    if (existing?.data && isDifferentFromBaseline(existing.data)) {
      dirtyRef.current = true;
      setHasDraft(true);
      setSavedAt(existing.updatedAt || '');
      onRestore?.(existing.data, existing);
    } else {
      dirtyRef.current = false;
      setHasDraft(Boolean(existing?.data));
      setSavedAt(existing?.updatedAt || '');
    }
  }, [enabled, formId, recordId, scopeKey, storeKey, isDifferentFromBaseline, onRestore]);

  const persistNow = useCallback(() => {
    if (!enabled || !formId || suppressedRef.current) return;
    const current = latestValue.current;
    if (!isDifferentFromBaseline(current)) {
      dirtyRef.current = false;
      clearFormDraft(storeKey, formId, initialRecord.current);
      setHasDraft(false);
      setSavedAt('');
      return;
    }
    dirtyRef.current = true;
    const res = writeFormDraft(storeKey, formId, initialRecord.current, current);
    if (res.ok) {
      setHasDraft(true);
      setSavedAt(new Date().toISOString());
      setQuotaWarning(false);
    } else if (res.quotaExceeded) {
      setQuotaWarning(true);
    }
  }, [enabled, formId, storeKey, isDifferentFromBaseline]);

  // Debounce durante digitação
  useEffect(() => {
    if (!enabled || !formId) return undefined;
    if (!isDifferentFromBaseline(value)) {
      dirtyRef.current = false;
      return undefined;
    }
    dirtyRef.current = true;
    const timer = window.setTimeout(persistNow, debounceMs);
    return () => window.clearTimeout(timer);
  }, [enabled, formId, value, debounceMs, persistNow, isDifferentFromBaseline]);

  // Flush imediato ao sair da aba / desmontar / recarregar página
  useEffect(() => {
    if (!enabled || !formId) return undefined;
    const handleUnload = () => {
      if (!suppressedRef.current && dirtyRef.current) persistNow();
    };
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
      if (!suppressedRef.current && dirtyRef.current) {
        writeFormDraft(storeKey, formId, initialRecord.current, latestValue.current);
      }
    };
  }, [enabled, formId, storeKey, persistNow]);

  const clearDraft = useCallback(() => {
    suppressedRef.current = true;
    dirtyRef.current = false;
    clearFormDraft(storeKey, formId, recordId ?? 'novo');
    setHasDraft(false);
    setSavedAt('');
    setQuotaWarning(false);
  }, [storeKey, formId, recordId]);

  const discardDraft = useCallback((onReset) => {
    if (dirtyRef.current && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (!window.confirm('Deseja descartar o rascunho preenchido e limpar estes campos?')) return false;
    }
    clearDraft();
    onReset?.();
    return true;
  }, [clearDraft]);

  return {
    hasDraft,
    savedAt,
    dirty: dirtyRef.current,
    quotaWarning,
    persistNow,
    clearDraft,
    discardDraft,
    confirmDiscard: discardDraft
  };
}
