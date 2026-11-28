import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ModalLayer } from '@/components/molecules/modal-layer'

const SOURCES = import.meta.glob(['/src/**/*.tsx', '!/src/test/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

describe('ModalLayer', () => {
  it('closes on a backdrop click, never on a click inside the card', () => {
    const onClose = vi.fn()
    render(
      <ModalLayer onBackdropClick={onClose}>
        <div>card</div>
      </ModalLayer>,
    )
    fireEvent.click(screen.getByText('card'))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(document.querySelector('[data-modal-layer]')!)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('carries the shared enter motion', () => {
    render(
      <ModalLayer>
        <div>card</div>
      </ModalLayer>,
    )
    expect(document.querySelector('[data-modal-layer]')).toHaveClass(
      'tc-modal-layer',
      'bg-primary-900/40',
      'backdrop-blur-[2px]',
    )
    // The app-wide motion of floating layers (`lib/motion.ts`) must leave it alone:
    // animating it there too closed every modal twice, a flicker.
    expect(document.querySelector('[data-modal-layer]')).toHaveAttribute('data-tc-static')
  })

  it('leaves nothing behind when it closes where animations are unavailable', () => {
    const { unmount } = render(
      <ModalLayer portal>
        <div>card</div>
      </ModalLayer>,
    )
    unmount()
    expect(screen.queryByText('card')).toBeNull()
  })

  // Overlays that are not modals: the app loaders, the navigation sheet and a popover's outside-click catcher.
  const NOT_MODALS = /App\.tsx|MobileNav|PageLoader|SyncRejections|modal-layer/

  it('every modal backdrop of the app is a ModalLayer', () => {
    const offenders = Object.entries(SOURCES)
      .filter(([file, src]) => !NOT_MODALS.test(file) && /fixed inset-0/.test(src))
      .map(([file]) => file)
    expect(offenders).toEqual([])
  })
})
