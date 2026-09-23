Estado al 2026-09-23 12:17 UTC.

Flujo Claude y CI de ramas, alineado con terracore-back: PRs #119, #121, #122 y #123, todos mergeados a dev por auto-merge; el PR #118 (auto-merge por etiqueta) se cerró por superado. Claude commitea, pushea y abre el PR contra dev sin pedir permiso. automerge-dev.yml arma squash auto-merge en todo PR no-draft a dev que venga de una rama del repo, salvo forks y Dependabot (filtra por github.event.pull_request.user.login, no por github.actor). stg y main los mergea la usuaria a mano siempre. delete-merged-branches.yml barre cada 12 h (04:30 y 16:30 UTC). Los dos workflows son byte-idénticos en front y back y se cambian juntos. La regla completa está en CLAUDE.md § Claude workflow.

Hallazgo sin resolver: la usuaria activó "Automatically delete head branches", pero la rama del PR #123 (mergeado por auto-merge a las 12:16 UTC) no se borró; tampoco la del #164 en back. CLAUDE.md § Git flow y docs/CONTRIBUTING.md paso 5 dicen que GitHub borra la rama al mergear, y eso todavía no está confirmado. Mientras tanto, el barrido cada 12 h es la limpieza que sí funciona.

Pendiente en front: los PRs #112, #113 y #114 de Dependabot siguen abiertos; esperan revisión y merge a mano.
