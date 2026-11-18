import { describe, expect, it, vi } from 'vitest'
import { devServiceWorkerReset, RESET_SW } from '../../devServiceWorkerReset'

type Handler = (req: { url?: string }, res: unknown, next: () => void) => void

function serve(url: string) {
  let handler: Handler | undefined
  const plugin = devServiceWorkerReset()
  const configure = plugin.configureServer as (s: unknown) => void
  configure({ middlewares: { use: (h: Handler) => (handler = h) } })
  const headers: Record<string, string> = {}
  const res = { setHeader: (k: string, v: string) => (headers[k] = v), end: vi.fn() }
  const next = vi.fn()
  handler!({ url }, res, next)
  return { headers, body: res.end.mock.calls[0]?.[0], next }
}

describe('devServiceWorkerReset', () => {
  it('only runs on the dev server', () => {
    expect(devServiceWorkerReset().apply).toBe('serve')
  })

  it('answers /sw.js with a worker that clears caches and unregisters itself', () => {
    const { headers, body, next } = serve('/sw.js?v=1')
    expect(next).not.toHaveBeenCalled()
    expect(headers['Content-Type']).toBe('application/javascript')
    expect(headers['Cache-Control']).toBe('no-store')
    expect(body).toBe(RESET_SW)
    expect(RESET_SW).toContain('caches.delete')
    expect(RESET_SW).toContain('registration.unregister()')
  })

  it('answers /registerSW.js with an empty script', () => {
    const { body, next } = serve('/registerSW.js')
    expect(next).not.toHaveBeenCalled()
    expect(body).toBe('')
  })

  it('leaves every other request to Vite', () => {
    expect(serve('/animales').next).toHaveBeenCalled()
  })
})
