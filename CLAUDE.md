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

| Moved to `[self-hosted, build, lumina-w]`                                                                                                                                                                                                                    | Still on `ubuntu-latest`                                 | Why                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- | ----------------------------------------------------------------------- |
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
- The access token (`tc_access`) lives in `localStorage`: do not log it or send
  it anywhere but the `Authorization` header via `getAuthHeader()`. The refresh
  token is an HttpOnly cookie this code never reads; `tc_refresh` only holds the
  marker `cookie` (`COOKIE_SESSION`, `services/auth.ts`).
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

**API proxy:** Dev `/api` and `/media` → `http://127.0.0.1:8000` (configured in `vite.config.ts`). Prod uses `VITE_API_URL` env var.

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
docs/              # API_INTEGRATION, ARCHITECTURE, CONTRIBUTING, DEPLOYMENT, DESIGN, roadmap-2026-10-19, SETUP, TESTING
                   # (the design specs components-spec.md, molecules-spec.md and organisms-spec.md sit at the repo root)
public/            # Static assets
scripts/           # Repo scripts
```

Backend lives in the sibling `terracore-back` repo; this is a pure SPA client, no server code or DB access here.

### Routing & Auth

`App.tsx` holds all routes. Five guards:

- `ProtectedRoute` (`components/layout/ProtectedRoute.tsx`): the session gate. No `token` from `useAuth()`
  redirects to `/ingresar`, `authReady=false` waits behind the loader, and `mustChangePassword` redirects to
  `/cambiar-clave`. `PlanRoute` and `OperationRoute` render it themselves, so they never decide before the
  session is known and a temporary password cannot be skipped by typing the url. After the password it sends
  an account with no acceptance of the Términos stored (`termsRequired`) to `/aceptar-terminos` (see "Auth requests")
- `PublicRoute`: redirects to `/panel` if already authenticated
- `PlanRoute`: the tenant's plan (`tools`, `finance`, `facilities`); sends to `/panel` with `PLAN_BLOCKED_MSG`, or with
  `locked` (Herramientas) renders `LockedFeature` in place, and the menu keeps the item with a lock
- `OperationRoute`: what the tenant produces (`animals`, `crops`, `healthAnimals`); sends to `/panel` with
  `OPERATION_BLOCKED_MSG`
- `AdminRoute`: the role, only `/usuarios` today. It checks the role and nothing else, so wrap it in
  `ProtectedRoute`. Add it to a route only after checking that the backend refuses the other roles: the menu
  hides Sedes, Finanzas and Suscripción from a non-admin, but the backend lets every role read them and their pages
  hide the write actions themselves. The card and the payment history are the exception: the backend answers 403 to
  a non-admin on `billing/payment-method/` and `billing/payments/` and sends them `/billing/status/` without the
  card, so `BillingPage` does not draw those two sections for them and `warmApiCache` only asks for the payments
  when the user is an admin

Outside the router, `TenantInactiveScreen` (mounted once in `App.tsx`, after the routes) covers the whole app when a
request is answered `403 tenant_inactive`; see "Cuenta inactiva" in `docs/API_INTEGRATION.md`. Components sign out
with `logout()` from `useAuth()`, which already calls `logoutUser()`; calling both ran the sign-out twice.

`AppLayout` also draws two full-screen blocks for an admin (the expired-trial one and `BlockedScreen` for a
cancelled or inactive account). Both step aside on `/suscripcion`, the one place the card can be updated.

`useTrialGuard()` (`hooks/useTrialGuard.ts`) is what the billing state lets the user do on a screen, and every
page asks it before a write. Its three answers are separate on purpose:

- `isBlocked`: no plan behind the account (a trial that ended, or a cancelled subscription). `TrialBlockModal`,
  "Plan requerido".
- `isReadOnly`: a plan whose last charge failed (`past_due`). `PastDueModal`, "Acceso de solo lectura", which sends
  to the card. The two are never true together: every page asks `isBlocked` first, so while `past_due` was also
  part of it this modal could never open.
- `isExportBlocked`: only a trial that ended. An overdue or cancelled account keeps the export flow on the backend
  (`TrialExpiredMiddleware` lets `exports/request|approve|reject|consume` through for `past_due` and `cancelled`),
  so "Exportar CSV" asks this one and never the write guard. Whether the plan sells export and whether the role may
  ask stay with `csvExport` of `useModuleAccess` and `canExport` of `useRole`. One limit stays: for an admin of a
  cancelled account `BlockedScreen` still covers every screen but `/suscripcion`, so there the export button is only
  reachable by the other roles. Whether that block steps aside is a product decision still open.

All protected routes render inside `AppLayout` (header + menu). Each screen size has its own menu,
split at Tailwind `lg` (1024px), and only one of them is rendered at a time:

- From `lg` up: `SidebarNav`, the side panel (collapsible to icons, choice kept in
  `tc_sidebar_expanded`), with the profile and a "Cerrar sesión" button in its footer.
- Below `lg`: `MobileNav`, the bottom bar (three tabs plus "Más") and its "Más" sheet with the rest of
  the modules, the profile and "Cerrar sesión". The sheet stays mounted (hidden) so the guided tour can
  point inside it.

Both offer the same items and actions: same source (`navigation.ts`, `getVisibleNavGroups`), same
gating by role, plan and operation type, same profile and sign out (`useNavSession.ts` holds the
shared profile request and the sign-out confirmation). Only the layout differs, and
`test/navParity.test.tsx` fails if they drift. Change an item or action in one and you change the
other. `<main>` gets the `tc-main-pad` class (`index.css`): a bottom padding that clears the bar plus
`env(safe-area-inset-bottom)` below `lg`, none from `lg` up (Tailwind drops the `+` of a calc()
arbitrary value, so it is a CSS class). The guided tour picks its steps by the same breakpoint
(`isDesktopViewport()` in `tourService.ts`): the sidebar on desktop, the bar and the "Más" sheet on
mobile, covering the same modules and "Cerrar sesión".

`computeModuleAccess()` (`useModuleAccess.ts`) is the one place that turns the tenant status into
module access: `useModuleAccess` (routes) and `AppLayout` (menu) both call it. While the plan is
unknown it keeps Herramientas and CSV export closed (`planKnown: false`, and `PlanRoute` does not
redirect on that guess). The last status is saved in localStorage (`lib/statusCache.ts`, per
`<tenant>:<user>`, cleared on logout), so a cold start offline still knows the plan.

The access token is stored in localStorage as `tc_access`; the refresh token is the HttpOnly cookie `tc_refresh`, renewed and revoked with the `X-TerraCore-Auth: 1` header (`services/auth.ts`). `getAuthHeader()` from `src/services/auth.ts` returns the `Authorization: Bearer` header: use it in every fetch call.

### URL paths are always in Spanish

Every path the user can see in the address bar is written in Spanish, even when
the backend names the same resource in English. The app is Spanish-facing, so a
mix of languages in the URL is a user-visible inconsistency: use `/finanzas`,
never `/finance`.

This rule covers the route strings in `App.tsx` and everything that points at
them: `Link`/`NavLink` targets, `Navigate` redirects, `navigate()` calls and the
entries in `navigation.ts`.

**Name the route after what the screen is called, not after the backend segment.**
The two are often different, and the screen wins because that is the word the user
just clicked. `billing` serves a page titled "Suscripción" whose menu entry also
reads "Suscripción", so the route is `/suscripcion`: translating the segment
literally gives `/facturacion`, which names one of its three sections and matches
nothing on screen. Read the `<h1>` and the menu label in `navigation.ts` before deciding.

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
3. Add route in `App.tsx` inside the `AuthenticatedShell` group (it wraps `AppLayout` and `ProtectedRoute`), with a Spanish path
4. Add nav link in `src/components/layout/navigation.ts` (it shows in both menus: the sidebar and the bottom menu) and add its tour step in `tourService.ts`

**Suggested codes.** The read-only code of a new animal or crop is the highest `PREFIX-NNN` plus one over
`useTakenCodes('animals' | 'crops')` (`hooks/useTakenCodes.ts`): every live row in Dexie, other facilities
included, not the filtered list on screen. The server keeps a code unique among the live records of the tenant: a
deleted record frees its code, so a record deleted because it was loaded wrong can be created or imported again with it.
Animal type "Otro" has no breed list, so its breed is a free text field (still required: the backend `breed` is).

### Two independent gating axes

A module can be off for two unrelated reasons, and they need different answers
on screen, because only one of them is fixed by paying more.

**Plan** is what the tenant bought. `useModuleAccess` reads it from
`status.plan` and `PlanRoute` guards the routes, sending the user to `/panel`
with `PLAN_BLOCKED_MSG` ("Mejora a Profesional"). Herramientas and the export
button live on this axis (Semilla does not export: the pages pass `onExport` only when `csvExport` of
`useModuleAccess` is true, and `exportLocked={csvExportLocked}` so `ModuleActions` shows it with a lock that opens
`ExportLockedModal`; `useRole`
`canExport` is the role only, a Colaborador cannot ask), and so do the Finanzas tabs, which resolve theirs
from `summary.plan_level` in `tabs.ts`. Sedes does not: the backend sells every
plan at least one facility, so `useModuleAccess.facilities` is always `true`
and `/sedes` carries no `PlanRoute`. What the plan still decides is how many:
`limits.facilities` and `limits.users` of `/billing/status/` (`limit`, `used`,
`remaining`, `reached`, `next_plan`) say it: `resolvePlanLimit()` in `lib/plan.ts`
reads them, and "Nueva sede" / "Invitar usuario" open `PlanLimitModal` once
`reached` (also on a 400 `plan_limit_reached`, with its `next_plan`). The 1 / 5 /
no cap table in `lib/plan.ts` is only the fallback for a cached status that
predates `limits`. `tools_enabled` of the same endpoint drives Herramientas in
`computeModuleAccess`, with the plan as fallback.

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

`useModuleAccess` (routes) and `AppLayout` (menu) used to carry two copies of
this table; both now call `computeModuleAccess()`, so there is one place to
change. The menu feeds it from `useBilling` and the routes from `useTenantStatus`,
which share the saved status.

### Offline: every module works, three mechanisms

The rule is **every action of every module works offline and syncs when the
connection returns**. The one physical exception is paying with a card (Wompi).
Full detail in `docs/ARCHITECTURE.md § Offline`.

**Dexie + outbox + `/sync/`** (`lib/db.ts`, `lib/outbox.ts`, `lib/offlineMutation.ts`,
`lib/sync.ts`): the eighteen models `backend/sync/` carries, in push order: `facilities`
(Sedes), `locations` (the places of each sede, `hooks/useLocations.ts`), `crops` (Cultivos),
`suppliers`, `animals`, `supplies`, `tools`, `tool_maintenances` (the maintenance history of a tool,
`hooks/useToolMaintenances.ts`), `production_batches`, `batch_movements` (exits
and adjustments of a batch, `hooks/useBatchMovements.ts`), `vaccine_records`, `purchases` (with their `items`, each line
with a client-made id), the money records of Finanzas (`workers`, `sales`, `expenses`,
`work_logs`, `payments`; hooks in `hooks/useMoneyRecords.ts`) and `losses`. A record is pushed after what it points at, the
same order the backend applies (`SYNC_MODELS`). Their hooks read Dexie with
`useLiveQuery` and cut with `scopedToFacility`, and write through `offlineMutation`.
A new table needs: the Dexie store (`db.ts`), the model in `SyncModelKey` and
`SYNC_MODELS`, `localData.ts`, `fakeDexie.ts`, the label in `SyncRejections.tsx` and
`usePendingActivity.ts`.

- **Sedes** check the plan cap offline from the last saved `limits` and the facilities on
  the device (`offlineFacilityLimitError`); if the server still refuses at sync, the
  refusal lands in the tray with "Mejorar a X".
- **Finanzas** summaries (Resumen, Histórico, Rentabilidad) and the **Panel** are computed
  from Dexie without a connection (`lib/localMetrics.ts`, a mirror of
  `finance/services.py` and `dashboard/services.py`, plan included: no Herramientas in
  Semilla) and say so in the one connection strip (`OfflineBanner`, under the header); online the server's figure rules and is
  loaded again when changes sync. The Panel reads Dexie always.
- **CSV imports** of every module and **stock adjustments** have an offline path
  (`lib/offlineImport.ts`, `queueStockAdjustment`): each row is a pending creation.
  **Excel (.xlsx) goes through the same door.** `readImportFile()` (`lib/importFile.ts`) is the one
  reader every import modal calls: it returns CSV text, from the CSV itself or from the first sheet
  of a workbook, so each module keeps its one parser and its one set of row rules, and offline the
  rows still become pending creations. The type comes from the bytes, never the name: only `.xlsx`
  passes; `.xls` and `.xlsm` (macros) are refused, with caps on size (5 MB), unzipped size (50 MB),
  rows (5000) and columns (50). Formulas are not evaluated (the saved value is read), dates become
  `YYYY-MM-DD`. The parser is `read-excel-file` (maintained, no known vulnerabilities in
  `npm audit`; do not use `xlsx`/SheetJS from npm, unmaintained with open advisories), loaded on
  demand. A modal that reads a file calls `readImportFile`, not `FileReader`.

**Lost edits and account switches.** When the server wins a version conflict (in the push, or in the pull that
finds a newer version first) and a queued edit or delete of this device is dropped, `noteLostEdit` (`lib/sync.ts`)
puts it in the "Cambios rechazados" tray (`sync_rejections`) instead of dropping it silently. Nothing is recorded when
nothing was lost: a creation the server already had, a delete it also has, values the server copy already holds, a
relative stock adjustment (the server applies it on its own stock). Signing in as a different account than the one the
device last synced for wipes the local database (`claimLocalData`); the login page first asks
(`foreignPendingCount`, `localData.ts`) when that would discard unsynced changes: "Cancelar" saves no tokens and keeps
them, "Descartar y entrar" wipes and signs in.

**Facility scope.** An access granted or revoked changes no row, so the incremental pull cannot tell. Every page of
`GET /sync/` states the scope it was cut by (`facility_scope`: `null` for no restriction, or the ids of the user's
facilities, possibly none) and the device remembers the one of its last pull (`sync_meta` row `facility_scope`, written
by the seed too, wiped by `clearLocalData`). When they differ, `pullFromServer` (`lib/sync.ts`) pulls everything again
in the same sync and `dropOutOfScope` drops what did not come: the rows of a facility lost, the ones with no facility
when the user becomes restricted, and what inherits its facility (vaccine records, purchase lines). It also drops the
saved reads (`dropFacilityScopedReads` in `lib/apiCache.ts`, all but `/auth/users/me/` and `/billing/status/`) and
resets the warm-up so they are saved again. `facilities` is never cut: the server lists them all to every role. Pending
changes are never dropped: `syncAll` pushes first, so an entry that points at a facility lost is already in the
"Cambios rechazados" tray, and `dropOutOfScope` skips any row that is dirty or has an outbox entry. The new scope is
recorded only when that full pull read every page; a failure is retried on the next sync. `undefined` (an older
backend does not send the field) is "not known" and changes nothing, never "no restriction": compare a scope with
`=== null` and `=== undefined`, never with `!scope`, since `[]` is a restricted user with no facility. The daily full
pull and `requestFullPull` stay as they were.

**Cross-module effects** (`lib/localEffects.ts`, Dexie `local_effects`): what the server derives
when it applies a record is mirrored on the device so Insumos, the Panel and the forms show it
offline. A batch owns the stock of its `supplies_used` on the server for its whole life: creating it
consumes them (`_consume_batch_supplies`), editing it takes or gives back the difference per supply
against what the server has stored (`_settle_batch_supplies`) and deleting it gives everything back
(`_return_batch_supplies`), by REST and by `/sync/`. A vaccine record discounts `supply_used` by
`quantity_used` and, for the applied dose, the `Vacuna` supply named like the vaccine; deleting it
gives both back (see "The dose of a vaccination" below). The effect is an overlay, never written into the
supply row: shown stock = `row.quantity` + the effects that count (`readLiveSupplies`, used by
`useInsumos`, `useProduccion` and `readSnapshot`). A `pending` effect counts only while its source
record has its outbox entry, so a cancelled, rejected or overwritten record reverts by itself; a
`sent` one (push accepted) counts until a pull brings the supply (`settleSentEffects`), so it is
never applied twice and the server's figure rules. A new write that creates, edits or deletes a
record with a server-side stock effect must write its effect (`setEffect`, `addUpdateEffect`);
reading supplies for display goes through `readLiveSupplies`/`withProvisionalStock`, never
`db.supplies` directly. **No screen adjusts the stock of a batch by hand** (no `adjust-stock`, no
queued adjustment): the server would count it twice. Offline, `useProduccion` writes the effect of
each write: the edit of a batch whose creation is still queued recomputes its `create` effect
(`refreshCreationEffect`); the edit of a synced batch adds its difference to the batch's `update`
effect (`batchDelta`, `addUpdateEffect`, after `purgeEffects`); a delete writes the return as a
`delete` effect. Online, the write is the batch alone and the hook pulls right after
(`pullFromServer`), since the answer does not carry the supplies. A line with no `supply_id` moves
no stock, and the edit form does not link it by name. Purchases, losses, animals and crops move no
stock on the server. Detail in `docs/ARCHITECTURE.md § Efectos entre módulos`.

**The dose of a vaccination is the server's to discount.** Creating a vaccine record makes
`terracore-back` take the applied dose from the `Vacuna` supply named like the vaccine, in the same
write (REST and `/sync/`), keep it on the record (`dose_supply`, `dose_quantity_used`) and give it
back when the record is deleted. **No screen calls `adjustSupply` or queues a stock adjustment for a
vaccination**: the server would count it twice. `useSaludAnimal` mirrors it: offline, the `create`
effect is `supply_used` plus the dose (`vaccineDoseDiscount` in `lib/localEffects.ts`, the mirror of
the server's match: live `vacuna` supply with exactly that name, the animal's facility first, then the
lowest code, then the lowest id; never the record's own `supply_used`; nothing when the stock shown
does not cover the dose), an edit of a record whose creation is still queued recomputes it, and a
delete writes the return of both from what the record says it discounted (`vaccineReturn`). Online,
the write is the record alone, followed by a pull. Not enough stock for the dose never blocks the
vaccination: the record is saved, nothing is discounted and the user is told
(`CreateVacunaResult.doseShortage`, from `dose_decreased` online and from the stock shown offline; a
record synced later that the server could not discount comes back in `warnings` of the push and lands
in the "Cambios rechazados" tray). A backend that answers no `dose_decreased` did nothing for the dose,
and this client does not do it in its place. The rows of a history imported offline carry
`skip_dose_discount`, so the server leaves their dose alone like the online import does. An edit of a
synced record moves no stock. The next dose cannot be earlier than the application date
(`isNextDoseBeforeApplied`, same message as the backend), in the form and in the import; an edit only
checks it when one of the two dates changed.

**Queue of deferred actions** (`lib/pendingActions.ts`, Dexie `pending_actions`): every
other write of the REST API (invite a user, change role or state, resend access, facility
access, operation type, profile and company, cancel the plan, referral
code, notifications, export requests, movement history). `fetchWithAuth` queues a write
that did not reach the server when a rule matches, patches the saved GET answers so the
screen shows it (`_pending` rows get the `DirtyIndicator`), and answers `202` with
`X-TC-Queued` and an optimistic body so callers carry on (`wasQueued(res)` tells them).
`syncAll(fetch, { sendAction: fetchLive })` pushes, replays the queue **in order** and
pulls. Network failure stops the run; 5xx/429 back off (5 s doubling to 10 min, 6 tries);
any other 4xx removes the action and keeps a readable refusal in `sync_rejections`
(never lost silently); 401 and the read-only 403 leave everything queued, except the export
flow, which a read-only account still sends past the writes that wait. Actions are
idempotent: one runner, `sending` mark, "already exists" on a retried creation counts as
done, same-resource writes merge (`dedupe_key`), `tmp-` placeholder ids are replaced by
the real one in later actions. To queue a new endpoint add a rule to `RULES`; never queue
a synced model's REST route (its outbox handles it) nor a payment.

`DATA_SYNCED` fires when the server accepted queued work: REST-reading hooks call
`useDataSynced(refetch)` so screens reload without a page reload.

**Notification preferences** (`NotificationPreferencesModal`, opened from Notificaciones with
`/actividad?preferencias=1`; the old `/actividad/preferencias` redirects there,
`useNotificationPreferences`): the WhatsApp opt-in and its categories, served by
`/notifications/preferences/` in `terracore-back` (off by default; the phone is shown masked, the
backend refuses to enable it without a valid `+<dial> <number>` phone). Saving is a queued write
(`RULES` in `pendingActions.ts`, declared before the `notifications/<id>/` rule, which would
otherwise read "preferences" as an id). The same modal turns on Web Push for this device: `lib/webPush.ts`
subscribes the browser and POSTs it to `/notifications/webpush/subscribe/` (`unsubscribe/` to turn it off), and
`public/sw-push.js`, imported into the Workbox service worker (`importScripts` in `vite.config.ts`), shows the push.

**Saved reads** (`lib/apiCache.ts`, Dexie table `api_cache`): what the REST screens read
(Usuarios, accesos por sede, Suscripción, notificaciones, movimientos). `fetchWithAuth`
stores each good JSON answer of a GET under its path and query. When a GET cannot reach
the server (a `TypeError`, or a 502/503/504 from the proxy) it answers with the last
saved body (header `X-TC-Stale`), marks the app as showing saved data (`useStaleData`,
which `OfflineBanner` reads) and the screen keeps its own loading and error code.
`warmApiCache` (after each sync, at most every 30 min) saves the lists of every REST
screen so they open offline without a prior visit. Nothing is saved for `/sync/`,
`/export*` or the login endpoints. Everything is wiped on logout or when another user
signs in (`localData.ts`, the queue and the new tables included).

**The service worker caches no API answer.** It is the generated Workbox one and only
precaches the app shell (`workbox.globPatterns` in `vite.config.ts`). Never add a
`runtimeCaching` route for `/api/`: Cache Storage is keyed by URL, not by user or token, so
the `NetworkFirst` route that used to be there answered the next account on a shared device,
with no network or a slow one (10 s), with the previous account's body as a normal 200. It
carried no `X-TC-Stale`, so `fetchWithAuth` took it for a fresh answer and saved it. Offline
reads of the API come only from `lib/apiCache.ts`. Builds from before left an `api-cache` in
Cache Storage that Workbox never deletes: `dropLegacyApiCache()` (`lib/swCache.ts`) deletes
it at app start (`main.tsx`) and inside `clearLocalData()` (logout, account switch). It does
nothing without the Cache API, never throws and the wipe does not wait for it.
`test/swCache.test.ts` fails if the route comes back. In dev, the same `vite-plugin-pwa` service
worker is enabled (`devOptions.enabled` in `vite.config.ts`) so the browser can exercise the native
PWA installation flow as well as the production build.

A write that cannot reach the server and matches no rule (a synced model's REST route
called outside `offlineMutation`, a payment) rejects with `OfflineError` (a `TypeError`
subclass, so `isNetworkError` and the outbox code recognise it). **Paying is the only
thing that needs the network:** card, change or remove the payment method and activate
a license open `NeedsConnectionModal` ("Necesitas conexión para pagar", via
`useConnectionGuard`) instead of faking success; the buttons stay enabled. An export
(Profesional and up only; Semilla sees it locked) needs an administrator's approval that exists online: the request is queued, and an
approval seen earlier lets the CSV (built from Dexie) be downloaded offline
(`services/exportRequest.ts`).

**Session.** The session never ends because of the network: only a refresh the
server rejects (400/401) clears the tokens. `/auth/users/me/` and
`/billing/status/` are saved, so a cold start offline still knows the user, the
`must_change_password` flag and the plan (`lib/statusCache.ts`). The session is
always persistent, like a music app: tokens go to `localStorage` (there is no
"Recordarme" box; a session an older build left in `sessionStorage` is moved there),
so closing the browser or the installed app, a reboot or days offline never end it.
The refresh token slides (the backend gives each refresh a new 180-day one) and
`refreshSessionIfDue()` (`services/auth.ts`, run by `AuthProvider` on open, on `online`
and on `visibilitychange`) renews it in the background when the access token is
expired, about to expire or a day old; no network, 5xx or 429 keep the session, only a
400/401 on the refresh ends it. Signing out of a password session keeps the offline data so it
can sign back in offline (`lib/offlineVault.ts`); a Google one wipes it, so the menu asks first.

**Persistent storage.** IndexedDB is best-effort storage: a browser short of space may evict the
whole origin, unsynced changes included. `requestPersistentStorage()` (`lib/persistStorage.ts`)
asks the browser to keep it (`navigator.storage.persist()`): feature-detected, skipped when
`persisted()` already says yes, in the background, never throwing, at most once per page load.
`AuthProvider` calls it only when there is a session, never on the public screens, because some
browsers show a permission prompt. The browser decides and a refusal changes nothing; there is no
UI for it.

**A password change closes the other sessions.** The backend ends every session of the user
when the password changes: a reset (the emailed link) ends all of them, a change by the
signed-in user ends all of them and answers with a new pair (`access`, `refresh`) for the device
that asked. `changePassword()` (`services/auth.ts`) is the only caller of that endpoint
(`ProfileModal`, `/cambiar-clave`) and stores the pair with `saveTokens`; an older backend sends
none and the stored pair stays. The change is never queued (no rule in `pendingActions.ts`, both
screens ask for a connection), so no replay needs the pair. While the change is in flight a
refused refresh does not end the session (`passwordChangesInFlight`): the server closes the old
pair before its answer brings the new one. On every other device the next request gets a 401
and the refresh is refused, which is the usual end of a session: `clearTokens()` and
`/ingresar`. That path never wipes Dexie (only `logoutUser()` and a different account do), a
push that gets the 401 keeps its outbox and a replayed action goes back to `pending`, so after
signing in again with the same account the unsynced changes are still there and sync
(`test/passwordChangeSessions.test.ts`).

### Auth requests

Every auth request sends its email through `normalizeEmail()` (`lib/email.ts`: trimmed, lowercase), so
signup, code confirmation, resend, login and recovery agree with the backend's lowercase lookup. `parseErrorMessage`
(`services/auth.ts`) turns a 429, and a bare 503 on login or recovery (nginx's rate limit, no JSON body), into
"Demasiados intentos"; a 500 stays "Error del servidor". Login answers every failure with the same 400, so an
account never confirmed looks like a wrong password: after a failed login the form offers "Ingresa tu código",
which opens the code screen (with resend) for the typed email and returns to the login.

**Acceptance of the Términos.** The backend stores when each account accepted the Términos and the Política de
privacidad, and which version. The checkbox is always `TermsLabel` (`features/auth/terms-label.tsx`): do not change
its wording or its two links without changing `TERMS_ACCEPTANCE_DOCUMENTS` in `terracore-back`. Three places ask:

- **Email signup**: `registerUser()` sends `accept_terms` with the state of the checkbox; the backend answers 400
  `errors.accept_terms` without it.
- **Google**: the first `POST /auth/google/` carries no acceptance. If the email has no account the backend creates
  nothing and answers 400 `code: "terms_required"`; `login-page.tsx` then shows the checkbox in a `DialogCard` and
  repeats the request with `accept_terms: true` and the same Google token, kept in memory only (it is reusable until
  it expires, about an hour; if it expired the step closes with a message and the user presses Google again).
  "Cancelar" sends nothing more, so no account is left behind. An existing account signs in with one request.
- **Accounts with no acceptance stored** (older than the rule, or invited by an admin): `/auth/users/me/` says
  `terms_acceptance_required: true`, `AuthProvider` exposes it as `termsRequired` and `ProtectedRoute` sends the user
  to `/aceptar-terminos` (`AcceptTermsPage`: the checkbox, "Continuar" and "Cerrar sesión"). `acceptTerms()`
  (`services/auth.ts`) posts to `/auth/users/me/accept-terms/` and the saved `/me` stops asking.

The gate comes after the forced password change, never before: a temporary password is known to whoever handed it
over, so an acceptance given with it would not prove who accepted. It must never lock anyone out of offline work:
the acceptance is a queued write (`RULES` in `pendingActions.ts`, one action at most, `sent` patches the saved `/me`
again once the server took it), an acceptance still waiting in the queue counts as given (`acceptanceQueued()`), and
only an explicit `true` asks (`meRequiresTerms()` in `lib/terms.ts`): a `/me` without the field, from an older
backend or saved before the field existed, is "not required". A new version of the documents does not ask again:
the backend only looks at whether an acceptance exists.

### Card and Wompi

Built from the Wompi documentation (docs.wompi.co, Colombia, read on 2026-11-12) and tested
with mocked `fetch` only. The browser holds the public key alone and makes two requests to
`VITE_WOMPI_BASE_URL` (`src/lib/wompi.ts`): `fetchAcceptanceTokens()`
(`GET /merchants/{public_key}`, no custom header: Wompi's CORS preflight refuses
`x-merchant-public-key`, so `GET /merchants/info` is only the fallback on a 404/410) and `tokenizeCard()`
(`POST /tokens/cards`). `CardForm` loads the tokens when it opens and shows two required
checkboxes, unchecked by default, each linking its PDF in a new tab: Wompi's terms and
conditions, and the personal data authorization. The save button stays disabled until the tokens
are loaded and both are accepted; a failed load shows a retry. Both tokens go to
`POST /billing/payment-method/` with the card token (`acceptance_token`,
`accept_personal_auth`): the backend creates the Wompi payment source and charges with it.
Tokens older than `ACCEPTANCE_MAX_AGE_MS` (30 min), or from a refused attempt, are fetched again
before sending, and changed documents must be accepted again. `payment_method_needs_update` of
`/billing/status/` marks a card saved before payment sources: `PaymentMethodSection` asks the
admin to enter it again, and `has_payment_method` is already `false` for it. A test that
renders `CardForm` mocks `@/lib/wompi` with both functions. Detail in
`docs/API_INTEGRATION.md § Tarjeta y cobro con Wompi`.

### Phone, document and text fields

- **Phone** travels as `+<dial> <national number>` (`+57 3001234567`), the backend format.
  `PhoneInput` (`components/ui/phone-input.tsx`) is the one field to use everywhere there is a
  phone (signup, Google onboarding, `ProfileModal`, invite/edit user): a country dropdown with
  search, text only (country name and dial code, no flags), plus the national number. Only Latin America is offered (Colombia
  first); countries and length ranges live in `lib/countries.ts`, parsing and validation in `lib/phone.ts`. A phone saved before the dial
  code existed is shown as a Colombian number and is not rewritten (nor revalidated) until the
  user edits it.
- **Identity document**: `DocumentField` (`components/shared/document-field.tsx`) is the type
  (`CC` / `CE` / `PA` / `PPT` / `PEP` / `DIE`, the project's `CustomSelect`) plus the number;
  `lib/document.ts` mirrors the backend format per type (CC 5-12 digits, CE 4-15 letters or
  digits, PA 5-20 letters or digits, PPT and PEP 4-20 digits, DIE 4-20 letters or digits). In a
  form it goes inside `FormGridWide` (`sideBySide`): type and number on one full row.
- **NIT** (optional, profile Empresarial tab): `lib/nit.ts` mirrors the backend `validate_nit`:
  base, dash and the DIAN check digit (`900123456-7`), dots and spaces ignored; a NIT saved
  before the rule is only checked once it is edited.
- **Profile photo**: each user sets only their own, from `ProfileModal`
  (`uploadAvatar`/`deleteAvatar` in `usuariosService.ts`, `POST/DELETE /auth/users/me/avatar/`).
  `avatarFileError` refuses more than 2 MB or a file whose first bytes are not JPEG, PNG or WEBP
  before sending; the backend re-encodes it. A photo is not queued offline (it would sit in
  IndexedDB): without a connection the upload fails with a message. `UserPhoto`
  (`components/ui/user-photo.tsx`) draws it, or the initials when there is none, it fails to load
  (offline: `/media/` is not cached) or the url is not a same-origin `/media/` path. Vite proxies
  `/media` to the backend in dev.
- **Identity and NIT verification** (optional, admins, Empresarial tab of `ProfileModal`):
  `VerificationSection` sends both sides of the document and, optionally, the RUT to
  `POST /auth/verification/` (`submitVerification`, `usuariosService.ts`) with the Ley 1581
  consent; `verificationFileError` refuses more than 5 MB or a file that is not a JPEG, PNG or
  WEBP photo (the RUT may also be a PDF) by its first bytes. Staff review it by hand; the section
  shows Sin verificar, En revisión, the verified badge or the refusal reason. Not queued offline,
  like the photo.
- **Free text** (name, company, job title, address): `lib/textRules.ts` mirrors the backend
  validators with `\p{L}`/`\p{M}`, so tildes, ñ and ü are accepted. Use `filteredInput(filter,
set)` (not a bare `onChange`): it skips the filter while an IME or a dead key is composing, or
  the accent is cancelled before the vowel arrives.
- **Own profile** (`ProfileModal`): the email is editable by every role (`isValidEmail` + `normalizeEmail`, `lib/email.ts`;
  sent in `PATCH /auth/users/me/` only when it changed; the backend answers 400 `errors.email` if another account has it).
  Name, Cargo and Teléfono are admin-only (disabled for the rest; the backend answers 403 if forced).
  The role is a chip next to the name, not a field; an admin also gets an `InfoTip` on the plan
  listing what it brings (`PLAN_HIGHLIGHTS`, `lib/plan.ts`).
- **Usuarios** is a card grid, not a table. Each former column filter is a `FilterButton` (Cargo is a
  list of the team's titles, Teléfono takes digits only, date ranges use the same calendar as
  Animales) plus a sort dropdown. "Accesos por sede" opens `AccessForm` in Usuarios (role dropdown
  and a switch per facility, saved together through `useFacilityPermissions`) instead of
  navigating to `/sedes/permisos`. Every role picker is a dropdown.
- **Help tips**: `InfoTip` (`components/ui/info-tip.tsx`) opens on hover, focus and tap.
  The license and referral code fields of signup and the Google onboarding use it.
- **Google signup** asks `openid email profile` plus `user.phonenumbers.read`; the answer of
  `POST /auth/google/` carries `profile` (`name`, `phone`, ...) that prefills the onboarding.
  Refusing only the phone scope must not break the login.

### Required fields and quantities in the modals

- **Every field of a create/edit modal is required except Notas** (and read-only or generated values, a
  disabled single-facility Sede, and fields only shown when they apply: breed "Otro", linked animal/lot/supply
  of a loss, the supply a vaccine discounts). `lib/requiredFields.ts` holds the rule: a CREATE needs every
  field; an EDIT only needs a field that was already filled when the form opened (`isMissing`), so an old
  record with legacy empties is still savable. 0 is a value (cost 0), only empty/null is blank. Label with the
  form's required mark, gate the save (`requiredFilled` / `valid`) or report with `requiredMessage()`.
  Auth, profile and company modals are outside this rule.
- **Every modal form lays its fields in two columns from md, one column on a phone** (`components/molecules/form-grid.tsx`,
  `FormGrid`). Only parity decides a field's width: with an odd number of rendered fields the last one takes
  both columns, otherwise every field (Notas and chip groups included) takes one. Do not span a field by
  hand (`col-span-2`) inside a form; put the fields straight in `FormGrid` and let it count. The one
  exception is a field that holds two controls side by side (the identity document): wrap it in
  `FormGridWide`, which takes a whole row and widens a field left alone right before it.
- **Info modals are `DetailModal`, with a fixed footer order** (`components/molecules/detail-modal.tsx`,
  `DetailFooter`): Cerrar, Editar (`onEdit`), Eliminar (`onDelete`), then the primary action last. The module's
  other actions (not Editar, Eliminar, Guardar or Crear) go in `moreActions` (`{ label, icon, onClick, danger?, variant? }`, listed least to most important, the menu shows them left to right):
  with none, Editar is the primary and goes last (Cerrar, Eliminar, Editar); with one, that action is the
  primary button and Editar turns outline, second; only with two or more a primary "Más acciones" opens a menu
  (`components/molecules/more-actions-menu.tsx`, portaled so the card does not clip it; Escape closes the menu
  only). A `danger` action keeps its icon and goes red, like Eliminar, wherever it shows; "Dar de baja" is not one: it is green (`ExitButton`, and primary in "Más acciones"). Cerrar is
  always `ModalCloseButton` (`components/molecules/modal-close.tsx`): orange text with the x icon (`tertiary`),
  in every modal. Each action runs the same handler the old button did. A modal with its own layout
  (`CropDetailModal`) renders `DetailFooter` directly. Editar opens the module's edit form; a form's footer
  follows Cancelar, Eliminar if any, then its save. In Sedes, the card's primary "Gestionar" opens the
  facility's `DetailModal` (data, its locations as mini cards, users with access) and Editar opens
  `FacilityEditModal` (tabs Datos, Ubicaciones, Accesos, one Guardar cambios). A location's own modal has
  "Mover a otra sede" as its primary action, which moves its records too.
- **Nothing is deleted on a single click.** A delete without a modal of its own (a row or list item) asks first
  with `useDeleteConfirm` (`hooks/useDeleteConfirm.tsx`, over `DeleteConfirmModal`). A history view is read-only: no
  edit, delete, invert or stock action in Movimientos of Insumos, Mantenimientos of Herramientas, Historial of
  Producción (a batch opened from it too) or Historial of Salud animal. A wrong entry is corrected with a new record
  (a stock adjustment), and a health event is edited or deleted from its animal's detail (`onEditEvent`,
  `onDeleteEvent` of `AnimalDetailModal`).
- **Forms never offer more than two options as chips.** A choice of three or more is a dropdown:
  `CustomSelect` for one value, `MultiSelect` (`components/shared/MultiSelect.tsx`) for several. Chips are
  for two options at most (and for list filters, which are not forms).
- **The back button closes the modal on top** (`hooks/useEscapeToClose.ts`). Every modal registers in its
  stack (Escape and back both close only the top layer): while any is open one guard history entry sits over
  the page's, popped by the back button or, when the last modal closes with a button, by the stack itself. A
  modal action that leaves the page goes through `useLeaveTo` (`hooks/useReturnTo.ts`), which removes the guard
  first and can pass `open` for the next page (`useOpenOnArrival`): the Panel's "Ver en Salud animal" opens
  that animal's info in Salud animal.
- **Leaving a modal lands on the one the user was on before** (`hooks/useModalHistory.ts`, `hooks/useReturnTo.ts`). A page keeps its modals with `const [modal, setModal, finishModal] = useModalHistory<ModalState>()`, never a bare `useState`. `setModal(next)` over an open modal stacks it; `setModal(null)` is back (cancel, Escape, a click outside: info, Editar, Cancelar shows the info again); `finishModal()` is for an action that completed and returns to the nearest `detail`/`history` modal, skipping every modal of a record just deleted. The info modal renders the record looked up again from the list, so coming back shows the change. A detail kept in its own state (Producción's batch, Salud animal's animal) is hidden with `!modal`, not cleared, while a modal opened from it is on top. Opening a record in another tab or module carries the way back: Finanzas reopens the summary figure when the record closes, and `useLeaveTo(path, reopen)` with `useReopen()` puts the modal back on browser back (Panel, Finanzas).
- **Every write tells the user it happened, with one toast** (`lib/toast.ts`, `components/shared/Toaster.tsx`,
  `hooks/useToast.ts`): `const showToast = useToast()` then `showToast(text, 'ok' | 'error')`. It shows top
  right, above every modal (`z-[1000]`), on its own root at the end of `document.body`, so it needs no
  provider and works in a page rendered alone. Never add local toast state or markup. Every create, edit,
  delete, status change, import and export toasts on success, from whichever button runs it (table, card,
  detail modal), naming the record with its noun first ("Herramienta Pala agregada", so the participle agrees
  with the noun and not with the name); imports and exports state the row count. An action that reloads the
  page uses `toastAfterReload`. Tests: `setup.ts` clears toasts after each test.
- **Modals have no top-right X.** They close with a text button in the footer (Cancelar on forms and
  confirmations, Cerrar on detail views: `ModalCloseButton`, `components/molecules/modal-close.tsx`), the
  backdrop or Escape (`useEscapeToClose`, which closes only the modal on top). `ModalShell` and `ModalFrame`
  do it on their own, and `ModalFrame` without a `footer` renders Cerrar; a hand-made modal must do the same.
  `test/modalsNoCloseX.test.tsx` fails on any `IconButton` labelled "Cerrar".
- **Quantities of supplies and products take up to 3 decimals** (0.5 kg, 1.25 L): `lib/quantity.ts`
  (`QTY_DECIMALS`, `roundQty`/`addQty` for sums, `fmtQty` for display, `quantityFromClean` for a
  `NumberInput` value, `parseQuantityText` for CSV/Excel cells where `0,5` and `1.25` work and `1.500` is
  refused as ambiguous). Quantity `NumberInput`s pass `decimals={QTY_DECIMALS}`; money keeps 2 decimals and
  hours 2. Animal counts are integers and are not quantities.
- **A number read from a CSV or Excel cell goes through a parser, never through a regex that strips characters.**
  `parseQuantityText` for quantities (3 decimals) and `parseDecimalInput` (`features/produccion/numbers.ts`, 2 decimals)
  for money, hours and the weight of an animal: the Animales import reads Peso and Precio_adq with it (`parsePesoCSV`,
  `parsePrecioAdqCSV`), so `445,5` is 445.5 and not 4455, and a cell that is ambiguous (`1.500`) or not a number is a
  row error. `Number(raw.replace(/[^\d.-]/g, ''))` drops the decimal comma: do not write it again.
- **Animals leave by "Dar de baja", not by delete.** Reason (`venta`/`muerte`/`otro`), sale value (only a
  sale can have one), date and, for `otro` only, a required `exit_note` travel together in one update (`exitPayload`, `useAnimales.registerExit`, works
  offline through the outbox; a death also sets `fallecido`, and that is the only way to set it: the form,
  the import and the server refuse `fallecido` as a plain health status); `revertExit` sends `exit_reason: null` and clears
  the three. The list defaults to the active herd (`?exited=false`, "Dados de baja" chip, filtered locally by
  `applyAnimalFilters`); exited animals are out of the active counts and the herd value. Deleting is only for a
  record loaded by mistake (it also removes the sale from the P&L).
- **Crops end by "Cerrar ciclo", not by delete** (`features/cultivos/cycleModals.tsx`, `useCultivos.closeCycle` /
  `reopenCycle` / `savePartialLosses`, offline through the outbox). Reason (`cosecha_final`/`perdida_total`/
  `renovacion`/`otro`), date, loss cause (total loss only) and note travel together; `status` is derived by the
  server. The list defaults to open cycles ("Ciclos cerrados" chip); summary cards count open cycles and
  `activeArea` (area minus `partial_losses`). The import has no Estado column; the export adds the cycle.
  A batch cannot be dated after its crop's `closed_at` (`cropsForBatch`, `batchAfterClosureError`).
- **Finanzas uses the same rules in every plan; the plan only adds lines and tabs** (`lib/localMetrics.ts`
  mirrors `finance/services.py` and `finance/ledger.py`), as three figures that never mix. Insumos counts what
  was consumed in every plan (Profesional does not switch it to purchases). Result: income = registered sales (Ventas) + animal sales
  by exit month (a batch's `sale_price` is only an estimate); expenses = animales (purchase price by `acquired_at`
  month), insumos (consumed outside a batch or a health event, at unit cost, from `lib/localMovements.ts`; buying is
  a payment, not an expense), salud (supply consumed + extra cost of each event), cultivos (planting + cycle cost in
  the planting month), producción = cost of sales (units sold x batch unit cost: supplies + `cost` + linked
  expenses), personal and otros (expenses without a batch), and Herramientas and pérdidas from Profesional. Cash: collections minus payments (`caja`). Balances: still to collect and to pay (`saldos`). The
  Resumen has its own period (Este mes, Mes anterior, Este año, Personalizado: `?start&end`) and every total
  opens its records (`FigureDetailModal`, `/finance/summary/detail/`, `localFigureDetail` offline), each one
  opening its source. Ventas, Gastos and Personal are Semilla tabs; Compras, Proveedores, Rentabilidad and Pérdidas start at
  Profesional and show to Semilla with a lock (`LockedFinanceTab`, waitlist or Suscripción via `UpgradeAction`) (`tabs.ts`, and the backend answers 403 and `/sync/` refuses them below it); a sale, expense or
  purchase settles through `PaymentsPanel` (partial payments, never past the balance), and a sale of a batch
  cannot pass what it has left (`availableToSell`). Rentabilidad is a Profesional tab (`tabs.ts`; Semilla, trial included, never
  has it, and the backend answers 403 there) and shows cost and margin per production batch (`LoteCostsTab`,
  `/finance/batch-costs/`, with labor and cost per unit), per sold animal and per crop (`EntityProfitabilityTab`,
  `useAnimalProfitability` / `useCropProfitability` on `/finance/animal-profitability/` and
  `/finance/crop-profitability/`).
- **Recursos tab** (Finanzas, every plan): `ResourcesTab.tsx` explains how Finanzas works for the tenant's plan,
  which module feeds each figure and the formula of each one (`calculationGuide.ts`), filtered by `planLevel`.
- **Histórico periods**: "Mensual" (default) is the persisted monthly list, picked month by month in a
  `CustomSelect` labelled with the month alone; 7 días, 90 días, 180 días and Personalizado (both dates,
  end >= start, end <= today, max 366 days; same labels as Producción's windows) call
  `GET /finance/statements/range/?start&end` (consolidated, never `?facility=`; 403 for a facility-limited user hides
  the control). Offline the range is `rangeStatement` over Dexie: flows exact, Semilla's insumos expense and the
  equity (always today's, `equity_as_of`) approximate and flagged. The control is the shared
  `components/shared/PeriodBar.tsx` (Producción uses it with `PRODUCTION_PERIODS`, Histórico with `HISTORY_PERIODS`);
  date rules are in `lib/periodRange.ts`. Crop profitability takes no range.
- **Table columns have a minimum width** (`lib/tableWidths.ts`, `colMinWidth(label)`), inside an
  `overflow-x-auto` box: a narrow screen scrolls sideways instead of squeezing text.
- **Every table and its parts are shared; a module only declares columns and cells.** The table is
  `DataTable` + `DataHead` + `ColumnHeads` + `DataRow` + `TD` (`components/shared/DataTable.tsx`), with
  `SelectAllTh`/`SelectCell`, `IdCell`, `NameCell`, `ActionsCell` + `RowAction` and `NoResultsRow`; never a raw
  `<table>`, `<thead>` or styled `<tr>` in a page (the Finanzas reports included). Sort and filters come from
  `useTableControls(rows, columns)` with `col()`/`plainCol()` definitions; the search box is
  `SearchField variant="toolbar"` over `searchRows(rows, query, columnSearchText(columns))`; paging is
  `usePagination(rows, resetOn)` (`hooks/usePagination.ts`) spread on `Pagination`. Below `lg`
  `MobileListFilters` builds its filter buttons and sort chips from the same `columns` (`filters` and `sorts`
  are column keys). A refactor never changes the order of a module's columns.
- **Column filters have five kinds** (`FilterKind`, `components/shared/SortableTh.tsx`, helpers in
  `filterKinds.ts`), the same in headers, `FilterButton` and mobile: `text` (contains, no case or accents),
  `digits` (numbers only; phones and documents are `list` like the rest of the contact data, since CE and PA carry letters), `number` (Mínimo/Máximo with the column's unit: `format` `money` for COP, 2 decimals
  and `$`, `percent`, `weight`, `area`, `hours`, `years`), `date` (Desde/Hasta on the calendar, `maxDate`) and `list` (a search box over the checkboxes;
  every column of names, codes or contact data is `list`, ID included; `search: false` drops the box
  for short fixed lists: Sexo, Rama productiva, Tipo de movimiento, Estado of Proveedores and Histórico). Notas and every other free-text note (Nota de baja, Nota de cierre, Motivo de anulación) are `notesCol`: a `text` search, never a list. `none` is only Acciones. The kind also sets the first sort (newest first for
  `date`, ascending otherwise, `sortFirst` overrides it) and the alignment (`number` to the right).
- **Every floating layer is `Popover`** (`components/ui/popover.tsx`): select menus (`CustomSelect`, with
  `{ value, label, sub }` options and `searchable`), `DatePickerInput`, `TimePickerInput` (all in
  `components/shared/form-fields.tsx`), `MultiSelect`, `ComboInput`, the country list of `PhoneInput`,
  column filters, the page size of `Pagination`, `MoreActionsMenu` and the row menu of Usuarios (from `md`;
  below it opens as a bottom sheet). It portals to `body`, follows its trigger, flips above when there is no
  room, closes on a press outside (a popover opened inside it, like a filter's calendar, counts as inside)
  or Escape. Options are `PopoverOption`. With `tooltip` it is a non-interactive tooltip (`role="tooltip"`,
  no pointer, its trigger opens and closes it): `InfoTip` and the hover breakdowns of `KpiCard`, which
  anchor it to a `DOMRect`. No page builds its own dropdown, calendar or tooltip.

### Producción: rama, origen y existencias

A batch has a branch (`pecuaria`/`agricola`), a production type that sets the ID prefix
(`HUE-001`) and a free-text product: `features/produccion/catalog.ts` mirrors
`backend/production/catalog.py` (types, prefixes, product suggestions, which animals or
crop cycles can produce each one). A livestock batch links the compatible animals of its
sede and location (`LoteProd.animales`); an agricultural one links one crop cycle, which
brings its sede and location. `estado` (Disponible, Agotado, Anulado) is the server's;
what is left is `availableToSell(quantity, sales, id, except, batchMovementsDelta(...))`.
The form is `BatchForm.tsx` on `FormModal`, the detail `BatchDetailModal.tsx` on
`DetailModal`, and exits, adjustments and voiding are `BatchStockModals.tsx` (a sale goes
to `/finanzas?tab=ventas&lote=<id>`). Voiding works offline: it is a queued update with `voided_at`, and the device drops the batch's sales, linked expenses, payments and exits at once (`useProduccion.voidBatch`). Every Ubicación field of
Animales, Cultivos, Insumos and Producción is `components/shared/LocationField.tsx`, over
the per-sede catalog. Animales also carries especie, finalidades and madre (the
"Registrar nacimiento" flow creates the calf linked to its mother).

### Styling

Design rules live in `docs/DESIGN.md`: read it before writing any UI. In short, every piece of UI is a
shared component (never a custom design), type chips carry their type's icon and colours, KPI cards follow
one standard, and there is no em-dash anywhere (`src/test/noEmDash.test.ts`).

### Active facility

`FacilityProvider` (mounted in `App.tsx`) holds the facility picked in the header.
The facility is picked in the header at every width: `HeaderFacilityPicker` is a map-pin icon next to the
tour and the bell (its tooltip names the active one) that opens a `DialogCard` with the options. On Profesional and Enterprise `AppLayout` opens on the first facility when none is
picked, unless the user chose "Todas las sedes" on purpose (`consolidatedChosen`), and module headers show no
`ScopeBadge` (`inModule`).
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
`/health/vaccines/`, `/finance/summary/`, `/finance/summary/detail/`, `/finance/batch-costs/`,
`/finance/purchases/`, `/finance/losses/` and the money records (`/finance/workers/`,
`/finance/sales/`, `/finance/expenses/`, `/finance/work-logs/`, `/finance/payments/`). Two do not:
`/finance/statements/` answers 400, since the persisted history is written
company-wide, and `/finance/suppliers/` ignores the param instead of rejecting it,
so a client with a global facility picker can still load the catalogue.

Cultivos is offline-first like the rest (Dexie, `scopedToFacility`): `withFacility` only
serves the screens that still read the API (`/finance/summary/`, `/finance/statements/`,
`/finance/batch-costs/` online).

**The offline-first lists do not use `withFacility`.** Animales, Insumos,
Herramientas, Producción, Cultivos and the records of Finanzas (compras, pérdidas) render from Dexie (`useLiveQuery`), not from a list
request, so there is no url to append to: their hooks cut the rows with
`scopedToFacility(rows, facilityId)`, which reproduces the backend rule that a
record with no facility only counts in the consolidated view. Scoping the sync
pull instead would be wrong, since it would evict the other facilities' rows from
the local database and break them offline.

**A facility is mandatory to create.** Every creation hook (Animales, Cultivos, Insumos,
Herramientas, Producción, compras and pérdidas of Finanzas) and every CSV import refuses to save
without one, online or offline (the backend answers `400 facility_required` and `/sync/` rejects
the entry, so the same rule runs on the device first). `useWriteFacility()` (`hooks/useWriteFacility.ts`,
logic in `lib/facilityGuard.ts`) returns `resolve(candidate?)`: the record's own facility, else the one
picked in the header, else the tenant's only active one (a Semilla tenant has exactly one, and the
header picker hides below two, so there `facilityId` is always null). With none it throws
`FacilityRequiredError` before Dexie or the outbox are touched and opens `FacilityRequiredModal`
(mounted in `AppLayout`) through the `tc:facility-required` event: "Primero crea una sede" with a
button to `/sedes?nueva=1`, or a list to choose from when there are several and the header is on
"all". CSV imports stamp their rows with `useStampImportFacility()`, and the import services call
`assertRowsHaveFacility`. Records from before the rule keep no facility and stay editable; edit forms
offer "Sin sede" only to a record that already had none. A new creation hook must call `resolve`.

**Motion, loading and action buttons are shared.** `lib/motion.ts` (installed in `main.tsx`) fades every floating layer in and out: a `fixed inset-0` overlay with its dialog card, or a positioned popover (`fixed`/`absolute` with a shadow or an `animate-tc-*` class). On removal it re-inserts the detached node as an inert ghost until the fade ends, so modals need no exit state of their own; `data-tc-static` opts a node out. In-flow content (tab panels) enters with `animate-tc-fade-up` keyed by the tab, and `Segmented` slides its active pill. While data loads, show `components/ui/skeleton` (`PageSkeleton`, `TableSkeleton`, `ListSkeleton`, `Skeleton`, gray `tc-skeleton` blocks), not a "Cargando" text or a spinner. Save, delete and cancel always use `SaveButton` ("Guardar cambios", or a create label as children), `DeleteButton` and `CancelButton` from `components/ui/action-buttons`. A list, table, card grid or panel with nothing to show renders `EmptyState` (`components/molecules/empty-state`), the only empty state: module icon, "Sin X registrados" and "Agrega tu primer X o impórtalos desde una plantilla." (without "o impórtalos..." where the module has no import), `filtered` for "Sin resultados". A list with no records shows it instead of the table, without column headers; never restyle it or build another one. Every module list sits in `ListPanel` (`components/shared/ListPanel`), and a page only passes its pieces: `toolbar` (a `ListPanelHeader`, the search/filter bar, `centered` for tabs in the middle), the content as children (table, mobile cards, `EmptyState`) and `footer` (one `Pagination` for every width; content that owns its page state, like Movimientos in Insumos, uses `ListPanelFooter`). Never wrap or style these by hand in a page. `ListPanelHeader` adds the full screen toggle (`hooks/useListFullscreen.ts`, from `lg`): the panel covers the window under the page header (and the page's section tabs, `PageTabs` in `components/molecules/page-tabs.tsx`, the Finanzas ones), the toolbar and the footer stay put and only the content scrolls, both ways (`html[data-list-fullscreen]` rules in `index.css`); Escape or the toggle leave it, and so does leaving the page. view switches inside a list are `Segmented` tabs, not chips; a history view opens with `HistoryNotice` (`components/shared/HistoryNotice`). "Limpiar filtros" is always `ClearFiltersButton` (`components/molecules/module-actions`, filter-x icon). A filter outside a table header is `FilterButton` (`components/shared/SortableTh`), whose date range takes `maxDate` (today for past events).

**Every button is `Button` (or a component built on it), picked by role** (`components/ui/button.tsx`):
`primary` (green) is the main action of a screen or form; `secondary` (orange) only goes next to a primary;
`outline` is a neutral action (cancel, clear, export); `tertiary` and `ghost` are low-weight actions;
`danger` and `danger-solid` delete or sign out. A text link that acts is `TextAction` (`components/ui/text-action`),
an icon alone is `IconButton` with an `aria-label`. A raw `<button>` is only for things that are not a button
on screen: nav items, tabs, table rows and sort headers, menu items, pagination and calendar cells.
"Importar CSV o Excel" is `ImportButton` (file-up icon); with export too, `ModuleActions` folds both into one orange `ImportExportButton` menu (green `outline-primary` options) and "Agregar tarjeta" carries the credit-card icon.

**Every CSV/Excel import uses `CsvImportModal`** (`components/shared/CsvImportModal.tsx`), and its `onImport`
is always `useCsvImport` (`hooks/useCsvImport.ts`): the page only gives the service call, the noun of the toast,
`finishModal` and its refetch; the animation, sync, toast and activity log are the hook's. The modal has the spec table
(`ImportSpecTable`, columns Regla / "Sin regla"), "Descargar plantilla", a paged preview of valid and invalid rows
and the server's per-row errors. Each module keeps its parser and its spec list (`features/<module>/importSpecs`),
with the columns in the order of its table. Rules shared by every module live in
`components/shared/importCommon.tsx`: headers compared without case, accents, dots, spaces, underscores or
hyphens, and "ID" and "Código" read as "Identificador único" (`headerIndex`; each parser also takes the short names of before); money (`parseMoneyCell`, `moneySpec`: up to 2 decimals, no
thousands separators); Sede (`facilitySpec`); Notas (`notesSpec`, capped at what each backend accepts); and the ID
(`idSpec`, `matchesIdFormat`: `PREFIJO-NNN`, prefix per type where the module has one, unique). The modal shows
live progress: the share of the file read, the rows being checked and, offline, the rows saved on the device
(`withImportProgress`, `lib/offlineImport.ts`); online the file goes in one request validated as a unit, so that
step has no figure. Salud animal's CSV export (`VAC_EXPORT_HEADERS`) is its import template plus one
reading-only column (the animal name), so the exported file imports back.

**A deactivated or deleted facility locks its records** (`lib/facilityLock.ts`). Deactivated: its records
cannot be edited (they can still be deleted) until it is active again. Deleted: they are paused, no edit and no
delete, and show no facility (the backend soft-deletes it and the pull drops it from Dexie, so a facility id
missing on a device that has facilities means deleted). Every module hook calls `assertFacilityAllows` before an
edit, a stock adjustment, an exit or a delete; pages wrap `setModal` with `useLockedModalSetter` so no button opens
a blocked form (a toast says why); rows and cards get `lockedRowProps` + `LOCKED_ROW_CLASS`, and
`FacilityLockTooltip` (mounted in `AppLayout`) shows the reason on hover or tap. Deleting a facility shows what it
holds per module (`countFacilityRecords`).

**Panel welcome and weather.** The Panel subtitle greets by time of day and first name and adds the
weather of the facility on screen (`lib/weather.ts`, `useWeather`): Open-Meteo, called from the
browser, the facility address geocoded by its parts (town first, `countryCode=CO`), else the company
address, else the device position the user shares with "Ver el clima de mi ubicación". Places and the
last forecast (30 min) live in localStorage and `clearTokens()` forgets them. Both Open-Meteo hosts
are in the backend nginx CSP `connect-src`; a new host the browser calls needs the same change there.
The guided tour also follows the operation type (`resolveSteps(isDesktop, operation)`, steps with
`needs`), and the Panel starts it only once the tenant status is known. Its buttons are the app's
(`TourFooter`, mounted by `lib/tourDecor.ts`), never restyled intro.js buttons.

**First-login guide.** `OnboardingGuide` (Panel, admins only) lists the steps profile, users,
facility, derived from the data (`lib/onboarding.ts`) so it disappears by itself; "Ocultar guía"
is stored per user. Its steps lead to `/sedes?nueva=1` and `/usuarios?invitar=1`, which open
the create form once and clear the param.

Those hooks also stamp `facility` on create while a facility is active. Without
it a new record lands unassigned and vanishes from the list it was created in.

Salud Animal is the exception to the shape, not to the rule: a health event's
`facility` is where the animal was on the event's date (filled by the backend from
the animal's location history, never sent by the form), not a scope column, so
`useSaludAnimal` resolves the animals of the facility in Dexie and keeps the
records pointing at them. That mirrors `animal__facility` on the backend, the
filter of the list. The product dose is discounted by the server (`dose_supply`,
converted to the stock's unit with the same rule as `lib/doseToStock.ts`); the
client never calls `decrease-stock` for it and only shows it as a local effect
while offline.

**Finanzas is scoped per tab, because the backend is.** `resumen`, `historico`,
`rentabilidad`, `compras` and `perdidas` reach endpoints that honour
`?facility=`; `FINANCE_TABS` records which ones with `facilityScoped`, and
`FinancePage` reads it to decide whether the `<ScopeBadge>` shows the facility or
"Todas las sedes", printing a notice on the tabs that are always consolidated.

`proveedores` stays consolidated: the supplier endpoint ignores the param by
design: a supplier is contracted company-wide and bought from at any facility, so
`Supplier` has no facility column at all. The facility of a purchase lives on the
purchase.

**Histórico has two histories, the consolidated one and one per facility**, and
they are never mixed (`FinancialStatement.facility` on the backend, `facility` on
each row). `useFinanceStatements` and `useRangeStatement` take the facility from
the header, send it with `withFacility`, load again when it changes and tag what
they loaded with its scope, so rows loaded for one scope are never shown under
another. The records with no facility only count in the consolidated one, so the
facilities do not have to add up to it. Rules that keep it honest:

- **A user limited to some facilities** gets the history of each of their
  facilities and never the consolidated one. On "all facilities" the backend
  answers 403 and `StatementsTab` shows its explanation (no error, no retry, no
  period control), pointing at the picker when there is one; the same for a
  facility that is not theirs. With one of their facilities picked the list and
  the ranges load.
- **Offline** each scope reads its own saved list: the saved read is keyed by
  the url, facility included, and `warmApiCache` saves the consolidated list plus
  one per facility the header can pick (`facilityStatementsUrl`, the same url
  `withFacility` builds). This month and the ranges are recomputed from Dexie
  with the same scope (`currentStatement`, `rangeStatement`).
- **A backend from before the per-facility history** answers 400 to
  `?facility=`. `loadStatements` / `loadRangeStatement` recognise that refusal
  (`isConsolidatedOnlyRefusal`, not any 400: "Sede no encontrada." and the
  range's field errors stay errors), load the consolidated history instead and
  report `consolidatedOnly`; `FinancePage` then labels the tab "Todas las sedes"
  with the "always consolidated" notice. No flag.

`usePurchases` and `useLosses` stamp `facility` on create when one is active,
same as the offline hooks, and honour the value if the caller already set one.
Both serializers accept the field and validate that the facility belongs to the
tenant.
