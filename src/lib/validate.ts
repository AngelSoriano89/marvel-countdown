import type { DatePrecision, Project, ProjectType } from '../types/project';

const VALID_TYPES: readonly ProjectType[] = ['movie', 'series', 'special', 'game', 'comic'];
const VALID_PRECISIONS: readonly DatePrecision[] = ['day', 'month', 'year', 'tba'];

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_PATTERN = /^(\d{4})-(\d{2})$/;
const YEAR_PATTERN = /^(\d{4})$/;

function isValidCalendarDay(value: string): boolean {
  const match = DAY_PATTERN.exec(value);
  if (!match) return false;

  const [, year, month, day] = match;
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  const date = new Date(y, m - 1, d);

  return (
    date.getFullYear() === y &&
    date.getMonth() === m - 1 &&
    date.getDate() === d
  );
}

function isValidMonth(value: string): boolean {
  const match = MONTH_PATTERN.exec(value);
  if (!match) return false;
  const month = Number(match[2]);
  return month >= 1 && month <= 12;
}

function isValidYear(value: string): boolean {
  const match = YEAR_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  return year >= 1900 && year <= 2200;
}

/** Infiere la precisión a partir del formato de la fecha. */
function inferPrecision(value: string): DatePrecision | null {
  if (isValidCalendarDay(value)) return 'day';
  if (isValidMonth(value)) return 'month';
  if (isValidYear(value)) return 'year';
  return null;
}

/**
 * Valida projects.json en build-time. Si la data es inválida, el build falla
 * con un mensaje accionable: nunca se renderiza data rota.
 *
 * Formatos soportados:
 * - day:   "YYYY-MM-DD" (fecha calendario real)
 * - month: "YYYY-MM"
 * - year:  "YYYY"
 * - tba:   sin releaseDate (o null) + datePrecision: "tba"
 *
 * `datePrecision` es opcional: si falta, se infiere del formato de releaseDate.
 */
export function assertValidProjects(raw: unknown): Project[] {
  if (!Array.isArray(raw)) {
    throw new Error('projects.json: se esperaba un array de proyectos.');
  }

  const seenIds = new Set<string>();

  return raw.map((entry, index) => {
    const where = `projects.json[${index}]`;

    if (typeof entry !== 'object' || entry === null) {
      throw new Error(`${where}: se esperaba un objeto.`);
    }

    const candidate = entry as Record<string, unknown>;

    if (typeof candidate.id !== 'string' || candidate.id.trim() === '') {
      throw new Error(`${where}: "id" requerido (string no vacío).`);
    }
    if (seenIds.has(candidate.id)) {
      throw new Error(`${where}: "id" duplicado "${candidate.id}".`);
    }
    seenIds.add(candidate.id);

    if (typeof candidate.title !== 'string' || candidate.title.trim() === '') {
      throw new Error(`${where}: "title" requerido (string no vacío).`);
    }

    if (
      typeof candidate.type !== 'string' ||
      !VALID_TYPES.includes(candidate.type as ProjectType)
    ) {
      throw new Error(
        `${where}: "type" inválido (esperado: ${VALID_TYPES.join(' | ')}).`,
      );
    }

    if (
      candidate.datePrecision !== undefined &&
      (typeof candidate.datePrecision !== 'string' ||
        !VALID_PRECISIONS.includes(candidate.datePrecision as DatePrecision))
    ) {
      throw new Error(
        `${where}: "datePrecision" inválida (esperado: ${VALID_PRECISIONS.join(' | ')}).`,
      );
    }

    const rawPrecision = candidate.datePrecision as DatePrecision | undefined;
    const rawDate = candidate.releaseDate;

    let releaseDate: string | null = null;
    let datePrecision: DatePrecision;

    if (rawDate === undefined || rawDate === null) {
      if (rawPrecision !== undefined && rawPrecision !== 'tba') {
        throw new Error(
          `${where}: "datePrecision" "${rawPrecision}" requiere "releaseDate".`,
        );
      }
      datePrecision = 'tba';
    } else {
      if (typeof rawDate !== 'string') {
        throw new Error(`${where}: "releaseDate" debe ser un string.`);
      }

      const inferred = inferPrecision(rawDate);
      if (inferred === null) {
        throw new Error(
          `${where}: "releaseDate" inválida (formatos: YYYY-MM-DD, YYYY-MM o YYYY).`,
        );
      }

      if (rawPrecision !== undefined && rawPrecision !== inferred) {
        throw new Error(
          `${where}: "datePrecision" "${rawPrecision}" no coincide con el formato de "releaseDate" "${rawDate}" (inferido: "${inferred}").`,
        );
      }

      releaseDate = rawDate;
      datePrecision = inferred;
    }

    const project: Project = {
      id: candidate.id,
      title: candidate.title,
      type: candidate.type as ProjectType,
      releaseDate,
      datePrecision,
    };

    if (typeof candidate.phase === 'string') project.phase = candidate.phase;
    if (typeof candidate.description === 'string') {
      project.description = candidate.description;
    }
    if (typeof candidate.poster === 'string') project.poster = candidate.poster;
    if (typeof candidate.trailerUrl === 'string') {
      project.trailerUrl = candidate.trailerUrl;
    }

    return project;
  });
}
