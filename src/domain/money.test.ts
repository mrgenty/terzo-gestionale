// SPDX-License-Identifier: EUPL-1.2
import { formatEuro, formatImporto, importoInLettere, numeroInLettere, parseEuro } from './money';
import { formatData, parseData, aggiungiMesi, isDataISO } from './date';

describe('importi in centesimi', () => {
  it('formatta in italiano', () => {
    expect(formatEuro(123456)).toBe('1.234,56 €');
    expect(formatEuro(5)).toBe('0,05 €');
    expect(formatEuro(-123456)).toBe('-1.234,56 €');
    expect(formatImporto(1234567890)).toBe('12.345.678,90');
    expect(formatImporto(100000)).toBe('1.000,00');
  });

  it('rifiuta importi non interi', () => {
    expect(() => formatEuro(1.5)).toThrow();
  });

  it.each([
    ['1.234,56', 123456],
    ['1234,5', 123450],
    ['12', 1200],
    ['€ 12,00', 1200],
    ['12,00 €', 1200],
    ['1.234', 123400],
    ['1.234.567', 123456700],
    ['12.5', 1250],
    ['1,234.56', 123456],
    ['-5', -500],
    ['(5,10)', -510],
    ['0,005', 1],
    ['0,004', 0],
    ['', null],
    ['abc', null],
    ['1,2,3', null],
  ])('parseEuro(%s) = %s', (input, atteso) => {
    expect(parseEuro(input)).toBe(atteso);
  });

  it('numeri JS da Excel', () => {
    expect(parseEuro(12.34)).toBe(1234);
    expect(parseEuro(0.1 + 0.2)).toBe(30);
  });

  it('importo in lettere', () => {
    expect(numeroInLettere(1)).toBe('uno');
    expect(numeroInLettere(21)).toBe('ventuno');
    expect(numeroInLettere(28)).toBe('ventotto');
    expect(numeroInLettere(100)).toBe('cento');
    expect(numeroInLettere(180)).toBe('centottanta');
    expect(numeroInLettere(1000)).toBe('mille');
    expect(numeroInLettere(2025)).toBe('duemilaventicinque');
    expect(numeroInLettere(1_000_000)).toBe('unmilione');
    expect(importoInLettere(123450)).toBe('milleduecentotrentaquattro/50');
  });
});

describe('date', () => {
  it('formatta e interpreta gg/mm/aaaa', () => {
    expect(formatData('2026-03-21')).toBe('21/03/2026');
    expect(parseData('21/03/2026')).toBe('2026-03-21');
    expect(parseData('1-3-26')).toBe('2026-03-01');
    expect(parseData('31/02/2026')).toBeNull();
    expect(parseData('2026-03-21T10:00:00')).toBe('2026-03-21');
    expect(parseData(46102)).toBe('2026-03-21'); // seriale Excel
    expect(parseData(new Date(Date.UTC(2026, 2, 21)))).toBe('2026-03-21');
  });
  it('aggiunge mesi rispettando la fine del mese', () => {
    expect(aggiungiMesi('2026-01-31', 1)).toBe('2026-02-28');
    expect(aggiungiMesi('2024-01-31', 1)).toBe('2024-02-29');
    expect(aggiungiMesi('2025-07-01', 12)).toBe('2026-07-01');
  });
  it('valida le date ISO', () => {
    expect(isDataISO('2024-02-29')).toBe(true);
    expect(isDataISO('2025-02-29')).toBe(false);
  });
});
