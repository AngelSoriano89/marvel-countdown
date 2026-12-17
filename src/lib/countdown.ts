import type {
  CountdownPhase,
  CountdownSnapshot,
  DatePrecision,
  Project,
  ProjectView,
} from '../types/project';

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

/**
 * "YYYY-MM-DD" → medianoche LOCAL.
 *
 * OJO: `new Date("YYYY-MM-DD")` se parsea como UTC midnight y en husos
 * negativos (ej. UTC-3) muestra el día anterior. El parseo manual evita el
 * corrimiento y es el comportamiento que espera el usuario.
 */
export function parseReleaseDateLocal(isoDate: string): Date {
  const match = DATE_PATTERN.exec(isoDate);
  if (!match) {
    throw new Error(`Fecha inválida: "${isoDate}" (se espera YYYY-MM-DD).`);
  }

  const [, year, month, day] = match;
  return new Date(Number(year), Number(month) - 1, Number(day));
}

export function calculateCountdown(target: Date, now: Date): CountdownSnapshot {
  const targetTimestamp = target.getTime();
  const remaining = Math.max(0, targetTimestamp - now.getTime());

  const parts = {
    days: Math.floor(remaining / DAY_MS),
    hours: Math.floor((remaining % DAY_MS) / HOUR_MS),
    minutes: Math.floor((remaining % HOUR_MS) / MINUTE_MS),
    seconds: Math.floor((remaining % MINUTE_MS) / 1000),
  };

  // Fin del día del estreno (medianoche siguiente), DST-safe vía constructor local.
  const nextMidnight = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate() + 1,
  ).getTime();

  let phase: CountdownPhase;
  if (now.getTime() < targetTimestamp) phase = 'upcoming';
  else if (now.getTime() < nextMidnight) phase = 'today';
  else phase = 'released';

  return { parts, phase, targetTimestamp };
}

export function formatReleaseDate(date: Date, locale = 'es'): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export interface ReleaseWindow {
  /** Inicio de la ventana (medianoche local del primer día). */
  start: Date;
  /** Fin exclusivo de la ventana. */
  end: Date;
}

/**
 * Ventana de estreno según precisión:
 * - day:   [fecha, día siguiente)
 * - month: [1º del mes, 1º del mes siguiente)
 * - year:  [1 ene, 1 ene del año siguiente)
 * - tba:   null (sin fecha)
 */
export function parseReleaseWindow(
  releaseDate: string | null,
  precision: DatePrecision,
): ReleaseWindow | null {
  if (precision === 'tba' || releaseDate === null) return null;

  if (precision === 'day') {
    const start = parseReleaseDateLocal(releaseDate);
    const end = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + 1,
    );
    return { start, end };
  }

  const [yearPart, monthPart] = releaseDate.split('-');
  const year = Number(yearPart);

  if (precision === 'month') {
    const month = Number(monthPart);
    return {
      start: new Date(year, month - 1, 1),
      end: new Date(year, month, 1),
    };
  }

  return {
    start: new Date(year, 0, 1),
    end: new Date(year + 1, 0, 1),
  };
}

/** Label de fecha para mostrar: "18 de diciembre de 2026" | "Mayo de 2027" | "2027" | "Fecha por confirmar". */
export function formatReleaseLabel(
  window: ReleaseWindow | null,
  precision: DatePrecision,
): string {
  if (precision === 'tba' || window === null) return 'Fecha por confirmar';

  if (precision === 'day') return formatReleaseDate(window.start);

  if (precision === 'month') {
    const label = new Intl.DateTimeFormat('es', {
      month: 'long',
      year: 'numeric',
    }).format(window.start);
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  return String(window.start.getFullYear());
}

/** Estado estático para precisiones month/year/tba (sin ticking). */
export function formatCoarseStatus(
  precision: DatePrecision,
  window: ReleaseWindow | null,
  now: Date,
): string {
  if (precision === 'tba' || window === null) return 'Fecha por confirmar';

  const start = window.start.getTime();
  const end = window.end.getTime();
  const time = now.getTime();

  if (time >= end) return 'Estrenado';
  if (time >= start) {
    return precision === 'month' ? 'Estreno este mes' : 'Estreno este año';
  }

  const months =
    (window.start.getFullYear() - now.getFullYear()) * 12 +
    (window.start.getMonth() - now.getMonth());

  if (months < 12) {
    return months <= 1 ? 'Falta ~1 mes' : `Faltan ~${months} meses`;
  }

  const years = Math.round(months / 12);
  return years <= 1 ? 'Falta ~1 año' : `Faltan ~${years} años`;
}

export function toProjectView(project: Project, now: Date): ProjectView {
  const window = parseReleaseWindow(project.releaseDate, project.datePrecision);
  const isReleased = window !== null && now.getTime() >= window.end.getTime();

  return {
    ...project,
    releaseDateObj: window?.start ?? null,
    releaseEnd: window?.end ?? null,
    releaseLabel: formatReleaseLabel(window, project.datePrecision),
    statusLabel:
      project.datePrecision === 'day'
        ? ''
        : formatCoarseStatus(project.datePrecision, window, now),
    isReleased,
  };
}

export interface ProjectSplit {
  /** Próximo estreno (incluye el de hoy). */
  next: ProjectView | null;
  /** Resto de futuros, ascendente por fin de ventana. */
  upcoming: ProjectView[];
  /** Estrenados, descendente (el más reciente primero). */
  released: ProjectView[];
}

const sortKey = (view: ProjectView): number =>
  view.releaseEnd?.getTime() ?? Number.POSITIVE_INFINITY;

const compareAsc = (a: ProjectView, b: ProjectView): number => {
  const ka = sortKey(a);
  const kb = sortKey(b);
  if (ka === kb) return a.title.localeCompare(b.title);
  return ka - kb;
};

export function splitProjects(projects: Project[], now: Date): ProjectSplit {
  const views = projects.map((project) => toProjectView(project, now));

  const upcoming = views.filter((view) => !view.isReleased).sort(compareAsc);
  const released = views
    .filter((view) => view.isReleased)
    .sort((a, b) => compareAsc(b, a));

  return {
    next: upcoming[0] ?? null,
    upcoming: upcoming.slice(1),
    released,
  };
}
