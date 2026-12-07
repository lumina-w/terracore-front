# Contribuir a TerraCore Frontend

Última actualización: 2026-12-07

## Contents

<!-- toc -->
- [Requisitos previos](#requisitos-previos)
- [Convenciones de código](#convenciones-de-código)
  - [TypeScript](#typescript)
  - [Componentes](#componentes)
  - [Estilos](#estilos)
  - [Linting](#linting)
- [Branches and commits](#branches-and-commits)
  - [Branch names](#branch-names)
  - [Commit messages](#commit-messages)
- [Flujo de trabajo](#flujo-de-trabajo)
- [Claude Code en este repo](#claude-code-en-este-repo)
- [Agregar un nuevo módulo (feature)](#agregar-un-nuevo-módulo-feature)
- [CI](#ci)
<!-- tocstop -->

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

## Branches and commits

The values below come from `rules/flow.json` (`branch_naming`) and
`rules/commit-format.env` in `lumina-w/engineering-standards`, which the hooks
and CI enforce. A test there keeps this table identical to them.

### Branch names

Format: `<type>/<short-kebab-case-description>`, or
`<type>/<TICKET-123>-<description>` with a ticket.

| Type | Use it for |
|---|---|
| `feature` | A new capability (`feat` is accepted too) |
| `fix` | A bug fix |
| `chore` | Maintenance with no behaviour change |
| `refactor` | Restructuring code without changing behaviour |
| `docs` | Documentation only |
| `test` | Tests only |
| `security` | A security fix or hardening |

- One task, one branch, one pull request.
- Never a `claude/` prefix or any tool's auto-generated name.
- Exempt: `renovate/*` and `dependabot/*`, opened by bots.

### Commit messages

Format: `<type>(<scope>): <imperative description>`

| Rule | Value |
|---|---|
| Scope | Mandatory, from the list below |
| Header length | 72 characters at most (a trailing ` (#<number>)` does not count) |
| Description | Imperative, lowercase after `: `, no trailing period, no em dash |
| Body | Optional: why the change exists, not what the diff does |
| Breaking change | `!` after the scope and a `BREAKING CHANGE:` footer |

| Type | Use it for |
|---|---|
| `feat` | A new feature |
| `fix` | A bug fix |
| `docs` | Documentation only |
| `style` | Formatting with no logic change |
| `refactor` | Code change that neither fixes nor adds |
| `perf` | A performance improvement |
| `test` | Adding or fixing tests |
| `build` | Build system, packaging or dependency tooling |
| `ci` | CI configuration and workflows |
| `chore` | Maintenance that fits no other type |
| `revert` | Reverting an earlier commit |

| Scope | Area |
|---|---|
| `api` | API endpoints and contracts |
| `ui` | User interface |
| `db` | Database, models and migrations |
| `auth` | Authentication and authorization |
| `ci` | CI pipelines |
| `deploy` | Deployment and infrastructure |
| `docs` | Documentation |
| `config` | Configuration and rules |
| `tests` | Test suites and fixtures |
| `security` | Security controls |
| `deps` | Dependencies |
| `core` | Core domain logic |
| `seo` | Search engine optimization |
| `a11y` | Accessibility |
| `billing` | Billing and payments |
| `release` | Versions and releases |

Examples: `feat(auth): add password reset endpoint`,
`fix(ui): keep the toast above open dialogs`.

The pull request title uses the same format; it becomes the merge commit's
message.

## Flujo de trabajo

Branch base: `dev`. Toda rama nueva sale de `dev` y su PR va a `dev`. El release
sigue `dev` → `stg` → `main`: nunca hay un PR directo de `dev` a `main`
(`.github/workflows/validate-pr-base.yml` lo rechaza en CI).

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
4. No hay paso de merge manual: `automerge-dev.yml` arma el auto-merge con merge commit en
   todo PR a `dev` que no sea draft y venga de una rama de este repo, así que el
   PR se mergea solo en cuanto los checks requeridos salen en verde. Un check en
   rojo deja el PR abierto.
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

## Agregar un nuevo módulo (feature)

Seguir el patrón documentado en [docs/ARCHITECTURE.md](ARCHITECTURE.md#patrón-feature-module):

1. Crear `src/features/<nombre>/` con page, service, types
2. Crear `src/hooks/use<Nombre>.ts`
3. Agregar ruta en `App.tsx` (con el guard correcto)
4. Agregar enlace en `src/components/layout/navigation.ts` (aparece en el menú lateral y en el inferior) y su paso en `tourService.ts`

Si el módulo requiere un plan específico, usar `PlanRoute` en lugar de `ProtectedRoute`.

## CI

GitHub Actions (`ci.yml`) corre en cada pull request, llamando al workflow compartido
`shared-ci-vite-react.yml` de `lumina-w/engineering-standards`, más un build de Docker de comprobación y un
escaneo de secretos con gitleaks. Los pasos del frontend son los cuatro scripts:

```
npm run format:check → npm run lint → npm run test → npm run build
```

Un PR no debe romperse si estos cuatro pasos pasan localmente.

El formato de commits y del título del PR (§ Branches and commits) lo valida
`.commitlintrc.json`: `commit-lint.yml` en cada push y `pr-title.yml` en el
título del PR. Detalle en `CLAUDE.md` § Shared git flow.
