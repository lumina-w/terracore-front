Estado al 2026-12-07. Cambio en curso: adopción de engineering-standards v1.0.0 (issue #323) en la rama docs/recopy-shared-git-flow-v1-0-1, cortada de dev en 68fe844.

Qué hizo este cambio: `.claude/shared-git-flow.md` recopiado de `docs/claude-git-flow.md` de engineering-standards (idéntico en v1.0.0, v1.0.1 y main), con la cabecera que nombra v1.0.1. El texto ya describe la App `lumina-w-automerge` en lugar de `PROMOTE_TOKEN`, Renovate y la revisión de CODEOWNERS para cambios de CI.

Los pasos 1 y 2 del issue (pasar `AUTOMERGE_APP_PRIVATE_KEY`, quitar `PROMOTE_TOKEN` y `DEV_STANDARDS_DEPLOY_KEY`) ya están en dev por el PR #324 (subida de refs a v1.0.1, mergeado), que los hizo junto con el cambio de ref. `automerge-dev.yml` usa `secrets: inherit`, que ya pasa la clave de la App. Este repo no tiene `shared-release-main-only.yml` (no es main-only).

Ya en dev, pendiente de promoción: refs de engineering-standards v1.0.1 con los secrets de la App (PR #324).

Pendiente: la dueña borra los secrets `PROMOTE_TOKEN` y `DEV_STANDARDS_DEPLOY_KEY` (ver "Owner" en el CHANGELOG 1.0.0 de engineering-standards). Siguen pendientes de antes: configuración de Meta para WhatsApp por la dueña, webhook de estado de entrega de Meta, los formatos de encabezado de Excel difieren entre front y back, y los topes de tamaño y filas están duplicados a mano. Lo que falta de la checklist de adopción (`AGENTS.md`, `.agents/agent-standard.md`) está en el PR #290, abierto.
