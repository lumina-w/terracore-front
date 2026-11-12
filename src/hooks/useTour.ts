import { useCallback, useRef } from 'react'
import introJs from 'intro.js'
import { isDesktopViewport, tourService } from '@/services/tourService'
import { TOUR_MENU_EVENT } from '@/components/layout/MobileNav'
import { readStatusCache } from '@/lib/statusCache'
import { isOperationType, type OperationType } from '@/lib/operation'

/** Matches the "Más" sheet's `duration-200` slide, plus a margin before measuring. */
const SHEET_TRANSITION_MS = 260

/** What the tenant produces, from the last saved /billing/status/ (null if unknown). */
function savedOperation(): OperationType | null {
  const value = readStatusCache<{ operation_type?: string }>()?.operation_type
  return value && isOperationType(value) ? value : null
}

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

export function useTour() {
  const instanceRef = useRef<ReturnType<typeof introJs> | null>(null)

  const startTour = useCallback((force = false, operation?: OperationType | null) => {
    if (!force && tourService.hasSeenTour()) return
    if (activeTour) {
      // An automatic start never stacks on an open tour; "?" restarts it.
      if (!force) return
      const previous = activeTour
      activeTour = null
      void previous.exit(true)
    }

    const isDesktop = isDesktopViewport()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const steps = tourService.resolveSteps(isDesktop, operation ?? savedOperation()) as any[]

    const instance = introJs()
    instanceRef.current = instance
    activeTour = instance

    instance.setOptions({
      steps,
      nextLabel: 'Siguiente',
      prevLabel: 'Anterior',
      doneLabel: '¡Empezar!',
      skipLabel: 'Cerrar',
      tooltipClass: 'tc-tour-tooltip',
      highlightClass: 'tc-tour-highlight',
      overlayOpacity: 0.5,
      showBullets: false,
      showProgress: true,
      exitOnOverlayClick: false,
      disableInteraction: true,
      scrollToElement: true,
      autoPosition: true,
    })

    const moveSkipBtn = () => {
      const skip = document.querySelector(
        '.tc-tour-tooltip .introjs-skipbutton',
      ) as HTMLElement | null
      const buttons = document.querySelector(
        '.tc-tour-tooltip .introjs-tooltipbuttons',
      ) as HTMLElement | null
      if (skip && buttons && skip.parentElement !== buttons) {
        buttons.insertBefore(skip, buttons.firstChild)
      }
    }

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

    // intro.js draws each tooltip after its own callbacks run, so moving the
    // close button from them missed the first step (it stayed hidden in the
    // header) and left the welcome with no way out. An observer moves it once
    // the tooltip is actually in the DOM, on every step.
    const observer = new MutationObserver(moveSkipBtn)
    observer.observe(document.body, { childList: true, subtree: true })

    const finish = () => {
      observer.disconnect()
      if (sheetOpen) setSheet(false)
      sheetOpen = false
      if (activeTour === instance) activeTour = null
      tourService.markTourSeen()
    }

    instance.oncomplete(finish)
    instance.onexit(finish)

    void instance.start()
  }, [])

  const resetAndStart = useCallback(() => {
    tourService.resetTour()
    startTour(true)
  }, [startTour])

  return { startTour, resetAndStart }
}
