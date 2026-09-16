import { useCallback, useRef } from 'react'
import introJs from 'intro.js'
import { tourService } from '@/services/tourService'

export function useTour() {
  const instanceRef = useRef<ReturnType<typeof introJs> | null>(null)

  const startTour = useCallback((force = false) => {
    if (!force && tourService.hasSeenTour()) return

    const steps = tourService.steps().map((step) => ({
      ...step,
      element: step.element ? (document.querySelector(step.element) ?? undefined) : undefined,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    })) as any[]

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
      showBullets: true,
      showProgress: false,
      exitOnOverlayClick: false,
      disableInteraction: false,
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

    instance.onafterchange(moveSkipBtn)
    instance.oncomplete(() => tourService.markTourSeen())
    instance.onexit(() => tourService.markTourSeen())

    instance.start()
    requestAnimationFrame(moveSkipBtn)
  }, [])

  const resetAndStart = useCallback(() => {
    tourService.resetTour()
    startTour(true)
  }, [startTour])

  return { startTour, resetAndStart }
}
