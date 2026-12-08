import { useCallback, useEffect, useState } from 'react';

const STAFF_HASH = '#painel-lojista';
const LOGIN_HASH = '#entrar';
const RESET_HASH = '#redefinir-senha';

function readResetToken() {
  if (typeof window === 'undefined') return '';
  const hash = String(window.location.hash || '');
  const hashQuery = hash.includes('?') ? new URLSearchParams(hash.slice(hash.indexOf('?') + 1)).get('token') : '';
  if (hash.startsWith(RESET_HASH) && hashQuery) return hashQuery;
  const searchToken = new URLSearchParams(window.location.search).get('token');
  if (/\/redefinir-senha\/?$/.test(window.location.pathname) && searchToken) return searchToken;
  if (hash === RESET_HASH && searchToken) return searchToken;
  return '';
}

const pageForHash = () => {
  if (typeof window === 'undefined') return null;
  const hash = String(window.location.hash || '');
  if (hash === STAFF_HASH) return 'painel-lojista';
  if (hash === LOGIN_HASH) return 'login';
  if (hash.startsWith(RESET_HASH) || /\/redefinir-senha\/?$/.test(window.location.pathname)) return 'redefinir-senha';
  return null;
};

// O endereço reservado abre o formulário da equipe; não concede acesso ao painel.
export function useStorePage() {
  const [page, setPage] = useState(() => (typeof window !== 'undefined' ? pageForHash() || 'home' : 'home'));
  const [resetToken, setResetToken] = useState(() => readResetToken());

  useEffect(() => {
    const sync = () => {
      setResetToken(readResetToken());
      setPage(previous => pageForHash() || (['painel-lojista', 'login', 'redefinir-senha'].includes(previous) ? 'home' : previous));
    };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  const navigate = useCallback(next => {
    if (typeof window !== 'undefined') {
      const cleanPath = window.location.pathname.replace(/\/redefinir-senha\/?$/, '/');
      const params = new URLSearchParams(window.location.search);
      if (next !== 'redefinir-senha') params.delete('token');
      const query = params.toString();
      const base = `${cleanPath}${query ? `?${query}` : ''}`;
      const hash = next === 'painel-lojista' ? STAFF_HASH : next === 'login' ? LOGIN_HASH : next === 'redefinir-senha' ? RESET_HASH : '';
      if (hash && window.location.hash !== hash) {
        window.history.pushState(window.history.state, '', `${base}${hash}`);
      } else if (!hash && pageForHash()) {
        window.history.replaceState(window.history.state, '', base);
      }
      setResetToken(next === 'redefinir-senha' ? readResetToken() : '');
    }
    setPage(next);
  }, []);

  return [page, navigate, { resetToken }];
}
