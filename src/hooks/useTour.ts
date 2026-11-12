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

export function useTour() {
  const instanceRef = useRef<ReturnType<typeof introJs> | null>(null)

  const startTour = useCallback((force = false, operation?: OperationType | null) => {
    if (!force && tourService.hasSeenTour()) return

    const isDesktop = isDesktopViewport()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const steps = tourService.resolveSteps(isDesktop, operation ?? savedOperation()) as any[]

    const instance = introJs()
    instanceRef.current = instance

    instance.setOptions({
      steps,
      nextLabel: 'Siguiente',
      prevLabel: 'Anterior',
      doneLabel: '¡Empezar!',
      skipLabel: 'Cerrar tour',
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

    const finish = () => {
      if (sheetOpen) setSheet(false)
      sheetOpen = false
      tourService.markTourSeen()
    }

    instance.onafterchange(moveSkipBtn)
    instance.oncomplete(finish)
    instance.onexit(finish)

    instance.start()
    requestAnimationFrame(moveSkipBtn)
  }, [])

  const resetAndStart = useCallback(() => {
    tourService.resetTour()
    startTour(true)
  }, [startTour])

  return { startTour, resetAndStart }
}
