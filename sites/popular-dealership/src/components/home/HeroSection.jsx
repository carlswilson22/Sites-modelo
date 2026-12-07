import React from 'react';
import { dealershipInfo } from '../../data/dealershipInfo';
import { AnimatedStoreHero } from '../../../../../packages/merchant-core/src/components/layout/AnimatedStoreHero';

export function HeroSection() {
  return <section aria-labelledby="enterprise-hero-title" className="pt-5 sm:pt-7">
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 pb-4">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">{dealershipInfo.nome}</p>
      </div>
      <AnimatedStoreHero tone="cyan" layout="panorama">
        <div className="min-h-64 sm:min-h-[24rem] xl:min-h-[28rem] flex items-end">
          <p className="text-sm text-white font-medium drop-shadow-md">Novos caminhos. Uma escolha sua.</p>
        </div>
      </AnimatedStoreHero>
      <div style={{ backgroundColor: 'var(--store-feature)' }} className="rounded-b-3xl bg-[#10292e] p-6 sm:p-8 lg:px-10">
        <div className="space-y-3">
          <h1 id="enterprise-hero-title" className="text-3xl sm:text-4xl lg:text-5xl font-heading font-medium tracking-tight leading-tight text-white">Sua escolha.<br /><span className="text-cyan-200">Por uma nova perspectiva.</span></h1>
          <p className="max-w-xl text-sm sm:text-base text-slate-300 leading-relaxed">Descubra os veículos, reúna seus favoritos e compare os detalhes antes de decidir.</p>
        </div>
      </div>
    </div>
  </section>;
}
