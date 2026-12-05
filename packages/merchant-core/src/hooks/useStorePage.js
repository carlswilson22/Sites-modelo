import { useCallback, useEffect, useState } from 'react';

const STAFF_HASH = '#painel-lojista';
const LOGIN_HASH = '#entrar';
const pageForHash = hash => hash === STAFF_HASH ? 'painel-lojista' : hash === LOGIN_HASH ? 'login' : null;

// O endereço reservado abre o formulário da equipe; não concede acesso ao painel.
export function useStorePage() {
  const [page, setPage] = useState(() => typeof window !== 'undefined' ? pageForHash(window.location.hash) || 'home' : 'home');
  useEffect(() => {
    const sync = () => setPage(previous => pageForHash(window.location.hash) || (previous === 'painel-lojista' || previous === 'login' ? 'home' : previous));
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const navigate = useCallback(next => {
    if (typeof window !== 'undefined') {
      const base = `${window.location.pathname}${window.location.search}`;
      const hash = next === 'painel-lojista' ? STAFF_HASH : next === 'login' ? LOGIN_HASH : '';
      if (hash && window.location.hash !== hash) {
        window.history.pushState(window.history.state, '', `${base}${hash}`);
      } else if (!hash && pageForHash(window.location.hash)) {
        window.history.replaceState(window.history.state, '', base);
      }
    }
    setPage(next);
  }, []);
  return [page, navigate];
}
