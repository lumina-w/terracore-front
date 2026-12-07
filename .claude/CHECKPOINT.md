Estado al 2026-12-07. Cambio en curso: adopción de engineering-standards (issue #356, "Adopt engineering-standards", que agrupa v1.4.0, v1.6.0, v1.7.0 y v1.9.0) en la rama chore/adopt-engineering-standards, cortada de dev en 1c10e2a (ya con el PR #355, upgrade a v1.11.1, mergeado). PR #360 (draft, base dev).

Qué hizo este cambio: paso de v1.7.0. `docs/CONTRIBUTING.md` lleva la sección "Branches and commits" de `templates/docs/CONTRIBUTING.md` sin cambios, reemplaza la tabla "Estructura de branches" y la lista "Mensajes de commit" que la duplicaban (lo propio del repo, rama base `dev` y qué workflows validan commits y títulos, pasó a "Flujo de trabajo") y agrega `## Contents`, escrito a mano con las reglas de `docs_toc.py` (el script no se pudo ejecutar en el entorno del agente).

Arreglo de CI (ronda 1 de fix): `ci / Lint, build & test` falló en `src/test/profilePassword.test.tsx` ("creates the first password of a Google account..."), ajeno al diff de docs. Era una carrera del test: `ProfileModal` arranca con `hasPassword = true` (muestra "Contraseña actual") y la quita cuando llega `/auth/users/me/`; el test afirmaba la ausencia apenas aparecía "Guardar cambios", que ya existe antes de esa respuesta. Ahora espera la ausencia con `waitFor`; la afirmación es la misma. Los cinco comandos de done pasan en local (321 archivos, 2915 tests).

Ya resuelto en dev por el PR #355, sin cambio en #360:
- `.agents/agent-standard.md` (v1.4.0, v1.6.0, v1.9.0 paso 3): idéntico byte a byte a v1.11.1 (`cmp`).
- `renovate.json` (v1.9.0 paso 1): preset fijado en `#v1.11.1`; no hay `.github/dependabot.yml`.

Pendiente del issue #356 (debe quedar abierto):
- v1.9.0 paso 2: no hay caller de `shared-docs-check.yml` (ni job `toc`); `docs_check.py --enforce` no se pudo ejecutar. Lectura estática previa (checkpoint anterior): faltan en la raíz `AGENTS.md` (PR #290 abierto), `SECURITY.md`, `CONTRIBUTING.md` (hoy en `docs/`), `CHANGELOG.md`; `docs/architecture.md` en minúsculas; título y descripción del README; el job `toc` fallaría en todo Markdown con dos o más `##` sin `## Contents`. Necesita su propio PR, que toca `.github/workflows/` y pide revisión de la dueña.
- El repo sigue sin `AGENTS.md` (PR #290) y `CLAUDE.md` no importa `@AGENTS.md`.

Pendiente: la dueña instala la App de Renovate en la organización `lumina-w` y borra los secrets `PROMOTE_TOKEN` y `DEV_STANDARDS_DEPLOY_KEY`. Siguen pendientes de antes: configuración de Meta para WhatsApp por la dueña, webhook de estado de entrega de Meta, los formatos de encabezado de Excel difieren entre front y back, y los topes de tamaño y filas están duplicados a mano.
