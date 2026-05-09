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
| Google SSO | `POST /auth/google/` | UI buttons exist but the SSO buttons in the login panel (`SsoButtons`) do not currently call `googleLoginUser` — they render but have no `onClick` handler |
| Microsoft SSO | — | Button rendered, no handler wired |
| Forgot password | `POST /auth/forgot-password/` | Wired |
| Reset password | `POST /auth/reset-password/` | Wired via `/reset-password?token=` page |
| Logout | `POST /auth/logout/` | Sends `refresh` token, then clears localStorage |

Tokens are saved in `localStorage` as `tc_access` and `tc_refresh`. `AuthContext` holds only the access token in React state. All code that reads role or user_id from the JWT uses `localStorage.getItem('tc_access') ?? sessionStorage.getItem('tc_access')` to support both storage types.

### Password Validation (Signup)

Signup form enforces: minimum 10 characters, at least one uppercase letter, one lowercase letter, and one non-alphanumeric symbol. The reset-password page uses a softer rule (8 characters, at least one letter and one digit).

---

## Dashboard

**Status: fully wired to real API.**

Fetches six endpoints on mount:

- `GET /dashboard/` — `DashboardMetrics` object (uses `VITE_API_URL` directly)
- `GET /animals/` — animal list for donut chart
- `GET /inventory/supplies/` — supply list for stock-low widget
- `GET /health/vaccines/` — vaccine list for upcoming-vaccines widget
- `GET /production/batches/` — production batch list for line chart
- `GET /auth/users/me/` — tenant name for page title
- `GET /api/v1/finance/summary/` — optional; shown in "Ingresos estimados" card if available

### KPI Cards

| Card key | Value source | Navigation on click |
|---|---|---|
| animales | `metrics.animals_active` | `/animales?exclude_dead=true` |
| produccion | Sum of `metrics.production_this_month` (shows `'0'` if empty) | `/produccion?period=30d` |
| insumos | `supplies.length` | `/insumos` |
| alertas | `metrics.supplies_low_stock` | `/insumos?filter=critico` |
| nuevos | `metrics.animals_this_month` | `/animales?new_month=true` |
| ingresos | `financeData.ingresos_mes` (COP, formatted) | `/finance` |

### Charts

- **Line chart** (Recharts): production volume by product type over the last 6 months; dots at each data point (`r: 3`); active dot `r: 5`; "Ver detalles →" header action navigates to `/produccion?period=6m`.
- **Donut chart** (Recharts): animal type distribution; 11-color palette; tooltip shows count + capitalized type name; legend below with capitalized names; "Ver →" header action navigates to `/animales`.
- **Bar chart** (Recharts): "lots with supply consumption" — `barData` is always `[]`; renders empty state.

### Widgets

- **Próximas vacunas**: top 6 `is_due_soon` records; "Ver →" navigates to `/salud-animal`.
- **Stock bajo**: supplies where `quantity === 0 || quantity <= Math.floor(min_quantity * 0.5)` (critical threshold); badge color: destructive when `actual <= minimo * 0.6`, warning otherwise; "Ver →" navigates to `/insumos?filter=stock_bajo`.
- **Actividad reciente**: `actividades` array is always `[]`; widget renders blank.

---

## Animales

**Status: fully wired to real API.**

API base: `GET|POST /api/v1/animals/`, `PATCH|DELETE /api/v1/animals/{uuid}/`

Operations wired: List, Create, Update, Delete.

### URL Params Handled on Mount

| Param | Value | Effect |
|---|---|---|
| `exclude_dead` | `'true'` | Sets health filter to `'Saludable'` |
| `new_month` | `'true'` | Enables `newMonthFilter` — filters rows by `created_at` matching current year+month |

The `created_at` field is mapped from `BackendAnimal.created_at` in `fromBackend()`. It is used only for the `new_month` filter — it is not displayed in the table.

### Other Notes

The "Importar CSV" button shows a "próximamente" toast. The `ImportCSVModal` component is fully implemented in the file but not reachable. CSV export is fully wired.

All form date inputs use `max={TODAY}` (birth date).

---

## Insumos

**Status: fully wired to real API.**

API base: `GET|POST /api/v1/inventory/supplies/`, `PATCH|DELETE /api/v1/inventory/supplies/{uuid}/`

Operations wired: List, Create, Update, Delete.

Stock level (`OK`, `Bajo`, `Crítico`) is computed client-side. A `unit_cost` field is tracked (optional). CSV export wired.

All form date inputs use `max={TODAY}` (last purchase date).

---

## Herramientas

**Status: fully wired to real API.**

API base: `GET|POST /api/v1/inventory/tools/`, `PATCH|DELETE /api/v1/inventory/tools/{uuid}/`

Operations wired: List, Create, Update, Delete.

`purchase_cost` and `maintenance_cost` fields are tracked (optional). CSV export wired.

All form date inputs use `max={TODAY}` (last maintenance date).

---

## Produccion

**Status: fully wired to real API.**

API base: `GET|POST /api/v1/production/batches/`, `PATCH|DELETE /api/v1/production/batches/{uuid}/`

Operations wired: List, Create, Update, Delete.

### URL Params Handled on Mount

| Param | Value | Effect |
|---|---|---|
| `period` | `'6m'` | Sets period to `custom`, `customFrom` = 6 months ago, `customTo` = today |
| `period` | any other value | Sets the period state directly (e.g. `'7d'`, `'30d'`, `'90d'`, `'year'`) |

The form's batch date input uses `max={TODAY}`.

Charts in the page use Recharts (stacked bar + line chart). Responsable field populated from `GET /api/v1/auth/users/`. CSV export wired.

---

## Salud Animal

**Status: fully wired to real API.**

Manages vaccination/treatment records. Cross-references animals and users lists.

API calls on mount (via `useSaludAnimal`):
- `GET /api/v1/health/vaccines/`
- `GET /api/v1/animals/`
- `GET /api/v1/auth/users/` — filtered client-side to `rol === 'Colaborador'` for veterinarian selector

Operations wired: List, Create, Update, Delete.

Three tabs: **Alertas**, **Historial**, **Por animal**.

`applied_at` (fecha aplicada) uses `max={TODAY_ISO}`. `expires_at` (próxima dosis) has no max.

---

## Usuarios

**Status: fully wired to real API.**

API base: `GET|POST /api/v1/auth/users/`, `PATCH|DELETE /api/v1/auth/users/{uuid}/`

Operations wired:
- List, Invite (POST), Update (PATCH), Toggle active, Change role, Delete
- Send password-reset email — `POST /api/v1/auth/users/{uuid}/reset-password/`
- Get own profile — `GET /api/v1/auth/users/me/`
- Update own profile — `PATCH /api/v1/auth/users/me/`
- Change own password — `POST /api/v1/auth/users/me/change-password/`

The "Usuarios" nav item is only visible to admins. All action menus are gated to `isAdmin`.

`BackendUser` and `Usuario` include `farm_name`, `documento`, `direccion`, `avatar` fields. The `fromBackend()` mapper covers all of them.

Form date inputs (fecha de ingreso) use `max={TODAY}` in both create and edit modals.

---

## Finance

**Status: read-only, wired to real API.**

Route: `/finance`

Fetches `GET /api/v1/finance/summary/` on mount. Displays:
- KPI strip: Ingresos del mes, Gastos salud animal, Utilidad estimada
- Patrimonial breakdown: Valor inventario insumos, Valor herramientas, Valor del hato
- Revenue breakdown table by product type (`ingresos_detalle`)

No write operations. The Dashboard also fetches `/api/v1/finance/summary/` independently to populate the "Ingresos estimados" KPI card.

---

## Notifications

**Status: wired to real API.**

Route: `/notifications`

`useNotifications` hook:
- Fetches `GET /api/v1/notifications/` on mount; re-fetches every 30 seconds.
- Marks as read via `POST /api/v1/notifications/read/` (with optional `ids` array; empty body = mark all).

`NotificationBell` (in the header): shows unread count badge; links to `/notifications`.

`NotificationsPage`: full list with All / Unread filter tab, per-notification type icons, module labels. Supports mark-all-read.

Notification types tracked: animal CRUD, supply CRUD, tool CRUD, batch CRUD, vaccine CRUD, `stock_low`, CSV import request/approved/rejected.

---

## Roles and Permissions

**Status: wired — decoded from JWT client-side.**

`useRole()` (`src/hooks/useRole.ts`) decodes `payload.role` from the access token, reading `localStorage` first, falling back to `sessionStorage`. It returns:

```ts
{
  role: 'admin' | 'operator' | 'readonly',
  isAdmin:   boolean,  // role === 'admin'
  canWrite:  boolean,  // admin or operator
  canDelete: boolean,  // admin only
  canExport: boolean,  // not readonly
}
```

These flags gate UI elements per-page (create/edit/delete buttons, action menus, CSV export). The sidebar hides the "Usuarios" link for non-admin roles.

Role display mapping: `admin` → "Administrador", `operator` → "Operario", `readonly` → "Colaborador".

---

## Trial and Billing

**Status: wired to real API.**

`useTenantStatus()` calls `GET /api/v1/billing/status/` on mount. `AppLayout` shows:
- `TrialBanner` when `is_trial && !trial_expired`. Dismissible when `days_remaining > 7`. Non-dismissible and orange when `days_remaining <= 7`.
- Full-screen lock overlay when `trial_expired`.

`ActivateLicenseModal` calls `POST /api/v1/billing/activate/` with `{ license_code }`. On success calls `window.location.reload()`.

---

## Profile Modal

**Status: wired to real API.**

Opened from the sidebar user footer or from the Usuarios page ("Mi perfil").

- Info tab: `GET /api/v1/auth/users/me/` to load; `PATCH /api/v1/auth/users/me/` to save (fields: `full_name`, `email`, `phone`).
- Password tab: `POST /api/v1/auth/users/me/change-password/` with `current_password` and `new_password`.
- "Cambiar foto" and "Quitar" buttons rendered but not wired.

Admin status is detected by decoding `payload.role` from the JWT (with sessionStorage fallback).

---

## Sidebar

`SidebarNav` fetches `GET /api/v1/auth/users/me/` to display the logged-in user's name, role label, and tenant name. Also decodes the JWT payload directly (localStorage → sessionStorage fallback) for the role label. Sidebar collapse state persisted to `localStorage` as `tc_sidebar_expanded`.

---

## Date Input Constraints

All form date inputs that represent past-only dates have `max={TODAY}` set (where `TODAY = new Date().toISOString().split('T')[0]`):

| Module | Field |
|---|---|
| Animales | Fecha de nacimiento |
| Insumos | Última compra |
| Herramientas | Último mantenimiento |
| Producción | Fecha del lote |
| Salud Animal | Fecha aplicada (`applied_at`) |
| Usuarios | Fecha de ingreso (create + edit) |

`expires_at` / `proxima dosis` in Salud Animal intentionally has no `max`.
