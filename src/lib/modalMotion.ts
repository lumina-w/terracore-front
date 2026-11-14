// The modal motion of `ModalLayer`, also used for modals drawn outside React (the tour).

/**
 * The modal motion, the same values as `index.css` (`tc-backdrop-in`, `tc-modal-in`):
 * 300ms ease-out, the card growing from 90% at its centre while it and the layer fade in.
 * The exit is that very animation played backwards (`direction: 'reverse'` reverses the
 * easing too), so leaving is the opening in reverse, frame by frame.
 */
export const MODAL_MOTION_MS = 300
export const MODAL_EASE = 'ease-out'
export const CARD_FRAMES: Keyframe[] = [
  { opacity: 0, transform: 'scale(0.9)' },
  { opacity: 1, offset: 0.5 },
  { opacity: 1, transform: 'scale(1)' },
]
export const LAYER_FRAMES: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }]
export const REVERSE: KeyframeAnimationOptions = {
  duration: MODAL_MOTION_MS,
  easing: MODAL_EASE,
  direction: 'reverse',
  fill: 'forwards',
}

const reducedMotion = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

export const canAnimate = (el: Element) => typeof el.animate === 'function' && !reducedMotion()

/** Plays the opening of a card backwards: it shrinks into its centre and fades, then `done`. */
export function shrinkOut(card: HTMLElement, done: () => void) {
  card.style.animation = 'none'
  card.style.transformOrigin = 'center'
  card.animate(CARD_FRAMES, REVERSE).finished.then(done, done)
}

/**
 * A card giving way to the next modal: it stays on top, fully drawn, while it shrinks
 * towards its centre, and only fades in the last fifth, once the new card under it is
 * almost opaque. Fading both at once let the dim show through the middle: a blink.
 * `from` is where it was when the swap began (a card already leaving).
 */
export function swapOut(
  card: HTMLElement,
  done: () => void,
  from: { opacity: number; transform: string } = { opacity: 1, transform: 'scale(1)' },
) {
  card.getAnimations().forEach((a) => a.cancel())
  card.style.animation = 'none'
  card.style.transformOrigin = 'center'
  card
    .animate(
      [
        from,
        { opacity: from.opacity, transform: 'scale(0.92)', offset: 0.8 },
        { opacity: 0, transform: 'scale(0.9)' },
      ],
      { duration: MODAL_MOTION_MS, easing: 'linear', fill: 'forwards' },
    )
    .finished.then(done, done)
}

/**
 * The closing of a modal drawn outside React (the tour's intro.js tooltip): a copy of the
 * card and of its backdrops, fixed where they stood, playing the opening
 * backwards and then removed. Nothing happens where animations are off or unavailable.
 */
export function playModalExit(card: HTMLElement | null, backdrops: (Element | null)[] = []) {
  if (!card || !canAnimate(card)) return
  const copy = (el: HTMLElement, frames: Keyframe[]) => {
    const r = el.getBoundingClientRect()
    const ghost = el.cloneNode(true) as HTMLElement
    ghost.setAttribute('data-tc-static', '')
    ghost.setAttribute('aria-hidden', 'true')
    ghost.inert = true
    Object.assign(ghost.style, {
      position: 'fixed',
      left: `${r.left}px`,
      top: `${r.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
      margin: '0',
      right: 'auto',
      bottom: 'auto',
      pointerEvents: 'none',
      animation: 'none',
      transition: 'none',
      transformOrigin: 'center',
      zIndex: getComputedStyle(el).zIndex,
    })
    document.body.appendChild(ghost)
    const remove = () => ghost.remove()
    ghost.animate(frames, REVERSE).finished.then(remove, remove)
  }
  backdrops.forEach((b) => b instanceof HTMLElement && copy(b, LAYER_FRAMES))
  copy(card, CARD_FRAMES)
}
