import { useEffect, useSyncExternalStore } from 'react'

/**
 * The module list on full screen (from `lg`): `<main>` covers the window and only the
 * page header (title, subtitle and its actions) and the `ListPanel` stay visible. The
 * rules are in `index.css` under `html[data-list-fullscreen]`.
 *
 * The state is one for the whole app, not per panel, so a tab that mounts another
 * `ListPanel` (Salud animal) keeps the full screen; leaving the page, where no panel is
 * left, turns it off.
 */
const ATTR = 'data-list-fullscreen'
const listeners = new Set<() => void>()
let active = false
let panels = 0

type ViewTransitionDocument = Document & { startViewTransition?: (update: () => void) => unknown }

function setActive(next: boolean) {
  if (active === next) return
  active = next
  const root = document.documentElement
  const apply = () => {
    if (next) root.setAttribute(ATTR, '')
    else root.removeAttribute(ATTR)
  }
  // The table panel and the page header morph to their new boxes (`::view-transition-*`
  // in index.css); without the API, or with reduced motion, the switch is instant.
  const doc = document as ViewTransitionDocument
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (doc.startViewTransition && !reduced) doc.startViewTransition(apply)
  else apply()
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useListFullscreen() {
  const isFullscreen = useSyncExternalStore(subscribe, () => active)
  return {
    isFullscreen,
    toggle: () => setActive(!active),
    exit: () => setActive(false),
  }
}

/** Called by every `ListPanel`: the full screen ends once no panel is on screen. */
export function useListFullscreenHost() {
  useEffect(() => {
    panels += 1
    return () => {
      panels -= 1
      // A tab switch unmounts one panel and mounts the next in the same commit.
      setTimeout(() => {
        if (panels === 0) setActive(false)
      }, 0)
    }
  }, [])
}
