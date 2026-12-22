import { useSiteAnalytics } from '../../../packages/merchant-core/src/hooks/useSiteAnalytics';
import { useVehicleSeo } from '../../../packages/merchant-core/src/hooks/useVehicleSeo';
import { storeTier, allows, allowsPage } from './data/plan.js';
import React, { useState } from 'react';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { HomePage } from './pages/HomePage';
import { InventoryPage } from './pages/InventoryPage';
import { FeaturedPage } from './pages/FeaturedPage';
import { FinancingPage } from './pages/FinancingPage';
import { TradeInPage } from './pages/TradeInPage';
import { AboutContactPage } from './pages/AboutContactPage';
import { FavoritesPage } from './pages/FavoritesPage';
import { useFavorites } from '../../../packages/merchant-core/src/hooks/useFavorites';
import { useComparator } from '../../../packages/merchant-core/src/hooks/useComparator';
import { VehicleDetailModal } from './components/vehicles/VehicleDetailModal';
import { vehiclesData } from './data/vehicles';
import { dealershipInfo } from './data/dealershipInfo';
import { storeSync } from '../../../packages/merchant-core/src/services/storeSync';
import { MerchantEntry } from '../../../packages/merchant-core/src/components/layout/MerchantEntry';
import { LoginView } from '../../../packages/merchant-core/src/pages/LoginView';
import { PublicModalTransition } from '../../../packages/merchant-core/src/components/common/PublicModalTransition';
import { selectPublicVehicles } from '../../../packages/merchant-core/src/utils/storeExperience';
import { StoreServicesPage, ServiceBackButton } from '../../../packages/merchant-core/src/components/layout/StoreServicesPage';


import { StoreAccessProvider, useStoreAccess } from '../../../packages/merchant-core/src/context/StoreAccessContext';
import { useStorePage } from '../../../packages/merchant-core/src/hooks/useStorePage';

const VehicleComparatorModal = React.lazy(() => import('../../../packages/merchant-core/src/components/vehicles/VehicleComparatorModal').then(module => ({ default: module.VehicleComparatorModal })));
const StoreConciergePage = React.lazy(() => import('../../../packages/merchant-core/src/pages/StoreConciergePage').then(module => ({ default: module.StoreConciergePage })));


export default function App() {
  return <StoreAccessProvider storeKey="drivenow" storeName={dealershipInfo.nome}><StoreApp /></StoreAccessProvider>;
}

function StoreApp() {
  const { user, authorizeNavigation } = useStoreAccess();
  const [requestedPage, setCurrentPage, { resetToken }] = useStorePage();
  // Página de recurso fora do pacote contratado volta para o início.
  const currentPage = allowsPage(requestedPage) ? requestedPage : 'home';
  const [selectedVehicleForModal, setSelectedVehicleForModal] = useState(null);
  const [initialProposal, setInitialProposal] = useState(false);
  const openVehicle = (vehicle, options) => { setInitialProposal(Boolean(options?.proposal)); setSelectedVehicleForModal(vehicle); };
  const [financingPreselectedVehicle, setFinancingPreselectedVehicle] = useState(null);
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const [vehicles, setVehicles] = useState(() => storeSync.getVehicles('drivenow', vehiclesData));
  const publishedVehicles = React.useMemo(() => selectPublicVehicles(vehicles), [vehicles]);
  const { toggleFavorite, isFavorite, favoritesCount, favoriteVehicles } = useFavorites(publishedVehicles);
  const { toggleCompare, isComparing, replaceCompared, comparedVehicles, comparedCount, comparisonNotice } = useComparator(publishedVehicles);

  React.useEffect(() => {
    const unsub = storeSync.subscribe('drivenow', (detail) => {
      if (detail.type === 'VEHICLES_UPDATED') {
        setVehicles(storeSync.getVehicles('drivenow', vehiclesData));
      }
    });
    return unsub;
  }, []);

  const navigateTo = (page, params = {}) => authorizeNavigation(page, () => {
    if (!allowsPage(page)) { setCurrentPage('home'); return; }
    if (page === 'comparador') { setComparisonOpen(true); return; }
    setCurrentPage(page === 'visitas' ? 'sobre-contato' : page === 'agenda' ? 'agendamento' : page);

    if (params.vehicle) {
      setFinancingPreselectedVehicle(params.vehicle);
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  });



  const favoriteHandler = allows('favorites') ? toggleFavorite : undefined;

  useSiteAnalytics('drivenow', currentPage, selectedVehicleForModal);
  useVehicleSeo(selectedVehicleForModal, { baseUrl: import.meta.env.BASE_URL || '/', storeName: dealershipInfo.nome, siteName: dealershipInfo.modelo });

  if (currentPage === 'login' || currentPage === 'redefinir-senha') return <LoginView staffOnly={false} initialMode={currentPage === 'redefinir-senha' ? 'reset' : 'login'} resetToken={resetToken} storeKey="drivenow" storeName={dealershipInfo.nome} modelName={dealershipInfo.modelo} onCancel={() => navigateTo('home')} onLoginSuccess={user => navigateTo(user.role === 'cliente' ? 'home' : 'painel-lojista')} />;

  // Renderização Dedicada da Área Restrita do Lojista (Tier 3 Premium)
  if (currentPage === 'painel-lojista') {
    return (
      <MerchantEntry tier={storeTier} storeKey="drivenow" dealership={dealershipInfo} defaultVehicles={vehiclesData} onExitToSite={() => navigateTo('home')} />
    );
  }

  return (
    <div data-store-theme="editorial" className="min-h-screen flex flex-col font-sans selection:bg-amber-500 selection:text-black relative">
      {/* Navegacao principal e atendimento da loja */}
      <Navbar currentPage={currentPage} onNavigate={navigateTo} favoritesCount={favoritesCount} />

      {/* Conteúdo Dinâmico da Página Ativa */}
      {comparisonNotice && <p role="status" className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-4 text-sm text-amber-300">{comparisonNotice}</p>}
      <main className="flex-1">
        {currentPage === 'home' && (
          <HomePage
            vehicles={publishedVehicles}
            onNavigate={navigateTo}
            onSelectVehicle={openVehicle}
            isFavorite={isFavorite}
            onToggleFavorite={favoriteHandler}
          />
        )}

        {currentPage === 'estoque' && (
          <InventoryPage
            vehicles={publishedVehicles}
            onSelectVehicle={openVehicle}
            isFavorite={isFavorite}
            onToggleFavorite={favoriteHandler}
            onNavigate={navigateTo}
            isComparing={isComparing}
            onToggleCompare={allows('compare') ? toggleCompare : undefined}
            favoritesCount={favoritesCount}
            comparedCount={comparedCount}
          />
        )}

        {currentPage === 'destaques' && (
          <FeaturedPage
            vehicles={publishedVehicles}
            onNavigate={navigateTo}
            onSelectVehicle={openVehicle}
            isFavorite={isFavorite}
            onToggleFavorite={favoriteHandler}
          />
        )}

        {['servicos', 'agendamento'].includes(currentPage) && <StoreServicesPage premium onNavigate={navigateTo} allowPage={allowsPage} booking={currentPage === 'agendamento'} storeKey="drivenow" dealership={dealershipInfo} vehicles={publishedVehicles} />}

        {['simulador', 'troca', 'concierge'].includes(currentPage) && <ServiceBackButton onNavigate={navigateTo} />}

        {currentPage === 'simulador' && (
          <FinancingPage
            vehicles={publishedVehicles}
            preselectedVehicle={financingPreselectedVehicle}
          />
        )}

        {currentPage === 'troca' && (
          <TradeInPage vehicles={publishedVehicles} />
        )}

        {currentPage === 'favoritos' && (
          <FavoritesPage
            favoriteVehicles={favoriteVehicles}
            onNavigate={navigateTo}
            onSelectVehicle={openVehicle}
            isFavorite={isFavorite}
            onToggleFavorite={favoriteHandler}
          />
        )}

        {currentPage === 'sobre-contato' && (
          <AboutContactPage />
        )}
        {currentPage === 'concierge' && <React.Suspense fallback={<p role="status" className="p-6 text-slate-300">Carregando atendimento…</p>}><StoreConciergePage dealership={dealershipInfo} storeKey="drivenow" vehicles={publishedVehicles} onSelectVehicle={openVehicle} onNavigate={navigateTo} title="Concierge VIP" showWhatsApp={false} /></React.Suspense>}
      </main>

      {/* Rodapé com Links entre Páginas */}
      <Footer compact={currentPage === 'sobre-contato'} />

      <PublicModalTransition open={comparisonOpen}>{comparisonOpen && <React.Suspense fallback={<p role="status" className="fixed bottom-4 left-1/2 z-50 rounded-xl bg-slate-900 p-4 text-amber-200">Abrindo comparação…</p>}><VehicleComparatorModal theme="amber" key={user ? `${user.role}:${user.id}` : 'guest'} vehicles={publishedVehicles} comparedVehicles={comparedVehicles} onConfirm={replaceCompared} onClose={() => setComparisonOpen(false)} onSelectVehicle={vehicle => { setComparisonOpen(false); openVehicle(vehicle); }} /></React.Suspense>}</PublicModalTransition>

      {/* Modal Global de Detalhes */}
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
