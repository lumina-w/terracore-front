import React from 'react'

type Layer = { id: symbol; close: () => void }

// Open modals, innermost last: Escape (and the back button) closes only the
// one on top, not the form under its confirmation.
const stack: Layer[] = []

/*
 * The back button of the phone (or the browser) closes the modal on top
 * instead of leaving the page. While any modal is open one extra history entry
 * (the "guard") sits over the page's own, at the same URL: pressing back pops
 * the guard and closes the top modal; closing the last modal with a button
 * pops the guard ourselves, so the history stays as if no modal had opened.
 */
const GUARD = 'tcModalGuard'
let guarded = false
let ignorePops = 0
let afterGuardPop: (() => void) | null = null
let syncQueued = false

function guardOnTop() {
  return (window.history.state as Record<string, unknown> | null)?.[GUARD] === true
}

function sync() {
  syncQueued = false
  if (stack.length > 0 && !guarded) {
    window.history.pushState({ ...(window.history.state ?? {}), [GUARD]: true }, '')
    guarded = true
  } else if (stack.length === 0 && guarded) {
    guarded = false
    // A modal that navigated away left the guard behind a newer entry: leave it.
    if (guardOnTop()) {
      ignorePops++
      window.history.back()
    }
  }
}

function queueSync() {
  if (syncQueued) return
  syncQueued = true
  // After the commit that mounts or unmounts the next layers, so a modal that
  // replaces another (info, then edit) keeps the same guard.
  setTimeout(sync, 0)
}

function onPop() {
  if (ignorePops > 0) {
    ignorePops--
    const next = afterGuardPop
    afterGuardPop = null
    next?.()
    return
  }
  if (!guarded) {
    // Landed on a guard a modal left behind when it navigated away: skip it.
    if (guardOnTop() && stack.length === 0) {
      ignorePops++
      window.history.back()
    }
    return
  }
  guarded = false
  stack[stack.length - 1]?.close()
  // A modal that stays (busy, not dismissible) gets its guard back.
  queueSync()
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', onPop)
  // A reload over a guard: no modal is open any more, so it is a plain entry.
  if (guardOnTop()) {
    const { [GUARD]: _gone, ...rest } = window.history.state as Record<string, unknown>
    window.history.replaceState(rest, '')
  }
}

/**
 * Runs `navigate` once the modal guard is off the history, for an action that
 * leaves the page from inside a modal: the page's own entry is the one the new
 * page goes on top of (and the one back returns to).
 */
export function withoutModalGuard(navigate: () => void) {
  if (guarded && guardOnTop()) {
    guarded = false
    ignorePops++
    afterGuardPop = navigate
    window.history.back()
    return
  }
  navigate()
}

/**
 * Closes the open modal with Escape and with the back button. Modals have no
 * top-right X: they close with a text button in the footer (Cerrar or
 * Cancelar), the backdrop, or these keys.
 */
export function useEscapeToClose(onClose: (() => void) | undefined, enabled = true) {
  const ref = React.useRef(onClose)
  React.useEffect(() => {
    ref.current = onClose
  })
  React.useEffect(() => {
    if (!enabled) return
    const layer: Layer = { id: Symbol('modal'), close: () => ref.current?.() }
    stack.push(layer)
    queueSync()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stack[stack.length - 1] === layer) ref.current?.()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      stack.splice(stack.indexOf(layer), 1)
      queueSync()
    }
  }, [enabled])
}
