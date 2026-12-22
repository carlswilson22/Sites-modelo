import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiClient } from '../services/apiClient';
import {
  DEMO_IDLE_TIMEOUT_MS,
  createDemoUser,
  demoSessionKey,
  isDemoMode,
  isStaffUser,
  isStoreUser,
  readDemoSession
} from '../services/demoConfig';

const AuthContext = createContext(null);

function storedSession(storeKey) {
  if (!isDemoMode || typeof window === 'undefined') return null;
  try { return readDemoSession(sessionStorage.getItem(demoSessionKey(storeKey)), storeKey); }
  catch { return null; }
}

function writeDemoSession(storeKey, account, lastSeenAt = Date.now()) {
  if (!isDemoMode || typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(demoSessionKey(storeKey), JSON.stringify({
      storeKey,
      user: account,
      expiresAt: Date.now() + 4 * 60 * 60 * 1000,
      lastSeenAt
    }));
  } catch {}
}

export function AuthProvider({ children, storeKey = 'default', idleTimeoutMs = DEMO_IDLE_TIMEOUT_MS }) {
  const [user, setUser] = useState(() => storedSession(storeKey));
  const [loading, setLoading] = useState(!isDemoMode);
  const [idleNotice, setIdleNotice] = useState('');
  const lastActivityRef = useRef(Date.now());
  const userRef = useRef(user);
  userRef.current = user;

  useEffect(() => {
    let active = true;
    if (isDemoMode) {
      setUser(storedSession(storeKey));
      setLoading(false);
    } else {
      setLoading(true);
      apiClient.getSession().then(account => { if (active) setUser(isStoreUser(account) ? account : null); })
        .catch(() => { if (active) setUser(null); }).finally(() => { if (active) setLoading(false); });
    }
    return () => { active = false; };
  }, [storeKey]);

  const clearLocalSession = useCallback(() => {
    try {
      sessionStorage.removeItem(demoSessionKey(storeKey));
      sessionStorage.removeItem('merchant_demo_user');
      localStorage.removeItem('merchant_user');
    } catch {}
    setUser(null);
  }, [storeKey]);

  const forceExpireSession = useCallback((noticeMessage) => {
    if (!userRef.current) return;
    setIdleNotice(noticeMessage || 'Sua sessão foi encerrada após 10 minutos de inatividade. Entre novamente para continuar.');
    apiClient.logout().catch(() => {});
    clearLocalSession();
  }, [clearLocalSession]);

  // Monitor de expiração automática por 10 minutos de inatividade e captura de 401 remoto.
  useEffect(() => {
    if (typeof window === 'undefined' || !isStaffUser(user)) return undefined;
    const effectiveTimeout = Number(idleTimeoutMs);
    if (!Number.isFinite(effectiveTimeout) || effectiveTimeout <= 0) return undefined;

    lastActivityRef.current = Date.now();
    let lastStorageSync = 0;

    const handleActivity = () => {
      const now = Date.now();
      lastActivityRef.current = now;
      if (isDemoMode && now - lastStorageSync >= 5000) {
        lastStorageSync = now;
        writeDemoSession(storeKey, userRef.current, now);
      }
    };

    const handleRemoteExpired = (event) => {
      if (!userRef.current) return;
      const msg = event?.detail?.message || 'Sua sessão expirou por inatividade (10 minutos). Entre novamente.';
      setIdleNotice(msg);
      clearLocalSession();
    };

    const events = ['pointerdown', 'keydown', 'scroll', 'focus'];
    for (const evt of events) window.addEventListener(evt, handleActivity, { passive: true });
    window.addEventListener('merchant:session-expired', handleRemoteExpired);

    const checkMs = Math.min(15000, Math.max(25, Math.floor(effectiveTimeout / 3)));
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= effectiveTimeout) {
        forceExpireSession('Sua sessão foi encerrada automaticamente após 10 minutos de inatividade. Entre novamente para continuar.');
      }
    }, checkMs);

    return () => {
      window.clearInterval(timer);
      for (const evt of events) window.removeEventListener(evt, handleActivity);
      window.removeEventListener('merchant:session-expired', handleRemoteExpired);
    };
  }, [user, storeKey, idleTimeoutMs, forceExpireSession, clearLocalSession]);

  const activate = account => {
    setIdleNotice('');
    lastActivityRef.current = Date.now();
    if (isDemoMode) writeDemoSession(storeKey, account, lastActivityRef.current);
    setUser(account);
    return account;
  };

  const login = async (email, password, { staffOnly = false } = {}) => {
    const result = await apiClient.login(String(email).trim().toLowerCase(), password, storeKey);
    if (!isStoreUser(result.user)) throw new Error('Este perfil não tem acesso ao site.');
    if (staffOnly && !isStaffUser(result.user)) throw new Error('O painel é exclusivo da equipe da loja.');
    return activate(result.user);
  };

  const register = async details => {
    const result = await apiClient.registerCustomer(details, storeKey);
    if (result.user?.role !== 'cliente') throw new Error('O cadastro público é exclusivo de clientes.');
    return activate(result.user);
  };

  const switchDemoRole = nextRole => {
    if (!isDemoMode || !user?.demo || !isStaffUser(user)) throw new Error('A troca de perfil está disponível apenas para a equipe na demonstração.');
    return activate(createDemoUser(`${nextRole}@demo.invalid`, 'Demonstracao@2026'));
  };

  const logout = async () => {
    setIdleNotice('');
    await apiClient.logout().catch(() => {});
    clearLocalSession();
  };

  const markPasswordChanged = () => {
    setUser(prev => {
      if (!prev) return prev;
      const next = { ...prev, mustChangePassword: false };
      if (isDemoMode) writeDemoSession(storeKey, next, Date.now());
      return next;
    });
  };

  const clearIdleNotice = () => setIdleNotice('');
  const hasRole = allowed => isStaffUser(user) && (user.role === 'proprietario' || allowed.includes(user.role));

  return (
    <AuthContext.Provider
      value={{
        user,
        role: user?.role || 'visitante',
        isAuthenticated: !!user,
        isStaff: isStaffUser(user),
        mustChangePassword: Boolean(user?.mustChangePassword),
        idleNotice,
        clearIdleNotice,
        markPasswordChanged,
        hasRole,
        login,
        register,
        switchDemoRole,
        logout,
        loading,
        isDemoMode
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth deve ser utilizado dentro de um AuthProvider.');
  return context;
}

/** Variante tolerante para telas montadas isoladamente (testes e harness de runtime). */
export function useOptionalAuth() {
  return useContext(AuthContext);
}
