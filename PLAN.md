# PLAN — Marvel Countdown (SPA estática)

> Cuenta regresiva de proyectos de Marvel **oficialmente confirmados**.
> Fuente de datos única e innegociable: `src/data/projects.json`.
> Estado: **v1 implementada** (2026-12-15). Nota de alcance: se agregaron filtros por tipo (pedido del usuario) — ver §5 y §10. **Ampliación (2026-12-17)**: nuevos tipos `game` (videojuegos) y `comic` (cómics/eventos editoriales); 25 proyectos en total.

---

## 1. Objetivo y alcance

- Una **single page** estática (sin router, sin backend) que muestra una cuenta regresiva a los próximos estrenos de Marvel confirmados oficialmente.
- Hero con el **próximo estreno** (countdown grande) + grilla de próximos estrenos + sección de ya estrenados.
- Todos los datos provienen **exclusivamente** de `src/data/projects.json`. Ningún componente hardcodea títulos, fechas ni cantidades.
- El countdown corre en el cliente; el resto de la página es HTML estático (SSG).

**Criterio de "oficialmente confirmado"**: el proyecto aparece en la agenda oficial (Marvel Studios / Disney+ / Sony según corresponda) **con fecha exacta de estreno**. Proyectos sin fecha confirmada NO entran en v1 (ver §10).

---

## 2. Stack y decisiones técnicas

| Decisión | Elección | Alternativa descartada | Tradeoff |
|---|---|---|---|
| Framework | **Astro 5+** (SSG, template minimal) | Vite + React SPA | Astro da HTML estático sin JS por defecto; para una página de datos es la herramienta correcta. Un framework de UI sería peso muerto. |
| Lenguaje | **TypeScript estricto** (`astro/tsconfigs/strict`) | JS plano | Costo mínimo, contratos de datos claros. |
| Estilos | **Tailwind 4** vía `@tailwindcss/vite` (`pnpm astro add tailwind`, requiere Astro ≥5.2) | CSS modules / Sass | Tailwind 4 se integra con una línea de config; utility-first acelera la UI. |
| Interactividad | **Vanilla TS** en `<script>` de Astro (bundleado y deduplicado por Astro) | Isla React/Svelte/Vue | El countdown es DOM + aritmética: cero razón para hidratar un framework. |
| Package manager | **pnpm** (`packageManager: pnpm@10.17.0` ya definido en package.json) | npm | Ya está en el repo; no cambiar. |
| Fuente de datos | `import` del JSON en frontmatter de `index.astro` (build-time) | fetch client-side | Sin API, sin loading states, sin errores de red. Si cambia el JSON → rebuild. |
| Tests | **Vitest** solo para la lógica pura (`src/lib`) | Sin tests / Playwright E2E | La lógica del countdown es la única parte con riesgo real de bugs. E2E es overkill para v1. |
| Countdown | Interval único de 1 s, recálculo desde `Date.now()` (sin acumular decrementos) | decrementar contadores por tick | El decremento acumula drift y se rompe con tabs en background. Recalcular siempre es exacto. |

---

## 3. Modelo de datos — `src/data/projects.json`

### 3.1 Esquema de cada entrada

```json
{
  "id": "avengers-doomsday",
  "title": "Avengers: Doomsday",
  "type": "movie",
  "releaseDate": "2026-12-18",
  "phase": "Multiverse Saga",
  "description": "Texto corto opcional para la card.",
  "poster": "/posters/avengers-doomsday.webp",
  "trailerUrl": "https://..."
}
```

| Campo | Tipo | Requerido | Reglas |
|---|---|---|---|
| `id` | string | sí | slug kebab-case, **único** en todo el archivo |
| `title` | string | sí | título oficial (inglés), no vacío |
| `type` | `"movie" \| "series" \| "special" \| "game" \| "comic"` | sí | enum cerrado |
| `releaseDate` | string \| null | sí (salvo tba) | `YYYY-MM-DD`, `YYYY-MM` o `YYYY` según precisión (ver §3.2); null/ausente solo con `datePrecision: "tba"` |
| `datePrecision` | `"day" \| "month" \| "year" \| "tba"` | no | si falta, se infiere del formato de `releaseDate`; `tba` = sin fecha |
| `phase` | string | no | ej. `"Fase 6"`, `"Multiverse Saga"` |
| `description` | string | no | ≤ 160 caracteres |
| `poster` | string | no | ruta relativa a `/public`; si falta, la card usa gradiente placeholder |
| `trailerUrl` | string | no | URL https válida |

### 3.2 Convención de fechas (decisión clave)

- Se guarda **fecha calendario** (`YYYY-MM-DD`), NO un instante UTC. La semántica es "el día del estreno", no "el segundo exacto del lanzamiento" (que ni existe para streaming/global).
- El countdown apunta a la **medianoche local del visitante** de esa fecha. Resultado: cada usuario ve "0 días, 0 h" al empezar su día de estreno. Es el comportamiento que el usuario espera de un countdown de estreno.
- **Gotcha obligatorio**: `new Date("2026-12-18")` se parsea como **UTC midnight** → en UTC-3 muestra el día anterior a las 21:00. El parseo debe ser manual: `new Date(y, m - 1, d)` (medianoche local). Queda encapsulado en `parseReleaseDateLocal()` y cubierto por test.
- Tradeoff documentado: en husos extremos, "faltan X días" puede diferir ±1 entre usuarios. Aceptable: la fecha de estreno es un evento de calendario, no un timestamp.
- **Precisiones soportadas** (extensión post-v1): `day` (countdown exacto con ticking), `month` ("Mayo de 2027", ventana = mes completo), `year` ("2027", ventana = año completo) y `tba` ("Fecha por confirmar", sin ventana). Solo `day` usa `Countdown`; month/year muestran estado aproximado estático ("Faltan ~5 meses", "Estreno este mes") y `tba` se ordena al final. Orden de próximos por **fin de ventana**.

### 3.3 Reglas del archivo

- El orden del array **es irrelevante**: el orden de presentación se computa (ascendente por fecha).
- Sin comentarios (JSON no los soporta); convenciones documentadas acá y en el README.
- **Seed inicial**: entre 6 y 20 proyectos confirmados. Títulos candidatos a verificar contra fuente oficial al momento de implementar (NO inventar fechas): Avengers: Doomsday, Avengers: Secret Wars, Spider-Man: Brand New Day, Vision Quest, Wonder Man, Daredevil: Born Again T2, y demás anuncios vigentes de Marvel Studios/Disney+. Cada fecha debe poder citarse a una fuente oficial.

### 3.4 Validación en build (garantiza la "única fuente de datos")

`src/lib/validate.ts` exporta `assertValidProjects(raw: unknown): Project[]`:

- Verifica campos requeridos, enums, unicidad de `id`, formato `YYYY-MM-DD` y fecha real (no `2026-02-30`).
- Se ejecuta en el frontmatter de `index.astro`. Si el JSON es inválido → **el build falla** con mensaje claro. Nunca se renderiza data rota.
- Convierte el JSON crudo (strings) al modelo de dominio `Project` (fecha ya parseada donde corresponde).

---

## 4. Contratos de tipos — `src/types/project.ts`

```ts
export type ProjectType = 'movie' | 'series' | 'special';

export interface Project {
  id: string;
  title: string;
  type: ProjectType;
  releaseDate: string;      // YYYY-MM-DD tal cual viene del JSON
  phase?: string;
  description?: string;
  poster?: string;
  trailerUrl?: string;
}

export interface ProjectView extends Project {
  releaseDateObj: Date;     // medianoche LOCAL parseada manualmente
  releaseLabel: string;     // ej. "18 de diciembre de 2026" (Intl, locale del visitante en cliente / es en build)
  isReleased: boolean;      // computado al momento del build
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
  phase: CountdownPhase;      // upcoming | today (0 < t < 24 h) | released
  targetTimestamp: number;    // epoch ms de la medianoche local del estreno
}
```

Nota: el build puede quedar stale si un proyecto se estrena con la página abierta. Decisión v1: cada card actualiza su **propio estado visual** en el tick (upcoming → today → released), pero **no se reordena** la página. El reordenamiento llega con el próximo rebuild/deploy. Documentado como tradeoff aceptado.

---

## 5. Arquitectura de componentes

| Componente | Responsabilidad | Props | JS cliente |
|---|---|---|---|
| `layouts/Layout.astro` | Shell HTML: `<head>`, meta/OG, lang `es`, import de `global.css`, slot | `title`, `description` | no |
| `components/Header.astro` | Hero: título "Marvel Countdown", subtítulo y contador de proyectos | `totalProjects: number` | no |
| `components/NextRelease.astro` | Destacado del próximo estreno: póster/placeholder, título, badge, fecha y `Countdown` grande | `project: ProjectView` | vía `Countdown` |
| `components/Countdown.astro` | Render de unidades Días/Horas/Min/Seg con `data-*` para el script | `releaseDate: string`, `size: 'lg' \| 'sm'` | sí (upgrade) |
| `components/TypeBadge.astro` | Badge `Película` / `Serie` / `Especial` con color por tipo | `type: ProjectType` | no |
| `components/ProjectCard.astro` | Card: título, badge, fecha formateada, `Countdown` compacto | `project: ProjectView` | vía `Countdown` |
| `components/ProjectList.astro` | Sección con encabezado y grilla responsive; soporta empty state | `title`, `projects: ProjectView[]`, `emptyText` | no |
| `components/FilterBar.astro` | Barra sticky de filtros por tipo (Todos/Películas/Series/Especiales/Videojuegos/Cómics) con contadores; filtra las cards de ambas listas y muestra empty state por sección | `counts: Record<'all' \| ProjectType, number>` | sí (vanilla, `aria-pressed`) |
| `components/Footer.astro` | Pie con disclaimer "proyecto fan, no afiliado a Marvel" y fuente de datos | — | no |
| `pages/index.astro` | ÚNICO que importa `projects.json`: valida → ordena → parte (próximo / próximos / estrenados) → compone | — | no |

Reglas:
- Flujo de datos unidireccional: `index.astro` → props. Los componentes son presentacionales puros.
- Solo `index.astro` importa el JSON (verificable con grep). Esto materializa "única fuente de datos".
- `Countdown.astro` es el único componente con comportamiento cliente; se renderiza N veces (hero + cards) pero el script se bundlea y ejecuta una sola vez (dedupe de Astro) y maneja todos los nodos con `querySelectorAll('[data-countdown]')`.

---

## 6. Lógica del countdown

### 6.1 Módulo puro — `src/lib/countdown.ts` (testeable, sin DOM)

```ts
export function parseReleaseDateLocal(isoDate: string): Date;          // "YYYY-MM-DD" → medianoche LOCAL (sin UTC shift)
export function calculateCountdown(target: Date, now: Date): CountdownSnapshot;
export function formatReleaseDate(date: Date, locale?: string): string; // Intl.DateTimeFormat
export function splitProjects(projects: Project[], now: Date): {
  next: ProjectView | null;      // el próximo por fecha
  upcoming: ProjectView[];       // resto de futuros, ascendente
  released: ProjectView[];       // pasados, descendente (más reciente primero)
};
```

Matemática de `calculateCountdown`:
- `ms = max(0, target - now)` → clamp en 0, nunca negativo.
- `days = floor(ms / 86_400_000)`, `hours = floor(ms % 86_400_000 / 3_600_000)`, `minutes`, `seconds` análogos.
- `phase`: `now < target` → `upcoming`; `now < target + 24 h` → `today`; si no → `released`.

### 6.2 Script cliente — `src/scripts/countdown-client.ts`

Comportamiento (sin escribir código aún):

1. Al cargar: `querySelectorAll('[data-countdown]')`; cada nodo expone `data-release-date="YYYY-MM-DD"` (prop pasada por el componente).
2. Un **único** `setInterval` de 1000 ms para TODOS los countdowns (no un interval por card).
3. En cada tick: recalcular desde `Date.now()` con `calculateCountdown()` (sin acumular decrementos → cero drift) y actualizar solo `textContent` de los spans de unidades, con padding a 2 dígitos.
4. Transiciones de estado: al pasar a `today` → render "¡Estrena hoy!"; al pasar a `released` → render "Estrenado" y el nodo deja de tickear. El estado se refleja en `data-phase` en el contenedor → Tailwind/CSS resuelve los estilos por atributo.
5. `document.visibilitychange` → al volver visible, tick inmediato (los browsers throttlean timers en tabs de fondo; el recálculo lo corrige al instante).
6. Anti-flash: el markup SSR renderiza los valores ocultos (`data-ready` ausente + CSS `visibility:hidden`); el script calcula y setea `data-ready` en el primer tick, antes de pintar valores. Sin "00:00:00" fantasma ni valores stale del build.
7. El script NO conoce el JSON: solo lee `data-*` del DOM. Cero acoplamiento con la fuente de datos.

### 6.3 Accesibilidad del countdown

- Cada unidad: número + label sr-only (`<span class="sr-only">días</span>`). Los dígitos que tickean llevan `aria-hidden="true"`.
- Resumen para lectores de pantalla: texto estático sr-only ("Faltan 123 días para X") con `aria-live="polite"` que se actualiza **solo cuando cambia el día** (no cada segundo → sin spam de announcements).
- `prefers-reduced-motion`: sin animaciones de pulso/transición en los segundos.
- La fecha formateada siempre visible como texto plano: si el usuario no tiene JS, la página sigue siendo informativa (degradación elegante).

### 6.4 Formato y locale

- Fechas vía `Intl.DateTimeFormat` (locale del visitante en cliente; `es` fijo en build). Cero librerías de fechas (dayjs/date-fns innecesarios).
- Copy de la UI en español.

---

## 7. Estructura de archivos (objetivo)

```
marvel-countdown/
├── PLAN.md
├── astro.config.mjs            # integración @tailwindcss/vite (vía astro add)
├── package.json                # scripts: dev, build, preview, check, test
├── tsconfig.json               # strict + astro check
├── public/
│   ├── favicon.svg
│   └── posters/                # pósters opcionales: /posters/<id>.webp (3:4)
├── src/
│   ├── data/
│   │   └── projects.json       # ÚNICA fuente de datos
│   ├── types/
│   │   └── project.ts          # contratos de §4
│   ├── lib/
│   │   ├── countdown.ts        # lógica pura de §6.1
│   │   └── validate.ts         # assertValidProjects (§3.4)
│   ├── scripts/
│   │   └── countdown-client.ts # comportamiento de §6.2
│   ├── styles/
│   │   └── global.css          # @import "tailwindcss" + tokens de tema
│   ├── layouts/
│   │   └── Layout.astro
│   ├── components/
│   │   ├── Header.astro
│   │   ├── NextRelease.astro
│   │   ├── Countdown.astro
│   │   ├── TypeBadge.astro
│   │   ├── ProjectCard.astro
│   │   ├── ProjectList.astro
│   │   └── Footer.astro
│   └── pages/
│       └── index.astro
└── tests/
    └── countdown.test.ts       # Vitest: lógica pura + parseo de fechas
```

Diseño visual: tema oscuro Marvel (negro/zinc + rojo `#EC1D24` como acento), una fuente display + system stack para texto. Sin imágenes externas obligatorias (posters opcionales, placeholder con gradiente). Responsive de 320 px a 1440+.

---

## 8. Fases de implementación

### Fase 0 — Scaffold
- [ ] Inicializar Astro en el directorio actual con template minimal + TS strict (`pnpm create astro@latest .`), **cuidando no pisar** `packageManager` y la dep existente en `package.json` (scaffold en temp y merge si hace falta — riesgo detectado: `package.json` ya existe).
- [ ] `pnpm astro add tailwind` (instala `@tailwindcss/vite`, crea `src/styles/global.css` con `@import "tailwindcss"`).
- [ ] Scripts en `package.json`: `dev`, `build`, `preview`, `check` (`astro check`), `test` (Vitest).
- [ ] Verificación: `pnpm dev` levanta la página vacía; `pnpm build` pasa.

### Fase 1 — Datos, tipos y validación
- [ ] `src/data/projects.json` con 6–20 proyectos confirmados, fechas verificadas contra fuente oficial.
- [ ] `src/types/project.ts` (contratos de §4).
- [ ] `src/lib/validate.ts` + llamada en `index.astro` (build falla con data inválida).

### Fase 2 — Lógica pura + tests
- [ ] `src/lib/countdown.ts` (§6.1).
- [ ] `tests/countdown.test.ts`: casos → fecha futura, hoy, ya estrenado, clamp a cero, parseo local de `YYYY-MM-DD` (regresión del gotcha UTC), split/orden de listas, padding. Fake timers donde aplique.
- [ ] `pnpm test` verde.

### Fase 3 — Componentes estáticos (sin JS de countdown)
- [ ] `Layout`, `Header`, `TypeBadge`, `ProjectCard`, `ProjectList`, `NextRelease`, `Footer` con Tailwind y tema oscuro.
- [ ] `index.astro` ensambla todo: próximo estreno + próximos + estrenados (ordenados server-side).
- [ ] Empty states: sin próximos estrenos / sin estrenados.
- [ ] Verificación visual responsive (320/768/1280).

### Fase 4 — Countdown cliente
- [ ] `Countdown.astro` con `data-*` y markup accesible (§6.3).
- [ ] `src/scripts/countdown-client.ts` (§6.2): interval único, recálculo sin drift, visibilitychange, anti-flash `data-ready`, transición de fases.
- [ ] Verificación manual: countdown correcto vs reloj real; cambiar `releaseDate` de prueba a hoy/ayer y validar estados `today`/`released`.

### Fase 5 — A11y y pulido
- [ ] sr-only labels por unidad + resumen `aria-live` que actualiza solo al cambiar el día.
- [ ] `prefers-reduced-motion` respetado.
- [ ] Contraste AA, foco visible, `lang="es"`, meta/OG, favicon.
- [ ] Revisión de degradación sin JS (fechas legibles).

### Fase 6 — QA final
- [ ] `pnpm check` (0 errores TS) + `pnpm build` + `pnpm test`.
- [ ] Grep: `projects.json` importado SOLO en `index.astro` (invariante de fuente única).
- [ ] Revisión de bundle: JS cliente ≈ solo el script del countdown.
- [ ] Checklist Lighthouse (Performance/Best Practices/A11y ≥ 95 en local).

> **Estado de implementación (v1)**: Fases 0–6 completas. Desvío de alcance: se incorporaron filtros por tipo (ver §5, `FilterBar.astro`).
>
> **Verificación (2026-12-15)**: 37 tests unitarios en verde bajo 6 zonas horarias (UTC-11 a UTC+14). QA en navegador real (Edge headless, `pnpm qa` con `QA_BASE_URL` contra build de producción): 28/28 checks — sin overflow horizontal en 375/768/1440 px, sin errores de consola, countdown exacto en 3 timezones de browser con ticking, filtros correctos y precisiones month/year/tba renderizando. Soporte de precisión agregado al esquema (`datePrecision`).
>
> **Lighthouse (prod build, mobile, 2026-12-15)**: Performance **100**, Accessibility **100**, Best Practices **100**, SEO **100** (TBT 90 ms, LCP 1.1 s, CLS 0.016). Correcciones aplicadas para llegar ahí:
> - Contraste AA: token `--color-marvel-bg: #d3151c` (~5.4:1 con blanco) para fondos sólidos rojos (`#ec1d24` daba 4.4:1); eliminado `opacity-70` del contador de filtros y `opacity-80` de cards estrenadas (diluían el texto).
> - Fuentes self-hosted vía `@fontsource/anton` + `@fontsource/inter` (latin subsets) — se eliminó Google Fonts (CSS render-blocking).
> - Costo de renderizado: blur apilado de 2 barras sticky → 1 (FilterBar sólida), watermark del hero oculto en mobile, text-shadow del h1 reducido, noise `feTurbulence` eliminado de las cards. TBT: 2.29 s → 90 ms.
>
> **Deploy (2026-12-17)**: Publicado en Vercel → **https://marvel-countdown-pearl.vercel.app** (repo GitHub `AngelSoriano89/marvel-countdown`, auto-deploy en push a `main`, zero-config: Astro + pnpm + `dist/`). QA contra producción: 38/38 PASS. Lighthouse prod (mobile): **100/100/100/100** — LCP 1.0 s, TBT 50 ms, CLS 0, `bf-cache` OK. `.gitattributes` (`* text=auto eol=lf`) agregado para line endings determinísticos. Fix de contadores de filtros: los badges de la FilterBar y el "N títulos" de cada sección ahora reflejan exactamente las cards visibles (antes contaban el hero y no se actualizaban al filtrar).
>
> **Ampliación de datos (2026-12-17)**: catálogo expandido a 25 proyectos con dos tipos nuevos: `game` (Marvel's Iron Man, Marvel 1943: Rise of Hydra, Marvel's Blade) y `comic` (Hope Assembles, Incursions, lanzamientos destacados 2027). Actualizaciones: The X-Men → 2028-05-05, Armor Wars renotada, nuevas series (Your Friendly Neighborhood Spider-Man T2, Daredevil: Born Again T3, X-Men '97 T3, Marvel Zombies T2), películas (Spider-Verse 3, Ghost Rider, Black Panther 3) y Shang-Chi 2 (tba). Copy de UI actualizado a "lanzamientos" (no solo estrenos).
>
> **Corrección (2026-12-17)**: VisionQuest ya está estrenada — **14 de octubre de 2026 en Disney+** (fuente: Marvel.com / Disney+; final de temporada 11 de noviembre). Movida del horizonte futuro al archivo de estrenados; título oficial "VisionQuest".

---

## 9. Criterios de aceptación (DoD)

1. `pnpm build` compila sin errores ni warnings de TypeScript.
2. Agregar/editar/quitar un proyecto requiere tocar **únicamente** `src/data/projects.json` (rebuild) y la UI refleja el cambio sin tocar componentes.
3. Data inválida (fecha mal formada, id duplicado, type desconocido) **rompe el build** con mensaje accionable.
4. El countdown es exacto (±1 s) contra el reloj del sistema, no driftea con la página abierta y se resincroniza al volver de una tab en background.
5. Los tres estados (`upcoming` / `today` / `released`) se muestran correctamente, incluyendo cruce de medianoche con la página abierta.
6. Sin JS: título, fecha y estado estático legibles (degradación elegante); con JS: anti-flash sin valores stale.
7. Navegación solo por teclado sin trampas; contraste AA; resumen del countdown accesible sin anuncios por segundo.
8. Responsive correcto en 320, 768, 1024 y 1440 px.
9. `pnpm test` verde con la lógica pura cubierta (incluye el caso de parseo de fecha local).

---

## 10. Fuera de alcance (v1)

- Proyectos anunciados sin fecha exacta: **soportados** con `datePrecision` `month`/`year`/`tba` (ver §3.2). No llevan countdown con ticking; muestran ventana y estado aproximado.
- Búsqueda por texto, filtro por fase, ordenamientos alternativos y detalle por proyecto (página individual). Los filtros **por tipo** sí están en v1 (Todos / Películas / Series / Especiales).
- Sincronización de reloj con servidor (se confía en el reloj del cliente).
- i18n (UI solo en español; fechas con locale del visitante vía Intl).
- Posters/imágenes oficiales (por copyright: placeholders con gradiente; campo `poster` listo para uso futuro).
- Auto-actualización sin rebuild (la data es build-time por diseño).
- Backend, CMS, analytics.
