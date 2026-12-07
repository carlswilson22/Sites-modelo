import React, { useEffect, useId, useRef, useState } from 'react';
import { MessageCircle, ChevronDown } from 'lucide-react';
import { VehicleFinancingSection } from './VehicleFinancingSection';
import { BookingForm } from './BookingForm';
import { useVehicleAdSection } from './VehicleAdSections';
import { useDisclosurePresence } from './useDisclosurePresence';
import { AnimatedDisclosure } from './AnimatedDisclosure';
import { ProposalChat } from './ProposalChat';

export function VehicleAdServices({ vehicle, dealership, storeKey, initialFinancing = false, initialProposal = false, proposalRequest = 0 }) {
  const [activeService, setActiveService] = useVehicleAdSection('service');
  const chatOpen = activeService === 'chat';
  const [chatMounted, setChatMounted] = useState(false);
  const [proposalTab, setProposalTab] = useState('chat');
  const [bookingMounted, setBookingMounted] = useState(false);
  const chatPresent = useDisclosurePresence(chatOpen);
  const chatRef = useRef(null);
  const id = useId();
  const selectTab = tab => {
    if (tab === 'booking') setBookingMounted(true);
    setProposalTab(tab);
  };
  const onTabKeyDown = event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const tab = event.key === 'Home' ? 'chat' : event.key === 'End' ? 'booking' : proposalTab === 'chat' ? 'booking' : 'chat';
    selectTab(tab);
    event.currentTarget.querySelector(`[data-proposal-tab="${tab}"]`)?.focus();
  };
  useEffect(() => {
    if (!initialProposal && !proposalRequest) return;
    setChatMounted(true); setProposalTab('chat'); setActiveService('chat');
    const frame = requestAnimationFrame(() => chatRef.current?.scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }));
    return () => cancelAnimationFrame(frame);
  }, [initialProposal, proposalRequest, setActiveService]);
  return <div data-vehicle-services={vehicle.id} className="space-y-2">
    <section ref={chatRef} className="scroll-mt-4 rounded-xl border border-slate-700 bg-slate-950/40 overflow-hidden">
      <button type="button" data-ad-service="chat" onClick={() => { setChatMounted(true); setActiveService(value => value === 'chat' ? null : 'chat'); }} aria-expanded={chatOpen} aria-controls={id} className="w-full min-h-11 px-3 py-2.5 flex items-center gap-3 text-sm font-semibold text-white text-left hover:bg-slate-800"><MessageCircle aria-hidden="true" className="w-4 h-4 text-blue-300 shrink-0" /><span className="flex-1">Enviar proposta</span><ChevronDown aria-hidden="true" className={`w-4 h-4 transition-transform ${chatOpen ? 'rotate-180' : ''}`} /></button>
      <AnimatedDisclosure id={id} open={chatOpen} present={chatPresent}><div className="border-t border-slate-700 p-4 sm:p-5">
        {chatMounted && <>
          <div role="tablist" aria-label="Opções de atendimento" onKeyDown={onTabKeyDown} className="mb-4 flex flex-wrap gap-2">
            {[['chat', 'Conversar'], ['booking', 'Visita ou test drive']].map(([tab, label]) => <button key={tab} type="button" role="tab" id={`${id}-${tab}-tab`} data-proposal-tab={tab} aria-selected={proposalTab === tab} aria-controls={`${id}-${tab}-panel`} tabIndex={proposalTab === tab ? 0 : -1} onClick={() => selectTab(tab)} style={proposalTab === tab ? { backgroundColor: 'var(--store-action, #1d4ed8)', color: '#fff' } : { color: 'var(--store-ink, #1e293b)', borderColor: 'var(--store-border, #cbd5e1)', backgroundColor: 'var(--store-surface, #fff)' }} className="min-h-11 rounded-xl border px-4 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500">{label}</button>)}
          </div>
          <div role="tabpanel" id={`${id}-chat-panel`} aria-labelledby={`${id}-chat-tab`} hidden={proposalTab !== 'chat'}><ProposalChat vehicle={vehicle} storeKey={storeKey} /></div>
          <div role="tabpanel" id={`${id}-booking-panel`} aria-labelledby={`${id}-booking-tab`} hidden={proposalTab !== 'booking'}>{bookingMounted && <BookingForm storeKey={storeKey} vehicle={vehicle} />}</div>
        </>}
      </div></AnimatedDisclosure>
    </section>
    <div className="scroll-mt-4"><VehicleFinancingSection vehicle={vehicle} dealership={dealership} storeKey={storeKey} initialOpen={initialFinancing} /></div>
  </div>;
}
