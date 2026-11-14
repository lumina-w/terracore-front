import type { Plugin } from 'vite'

/**
 * The service worker a build registers (`vite-plugin-pwa`) keeps serving that build's precached
 * app shell on every reload, so a browser that ever opened a build on the dev server's origin
 * shows the old app instead of the code being edited. It never updates itself: the dev server
 * answers `/sw.js` with the SPA's HTML, the update check fails, and the old worker stays.
 *
 * In dev, `/sw.js` is this worker instead. The browser fetches it on the next navigation, sees a
 * new script, installs it, and it removes itself: it deletes every cache, unregisters, and
 * reloads the open tabs, which then load straight from the dev server. `/registerSW.js` answers
 * an empty script, so the dev page never registers a worker again.
 */
export const RESET_SW = `self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) await caches.delete(key)
    await self.registration.unregister()
    for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url)
  })())
})
`

export function devServiceWorkerReset(): Plugin {
  return {
    name: 'terracore:dev-service-worker-reset',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?')[0]
        if (path !== '/sw.js' && path !== '/registerSW.js') return next()
        res.setHeader('Content-Type', 'application/javascript')
        res.setHeader('Cache-Control', 'no-store')
        res.end(path === '/sw.js' ? RESET_SW : '')
      })
    },
  }
}
