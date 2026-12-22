import { useSiteAnalytics } from '../../../packages/merchant-core/src/hooks/useSiteAnalytics';
import { useVehicleSeo } from '../../../packages/merchant-core/src/hooks/useVehicleSeo';
import { dealershipInfo } from './data/dealershipInfo';
import { storeTier, allows, allowsPage } from './data/plan.js';
import React, { useState } from 'react';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { ComparisonFloatingBar } from './components/layout/ComparisonFloatingBar';
import { HomePage } from './pages/HomePage';
import { InventoryPage } from './pages/InventoryPage';
import { FeaturedPage } from './pages/FeaturedPage';
import { FinancingPage } from './pages/FinancingPage';
import { FavoritesPage } from './pages/FavoritesPage';
import { AIConsultantPage } from './pages/AIConsultantPage';
import { AboutContactPage } from './pages/AboutContactPage';
import { VehicleDetailModal } from './components/vehicles/VehicleDetailModal';
import { PriceAlertModal } from './components/vehicles/PriceAlertModal';
import { vehiclesData } from './data/vehicles';
import { useFavorites } from './hooks/useFavorites';
import { useComparator } from '../../../packages/merchant-core/src/hooks/useComparator';
import { storeSync } from '../../../packages/merchant-core/src/services/storeSync';
import { MerchantEntry } from '../../../packages/merchant-core/src/components/layout/MerchantEntry';
import { LoginView } from '../../../packages/merchant-core/src/pages/LoginView';
import { PublicModalTransition } from '../../../packages/merchant-core/src/components/common/PublicModalTransition';
import { selectPublicVehicles } from '../../../packages/merchant-core/src/utils/storeExperience';
import { StoreServicesPage, ServiceBackButton } from '../../../packages/merchant-core/src/components/layout/StoreServicesPage';


import { StoreAccessProvider, useStoreAccess } from '../../../packages/merchant-core/src/context/StoreAccessContext';
import { useStorePage } from '../../../packages/merchant-core/src/hooks/useStorePage';

const StoreConciergePage = React.lazy(() => import('../../../packages/merchant-core/src/pages/StoreConciergePage').then(module => ({ default: module.StoreConciergePage })));
const VehicleComparatorModal = React.lazy(() => import('../../../packages/merchant-core/src/components/vehicles/VehicleComparatorModal').then(module => ({ default: module.VehicleComparatorModal })));
const TradeInPage = React.lazy(() => import('./pages/TradeInPage').then(module => ({ default: module.TradeInPage })));


export default function App() {
  return <StoreAccessProvider storeKey="apexluxury" storeName={dealershipInfo.nome}><StoreApp /></StoreAccessProvider>;
}

function StoreApp() {
  const { user, authorizeNavigation } = useStoreAccess();
  const [vehicles, setVehicles] = useState(() => storeSync.getVehicles('apexluxury', vehiclesData));
  React.useEffect(() => storeSync.subscribe('apexluxury', detail => { if (detail.type === 'VEHICLES_UPDATED') setVehicles(storeSync.getVehicles('apexluxury', vehiclesData)); }), []);
  const publishedVehicles = React.useMemo(() => selectPublicVehicles(vehicles), [vehicles]);
  const [requestedPage, setCurrentPage, { resetToken }] = useStorePage();
  // Página de recurso fora do pacote contratado volta para o início.
  const isPageAllowed = page => allowsPage(page);
  const currentPage = isPageAllowed(requestedPage) ? requestedPage : 'home';
  const [selectedVehicleForModal, setSelectedVehicleForModal] = useState(null);
  const [initialProposal, setInitialProposal] = useState(false);
  const openVehicle = (vehicle, options) => { setInitialProposal(Boolean(options?.proposal)); setSelectedVehicleForModal(vehicle); };
  const [financingPreselectedVehicle, setFinancingPreselectedVehicle] = useState(null);
  const [priceAlertVehicle, setPriceAlertVehicle] = useState(null);
  const [comparisonOpen, setComparisonOpen] = useState(false);

  const { 
    toggleFavorite, 
    isFavorite, 
    favoritesCount, 
    favoriteVehicles 
  } = useFavorites(publishedVehicles);

  const { 
    toggleCompare, 
    replaceCompared,
    isComparing, 
    clearCompared, 
    comparisonNotice,
    comparedCount, 
    comparedVehicles 
  } = useComparator(publishedVehicles);

  const navigateTo = (page, params = {}) => authorizeNavigation(page, () => {
    if (!isPageAllowed(page)) { setCurrentPage('home'); return; }
    if (page === 'comparador') { setComparisonOpen(true); return; }
    setCurrentPage(page === 'visitas' ? 'sobre-contato' : page === 'agenda' ? 'agendamento' : page);

    if (params.vehicle) {
      setFinancingPreselectedVehicle(params.vehicle);
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  const openPriceAlert = vehicle => setPriceAlertVehicle(vehicle);
  // Recursos da vitrine que dependem do pacote (storePlan.js).
  const favoriteHandler = allows('favorites') ? toggleFavorite : undefined;
  const compareHandler = allows('compare') ? toggleCompare : undefined;
  const priceAlertHandler = allows('price_alert') ? openPriceAlert : undefined;


  useSiteAnalytics('apexluxury', currentPage, selectedVehicleForModal);
  useVehicleSeo(selectedVehicleForModal, { baseUrl: import.meta.env.BASE_URL || '/', storeName: dealershipInfo.nome, siteName: dealershipInfo.modelo });

  if (currentPage === 'login' || currentPage === 'redefinir-senha') return <LoginView staffOnly={false} initialMode={currentPage === 'redefinir-senha' ? 'reset' : 'login'} resetToken={resetToken} storeKey="apexluxury" storeName={dealershipInfo.nome} modelName={dealershipInfo.modelo} onCancel={() => navigateTo('home')} onLoginSuccess={user => navigateTo(user.role === 'cliente' ? 'home' : 'painel-lojista')} />;

  // Renderização Dedicada da Área Restrita do Lojista (Tier 2 Expert)
  if (currentPage === 'painel-lojista') {
    return (
      <MerchantEntry tier={storeTier} storeKey="apexluxury" dealership={dealershipInfo} defaultVehicles={vehiclesData} onExitToSite={() => navigateTo('home')} />
    );
  }

  return (
    <div data-store-theme="workspace" className="min-h-screen flex flex-col font-sans selection:bg-cyan-500 selection:text-black relative">
      {/* Navegacao principal e atendimento da loja */}
      <Navbar 
        currentPage={currentPage} 
        onNavigate={navigateTo} 
        favoritesCount={favoritesCount}
        comparedCount={comparedCount}
      />

      {/* Conteúdo Dinâmico da Página Ativa */}
      {comparisonNotice && <p role="status" className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-4 text-sm text-cyan-200">{comparisonNotice}</p>}
      <main className="flex-1">
        {currentPage === 'home' && (
          <HomePage
            vehicles={publishedVehicles}
            onNavigate={navigateTo}
            onSelectVehicle={openVehicle}
            isFavorite={isFavorite}
            onToggleFavorite={favoriteHandler}
            isComparing={isComparing}
            onToggleCompare={compareHandler}
            onOpenPriceAlert={priceAlertHandler}
            favoritesCount={favoritesCount}
            comparedCount={comparedCount}
          />
        )}

        {currentPage === 'estoque' && (
          <InventoryPage
            vehicles={publishedVehicles}
            onNavigate={navigateTo}
            favoritesCount={favoritesCount}
            comparedCount={comparedCount}
            onSelectVehicle={openVehicle}
            isFavorite={isFavorite}
            onToggleFavorite={favoriteHandler}
            isComparing={isComparing}
            onToggleCompare={compareHandler}
            onOpenPriceAlert={priceAlertHandler}
          />
        )}

        {currentPage === 'destaques' && (
          <FeaturedPage
            vehicles={publishedVehicles}
            onNavigate={navigateTo}
            onSelectVehicle={openVehicle}
            isFavorite={isFavorite}
            onToggleFavorite={favoriteHandler}
            isComparing={isComparing}
            onToggleCompare={compareHandler}
            onOpenPriceAlert={priceAlertHandler}
          />
        )}

        {['simulador', 'troca', 'consultor-ia'].includes(currentPage) && <ServiceBackButton onNavigate={navigateTo} />}

        {currentPage === 'consultor-ia' && (
          <AIConsultantPage
            vehicles={publishedVehicles}
            onSelectVehicle={openVehicle}
            onNavigate={navigateTo}
          />
        )}

        {['servicos', 'agendamento'].includes(currentPage) && <StoreServicesPage onNavigate={navigateTo} allowPage={isPageAllowed} booking={currentPage === 'agendamento'} storeKey="apexluxury" dealership={dealershipInfo} vehicles={publishedVehicles} />}

        {currentPage === 'simulador' && (
          <FinancingPage
            vehicles={publishedVehicles}
            preselectedVehicle={financingPreselectedVehicle}
          />
        )}

        {currentPage === 'troca' && <React.Suspense fallback={<p role="status" className="p-6 text-slate-300">Carregando avaliação de troca…</p>}><TradeInPage vehicles={publishedVehicles} /></React.Suspense>}

        {currentPage === 'favoritos' && (
          <FavoritesPage
            favoriteVehicles={favoriteVehicles}
            onNavigate={navigateTo}
            onSelectVehicle={openVehicle}
            isFavorite={isFavorite}
            onToggleFavorite={favoriteHandler}
            isComparing={isComparing}
            onToggleCompare={compareHandler}
            onOpenPriceAlert={priceAlertHandler}
          />
        )}

        {currentPage === 'sobre-contato' && (
          <AboutContactPage />
        )}
        {currentPage === 'concierge' && <React.Suspense fallback={<p role="status" className="p-6 text-slate-300">Carregando atendimento…</p>}><StoreConciergePage dealership={dealershipInfo} storeKey="apexluxury" vehicles={publishedVehicles} onSelectVehicle={openVehicle} onNavigate={navigateTo} title="Atendimento no site" /></React.Suspense>}
      </main>

      {/* Rodapé Completo */}
      <Footer compact={currentPage === 'sobre-contato'} />

      {/* Barra Flutuante de Comparação Ativa */}
      {allows('compare') && ['destaques', 'favoritos'].includes(currentPage) && (
        <ComparisonFloatingBar
          comparedVehicles={comparedVehicles}
          onOpenComparator={() => navigateTo('comparador')}
          onClear={clearCompared}
        />
      )}

      {/* Modal global de detalhes */}
      <PublicModalTransition open={comparisonOpen}>{comparisonOpen && <React.Suspense fallback={<p role="status" className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-slate-900 p-4 text-cyan-200">Abrindo comparação…</p>}><VehicleComparatorModal key={user ? `${user.role}:${user.id}` : 'guest'} vehicles={publishedVehicles} comparedVehicles={comparedVehicles} onConfirm={replaceCompared} onClose={() => setComparisonOpen(false)} onSelectVehicle={vehicle => { setComparisonOpen(false); openVehicle(vehicle); }} /></React.Suspense>}</PublicModalTransition>
      <PublicModalTransition open={Boolean(selectedVehicleForModal)}>{selectedVehicleForModal && (
        <VehicleDetailModal
          key={selectedVehicleForModal.id}
          vehicle={selectedVehicleForModal}
          vehicles={publishedVehicles}
          onSelectVehicle={openVehicle}
          initialProposal={initialProposal}
          onClose={() => setSelectedVehicleForModal(null)}
          onOpenPriceAlert={priceAlertHandler}
          isFavorite={isFavorite(selectedVehicleForModal.id)}
          onToggleFavorite={favoriteHandler}
        />
      )}</PublicModalTransition>

      {/* Modal de Alerta de Preço */}
      <PublicModalTransition open={Boolean(priceAlertVehicle)}>{priceAlertVehicle && (
        <PriceAlertModal
          vehicle={priceAlertVehicle}
          onClose={() => setPriceAlertVehicle(null)}
        />
      )}</PublicModalTransition>

    </div>
  );
}
