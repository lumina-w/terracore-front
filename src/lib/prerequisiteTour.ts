const STORAGE_KEY = 'tc:prereq-tour'

export interface PrerequisiteFlow {
  needLocation: boolean
  needVet: boolean
}

export function getPrerequisiteTour(): PrerequisiteFlow | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PrerequisiteFlow>
    if (!parsed.needLocation && !parsed.needVet) return null
    return {
      needLocation: Boolean(parsed.needLocation),
      needVet: Boolean(parsed.needVet),
    }
  } catch {
    return null
  }
}

export function startPrerequisiteTour(flow: PrerequisiteFlow): void {
  try {
    if (!flow.needLocation && !flow.needVet) {
      window.sessionStorage.removeItem(STORAGE_KEY)
      return
    }
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(flow))
  } catch {
    // ignore storage failures in restricted contexts
  }
}

export function updatePrerequisiteTour(patch: Partial<PrerequisiteFlow>): void {
  const current = getPrerequisiteTour()
  if (!current) return
  startPrerequisiteTour({ ...current, ...patch })
}

export function clearPrerequisiteTour(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
}
