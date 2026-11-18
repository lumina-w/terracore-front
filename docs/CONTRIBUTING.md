# Contribuir a TerraCore Frontend

Última actualización: 2026-10-04

## Requisitos previos

Ver [docs/SETUP.md](SETUP.md) para setup local.

## Convenciones de código

### TypeScript

- Modo strict activado (`tsconfig.app.json`). No usar `any`.
- Todas las interfaces en `types.ts` del feature correspondiente.
- Alias `@/` para imports desde `src/`.

### Componentes

- Nombres en PascalCase: `AnimalesPage`, `SidebarNav`.
- Archivos: el repo mezcla kebab-case (`animales-page.tsx`, `page-header.tsx`) y PascalCase (`SidebarNav.tsx`); sigue el estilo de la carpeta donde creas el archivo.
- Cada componente de página delega toda la lógica al hook del feature — no fetch directo en la página.

### Estilos

Las reglas de diseño (componentes compartidos, chips de tipo, tarjetas KPI, estilos) están en `docs/DESIGN.md`.

### Linting

```bash
npm run lint    # Debe pasar con 0 errores y 0 warnings
```

Prettier está configurado (`.prettierrc`): `npm run format` formatea `src/` a mano y
`npm run format:check` es el que corre el CI. No hay hook local que lo dispare.

## Estructura de branches

| Prefijo             | Cuándo                                |
| ------------------- | ------------------------------------- |
| `feat/<nombre>`     | Nueva funcionalidad                   |
| `fix/<nombre>`      | Corrección de bug                     |
| `chore/<nombre>`    | Dependencias, config, CI              |
| `refactor/<nombre>` | Refactor sin cambio de comportamiento |
| `docs/<nombre>`     | Solo documentación                    |
| `test/<nombre>`     | Solo tests                            |
| `security/<nombre>` | Correcciones de seguridad             |

Branch base: `dev`. Toda rama nueva sale de `dev` y su PR va a `dev`. El release
sigue `dev` → `stg` → `main`: nunca hay un PR directo de `dev` a `main`
(`.github/workflows/validate-pr-base.yml` lo rechaza en CI).

## Flujo de trabajo

1. Crear branch desde `dev`:
   ```bash
   git checkout dev && git pull
   git checkout -b feat/mi-feature
   ```
2. Hacer cambios. Correr lint y tests antes del commit:
   ```bash
   npm run format:check
   npm run lint
   npm run test
   npm run build
   ```
3. Abrir PR a `dev` (no draft). El CI (`ci.yml`) debe pasar.
4. No hay paso de merge manual: `automerge-dev.yml` arma el squash auto-merge en
   todo PR a `dev` que no sea draft y venga de una rama de este repo, así que el
   PR se mergea solo en cuanto los checks requeridos salen en verde. Un check en
   rojo deja el PR abierto. La excepción son los PR de Dependabot: esos quedan
   abiertos hasta que Valentina los revise y los mergee a mano.
5. Tampoco hay que borrar la rama a mano: GitHub la borra al mergear
   ("Automatically delete head branches" está activo) y
   `delete-merged-branches.yml` barre cada 12 h las que queden.

Las promociones no funcionan así. `dev -> stg` lo abre y mergea el job diario
`promote-dev-to-stg.yml`; fuera de ese job, solo Valentina. `stg -> main` lo
mergea Valentina a mano, siempre, sin importar cómo salgan los checks: los
checks verdes son requisito, nunca disparador.

## Claude Code en este repo

Claude Code está autorizado a commitear, pushear y abrir el PR contra `dev` sin
pedir permiso, siguiendo el mismo flujo de arriba: una rama y un PR por tarea.
No mergea nada a mano — a `dev` lo mergea el workflow, y a `stg`/`main` solo
Valentina. La regla completa vive en `CLAUDE.md` § Shared git flow, que manda
sobre este archivo si los dos dicen algo distinto.

## Mensajes de commit

Formato: `<type>(<scope>): <imperative summary>`, en inglés, scope obligatorio,
minúscula después de los dos puntos, máximo 72 caracteres. Aplica igual al
título del PR, que es el commit que queda en `dev` tras el squash.

- Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`,
  `ci`, `chore`, `revert`.
- Scopes: `api`, `ui`, `db`, `auth`, `ci`, `deploy`, `docs`, `config`, `tests`,
  `security`, `deps`, `core`, `seo`, `a11y`, `billing`.

CI lo valida con `.commitlintrc.json` (`commit-lint.yml` en cada push,
`pr-title.yml` en el título del PR). Detalle en `CLAUDE.md` § Shared git flow.

Ejemplo:

```
feat(ui): add a species filter to the animals table
fix(auth): stop the redirect loop when mustChangePassword is true
```

## Agregar un nuevo módulo (feature)

Seguir el patrón documentado en [docs/ARCHITECTURE.md](ARCHITECTURE.md#patrón-feature-module):

1. Crear `src/features/<nombre>/` con page, service, types
2. Crear `src/hooks/use<Nombre>.ts`
3. Agregar ruta en `App.tsx` (con el guard correcto)
4. Agregar enlace en `src/components/layout/navigation.ts` (aparece en el menú lateral y en el inferior) y su paso en `tourService.ts`

Si el módulo requiere un plan específico, usar `PlanRoute` en lugar de `ProtectedRoute`.

## CI

GitHub Actions (`ci.yml`) corre en cada pull request, llamando al workflow compartido
`shared-ci-vite-react.yml` de `lumina-w/agents`, más un build de Docker de comprobación y un
escaneo de secretos con gitleaks. Los pasos del frontend son los cuatro scripts:

```
npm run format:check → npm run lint → npm run test → npm run build
```

Un PR no debe romperse si estos cuatro pasos pasan localmente.
