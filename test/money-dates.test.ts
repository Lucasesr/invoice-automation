import { describe, expect, it } from 'vitest';
import { parseMoney, plainMoney, formatMoney } from '../shared/money.ts';
import { parseDate } from '../shared/dates.ts';

describe('parseMoney: vírgula decimal e ponto', () => {
  it.each([
    ['1.284,50', 128450],
    ['1284.50', 128450],
    ['1,284.50', 128450],
    ['R$ 2.100,00', 210000],
    ['780,00', 78000],
    ['3000.5', 300050],
    ['1234,5', 123450],
    ['-12,00', -1200],
    ['1.240,00', 124000],
  ])('%s vira %i centavos', (input, cents) => {
    expect(parseMoney(input)).toEqual({ ok: true, cents });
  });

  it('recusa o caso ambíguo 1.234 (ponto com três casas)', () => {
    expect(parseMoney('1.234').ok).toBe(false);
  });
  it('recusa texto, vazio e mais de duas casas', () => {
    expect(parseMoney('abc').ok).toBe(false);
    expect(parseMoney('').ok).toBe(false);
    expect(parseMoney('10,12345').ok).toBe(false);
  });
  it('aceita só milhares com separadores certos', () => {
    expect(parseMoney('1.284.500')).toEqual({ ok: true, cents: 128450000 });
    expect(parseMoney('1.28.500').ok).toBe(false);
  });
});

describe('formatação e CSV', () => {
  it('plainMoney usa o separador pedido', () => {
    expect(plainMoney(128450, ',')).toBe('1284,50');
    expect(plainMoney(128450, '.')).toBe('1284.50');
    expect(plainMoney(5, ',')).toBe('0,05');
  });
  it('formatMoney só para exibir, em BRL e USD', () => {
    expect(formatMoney(128450, 'pt-BR')).toContain('1.284,50');
    expect(formatMoney(128450, 'en-US')).toContain('1,284.50');
  });
});

describe('parseDate', () => {
  it('aceita ISO e DD/MM/AAAA, recusa data inexistente', () => {
    expect(parseDate('2026-11-03')).toEqual({ ok: true, iso: '2026-11-03' });
    expect(parseDate('03/11/2026')).toEqual({ ok: true, iso: '2026-11-03' });
    expect(parseDate('31/02/2026').ok).toBe(false);
    expect(parseDate('ontem').ok).toBe(false);
  });
});
