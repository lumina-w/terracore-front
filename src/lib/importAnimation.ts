/**
 * Bridge between the page that runs an import and the `ImportAnimation` the import modal
 * shows. The page owns the request and closes the modal itself, so before closing it calls
 * `finishImportAnimation()`: the feed then runs to the last row and the promise resolves,
 * so the user sees every row added instead of the modal vanishing mid-count. With no
 * animation on screen it resolves at once. One import runs at a time (the modal is modal).
 */
type ActiveAnimation = { finish: () => Promise<void> }

let active: ActiveAnimation | null = null

export function registerImportAnimation(animation: ActiveAnimation | null): void {
  active = animation
}

export function finishImportAnimation(): Promise<void> {
  return active ? active.finish() : Promise.resolve()
}
