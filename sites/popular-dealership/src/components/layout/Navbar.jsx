import React from 'react';
import { SiteHeader } from '../../../../../packages/merchant-core/src/components/layout/SiteHeader';
import AutomatchLogo from '../ui/AutomatchLogo';
import { dealershipInfo } from '../../data/dealershipInfo';
import { allows, allowsPage } from '../../data/plan.js';

export function Navbar({ currentPage = 'home', onNavigate, favoritesCount = 0, comparedCount = 0 }) {
  const navLinks = [
    { id: 'home', label: 'Início' },
    { id: 'estoque', label: 'Estoque' },
    { id: 'destaques', label: 'Destaques' },
    { id: 'servicos', label: 'Serviços' },
    { id: 'agenda', label: 'Agenda' },
    { id: 'sobre-contato', label: 'Sobre Nós e Contato' }
  ];
  const activePage = currentPage === 'comparador' ? 'estoque' : ['consultor-ia', 'simulador', 'troca'].includes(currentPage) ? 'servicos' : currentPage;
  return <SiteHeader variant="workspace" currentPage={activePage} onNavigate={onNavigate} links={navLinks.filter(link => allowsPage(link.id))} name={dealershipInfo.nome} modelName={dealershipInfo.modelo} Logo={AutomatchLogo} favoritesEnabled={allows('favorites')} favoritesCount={favoritesCount} favoritesActive={currentPage === 'favoritos'} />;
}
