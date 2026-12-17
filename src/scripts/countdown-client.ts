import { calculateCountdown, parseReleaseDateLocal } from '../lib/countdown';
import type { CountdownParts, CountdownPhase } from '../types/project';

const UNITS = ['days', 'hours', 'minutes', 'seconds'] as const;

const nodes = Array.from(
  document.querySelectorAll<HTMLElement>('[data-countdown]'),
);

const pad = (value: number): string => String(value).padStart(2, '0');

function describeSummary(phase: CountdownPhase, parts: CountdownParts): string {
  if (phase === 'released') return 'Este proyecto ya se estrenó.';
  if (phase === 'today') return '¡El estreno es hoy!';
  const days = parts.days === 1 ? '1 día' : `${parts.days} días`;
  return `Faltan ${days} para el estreno.`;
}

function updateNode(node: HTMLElement, now: Date): void {
  const releaseDate = node.dataset.releaseDate;
  if (!releaseDate) return;

  const snapshot = calculateCountdown(parseReleaseDateLocal(releaseDate), now);

  if (node.dataset.phase !== snapshot.phase) {
    node.dataset.phase = snapshot.phase;
  }

  if (snapshot.phase !== 'released') {
    for (const unit of UNITS) {
      const el = node.querySelector<HTMLElement>(`[data-unit="${unit}"]`);
      if (el) el.textContent = pad(snapshot.parts[unit]);
    }
  }

  const summary = node.querySelector<HTMLElement>('[data-sr-summary]');
  if (summary) {
    const dayKey = String(snapshot.parts.days);
    if (node.dataset.summaryDay !== dayKey || summary.dataset.phase !== snapshot.phase) {
      node.dataset.summaryDay = dayKey;
      summary.dataset.phase = snapshot.phase;
      summary.textContent = describeSummary(snapshot.phase, snapshot.parts);
    }
  }

  if (!node.hasAttribute('data-ready')) {
    node.setAttribute('data-ready', '');
  }
}

/** Un único tick para todos los countdowns, recalculando siempre desde Date.now(). */
function tick(): void {
  const now = new Date();
  for (const node of nodes) {
    updateNode(node, now);
  }
}

tick();
window.setInterval(tick, 1000);

// Los browsers throttlean timers en tabs de fondo: resync inmediato al volver.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) tick();
});
