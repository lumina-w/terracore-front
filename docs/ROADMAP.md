# Roadmap (terracore-front)

Pending items for this repo, from the product owner's decisions of 2026-10-03.
The product-wide roadmap, with the full description of each item, lives in
`terracore-docs` (`docs/roadmap-*.md`). This file only lists what changes here.

## Next

- **Remove CSV export from the Semilla plan in every module.** Semilla does not export. Today the
  export button is visible in Animales, Cultivos, Insumos, Producción and Salud Animal and answers
  with a plan notice. Hide the option for Semilla (and the export request flow with it).
- **Import from Excel besides CSV.** Needs the matching change in `terracore-back`.
- **Fix the offline production batch notice.** Saving a batch offline deducts the supplies on the
  device right away; the real value is reflected in Insumos once the connection returns and the
  batch syncs, so it is never deducted twice. The current notice asks the user to adjust Insumos by
  hand: replace it.
- **A facility is mandatory.** No module may create records or import CSV without a facility
  (Semilla has exactly one). After the first sign-in, guide the new admin through: complete the
  profile, add users, create the facility. Needs the matching validation in `terracore-back`.
- **Add the Hortalizas crop type** (also in `terracore-back`).
- **WhatsApp notifications.** Preferences screen built (`/actividad/preferencias`); sending lives in `terracore-back` and waits for the Meta setup. Was: in-app only. A WhatsApp integration is
  planned (sending lives in `terracore-back`; preferences live here). Also verify enabling the
  device notifications of the installed PWA.
