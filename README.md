# TerraCore • Frontend

> Production-grade React SPA for agricultural management in Colombia.
> Tenant-isolated dashboard for farm operations: animals, crops, inventory,
> production, health, finance, analytics. Offline-first (Dexie + sync),
> JWT auth + Google OAuth.

Last updated: 2026-10-04

[![Live Demo](https://img.shields.io/badge/Live%20Demo-app.terracoreapp.co-brightgreen)](https://app.terracoreapp.co/ingresar)

## Table of Contents

- [Stack](#stack)
- [Local Setup](#local-setup)
  - [npm Scripts](#npm-scripts)
- [Product rules worth knowing](#product-rules-worth-knowing)
- [Environment Variables](#environment-variables)
- [Architecture](#architecture)
- [Routes](#routes)
- [Deployment](#deployment)
- [SEO & A11y](#seo--a11y)
- [Performance](#performance)
- [Troubleshooting](#troubleshooting)
- [License](#license)
- [Contact](#contact)

## Stack

| Layer        | Choice                                                                            |
| ------------ | --------------------------------------------------------------------------------- |
| Build        | Vite 8, TypeScript 6 (strict)                                                     |
| UI           | React 19, React Router 7, Tailwind 4                                              |
| Charts       | Recharts 3                                                                        |
| Icons        | lucide-react                                                                      |
| Auth         | @react-oauth/google, JWT (localStorage)                                           |
| Offline      | Dexie (IndexedDB) + outbox + `/sync/`, `vite-plugin-pwa` (Workbox service worker) |
| Import files | `read-excel-file` (`.xlsx`, loaded on demand) beside the CSV reader               |
| Utilities    | clsx, class-variance-authority, tailwind-merge                                    |
| Linting      | ESLint 10 + typescript-eslint                                                     |
| Hosting      | Docker + nginx on the Hostinger VPS (image in GHCR)                               |

Tailwind v4 is configured via `@tailwindcss/vite`: no `tailwind.config.js`.

## Local Setup

```bash
git clone git@github.com:lumina-w/TerraCore-App-Frontend.git
cd TerraCore-App-Frontend
npm install
cp .env.example .env.local
# edit .env.local with your values
npm run dev   # http://localhost:5173
```

Node ≥ 20. Backend must be running at the address set in `vite.config.ts` proxy target.

### npm Scripts

| Script                  | What it does                                |
| ----------------------- | ------------------------------------------- |
| `npm run dev`           | Vite dev server with HMR                    |
| `npm run build`         | tsc type-check + vite build → `dist/`       |
| `npm run lint`          | ESLint, zero-warnings target                |
| `npm run preview`       | Serve production build locally              |
| `npm run test`          | Vitest: run all tests once                  |
| `npm run test:watch`    | Vitest: watch mode                          |
| `npm run test:coverage` | Vitest: coverage report (V8)                |
| `npm run type-check`    | `tsc -b --force`: verifica tipos sin emitir |
| `npm run format`        | Prettier: formatea `src/`                   |
| `npm run format:check`  | Prettier check (CI runs it)                 |

## Product rules worth knowing

- **A facility is mandatory to create.** Animales, Cultivos, Insumos, Herramientas, Producción and the purchases and losses of Finanzas (and every CSV/Excel import) refuse to save without one, online or offline. The first-login guide on the Panel (admins) leads a new account through profile, users and facility.
- **Import from CSV or Excel (.xlsx).** Every import modal reads either format through `readImportFile()`; type is decided by content, with size, row and column caps.
- **Semilla does not export CSV.** The export button only renders when the plan sells it (Profesional and up).
- **Offline production batches** discount the supplies on the device with a provisional overlay (`local_effects`), shown in Insumos and the Panel and never applied twice when the batch syncs.
- **Crop types** include Hortalizas (`HOR` code prefix).
- **Admins cannot modify another admin** (the Usuarios screen hides those actions; the backend refuses them).
- **WhatsApp notification preferences** open in a modal from Notificaciones (`/actividad?preferencias=1`; the old `/actividad/preferencias` redirects there); sending is done by `terracore-back`. The same modal turns on device (Web Push) notifications: `public/sw-push.js` is imported into the Workbox service worker and `src/lib/webPush.ts` subscribes the browser.

## Environment Variables

All client-exposed vars must be `VITE_`-prefixed (Vite-enforced).

| Variable                      | Required | Example                          | Notes                                                        |
| ----------------------------- | -------- | -------------------------------- | ------------------------------------------------------------ |
| `VITE_API_URL`                | Yes      | `https://terracoreapp.co/api/v1` | Backend base URL (prod)                                      |
| `VITE_GOOGLE_OAUTH_CLIENT_ID` | Yes      | `664259589527-...`               | Google Cloud Console OAuth client                            |
| `VITE_WOMPI_PUBLIC_KEY`       | Yes      | `pub_test_...`                   | Wompi key for card tokenization (`pub_prod_*` in production) |
| `VITE_WOMPI_BASE_URL`         | Yes      | `https://sandbox.wompi.co/v1`    | Wompi API base URL                                           |

Copy `.env.example` to `.env.local` for local overrides. In dev, `/api` requests are proxied by Vite to `http://127.0.0.1:8000` (see `vite.config.ts`).

## Architecture

Feature-based module structure. Each domain owns its pages, services, types. Cross-cutting code lives in `shared/`, `hooks/`, `lib/` or `services/`. Features do import each other, always towards the domain that owns the data (see `docs/ARCHITECTURE.md`).

```
src/
├── App.tsx                    # BrowserRouter + route guards (ProtectedRoute / PublicRoute)
├── main.tsx
├── components/
│   ├── billing/               # Account banner, blocked screen, subscription cancel
│   ├── dashboard/             # Dashboard-specific charts / widgets
│   ├── layout/
│   │   ├── AppLayout.tsx      # Shell: sidebar (desktop) + header + account banner
│   │   ├── FacilitySelector.tsx # Active facility picker (header)
│   │   ├── ProtectedRoute.tsx # Session guard
│   │   ├── PlanRoute.tsx      # Plan guard (renders ProtectedRoute inside)
│   │   ├── OperationRoute.tsx # Operation-type guard (animals, crops, animal health)
│   │   ├── AdminRoute.tsx     # Admin-role guard (/usuarios)
│   │   ├── MobileNav.tsx      # Bottom menu (below lg)
│   │   └── SidebarNav.tsx     # Collapsible sidebar (lg and up)
│   ├── molecules/             # input-group, segmented, modals, KPI cards, charts
│   ├── shared/                # Modals, pagination, ScopeBadge, offline banner,
│   │                          # FacilityRequiredModal, OnboardingGuide, CsvImportModal
│   └── ui/                    # button, checkbox, input, label, icon
├── context/
│   ├── auth-context.tsx       # AuthProvider + useAuth
│   ├── facility-context.tsx   # Active facility + useActiveFacility
│   └── SyncContext.tsx        # Offline sync state
├── features/
│   ├── animales/              # page + service + types
│   ├── cultivos/              # page + service + types (offline-first, like animales)
│   ├── auth/                  # login, forgot-password, reset-password, accept terms
│   ├── billing/               # subscription page + service
│   ├── dashboard/             # page only
│   ├── facilities/            # sedes: page + detail/edit/access modals + service + types
│   ├── finance/               # tabbed page + service + types (depth by plan)
│   ├── herramientas/          # page + service + types
│   ├── insumos/               # page + service + types
│   ├── notifications/         # activity page + preferences modal (WhatsApp, Web Push)
│   ├── produccion/            # page + service + types
│   ├── salud-animal/          # page + service + types
│   └── usuarios/              # page + service + types
├── hooks/                     # useAnimales, useInsumos, useHerramientas, ...
├── lib/
│   ├── utils.ts               # cn() helper
│   ├── plan.ts                # Plan entitlement checks (case-insensitive)
│   ├── db.ts, outbox.ts, sync.ts, offlineMutation.ts, seed.ts  # Offline layer (Dexie)
│   ├── localEffects.ts        # Cross-module effects on the device (provisional stock)
│   ├── facilityGuard.ts, importFile.ts, onboarding.ts  # Mandatory facility, CSV/.xlsx reader, first-login guide
│   └── wompi.ts               # Payment gateway integration
└── services/
    └── auth.ts                # getAuthHeader(), fetchWithAuth(), token storage
```

### Adding a Feature

1. Create `src/features/<name>/` with `<name>-page.tsx`, `<name>Service.ts`, `types.ts`
2. Add `src/hooks/use<Name>.ts` for state + CRUD (`{ data, loading, error, create, update, remove }`)
3. Add route in `App.tsx` inside the `AuthenticatedShell` group (it already wraps `AppLayout` and `ProtectedRoute`)
4. Add nav link in `src/components/layout/navigation.ts` (feeds both the sidebar and the bottom menu)

### Auth

Tokens stored in `localStorage` (the session is always persistent) as `tc_access` (JWT) and `tc_refresh`. Use `getAuthHeader()` from `src/services/auth.ts` in every authenticated fetch. `fetchWithAuth()` injects the header and transparently retries once after a token refresh on 401. If refresh fails, tokens are cleared and the user is redirected to `/ingresar`.

Route guards (full table in `docs/ARCHITECTURE.md`):

- `ProtectedRoute`: requires `token`; also enforces `/cambiar-clave` redirect when `mustChangePassword` is set, and `/aceptar-terminos` when `termsRequired` is set
- `PublicRoute`: redirects to `/panel` if already authenticated
- `PlanRoute`: checks the tenant's plan (`tools`, `finance`, `facilities`); renders `ProtectedRoute` inside, and sends to `/panel` with an upgrade notice when the plan does not include the module
- `OperationRoute`: checks what the tenant produces (`animals`, `crops`, `healthAnimals`), independent of the plan
- `AdminRoute`: checks the admin role (only `/usuarios` today); wrap it in `ProtectedRoute`

## Routes

| Path                      | Component                                                              | Guard                                                            |
| ------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `/`                       | → `/ingresar` redirect                                                 | -                                                                |
| `/ingresar`               | LoginPage                                                              | Public                                                           |
| `/panel`                  | DashboardPage                                                          | Protected                                                        |
| `/animales`               | AnimalesPage                                                           | OperationRoute (`animals`)                                       |
| `/insumos`                | InsumosPage                                                            | Protected                                                        |
| `/cultivos`               | CultivosPage                                                           | OperationRoute (`crops`)                                         |
| `/herramientas`           | HerramientasPage                                                       | PlanRoute (`tools`)                                              |
| `/produccion`             | ProduccionPage                                                         | Protected                                                        |
| `/salud-animal`           | SaludAnimalPage                                                        | OperationRoute (`healthAnimals`)                                 |
| `/usuarios`               | UsuariosPage                                                           | AdminRoute (`?invitar=1` opens the invite form)                  |
| `/sedes`                  | FacilitiesPage                                                         | Protected, writes admin-only (`?nueva=1` opens the create form)  |
| `/sedes/permisos`         | redirect to `/sedes?accesos=1`                                         | Old link: facility access is now an admin-only modal of `/sedes` |
| `/finanzas`               | FinancePage                                                            | PlanRoute (`finance`)                                            |
| `/suscripcion`            | BillingPage                                                            | Protected                                                        |
| `/actividad`              | NotificationsPage                                                      | Protected                                                        |
| `/actividad/preferencias` | Redirect to `/actividad?preferencias=1` (NotificationPreferencesModal) | Protected                                                        |
| `/cambiar-clave`          | ChangePasswordPage                                                     | Protected                                                        |
| `/aceptar-terminos`       | AcceptTermsPage                                                        | Protected (where `ProtectedRoute` sends `termsRequired`)         |
| `/reset-password`         | ResetPasswordPage                                                      | -                                                                |
| `/aceptar-invitacion`     | AcceptInvitationPage                                                   | Public                                                           |
| `/*`                      | NotFound                                                               | -                                                                |

## Deployment

Automatic on every push to `stg` (staging) and `main` (production), to the Hostinger VPS.

1. `cd-staging.yml` / `cd-production.yml` gate on format, lint, test and build, then build the Docker image (`Dockerfile`, nginx serving `dist/`), scan it with Trivy and push it to GHCR
2. `terracore-back`'s `deploy-on-dispatch.yml` pulls that image digest and restarts the container on the VPS
3. The four `VITE_` vars from the table above are GitHub Actions secrets passed as Docker build-args
4. SPA fallback and cache rules live in `nginx.conf`; the CSP and other security headers in the VPS proxy config (`terracore-back/backend/nginx/nginx.prod.conf`)

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for full details and troubleshooting. Technical roadmap for this repository: [docs/roadmap-2026-12-03.md](docs/roadmap-2026-12-03.md). Product-wide internal documentation lives in `lumina-w/luminaw-os` (`docs/products/terracore/`).

## SEO & A11y

- Meta: title, description, Open Graph, Twitter Card, canonical in `index.html`
- Semantic HTML: `<button>` not `<div onclick>`, `<label>` paired with inputs, `img alt`
- ARIA: `aria-*` attributes and roles across components (tablist, tab roles, labels on interactive elements)

## Performance

- Vite minification + tree-shaking enabled by default
- Tailwind v4 purges unused styles at build time
- `loading="lazy"` on hero images
- `React.lazy` + `Suspense` on all routes: each feature splits into its own chunk
- Manual chunks: `vendor` (react/react-dom/router), `charts` (recharts) isolated from app code

## Troubleshooting

| Symptom                   | Fix                                                  |
| ------------------------- | ---------------------------------------------------- |
| Blank screen after deploy | Stale chunk; hard refresh (Ctrl+Shift+R)             |
| Login redirect loop       | Backend not returning valid token or CORS blocked    |
| 404 on deep links         | SPA fallback missing in `nginx.conf` (`try_files`)   |
| API calls hit wrong host  | `VITE_API_URL` must be full URL; don't double `/api` |

## License

**Proprietary, © 2026 Lúmina W S.A.S. All rights reserved.**

TerraCore is proprietary software licensed on a subscription basis. No permission is granted to copy, modify, redistribute, or sublicense without explicit written authorization. See [LICENSE](./LICENSE) for details.

## Contact

**Lúmina W S.A.S**

- Email: contact@luminaw.co
- Website: [luminaw.co](https://luminaw.co)
