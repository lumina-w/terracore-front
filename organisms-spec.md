# TerraCore — Organisms Spec

> Estructuras compuestas. Asume átomos (`components-spec.md`) y moléculas (`molecules-spec.md`).
> Stack: React + TS + Tailwind + shadcn/ui.

---

## 1. `<Navbar>` (Topbar)

Barra superior fija de la app. Compacta. En el producto actual sólo expone el toggle de sidebar y un label discreto; queda preparada para crecer con perfil/notificaciones.

### Estructura

```
[ ☰ toggle ] [ Plataforma de gestión agropecuaria ]   ……   [ search ] [ 🔔 ] [ avatar ]
```

### Composición

- `Navbar.Left`: `IconButton` (toggle sidebar) + `Navbar.Title` (texto secundario).
- `Navbar.Right`: slot libre — típicamente `<SearchBar shortcut="⌘K" size="sm">`, `<NotificationBell>`, `<UserMenu>`.

### Props

```ts
type NavbarProps = {
  onToggleSidebar?: () => void;
  sidebarOpen?: boolean;            // controla el icono (panel-left vs panel-left-close)
  title?: ReactNode;                // "Plataforma de gestión agropecuaria"
  children?: ReactNode;             // se renderiza en el slot derecho
  sticky?: boolean;                 // default true
};
```

### Estilo

- Altura fija: `--tc-topbar-height` (56 px).
- Fondo: `--color-surface` (#FFFFFF). Border-bottom: `1px solid --color-border`.
- Padding horizontal: `--space-6` (24 px).
- Title: 13 px / 500 / `--color-text-secondary`.
- Sticky `top:0`, `z-index:30`.

### Estados

| Estado | Visual |
|---|---|
| sidebar abierto | toggle muestra `panel-left-close` |
| sidebar cerrado | toggle muestra `panel-left` |
| con notificaciones sin leer | `NotificationBell` con dot ámbar superpuesto |
| scrolled (opcional) | añadir `box-shadow: --shadow-sm` cuando `window.scrollY > 0` |

### Componentes que usa

`<IconButton>` (icon-only sin chrome) · `<SearchBar size="sm">` · `<Badge variant="accent">` (contador) · `<DropdownMenu>` (UserMenu).

---

## 2. `<Sidebar>` (navegación principal)

Columna izquierda con la navegación de los 6 módulos. Agrupa por sección. Siempre visible en desktop; en mobile se convierte en `Drawer`.

### Estructura

```
┌────────────────────────────────┐
│  ▦ TerraCore                   │  ← Sidebar.Brand (logo + wordmark)
│     CAMPO INTELIGENTE          │
├────────────────────────────────┤
│  GENERAL                       │  ← Sidebar.Group label
│  ▦ Dashboard                   │  ← Sidebar.Item (active)
│                                │
│  INVENTARIO                    │
│  ◉ Animales                    │
│  ◫ Insumos                     │
│  ⚒ Herramientas                │
│                                │
│  OPERACIONES                   │
│  ↗ Producción                  │
│  ⚕ Salud Animal                │
├────────────────────────────────┤
│  VR  Valentina Ramírez   ⎋     │  ← Sidebar.Footer (UserCard + logout)
│      Administrador             │
└────────────────────────────────┘
```

### Composición

```tsx
<Sidebar>
  <Sidebar.Brand logo={<Logo />} title="TerraCore" tagline="CAMPO INTELIGENTE" />
  <Sidebar.Body>
    <Sidebar.Group label="General">
      <Sidebar.Item icon="layout-dashboard" href="/" active>Dashboard</Sidebar.Item>
    </Sidebar.Group>
    <Sidebar.Group label="Inventario">
      <Sidebar.Item icon="beef"    href="/animales">Animales</Sidebar.Item>
      <Sidebar.Item icon="package" href="/insumos">Insumos</Sidebar.Item>
      <Sidebar.Item icon="wrench"  href="/herramientas">Herramientas</Sidebar.Item>
    </Sidebar.Group>
    <Sidebar.Group label="Operaciones">
      <Sidebar.Item icon="trending-up" href="/produccion">Producción</Sidebar.Item>
      <Sidebar.Item icon="stethoscope" href="/salud">Salud Animal</Sidebar.Item>
    </Sidebar.Group>
  </Sidebar.Body>
  <Sidebar.Footer>
    <Sidebar.UserCard name="Valentina Ramírez" role="Administrador" initials="VR" onLogout={...} />
  </Sidebar.Footer>
</Sidebar>
```

### Props

```ts
type SidebarProps = {
  collapsed?: boolean;              // 240 → 64 px
  onCollapseChange?: (v: boolean) => void;
  variant?: "fixed" | "drawer";     // mobile usa "drawer"
};

type SidebarItemProps = {
  icon: LucideIconName;
  href?: string;
  active?: boolean;
  badge?: ReactNode;                // ej. <Badge variant="error" size="sm">3</Badge> en Salud
  asChild?: boolean;                // <Link>
  children: ReactNode;
};
```

### Estilo

- Ancho: 240 px (expandido), 64 px (colapsado).
- Background: `--color-sidebar` (#0D2A1F). No gradiente.
- Group label: 10.5 px / 500 / `rgba(255,255,255,.45)` / tracking 0.06em / padding 0 12px / margin-bottom 6px.
- Item: 9px 12px, radius `--radius-md` (8), gap 10 px icon-label, font 13 px / 500.
- Item icon: 16 px, stroke 1.75.
- Border-bottom subtle entre Brand y Body, y entre Body y Footer: `1px solid rgba(255,255,255,.06)`.

### Estados de `Sidebar.Item`

| Estado | bg | color | weight |
|---|---|---|---|
| reposo | transparente | `rgba(255,255,255,.78)` | 500 |
| hover | `rgba(255,255,255,.05)` | `rgba(255,255,255,.95)` | 500 |
| active | `rgba(217,119,6,.16)` | `--color-accent` (#ED8B1F) | 600 |
| disabled | transparente | `rgba(255,255,255,.32)` | 500 |
| collapsed | mismo, sólo icon (label oculto, tooltip on hover) | | |

Transición: `background-color, color 120 ms --ease-standard`.

### Comportamiento

- En mobile (`< 768px`), `variant="drawer"`: oculto por defecto, abre con backdrop oscuro al pulsar el toggle del Navbar; cierra al elegir un item o al hacer Esc.
- Active state se calcula vía router (`pathname.startsWith(item.href)`).
- Soporte de teclado: Tab navega; Enter activa link; ↑/↓ opcional para navegación por flechas dentro del nav.

---

## 3. `<DataTable>` (con sort, paginación, filtros)

El organismo más usado del producto: Animales, Insumos, Herramientas, Producción, Historial de vacunas.

### Estructura

```
┌────────────────────────────────────────────────────────────────────────┐
│ [SearchBar...........]  [Select tipo ▾]  [Select salud ▾]              │  ← Toolbar
├────────────────────────────────────────────────────────────────────────┤
│ ID  ↕   Nombre  ↕   Tipo / Raza   Peso ↕   Salud   Ubicación  Acciones │  ← Header
├────────────────────────────────────────────────────────────────────────┤
│ POR-008   Gordo    Porcino/Duroc  138 kg  ✅ Salu  Porqueriza   ✎ 🗑   │
│ POR-007   Chanchita Porcino/Lan…   95 kg  ✅ Salu  Porqueriza   ✎ 🗑   │  ← Body
│ ...                                                                    │
├────────────────────────────────────────────────────────────────────────┤
│  Mostrando 1–10 de 88              ‹ 1 2 3 ... 9 ›        10/pág ▾    │  ← Footer
└────────────────────────────────────────────────────────────────────────┘
```

### Composición

```tsx
<DataTable
  data={animals}
  columns={animalColumns}
  rowKey="id"
  sort={sort} onSortChange={setSort}
  pagination={{ page, pageSize, total }}
  onPaginationChange={setPagination}
  toolbar={
    <SearchBar
      placeholder="Buscar nombre, ID o raza..."
      filters={<><Select.../><Select.../></>}
    />
  }
  onRowClick={(row) => router.push(`/animales/${row.id}`)}
/>
```

### Props

```ts
type Column<T> = {
  key: keyof T | string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  sortable?: boolean;
  align?: "left" | "right" | "center";
  width?: number | string;
  sticky?: "left" | "right";        // para columna de acciones
};

type DataTableProps<T> = {
  data: T[];
  columns: Column<T>[];
  rowKey: keyof T | ((row: T) => string);
  loading?: boolean;
  empty?: ReactNode;                // <EmptyState>
  toolbar?: ReactNode;              // típicamente <SearchBar>
  bulkActions?: ReactNode;          // se muestra cuando hay selección
  selectable?: boolean;             // checkbox por fila
  selectedKeys?: string[];
  onSelectionChange?: (keys: string[]) => void;
  sort?: { key: string; direction: "asc" | "desc" };
  onSortChange?: (s: typeof sort) => void;
  pagination?: { page: number; pageSize: number; total: number };
  onPaginationChange?: (p: typeof pagination) => void;
  onRowClick?: (row: T) => void;
  density?: "comfortable" | "compact";  // default "comfortable"
  rowAccent?: (row: T) => "warning" | "error" | undefined; // border-left por fila
};
```

### Componentes que usa

`<SearchBar>` · `<Select>` · `<Checkbox>` (selectable) · `<Icon>` (sort arrows: `chevron-up`/`chevron-down`/`chevrons-up-down`) · `<Badge>` (status cells) · `<IconButton>` (acciones) · `<Pagination>` · `<EmptyState>` · `<Skeleton>` (loading).

### Estilo

- Wrapper: `<Card padded={false}>` — el toolbar y la tabla están dentro de la misma tarjeta.
- Header: bg `--color-surface-sunken`, font 11 px / 600 / uppercase / tracking 0.06em / `--color-text-secondary`. Padding 10×14.
- Cell: padding 11×14, font 13 px. ID en `--font-mono`. Numéricos `font-variant-numeric: tabular-nums; text-align:right`.
- Row hover: bg `--color-surface-sunken`. Cursor `pointer` si `onRowClick`.
- `density="compact"`: padding cell 7×12, font 12 px.

### Estados

| Estado | Comportamiento |
|---|---|
| `loading` | 8 filas de `<Skeleton>` con la altura habitual; toolbar deshabilitado salvo SearchBar |
| `empty` | renderiza `empty` (default `<EmptyState icon="inbox" title="Sin resultados" description="Ajusta los filtros o crea un nuevo registro." />`) |
| `error` | bandera de error encima del body, datos previos en gris |
| sort active | flecha `chevron-up`/`chevron-down` en color `--color-text`, header en weight 700 |
| sort inactive | `chevrons-up-down` en `--color-text-muted` |
| selección | header muestra `<Checkbox indeterminate>` cuando 0 < seleccionados < total; `bulkActions` reemplaza el toolbar mientras hay selección |
| paginación | `<Pagination>` con páginas 1, …, current±1, …, last; selector de pageSize 10/25/50/100 |

### Accesibilidad

- `<table>` real. `<th scope="col">`. Sortable headers son `<button>` dentro de `<th>` con `aria-sort`.
- Filas seleccionables: `aria-selected`. Checkbox con `aria-label`.
- Loading: `aria-busy="true"` en el wrapper.

---

## 4. `<Form>` (formulario completo, multi-step opcional)

Formulario tipo "Nuevo animal" / "Registrar vacuna" / "Nuevo insumo". Se monta dentro de un `<Modal>` o de una página dedicada.

### Estructura — single-step

```
┌─ Card ─────────────────────────────────────┐
│ Card.Header                                │
│   Card.Title:    "Nuevo animal"            │
│   Card.Desc:     "Registra un nuevo…"      │
├────────────────────────────────────────────┤
│ Card.Body — Form sections                  │
│                                            │
│  Sección · Identificación                  │
│  ┌──────────────────────────┐              │
│  │ FormField: ID            │              │
│  │ FormField: Nombre        │              │
│  │ FormField: Tipo (Select) │              │
│  │ FormField: Raza          │              │
│  └──────────────────────────┘              │
│                                            │
│  Sección · Datos físicos                   │
│  ┌──────────────────────────┐              │
│  │ FormField: Nacimiento    │              │
│  │ FormField: Peso          │              │
│  │ FormField: Salud         │              │
│  │ FormField: Ubicación     │              │
│  └──────────────────────────┘              │
│                                            │
├────────────────────────────────────────────┤
│ Card.Footer                                │
│   ButtonGroup align="end"                  │
│     Cancelar · Guardar                     │
└────────────────────────────────────────────┘
```

### Estructura — multi-step

Para flujos largos (ej. "Registrar producción de leche con insumos consumidos") se añade un `<Stepper>` arriba del `Card.Body`:

```
[ 1 Datos básicos ]──[ 2 Insumos consumidos ]──[ 3 Confirmación ]
   ✓ completado        ● actual                  ○ pendiente
```

### Composición

```tsx
<Form
  schema={animalSchema}                  // zod
  defaultValues={defaults}
  onSubmit={save}
  steps={["Identificación", "Datos físicos", "Notas"]}    // opcional
>
  {(step) => (
    <>
      {step === 0 && <IdentificacionStep />}
      {step === 1 && <DatosFisicosStep />}
      {step === 2 && <NotasStep />}
    </>
  )}
</Form>
```

### Props

```ts
type FormProps<T> = {
  schema: ZodType<T>;                 // validación
  defaultValues?: DeepPartial<T>;
  onSubmit: (values: T) => Promise<void> | void;
  steps?: string[];                   // si está, se vuelve multi-step
  initialStep?: number;
  submitLabel?: string;               // default "Guardar"
  cancelLabel?: string;               // default "Cancelar"
  onCancel?: () => void;
  loading?: boolean;
  children: ReactNode | ((step: number) => ReactNode);
};

type FormSectionProps = {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;                // FormFields
};
```

### Componentes que usa

`<Card>` · `<FormField>` (de moléculas) · `<ButtonGroup>` · `<Stepper>` · `<Toast>` (al guardar) · `<Alert>` (errores globales del servidor).

### Estilo

- `Card.Body` con padding 24 px. Secciones separadas por 24 px verticales.
- `FormSection.Title`: 14 px / 600. `description`: 13 px / 400 / secondary.
- Layout interno: grid 2 columnas (`gap: 16px 20px`) en desktop, 1 columna `< 768px`.
- Stepper: chips numerados conectados por línea de 1 px. Activo: bg `--color-primary` / fg blanco. Completado: bg `--color-primary-50` / icon `check`. Pendiente: borde `--color-border-strong`, bg blanco, fg muted.

### Estados

| Estado | Comportamiento |
|---|---|
| `idle` | botón submit habilitado |
| `submitting` | `<Button loading>`; toda la card `aria-busy`; inputs deshabilitados |
| `error` (validation) | scroll al primer campo con error; `<FormField error>` se ilumina |
| `error` (server) | `<Alert variant="error">` arriba del body con `action: Reintentar` |
| `success` | `toast.success` + `onCancel?.()` + reset opcional |
| multi-step / cambio | botón `Atrás` (secondary) y `Siguiente` (primary); en último paso `Siguiente` → `Guardar` |
| step inválido | bloquea avance hasta que los campos del step actual sean válidos |

### Accesibilidad

- `<form noValidate>`; validación es de zod, no del navegador.
- `aria-live="polite"` en el contenedor del Alert para que el lector anuncie errores del servidor.
- Stepper con `role="list"` y cada paso `role="listitem"` + `aria-current="step"` en el activo.

---

## 5. `<Modal>` / `<Dialog>`

Diálogo central. Para crear/editar registros, confirmaciones destructivas, asistentes cortos. Bloquea la página detrás de un overlay.

### Estructura

```
┌──── overlay (scrim) ─────────────────────┐
│                                          │
│      ┌─── Dialog ─────────────────┐      │
│      │  Title              [ × ]  │      │
│      │  Description (opcional)    │      │
│      ├────────────────────────────┤      │
│      │  Body                      │      │
│      │  (form / contenido)        │      │
│      ├────────────────────────────┤      │
│      │       Cancelar  [Guardar]  │      │
│      └────────────────────────────┘      │
│                                          │
└──────────────────────────────────────────┘
```

### Composición

```tsx
<Modal open={open} onOpenChange={setOpen} size="md">
  <Modal.Header>
    <Modal.Title>Registrar vacuna</Modal.Title>
    <Modal.Description>Aplicada hoy a un animal de la finca.</Modal.Description>
  </Modal.Header>
  <Modal.Body>
    <Form schema={vacunaSchema} onSubmit={save}>
      ...
    </Form>
  </Modal.Body>
  <Modal.Footer>
    <Button variant="secondary" onClick={() => setOpen(false)}>Cancelar</Button>
    <Button variant="primary" onClick={submit}>Registrar</Button>
  </Modal.Footer>
</Modal>
```

Variante imperativa para confirmaciones:

```tsx
const ok = await confirm({
  variant: "destructive",
  title: "Eliminar animal",
  description: "Se eliminarán también sus vacunas y registros de producción. Esta acción no se puede deshacer.",
  confirmLabel: "Eliminar",
  cancelLabel: "Cancelar",
});
if (ok) deleteAnimal(id);
```

### Props

```ts
type ModalProps = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  size?: "sm" | "md" | "lg" | "xl";   // 380 / 520 / 720 / 960 px
  variant?: "default" | "destructive";
  closeOnEsc?: boolean;               // default true
  closeOnOverlay?: boolean;           // default true (false en flujos críticos)
  initialFocus?: RefObject<HTMLElement>;
  preventScroll?: boolean;            // default true
  ariaLabel?: string;                 // si no hay <Modal.Title>
};
```

### Componentes que usa

`<IconButton>` (close) · `<Form>`, `<DataTable>`, `<Card>` u otros como cuerpo · `<ButtonGroup>` en footer · `<Alert>` para confirmaciones destructivas.

### Estilo

- Overlay: `rgba(13, 42, 31, 0.45)`; con `backdrop-filter: none` (consistente con la regla "no glass" del producto).
- Dialog: bg blanco, radius `--radius-xl` (14), `box-shadow: --shadow-xl`, padding 0; cada sección controla su padding (24 px header, 24 px body, 16–20 px footer con border-top `--color-border`).
- Title: 20 px / 600 / `--color-text`. Description: 13 px / 400 / `--color-text-secondary`.
- Close button: icon-only (sin chrome) en esquina superior derecha del header.
- `variant="destructive"`: title con icono `alert-triangle` en `--color-error`; botón principal usa `<Button variant="danger">`.

### Estados

| Estado | Comportamiento |
|---|---|
| `closed` | no montado (o desmontado tras `onAnimationEnd`) |
| `opening` | fade in del overlay 180 ms + scale-up del dialog (0.96 → 1) 180 ms `--ease-emphasized` |
| `open` | foco en `initialFocus` o en el primer focusable; `body { overflow: hidden }` |
| `closing` | reverso de `opening`, 120 ms |
| submitting (form dentro) | botones deshabilitados; `closeOnOverlay = false` mientras dura |

### Accesibilidad

- `role="dialog"`, `aria-modal="true"`. `aria-labelledby` apunta a `Modal.Title`; `aria-describedby` a `Modal.Description`.
- **Focus trap**: Tab y Shift+Tab giran dentro del dialog. Esc cierra (salvo que `closeOnEsc=false`).
- Al cerrar, foco vuelve al elemento que abrió el modal.
- `prefers-reduced-motion`: la animación de entrada se reduce a sólo fade.

---

## Convenciones transversales (organismos)

- **Slot-first**: cada organismo expone subcomponentes en lugar de prop-bombing (`Sidebar.Group`, `Card.Header`, `Modal.Body`).
- **Layout shell** sugerido para cualquier página:

  ```tsx
  <AppShell>
    <Sidebar>...</Sidebar>
    <main>
      <Navbar>...</Navbar>
      <PageHeader title="..." description="..." actions={...} />
      <Stack gap={24}>
        {/* organismos */}
      </Stack>
    </main>
  </AppShell>
  ```

- **Densidad consistente**: todas las tablas comparten `density`. Forms y Modal heredan el mismo padding base (24 px).
- **Estado global**: paginación / sort / filtros se sincronizan con la URL (`useSearchParams`) — refresh no pierde el contexto.
- **i18n**: zero copy hardcoded en los organismos; el call-site provee todo el texto.
- **Responsivo**:
  - `< 768px`: Sidebar → Drawer; Navbar mantiene altura; DataTable hace scroll horizontal y oculta columnas marcadas como `priority="low"`.
  - `< 480px`: Modal `size="md"` se convierte en sheet vertical (full-height).
