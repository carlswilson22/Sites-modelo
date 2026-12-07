import React from 'react';
import { ShieldCheck, Award, Zap, Wrench } from 'lucide-react';
import { dealershipInfo } from '../../data/dealershipInfo';

export function WhyUsSection() {
  const differentials = [
    {
      icon: ShieldCheck,
      title: 'Informações do veículo',
      description: 'Consulte os dados e documentos informados pela loja em cada anúncio.'
    },
    {
      icon: Award,
      title: 'Atendimento personalizado',
      description: 'Converse com a equipe para esclarecer dúvidas sobre cada veículo e suas condições.'
    },
    {
      icon: Wrench,
      title: 'Detalhes para sua escolha',
      description: 'Compare os veículos disponíveis e confirme os detalhes com a loja.'
    },
    {
      icon: Zap,
      title: 'Simulação de Financiamento',
      description: 'Estime entrada e parcelas no anúncio. A pré-aprovação e as condições finais dependem da análise de crédito pela instituição financeira.'
    }
  ];

  return (
    <section id="sobre" className="py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-16">
      <div className="text-center max-w-3xl mx-auto space-y-3 mb-14">
        <span className="text-xs font-bold text-blue-400 uppercase tracking-wider">
          Transparência & Confiabilidade
        </span>
        <h2 className="font-heading text-3xl sm:text-4xl font-extrabold text-white">
          Por que comprar na {dealershipInfo.nome}?
        </h2>
        <p className="text-slate-400 text-sm">
          Conheça os veículos, consulte as informações disponíveis e converse com a nossa equipe.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {differentials.map((item, idx) => {
          const Icon = item.icon;
          return (
            <div
              key={idx}
              className="p-6 rounded-3xl bg-slate-900/60 border border-slate-800 hover:border-slate-700 transition-all duration-300 flex flex-col justify-between space-y-4 hover:translate-y-[-2px]"
            >
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-2xl flex items-center justify-center border" style={{ backgroundColor: 'var(--store-feature)', borderColor: 'var(--store-border)', color: 'var(--store-accent)' }}>
                  <Icon aria-hidden="true" className="w-6 h-6" />
                </div>
                <h3 className="font-heading font-bold text-lg text-white">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {item.description}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
