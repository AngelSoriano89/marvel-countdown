import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.QA_BASE_URL ?? 'http://localhost:4321/';
const SHOTS = 'C:/Users/User/AppData/Local/Temp/opencode/marvel-qa';
mkdirSync(SHOTS, { recursive: true });

const results = [];
let failed = 0;

const ok = (name, pass, detail = '') => {
  results.push(`${pass ? 'PASS' : 'FAIL'} | ${name}${detail ? ` | ${detail}` : ''}`);
  if (!pass) failed += 1;
};

const browser = await chromium.launch({ channel: 'msedge', headless: true });

// ---------- 1. Responsive + consola ----------
for (const vp of [
  { name: 'mobile-375', width: 375, height: 812 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'desktop-1440', width: 1440, height: 900 },
]) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
  });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));

  await page.goto(BASE, { waitUntil: 'networkidle' });

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  ok(`${vp.name}: sin overflow horizontal`, overflow <= 1, `diff=${overflow}px`);

  const heroReady = await page.evaluate(() => {
    const node = document.querySelector('[data-countdown]');
    const phase = node?.getAttribute('data-phase');
    return (
      !!node &&
      node.hasAttribute('data-ready') &&
      (phase === 'upcoming' || phase === 'today')
    );
  });
  ok(`${vp.name}: hero countdown hidratado (data-ready)`, heroReady);

  await page.screenshot({ path: join(SHOTS, `${vp.name}.png`), fullPage: true });
  ok(`${vp.name}: sin errores de consola`, errors.length === 0, errors.join(' ~ ').slice(0, 300));
  await context.close();
}

// ---------- 2. Countdown por zona horaria + ticking ----------
for (const tz of [
  'America/Los_Angeles',
  'Pacific/Auckland',
  'America/Argentina/Buenos_Aires',
]) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    timezoneId: tz,
  });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });

  const check = await page.evaluate(() => {
    const node = document.querySelector('[data-countdown]');
    if (!node) return { error: 'sin nodo' };
    const dateStr = node.getAttribute('data-release-date');
    const [y, m, d] = dateStr.split('-').map(Number);
    const target = new Date(y, m - 1, d); // medianoche LOCAL del browser
    const now = new Date();
    const ms = Math.max(0, target - now);
    const expectedDays = Math.floor(ms / 86400000);
    const expectedHours = Math.floor((ms % 86400000) / 3600000);
    const domDays = Number(node.querySelector('[data-unit="days"]').textContent);
    const domHours = Number(node.querySelector('[data-unit="hours"]').textContent);
    return {
      expectedDays,
      expectedHours,
      domDays,
      domHours,
      offsetMin: now.getTimezoneOffset(),
      phase: node.getAttribute('data-phase'),
    };
  });

  ok(
    `TZ ${tz}: días DOM==esperado`,
    check.domDays === check.expectedDays,
    `DOM=${check.domDays} esperado=${check.expectedDays} offset=${check.offsetMin}min`,
  );
  ok(
    `TZ ${tz}: horas DOM==esperado`,
    check.domHours === check.expectedHours,
    `DOM=${check.domHours} esperado=${check.expectedHours}`,
  );

  const s1 = await page
    .locator('[data-countdown] [data-unit="seconds"]')
    .first()
    .textContent();

  if (check.phase === 'upcoming') {
    await page.waitForTimeout(1600);
    const s2 = await page
      .locator('[data-countdown] [data-unit="seconds"]')
      .first()
      .textContent();
    ok(`TZ ${tz}: segundos tickean`, s1 !== s2, `${s1} -> ${s2}`);
  } else {
    // En fase today/released el countdown clampa en cero y deja de tickear.
    ok(
      `TZ ${tz}: fase ${check.phase} → countdown en cero`,
      s1 === '00',
      `seg=${s1}`,
    );
  }
  await context.close();
}

// ---------- 3. Filtros + consistencia de contadores ----------
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });

  const visibleCards = () =>
    page.evaluate(
      () =>
        Array.from(document.querySelectorAll('[data-card]')).filter((c) => !c.hidden)
          .length,
    );

  const countState = () =>
    page.evaluate(() => {
      const visible = Array.from(document.querySelectorAll('[data-card]')).filter(
        (c) => !c.hidden,
      ).length;
      const pressed = Array.from(document.querySelectorAll('[data-filter]')).find(
        (b) => b.getAttribute('aria-pressed') === 'true',
      );
      const badge = pressed
        ? Number(pressed.querySelector('span')?.textContent?.trim())
        : NaN;
      const sections = Array.from(document.querySelectorAll('section'))
        .map((section) => {
          const list = section.querySelector('[data-project-list]');
          const counter = section.querySelector('[data-list-count]');
          if (!list || !counter) return null;
          const n = Array.from(list.querySelectorAll('[data-card]')).filter(
            (c) => !c.hidden,
          ).length;
          return { n, text: counter.textContent.trim() };
        })
        .filter(Boolean);
      return { visible, badge, sections };
    });

  const checkCounts = async (label) => {
    const state = await countState();
    ok(
      `${label}: badge del filtro == cards visibles`,
      state.badge === state.visible,
      `badge=${state.badge} visibles=${state.visible}`,
    );
    const bad = state.sections.filter(
      (s) => s.text !== `${s.n} ${s.n === 1 ? 'título' : 'títulos'}`,
    );
    ok(
      `${label}: contadores de sección sincronizados`,
      bad.length === 0,
      bad.map((s) => `"${s.text}" vs ${s.n} visibles`).join(' ~ '),
    );
  };

  const total = await visibleCards();
  await checkCounts('filtro inicial (Todos)');

  await page.getByRole('button', { name: /Series/ }).click();
  const series = await visibleCards();
  const pressedSeries = await page
    .getByRole('button', { name: /Series/ })
    .getAttribute('aria-pressed');
  await checkCounts('filtro Series');

  await page.getByRole('button', { name: /Especiales/ }).click();
  const specials = await visibleCards();
  await checkCounts('filtro Especiales');

  await page.getByRole('button', { name: /Películas/ }).click();
  const movies = await visibleCards();
  await checkCounts('filtro Películas');

  await page.getByRole('button', { name: /Videojuegos/ }).click();
  const games = await visibleCards();
  await checkCounts('filtro Videojuegos');

  await page.getByRole('button', { name: /Cómics/ }).click();
  const comics = await visibleCards();
  await checkCounts('filtro Cómics');

  await page.getByRole('button', { name: /Todos/ }).click();
  const back = await visibleCards();
  await checkCounts('filtro Todos (restaurado)');

  ok('filtro Series = 7 cards', series === 7, `got ${series}`);
  ok('filtro Series aria-pressed=true', pressedSeries === 'true');
  ok('filtro Especiales = 1 card', specials === 1, `got ${specials}`);
  ok('filtro Películas = 10 cards', movies === 10, `got ${movies}`);
  ok('filtro Videojuegos = 3 cards', games === 3, `got ${games}`);
  ok('filtro Cómics = 3 cards', comics === 3, `got ${comics}`);
  ok(
    'filtro Todos restaura 24 cards',
    back === total && total === 24,
    `total=${total} back=${back}`,
  );
  await context.close();
}

// ---------- 4. Precisiones month/year/tba en UI ----------
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });

  const hasTba = await page.getByText('Fecha por confirmar').count();
  const hasMonthStatus = await page.getByText('Faltan ~3 meses').count();
  const hasYearStatus = await page.getByText('Falta ~1 mes').count();
  const hasFarYearStatus = await page.getByText('Falta ~1 año').count();
  const monthLabel = await page.getByText('Marzo de 2027').count();
  const yearLabel = await page.getByText('2027', { exact: true }).count();

  ok('TBA renderizado ("Fecha por confirmar")', hasTba >= 1, `matches=${hasTba}`);
  ok('month status ("Faltan ~3 meses")', hasMonthStatus >= 1);
  ok('year status ("Falta ~1 mes")', hasYearStatus >= 1);
  ok('year status ("Falta ~1 año")', hasFarYearStatus >= 1);
  ok('month label ("Marzo de 2027")', monthLabel >= 1);
  ok('year label ("2027")', yearLabel >= 1, `matches=${yearLabel}`);
  await context.close();
}

await browser.close();

console.log(results.join('\n'));
console.log(`\n${failed === 0 ? 'TODO OK' : `${failed} FALLOS`}`);
process.exit(failed === 0 ? 0 : 1);
