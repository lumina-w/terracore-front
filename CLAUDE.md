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

## CI runner: ephemeral `[self-hosted, build, lumina-w]`

CI and automation jobs run on ephemeral JIT runners of the `lumina-w` org on the build VPS
(VPS A). One listener (`gha-listener-lumina-w.service`, system user `gha-runner`, rootless
Docker) registers a single-use runner per job inside a `--rm` container with no volumes, no
host Docker socket, `cap-drop ALL` and `no-new-privileges`. One job at a time: jobs from every
repo in the org share one queue. The shared workflows in `lumina-w/agents` get the runner
through their `runner-label: '["self-hosted", "build", "lumina-w"]'` input.

| Moved to `[self-hosted, build, lumina-w]`                                                                                                      | Still on `ubuntu-latest`                                        | Why                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `ci.yml` → `lint-build-test`, `gitleaks`; `cd-*.yml` → `lint-build-test`; `security.yml`; `codeql.yml`; `pr-title.yml`, `validate-pr-base.yml` | `ci.yml` → `docker-build`; `cd-*.yml` → `docker-publish`        | Image build: pending the kaniko design (builds without a Docker daemon) |
|                                                                                                                                                | `commit-lint.yml`                                               | `wagoid/commitlint-github-action` is a container action (`docker run`)  |
|                                                                                                                                                | `promote-dev-to-stg.yml`                                        | Uses the `gh` CLI, which the runner image does not ship                 |
|                                                                                                                                                | `automerge-dev.yml`, `delete-merged-branches.yml`, `claude.yml` | The shared workflow in `agents` has no `runner-label` input yet         |

A job can only move to the ephemeral runner if it needs no Docker daemon (`services:`,
`container:`, actions that `docker run`, image builds) and no `sudo`/`apt-get`.

## Git flow

<!-- shared-git-flow:start -->

### Shared git flow

This section is identical in the eight Lúmina W repos: `terracore-back`, `terracore-front`, `terracore-page`, `okroot-back`, `okroot-front`, `okroot-page`, `luminaw-page` and `blog-w`. Change it in all eight in the same task, or not at all.

**Branches.** Flow `dev -> stg -> main`. Every task starts from an up-to-date `dev`, never from `stg` or `main`, on a branch named `<type>/<short-kebab-case-description>`. Types: `feat`, `fix`, `chore`, `refactor`, `docs`, `test`, `security`. Dependabot's `dependabot/` branches are exempt. Branch names are a convention: no CI check enforces them.

**Commits and PR titles.** Conventional Commits: `<type>(<scope>): <imperative summary>`, in English, lowercase after the colon, no trailing period, at most 72 characters, no em-dash (U+2014). The scope is mandatory.

- Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.
- Scopes: `api`, `ui`, `db`, `auth`, `ci`, `deploy`, `docs`, `config`, `tests`, `security`, `deps`, `core`, `seo`, `a11y`.

`.commitlintrc.json` enforces both lists, the mandatory scope and the length. `commit-lint.yml` checks every pushed commit and `pr-title.yml` checks the PR title, which is what lands on the base branch after the squash merge. No tool checks the em-dash rule: apply it by hand. Where a repo has a `.github/dependabot.yml`, its commit prefixes are `chore(deps)` for packages and images and `chore(ci)` for GitHub Actions, so its PRs pass the same checks.

**Pull requests.** Base `dev`, not a draft, one branch and one PR per task. The body is in English with `## What`, `## Why`, `## Test plan` and `## Not verified`; only tick a test-plan item that was actually run, naming the command and its result. Promotion is PR-only and one stage at a time, `dev -> stg` then `stg -> main`, and `validate-pr-base.yml` rejects any other base and head pair. The one exception is a head whose tree is identical to `dev` or `stg` (`git diff --quiet`), the only way to resolve a promotion conflict while both branches are protected. That check reads the base from the event payload, so after retargeting a PR, edit its title or body to fire a fresh `edited` event instead of re-running the old job.

**Claude.** Claude may commit, push and open the PR without asking: this flow is the standing authorization, for the autonomous dev agent (`claude.yml`) and interactive runs alike. Four layers apply, each one only narrowing the one above it:

1. `~/.claude/CLAUDE.md` on the user's machine: cross-repo defaults.
2. Global hooks on the user's machine: what runs or is blocked before a tool call.
3. This repo's `CLAUDE.md`, which wins over layer 1 where they overlap.
4. The `claude_args` of `claude.yml` (its `--allowedTools` list, where it has one), the hard ceiling for the autonomous run its label triggers.

Claude never pushes directly to `dev`, `stg` or `main`, never merges a PR into `dev` by hand and never merges into `stg` or `main`.

**Merging into `dev` is automatic.** `automerge-dev.yml` arms squash auto-merge on every non-draft PR into `dev` from a branch of this repo, with no label and no human step. Branch protection holds the merge until the required checks are green and the branch is up to date; a red check leaves the PR open. Two kinds of PR are left out on purpose. Fork PRs, so an outside branch cannot merge itself. Dependabot PRs (author `dependabot[bot]`), which wait for the user to review and merge them. The job reads the PR author, not `github.actor`, which changes when someone reopens the PR, and it does not exclude every bot, since a PR opened by the `claude.yml` agent can have a bot author. Everything else merges with 0 approvals once CI is green, including a PR nobody read: that is the accepted trade-off.

Auto-merge is armed with the `PROMOTE_TOKEN` secret, not with the workflow's `GITHUB_TOKEN`. A merge armed with `GITHUB_TOKEN` is made by `github-actions[bot]`, and GitHub starts no workflow for what that token does: no `push` workflow ran on `dev` and the head branch was not deleted. With `PROMOTE_TOKEN` the merge is made by the token's owner, like a manual merge. If the secret is missing, the job fails with an explicit error and the PR stays open.

**Promotions.** `dev -> stg`: `promote-dev-to-stg.yml` opens the PR daily at 10:00 UTC (05:00 Colombia) and merges it once the required checks pass. It opens and merges with the same `PROMOTE_TOKEN`, but waits on the checks with the workflow's own `GITHUB_TOKEN` (`checks: read`, `statuses: read`, `actions: read`): a fine-grained token cannot be granted read access to checks, so `gh pr checks` fails with it and the PR stays open. GitHub may start the scheduled run hours late. Outside that scheduled job, only the user merges it. `stg -> main`: always merged by the user, by hand, with no exception; green checks are a precondition, never a trigger.

**Branch cleanup.** "Automatically delete head branches" is on. On top of it, `delete-merged-branches.yml` runs every 12 hours (04:30 and 16:30 UTC) and deletes the branches of PRs merged into `dev`, skipping `dev`, `stg`, `main`, the default branch, protected and fork branches, branches with an open PR and any branch whose tip moved past the merged PR's head. Run it by hand from Actions with `dry_run` to list what it would delete.

**Shared files.** `automerge-dev.yml`, `commit-lint.yml`, `pr-title.yml`, `validate-pr-base.yml`, `delete-merged-branches.yml`, `promote-dev-to-stg.yml` and `.commitlintrc.json` are byte-identical in the eight repos. What differs per repo is `ci.yml`, which runs that stack's gates on every PR (see this repo's done criteria), and the list of required checks in branch protection.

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
