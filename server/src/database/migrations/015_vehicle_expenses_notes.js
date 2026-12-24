/**
 * 015: adiciona coluna notes em vehicle_expenses para persistência do comentário interno
 * nos lançamentos financeiros do veículo.
 */
export const MIGRATION_015 = `
ALTER TABLE vehicle_expenses ADD COLUMN notes TEXT NOT NULL DEFAULT '';
`;
