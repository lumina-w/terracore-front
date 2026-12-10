import React from 'react'
import { FormValidityProvider } from '@/components/molecules/form-validity'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import {
  LAYER_FRAMES,
  MODAL_EASE,
  MODAL_MOTION_MS,
  REVERSE,
  canAnimate,
  shrinkOut,
  swapOut,
} from '@/lib/modalMotion'

const RESIZE_MS = MODAL_MOTION_MS

/**
 * The dimmed layer under every modal of the app, and the one place modal motion
 * lives. Its first child is the card:
 *
 * - it opens growing from its centre (`tc-modal-in`) while the layer fades in;
 * - when its content changes (a step, a saved state, going back) it eases from
 *   its old size to the new one instead of jumping;
 * - when the modal closes, or another card takes its place on the layer, it shrinks
 *   back into its centre while it fades.
 *
 * Every modal sits on this layer (`ModalFrame`, `ModalOverlay`, `DetailModal`,
 * `DialogCard` and the module ones), so none of them animates on its own.
 * `onBackdropClick` only fires for a click on the layer itself, never inside the card.
 */
export function ModalLayer({
  onBackdropClick,
  portal = false,
  className,
  children,
  ...rest
}: {
  onBackdropClick?: () => void
  /** Renders into `document.body`, out of any clipping or stacking parent. */
  portal?: boolean
  className?: string
  children: React.ReactNode
} & Omit<React.HTMLAttributes<HTMLDivElement>, 'onClick' | 'className' | 'children'>) {
  const ref = React.useRef<HTMLDivElement>(null)
  useCardMotion(ref)
  useExitGhost(ref)

  const layer = (
    <div
      ref={ref}
      data-modal-layer
      // `lib/motion.ts` animates floating layers it finds; this one animates itself.
      data-tc-static
      className={cn(
        'tc-modal-layer fixed inset-0 flex items-center justify-center bg-primary-900/40 backdrop-blur-[2px]',
        className,
      )}
      onClick={(e) => {
        if (e.target === e.currentTarget) onBackdropClick?.()
      }}
      {...rest}
    >
      {children}
    </div>
  )
  return (
    <FormValidityProvider>
      {portal ? createPortal(layer, document.body) : layer}
    </FormValidityProvider>
  )
}

/**
 * Follows the card on the layer: eases it between sizes when its content changes, and
 * when a new card replaces it (another modal on the same layer) shrinks the old one out
 * where it stood, so the swap is a cross-fade at the centre instead of a cut.
 */
function useCardMotion(ref: React.RefObject<HTMLDivElement | null>) {
  React.useLayoutEffect(() => {
    const layer = ref.current
    if (!layer || typeof ResizeObserver === 'undefined') return
    let card: HTMLElement | null = null
    let last = { w: 0, h: 0 }
    let box: DOMRect | null = null
    let viewport = { w: window.innerWidth, h: window.innerHeight }
    let running: Animation | null = null
    // When the current card started its opening: what it settles to meanwhile is taken at once.
    let enteredAt = 0

    const size = (el: HTMLElement) => ({ w: el.offsetWidth, h: el.offsetHeight })
    // Where the card sits, unscaled: the enter scale keeps the centre, so take the centre
    // from the box on screen and the size from the layout.
    const place = (el: HTMLElement) => {
      const r = el.getBoundingClientRect()
      const { w, h } = size(el)
      box = new DOMRect(r.left + r.width / 2 - w / 2, r.top + r.height / 2 - h / 2, w, h)
    }

    const check = () => {
      if (!card || running) return
      const now = size(card)
      const vw = window.innerWidth
      const vh = window.innerHeight
      const resizedWindow = vw !== viewport.w || vh !== viewport.h
      viewport = { w: vw, h: vh }
      const changed = Math.abs(now.h - last.h) > 1 || Math.abs(now.w - last.w) > 1
      const from = last
      last = now
      place(card)
      // The window resizing (a phone keyboard, a rotation) is followed at once.
      // Content settling while the card opens (data arriving, a loading state giving way)
      // is not a change of size to show: easing it on top of the opening reads as a jump.
      const opening = performance.now() - enteredAt < MODAL_MOTION_MS
      if (!changed || resizedWindow || opening || !canAnimate(card)) return
      running = card.animate(
        [
          { width: `${from.w}px`, height: `${from.h}px`, overflow: 'hidden' },
          { width: `${now.w}px`, height: `${now.h}px`, overflow: 'hidden' },
        ],
        { duration: RESIZE_MS, easing: MODAL_EASE },
      )
      const done = () => {
        running = null
        // Content that changed again mid-animation eases on from here.
        check()
      }
      running.onfinish = done
      running.oncancel = done
    }

    const observer = new ResizeObserver(check)
    const bind = () => {
      const next = layer.firstElementChild as HTMLElement | null
      if (next === card) return
      const previous = card
      const previousBox = box
      if (previous) observer.unobserve(previous)
      running?.cancel()
      running = null
      card = next
      if (card) {
        enteredAt = performance.now()
        last = size(card)
        place(card)
        observer.observe(card)
      }
      // The old card left the layer while the layer stays: let it shrink out in place.
      if (previous && !previous.isConnected && previousBox && canAnimate(layer)) {
        const holder = document.createElement('div')
        holder.setAttribute('data-tc-static', '')
        holder.setAttribute('aria-hidden', 'true')
        holder.inert = true
        Object.assign(holder.style, {
          position: 'fixed',
          left: `${previousBox.left}px`,
          top: `${previousBox.top}px`,
          width: `${previousBox.width}px`,
          height: `${previousBox.height}px`,
          zIndex: getComputedStyle(layer).zIndex,
          pointerEvents: 'none',
          display: 'flex',
        })
        previous.style.width = '100%'
        previous.style.height = '100%'
        previous.style.maxWidth = 'none'
        holder.appendChild(previous)
        document.body.appendChild(holder)
        swapOut(previous, () => holder.remove())
      }
    }
    bind()
    const children = new MutationObserver(bind)
    children.observe(layer, { childList: true })
    const onResize = () => card && place(card)
    window.addEventListener('resize', onResize)
    return () => {
      observer.disconnect()
      children.disconnect()
      window.removeEventListener('resize', onResize)
      running?.cancel()
    }
  }, [ref])
}

/**
 * React removes the layer at once, so the exit plays on a copy of it: taken while the
 * layer is still on screen, shown only once the layer is really gone (a Strict Mode
 * re-run keeps it), the opening played backwards (the card shrinking into its centre as the
 * layer fades), then removed.
 */
/** The modal layer that mounted last, and when: a closing one that it replaces hands it the dim. */
let lastMount: { layer: HTMLElement; at: number } | null = null
/** Copies of closed layers still playing their exit. */
const ghosts = new Set<HTMLElement>()
/** A layer that mounts within this long of another closing counts as replacing it. */
const SAME_SWAP_MS = 50

/** Ghosts handed to a new modal: their own exit no longer removes them. */
const handedOff = new WeakSet<HTMLElement>()

const zOf = (el: HTMLElement) => Number.parseInt(getComputedStyle(el).zIndex, 10) || 0

/**
 * One modal giving way to another (a list to its detail, a detail to its edit form) must
 * not blink. The dim stays as it is: the new layer takes it where the closing copy had it,
 * and the copy keeps only its card, on top of the new one, leaving with `swapOut`.
 */
function handOff(ghost: HTMLElement, next: HTMLElement) {
  if (handedOff.has(ghost)) return
  handedOff.add(ghost)
  const dim = Number(getComputedStyle(ghost).opacity)
  const card = ghost.firstElementChild as HTMLElement | null
  const cardStyle = card ? getComputedStyle(card) : null
  const from = {
    opacity: dim * Number(cardStyle?.opacity ?? 1),
    transform: cardStyle && cardStyle.transform !== 'none' ? cardStyle.transform : 'scale(1)',
  }
  ghost.getAnimations().forEach((a) => a.cancel())
  Object.assign(ghost.style, {
    opacity: '1',
    background: 'transparent',
    backdropFilter: 'none',
    zIndex: String(Math.max(zOf(ghost), zOf(next)) + 1),
  })
  const remove = () => {
    ghosts.delete(ghost)
    ghost.remove()
  }
  if (card) swapOut(card, remove, from)
  else remove()
  next.style.animation = 'none'
  if (dim < 1 && canAnimate(next)) {
    next.animate([{ opacity: dim }, { opacity: 1 }], {
      duration: MODAL_MOTION_MS * (1 - dim),
      easing: MODAL_EASE,
    })
  }
}

function useExitGhost(ref: React.RefObject<HTMLDivElement | null>) {
  React.useLayoutEffect(() => {
    const layer = ref.current
    if (layer) {
      lastMount = { layer, at: performance.now() }
      // Opening while another modal is still leaving: take the dim from it.
      ghosts.forEach((ghost) => handOff(ghost, layer))
    }
    return () => {
      if (!layer || !canAnimate(layer)) return
      const ghost = layer.cloneNode(true) as HTMLElement
      // A copy loses what was typed and how far it was scrolled: carry both over.
      const fields = layer.querySelectorAll<HTMLInputElement>('input, textarea, select')
      const ghostFields = ghost.querySelectorAll<HTMLInputElement>('input, textarea, select')
      fields.forEach((f, i) => {
        if (ghostFields[i]) ghostFields[i].value = f.value
      })
      const scrolled = [...layer.querySelectorAll<HTMLElement>('*')].map((el) => el.scrollTop)
      queueMicrotask(() => {
        if (layer.isConnected) return
        ghost.removeAttribute('data-modal-layer')
        ghost.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'))
        ghost.setAttribute('aria-hidden', 'true')
        ghost.inert = true
        ghost.style.pointerEvents = 'none'
        ghost.style.animation = 'none'
        document.body.appendChild(ghost)
        ghost.querySelectorAll<HTMLElement>('*').forEach((el, i) => {
          if (scrolled[i]) el.scrollTop = scrolled[i]
        })
        const card = ghost.firstElementChild as HTMLElement | null
        if (card) shrinkOut(card, () => {})
        const remove = () => {
          if (handedOff.has(ghost)) return
          ghosts.delete(ghost)
          ghost.remove()
        }
        ghosts.add(ghost)
        ghost.animate(LAYER_FRAMES, REVERSE).finished.then(remove, remove)
        // Replaced in the same commit (the new layer mounted just now): hand the dim over.
        const next = lastMount
        if (
          next &&
          next.layer !== layer &&
          next.layer.isConnected &&
          performance.now() - next.at < SAME_SWAP_MS
        )
          handOff(ghost, next.layer)
      })
    }
  }, [ref])
}
