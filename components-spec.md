# TerraCore — Atomic Components Spec

> Componentes atómicos del UI kit. Todos asumen que `colors_and_type.css` está cargado y que `<body class="tc-root">`.
> Stack objetivo: **React + TypeScript + Tailwind + shadcn/ui**. Las props siguen convenciones de shadcn (variantes vía `cva`, polimorfismo opcional vía `asChild`).

---

## 1. `<Button>`

Acción primaria del producto. Siempre lleva un verbo en imperativo (_Entrar_, _Guardar_, _+ Nuevo animal_).

### Props

```ts
type ButtonProps = {
  variant?: 'primary' | 'secondary' | 'accent' | 'ghost' | 'danger' // default "primary"
  size?: 'sm' | 'md' | 'lg' // default "md"
  iconLeft?: ReactNode // <Icon name="plus" />
  iconRight?: ReactNode
  loading?: boolean // muestra spinner, deshabilita
  disabled?: boolean
  fullWidth?: boolean // para forms (login)
  asChild?: boolean // shadcn-style polymorphism
  type?: 'button' | 'submit' // default "button"
} & ButtonHTMLAttributes<HTMLButtonElement>
```

### Variantes

| Variante    | Uso                                                    | bg / fg / border                                  |
| ----------- | ------------------------------------------------------ | ------------------------------------------------- |
| `primary`   | acción principal de la pantalla (_Entrar_, _Guardar_)  | `--color-primary` / blanco / —                    |
| `accent`    | acciones de creación destacadas (_+ Registrar vacuna_) | `--color-accent` / blanco / —                     |
| `secondary` | acciones secundarias (_Cancelar_, _⬇ CSV_)             | blanco / `--color-text` / `--color-border`        |
| `ghost`     | terciario, en menús y links de footer                  | transparente / `--color-text` / —                 |
| `danger`    | eliminar, revocar                                      | blanco / `--color-error` / `--color-error-border` |

### Tamaños

| Size | padding  | font-size | height | radius            |
| ---- | -------- | --------- | ------ | ----------------- |
| `sm` | 5×10 px  | 12 px     | 28 px  | `--radius-sm` (6) |
| `md` | 8×14 px  | 13 px     | 36 px  | `--radius-sm` (6) |
| `lg` | 10×18 px | 14 px     | 44 px  | `--radius-md` (8) |

### Estados

- **hover**: `primary` → `--color-primary-hover`; `secondary` → bg `--color-surface-sunken`.
- **active / pressed**: 1 px translate-Y, sin scale.
- **focus-visible**: anillo `--shadow-focus` (3 px verde translúcido).
- **disabled**: opacidad 0.45, `cursor:not-allowed`, sin hover.
- **loading**: spinner `Loader2` rotando a la izquierda; texto sigue visible; `aria-busy="true"`.

### Ejemplo

```tsx
<Button variant="primary" iconLeft={<Icon name="plus" />}>
  Nuevo animal
</Button>

<Button variant="secondary" iconLeft={<Icon name="download" />}>
  CSV
</Button>

<Button variant="danger" size="sm" iconLeft={<Icon name="trash-2" />}>
  Eliminar
</Button>

<Button variant="primary" loading>Guardando…</Button>
```

---

## 2. `<Input>`

Campo de texto base. Cubre `text`, `email`, `password`, `number`, `search`. `Textarea` es un componente hermano con la misma API visual.

### Props

```ts
type InputProps = {
  type?: "text" | "email" | "password" | "number" | "search" | "tel" | "url";
  size?: "sm" | "md";              // default "md"
  invalid?: boolean;               // borde rojo + texto de error externo
  iconLeft?: ReactNode;            // search → magnifying glass
  iconRight?: ReactNode;           // password → eye toggle
  prefix?: string;                 // "$"
  suffix?: string;                 // "kg", "L", "ml"
  disabledTip?: ReactNode;         // tooltip si está deshabilitado (default "Este campo no se puede editar.")
  ...InputHTMLAttributes
};

type TextareaProps = {
  rows?: number;                   // default 3
  resize?: "none" | "vertical";    // default "vertical"
  invalid?: boolean;
  ...TextareaHTMLAttributes
};
```

### Variantes / tipos

- **text / email**: comportamiento estándar, `autocomplete` apropiado.
- **password**: ocultación + opcional ojo a la derecha (`iconRight`).
- **number**: `inputMode="numeric"`, `font-variant-numeric: tabular-nums`, sufijo de unidad típicamente (`kg`, `L`, `ml`, `unidades`).
- **search**: `iconLeft` con lupa, placeholder _"Buscar nombre, ID o raza..."_.
- **textarea**: 3 filas por defecto, `resize: vertical`.

### Estilo base

- `padding: 8px 12px`, `radius: --radius-md` (8), `border: 1px solid --color-border`, fondo blanco, fuente 13 px.
- `:focus`: borde `--color-primary`, anillo `--shadow-focus`.
- `::placeholder`: `--color-text-muted`.
- **invalid**: borde `--color-error`, anillo rojo translúcido.
- **disabled**: bg `--color-surface-sunken`, fg `--color-text-muted`, sin hover.
- **readonly**: bg `--color-surface-sunken`, fg `--color-text`.

### Ejemplo

```tsx
<Label htmlFor="email" required>Correo electrónico</Label>
<Input id="email" type="email" placeholder="tu@finca.com" />

<Label htmlFor="peso">Peso</Label>
<Input id="peso" type="number" suffix="kg" inputMode="decimal" />

<Label htmlFor="search">Buscar</Label>
<Input id="search" type="search" iconLeft={<Icon name="search" />}
       placeholder="Buscar nombre, ID o raza..." />

<Label htmlFor="notas">Notas</Label>
<Textarea id="notas" rows={3} placeholder="Calibración anual vigente." />
```

---

## 3. `<Label>`

Etiqueta para un campo. Se muestra **encima** del control, nunca al lado.

### Props

```ts
type LabelProps = {
  htmlFor: string
  required?: boolean // añade asterisco ámbar
  optional?: boolean // añade " (opcional)" en muted
  size?: 'sm' | 'md' // default "md"
  children: ReactNode
}
```

### Estilo

- Font: 12 px, weight 600, color `--color-text`.
- Margin-bottom: 4 px (`--space-1`).
- `required`: añade `*` en `--color-accent` con `aria-hidden="true"`.
- `optional`: añade `(opcional)` en `--color-text-muted`, peso 400.

### Ejemplo

```tsx
<Label htmlFor="email" required>Correo electrónico</Label>
<Label htmlFor="notas" optional>Notas</Label>
```

---

## 4. `<Badge>`

Pill de estado. Compacto, sin foco, no interactivo (use `<Button>` si lo es).

### Props

```ts
type BadgeProps = {
  variant?: 'neutral' | 'success' | 'warning' | 'error' | 'info' | 'accent'
  size?: 'sm' | 'md' // default "md"
  iconLeft?: ReactNode
  children: ReactNode
}
```

### Variantes (bg / border / fg)

| Variante  | Background       | Border    | Foreground               | Ejemplo                                                 |
| --------- | ---------------- | --------- | ------------------------ | ------------------------------------------------------- |
| `success` | `#E8F5E9`        | `#A5D6A7` | `#1B5E20`                | _Saludable_ · _Bueno_                                   |
| `warning` | `#FFF8E1`        | `#FFE082` | `#7A4F01`                | _En tratamiento_ · _Regular_                            |
| `error`   | `#FFEBEE`        | `#EF9A9A` | `#7F1D1D`                | _Enfermo_ · _Fuera de servicio_ · _Venció hace 26 días_ |
| `info`    | `#E3F2FD`        | `#90CAF9` | `#0D47A1`                | _En cuarentena_                                         |
| `neutral` | `#F4F2EE`        | `#E5E7E1` | `--color-text-secondary` | _Bovino_ · categorías                                   |
| `accent`  | `--color-accent` | —         | blanco                   | fechas próximas en lista de vacunas                     |

### Estilo

- `padding: 2px 9px` (md) / `2px 7px` (sm), `radius: 999`, `font: 12px/600`, `border: 1px solid`.
- Una sola línea, sin truncar (los textos del producto son cortos por contrato).

### Ejemplo

```tsx
<Badge variant="success">Saludable</Badge>
<Badge variant="warning">En tratamiento</Badge>
<Badge variant="error">Enfermo</Badge>
<Badge variant="info">En cuarentena</Badge>
<Badge variant="accent">29 abr</Badge>
```

---

## 5. `<Icon>`

Wrapper sobre **Lucide**. Todo icono del producto se renderiza por aquí — nunca SVG inline, nunca emoji.

### Props

```ts
type IconProps = {
  name: LucideIconName // "plus" | "trash-2" | "leaf" | ...
  size?: 12 | 14 | 16 | 18 | 20 | 24 // default 16
  strokeWidth?: number // default 1.75
  color?: string // default "currentColor"
  decorative?: boolean // default true → aria-hidden
  label?: string // si no es decorativo: aria-label
}
```

### Reglas

- **Stroke 1.75** por defecto (la app usa 1.5–1.75; 1.75 lee mejor en 16 px).
- **Color por `currentColor`** salvo override — así un botón ámbar pasa el color al icono automáticamente.
- **Tamaños canónicos**:
  - `12 px` — sufijos en pills muy pequeñas
  - `14 px` — botones `sm`
  - `16 px` — botones `md`, sidebar, acciones de tabla _(canon del producto)_
  - `18–20 px` — KPI chips
  - `24 px` — empty-state, tabs grandes
- **Decorativo por defecto** (`aria-hidden`); si el icono es la única información del botón (icon-only), pasa `label` y se aplica `aria-label`.

### Ejemplo

```tsx
<Icon name="plus" />                      // 16 px, currentColor
<Icon name="alert-triangle" size={18} color="var(--color-warning)" />
<Button variant="primary" iconLeft={<Icon name="syringe" />}>Registrar vacuna</Button>
```

---

## 6. `<Checkbox>`

Selección múltiple. Para "Recordarme", filtros multi-select, selección de filas en tablas.

### Props

```ts
type CheckboxProps = {
  checked?: boolean
  defaultChecked?: boolean
  indeterminate?: boolean // header de tabla cuando hay selección parcial
  onCheckedChange?: (v: boolean) => void
  disabled?: boolean
  label?: ReactNode // si va inline (sin <Label> separado)
  description?: ReactNode // sub-texto en muted
  size?: 'sm' | 'md' // default "md"
  invalid?: boolean
}
```

### Estados visuales

| Estado          | Visual                                     |
| --------------- | ------------------------------------------ |
| `unchecked`     | caja blanca, borde `--color-border-strong` |
| `hover`         | borde `--color-primary`                    |
| `checked`       | bg `--color-primary`, check blanco         |
| `indeterminate` | bg `--color-primary`, dash blanco          |
| `focus-visible` | anillo `--shadow-focus`                    |
| `disabled`      | opacidad 0.45                              |
| `invalid`       | borde `--color-error`                      |

### Estilo

- Tamaño: 16 px (md), 14 px (sm). Radio: 4 px (`--radius-xs`).
- Click area expandida vía `<label>` envolvente — toda la fila es clickable.

### Ejemplo

```tsx
<Checkbox label="Recordarme" defaultChecked />

<Checkbox
  label="Solo animales con alertas"
  description="Filtra por salud != Saludable"
  onCheckedChange={setOnlyAlerts}
/>
```

---

## 7. `<Radio>` y `<RadioGroup>`

Selección única dentro de un grupo. _Tipo de animal_ (Bovino / Porcino / Equino), _Stock_ (Todos / Bajo / Crítico).

### Props

```ts
type RadioGroupProps = {
  value?: string
  defaultValue?: string
  onValueChange?: (v: string) => void
  name: string
  orientation?: 'horizontal' | 'vertical' // default "vertical"
  disabled?: boolean
}

type RadioProps = {
  value: string
  label?: ReactNode
  description?: ReactNode
  disabled?: boolean
}
```

### Estados visuales

| Estado          | Visual                                                             |
| --------------- | ------------------------------------------------------------------ |
| `unchecked`     | círculo 16 px, borde `--color-border-strong`, bg blanco            |
| `checked`       | borde `--color-primary` 5 px (anillo) + dot interno blanco/primary |
| `hover`         | borde `--color-primary`                                            |
| `focus-visible` | anillo `--shadow-focus`                                            |
| `disabled`      | opacidad 0.45                                                      |

### Ejemplo

```tsx
<Label>Tipo de animal</Label>
<RadioGroup name="tipo" defaultValue="bovino" orientation="horizontal">
  <Radio value="bovino"  label="Bovino" />
  <Radio value="porcino" label="Porcino" />
  <Radio value="equino"  label="Equino" />
  <Radio value="ovino"   label="Ovino" />
</RadioGroup>
```

---

## 8. `<Toggle>` (Switch)

Encendido/apagado de una preferencia. Ej: _Enviar alertas por correo_, _Mostrar columnas archivadas_. **No** se usa para filtros de listas (usar `Checkbox`).

### Props

```ts
type ToggleProps = {
  checked?: boolean
  defaultChecked?: boolean
  onCheckedChange?: (v: boolean) => void
  disabled?: boolean
  size?: 'sm' | 'md' // default "md"
  label?: ReactNode // typically right-side
  description?: ReactNode
}
```

### Estilo

- Pista: 36×20 px (md), 28×16 px (sm), `radius: 999`.
- Pulgar: 16 px (md) / 12 px (sm), blanco, `box-shadow: --shadow-sm`.
- **Off**: pista `--color-border-strong` (#CFD2CC).
- **On**: pista `--color-primary` (#1B4332), pulgar a la derecha.
- **Hover**: pista oscurece 4 %.
- **Focus-visible**: anillo `--shadow-focus`.
- **Disabled**: opacidad 0.45.
- Transición: `180 ms cubic-bezier(0.2, 0, 0.1, 1)` (translate del pulgar + bg de la pista).

### Ejemplo

```tsx
<Toggle
  label="Enviar alertas por correo"
  description="Recibe un correo cuando una vacuna esté por vencer."
  defaultChecked
/>

<Toggle label="Mostrar archivadas" size="sm" />
```

---

## Conventions resumen

- **Todos los componentes aceptan `className`** y se mezclan con `cn()` (shadcn).
- **Polimorfismo `asChild`** en `Button` y `Badge` para wrappers de routing (`<Link>`).
- **i18n**: el producto es Spanish-first; los componentes no traducen — el call-site pasa el texto.
- **Forma controlada/no-controlada**: cada componente acepta tanto `value`/`onChange` como `defaultValue` (RHF-friendly).
- **Foco accesible**: nunca eliminamos `:focus-visible`. El anillo verde translúcido es el único foco aceptado.
