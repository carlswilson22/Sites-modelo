import React from 'react';
import { StoreContactDetails } from '../../../../packages/merchant-core/src/components/layout/StoreContactDetails';
import { StoreVehiclePhoto } from '../../../../packages/merchant-core/src/components/layout/StoreVehiclePhoto';
import { StoreInquiryForm } from '../../../../packages/merchant-core/src/components/common/StoreInquiryForm';
import { WhyUsSection } from '../components/home/WhyUsSection';
import { dealershipInfo } from '../data/dealershipInfo';
import { vehiclesData } from '../data/vehicles';

export function AboutContactPage() {
  return <div data-about-layout="directory" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-10 pb-16 space-y-12 sm:space-y-16">
    <header className="space-y-3 max-w-3xl">
      <p className="text-xs text-cyan-300 font-semibold uppercase tracking-widest">{dealershipInfo.nome} · Pessoas e atendimento</p>
      <h1 className="font-heading text-3xl sm:text-5xl font-bold text-white tracking-tight">Sobre Nós e Contato</h1>
      <p className="text-slate-400 leading-relaxed">Conheça a loja, entenda como podemos ajudar e encontre o melhor caminho para falar com nossa equipe.</p>
    </header>

    <section id="historia-enterprise" aria-labelledby="enterprise-story" className="scroll-mt-44 grid md:grid-cols-2 gap-6 lg:gap-10 items-center rounded-3xl bg-slate-900/70 p-5 sm:p-8 lg:p-10">
      <div className="space-y-5">
        <p className="text-xs uppercase tracking-widest text-cyan-300">Nossa história</p>
        <h2 id="enterprise-story" className="text-3xl font-heading font-bold text-white leading-tight">Tecnologia para explorar.<br />Pessoas para ajudar.</h2>
        <p className="text-slate-300 leading-relaxed">A {dealershipInfo.nome} aproxima a pesquisa online da conversa com a loja. Aqui, você pode conhecer os veículos, organizar suas opções e chegar ao atendimento com uma ideia mais clara do que procura.</p>
        <p className="text-sm text-slate-400 leading-relaxed">As ferramentas ajudam na pesquisa. Nossa equipe está disponível para esclarecer informações, conversar sobre condições e acompanhar os próximos passos.</p>
      </div>
      <StoreVehiclePhoto vehicle={vehiclesData[0]} storeName={dealershipInfo.nome} imageClassName="w-full aspect-[4/3] object-contain bg-slate-900/60 rounded-2xl" />
    </section>

    <WhyUsSection />

    <section id="contato-enterprise" aria-labelledby="enterprise-contact" className="scroll-mt-44 space-y-6">
      <div className="space-y-2">
        <p className="text-xs uppercase tracking-widest text-cyan-300">Central de contato</p>
        <h2 id="enterprise-contact" className="text-3xl font-heading font-bold text-white">Como podemos ajudar?</h2>
        <p className="text-sm text-slate-400 max-w-2xl leading-relaxed">Prepare sua mensagem ou consulte os canais, horários e localização. Visitas são combinadas com o lojista pelo WhatsApp.</p>
      </div>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)] gap-6 items-start">
        <div className="min-w-0 rounded-3xl bg-slate-900/50 p-5 sm:p-7">
          <h3 className="font-heading text-xl font-semibold text-white mb-5">Envie sua mensagem</h3>
          <StoreInquiryForm dealership={dealershipInfo} storeKey="apexluxury" />
        </div>
        <div className="min-w-0 rounded-3xl bg-slate-900/50 p-5 sm:p-7 space-y-5">
          <h3 className="font-heading text-xl font-semibold text-white">Informações da loja</h3>
          <StoreContactDetails dealership={dealershipInfo} tone="cyan" stacked />
        </div>
      </div>
    </section>
  </div>;
}
