# Current State

This document describes the integration status, wired operations, and known gaps for each module as of the current codebase.

## Auth Flow

**Status: fully wired to real API.**

All auth operations go through `src/services/auth.ts` using `VITE_API_URL` as the base (dev traffic is proxied by Vite). The following endpoints are called:

| Operation | Endpoint | Notes |
|---|---|---|
| Login | `POST /auth/login/` | Returns `access` + `refresh` tokens |
| Register | `POST /auth/register/` | Accepts optional `license_code` |
| Email confirmation | `POST /auth/confirm-email/` | Required after registration |
| Google SSO | `POST /auth/google/` | UI buttons exist but Google OAuth wiring is present only through `@react-oauth/google`; the SSO buttons in the login panel (`SsoButtons`) do not currently call `googleLoginUser` — they render but have no `onClick` handler |
| Microsoft SSO | — | Button rendered, no handler wired |
| Forgot password | `POST /auth/forgot-password/` | Wired |
| Reset password | `POST /auth/reset-password/` | Wired via `/reset-password?token=` page |
| Logout | `POST /auth/logout/` | Sends `refresh` token, then clears localStorage |

Tokens are saved in `localStorage` as `tc_access` and `tc_refresh`. `AuthContext` holds only the access token in React state.

### Password Validation (Signup)

Signup form enforces: minimum 10 characters, at least one uppercase letter, one lowercase letter, and one non-alphanumeric symbol. The reset-password page uses a softer rule (8 characters, at least one letter and one digit).

---

## Dashboard

**Status: fully wired to real API.**

Fetches five endpoints in parallel using `VITE_API_URL` directly (not the `/api/v1` proxy path):

- `GET /dashboard/` — `DashboardMetrics` object
- `GET /animals/` — animal list for donut chart
- `GET /inventory/supplies/` — supply list for stock-low widget
- `GET /health/vaccines/` — vaccine list for upcoming-vaccines widget
- `GET /production/batches/` — production batch list for area chart

Displays:
- 6 KPI cards (active animals, monthly production, available supplies, low-stock alerts, new animals this month, estimated income — the last one is hardcoded as `"—"` because no income data source exists yet)
- Area chart: production volume over the last 6 months
- Donut chart: animal type distribution
- Bar chart: "lots with supply consumption" — the `barData` array is always empty (`[]`); chart renders an empty state
- Widget: upcoming vaccine doses (filtered to `is_due_soon`)
- Widget: low-stock supplies (filtered to `is_low_stock`)
- Widget: recent activity — the `actividades` array is always empty (`[]`); widget renders blank

---

## Animales

**Status: fully wired to real API.**

API base: `GET|POST /api/v1/animals/`, `PATCH|DELETE /api/v1/animals/{uuid}/`

Operations wired:
- List (GET)
- Create (POST)
- Update (PATCH)
- Delete (DELETE)

The "Importar CSV" button in the header calls `showToast("Importación masiva próximamente disponible")` — the `ImportCSVModal` component exists in the file and is fully implemented (drag-and-drop, parse, preview, per-row validation), but the button does not open it; instead it shows a "próximamente" toast. The `import` modal state variant (`{ kind: "import" }`) is never set by any reachable interaction.

CSV export is fully wired and downloads the currently filtered rows.

---

## Insumos

**Status: fully wired to real API.**

API base: `GET|POST /api/v1/inventory/supplies/`, `PATCH|DELETE /api/v1/inventory/supplies/{uuid}/`

Operations wired:
- List (GET)
- Create (POST)
- Update (PATCH)
- Delete (DELETE)

A stock-level column (`OK`, `Bajo`, `Crítico`) is computed client-side from `cantidad` and `minimo` — it is not a backend field. There is also a stock-adjust modal (`{ kind: 'stock', row }`) in the modal state union; check the page implementation for whether it is reachable. CSV export is wired.

---

## Herramientas

**Status: fully wired to real API.**

API base: `GET|POST /api/v1/inventory/tools/`, `PATCH|DELETE /api/v1/inventory/tools/{uuid}/`

Operations wired:
- List (GET)
- Create (POST)
- Update (PATCH)
- Delete (DELETE)

CSV export wired. An "Importar CSV" modal state variant (`{ kind: 'import' }`) exists in the union type; same situation as Animales — verify whether the button that opens it is actually connected.

---

## Produccion

**Status: fully wired to real API.**

API base: `GET|POST /api/v1/production/batches/`, `PATCH|DELETE /api/v1/production/batches/{uuid}/`

Operations wired:
- List (GET)
- Create (POST)
- Update (PATCH)
- Delete (DELETE)

The form supports a dynamic list of `SupplyItem` rows (name, quantity, unit). Responsable field is populated from a separate fetch to `GET /api/v1/auth/users/` (done inline inside the page component, not via `useUsuarios`). Charts in the page use inline SVG/canvas rendering (not Recharts). CSV export wired.

---

## Salud Animal

**Status: fully wired to real API.**

This module manages vaccination records and cross-references the animals and users lists.

API calls on mount (via `useSaludAnimal`):
- `GET /api/v1/health/vaccines/`
- `GET /api/v1/animals/`
- `GET /api/v1/auth/users/` — filtered client-side to `rol === 'Colaborador'` to populate the veterinarian selector

Operations wired:
- List vaccine records (GET)
- Create vaccine record (POST)
- Update vaccine record (PATCH)
- Delete vaccine record (DELETE)

The page has three tabs: **Alertas** (vaccines expiring within 14 days or already expired), **Historial** (full table with filters), and **Por animal** (grouped view per animal). No separate "animals" CRUD lives here — it reads animal data read-only for display and dropdown population.

---

## Usuarios

**Status: fully wired to real API.**

API base: `GET|POST /api/v1/auth/users/`, `PATCH|DELETE /api/v1/auth/users/{uuid}/`

Operations wired:
- List users (GET)
- Invite user — `POST /api/v1/auth/users/` with `full_name`, `email`, `role`, `phone`
- Update user — `PATCH /api/v1/auth/users/{uuid}/`
- Toggle active/inactive — `PATCH /api/v1/auth/users/{uuid}/` with `is_active`
- Change role — `PATCH /api/v1/auth/users/{uuid}/` with `role`
- Delete user — `DELETE /api/v1/auth/users/{uuid}/`
- Send password-reset email — `POST /api/v1/auth/users/{uuid}/reset-password/`
- Get own profile — `GET /api/v1/auth/users/me/`
- Update own profile — `PATCH /api/v1/auth/users/me/`
- Change own password — `POST /api/v1/auth/users/me/change-password/`

The "Usuarios" nav item is only visible to users whose JWT payload contains `role === 'admin'`. Action menus (edit, change role, password reset, toggle, delete) are also gated to `isAdmin`.

---

## Roles and Permissions

**Status: wired — decoded from JWT client-side.**

`useRole()` (`src/hooks/useRole.ts`) decodes `payload.role` from the access token stored in `localStorage`. It returns:

```ts
{
  role: 'admin' | 'operator' | 'readonly',
  isAdmin:   boolean,  // role === 'admin'
  canWrite:  boolean,  // admin or operator
  canDelete: boolean,  // admin only
  canExport: boolean,  // not readonly
}
```

These flags gate UI elements per-page (create/edit/delete buttons, action menus, CSV export). The sidebar hides the "Usuarios" link for non-admin roles. The backend is expected to enforce the same restrictions server-side.

Role display mapping: `admin` → "Administrador", `operator` → "Operario", `readonly` → "Colaborador".

---

## Trial and Billing

**Status: wired to real API.**

`useTenantStatus()` (`src/hooks/useTenantStatus.ts`) calls `GET /api/v1/billing/status/` on mount and returns:

```ts
type TenantStatus = {
  plan: string
  is_trial: boolean
  trial_ends_at: string | null
  trial_expired: boolean
  days_remaining: number | null
  active: boolean
}
```

`AppLayout` shows:
- A `TrialBanner` — visible when `is_trial && !trial_expired`. Shows days remaining; turns orange/urgent when `days_remaining <= 7`. Dismissible when more than 7 days remain.
- An expired-trial overlay — when `trial_expired`, a full-screen lock overlay is shown over `<main>`, blocking all content. It prompts the user to enter a license code.

`ActivateLicenseModal` calls `POST /api/v1/billing/activate/` with `{ license_code }`. On success it calls `window.location.reload()`.

The signup form also has an optional `licenseCode` field; without a code, the backend starts a 30-day trial on the "Semilla" plan.

---

## Profile Modal

**Status: wired to real API.**

Opened from the sidebar user footer (click on name/avatar) or from the Usuarios page ("Mi perfil" button).

- Info tab: fetches own profile with `GET /api/v1/auth/users/me/`, saves with `PATCH /api/v1/auth/users/me/` (fields: `full_name`, `email`, `phone`).
- Password tab: calls `POST /api/v1/auth/users/me/change-password/` with `current_password` and `new_password`.
- "Cambiar foto" and "Quitar" buttons are rendered but have no `onClick` handlers — photo upload is not implemented.

---

## Sidebar

`SidebarNav` fetches `GET /api/v1/auth/users/me/` independently to display the logged-in user's name, role label, and tenant name. It also decodes the JWT payload directly from `localStorage` as a fallback for the role label.

Sidebar state (expanded/collapsed) is persisted to `localStorage` under `tc_sidebar_expanded`.
