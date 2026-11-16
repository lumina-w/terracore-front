import { useCallback, useRef } from 'react'
import introJs from 'intro.js'
import { isDesktopViewport, tourService } from '@/services/tourService'
import { TOUR_MENU_EVENT } from '@/components/layout/MobileNav'
import { readStatusCache } from '@/lib/statusCache'
import { isOperationType, type OperationType } from '@/lib/operation'
import { decorateTourTooltip, unmountTourFooter } from '@/lib/tourDecor'
import { readCached } from '@/lib/apiCache'
import { playModalExit } from '@/lib/modalMotion'

/** Matches the "Más" sheet's `duration-200` slide, plus a margin before measuring. */
const SHEET_TRANSITION_MS = 260

/** What the tenant produces, from the last saved /billing/status/ (null if unknown). */
function savedOperation(): OperationType | null {
  const value = readStatusCache<{ operation_type?: string }>()?.operation_type
  return value && isOperationType(value) ? value : null
}

/**
 * The user's first name for the welcome, from the last saved /auth/users/me/ (the Panel and the
 * session read it, so it is there offline too). Empty when there is none.
 */
async function savedFirstName(): Promise<string> {
  try {
    const res = await readCached('/api/v1/auth/users/me/')
    const data = res ? ((await res.json()) as { full_name?: unknown }) : null
    return (
      String(data?.full_name ?? '')
        .trim()
        .split(/\s+/)[0] ?? ''
    )
  } catch {
    return ''
  }
}

/** A start waiting for the name: a second automatic start in that gap must not open another. */
let starting = false

/** Asks the bottom menu to open or close its "Más" sheet. */
function setSheet(open: boolean) {
  window.dispatchEvent(new CustomEvent(TOUR_MENU_EVENT, { detail: { open } }))
}

/**
 * The tour on screen, shared by every `useTour` (the Panel's auto-start and the
 * header's "?" each hold their own hook). Without it a second start, such as
 * the Panel mounting again before the first tour was finished, drew a second
 * tour over the first one.
 */
let activeTour: ReturnType<typeof introJs> | null = null

/** For tests: whether a tour is open. */
export const isTourActive = (): boolean => activeTour !== null

export interface SpotlightStep {
  element: string
  title?: string
  intro: string
  position?: 'top' | 'bottom' | 'left' | 'right' | 'auto'
  icon?: string
  tooltipClass?: string
  highlightClass?: string
}

export function useTour() {
  const instanceRef = useRef<ReturnType<typeof introJs> | null>(null)

  const runTour = useCallback(
    ({
      steps,
      force,
      markSeen,
      isDesktop,
      doneLabel = '¡Empezar!',
      disableInteraction = true,
    }: {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      steps: any[]
      force: boolean
      markSeen: boolean
      isDesktop: boolean
      doneLabel?: string
      disableInteraction?: boolean
    }) => {
      if (activeTour) {
        // An automatic start never stacks on an open tour; "?" restarts it.
        if (!force) return
        const previous = activeTour
        activeTour = null
        void previous.exit(true)
      }

      const instance = introJs()
      instanceRef.current = instance
      activeTour = instance

      instance.setOptions({
        steps,
        nextLabel: 'Siguiente',
        prevLabel: 'Anterior',
        doneLabel,
        skipLabel: 'Cerrar',
        tooltipClass: 'tc-tour-tooltip',
        highlightClass: 'tc-tour-highlight',
        overlayOpacity: 0.5,
        showBullets: false,
        showProgress: steps.length > 1,
        exitOnOverlayClick: false,
        disableInteraction,
        scrollToElement: true,
        autoPosition: true,
      })

      // Desktop points at the sidebar, which is always on screen. On mobile the
      // modules that do not fit in the bottom bar live in the "Más" sheet: open it
      // for the steps that point inside it and close it for the rest, waiting for
      // the slide so the tooltip lands on the target.
      let sheetOpen = false
      if (!isDesktop) {
        instance.onbeforechange(async (target) => {
          const wantOpen = !!target?.closest?.('[data-nav-sheet]')
          if (wantOpen !== sheetOpen) {
            sheetOpen = wantOpen
            setSheet(wantOpen)
            await new Promise((resolve) => setTimeout(resolve, SHEET_TRANSITION_MS))
          }
          return true
        })
      }

      const syncDecor = () => {
        const index = instance.getCurrentStep()
        const step = typeof index === 'number' ? index : 0
        decorateTourTooltip(steps[step]?.icon, step, steps.length)
      }

      // intro.js draws each tooltip after its own callbacks run, so changing it from
      // them missed the first step. An observer decorates it once it is actually in the
      // DOM, on every step: the step's icon and the footer with the app's buttons.
      const observer = new MutationObserver(syncDecor)
      observer.observe(document.body, { childList: true, subtree: true })
      instance.onchange(syncDecor)
      instance.onafterchange(syncDecor)

      const finish = () => {
        observer.disconnect()
        unmountTourFooter()
        if (sheetOpen) setSheet(false)
        sheetOpen = false
        if (activeTour === instance) activeTour = null
        if (markSeen) tourService.markTourSeen()
      }

      // intro.js removes its tooltip at once: close it like every modal, the opening backwards.
      instance.onBeforeExit(() => {
        playModalExit(document.querySelector<HTMLElement>('.introjs-tooltip'), [
          document.querySelector('.introjs-overlay'),
          document.querySelector('.introjs-helperLayer'),
        ])
        return true
      })
      instance.oncomplete(finish)
      instance.onexit(finish)

      void instance.start()
    },
    [],
  )

  const begin = useCallback(
    (force: boolean, operation: OperationType | null | undefined, firstName: string) => {
      const isDesktop = isDesktopViewport()
      const steps = tourService.resolveSteps(
        isDesktop,
        operation ?? savedOperation(),
        firstName,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ) as any[]
      runTour({ steps, force, markSeen: true, isDesktop })
    },
    [runTour],
  )

  const startTour = useCallback(
    (force = false, operation?: OperationType | null) => {
      if (!force && tourService.hasSeenTour()) return
      // An automatic start never stacks on a tour that is open or about to open.
      if (!force && (activeTour || starting)) return
      starting = true
      void savedFirstName().then((firstName) => {
        starting = false
        begin(force, operation, firstName)
      })
    },
    [begin],
  )

  const resetAndStart = useCallback(() => {
    tourService.resetTour()
    startTour(true)
  }, [startTour])

  /** Highlights one or more specific UI targets using the shared Tour tooltip without altering tourSeen. */
  const startSpotlight = useCallback(
    (steps: SpotlightStep[], options?: { doneLabel?: string; disableInteraction?: boolean }) => {
      runTour({
        steps,
        force: true,
        markSeen: false,
        isDesktop: true,
        doneLabel: options?.doneLabel ?? 'Entendido',
        disableInteraction: options?.disableInteraction ?? false,
      })
    },
    [runTour],
  )

  const stopTour = useCallback(() => {
    const current = instanceRef.current
    if (!current || activeTour !== current) return
    activeTour = null
    void current.exit(true)
  }, [])

  return { startTour, resetAndStart, startSpotlight, stopTour }
}
