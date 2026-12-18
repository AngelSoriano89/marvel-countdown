export type ProjectType = 'movie' | 'series' | 'special' | 'game' | 'comic';

/** Precisión disponible para la fecha de estreno. */
export type DatePrecision = 'day' | 'month' | 'year' | 'tba';

/** Entrada normalizada de projects.json (única fuente de datos). */
export interface Project {
  id: string;
  title: string;
  type: ProjectType;
  /** 'YYYY-MM-DD' | 'YYYY-MM' | 'YYYY' | null (tba). */
  releaseDate: string | null;
  datePrecision: DatePrecision;
  phase?: string;
  description?: string;
  poster?: string;
  trailerUrl?: string;
}

/** Proyecto con datos derivados para render. */
export interface ProjectView extends Project {
  /** Inicio de la ventana de estreno (medianoche local). null si tba. */
  releaseDateObj: Date | null;
  /** Fin exclusivo de la ventana (día/mes/año siguiente). null si tba. */
  releaseEnd: Date | null;
  releaseLabel: string;
  /**
   * Label estático para precisiones month/year/tba.
   * Vacío para `day`: lo maneja el Countdown (ticking + estados).
   */
  statusLabel: string;
  isReleased: boolean;
}

export type CountdownPhase = 'upcoming' | 'today' | 'released';

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export interface CountdownSnapshot {
  parts: CountdownParts;
  phase: CountdownPhase;
  /** Epoch ms de la medianoche local del estreno. */
  targetTimestamp: number;
}
