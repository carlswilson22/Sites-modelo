import test from 'node:test';
import assert from 'node:assert/strict';
import { entryDateFromDaysAgo, getDaysInStock, startOfStoreDayMs, toStoreIsoDate } from '../src/utils/vehicles.js';

const at = iso => Date.parse(iso);

test('getDaysInStock respeita a virada do dia em America/Sao_Paulo (21:00–23:59 BRT = 00:00–02:59 UTC)', () => {
  const vehicle = { entry_date: '2026-12-01', status: 'disponivel' };
  assert.equal(getDaysInStock(vehicle, at('2026-12-01T21:00:00Z')), 0, '21:00 BRT do dia 01 ainda é o dia 01');
  assert.equal(getDaysInStock(vehicle, at('2026-12-02T02:59:00Z')), 0, '23:59 BRT do dia 01 ainda é o dia 01');
  assert.equal(getDaysInStock(vehicle, at('2026-12-02T03:00:00Z')), 1, '00:00 BRT do dia 02 já conta 1 dia');
  assert.equal(getDaysInStock(vehicle, at('2026-12-02T21:00:00Z')), 1, '18:00 BRT do dia 02 continua 1 dia');
  assert.equal(getDaysInStock(vehicle, at('2026-12-03T02:59:00Z')), 1, '23:59 BRT do dia 02 continua 1 dia');
  assert.equal(getDaysInStock(vehicle, at('2026-12-03T03:00:00Z')), 2, '00:00 BRT do dia 03 fecha 2 dias');
});

test('getDaysInStock não depende do fuso da máquina que executa o teste', () => {
  const vehicle = { entry_date: '2026-12-01' };
  const now = at('2026-12-02T02:59:00Z');
  const before = process.env.TZ;
  try {
    process.env.TZ = 'UTC';
    const utc = getDaysInStock(vehicle, now);
    process.env.TZ = 'Asia/Tokyo';
    const tokyo = getDaysInStock(vehicle, now);
    process.env.TZ = 'America/Sao_Paulo';
    const saoPaulo = getDaysInStock(vehicle, now);
    assert.equal(utc, 0);
    assert.equal(tokyo, 0);
    assert.equal(saoPaulo, 0);
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
});

test('getDaysInStock encerra a contagem na data de venda no fuso da loja', () => {
  const vehicle = { entry_date: '2026-12-01', status: 'vendido', sold_at: '2026-12-10T02:30:00Z' };
  assert.equal(getDaysInStock(vehicle, at('2026-12-20T12:00:00Z')), 8, 'venda às 23:30 BRT do dia 09 fecha em 8 dias');
  const nextDay = { ...vehicle, sold_at: '2026-12-10T03:00:00Z' };
  assert.equal(getDaysInStock(nextDay, at('2026-12-20T12:00:00Z')), 9, 'venda às 00:00 BRT do dia 10 fecha em 9 dias');
});

test('getDaysInStock devolve null sem data de entrada e preserva contagem explícita', () => {
  assert.equal(getDaysInStock({ status: 'disponivel' }, at('2026-12-02T12:00:00Z')), null);
  assert.equal(getDaysInStock({ status: 'disponivel', days_in_stock: 71 }, at('2026-12-02T12:00:00Z')), 71);
  assert.equal(getDaysInStock({ status: 'disponivel', days_in_stock: 0, has_entry_date: false }, at('2026-12-02T12:00:00Z')), null);
});

test('startOfStoreDayMs e toStoreIsoDate usam o dia da loja, não o dia UTC', () => {
  assert.equal(toStoreIsoDate(at('2026-12-02T02:59:00Z')), '2026-12-01');
  assert.equal(toStoreIsoDate(at('2026-12-02T03:00:00Z')), '2026-12-02');
  assert.equal(startOfStoreDayMs(at('2026-12-02T02:59:00Z')), at('2026-12-01T03:00:00Z'));
  assert.equal(startOfStoreDayMs(at('2026-12-02T03:00:00Z')), at('2026-12-02T03:00:00Z'));
});

test('entryDateFromDaysAgo reconstrói a data de entrada a partir dos dias em pátio', () => {
  const now = at('2026-12-22T15:00:00Z');
  assert.equal(entryDateFromDaysAgo(0, now), '2026-12-22');
  assert.equal(entryDateFromDaysAgo(71, now), '2026-10-12');
  assert.equal(getDaysInStock({ entry_date: entryDateFromDaysAgo(71, now) }, now), 71);
});
