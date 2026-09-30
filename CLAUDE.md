# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Read the global CLAUDE.md first

Before starting any work here, read the user's global instructions at
`~/.claude/CLAUDE.md`. They cover branching, commit and PR format, language,
testing and documentation rules that apply to this repository too. This file
only adds what is specific to this codebase; where the two overlap, this file
wins.

## Commands

```bash
npm run dev          # Vite dev server (http://localhost:5173)
npm run build        # tsc -b && vite build
npm run lint         # ESLint flat config
npm run test         # vitest run
npm run type-check   # tsc -b --force (tsc --noEmit checks nothing here)
npm run preview      # Preview built dist/
```

CI (`.github/workflows/ci.yml`) runs `format:check`, `lint`, `test` and `build`,
plus a build-only Docker check and a gitleaks secret scan, on every pull
request. Run the four scripts locally before pushing. Since `ci.yml`'s `ci`
job calls `lumina-w/agents`' `shared-ci-vite-react.yml`, its checks report as
`ci / Lint, build & test` and `ci / Docker build (frontend)`, plus a new
`ci / gate` (green only when both of the above are); branch protection's
required checks list must use these names, not the bare ones from before
this moved to `agents`. `cd-staging.yml` re-runs the same four scripts as a
gate (`lint-build-test`), then its inline `docker-publish` job builds the
image, scans it with Trivy (fails on any fixable CRITICAL) and only then pushes
it to GHCR tagged `stg-<full commit sha>`, on every push to `stg`, and
dispatches `front-image-updated` to `terracore-back`. `cd-production.yml` does
the same through `lumina-w/agents`' `shared-cd-docker-publish.yml`, tagged
`main-<full commit sha>`, on every push to `main`. Each image gets exactly one
tag, no floating `staging`/`latest`/short-sha tags. `cd-staging.yml`'s
`docker-publish` job runs in the `staging` GitHub Environment, so its `VITE_*`
build-args and `TERRACORE_BACK_DISPATCH_TOKEN` resolve through that
environment's own secrets. That is why it stays inline: a job that calls a
reusable workflow with `uses:` cannot set `environment:` (GitHub rejects the
whole workflow file, and every push then shows a failed run with no jobs, named
after the file path), and the `secrets:` mapping of such a caller would resolve
the repo-level `VITE_*` values instead of the staging ones. Don't migrate it to
the reusable workflow until that workflow reads the staging secrets itself.
`cd-production.yml`'s `docker-publish` job does **not** set `environment:
production` (neither on the caller job nor the `with: environment` input): the
`production` Environment has a protection rule that rejects the job outright
(fails in 0s, no runner assigned), unlike `staging`, which works fine pinned.
Its secrets already come from the repo-level ones regardless of any
environment pin, so the pin only cost an outage. Don't re-add it without first
fixing or confirming that rule in Settings → Environments → production.

## CI runner: ephemeral `[self-hosted, build, lumina-w]`

CI and automation jobs run on ephemeral JIT runners of the `lumina-w` org on the build VPS
(VPS A). One listener (`gha-listener-lumina-w.service`, system user `gha-runner`, rootless
Docker) registers a single-use runner per job inside a `--rm` container with no volumes, no
host Docker socket, `cap-drop ALL` and `no-new-privileges`. One job at a time: jobs from every
repo in the org share one queue. The shared workflows in `lumina-w/agents` get the runner
through their `runner-label: '["self-hosted", "build", "lumina-w"]'` input.

| Moved to `[self-hosted, build, lumina-w]` | Still on `ubuntu-latest` | Why |
|---|---|---|
| `ci.yml` → `lint-build-test`, `gitleaks`; `cd-*.yml` → `lint-build-test`; `security.yml`; `codeql.yml`; `pr-title.yml`, `validate-pr-base.yml`; `commit-lint.yml`; `promote-dev-to-stg.yml`; `automerge-dev.yml`, `delete-merged-branches.yml`, `claude.yml` | `ci.yml` → `docker-build`; `cd-*.yml` → `docker-publish` | Image build: pending the kaniko design (builds without a Docker daemon) |

A job can only move to the ephemeral runner if it needs no Docker daemon (`services:`,
`container:`, actions that `docker run`, image builds) and no `sudo`/`apt-get`.

## Git

<!-- shared-git-flow:start -->

### Shared git flow

@.claude/shared-git-flow.md

<!-- shared-git-flow:end -->

There is no database in this repo (pure SPA client); all data lives behind
the Django API in `terracore-back`, except the offline cache in IndexedDB via
Dexie, which is client-local and has no migrations of its own.

## Security

- Never commit secrets. `.env.example` documents required vars
  (`VITE_API_URL`, `VITE_GOOGLE_OAUTH_CLIENT_ID`, `VITE_WOMPI_PUBLIC_KEY`,
  `VITE_WOMPI_BASE_URL`); real values stay in `.env` (gitignored) or CI/deploy
  secrets.
- CI runs a gitleaks scan on every PR (`.github/workflows/ci.yml`); do not
  bypass or weaken it.
- Auth tokens (`tc_access`, `tc_refresh`) live in `localStorage` — do not log
  them or send them anywhere but the `Authorization` header via
  `getAuthHeader()`.
- Wompi keys: only `pub_test_*`/sandbox keys belong in local `.env`; never
  paste production (`pub_prod_*`) keys into the repo or commit history.

## Working here

**Allowed without asking:** `npm run dev|build|lint|test|type-check|preview|format:check`, `git status|diff|log|fetch|branch -vv`, `gh pr view|checks`, reading files.

**Never do:** push directly to `main`, `dev` or `stg`, or merge anything into
`stg` or `main` yourself (the merge into `dev` is `automerge-dev.yml`'s job,
not Claude's); commit `.env` or real secrets/keys; run destructive git commands
(`reset --hard`, `push --force` to a shared branch) without explicit
confirmation; deploy or trigger the GHCR image build/push manually.

**Done criteria:** `npm run format:check`, `npm run lint`, `npm run test` and
`npm run build` all pass locally (matches CI's `lint-build-test` job); no new
TypeScript errors from `npm run type-check`.

## Architecture

**Stack:** React 19 + TypeScript + Vite + Tailwind v4 + React Router v7, Dexie (IndexedDB) for offline-first data, Vitest + Testing Library for tests.

**API proxy:** Dev `/api` → `http://127.0.0.1:8000` (configured in `vite.config.ts`). Prod uses `VITE_API_URL` env var.

### Folder structure

```
src/
├── components/    # Shared/reusable UI (ui/, layout/, molecules/, shared/, plus a few feature-specific dirs)
├── features/      # One dir per feature module (animales/, cultivos/, finance/, ...) — see Feature Module Pattern
├── hooks/         # use<Feature>.ts state/CRUD hooks
├── context/       # React context providers (e.g. FacilityProvider)
├── lib/           # Cross-cutting helpers (operation.ts, cn/clsx, etc.)
├── services/      # Cross-feature services (auth.ts)
├── pages/         # Top-level pages not tied to a feature module
└── test/          # Test setup/utilities
docs/              # Design/reference docs (components-spec.md, molecules-spec.md, organisms-spec.md)
public/            # Static assets
scripts/           # Repo scripts
```

Backend lives in the sibling `terracore-back` repo; this is a pure SPA client, no server code or DB access here.

### Routing & Auth

`App.tsx` holds all routes. Five guards:
- `ProtectedRoute` (`components/layout/ProtectedRoute.tsx`): the session gate. No `token` from `useAuth()`
  redirects to `/ingresar`, `authReady=false` waits behind the loader, and `mustChangePassword` redirects to
  `/cambiar-clave`. `PlanRoute` and `OperationRoute` render it themselves, so they never decide before the
  session is known and a temporary password cannot be skipped by typing the url
- `PublicRoute`: redirects to `/panel` if already authenticated
- `PlanRoute`: the tenant's plan (`tools`, `finance`, `facilities`); sends to `/panel` with `PLAN_BLOCKED_MSG`
- `OperationRoute`: what the tenant produces (`animals`, `crops`, `healthAnimals`); sends to `/panel` with
  `OPERATION_BLOCKED_MSG`
- `AdminRoute`: the role, only `/usuarios` today. It checks the role and nothing else, so wrap it in
  `ProtectedRoute`. Add it to a route only after checking that the backend refuses the other roles: the sidebar
  hides Sedes, Finanzas and Suscripción from a non-admin, but the backend lets every role read them and their pages
  hide the write actions themselves

Outside the router, `TenantInactiveScreen` (mounted once in `App.tsx`, after the routes) covers the whole app when a
request is answered `403 tenant_inactive`; see "Cuenta inactiva" in `docs/API_INTEGRATION.md`. Components sign out
with `logout()` from `useAuth()`, which already calls `logoutUser()`; calling both ran the sign-out twice.

All protected routes render inside `AppLayout` (sidebar + header).

Auth tokens stored in localStorage as `tc_access` and `tc_refresh`. `getAuthHeader()` from `src/services/auth.ts` returns the `Authorization: Bearer` header — use it in every fetch call.

### URL paths are always in Spanish

Every path the user can see in the address bar is written in Spanish, even when
the backend names the same resource in English. The app is Spanish-facing, so a
mix of languages in the URL is a user-visible inconsistency: use `/finanzas`,
never `/finance`.

This rule covers the route strings in `App.tsx` and everything that points at
them: `Link`/`NavLink` targets, `Navigate` redirects, `navigate()` calls and the
entries in `SidebarNav.tsx`.

**Name the route after what the screen is called, not after the backend segment.**
The two are often different, and the screen wins because that is the word the user
just clicked. `billing` serves a page titled "Suscripción" whose sidebar entry also
reads "Suscripción", so the route is `/suscripcion`: translating the segment
literally gives `/facturacion`, which names one of its three sections and matches
nothing on screen. Read the `<h1>` and the `SidebarNav` label before deciding.

Two things it deliberately does not cover:

- **API endpoints.** `/api/v1/health/vaccines/` keeps the backend's English
  naming. Those URLs belong to Django and never show up in the address bar;
  translating them breaks the request.
- **Code identifiers.** Components, files, hooks, types and variables stay in
  English (`useFacilities`, `FinancePage`, `facilitiesService.ts`). Only the
  route string is Spanish, so the `fromBackend()`/`toBackend()` boundary is
  unchanged.

**`/reset-password` is the one exception, and it is not debt.** The backend builds
that link in the password recovery email (`accounts/services.py`, from
`settings.FRONTEND_URL`), so renaming it here alone turns every recovery email
already sent into a 404. Changing it means shipping both repos together, and the
gain does not pay for the coordination. Leave it.

Every other route is in Spanish. If you are adding one, it goes in Spanish too:
there is no list of pending renames left to grow.

### Feature Module Pattern

Each feature lives in `src/features/<name>/`:
```
animales/
├── animales-page.tsx    # Page component
├── animalesService.ts   # Fetch functions (getAnimales, createAnimal, etc.)
└── types.ts             # Animal, BackendAnimal interfaces
```

Services use direct `fetch` (no Axios). Include `fromBackend()` / `toBackend()` mappers when the Django API field names differ from the ones the UI uses; skip them when the API already speaks the same shape (see `facilities/`).

State/CRUD logic lives in `src/hooks/use<Feature>.ts`, not in the page component. Hook exposes `{ data, loading, error, create, update, remove }`.

### Adding a Feature

1. Create `src/features/<name>/` with page, service, types
2. Add `src/hooks/use<Name>.ts` for state + CRUD
3. Add route in `App.tsx` wrapped in `ProtectedRoute`, with a Spanish path
4. Add nav link in `src/components/layout/SidebarNav.tsx`

### Two independent gating axes

A module can be off for two unrelated reasons, and they need different answers
on screen, because only one of them is fixed by paying more.

**Plan** is what the tenant bought. `useModuleAccess` reads it from
`status.plan` and `PlanRoute` guards the routes, sending the user to `/panel`
with `PLAN_BLOCKED_MSG` ("Mejora a Profesional"). Herramientas and the export
button live on this axis, and so do the Finanzas tabs, which resolve theirs
from `summary.plan_level` in `tabs.ts`. Sedes does not: the backend sells every
plan at least one facility, so `useModuleAccess.facilities` is always `true`
and `/sedes` carries no `PlanRoute`. What the plan still decides is how many:
`FACILITY_LIMIT` in `lib/plan.ts` (1 / 5 / no cap) disables "Nueva sede" once
the tenant is at its count, the same rule `FACILITY_LIMITS` enforces on the
backend.

**Operation type** is what the tenant produces: `ganadera`, `agricola` or
`mixta`, stored on `Tenant.operation_type` and served on `/billing/status/`.
`showsAnimals()` and `showsCrops()` in `src/lib/operation.ts` turn it into
access, and `OperationRoute` guards those routes with `OPERATION_BLOCKED_MSG`,
which points at Suscripción rather than at an upgrade. No plan unlocks these:
telling an agrícola tenant to buy Enterprise to see Animales would be selling
them something that changes nothing.

Animales, Salud Animal and Cultivos live on this second axis. **Salud Animal
follows Animales**, not a flag of its own: a vaccine record hangs off an animal,
so an agrícola tenant would get a screen that can never hold a row.

`mixta` is the backend default, so a tenant nobody has classified keeps seeing
everything, which is what every tenant saw before this axis existed. Both
helpers also answer `true` while the status is still loading, so a slow request
does not blank half the menu and then bring it back.

The one trap: `useModuleAccess` is **duplicated** in `AppLayout.tsx`, which
feeds the sidebar from `useBilling` instead of `useTenantStatus`. Change one and
you must change the other, or the menu and the routes disagree.

### Cultivos is not offline-first

Every other inventory module writes to Dexie and syncs through the outbox.
Cultivos does not, and it is not an oversight: the backend sync (`backend/sync/`)
does not carry the model, so a local `crops` table would be filled by nothing
and drained into nothing. It reads straight from `/api/v1/crops/` with
`withFacility()`, the way `facilities/` and `finance/` do.

If crops ever join the synced models on the backend, that is the moment to move
it, not before.

### Styling

Tailwind v4 via `@tailwindcss/vite` plugin — no separate `tailwind.config.js`. Use `clsx`/`cn` (from `src/lib/`) for conditional classes. Icons via `lucide-react`.

### Active facility

`FacilityProvider` (mounted in `App.tsx`) holds the facility picked in the header.
`useActiveFacility()` returns `{ facilityId, activeFacility, facilities }`, where
`facilityId === null` means consolidated, every facility.

Any view that shows data the backend can scope must pass it through:

```ts
fetchWithAuth(withFacility('/api/v1/dashboard/', facilityId))
```

and re-fetch when `facilityId` changes. `withFacility` (in `facilitiesService.ts`)
leaves the url untouched when nothing is selected, which is exactly what asks the API
for the consolidated view.

Two rules that keep the numbers honest:

- **Scope every source of a screen, or none.** A page that mixes a scoped endpoint
  with an unscoped list shows contradictory totals side by side.
- **Say which scope is on screen** with `<ScopeBadge>`. The same layout showing two
  different things with no label is how a facility total gets read as the company's.

Endpoints that accept `?facility=`: `/dashboard/`, `/animals/`, `/crops/`,
`/production/`, `/inventory/supplies/`, `/inventory/supplies/stats/`,
`/inventory/tools/`, `/inventory/movements/` (through the supply's facility),
`/health/vaccines/`, `/finance/summary/`, `/finance/batch-costs/`,
`/finance/purchases/` and `/finance/losses/`. Two do not:
`/finance/statements/` answers 400, since the persisted history is written
company-wide, and `/finance/suppliers/` ignores the param instead of rejecting it,
so a client with a global facility picker can still load the catalogue.

Cultivos does use `withFacility`, unlike the other inventory modules, for the
reason above: it is the only one that is not offline-first.

**The offline-first lists do not use `withFacility`.** Animales, Insumos,
Herramientas and Producción render from Dexie (`useLiveQuery`), not from a list
request, so there is no url to append to: their hooks cut the rows with
`scopedToFacility(rows, facilityId)`, which reproduces the backend rule that a
record with no facility only counts in the consolidated view. Scoping the sync
pull instead would be wrong, since it would evict the other facilities' rows from
the local database and break them offline.

Those hooks also stamp `facility` on create while a facility is active. Without
it a new record lands unassigned and vanishes from the list it was created in.

Salud Animal is the exception to the shape, not to the rule: a vaccine record has
no `facility` column, so `useSaludAnimal` resolves the animals of the facility in
Dexie and keeps the records pointing at them. That mirrors `animal__facility` on
the backend, where the animal is the single source of truth for the location.

**Finanzas is scoped per tab, because the backend is.** `resumen`,
`rentabilidad`, `compras` and `perdidas` reach endpoints that honour
`?facility=`; `FINANCE_TABS` records which ones with `facilityScoped`, and
`FinancePage` reads it to decide whether the `<ScopeBadge>` shows the facility or
"Todas las sedes", printing a notice on the tabs that are always consolidated.

`historico` and `proveedores` stay consolidated, and for different reasons. The
statements endpoint rejects the param outright. The supplier one ignores it by
design: a supplier is contracted company-wide and bought from at any facility, so
`Supplier` has no facility column at all. The facility of a purchase lives on the
purchase.

`usePurchases` and `useLosses` stamp `facility` on create when one is active,
same as the offline hooks, and honour the value if the caller already set one.
Both serializers accept the field and validate that the facility belongs to the
tenant.
