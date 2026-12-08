import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PageHeader } from '@/components/molecules/page-header'

describe('PageHeader', () => {
  it('caps the subtitle at a reading width by default', () => {
    render(<PageHeader title="Title" subtitle="Subtitle" />)
    expect(screen.getByText('Subtitle')).toHaveClass('max-w-3xl')
  })

  it('lets the subtitle span the full row when overridden', () => {
    render(<PageHeader title="Title" subtitle="Subtitle" subtitleClassName="max-w-none" />)
    const subtitle = screen.getByText('Subtitle')
    expect(subtitle).toHaveClass('max-w-none')
    expect(subtitle).not.toHaveClass('max-w-3xl')
  })
})
