import { describe, it, expect, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useTour, isTourActive } from '@/hooks/useTour'
import { tourService } from '@/services/tourService'

const tooltips = () => document.querySelectorAll('.introjs-tooltip').length
const settle = () => new Promise((r) => setTimeout(r, 300))

afterEach(async () => {
  document.querySelector<HTMLElement>('.introjs-skipbutton')?.click()
  await settle()
  document.body.innerHTML = ''
  localStorage.clear()
})

describe('useTour', () => {
  it('never draws a second tour over an open one', async () => {
    tourService.resetTour()
    const panel = renderHook(() => useTour())
    const again = renderHook(() => useTour())
    await act(async () => {
      panel.result.current.startTour()
      await settle()
      // The Panel mounting again before the first tour was finished.
      again.result.current.startTour()
      await settle()
    })
    expect(isTourActive()).toBe(true)
    expect(tooltips()).toBe(1)
  })

  it('restarts from "?" with one tour on screen', async () => {
    tourService.resetTour()
    const { result } = renderHook(() => useTour())
    await act(async () => {
      result.current.startTour()
      await settle()
      result.current.resetAndStart()
      await settle()
    })
    expect(tooltips()).toBe(1)
  })

  it('offers the app buttons from the very first step: Cerrar and Siguiente, no Anterior', async () => {
    tourService.resetTour()
    const { result } = renderHook(() => useTour())
    await act(async () => {
      result.current.startTour()
      await settle()
    })
    const row = document.querySelector('.introjs-tooltipbuttons')!
    const labels = Array.from(row.querySelectorAll('.tc-tour-footer button')).map(
      (b) => b.textContent,
    )
    expect(labels).toEqual(['Cerrar', 'Siguiente'])
  })

  it('moves and closes through the app buttons', async () => {
    tourService.resetTour()
    const { result } = renderHook(() => useTour())
    await act(async () => {
      result.current.startTour()
      await settle()
    })
    const footerButton = (label: string) =>
      Array.from(document.querySelectorAll<HTMLElement>('.tc-tour-footer button')).find(
        (b) => b.textContent === label,
      )
    await act(async () => {
      footerButton('Siguiente')!.click()
      await settle()
    })
    expect(footerButton('Anterior')).toBeDefined()
    await act(async () => {
      footerButton('Cerrar')!.click()
      await settle()
    })
    expect(isTourActive()).toBe(false)
  })
})

describe('tour look', () => {
  it('draws the step icon by the title and the footer with the app buttons', async () => {
    tourService.resetTour()
    const { result } = renderHook(() => useTour())
    await act(async () => {
      result.current.startTour()
      await settle()
    })
    const tooltip = document.querySelector('.tc-tour-tooltip')!
    // The welcome shows the TerraCore logo by its greeting.
    expect(
      tooltip.querySelector('.introjs-tooltip-title .tc-tour-icon img')?.getAttribute('src'),
    ).toBe('/logo.png')
    // Cerrar is ModalCloseButton (tertiary), Siguiente the primary Button, each with its icon.
    const buttons = tooltip.querySelectorAll('.tc-tour-footer button')
    expect(buttons[0].className).toContain('text-accent')
    expect(buttons[1].className).toContain('bg-primary')
    for (const b of buttons) expect(b.querySelector('svg')).not.toBeNull()
  })
})
