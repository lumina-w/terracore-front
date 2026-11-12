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

  it('offers "Cerrar" in the button row from the very first step', async () => {
    tourService.resetTour()
    const { result } = renderHook(() => useTour())
    await act(async () => {
      result.current.startTour()
      await settle()
    })
    const close = document.querySelector('.introjs-tooltipbuttons .introjs-skipbutton')
    expect(close?.textContent).toBe('Cerrar')
    expect(document.querySelector('.introjs-tooltip-header .introjs-skipbutton')).toBeNull()
  })
})
