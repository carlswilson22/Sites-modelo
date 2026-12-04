import React, { useRef, useState } from 'react';
import { Car, X } from 'lucide-react';
import { QuickPlateRegistration } from '../common/QuickPlateRegistration';
import { isRemote } from '../../services/remote';

// Itens de série padronizados para marcação rápida (E5)
const STANDARD_FEATURES = [
  'Ar-condicionado Digital',
  'Direção Elétrica Progressiva',
  'Central Multimídia com Apple CarPlay / Android Auto',
  'Câmera de Ré com Linhas Guias',
  'Sensor de Estacionamento Traseiro',
  'Controle Eletrônico de Estabilidade (ESP)',
  'Assistente de Partida em Rampas (Hill Assist)',
  'Faróis e Lanternas Full LED',
  'Rodas de Liga Leve Diamantadas',
  'Bancos em Couro com Ajuste de Altura',
  'Chave Presencial com Partida por Botão (Start/Stop)',
  'Airbags Frontais, Laterais e de Cortina',
  'Freios ABS com Distribuição Eletrônica (EBD)',
  'Piloto Automático Adaptativo / Cruise Control'
];

export function VehicleForm({ selectedVehicle, vehicles, tier, error, onClose, onSave }) {
  const [formData, setFormData] = useState(() => selectedVehicle ? {
        plate: selectedVehicle.plate || '',
        marca: selectedVehicle.marca || '',
        title: selectedVehicle.title,
        version: selectedVehicle.version,
        category: selectedVehicle.category || 'sedan',
        year: selectedVehicle.year,
        km: selectedVehicle.km,
        transmission: selectedVehicle.transmission,
        fuel: selectedVehicle.fuel,
        color: selectedVehicle.color,
        doors: selectedVehicle.doors || 4,
        engine: selectedVehicle.engine || '',
        power: selectedVehicle.power || '',
        price: selectedVehicle.price,
        status: selectedVehicle.status,
        ownership_type: selectedVehicle.ownership_type,
        is_published: selectedVehicle.is_published,
        days_in_stock: selectedVehicle.days_in_stock,
        notes: selectedVehicle.notes || '',
        features: selectedVehicle.features || [],
        tags: selectedVehicle.tags || []
      } : {
        plate: '',
        title: '',
        version: '',
        category: 'sedan',
        year: '2023/2023',
        km: 20000,
        transmission: 'Automático',
        fuel: 'Flex',
        color: 'Preto',
        doors: 4,
        engine: '1.0',
        power: '100 cv',
        price: 75000,
        status: 'disponivel',
        ownership_type: 'proprio',
        is_published: 1,
        days_in_stock: 0,
        notes: 'Veículo em excelente estado de conservação.',
        features: ['Ar-condicionado Digital', 'Direção Elétrica Progressiva'],
        tags: ['Garantia']
      });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const saveInProgress = useRef(false);

  const handleSaveVehicle = async event => {
    event.preventDefault();
    if (saveInProgress.current) return;
    if (!formData.title.trim() || !Number.isFinite(formData.price) || formData.price <= 0) {
      setFormError('Informe o nome do veículo e um preço maior que zero.');
      return;
    }
    setFormError('');
    saveInProgress.current = true;
    setSaving(true);
    try {
      const vehicle = selectedVehicle ? { ...selectedVehicle, ...formData } : {
        ...formData,
        cover_photo: '/images/placeholder-carro.jpg',
        photos: ['/images/placeholder-carro.jpg']
      };
      if (await onSave(vehicle)) onClose();
    } finally {
      saveInProgress.current = false;
      setSaving(false);
    }
  };

  return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 animate-fadeIn">
          <div className="bg-[#0b1324] border border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between">
              <h2 className="font-bold text-white text-base sm:text-lg flex items-center gap-2">
                <Car className="w-5 h-5 text-blue-400" />
                {selectedVehicle ? 'Editar Veículo' : 'Cadastrar Novo Veículo no Estoque'}
              </h2>
              <button
                type="button"
                onClick={onClose} disabled={saving}
                aria-label="Fechar cadastro de veículo"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveVehicle} className="flex-1 overflow-y-auto p-4 sm:p-6">
              <fieldset disabled={saving} className="space-y-5">
              {(formError || error) && <p role="alert" className="p-3 rounded-xl border border-rose-700 text-rose-200 bg-rose-950/40">{formError || error}</p>}
              {tier === 3 && !selectedVehicle && <QuickPlateRegistration formData={formData} setFormData={setFormData} vehicles={vehicles} isRemote={isRemote} />}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Modelo / Título *</label>
                  <input
                    type="text"
                    required
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                    placeholder="Ex: Chevrolet Tracker"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Versão Completa</label>
                  <input
                    type="text"
                    value={formData.version}
                    onChange={(e) => setFormData({ ...formData, version: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                    placeholder="Ex: 1.2 Turbo Premier AT"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Preço de Venda (R$) *</label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    value={formData.price}
                    onChange={(e) => setFormData({ ...formData, price: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                    placeholder="119900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Ano Modelo / Fab</label>
                  <input
                    type="text"
                    value={formData.year}
                    onChange={(e) => setFormData({ ...formData, year: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                    placeholder="2023/2023"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Quilometragem (KM)</label>
                  <input
                    type="number"
                    value={formData.km}
                    onChange={(e) => setFormData({ ...formData, km: parseInt(e.target.value) || 0 })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Cor</label>
                  <input
                    type="text"
                    value={formData.color}
                    onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Tipo de Estoque (E3)</label>
                  <select
                    value={formData.ownership_type}
                    onChange={(e) => setFormData({ ...formData, ownership_type: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                  >
                    <option value="proprio">Próprio da Loja</option>
                    <option value="consignado">Consignado de Terceiro</option>
                    <option value="parceiro">Parceiro / Repasse</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Situação de Venda</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                  >
                    <option value="disponivel">Disponível</option>
                    <option value="reservado">Reservado</option>
                    <option value="vendido">Vendido</option>
                  </select>
                </div>
              </div>

              {/* Ficha do Anúncio (E5): Descrição Editável */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Descrição do Anúncio (E5)</label>
                <textarea
                  rows={3}
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs sm:text-sm focus:border-blue-500 focus:outline-none"
                  placeholder="Descreva destaques, revisões e diferenciais do carro..."
                />
              </div>

              {/* Ficha do Anúncio (E5): Itens de Série com Lista de Marcação */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-2">Itens de Série (Marcação Rápida - E5)</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto p-2 rounded-xl bg-slate-950/60 border border-slate-800">
                  {STANDARD_FEATURES.map((item, idx) => {
                    const isChecked = formData.features.includes(item);
                    return (
                      <label
                        key={idx}
                        className={`flex items-center gap-2 p-2 rounded-lg text-xs cursor-pointer transition-colors ${
                          isChecked ? 'bg-blue-600/10 text-blue-300 font-semibold' : 'text-slate-400 hover:bg-slate-900'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {
                            if (isChecked) {
                              setFormData({ ...formData, features: formData.features.filter(f => f !== item) });
                            } else {
                              setFormData({ ...formData, features: [...formData.features, item] });
                            }
                          }}
                          className="rounded text-blue-600 focus:ring-0"
                        />
                        <span>{item}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={onClose} disabled={saving}
                  className="px-4 py-2 rounded-xl text-slate-400 hover:text-white text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs sm:text-sm shadow-lg shadow-blue-600/30"
                >
                  {saving ? 'Salvando…' : 'Salvar Veículo'}
                </button>
              </div>
              </fieldset>
            </form>
          </div>
        </div>
  );
}
