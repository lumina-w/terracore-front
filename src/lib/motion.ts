/**
 * Soft enter and exit for every floating layer of the app, without each modal,
 * menu or toast having to keep itself mounted to play an exit animation.
 *
 * A MutationObserver watches `document.body`. When React inserts a floating
 * layer it fades in; when React removes one, the detached node is put back in
 * place as an inert, aria-hidden "ghost", fades out and is then removed. React
 * no longer owns a node it removed, so re-inserting it never reaches the
 * reconciler.
 *
 * A floating layer is the root node React added or removed that is:
 * - an overlay (`fixed inset-0`): the backdrop of a modal, sheet or drawer. Its
 *   first child (the dialog card) also rises and settles;
 * - or a positioned layer (`fixed`/`absolute`, by class or inline style) that
 *   looks like a popover: it has a shadow or an `animate-tc-*` entry class
 *   (itself or its first child). Menus, dropdowns, toasts, tooltips.
 *
 * In-flow content (tab panels, pages) never gets a ghost: two stacked copies
 * would shift the layout. It enters with `animate-tc-fade-up` instead.
 * `data-tc-static` opts a node out. Nothing runs without the Web Animations
 * API (jsdom in tests) or when the user prefers reduced motion.
 */

const EASE_OUT = 'cubic-bezier(0.2, 0, 0, 1)'
const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)'
const ENTER_MS = 240
const EXIT_MS = 180

type Kind = 'overlay' | 'floating'

const ghosts = new WeakSet<Node>()

function positioned(el: HTMLElement): boolean {
  const c = el.classList
  if (c.contains('fixed') || c.contains('absolute')) return true
  const p = el.style.position
  return p === 'fixed' || p === 'absolute'
}

function hasPopoverLook(el: HTMLElement): boolean {
  const looks = (node: Element | null) =>
    !!node && /(^|\s)(shadow-|animate-tc-)/.test(node.getAttribute('class') ?? '')
  return looks(el) || looks(el.firstElementChild)
}

export function kindOf(node: Node): Kind | null {
  if (!(node instanceof HTMLElement)) return null
  if (node.hasAttribute('data-tc-static')) return null
  const c = node.classList
  if (c.contains('fixed') && c.contains('inset-0')) return 'overlay'
  if (positioned(node) && hasPopoverLook(node)) return 'floating'
  return null
}

function enter(el: HTMLElement, kind: Kind) {
  if (kind === 'overlay') {
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ENTER_MS - 40, easing: 'ease-out' })
    const card = el.firstElementChild
    if (card instanceof HTMLElement) {
      card.animate(
        [
          { opacity: 0, transform: 'translateY(14px) scale(0.98)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: ENTER_MS + 40, easing: EASE_OUT },
      )
    }
    return
  }
  el.animate(
    [
      { opacity: 0, transform: 'translateY(-4px) scale(0.98)' },
      { opacity: 1, transform: 'none' },
    ],
    { duration: ENTER_MS - 60, easing: EASE_OUT },
  )
}

function exit(el: HTMLElement, kind: Kind, parent: Node, before: Node | null) {
  if (!parent.isConnected) return
  ghosts.add(el)
  el.inert = true
  el.setAttribute('aria-hidden', 'true')
  el.style.pointerEvents = 'none'
  parent.insertBefore(el, before && before.parentNode === parent ? before : null)

  const animations: Animation[] = []
  if (kind === 'overlay') {
    animations.push(
      el.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: EXIT_MS + 20,
        easing: EASE_IN,
        fill: 'forwards',
      }),
    )
    const card = el.firstElementChild
    if (card instanceof HTMLElement) {
      animations.push(
        card.animate([{ transform: 'none' }, { transform: 'translateY(10px) scale(0.98)' }], {
          duration: EXIT_MS,
          easing: EASE_IN,
          fill: 'forwards',
        }),
      )
    }
  } else {
    animations.push(
      el.animate(
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'translateY(-4px) scale(0.98)' },
        ],
        { duration: EXIT_MS - 40, easing: EASE_IN, fill: 'forwards' },
      ),
    )
  }
  void Promise.all(animations.map((a) => a.finished))
    .catch(() => undefined)
    .then(() => el.remove())
}

function onMutations(records: MutationRecord[]) {
  for (const r of records) {
    r.removedNodes.forEach((node) => {
      if (ghosts.has(node)) return
      const kind = kindOf(node)
      if (kind) exit(node as HTMLElement, kind, r.target, r.nextSibling)
    })
    r.addedNodes.forEach((node) => {
      if (ghosts.has(node) || !node.isConnected) return
      const kind = kindOf(node)
      if (kind) enter(node as HTMLElement, kind)
    })
  }
}

let installed = false

export function installMotion(root: HTMLElement = document.body): () => void {
  if (installed || typeof Element === 'undefined') return () => undefined
  if (typeof Element.prototype.animate !== 'function') return () => undefined
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  if (reduce?.matches) return () => undefined
  installed = true
  const observer = new MutationObserver(onMutations)
  observer.observe(root, { childList: true, subtree: true })
  return () => {
    observer.disconnect()
    installed = false
  }
}
