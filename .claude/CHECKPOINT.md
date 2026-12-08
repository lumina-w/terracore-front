Estado al 2026-12-07. Cambio en curso: adopción de engineering-standards v1.9.0 (issue #342) en la rama chore/adopt-renovate-v1-9, cortada de dev en 9fa6845 (ya con el PR #341 mergeado).

Qué hizo este cambio: paso 1 del issue. `renovate.json` en la raíz, copia idéntica de `templates/renovate/renovate.json` (extiende `configs/renovate/default.json`; el repo no tenía `customManagers` propios). No había `.github/dependabot.yml` que borrar.

No hecho en este PR, con motivo:
- Paso 2 (`docs_check.py --enforce` y `enforce: true`): el repo no tiene caller de `shared-docs-check.yml` (ni el job `toc`), y el script no se pudo ejecutar en el entorno del agente. Lectura estática de lo que reportaría: faltan en la raíz `AGENTS.md` (PR #290), `SECURITY.md`, `CONTRIBUTING.md` (hoy en `docs/`), `CHANGELOG.md`; falta `docs/architecture.md` (existe `docs/ARCHITECTURE.md`, el check distingue mayúsculas); el README debe abrir con `# TerraCore Frontend` y repetir "TerraCore Frontend: offline-first React app for farm operations, livestock, crops and finance.". Enlaces, anclas, variables de `.env.example` y scripts documentados no verificados. Además el job `toc` fallaría en todo Markdown con dos o más `##` sin `## Contents`. Necesita su propio PR.
- Paso 3 (`.agents/agent-standard.md`): el repo nunca lo adoptó; está en el PR #290, abierto, que hay que actualizar a la copia de v1.9.0.

Ya en dev, pendiente de promoción: refs de los workflows a engineering-standards v1.9.0 (PR #341, mergeado).

Pendiente: la dueña instala la App de Renovate en la organización `lumina-w` ("Owner" del CHANGELOG 1.9.0) y borra los secrets `PROMOTE_TOKEN` y `DEV_STANDARDS_DEPLOY_KEY`. Siguen pendientes de antes: configuración de Meta para WhatsApp por la dueña, webhook de estado de entrega de Meta, los formatos de encabezado de Excel difieren entre front y back, y los topes de tamaño y filas están duplicados a mano.
