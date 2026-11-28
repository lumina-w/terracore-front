# Design rules

The rules every screen of the app follows. Read this before writing any UI.

## Shared components only

Every piece of UI is a shared component, never a custom design.

- Before writing markup in a module or page, use the component in `src/components/ui/`,
  `src/components/molecules/` or `src/components/shared/`.
- If none fits, extend the shared one with an optional prop that leaves its other callers untouched.
- Not allowed in a module or page: local `function X()` components, styled raw
  `<button>/<a>/<label>/<h1-3>/<p>/<span>`, class-string constants and arbitrary `[px]` values.
- Never move content into another slot to dodge a component or one of its bugs: fix the component.
  A breakdown of a figure is a `KpiDistribution` or a `KpiRowList`, not a sentence in `sub`.
- Each component keeps its own states, with data and without data: `KpiEmpty`, `EmptyState`,
  `subEmpty`.

## Cards

- Every card (`KpiCard`, `KpiCardSkeleton`, `SectionCard`) is as tall as its own content and never
  stretches to a taller neighbour in its row; an empty card keeps a minimum height (`min-h-36` for a
  KPI card, `min-h-64` for a section card) so its empty state still reads as a card. The base does
  it: never force a height from the page.
- A section card takes a tone only when its content asks for it: `warning` (yellow) while something
  is near its limit (Stock bajo with 1 or more supplies), `info` (blue) for a card that only informs.

## Table cells

- A name, a plain text cell and a column title take at most two lines (`TwoLines`,
  `components/shared/two-lines.tsx`), and the column is as wide as the longer one. The ID column is as wide as its
  content (`IdCell`).
- Money is `MoneyCell`: bold, in one colour per meaning (`income`, `expense`, or `signed` for a result that can be
  positive or negative; `--color-money-*`).
- Only status columns (Condición, Estado, Estado de salud, Movimiento) and the event type of the Salud animal
  history carry a chip. Every other column is plain text: no chip, no coloured text (`DateCell` and `QtyCell` have
  no tone).

## Type chips

A chip of a type always carries the icon and colours of that type, never a generic icon or colour.

| Records | Builder (`molecules/type-items.tsx`) | Glyphs and colours |
|---|---|---|
| Animals | `animalTypeItem` | `ui/animal-icons.ts`, `--color-animal-*` |
| Crops | `cropTypeItem` | `ui/crop-icons.ts`, `--color-crop-*` |
| Supplies | `supplyTypeItem` | `ui/supply-icons.ts`, `--color-supply-*` |
| Production | `productionTypeItem` | `ui/production-icons.ts`, on the animal and crop tokens |
| Tools | `ToolTypeIcon` (`ui/tool-type-icon.tsx`) | family picked from the name (`resolveToolGlyph`), `--color-tool-*` |

Animals show the icon of their type, never initials: `ui/animal-type-icon.tsx` (`AnimalTypeIcon`).

## KPI cards

The one summary card of the app is `molecules/kpi-card.tsx`, in a row of `molecules/summary-cards.tsx`.

- **Row:** `SummaryCards` with its "Colapsar resumen" / "Ver resumen" toggle. Folded, the cards of a
  row share one height and show only the figure and its line; open, each card is as tall as its own
  detail.
- **Line under the figure (`sub`):** `unit · detail`, for example `activos · 12 hembras, 8 machos` or
  `este mes · margen 18%`. Without records behind it, the empty text with `subEmpty` (`kpiSub` in
  `features/dashboard/kpiSub.ts` picks one or the other).
- **Detail:** a `KpiDistribution` (bar and chips, a breakdown on hover, linked hover between both) or a
  `KpiRowList` (up to 3 rows, then "y N más"), with its empty state and a `note` saying what the card
  counts.
- **Colour has one meaning:** red needs attention and only when there is something (a count above 0, a
  month at a loss); green is the main result with a profit. Everything else is white. On a white card a
  rise or a fall colours the figure (`valueTone`), not the card.
- **On a tinted card** the chips and the empty bar turn white so they stand out; the base does it.
- **Bars:** every part of a bar has its own colour. A part with no colour, or with one already taken
  in the same bar, gets a spare one; `KpiDistribution` does it. Chips go up to 10 (`max`), and the
  rest fold into one "y N más" chip that lists them on hover.

## Copy

- No em-dash (U+2014) anywhere in the app: not in UI copy, titles, placeholders or comments. An empty
  cell shows `-`; a sentence uses a comma, colon, period or parentheses. `src/test/noEmDash.test.ts`
  fails on any source file that has one.

## Styling

- Tailwind v4 through the `@tailwindcss/vite` plugin, with no `tailwind.config.js`; the tokens live in
  `src/index.css`.
- Class names are literal strings (Tailwind cannot see a class built in a template); a per-type colour
  goes in a map of full class names.
- `cn()` from `src/lib/utils.ts` for conditional classes. No CSS-in-JS and no CSS modules.
- Icons through `lucide-react` (`ui/icon.tsx`).
