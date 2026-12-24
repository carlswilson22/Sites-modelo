/**
 * server/src/database/migrations/index.js
 * Migrações numeradas e imutáveis. Nunca editar uma migração já publicada:
 * criar uma nova. Cada uma roda uma única vez por instalação.
 */
import { SCHEMA_SQL } from '../schema.js';
import { MIGRATION_002 } from './002_m2_schema.js';
import { MIGRATION_003 } from './003_primeiro_acesso.js';
import { MIGRATION_004 } from './004_premium_revisao.js';
import { MIGRATION_005 } from './005_agenda_leads.js';
import { MIGRATION_006 } from './006_lembretes.js';
import { MIGRATION_007 } from './007_placa_fipe_manual.js';
import { MIGRATION_008 } from './008_registros_de_acesso.js';
import { MIGRATION_009 } from './009_alerta_preco_disparado.js';
import { MIGRATION_010 } from './010_store_profile.js';
import { MIGRATION_011 } from './011_access_control.js';
import { MIGRATION_012 } from './012_contracts_restructure.js';
import { MIGRATION_013 } from './013_consignments_restructure.js';
import { MIGRATION_014 } from './014_vehicles_inventory_restructure.js';
import { MIGRATION_015 } from './015_vehicle_expenses_notes.js';

export const migrations = [
  // 001 usa CREATE IF NOT EXISTS, então é segura em bancos criados antes do runner existir.
  { id: 1, name: 'schema_inicial', sql: SCHEMA_SQL },
  { id: 2, name: 'm2_catalogo_clientes_configuracao', sql: MIGRATION_002 },
  { id: 3, name: 'primeiro_acesso', sql: MIGRATION_003 },
  { id: 4, name: 'premium_revisao_vendas', sql: MIGRATION_004 },
  { id: 5, name: 'agenda_e_origem_de_leads', sql: MIGRATION_005 },
  { id: 6, name: 'lembretes_da_agenda', sql: MIGRATION_006 },
  { id: 7, name: 'placa_e_fipe_manual', sql: MIGRATION_007 },
  { id: 8, name: 'registros_de_acesso', sql: MIGRATION_008 },
  { id: 9, name: 'alerta_preco_disparado', sql: MIGRATION_009 },
  { id: 10, name: 'aba_loja_perfil_e_cobranca', sql: MIGRATION_010 },
  { id: 11, name: 'controle_de_acessos_e_sessoes', sql: MIGRATION_011 },
  { id: 12, name: 'reestruturacao_contratos_e_clientes', sql: MIGRATION_012 },
  { id: 13, name: 'reestruturacao_consignacao_estimatoria', sql: MIGRATION_013 },
  { id: 14, name: 'reestruturacao_gestao_estoque', sql: MIGRATION_014 },
  { id: 15, name: 'observacoes_internas_despesas_veiculo', sql: MIGRATION_015 }
];
