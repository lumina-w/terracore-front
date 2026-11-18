import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

/**
 * Opens the "Importar/Exportar" menu of a module header when the plan folds both
 * actions into it; a no-op when the module shows the buttons on their own.
 */
export async function openImportExport(
  user: { click: (el: Element) => Promise<void> } = userEvent,
) {
  const trigger = await screen.findByRole('button', { name: 'Importar/Exportar' }).catch(() => null)
  if (trigger && trigger.getAttribute('aria-expanded') !== 'true') await user.click(trigger)
}
