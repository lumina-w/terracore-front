import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { Icon } from '@/components/ui/icon'
import { TERRACORE_ICON } from '@/services/tourService'
import { TourFooter } from '@/components/shared/TourFooter'

/**
 * intro.js draws the tour tooltip itself, as plain DOM. This puts the app's look on it after
 * each draw: the step's icon in a chip before the title (like `ModalShell`) and the footer with
 * the app's `Button`s (`TourFooter`). Every call is idempotent, so a
 * MutationObserver can run it on every change without looping.
 */

const markup = new Map<string, string>()

/** The SVG of a lucide icon, through the app's own `Icon`, rendered once per name and size. */
export function iconMarkup(name: string, size: number): string {
  const key = `${name}:${size}`
  const cached = markup.get(key)
  if (cached !== undefined) return cached
  const host = document.createElement('div')
  const root = createRoot(host)
  flushSync(() => root.render(createElement(Icon, { name, size })))
  const html = host.innerHTML
  root.unmount()
  markup.set(key, html)
  return html
}

/** Makes `el` hold exactly one icon span with `className` for `name`, at the start or the end. */
function ensureIcon(el: Element, className: string, name: string, size: number, atEnd = false) {
  const current = el.querySelector(`:scope > .${className}`)
  if (current?.getAttribute('data-icon') === name) return
  current?.remove()
  const span = document.createElement('span')
  span.className = className
  span.setAttribute('data-icon', name)
  span.setAttribute('aria-hidden', 'true')
  if (name === TERRACORE_ICON) {
    span.classList.add('tc-tour-icon--logo')
    span.innerHTML = '<img src="/logo.png" alt="" />'
  } else {
    span.innerHTML = iconMarkup(name, size)
  }
  if (atEnd) el.append(span)
  else el.prepend(span)
}

/** The React root of the footer drawn in the tooltip on screen, and what it last rendered. */
let footer: { host: HTMLElement; root: Root; key: string } | null = null

/** Clicks one of intro.js's own (hidden) buttons, so its behaviour stays the source of truth. */
const press = (selector: string) => () =>
  document.querySelector<HTMLElement>(`.tc-tour-tooltip ${selector}`)?.click()

/**
 * Decorates the tooltip on screen for step `index` of `total`, whose icon is `stepIcon`: the
 * icon chip by the title and `TourFooter` (the app's buttons) in place of intro.js's buttons.
 */
export function decorateTourTooltip(stepIcon: string | undefined, index = 0, total = 1) {
  const tooltip = document.querySelector('.tc-tour-tooltip')
  if (!tooltip) return
  const title = tooltip.querySelector('.introjs-tooltip-title')
  if (title && stepIcon) ensureIcon(title, 'tc-tour-icon', stepIcon, 20)

  const buttons = tooltip.querySelector('.introjs-tooltipbuttons')
  if (!buttons) return
  if (footer && !footer.host.isConnected) unmountTourFooter()
  if (!footer) {
    const host = document.createElement('div')
    host.className = 'tc-tour-footer'
    buttons.append(host)
    footer = { host, root: createRoot(host), key: '' }
  } else if (footer.host.parentElement !== buttons) {
    buttons.append(footer.host)
  }
  const isFirst = index <= 0
  const isLast = index >= total - 1
  const key = `${isFirst}:${isLast}`
  if (footer.key === key) return
  footer.key = key
  flushSync(() => {
    footer!.root.render(
      createElement(TourFooter, {
        isFirst,
        isLast,
        onClose: press('.introjs-skipbutton'),
        onPrev: press('.introjs-prevbutton'),
        onNext: press('.introjs-nextbutton'),
      }),
    )
  })
}

/** Drops the footer's React root, when the tour ends or its tooltip is redrawn. */
export function unmountTourFooter() {
  const current = footer
  footer = null
  if (!current) return
  // Not during a React commit: the tour ends from a click handled by that root.
  queueMicrotask(() => current.root.unmount())
}
