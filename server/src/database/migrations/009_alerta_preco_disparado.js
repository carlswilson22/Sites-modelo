/**
 * 009: alerta de queda de preço disparado. Guarda quando o cliente foi avisado e por qual preço,
 * para não avisar duas vezes a mesma pessoa pela mesma queda.
 */
export const MIGRATION_009 = `
ALTER TABLE price_alerts ADD COLUMN notified_at TEXT;
ALTER TABLE price_alerts ADD COLUMN notified_price REAL;
`;
