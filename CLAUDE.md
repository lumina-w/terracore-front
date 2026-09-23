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
request. Run the four scripts locally before pushing. `cd-staging.yml`
re-runs the same four scripts as a gate, then builds the image, scans it with
Trivy (fails on any fixable CRITICAL) and only then pushes it to GHCR tagged
`stg-<full commit sha>`, on every push to `stg`. `cd-production.yml` does the
same, tagged `main-<full commit sha>`, on every push to `main`. Each image gets
exactly one tag, no floating `staging`/`latest`/short-sha tags. `cd-staging.yml`'s
publish job runs in the `staging` GitHub Environment, so its `VITE_*` build-args
and `TERRACORE_BACK_DISPATCH_TOKEN` resolve through that environment's own
secrets. `cd-production.yml`'s publish job does **not** declare an
`environment: production` pin: the `production` Environment has a protection
rule that rejects the job outright (fails in 0s, no runner assigned) — unlike
`staging`, which works fine pinned. Its secrets already come from the
repo-level ones regardless of any environment pin, so the pin only cost an
outage. Don't re-add it without first fixing or confirming that rule in
Settings → Environments → production.

## Git flow

Release flow is `dev -> stg -> main`; PRs never go directly from `dev` to
`main`. `.github/workflows/validate-pr-base.yml` enforces the direction of that
flow in CI: a PR into `stg` must come from `dev`, a PR into `main` must come
from `stg`, and the base must be one of `dev`, `stg` or `main`. Anything else
is rejected.

The one exception: a PR into `stg`/`main` from a branch other than
`dev`/`stg` still passes if its tree is byte-identical to `dev`/`stg`
(`git diff --quiet origin/<dev|stg> <head-sha>`). `dev` and `stg` are
protected, so when a promotion PR has a real merge conflict, the only way to
resolve it is a dedicated branch cut from `dev`/`stg` with the conflict fixed
locally — pushing the fix to `dev`/`stg` itself is not possible. The content
check keeps that path from also being a loophole for skipping a stage.

The check says nothing about branch prefixes. **Any** head branch may target
`dev` and the check passes, so `feature/*`, `fix/*`, `chore/*` and the rest
targeting `dev` is convention (see git log), not enforcement.

`.github/workflows/promote-dev-to-stg.yml` opens the `dev -> stg` PR daily (10:00 UTC, 05:00 Colombia) and squash-merges it once the required checks pass. It needs a `PROMOTE_TOKEN` repo secret (PAT or GitHub App token; the default `GITHUB_TOKEN` cannot trigger PR checks). `stg -> main` stays manual.

`.github/workflows/automerge-dev.yml` does the equivalent one stage earlier: it arms squash auto-merge on every non-draft PR into `dev` that comes from a branch of this repo and is not Dependabot's, so a green PR lands with no human step. See "Claude workflow" below for what that does and does not authorize.

`.github/workflows/delete-merged-branches.yml` cleans up after it: every 12 hours (04:30 and 16:30 UTC, away from the 10:00 promotion run) it deletes the remote branches whose PR was merged into `dev`. It skips `dev`, `stg`, `main`, the default branch, protected branches, fork branches, branches with an open PR and any branch whose tip moved past the merged PR's head. "Automatically delete head branches" (Settings → General) is on, as in `terracore-back`. It kept the branches of #119 to #125 because those were merged while `automerge-dev.yml` still used `GITHUB_TOKEN` (see "Claude workflow"); the sweep catches branches like those and anything else the setting misses. Run it by hand from Actions with `dry_run` to list what it would delete without deleting it.

The check runs on `opened`, `edited`, `synchronize` and `reopened`, and reads
the base from the event payload. Retargeting a PR to `main` and back to `dev`
therefore leaves a red run behind: re-running that job replays the old payload,
so clear it by editing the PR (title or description) to fire a fresh `edited`
event.

**Branch naming**: `<type>/<short-kebab-description>`. Allowed types:
`feature`, `fix`, `chore`, `refactor`, `docs`, `test`, `security`. The history
also has `feat/`, `ci/`, `style/` and `build/`, which are not allowed types:
use `feature/` for new work.

**Commit messages** follow Conventional Commits:
`<type>(<scope>): <imperative summary>`, e.g. `feat(ui): add the Cultivos
module and the operation-type axis`, `fix(auth): drop DB-ready gate from
SyncProvider mount condition`. The scope is mandatory, messages are in
English, lowercase after the colon, no trailing period, under ~72 characters,
no em-dash (U+2014).

- Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`,
  `ci`, `chore`, `revert`.
- Scopes: `api`, `ui`, `db`, `auth`, `ci`, `deploy`, `docs`, `config`,
  `tests`, `security`, `deps`, `core`.

`.github/workflows/commit-lint.yml` runs commitlint on every push, to any
branch, checking only the pushed commits against `.commitlintrc.json`. That
config only extends `@commitlint/config-conventional`, so it does not enforce
the mandatory scope or the closed lists: Claude applies them by hand.

**Claude workflow.** Claude may commit, push and open pull requests in this
repo, but only through this flow, with one branch and one PR per task:

1. `git fetch`, then create the task branch from an up-to-date `dev` (never
   from `stg` or `main`), named as described above.
2. Commit on that branch following the commit convention above, run the done
   criteria first, and push only that branch.
3. Open the PR with base `dev`, not as a draft. Merging into `dev` is squash
   only.
4. Promotion is also PR-only, one stage at a time: `dev -> stg`, then
   `stg -> main`. Never open a PR that skips a stage.
5. Never push directly to `dev`, `stg` or `main`. Every change reaches them
   through a PR.

Claude does not need permission to commit, push or open the PR: this flow is
the standing authorization, and it holds for the autonomous dev agent
(`claude.yml`) and for an interactive run alike. That authorization is layered,
and each layer can only narrow the one above it:

| Layer | Where | What it sets |
|---|---|---|
| 1 | `~/.claude/CLAUDE.md` (the user's machine, not in the repo) | cross-repo defaults: language, branching, commit and PR format |
| 2 | global hooks (the user's machine, not in the repo) | what runs or is blocked before a tool call |
| 3 | this `CLAUDE.md` | the rules of this repo, which win over layer 1 where they overlap |
| 4 | `.github/workflows/claude.yml` | the dev agent's own `--allowedTools` allowlist, which is the hard ceiling for a run triggered by the `dev-ft-ready` label |

**The merge into `dev` is automatic, the promotions are not.**
`.github/workflows/automerge-dev.yml` arms GitHub auto-merge (squash) on every
non-draft PR into `dev` that comes from a branch of this repo and is not
Dependabot's, with no label and no human step. Branch protection still holds it: the PR merges only once
the required checks are green. A red check leaves the PR open. Claude never
merges a PR into `dev` by hand; it opens the PR and lets the checks decide.

`dev -> stg` and `stg -> main` are the opposite, with no exception: green
checks authorize nothing there. Only the user merges a promotion PR, and green
checks on it are a precondition, never a trigger. Claude never merges into
`stg` or `main`, and never asks GitHub to. The daily `dev -> stg` PR that
`promote-dev-to-stg.yml` opens and merges is that workflow's own scheduled job,
not something Claude may stand in for.

Two kinds of PR are left out of auto-merge on purpose:

- **Fork PRs**: an outside branch would otherwise merge itself into `dev`.
- **Dependabot PRs** (author `dependabot[bot]`): a dependency bump is the one
  change nobody on the team wrote, so it stays open until the user reviews and
  merges it by hand. The job checks the PR author
  (`github.event.pull_request.user.login`), not `github.actor`: the actor is
  whoever fired the event, so a person reopening a Dependabot PR would
  otherwise arm it. It does not exclude every bot either
  (`user.type == 'Bot'`), because a PR the `claude.yml` agent opens can carry a
  bot author and must still merge on its own.

Everything else merges with 0 approvals once CI is green, including a PR nobody
read. That is the accepted trade-off of this setup, not an oversight.

`automerge-dev.yml` and `delete-merged-branches.yml` are byte-identical in
`terracore-front` and `terracore-back`. A change to either one goes to both
repos in the same task.

`automerge-dev.yml` arms auto-merge with the `PROMOTE_TOKEN` secret, not with
the workflow's `GITHUB_TOKEN`. A merge armed with `GITHUB_TOKEN` is made by
`github-actions[bot]`, and GitHub starts no workflow for what that token does:
while it used that token (#119 to #125), no merge into `dev` ran `codeql.yml`,
`security.yml` or `commit-lint.yml` on push, and "Automatically delete head
branches" left the head branch behind. With `PROMOTE_TOKEN` the merge is made
by the token's owner, the same as a manual merge like back #161, which ran
those workflows and whose branch was deleted on merge. If the secret is
missing the job fails with an explicit error and the PR stays open.

The workflow needs "Allow auto-merge" enabled in Settings → General. Without
it, `gh pr merge --auto` fails and the run turns red while the PR stays open.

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

`App.tsx` holds all routes. Two guards:
- `ProtectedRoute` — requires `token` from `useAuth()`, else redirects to `/ingresar`
- `PublicRoute` — redirects to `/panel` if already authenticated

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
with `PLAN_BLOCKED_MSG` ("Mejora a Profesional"). Herramientas, Sedes and the
export button live on this axis, and so do the Finanzas tabs, which resolve
theirs from `summary.plan_level` in `tabs.ts`.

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
Cultivos does not, and it is not an oversight: `backend/sync/views.py` does not
carry the model, so a local `crops` table would be filled by nothing and drained
into nothing. It reads straight from `/api/v1/crops/` with `withFacility()`, the
way `facilities/` and `finance/` do.

If crops ever join `_MODELS` on the backend, that is the moment to move it, not
before.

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
`/production/`, `/inventory/supplies/`, `/inventory/tools/`, `/health/vaccines/`,
`/finance/summary/`, `/finance/batch-costs/`, `/finance/purchases/` and
`/finance/losses/`. Two do not:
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
