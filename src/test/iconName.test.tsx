import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import { Icon } from '@/components/ui/icon'

describe('Icon', () => {
  it('renders nothing instead of crashing on a non-string name', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { container } = render(<Icon name={{} as unknown as string} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('still renders a valid lucide name', () => {
    const { container } = render(<Icon name="circle-check" />)
    expect(container.querySelector('svg')).not.toBeNull()
  })
})
