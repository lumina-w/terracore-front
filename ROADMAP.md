# Roadmap (terracore-front)

Last updated: 2026-10-19

Items for this repo, from the product owner's decisions of 2026-10-03.
The product-wide roadmap, with the full description of each item, lives in
`terracore-docs` (`docs/roadmap-*.md`). This file only lists what changes here.

## Done (2026-10-04, in dev, pending promotion to stg/main)

- **Semilla has no CSV export.** The export button renders only when `csvExport` of
  `useModuleAccess` is true (Profesional and up); Semilla sees no button and no plan notice, and never
  reaches the export request flow. `useRole().canExport` is the role only.
- **Import from Excel (.xlsx) besides CSV** in every module. `readImportFile()` (`src/lib/importFile.ts`)
  reads either format in the browser (`read-excel-file`, loaded on demand) and the import keeps sending
  `records`, online and offline.
- **Offline production batch notice fixed.** Saving a batch offline discounts the supplies on the device
  right away through a provisional overlay (`local_effects`, `lib/localEffects.ts`), shown in Insumos, the
  Panel and the forms and never applied twice when the batch syncs. The notice no longer asks to adjust
  Insumos by hand. The same overlay covers vaccine records.
- **A facility is mandatory to create.** Every creation hook and every CSV/Excel import refuses to save
  without one, online or offline (`useWriteFacility`, `FacilityRequiredModal`); older records stay
  editable. After the first sign-in the Panel guides a new admin through profile, users and facility
  (`OnboardingGuide`).
- **Hortalizas crop type** (`HOR` prefix).
- **An admin cannot modify another admin.** Usuarios hides those actions; the backend refuses them.
- **WhatsApp notification preferences** screen (`/actividad/preferencias`). Sending lives in
  `terracore-back`.
- **Device notifications of the installed PWA verified: they do not exist.** The service worker is the
  generated Workbox one, with no `push` handler (see Pending).

## Pending

- **Device (Web Push) notifications of the installed PWA.** Do not exist yet (the service worker has no
  `push` handler). Separate task, about 3 to 5 days.
- **Meta WhatsApp setup by the owner.** Sending is built in `terracore-back`; it stays off until the owner
  completes the Meta side (see `terracore-back` `docs/DEPLOYMENT.md`). Nothing to change here.
- **Meta delivery-status webhook** (delivered, read, failed). Not built, in `terracore-back`.
- **The server does not revert stock when an already-synced batch is edited or deleted.** The
  screen adjusts the difference for a synced batch, while a batch still queued recomputes its effect.
- **Excel header formats differ between front and back.** The client turns the first sheet into the CSV
  its own parser reads (the module's template columns), while the backend's direct `.xlsx` upload expects
  API field names. This client always sends `records`, so users are not affected, but the two formats
  should be aligned before the direct upload is used.
- **Size and row limits are duplicated by hand** (5 MB, 50 MB unzipped, 5000 rows, 50 columns): once in
  `src/lib/importFile.ts` and once in `terracore-back` `core/spreadsheet.py`. Change both together.

## Later / scope decision pending

- [ ] **Cattle reproductive control.** Track the age of heifers to know when they are ready for service with the bull, plus the associated reproductive control. Does not exist today: the back's `Animal` has no sex, category, reproductive status, service, gestation, calving or sire/dam fields, there is no age field or filter, and no notification uses `birth_date` as a trigger (back `dev` `c9d858f5`). No committed date.
- [ ] **More crop types.** Extend the available crop types with the highest-production ones in Colombia (the concrete list is still to be defined). Today `Crop.type` only admits plátano, cacao, maíz, café, hortalizas and otro (`dev` `c9d858f5`), so crops such as yuca or maracuyá only fit in "otro". No committed date.
