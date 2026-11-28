import { describe, expect, it } from 'vitest'
import { resolveToolGlyph } from '@/components/ui/tool-type-icon'

describe('resolveToolGlyph', () => {
  it.each([
    ['Ordeñadora portátil 2 puestos', 'ordeno'],
    ['Tanque enfriador de leche 1.500 L', 'ordeno'],
    ['Cantinas de aluminio 40 L (set x4)', 'ordeno'],
    ['Clasificadora manual de huevos', 'avicola'],
    ['Fumigadora de espalda motorizada', 'fumigacion'],
    ['Bomba de Espalda Motorizada', 'fumigacion'],
    ['Bomba aspersora de desinfección', 'fumigacion'],
    ['Bomba manual 20 L', 'fumigacion'],
    ['Motobomba de Riego 5.5 HP', 'riego'],
    ['Sistema de bebederos automáticos', 'riego'],
    ['Guadañadora Stihl FS 250', 'corte'],
    ['Motosierra Husqvarna 272 XP', 'corte'],
    ['Picapastos motor 7 HP', 'corte'],
    ['Tractor John Deere 5075E', 'transporte'],
    ['Cerca eléctrica solar 120 km', 'cercado'],
    ['Termohigrómetro digital ambiental', 'medicion'],
    ['Báscula ganadera digital 1.500 kg', 'medicion'],
    ['Pala punta', 'suelo'],
    ['Hidrolavadora industrial 2200 PSI', 'limpieza'],
    ['Generador eléctrico', 'maquinaria'],
    ['Destornillador', 'otro'],
    ['Cosa sin nombre conocido', 'otro'],
  ])('%s is %s', (name, family) => {
    expect(resolveToolGlyph(name).family).toBe(family)
  })

  it('gives each family its own colour token', () => {
    expect(resolveToolGlyph('Tractor').tone).toBe(
      'bg-tool-transporte text-tool-transporte-foreground',
    )
    expect(resolveToolGlyph(undefined).tone).toBe('bg-tool-otro text-tool-otro-foreground')
  })
})
