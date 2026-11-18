# TerraCore — Molecules Spec

> Combinaciones de átomos. Asume `colors_and_type.css` cargado y los componentes atómicos definidos en `components-spec.md`.
> Stack: React + TS + Tailwind + shadcn/ui. Polimorfismo y `className` aceptados en todos.

---

## 1. `<InputGroup>` — label + input + helper / error

Bloque vertical de un único campo. Maneja accesibilidad (`for`/`id`/`aria-describedby`/`aria-invalid`) en un solo sitio.

### Props

```ts
type InputGroupProps = {
  id?: string // generado si se omite
  label: ReactNode
  required?: boolean
  optional?: boolean
  helper?: ReactNode // texto auxiliar permanente
  error?: ReactNode // si está presente → invalid
  hint?: ReactNode // hint a la derecha del label (ej. "máx 50")
  tip?: ReactNode // explicación tras un ícono de ayuda junto al label
  disabledTip?: ReactNode // tooltip sobre el control deshabilitado o de solo lectura
  rules?: FieldRuleItem[] // checks bajo el campo mientras se llena; un error los reemplaza
  size?: 'sm' | 'md' // default "md"
  children: ReactElement<InputProps> // <Input/> o <Textarea/>
}
```

### Comportamiento

- Si `error` está presente: pasa `invalid` al hijo, sustituye `helper` por el mensaje de error en `--color-error-fg`, y agrega `aria-invalid="true"`.
- `helper` y `error` se conectan vía `aria-describedby={`${id}-help`}`.
- `required`: muestra `*` ámbar tras el label; **no** añade el atributo HTML `required` automáticamente — déjalo al call-site.
- `hint` se alinea a la derecha del label (mismo flex row), color `--color-text-muted`.

### Estructura

```
[ Label *           hint right-aligned ]
[ Input/Textarea/Select                ]
[ helper o error                       ]
```

- Gap vertical: 4 px (`--space-1`) entre label e input, 4 px entre input y helper.
- Helper: 12 px / 400 / `--color-text-muted`. Error: 12 px / 500 / `--color-error-fg`.

### Ejemplos

```tsx
<InputGroup
  label="Correo electrónico"
  required
  helper="Usa el correo de la finca."
>
  <Input type="email" placeholder="tu@finca.com" />
</InputGroup>

<InputGroup
  label="Peso"
  hint="máx. 1500 kg"
  error="Ingresa un número mayor a 0."
>
  <Input type="number" suffix="kg" defaultValue="-2" />
</InputGroup>

<InputGroup label="Notas" optional>
  <Textarea rows={3} placeholder="Calibración anual vigente." />
</InputGroup>
```

---

## 2. `<ButtonGroup>` — varios botones agrupados

Dos modos:

- **Toolbar** (default): botones separados con `gap`, sin tocar bordes. Para barras de acción de páginas (`+ Nuevo animal` / `⬇ CSV`).
- **Segmented**: botones pegados sin gap, bordes compartidos. Para "tabs ligeras" tipo _Iniciar sesión / Crear cuenta_ del login, o el filtro _Alertas / Historial / Por animal_ en Salud Animal.

### Props

```ts
type ButtonGroupProps = {
  variant?: 'toolbar' | 'segmented' // default "toolbar"
  size?: 'sm' | 'md' | 'lg' // se propaga a hijos
  align?: 'start' | 'end' | 'between' | 'center' // default "start"
  fullWidth?: boolean // segmented: que ocupe 100%
  ariaLabel?: string // requerido en segmented
  children: ReactNode
}

// Para segmented controlado:
type SegmentedProps = ButtonGroupProps & {
  value?: string
  onValueChange?: (v: string) => void
}
type SegmentProps = { value: string; children: ReactNode; disabled?: boolean }
```

### Comportamiento

- **Toolbar**: gap 8 px (`--space-2`); cada `<Button>` mantiene su variant/size.
- **Segmented**:
  - Fondo del contenedor: `--color-surface-sunken`, padding 4 px, radius `--radius-md`.
  - Hijos son `<Segment value>...`.
  - Activo: bg blanco, sombra `--shadow-xs`, color `--color-primary`, weight 600.
  - Inactivo: transparente, color `--color-text-secondary`.
  - Hover inactivo: color `--color-text`.
  - Cambia con `onValueChange`. Teclado: ←/→ navegan, Enter/Space seleccionan.

### Ejemplos

```tsx
{
  /* toolbar de página */
}
;<ButtonGroup align="end">
  <Button variant="secondary" iconLeft={<Icon name="download" />}>
    CSV
  </Button>
  <Button variant="primary" iconLeft={<Icon name="plus" />}>
    Nuevo animal
  </Button>
</ButtonGroup>

{
  /* segmented (login) */
}
;<Segmented value={tab} onValueChange={setTab} fullWidth ariaLabel="Modo de acceso">
  <Segment value="login">Iniciar sesión</Segment>
  <Segment value="signup">Crear cuenta</Segment>
</Segmented>

{
  /* segmented (Salud Animal) */
}
;<Segmented value={view} onValueChange={setView} ariaLabel="Vista de salud">
  <Segment value="alerts">Alertas (12)</Segment>
  <Segment value="history">Historial</Segment>
  <Segment value="byAnimal">Por animal</Segment>
</Segmented>
```

---

## 3. `<Card>` — superficie simple

La tarjeta es **el** primitivo de layout del producto. Página = stack de `Card`s.

### Subcomponentes

```ts
<Card>            // contenedor
  <Card.Header>   // título + acciones
    <Card.Title />
    <Card.Description />
    <Card.Actions />  // botones a la derecha
  </Card.Header>
  <Card.Body>     // contenido
  <Card.Footer>   // opcional: paginación, totales
</Card>
```

### Props del contenedor

```ts
type CardProps = {
  variant?: 'default' | 'muted' | 'alert-warning' | 'alert-error'
  padded?: boolean // default true → 24 px en body
  bordered?: boolean // default true
  elevation?: 'none' | 'sm' | 'md' // default "sm"
  asChild?: boolean
  children: ReactNode
}
```

### Variantes

| Variante        | bg                       | border                   | uso                             |
| --------------- | ------------------------ | ------------------------ | ------------------------------- |
| `default`       | `#FFFFFF`                | `--color-border`         | tarjeta normal                  |
| `muted`         | `--color-surface-sunken` | `--color-border`         | secciones secundarias           |
| `alert-warning` | `--color-warning-bg`     | `--color-warning-border` | _Próximas vacunaciones_ (ámbar) |
| `alert-error`   | `--color-error-bg`       | `--color-error-border`   | _Vacunas vencidas_ (rojo)       |

### Estilo

- `radius: --radius-lg` (10), `padding-body: 24px`, `padding-header: 16px 24px` (separador opcional con `border-bottom`).
- Sombra: `--shadow-sm` (md sólo en KPI tiles).
- `Card.Title`: 17 px / 600. `Card.Description`: 13 px / 400 / secondary.
- `Card.Actions`: flex row `gap:8px`, alineado a la derecha del header.

### Ejemplo

```tsx
<Card>
  <Card.Header>
    <div>
      <Card.Title>Producción últimos 6 meses</Card.Title>
      <Card.Description>Total de unidades producidas por mes.</Card.Description>
    </div>
    <Card.Actions>
      <Button variant="ghost" size="sm">Ver →</Button>
    </Card.Actions>
  </Card.Header>
  <Card.Body>
    <Chart data={...} />
  </Card.Body>
</Card>

<Card variant="alert-error">
  <Card.Header>
    <Card.Title>
      <Icon name="alert-circle" /> Vacunas vencidas (3)
    </Card.Title>
  </Card.Header>
  <Card.Body>{...}</Card.Body>
</Card>
```

---

## 4. `<SearchBar>`

Input de búsqueda con icono, opcional shortcut hint y opcional botón de filtros adicionales. Es el primer hijo de la mayoría de listas (Animales, Insumos, Herramientas, Producción).

### Props

```ts
type SearchBarProps = {
  value?: string
  defaultValue?: string
  onValueChange?: (v: string) => void
  onSubmit?: (v: string) => void
  placeholder?: string // default "Buscar..."
  size?: 'sm' | 'md' // default "md"
  shortcut?: string // ej. "⌘K" — chip a la derecha
  loading?: boolean // spinner reemplaza la lupa
  clearable?: boolean // default true → botón "x" cuando hay valor
  fullWidth?: boolean // default true
  filters?: ReactNode // dropdowns/selects al lado derecho
}
```

### Comportamiento

- Debounce recomendado en el call-site (300 ms).
- Enter dispara `onSubmit`; cualquier tecla dispara `onValueChange`.
- `Esc` limpia el valor si `clearable`.
- Al hacer focus, el icono lupa se oscurece de `--color-text-muted` a `--color-text-secondary`.
- Si `filters` se pasa, se renderizan en una fila `gap:8px` a la derecha de la barra (selects/comboboxes).

### Estilo

- Wrapper flex. Input ocupa 1fr; filters son `auto`.
- Lupa absoluta dentro del input, 16 px, `left:12px`.
- Shortcut chip: 11 px / mono / bg `--color-surface-sunken` / radius 4 / padding `2px 6px`.

### Ejemplos

```tsx
{
  /* listado de animales */
}
;<SearchBar
  placeholder="Buscar nombre, ID o raza..."
  onValueChange={setQuery}
  filters={
    <>
      <Select defaultValue="all" options={tipoOptions} ariaLabel="Tipo" />
      <Select defaultValue="all" options={saludOptions} ariaLabel="Salud" />
    </>
  }
/>

{
  /* búsqueda global con shortcut */
}
;<SearchBar shortcut="⌘K" placeholder="Buscar en TerraCore..." />
```

---

## 5. `<FormField>`

Bloque más alto que `InputGroup`: gestiona un campo dentro de un formulario controlado (React Hook Form-friendly). `InputGroup` es presentacional, `FormField` está conectado a un `name` del form.

### Props

```ts
type FormFieldProps<TName extends string = string> = {
  name: TName // path en RHF
  label: ReactNode
  required?: boolean
  optional?: boolean
  helper?: ReactNode
  hint?: ReactNode
  control?: Control<any> // RHF control (opcional si hay <FormProvider>)
  rules?: RegisterOptions // RHF rules
  render?: (field) => ReactNode // para controles custom
  // shortcuts: si no se pasa render, FormField renderiza un Input por defecto
  type?: InputProps['type']
  placeholder?: string
  prefix?: string
  suffix?: string
}
```

### Comportamiento

- Si hay `<FormProvider>` arriba, lee `formState.errors[name]` automáticamente y pasa el error a `InputGroup`.
- Sin RHF: actúa como `<InputGroup>` con `error` controlado externamente.
- `render` permite enchufar `<Select>`, `<RadioGroup>`, `<Toggle>`, `<DatePicker>`.

### Ejemplos

```tsx
const form = useForm<NuevoAnimal>({...});

<FormProvider {...form}>
  <form onSubmit={form.handleSubmit(save)}>

    <FormField name="nombre"
      label="Nombre" required
      placeholder="Ej. Gorda"
      rules={{ required: "Ingresa un nombre." }}
    />

    <FormField name="peso"
      label="Peso" hint="kg"
      type="number" suffix="kg"
      rules={{ min: { value: 0, message: "Debe ser mayor a 0." } }}
    />

    <FormField name="tipo" label="Tipo de animal" required
      render={(field) => (
        <Select {...field} options={tipoOptions} />
      )}
    />

    <FormField name="notas" label="Notas" optional
      render={(field) => <Textarea rows={3} {...field} />}
    />

    <ButtonGroup align="end">
      <Button variant="secondary" type="button">Cancelar</Button>
      <Button variant="primary" type="submit" loading={form.formState.isSubmitting}>
        Guardar
      </Button>
    </ButtonGroup>
  </form>
</FormProvider>
```

---

## 6. `<Toast>` y `<ToastProvider>`

Notificaciones no bloqueantes. Apiladas en la esquina inferior derecha (24 px de margen). Auto-dismiss 5 s por defecto; los `error` y los que tienen `action` requieren cerrar manualmente.

### Props

```ts
type ToastVariant = 'neutral' | 'success' | 'warning' | 'error' | 'info'

type ToastInput = {
  id?: string // generado si se omite
  variant?: ToastVariant // default "neutral"
  title: ReactNode // 1 línea, weight 600
  description?: ReactNode // 1–2 líneas
  duration?: number | null // ms; null = persistente
  action?: { label: string; onClick: () => void }
  onClose?: () => void
}

// API imperativa (sonner-style):
toast.success('Animal guardado', { description: 'POR-009 · Bovino' })
toast.error('No se pudo guardar.', { action: { label: 'Reintentar', onClick: retry } })
toast.warning('Vacuna vence en 3 días.')
toast.info('Sincronización en curso…')
```

### Comportamiento

- Apilado vertical, máx 4 visibles (resto en cola).
- Animación de entrada: slide-up 8 px + fade 180 ms `--ease-standard`.
- Salida: slide-right 8 px + fade 120 ms.
- Hover sobre cualquier toast: pausa el timer de todos.
- Cierre manual: botón `<Icon name="x" />` siempre visible arriba a la derecha.
- Acción: link-style botón a la derecha del cuerpo, color `--color-accent`, weight 600.

### Estilo por variante

| Variante  | bg     | border-left                  | icon                               | uso                 |
| --------- | ------ | ---------------------------- | ---------------------------------- | ------------------- |
| `success` | blanco | `4 px solid --color-success` | `check-circle-2` `--color-success` | "Vacuna registrada" |
| `warning` | blanco | `4 px solid --color-warning` | `alert-triangle` `--color-warning` | "Stock bajo en X"   |
| `error`   | blanco | `4 px solid --color-error`   | `alert-circle` `--color-error`     | "Error al guardar"  |
| `info`    | blanco | `4 px solid --color-info`    | `info` `--color-info`              | "Sincronizando…"    |
| `neutral` | blanco | `4 px solid --color-primary` | `bell` `--color-primary`           | aviso genérico      |

- Wrapper: 360 px de ancho, padding 14 px 16 px, radius `--radius-lg`, `box-shadow: --shadow-lg`.
- Title: 14 px / 600. Description: 13 px / 400 / `--color-text-secondary`. Margin-top 2 px.
- Icon: 18 px, en columna izquierda con 12 px de gap.

### Ejemplo

```tsx
// montar una vez en el root
;<ToastProvider />

// en cualquier componente
toast.success('Vacuna registrada', {
  description: 'Triple Bovina · BOV-013 · Dr. Carlos Menéndez',
})

toast.error('No se pudo guardar el animal.', {
  duration: null,
  action: { label: 'Reintentar', onClick: () => save() },
})

toast.warning('Stock bajo: Vacuna Aftosa + Brucella (24 dosis).')
```

---

## Convenciones transversales

- **Composición sobre props**: las moléculas exponen subcomponentes (`Card.Header`, `Segment`) en vez de prop-bombing (`headerTitle`, `headerActions`...).
- **`className` opcional** en todas, mezclado con `cn()`.
- **i18n**: todo el copy lo provee el call-site. Los toasts no tienen textos por defecto.
- **Foco**: `Tab` recorre los controles en orden visual; `Esc` cierra toasts y limpia search bars.
- **Densidad**: `size="sm"` reduce padding y font-size un escalón; útil en tablas densas y formularios laterales.
