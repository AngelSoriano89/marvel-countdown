import { describe, expect, it } from 'vitest';
import {
  calculateCountdown,
  formatCoarseStatus,
  formatReleaseDate,
  formatReleaseLabel,
  parseReleaseDateLocal,
  parseReleaseWindow,
  splitProjects,
  toProjectView,
} from '../src/lib/countdown';
import type { Project } from '../src/types/project';

const makeProject = (
  overrides: Partial<Project> & Pick<Project, 'id' | 'releaseDate'>,
): Project => ({
  title: overrides.id,
  type: 'movie',
  datePrecision: 'day',
  ...overrides,
});

describe('parseReleaseDateLocal', () => {
  it('parsea YYYY-MM-DD como medianoche local (sin corrimiento UTC)', () => {
    const date = parseReleaseDateLocal('2026-12-18');
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(11);
    expect(date.getDate()).toBe(18);
    expect(date.getHours()).toBe(0);
    expect(date.getMinutes()).toBe(0);
  });

  it('rechaza formatos inválidos', () => {
    expect(() => parseReleaseDateLocal('18/12/2026')).toThrow();
    expect(() => parseReleaseDateLocal('2026-12')).toThrow();
  });
});

describe('calculateCountdown', () => {
  const target = new Date(2026, 11, 18); // 18 dic 2026, medianoche local

  it('calcula partes para un estreno futuro', () => {
    const snapshot = calculateCountdown(target, new Date(2026, 11, 15, 12, 30, 0));
    expect(snapshot.phase).toBe('upcoming');
    expect(snapshot.parts).toEqual({
      days: 2,
      hours: 11,
      minutes: 30,
      seconds: 0,
    });
  });

  it('marca "today" durante el día del estreno', () => {
    const snapshot = calculateCountdown(target, new Date(2026, 11, 18, 10));
    expect(snapshot.phase).toBe('today');
    expect(snapshot.parts).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  });

  it('en el instante exacto del estreno arranca "today"', () => {
    const snapshot = calculateCountdown(target, target);
    expect(snapshot.phase).toBe('today');
  });

  it('marca "released" al día siguiente y clampa en cero', () => {
    const snapshot = calculateCountdown(target, new Date(2026, 11, 19, 0, 0, 1));
    expect(snapshot.phase).toBe('released');
    expect(snapshot.parts).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  });
});

describe('parseReleaseWindow', () => {
  it('day: ventana de 24 h (medianoche a medianoche)', () => {
    const window = parseReleaseWindow('2026-12-18', 'day');
    expect(window?.start).toEqual(new Date(2026, 11, 18));
    expect(window?.end).toEqual(new Date(2026, 11, 19));
  });

  it('month: primer día del mes al primer día del siguiente', () => {
    const window = parseReleaseWindow('2027-05', 'month');
    expect(window?.start).toEqual(new Date(2027, 4, 1));
    expect(window?.end).toEqual(new Date(2027, 5, 1));
  });

  it('month: diciembre cierra en enero del año siguiente', () => {
    const window = parseReleaseWindow('2026-12', 'month');
    expect(window?.start).toEqual(new Date(2026, 11, 1));
    expect(window?.end).toEqual(new Date(2027, 0, 1));
  });

  it('year: año calendario completo', () => {
    const window = parseReleaseWindow('2027', 'year');
    expect(window?.start).toEqual(new Date(2027, 0, 1));
    expect(window?.end).toEqual(new Date(2028, 0, 1));
  });

  it('tba: sin ventana', () => {
    expect(parseReleaseWindow(null, 'tba')).toBeNull();
  });
});

describe('formatReleaseLabel', () => {
  it('day: fecha completa en español', () => {
    const window = parseReleaseWindow('2026-12-18', 'day');
    expect(formatReleaseLabel(window, 'day')).toBe('18 de diciembre de 2026');
  });

  it('month: mes y año capitalizados', () => {
    const window = parseReleaseWindow('2027-05', 'month');
    expect(formatReleaseLabel(window, 'month')).toBe('Mayo de 2027');
  });

  it('year: solo el año', () => {
    const window = parseReleaseWindow('2027', 'year');
    expect(formatReleaseLabel(window, 'year')).toBe('2027');
  });

  it('tba: fecha por confirmar', () => {
    expect(formatReleaseLabel(null, 'tba')).toBe('Fecha por confirmar');
  });
});

describe('formatCoarseStatus', () => {
  const now = new Date(2026, 11, 15); // 15 dic 2026

  it('month futuro: distancia aproximada en meses', () => {
    const window = parseReleaseWindow('2027-05', 'month');
    expect(formatCoarseStatus('month', window, now)).toBe('Faltan ~5 meses');
  });

  it('year futuro cercano: meses', () => {
    const window = parseReleaseWindow('2027', 'year');
    expect(formatCoarseStatus('year', window, now)).toBe('Falta ~1 mes');
  });

  it('year futuro lejano: años', () => {
    const window = parseReleaseWindow('2029', 'year');
    expect(formatCoarseStatus('year', window, now)).toBe('Faltan ~2 años');
  });

  it('dentro de la ventana: estreno este mes/año', () => {
    const monthWindow = parseReleaseWindow('2026-12', 'month');
    expect(formatCoarseStatus('month', monthWindow, now)).toBe('Estreno este mes');

    const yearWindow = parseReleaseWindow('2026', 'year');
    expect(formatCoarseStatus('year', yearWindow, now)).toBe('Estreno este año');
  });

  it('ventana cerrada: estrenado', () => {
    const window = parseReleaseWindow('2025-03', 'month');
    expect(formatCoarseStatus('month', window, now)).toBe('Estrenado');
  });

  it('tba: fecha por confirmar', () => {
    expect(formatCoarseStatus('tba', null, now)).toBe('Fecha por confirmar');
  });
});

describe('toProjectView', () => {
  it('day: calcula isReleased y deja statusLabel vacío', () => {
    const view = toProjectView(
      makeProject({ id: 'a', releaseDate: '2026-12-18' }),
      new Date(2026, 11, 15),
    );
    expect(view.isReleased).toBe(false);
    expect(view.statusLabel).toBe('');
    expect(view.releaseLabel).toBe('18 de diciembre de 2026');
  });

  it('month dentro de la ventana no está estrenado', () => {
    const view = toProjectView(
      makeProject({ id: 'm', releaseDate: '2026-12', datePrecision: 'month' }),
      new Date(2026, 11, 15),
    );
    expect(view.isReleased).toBe(false);
    expect(view.statusLabel).toBe('Estreno este mes');
  });

  it('tba: sin ventana y nunca estrenado', () => {
    const view = toProjectView(
      makeProject({ id: 't', releaseDate: null, datePrecision: 'tba' }),
      new Date(2026, 11, 15),
    );
    expect(view.releaseDateObj).toBeNull();
    expect(view.releaseEnd).toBeNull();
    expect(view.isReleased).toBe(false);
    expect(view.statusLabel).toBe('Fecha por confirmar');
  });
});

describe('formatReleaseDate', () => {
  it('formatea en español', () => {
    const label = formatReleaseDate(new Date(2026, 11, 18), 'es');
    expect(label).toContain('diciembre');
    expect(label).toContain('2026');
  });
});

describe('splitProjects', () => {
  it('separa próximo, futuros y estrenados con orden correcto', () => {
    const now = new Date(2026, 5, 1); // 1 jun 2026
    const projects = [
      makeProject({ id: 'c', releaseDate: '2026-03-01' }),
      makeProject({ id: 'b', releaseDate: '2026-08-01' }),
      makeProject({ id: 'a', releaseDate: '2026-07-01' }),
      makeProject({ id: 'd', releaseDate: '2025-12-01' }),
    ];

    const { next, upcoming, released } = splitProjects(projects, now);

    expect(next?.id).toBe('a');
    expect(upcoming.map((p) => p.id)).toEqual(['b']);
    expect(released.map((p) => p.id)).toEqual(['c', 'd']);
    expect(released[0]?.isReleased).toBe(true);
  });

  it('ordena precisiones mixtas por fin de ventana y deja tba al final', () => {
    const now = new Date(2026, 5, 1); // 1 jun 2026
    const projects = [
      makeProject({ id: 'tba', releaseDate: null, datePrecision: 'tba' }),
      makeProject({ id: 'year', releaseDate: '2026', datePrecision: 'year' }),
      makeProject({ id: 'day', releaseDate: '2026-07-01' }),
      makeProject({ id: 'month', releaseDate: '2026-07', datePrecision: 'month' }),
      makeProject({ id: 'old-month', releaseDate: '2025-03', datePrecision: 'month' }),
    ];

    const { next, upcoming, released } = splitProjects(projects, now);

    expect(next?.id).toBe('day');
    expect(upcoming.map((p) => p.id)).toEqual(['month', 'year', 'tba']);
    expect(released.map((p) => p.id)).toEqual(['old-month']);
  });

  it('devuelve next null si no hay futuros', () => {
    const { next, upcoming } = splitProjects(
      [makeProject({ id: 'old', releaseDate: '2020-01-01' })],
      new Date(2026, 0, 1),
    );

    expect(next).toBeNull();
    expect(upcoming).toEqual([]);
  });
});
