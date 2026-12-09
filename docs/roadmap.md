# Roadmap

Pending work on this repository. Each item says what is missing and who it depends on; a closed item is deleted (its history stays in git and the pull requests).

## Contents

<!-- toc -->
- [Product decisions](#product-decisions)
- [Pending](#pending)
- [Later](#later)
- [AI assistant (pending)](#ai-assistant-pending)
- [Engineering standards adoption (audit 2026-12-07)](#engineering-standards-adoption-audit-2026-12-07)
  - [Repo settings and metadata](#repo-settings-and-metadata)
  - [1. Agent and git flow text](#1-agent-and-git-flow-text)
  - [2. Enforcement layers](#2-enforcement-layers)
  - [4. Pull request flow into dev](#4-pull-request-flow-into-dev)
  - [5. Promotion and release](#5-promotion-and-release)
  - [6. Delivery](#6-delivery)
  - [7. Container dependencies](#7-container-dependencies)
  - [8. AI agents](#8-ai-agents)
  - [10. Environment](#10-environment)
  - [Documentation standard](#documentation-standard)
  - [Security testing](#security-testing)
<!-- tocstop -->

## Product decisions

Product-wide decisions (pricing, business, owner decisions) are tracked in `terracore-back`, `docs/roadmap.md`, "Product". The documents cited by name (`open-findings`, `product`) live in `lumina-w/luminaw-os-back`, `docs/products/terracore/`. Only the decisions that change this repository are listed here.

- [ ] **Open decision: vaccines without the Veterinarian position**: let an Administrator register vaccines without the Veterinarian position. Today only the Veterinarian position can, and the guide invites the user to contact the team (`product`, Animal health). Repos: `terracore-front` and `terracore-back`, if decided. Owner's decision, 2026-10-03: stays open.
- [ ] **Open decision: export from the lock screen of a cancelled account**: let the admin's lock screen of a cancelled account lead to the export (today only the other roles reach the button). See `open-findings`, "Data retention and export". Depends on: the owner.

## Pending

- [ ] **WhatsApp option in the notification preferences** (blocked by business verification in Meta). Sending and the delivery webhook are built in `terracore-back`, but production waits for the business and phone number verification in Meta Business (`WHATSAPP_ENABLED=False` by default; owner steps in `terracore-back`, `docs/roadmap.md`). Meanwhile the option stays disabled in `NotificationPreferencesModal` with the tooltip *"Pronto estará disponible"*; enable it when the backend is live.
- [ ] **"Probar X plan" redirect from the user profile**: blocked until the three subscription plans are fully built. When the user picks "Probar X plan" from their profile, send them to the Subscription module with a URL fragment `#` that lands on the recommended plan's section. Do not implement until the dependency is met.
- [ ] **Import decimals**: the decimal comma of the animal weight was fixed (#250), but the decimal defects of the other amounts remain (`open-findings`, "CSV import corrupts numbers silently"). Repos: `terracore-front` and `terracore-back`.
- [ ] **Open [CRITICAL] items of the 2026-10-02 audit** that touch this client (detail in `open-findings`, High priority):
  - The facility access screen did not change after back #281 (removing a scoped user's last facility now leaves them with none).
  - Push order between models and duplicates from a lost response: they need a change in the client or in the `/sync/` protocol (front and back).
- [ ] **Financial history per facility, open part**: a scoped user on a single-facility account has no selector to reach their history, no backfill of earlier months, rows of a deleted facility. See `open-findings`, "Financial history per facility". Repos: `terracore-front` and `terracore-back`.
- [ ] **Sessions, open part**: unencrypted tokens in the browser, among the items left after closing sessions on password change. See `open-findings`, "Sessions and roles". Repos: `terracore-front` and `terracore-back`.
- [ ] **Module table and icon consistency** (owner's UI review, 2026-11-25). Applies to every module:
  - Tools (Herramientas): the icon and its color adapt to the tool's type or name, as in the other modules.
  - The ID column is as wide as its content. The name column is as wide as its content and wraps to at most two lines, never three.
  - Amount columns (cost, prices and similar) show their numbers in bold with one distinct color for expense, income, positive and negative.
  - Every other column is plain text: no chips and no colored text. The exceptions keep their chip or color: condition, health, status and movement. The history type column in Production is plain text, without a chip.
- [ ] **Animals written off (Dados de baja)**: one column shows "Saludable" next to "Baja: venta". Find out why both values share the column and split or fix it.
- [ ] **Animal health (Salud animal)**:
  - Alerts: upcoming vaccinations in two columns on desktop and one on tablet and mobile.
  - "Por animal" table: show "Name / ID" in one column, the type without the ID, and the animal's status as the first column. Explain to the owner which column the "dose status" refers to.
  - History table: no standalone ID column, use "Name / ID". The type column keeps its chip; no other column has one.
- [ ] **Two open PRs edit roadmap files that no longer exist on `dev`.** #274 (`docs/move-internal-docs-ai-roadmap`) edits `docs/roadmap-2026-12-03.md` and #269 (`docs/product-catalog-roadmap`) edits `docs/roadmap-2026-10-19.md`; #406 replaced both with `docs/roadmap.md`. Port whatever they still add (doc link updates, the live product catalog plan) into `docs/roadmap.md` or the docs they touch, then close them. The main checkout of this repo sits on #274's branch with six uncommitted files (`.env.example`, `CLAUDE.md`, `README.md`, `docs/API_INTEGRATION.md`, `docs/SETUP.md`, `vite.config.ts`): decide whether they belong to #274 before switching it back to `dev`.

## Later

- [ ] **Cattle reproductive control**: track the age of heifers to know when they are ready for service with the bull, plus the associated reproductive control. Needs the backend model first (`terracore-back`, `docs/roadmap.md`). No committed date.

## AI assistant (pending)

Chat UI of the app assistant, from the TerraCore AI assistants proposal. Not implemented; do not announce publicly as available. The backend part (models, tools, consent, limits) is in `terracore-back`, `docs/roadmap.md`, "AI assistant".

- Availability per plan: Semilla has no assistant (the backend answers 403 and the chat is hidden); Profesional and Enterprise get it.
- React chat component inside the app, visible according to `useModuleAccess`.
- Consent modal for the admin: link to the third-party processing terms, accept or reject.
- Non-admin users without consent: chat disabled with the notice "the administrator must turn it on".
- Revocation from the settings (admin only).
- "Generar PDF" button in Finance.
- Visible usage counter and a clear message on reaching the limit (the backend answers 429).

## Engineering standards adoption (audit 2026-12-07)

Read-only audit of this repository against engineering-standards v1.14.1, taken on 2026-12-08 (UTC), rechecked on 2026-12-09 against `origin/dev`. Each item is a gap to close, normally through the repository's `Adopt engineering-standards` issue. Branch protection details (reviews, admins, push allowlist) could not be read and are not listed.

### Repo settings and metadata

- [ ] **License**: `NOASSERTION`; LICENSE not the template text.
- [ ] **Required checks**: confirm that branch protection on `dev`, `stg` and `main` requires the `ci / ...` names (`ci / Lint, build & test`, `ci / Docker build (frontend)`, `ci / gate`) and `pr-title / PR title (Conventional Commits)`; with the old bare names the check never resolves. Not verified (needs the owner's admin access). Depends on: the owner.

### 1. Agent and git flow text

- [ ] **`AGENTS.md`**: Missing.
- [ ] **`CLAUDE.md` imports**: imports only `@.claude/shared-git-flow.md`; no `@AGENTS.md`/`@.agents/agent-standard.md`.

### 2. Enforcement layers

- [ ] **Layer 1 hooks**: No `@lumina-w/dev-standards` in `package.json`, no `prepare`, no devcontainer.
- [ ] **Code owner review on dev**: repo-sync: "waiting for a CODEOWNERS that covers /.github/workflows/"; CODEOWNERS is `* @wavival`.

### 4. Pull request flow into dev

- [ ] **commitlint config current**: `dev-standards-ref: v0.6.0` (no `release` scope).
- [ ] **validate-pr-base**: No `auto_merge_enabled` type.
- [ ] **CODEOWNERS template**: `* @wavival`.
- [ ] **Claude Code Review**: Fails on automerge-bot promotion PR (cross-cutting 1).

### 5. Promotion and release

- [ ] **Promotion merging**: Run `47946089995` failed (Claude Code Review fail); PR #365 still open.
- [ ] **stg/main workflows**: stg `engineering-standards@v0.26.0`, main `agents@v4`.
- [ ] **release.yml + images job**: Missing; no tags.

### 6. Delivery

- [ ] **CD via `shared-cd-docker-publish.yml`**: `cd-production.yml` calls it (tag-prefix main, dispatch to back) but `cd-staging.yml` is a local copy with Trivy `CRITICAL` only. Neither passes `target: runtime` (no such stage).
- [ ] **CD reruns tests on host**: Both CD files run `npm ci`, format, lint, test, build on the runner (`lint-build-test`), against container standard rule 6.
- [ ] **CD health**: `cd-production.yml` failed on main in 3 of the last 4 runs at audit time (`47554165540`, `47550416418`, `46723441222`); `47554165540` ends with "API rate limit exceeded".
- [ ] **Deploy on VPS, DEPLOY_ENABLED gating**: Deploy happens in back via `repository_dispatch`; no `DEPLOY_ENABLED_*` gating there.

### 7. Container dependencies

- [ ] **Four stages**: `Dockerfile` has `build` and `final` only.
- [ ] **pnpm + `pnpm-lock.yaml`**: `npm ci`, `package-lock.json`, no `packageManager`.
- [ ] **Non-root + HEALTHCHECK**: No `USER`, no `HEALTHCHECK`.
- [ ] **CI in `dev` image**: No `test-image-target`; `ci / Checks (in image)` skipped.
- [ ] **devcontainer**: Missing.

### 8. AI agents

- [ ] **Adopt issue**: #356, 7 sections pending; stale PRs #340 and #290 still open.

### 10. Environment

- [ ] **Ports/hostnames**: `vite.config.ts` sets no `server.port` (default 5173; standard app port 5176) and proxies `/api` to `127.0.0.1:8000` (api is 8003).

### Documentation standard

- [ ] **README**: `# TerraCore • Frontend`; not template; title/description mismatch.
- [ ] **AGENTS.md / SECURITY.md / CHANGELOG.md**: All missing.
- [ ] **CONTRIBUTING.md at root**: Only `docs/CONTRIBUTING.md` (its "Branches and commits" is identical to template).
- [ ] **`docs/architecture.md`**: Only `docs/ARCHITECTURE.md` (case differs; docs_check reports missing).
- [ ] **Table of contents**: 11 files missing at audit time (CLAUDE.md, README.md, components-spec.md, molecules-spec.md, organisms-spec.md, docs/*).

### Security testing

- [ ] **DAST**: No caller.
