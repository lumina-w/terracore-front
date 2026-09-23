# Contribuir a TerraCore Frontend

## Requisitos previos

Ver [docs/SETUP.md](SETUP.md) para setup local.

## Convenciones de código

### TypeScript

- Modo strict activado (`tsconfig.app.json`). No usar `any`.
- Todas las interfaces en `types.ts` del feature correspondiente.
- Alias `@/` para imports desde `src/`.

### Componentes

- Nombres en PascalCase: `AnimalesPage`, `SidebarNav`.
- Archivos de componentes en kebab-case: `animales-page.tsx`, `sidebar-nav.tsx`.
- Cada componente de página delega toda la lógica al hook del feature — no fetch directo en la página.

### Estilos

- Tailwind v4 — sin archivo `tailwind.config.js`.
- Usar `cn()` de `src/lib/utils.ts` para clases condicionales.
- No CSS-in-JS ni módulos CSS.

### Linting

```bash
npm run lint    # Debe pasar con 0 errores y 0 warnings
```

Prettier está configurado (`.prettierrc`) y se corre a mano con `npm run format`, que
formatea `src/`. No hay hook que lo dispare: el que bloquea el CI es ESLint.

## Estructura de branches

| Prefijo | Cuándo |
|---------|--------|
| `feature/<nombre>` | Nueva funcionalidad |
| `fix/<nombre>` | Corrección de bug |
| `docs/<nombre>` | Solo documentación |
| `chore/<nombre>` | Dependencias, config, CI |

Branch base: `dev`. Toda rama nueva sale de `dev` y su PR va a `dev`. El release
sigue `dev` → `stg` → `main`: nunca hay un PR directo de `dev` a `main`
(`.github/workflows/validate-pr-base.yml` lo rechaza en CI).

## Flujo de trabajo

1. Crear branch desde `dev`:
   ```bash
   git checkout dev && git pull
   git checkout -b feature/mi-feature
   ```
2. Hacer cambios. Correr lint y tests antes del commit:
   ```bash
   npm run lint
   npm run test
   ```
3. Abrir PR a `dev` (no draft). El CI (`ci.yml`) debe pasar.
4. No hay paso de merge manual: `automerge-dev.yml` arma el squash auto-merge en
   todo PR a `dev` que no sea draft y venga de una rama de este repo, así que el
   PR se mergea solo en cuanto los checks requeridos salen en verde. Un check en
   rojo deja el PR abierto. La excepción son los PR de Dependabot: esos quedan
   abiertos hasta que Valentina los revise y los mergee a mano.
5. Tampoco hay que borrar la rama a mano: `delete-merged-branches.yml` barre
   cada 12 h las ramas de PR ya mergeados a `dev`. "Automatically delete head
   branches" está activo, pero no ha borrado las ramas de los PR que mergea el
   auto-merge, así que puede quedar viva hasta 12 h.

`dev -> stg` y `stg -> main` no funcionan así: esos PR los mergea Valentina a
mano, siempre, sin importar cómo salgan los checks. Los checks verdes son
requisito, nunca disparador.

## Claude Code en este repo

Claude Code está autorizado a commitear, pushear y abrir el PR contra `dev` sin
pedir permiso, siguiendo el mismo flujo de arriba: una rama y un PR por tarea.
No mergea nada a mano — a `dev` lo mergea el workflow, y a `stg`/`main` solo
Valentina. La regla completa vive en `CLAUDE.md § Claude workflow`, que manda
sobre este archivo si los dos dicen algo distinto.

## Mensajes de commit

Formato: `<tipo>(<scope>): <descripción en presente>`

| Tipo | Cuándo |
|------|--------|
| `feat` | Nueva funcionalidad |
| `fix` | Corrección de bug |
| `docs` | Solo documentación |
| `style` | Cambios de formato sin lógica |
| `refactor` | Refactor sin nuevo feature ni fix |
| `test` | Tests |
| `chore` | Build, dependencias, CI |

Ejemplo:
```
feat(animales): agregar filtro por especie en tabla
fix(auth): corregir loop de redirect cuando mustChangePassword es true
```

## Agregar un nuevo módulo (feature)

Seguir el patrón documentado en [docs/ARCHITECTURE.md](ARCHITECTURE.md#patrón-feature-module):

1. Crear `src/features/<nombre>/` con page, service, types
2. Crear `src/hooks/use<Nombre>.ts`
3. Agregar ruta en `App.tsx` (con el guard correcto)
4. Agregar enlace en `src/components/layout/SidebarNav.tsx`

Si el módulo requiere un plan específico, usar `PlanRoute` en lugar de `ProtectedRoute`.

## CI

GitHub Actions (`ci.yml`) corre en cada push/PR a `main` y a `dev`:

```
npm ci → npm run lint → npm run test → npm run build
```

Un PR no debe romperse si estos tres pasos pasan localmente.
