// Display labels and colors for the Suscripción screen, kept out of
// billing-page.tsx so exporting them for tests does not break Fast Refresh
// (react-refresh/only-export-components: a page file may only export
// components).

// Keys match `Tenant.Plan` values as the API sends them: lowercase.
export const PLAN_COLOR: Record<string, string> = {
  semilla: 'bg-muted text-muted-foreground border-border',
  profesional: 'bg-primary-100 text-primary-800 border-primary-200',
  enterprise: 'bg-accent-100 text-accent-700 border-accent-200',
}

export const STATUS_LABEL: Record<string, string> = {
  trial: 'En prueba',
  active: 'Activo',
  past_due: 'Pago pendiente',
  cancelled: 'Cancelado',
}

export const STATUS_COLOR: Record<string, string> = {
  trial: 'bg-amber-100 text-amber-800 border-amber-200',
  active: 'bg-green-100 text-green-800 border-green-200',
  past_due: 'bg-red-100 text-red-800 border-red-200',
  cancelled: 'bg-muted text-muted-foreground border-border',
}

// Matches `Payment.Status` in `back/billing/models.py`.
export const PAYMENT_LABEL: Record<string, string> = {
  approved: 'Aprobado',
  declined: 'Rechazado',
  pending: 'Pendiente',
  error: 'Error',
}

export const PAYMENT_COLOR: Record<string, string> = {
  approved: 'bg-green-100 text-green-800 border-green-200',
  declined: 'bg-red-100 text-red-800 border-red-200',
  pending: 'bg-amber-100 text-amber-800 border-amber-200',
  error: 'bg-red-100 text-red-800 border-red-200',
}
