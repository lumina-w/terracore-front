# Module Reference

Each feature module follows the same structure: a page component in `src/features/<name>/`, a service file with fetch functions, a types file with frontend and backend interfaces, and a custom hook in `src/hooks/`.

---

## Auth

**Location:** `src/features/auth/`, `src/services/auth.ts`, `src/context/auth-context.tsx`

### What it does

Provides login, registration (with email confirmation step), forgot-password, reset-password, and logout. Also exports helpers used by every other module to attach auth headers to fetch calls.

### Service Functions (`src/services/auth.ts`)

```ts
loginUser(email: string, password: string): Promise<{ access: string; refresh: string }>
registerUser(fullName: string, email: string, password: string, tenantName: string, licenseCode?: string): Promise<{ detail: string }>
confirmEmail(email: string, code: string): Promise<{ access: string; refresh: string }>
googleLoginUser(idToken: string): Promise<{ access: string; refresh: string }>
forgotPasswordUser(email: string): Promise<{ detail: string }>
resetPassword(token: string, newPassword: string): Promise<{ detail: string }>
logoutUser(): Promise<void>
saveTokens(access: string, refresh: string): void
getStoredToken(): string | null
clearTokens(): void
getAuthHeader(): { Authorization: string } | Record<string, never>
fetchWithAuth(url: string, init?: RequestInit): Promise<Response>
```

### Context (`src/context/auth-context.tsx`)

```ts
interface AuthContextValue {
  token: string | null
  login: (access: string, refresh: string) => void
  logout: () => Promise<void>
}

useAuth(): AuthContextValue
```

### UI Features

- Split-panel layout: dark form on the left, photo mosaic on the right (hidden below `lg`)
- Login / signup tab switcher
- Password strength checklist shown during signup (10+ chars, uppercase, lowercase, symbol)
- Optional license code field in signup; free 30-day trial if omitted
- Email confirmation step (6-digit code) after registration
- Forgot-password embedded as a sub-view within the login panel
- `ResetPasswordPage` (`/reset-password?token=`) is a standalone page at `src/features/auth/reset-password-page.tsx`

---

## Dashboard

**Location:** `src/features/dashboard/dashboard-page.tsx`

### What it does

Overview page with KPI cards and charts drawn from live backend data.

### TypeScript Types (local to page)

```ts
interface DashboardMetrics {
  animals_active: number
  animals_this_month: number
  supplies_low_stock: number
  vaccines_expired: number
  vaccines_due_soon: number
  production_this_month: Record<string, number>
  production_last_month: Record<string, number>
}
```

### Service Functions

No separate service file. The page fetches six endpoints directly using `getAuthHeader()` and `VITE_API_URL`, plus one via `fetchWithAuth`.

### UI Features

- 6 KPI cards in a responsive grid (1 → 2 → 3 col); each card is clickable and navigates to the relevant module with filters pre-applied
- Line chart (Recharts): production volume by product type for the last 6 months; dots at each data point; "Ver detalles →" navigates to `/produccion?period=6m`
- Donut chart (Recharts): animal type distribution; 11-color palette; tooltip with capitalized type names; "Ver →" navigates to `/animales`
- Bar chart (Recharts): "lots with supply consumption" — always empty (`barData = []`)
- Upcoming vaccines widget: top 6 `is_due_soon` records
- Low-stock supplies widget: supplies at critical threshold (`quantity === 0 || quantity <= Math.floor(min_quantity * 0.5)`)
- Recent activity widget: always empty (`actividades = []`)

---

## Animales

**Location:** `src/features/animales/`

### What it does

CRUD for the farm's animal registry. Each animal has a type, breed, weight, health status, location, and creation date.

### TypeScript Types (`types.ts`)

```ts
type BackendAnimal = {
  id: string              // UUID
  code: string
  name: string
  type: 'bovino' | 'porcino' | 'ovino' | 'caprino' | 'equino' | 'avicola' | 'otro'
  breed: string
  birth_date: string | null
  weight_kg: string | null
  health_status: 'sano' | 'enfermo' | 'en_tratamiento' | 'cuarentena' | 'fallecido'
  location: string
  purchase_price?: string | null
  created_at?: string
}

type Animal = {
  _uuid: string           // backend UUID, used for PATCH/DELETE
  id: string              // code (display)
  nombre: string
  tipo: 'Bovino' | 'Porcino' | 'Ovino' | 'Caprino' | 'Equino' | 'Avícola' | 'Otro'
  raza: string
  nacimiento: string
  peso: number
  salud: 'Saludable' | 'En tratamiento' | 'Enfermo' | 'Cuarentena' | 'Fallecido'
  ubicacion: string
  purchase_price?: number | null
  created_at?: string
}
```

### Service Functions (`animalesService.ts`)

```ts
fromBackend(b: BackendAnimal): Animal
toBackend(a: Partial<Animal>): Record<string, unknown>
getAnimales(): Promise<Animal[]>
createAnimal(a: Animal): Promise<Animal>
updateAnimal(a: Animal): Promise<Animal>   // PATCH by _uuid
deleteAnimal(uuid: string): Promise<void>
```

### Hook API (`useAnimales`)

```ts
useAnimales(): {
  animals: Animal[]
  loading: boolean
  error: string | null
  refetch: () => Promise<void>
  create: (a: Animal) => Promise<void>
  update: (a: Animal) => Promise<void>
  remove: (uuid: string) => Promise<void>
}
```

### UI Features

- URL param `exclude_dead=true` pre-sets health filter to `'Saludable'`
- URL param `new_month=true` enables a `newMonthFilter` that keeps only animals whose `created_at` matches the current month
- Global search + quick-filter selects (type, health)
- Per-column sort and filter popovers (text, multi-checkbox, range)
- CSV export (respects `canExport` from `useRole`)
- "Importar CSV" button shows "próximamente" toast — modal is implemented but unreachable
- Birth date input has `max={TODAY}`
- Role-gated: create/edit require `canWrite`; delete requires `canDelete`

---

## Insumos

**Location:** `src/features/insumos/`

### What it does

CRUD for farm supplies. Tracks quantity, minimum threshold, unit, supplier, last purchase date, and optional unit cost.

### TypeScript Types (`types.ts`)

```ts
interface BackendSupply {
  id: string
  code: string
  name: string
  category: 'alimento' | 'medicamento' | 'vacuna' | 'fertilizante' | 'pesticida'
           | 'combustible' | 'forraje' | 'semillas' | 'limpieza' | 'suplementos' | 'otro'
  quantity: string
  min_quantity: string
  unit: string
  supplier: string
  last_purchase: string | null
  is_low_stock: boolean
  unit_cost?: string | null
}

interface Insumo {
  _uuid: string
  id: string
  nombre: string
  categoria: 'Alimento' | 'Medicamento' | 'Vacuna' | 'Fertilizante' | 'Pesticida'
           | 'Combustible' | 'Forraje' | 'Semillas' | 'Limpieza' | 'Suplementos' | 'Otro'
  cantidad: number
  minimo: number
  unidad: string
  proveedor: string
  ultimaCompra: string
  unit_cost?: number | null
}
```

### Service Functions (`insumosService.ts`)

```ts
fromBackend(b: BackendSupply): Insumo
toBackend(i: Partial<Insumo>): Record<string, unknown>
getInsumos(): Promise<Insumo[]>
createInsumo(i: Insumo): Promise<Insumo>
updateInsumo(i: Insumo): Promise<Insumo>
deleteInsumo(uuid: string): Promise<void>
```

### Hook API (`useInsumos`)

```ts
useInsumos(): {
  insumos: Insumo[]
  loading: boolean
  error: string | null
  refetch: () => Promise<void>
  create: (i: Insumo) => Promise<void>
  update: (i: Insumo) => Promise<void>
  remove: (uuid: string) => Promise<void>
}
```

### UI Features

- Stock level (`OK`, `Bajo`, `Crítico`) computed client-side
- Segmented control to filter by stock level
- URL param `filter=stock_bajo` or `filter=critico` pre-sets the stock filter
- Per-column filters and sort
- Date-range filter for `ultimaCompra`; `ultimaCompra` form input has `max={TODAY}`
- CSV export
- Role-gated create/edit/delete

---

## Herramientas

**Location:** `src/features/herramientas/`

### What it does

CRUD for farm tools and equipment. Tracks condition, last maintenance date, acquisition cost, maintenance cost, and notes.

### TypeScript Types (`types.ts`)

```ts
type Condicion = 'Bueno' | 'Regular' | 'En mantenimiento' | 'Fuera de servicio'

interface BackendTool {
  id: string
  code: string
  name: string
  condition: 'bueno' | 'regular' | 'en_mantenimiento' | 'fuera_de_servicio'
  last_maintenance: string | null
  notes: string
  purchase_cost?: string | null
  maintenance_cost?: string | null
}

interface Herramienta {
  _uuid: string
  id: string
  nombre: string
  condicion: Condicion
  ultimoMantenimiento: string
  notas: string
  purchase_cost?: number | null
  maintenance_cost?: number | null
}
```

### Service Functions (`herramientasService.ts`)

```ts
fromBackend(b: BackendTool): Herramienta
toBackend(h: Partial<Herramienta>): Record<string, unknown>
getHerramientas(): Promise<Herramienta[]>
createHerramienta(h: Herramienta): Promise<Herramienta>
updateHerramienta(h: Herramienta): Promise<Herramienta>
deleteHerramienta(uuid: string): Promise<void>
```

### Hook API (`useHerramientas`)

```ts
useHerramientas(): {
  herramientas: Herramienta[]
  loading: boolean
  error: string | null
  refetch: () => Promise<void>
  create: (h: Herramienta) => Promise<void>
  update: (h: Herramienta) => Promise<void>
  remove: (uuid: string) => Promise<void>
}
```

### UI Features

- Condition filter (multi-select)
- Date-range filter for `ultimoMantenimiento`; form input has `max={TODAY}`
- Per-column sort
- CSV export (columns: ID, Nombre, Condicion, UltimoMantenimiento, Notas)
- Create/edit/delete modals
- Role-gated actions

---

## Produccion

**Location:** `src/features/produccion/`

### What it does

CRUD for production batches. Each batch records the product type, quantity, unit, supplies consumed, responsible person, hours worked, cost, sale price, and notes.

### TypeScript Types (`types.ts`)

```ts
type SupplyItem = {
  name: string
  quantity: number
  unit: string
}

type BackendBatch = {
  id: string
  batch_code: string
  date: string
  product_type: 'leche' | 'huevo' | 'cultivo' | 'carne' | 'queso'
              | 'miel' | 'lana' | 'frutas' | 'hortalizas' | 'cafe' | 'otro'
  quantity: string
  unit: string
  supplies_used: SupplyItem[]
  responsible: string
  hours_worked: string | null
  cost: string | null
  sale_price: string | null
  notes: string
}

type LoteProd = {
  _uuid: string
  id: string          // batch_code
  fecha: string
  producto: string    // display name of product_type
  cantidad: number
  unidad: string
  suppliesUsed: SupplyItem[]
  responsable: string
  horas: number | null
  costo: number | null
  notas: string
}
```

### Service Functions (`produccionService.ts`)

```ts
fromBackend(b: BackendBatch): LoteProd
toBackend(l: Partial<LoteProd>): Record<string, unknown>
getLotes(): Promise<LoteProd[]>
createLote(l: LoteProd): Promise<LoteProd>
updateLote(l: LoteProd): Promise<LoteProd>
deleteLote(uuid: string): Promise<void>
importLotes(file: File): Promise<{ created: number; errors: unknown[] }>
```

### Hook API (`useProduccion`)

```ts
useProduccion(): {
  lotes: LoteProd[]
  loading: boolean
  error: string | null
  refetch: () => Promise<void>
  create: (l: LoteProd) => Promise<void>
  update: (l: LoteProd) => Promise<void>
  remove: (uuid: string) => Promise<void>
}
```

### UI Features

- URL param `period=6m` maps to a custom date range of the last 6 months
- In-page charts (Recharts): stacked bar by product, line chart
- Responsable selector populated from `GET /api/v1/auth/users/`
- Dynamic `suppliesUsed` list in the create/edit form (add/remove rows)
- Date-range, product-type, and quantity-range filters
- Batch date form input has `max={TODAY}`
- Per-column sort and CSV export

---

## Salud Animal

**Location:** `src/features/salud-animal/`

### What it does

Manages vaccine/treatment records linked to animals. Cross-references animals and users.

### TypeScript Types (`types.ts`)

```ts
type BackendVaccineRecord = {
  id: string
  code: string
  animal: string        // animal UUID
  vaccine_name: string
  applied_at: string
  expires_at: string
  responsible: string
  result: 'exitoso' | 'reaccion' | 'pendiente'
  dose: string | null
  unit: string
  is_expired: boolean
  is_due_soon: boolean
}

type AnimalSimple = {
  _uuid: string
  id: string            // code
  nombre: string
  especie: string
  estado: string
}

type VacunaRecord = {
  _uuid: string
  id: string            // code
  animalId: string      // animal UUID
  vacuna: string
  aplicada: string      // applied_at — max={TODAY_ISO} in form
  dosis: number
  unidad: string
  veterinario: string
  proxima: string       // expires_at — no max (future date OK)
  resultado: 'exitoso' | 'reacción' | 'pendiente'
}
```

### Service Functions (`saludService.ts`)

```ts
animalFromBackend(b: Record<string, unknown>): AnimalSimple
fromBackend(b: BackendVaccineRecord): VacunaRecord
toBackend(v: Partial<VacunaRecord>): Record<string, unknown>
getAnimalesSalud(): Promise<AnimalSimple[]>    // GET /api/v1/animals/
getVacunas(): Promise<VacunaRecord[]>          // GET /api/v1/health/vaccines/
createVacuna(v: VacunaRecord): Promise<VacunaRecord>
updateVacuna(v: VacunaRecord): Promise<VacunaRecord>
deleteVacuna(uuid: string): Promise<void>
```

### Hook API (`useSaludAnimal`)

```ts
useSaludAnimal(): {
  vacunas: VacunaRecord[]
  animales: AnimalSimple[]
  vets: Usuario[]           // usuarios with rol === 'Colaborador'
  loading: boolean
  error: string | null
  refetch: () => Promise<void>
  create: (v: VacunaRecord) => Promise<void>
  update: (v: VacunaRecord) => Promise<void>
  remove: (uuid: string) => Promise<void>
}
```

### UI Features

- Three tabs: **Alertas** (expiring within 14 days or already expired), **Historial** (full filterable table), **Por animal** (grouped)
- Animal selector in create/edit form is a searchable dropdown
- Veterinarian field populated from `vets` list
- Preset vaccine name list (14 vaccines) plus free-text option
- `applied_at` input has `max={TODAY_ISO}`; `expires_at` has no max

---

## Usuarios

**Location:** `src/features/usuarios/`

### What it does

Manages the team. Visible and actionable only by admins. Also provides the shared `ProfileModal` for self-service profile edits.

### TypeScript Types (`types.ts`)

```ts
type BackendUser = {
  id: string
  code: string
  full_name: string
  email: string
  role: 'admin' | 'operator' | 'readonly'
  phone: string
  job_title: string
  documento?: string
  direccion?: string
  farm_name?: string
  avatar?: string | null
  is_active: boolean
  date_joined: string
  last_login: string | null
}

type Usuario = {
  _uuid: string
  id: string
  nombre: string
  rol: 'Administrador' | 'Operario' | 'Colaborador'
  correo: string
  telefono: string
  cargo: string
  documento: string
  direccion: string
  farm_name: string
  avatar: string | null
  activo: boolean
  ultimoAcceso: string
  ingreso: string
}
```

### Service Functions (`usuariosService.ts`)

```ts
fromBackend(b: BackendUser): Usuario
getUsuarios(): Promise<Usuario[]>
getMe(): Promise<Usuario>
updateMe(u: Partial<Usuario>): Promise<Usuario>
changePassword(currentPassword: string, newPassword: string): Promise<void>
inviteUsuario(u: Usuario): Promise<Usuario>
updateUsuario(u: Usuario): Promise<Usuario>
deleteUsuario(uuid: string): Promise<void>
sendResetPassword(uuid: string): Promise<void>
```

### Hook API (`useUsuarios`)

```ts
useUsuarios(): {
  usuarios: Usuario[]
  loading: boolean
  error: string | null
  refetch: () => Promise<void>
  invite: (u: Usuario) => Promise<void>
  update: (u: Usuario) => Promise<void>
  remove: (uuid: string) => Promise<void>
}
```

Applies optimistic local state updates rather than calling `refetch` after each mutation.

### UI Features

- KPI strip: clickable chips for total / Administradores / Operarios / Colaboradores (act as quick-filters)
- Row action menu: edit, change role, reset password, toggle active, delete
- Invite modal: auto-generates next `USR-XXX` ID
- Change-role modal: radio-card UI with role descriptions
- Profile modal (self-service): name/email/phone + password change; avatar buttons rendered but not wired
- Fecha de ingreso form inputs have `max={TODAY}`

---

## Finance

**Location:** `src/features/finance/FinancePage.tsx`

### What it does

Read-only financial summary for the current month. Fetches `GET /api/v1/finance/summary/`.

### TypeScript Types (local to page)

```ts
interface Summary {
  mes: string
  ingresos_mes: number
  ingresos_detalle: Record<string, number>
  gastos_salud_mes: number
  utilidad_estimada: number
  valor_inventario: number
  valor_herramientas: number
  valor_hato: number
}
```

### UI Features

- KPI strip: Ingresos del mes, Gastos salud animal, Utilidad estimada (COP formatted)
- Patrimonial breakdown: Valor inventario insumos, Valor herramientas, Valor del hato
- Revenue breakdown table by product type from `ingresos_detalle`
- No write operations

---

## Notifications

**Location:** `src/features/notifications/NotificationsPage.tsx`, `src/hooks/useNotifications.ts`, `src/components/shared/NotificationBell.tsx`

### What it does

Displays system notifications generated by backend events. Supports mark-as-read.

### TypeScript Types

```ts
type AppNotification = {
  id: string
  type: string
  message: string
  read: boolean
  created_at: string
  actor: string | null
  metadata: Record<string, unknown>
}
```

### Hook API (`useNotifications`)

```ts
useNotifications(): {
  notifications: AppNotification[]
  unreadCount: number
  refetch: () => Promise<void>
  markRead: (ids?: string[]) => Promise<void>  // no ids = mark all
}
```

Polls `GET /api/v1/notifications/` every 30 seconds. Marks read via `POST /api/v1/notifications/read/`.

### UI Features

- `NotificationBell` in the header shows unread badge count; links to `/notifications`
- `NotificationsPage`: All / Unread filter; per-notification icons by type; module label; mark-all-read button
- Notification types: animal/supply/tool/batch/vaccine CRUD events, `stock_low`, CSV import workflow

---

## Shared Hooks

### `useRole` (`src/hooks/useRole.ts`)

Decodes JWT from `localStorage` (falls back to `sessionStorage`) without a network call.

```ts
useRole(): {
  role: 'admin' | 'operator' | 'readonly'
  isAdmin: boolean
  canWrite: boolean    // admin or operator
  canDelete: boolean   // admin only
  canExport: boolean   // not readonly
}
```

### `useTenantStatus` (`src/hooks/useTenantStatus.ts`)

```ts
type TenantStatus = {
  plan: string
  is_trial: boolean
  trial_ends_at: string | null
  trial_expired: boolean
  days_remaining: number | null
  active: boolean
}

useTenantStatus(): TenantStatus | null
```

Fetches `GET /api/v1/billing/status/` once on mount. Returns `null` until the response arrives.

---

## Shared Components

### `AppLayout` (`src/components/layout/AppLayout.tsx`)

Shell component wrapping every protected page.

```ts
interface AppLayoutProps {
  children: React.ReactNode
  activeNav?: string   // key matching a SidebarNav item
}
```

Renders `SidebarNav`, a top header bar (notification bell, sidebar toggle), `TrialBanner`, and the main content area. When `trial_expired` is true it renders a full-screen lock overlay.

### `SidebarNav` (`src/components/layout/SidebarNav.tsx`)

Navigation groups:

| Group | Items |
|---|---|
| General | Dashboard |
| Inventario | Animales, Insumos, Herramientas |
| Operaciones | Producción, Salud Animal |
| Finanzas | Finanzas |
| Administración | Usuarios (admin only) |

Collapse state persisted to `localStorage` as `tc_sidebar_expanded`. Fetches `/api/v1/auth/users/me/` to display user name, role, and tenant.

### `NotificationBell` (`src/components/shared/NotificationBell.tsx`)

Bell icon in the header. Uses `useNotifications()` to show unread count badge. Links to `/notifications`.

### `Pagination` (`src/components/shared/Pagination.tsx`)

Shared pagination controls used by data tables across modules.

### `TrialBanner` (`src/components/shared/TrialBanner.tsx`)

Shown when `is_trial && !trial_expired`. Dismissible when `days_remaining > 7`. Orange and non-dismissible when `days_remaining <= 7`.

### `ActivateLicenseModal` (`src/components/shared/ActivateLicenseModal.tsx`)

Calls `POST /api/v1/billing/activate/`. On success triggers `window.location.reload()`.

### `ProfileModal` (`src/components/shared/ProfileModal.tsx`)

Two-tab modal for name/email/phone edit and password change. Uses `getMe`, `updateMe`, `changePassword` from `usuariosService`. Admin status detected from JWT (localStorage → sessionStorage fallback).

### `PageLoader` (`src/components/shared/PageLoader.tsx`)

Full-screen loading overlay with concentric spinning rings. Controlled by `visible: boolean` prop.
