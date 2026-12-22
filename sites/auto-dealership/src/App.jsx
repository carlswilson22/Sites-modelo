import { useSiteAnalytics } from '../../../packages/merchant-core/src/hooks/useSiteAnalytics';
import { useVehicleSeo } from '../../../packages/merchant-core/src/hooks/useVehicleSeo';
import { dealershipInfo } from './data/dealershipInfo';
import { storeTier, allows, allowsPage } from './data/plan.js';
import React, { useState, useEffect } from 'react';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { HomePage } from './pages/HomePage';
import { InventoryPage } from './pages/InventoryPage';
import { FeaturedPage } from './pages/FeaturedPage';
import { AboutContactPage } from './pages/AboutContactPage';
import { VehicleDetailModal } from './components/vehicles/VehicleDetailModal';
import { vehiclesData } from './data/vehicles';
import { storeSync } from '../../../packages/merchant-core/src/services/storeSync';
import { MerchantEntry } from '../../../packages/merchant-core/src/components/layout/MerchantEntry';
import { LoginView } from '../../../packages/merchant-core/src/pages/LoginView';
import { PublicModalTransition } from '../../../packages/merchant-core/src/components/common/PublicModalTransition';
import { StoreServicesPage } from '../../../packages/merchant-core/src/components/layout/StoreServicesPage';
import { selectFixedPublicVehicles } from '../../../packages/merchant-core/src/utils/storeExperience';


import { StoreAccessProvider, useStoreAccess } from '../../../packages/merchant-core/src/context/StoreAccessContext';
import { useStorePage } from '../../../packages/merchant-core/src/hooks/useStorePage';

const StoreConciergePage = React.lazy(() => import('../../../packages/merchant-core/src/pages/StoreConciergePage').then(module => ({ default: module.StoreConciergePage })));


export default function App() {
  return <StoreAccessProvider storeKey="autoelite" storeName={dealershipInfo.nome}><StoreApp /></StoreAccessProvider>;
}

function StoreApp() {
  const { authorizeNavigation } = useStoreAccess();
  const [requestedPage, setCurrentPage, { resetToken }] = useStorePage();
  // Página de recurso fora do pacote contratado volta para o início.
  const currentPage = allowsPage(requestedPage) ? requestedPage : 'home';
  const [selectedVehicleForModal, setSelectedVehicleForModal] = useState(null);
  const [initialProposal, setInitialProposal] = useState(false);
  const openVehicle = (vehicle, options) => { setInitialProposal(Boolean(options?.proposal)); setSelectedVehicleForModal(vehicle); };
  const [searchFilter, setSearchFilter] = useState({ term: '', category: 'todos' });
  const [vehicles, setVehicles] = useState(() => storeSync.getVehicles('autoelite', vehiclesData));

  const publishedVehicles = React.useMemo(() => selectFixedPublicVehicles(vehicles), [vehicles]);

  useEffect(() => {
    const unsub = storeSync.subscribe('autoelite', (detail) => {
      if (detail.type === 'VEHICLES_UPDATED') {
        setVehicles(storeSync.getVehicles('autoelite', vehiclesData));
      }
    });
    return unsub;
  }, []);

  const navigateTo = (page, params = {}) => authorizeNavigation(page, () => {
    if (!allowsPage(page)) { setCurrentPage('home'); return; }
    setCurrentPage(page === 'visitas' ? 'sobre-contato' : page === 'agenda' ? 'agendamento' : page);

    if (params.term !== undefined || params.category !== undefined) {
      setSearchFilter({
        term: params.term || '',
        category: params.category || 'todos'
      });
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  });



  useSiteAnalytics('autoelite', currentPage, selectedVehicleForModal);
  useVehicleSeo(selectedVehicleForModal, { baseUrl: import.meta.env.BASE_URL || '/', storeName: dealershipInfo.nome, siteName: dealershipInfo.modelo });

  if (currentPage === 'login' || currentPage === 'redefinir-senha') return <LoginView staffOnly={false} initialMode={currentPage === 'redefinir-senha' ? 'reset' : 'login'} resetToken={resetToken} storeKey="autoelite" storeName={dealershipInfo.nome} modelName={dealershipInfo.modelo} onCancel={() => navigateTo('home')} onLoginSuccess={user => navigateTo(user.role === 'cliente' ? 'home' : 'painel-lojista')} />;

  // Renderização Dedicada da Área Restrita do Lojista (Tier 1 Essential)
  if (currentPage === 'painel-lojista') {
    return (
      <MerchantEntry tier={storeTier} storeKey="autoelite" dealership={dealershipInfo} defaultVehicles={vehiclesData} onExitToSite={() => navigateTo('home')} />
    );
  }

  return (
    <div data-store-theme="classic" className="min-h-screen flex flex-col font-sans selection:bg-blue-600 selection:text-white relative">
      {/* Navegacao principal e atendimento da loja */}
      <Navbar currentPage={currentPage} onNavigate={navigateTo} />

      {/* Conteúdo Dinâmico da Página Ativa */}
      <main className="flex-1">
        {currentPage === 'home' && (
          <HomePage
            vehicles={publishedVehicles}
            onNavigate={navigateTo}
            onSelectVehicle={openVehicle}
          />
        )}

        {currentPage === 'estoque' && (
          <InventoryPage
            vehicles={publishedVehicles}
            searchFilter={searchFilter}
            onClearFilter={() => setSearchFilter({ term: '', category: 'todos' })}
            onSelectVehicle={openVehicle}
          />
        )}

        {currentPage === 'destaques' && (
          <FeaturedPage
            vehicles={publishedVehicles}
            onNavigate={navigateTo}
            onSelectVehicle={openVehicle}
          />
        )}

        {['servicos', 'agendamento'].includes(currentPage) && <StoreServicesPage onNavigate={navigateTo} allowPage={page => page === 'agendamento'} booking={currentPage === 'agendamento'} storeKey="autoelite" dealership={dealershipInfo} vehicles={publishedVehicles} />}
        {currentPage === 'sobre-contato' && (
          <AboutContactPage />
        )}
        {currentPage === 'concierge' && <React.Suspense fallback={<p role="status" className="p-6 text-slate-300">Carregando atendimento…</p>}><StoreConciergePage dealership={dealershipInfo} storeKey="autoelite" vehicles={publishedVehicles} onSelectVehicle={openVehicle} onNavigate={navigateTo} title="Atendimento no site" /></React.Suspense>}
      </main>

      {/* Rodapé com Links entre Páginas */}
      <Footer compact={currentPage === 'sobre-contato'} />

      {/* Modal global de detalhes */}
      <PublicModalTransition open={Boolean(selectedVehicleForModal)}>{selectedVehicleForModal && (
        <VehicleDetailModal
          key={selectedVehicleForModal.id}
          vehicle={selectedVehicleForModal}
          vehicles={publishedVehicles}
          onSelectVehicle={openVehicle}
          initialProposal={initialProposal}
          onClose={() => setSelectedVehicleForModal(null)}
        />
      )}</PublicModalTransition>

    </div>
  );
}
