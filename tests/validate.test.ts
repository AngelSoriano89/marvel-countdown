import { describe, expect, it } from 'vitest';
import { assertValidProjects } from '../src/lib/validate';

const base = { id: 'x', title: 'X', type: 'movie' };

describe('assertValidProjects', () => {
  it('infiere precisión day cuando no hay datePrecision', () => {
    const [project] = assertValidProjects([{ ...base, releaseDate: '2026-12-18' }]);
    expect(project?.datePrecision).toBe('day');
    expect(project?.releaseDate).toBe('2026-12-18');
  });

  it('acepta month y year explícitos o inferidos', () => {
    const [month] = assertValidProjects([{ ...base, releaseDate: '2027-05' }]);
    expect(month?.datePrecision).toBe('month');

    const [year] = assertValidProjects([
      { ...base, releaseDate: '2027', datePrecision: 'year' },
    ]);
    expect(year?.datePrecision).toBe('year');
  });

  it('acepta tba sin fecha', () => {
    const [project] = assertValidProjects([{ ...base, datePrecision: 'tba' }]);
    expect(project?.datePrecision).toBe('tba');
    expect(project?.releaseDate).toBeNull();
  });

  it('rechaza fecha de calendario inexistente', () => {
    expect(() => assertValidProjects([{ ...base, releaseDate: '2026-02-30' }])).toThrow();
  });

  it('rechaza mes inválido', () => {
    expect(() => assertValidProjects([{ ...base, releaseDate: '2026-13' }])).toThrow();
  });

  it('rechaza precisión contradictoria con el formato', () => {
    expect(() =>
      assertValidProjects([{ ...base, releaseDate: '2027-05', datePrecision: 'day' }]),
    ).toThrow();
  });

  it('rechaza datePrecision sin fecha (que no sea tba)', () => {
    expect(() => assertValidProjects([{ ...base, datePrecision: 'month' }])).toThrow();
  });

  it('rechaza id duplicado', () => {
    expect(() =>
      assertValidProjects([
        { ...base, releaseDate: '2026-12-18' },
        { ...base, releaseDate: '2027-01-01' },
      ]),
    ).toThrow(/duplicado/);
  });

  it('acepta los tipos game y comic', () => {
    const [game] = assertValidProjects([
      { ...base, id: 'g', type: 'game', releaseDate: '2027' },
    ]);
    expect(game?.type).toBe('game');

    const [comic] = assertValidProjects([
      { ...base, id: 'c', type: 'comic', releaseDate: '2027-01' },
    ]);
    expect(comic?.type).toBe('comic');
  });

  it('rechaza type desconocido', () => {
    expect(() =>
      assertValidProjects([{ ...base, type: 'documentary', releaseDate: '2026-12-18' }]),
    ).toThrow();
  });
});
