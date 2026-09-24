import { useCallback, useRef } from 'react'
import introJs from 'intro.js'
import { MOBILE_BREAKPOINT, tourService } from '@/services/tourService'

/** Matches the sidebar's `duration-200` slide, plus a margin before measuring. */
const DRAWER_TRANSITION_MS = 260

/** Asks AppLayout to open or close the mobile drawer. */
function setDrawer(open: boolean) {
  window.dispatchEvent(new CustomEvent('tc:tour-sidebar', { detail: { open } }))
}

export function useTour() {
  const instanceRef = useRef<ReturnType<typeof introJs> | null>(null)

  const startTour = useCallback((force = false) => {
    if (!force && tourService.hasSeenTour()) return

    const isMobile = window.innerWidth < MOBILE_BREAKPOINT
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const steps = tourService.resolveSteps(isMobile) as any[]

    const instance = introJs()
    instanceRef.current = instance

    instance.setOptions({
      steps,
      nextLabel: 'Siguiente',
      prevLabel: 'Anterior',
      doneLabel: '¡Empezar!',
      skipLabel: 'Saltar tour',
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

    // On mobile the sidebar is an off-screen drawer: open it for the steps
    // that point inside it and close it for the rest (menu button, offline
    // indicator), waiting for the slide so the tooltip lands on the target.
    let drawerOpen = false
    if (isMobile) {
      instance.onbeforechange(async (target) => {
        const wantOpen = !!target?.closest?.('aside')
        if (wantOpen !== drawerOpen) {
          drawerOpen = wantOpen
          setDrawer(wantOpen)
          await new Promise((resolve) => setTimeout(resolve, DRAWER_TRANSITION_MS))
        }
        return true
      })
    }

    const finish = () => {
      if (drawerOpen) setDrawer(false)
      drawerOpen = false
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
