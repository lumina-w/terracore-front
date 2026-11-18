import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Notice } from '@/components/molecules/notice'
import { InputGroup } from '@/components/molecules/input-group'
import { ScreenHeader } from '@/components/molecules/screen-header'
import { StepLabel } from '@/components/molecules/step-label'
import { Button } from '@/components/ui/button'
import { Divider } from '@/components/ui/divider'
import { Input } from '@/components/ui/input'
import { TextAction } from '@/components/ui/text-action'

describe('shared primitives of the sign-in screens', () => {
  it('Notice brings the icon of its tone when none is given', () => {
    const { container } = render(<Notice tone="error">Falló</Notice>)
    expect(container.querySelector('svg')).not.toBeNull()
  })

  it('Button and TextAction render a link with href, a new tab when it leaves the app', () => {
    render(
      <>
        <Button href="mailto:a@b.co">Escríbenos</Button>
        <TextAction href="https://terracoreapp.co/terminos/">Términos</TextAction>
      </>,
    )
    expect(screen.getByRole('link', { name: 'Escríbenos' })).not.toHaveAttribute('target')
    expect(screen.getByRole('link', { name: 'Términos' })).toHaveAttribute('target', '_blank')
  })

  it('InputGroup shows its rules until there is an error, and a tip next to the label', () => {
    const rule = [{ ok: false, label: 'Al menos 2 caracteres' }]
    const { rerender } = render(
      <InputGroup label="Cargo" required tip="Ayuda" rules={rule}>
        <Input />
      </InputGroup>,
    )
    expect(screen.getByText('Al menos 2 caracteres')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Más información: Cargo/ })).toBeInTheDocument()
    rerender(
      <InputGroup label="Cargo" required rules={rule} error="Escribe tu cargo.">
        <Input />
      </InputGroup>,
    )
    expect(screen.queryByText('Al menos 2 caracteres')).toBeNull()
    expect(screen.getByText('Escribe tu cargo.')).toBeInTheDocument()
  })

  it('ScreenHeader, StepLabel and Divider print their text', () => {
    render(
      <>
        <ScreenHeader as="h1" title="Bienvenido" subtitle="Ingresa" />
        <StepLabel step={2} total={3}>
          Datos de perfil
        </StepLabel>
        <Divider label="o continúa con" />
      </>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Bienvenido' })).toBeInTheDocument()
    expect(screen.getByText('Paso 2 de 3: Datos de perfil')).toBeInTheDocument()
    expect(screen.getByRole('separator')).toHaveTextContent('o continúa con')
  })
})
