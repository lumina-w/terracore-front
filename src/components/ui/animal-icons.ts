import { Bird, PawPrint, createLucideIcon, type IconNode, type LucideIcon } from 'lucide-react'
import type { Animal } from '@/features/animales/types'

// cow-head, horse-head and pig-head come from @lucide/lab 0.13.0 (ISC license,
// Copyright (c) 2026 Lucide Icons and Contributors), copied so the app does not
// pull the whole lab package for three icons. Sheep and goat are not in Lucide:
// they are drawn here on the same 24px grid and 2px stroke.
const cowHead: IconNode = [
  [
    'path',
    {
      d: 'M17.8 15.1a10 10 0 0 0 .9-7.1h.3c1.7 0 3-1.3 3-3V3h-3c-1.3 0-2.4.8-2.8 1.9a10 10 0 0 0-8.4 0C7.4 3.8 6.3 3 5 3H2v2c0 1.7 1.3 3 3 3h.3a10 10 0 0 0 .9 7.1',
      key: '1mfk94',
    },
  ],
  ['path', { d: 'M9 9.5v.5', key: '19rpjw' }],
  ['path', { d: 'M15 9.5v.5', key: '1bq2m4' }],
  ['path', { d: 'M15 22a4 4 0 1 0-3-6.6A4 4 0 1 0 9 22Z', key: '17jix9' }],
  ['path', { d: 'M9 18h.01', key: '2qx7s0' }],
  ['path', { d: 'M15 18h.01', key: 'pd7i4d' }],
]

const horseHead: IconNode = [
  ['path', { d: 'M11.5 12H11', key: 'dwhguf' }],
  [
    'path',
    {
      d: 'M5 15a4 4 0 0 0 4 4h7.8l.3.3a3 3 0 0 0 4-4.46L12 7c0-3-1-5-1-5S8 3 8 7c-4 1-6 3-6 3',
      key: '571my3',
    },
  ],
  ['path', { d: 'M6.14 17.8S4 19 2 22', key: 'l04gdj' }],
]

const pigHead: IconNode = [
  [
    'path',
    {
      d: 'M18 17.9c1.8-.9 3-2.5 3-5.1 0-1.8-.5-3.4-1.5-4.9 1.5-.3 2.5-1.5 2.5-3V3h-3c-1.3 0-2.4.8-2.8 2a10 10 0 0 0-8.4 0C7.4 3.8 6.3 3 5 3H2v2a3 3 0 0 0 2.5 2.9C3.5 9.3 3 11 3 12.8c0 2.6 1.2 4.2 3 5.1',
      key: '1kd2hg',
    },
  ],
  ['path', { d: 'M10 14v-2', key: 'k8e3qy' }],
  ['path', { d: 'M14 14v-2', key: 'iq89dq' }],
  ['path', { d: 'M14 22a4 4 0 1 0-2-7.45A4 4 0 1 0 10 22Z', key: 'h4b5gj' }],
  ['path', { d: 'M10 18h.01', key: 'h775k' }],
  ['path', { d: 'M14 18h.01', key: '1y05er' }],
]

const sheepHead: IconNode = [
  ['path', { d: 'M8 6.5a2 2 0 0 1 4-1.5 2 2 0 0 1 4 1.5', key: 'tc-sheep-wool' }],
  [
    'path',
    {
      d: 'M8 7c-1 1.5-1.5 3.5-1 6 .5 3 2.5 6 5 6s4.5-3 5-6c.5-2.5 0-4.5-1-6',
      key: 'tc-sheep-face',
    },
  ],
  ['path', { d: 'M7.5 9 3 8c0 2 1.5 3 4 3', key: 'tc-sheep-ear-l' }],
  ['path', { d: 'M16.5 9 21 8c0 2-1.5 3-4 3', key: 'tc-sheep-ear-r' }],
  ['path', { d: 'M10 12h.01', key: 'tc-sheep-eye-l' }],
  ['path', { d: 'M14 12h.01', key: 'tc-sheep-eye-r' }],
  ['path', { d: 'M11 16h2', key: 'tc-sheep-nose' }],
]

const goatHead: IconNode = [
  ['path', { d: 'M9 7C8 4 6 3 4 3', key: 'tc-goat-horn-l' }],
  ['path', { d: 'M15 7c1-3 3-4 5-4', key: 'tc-goat-horn-r' }],
  ['path', { d: 'M8.5 8C8 11 9 15 12 17c3-2 4-6 3.5-9a4 4 0 0 0-7 0Z', key: 'tc-goat-face' }],
  ['path', { d: 'M8.5 9 4 11c1 1 2.5 1 4 .5', key: 'tc-goat-ear-l' }],
  ['path', { d: 'M15.5 9 20 11c-1 1-2.5 1-4 .5', key: 'tc-goat-ear-r' }],
  ['path', { d: 'm11 17 1 4 1-4', key: 'tc-goat-beard' }],
  ['path', { d: 'M10.5 11h.01', key: 'tc-goat-eye-l' }],
  ['path', { d: 'M13.5 11h.01', key: 'tc-goat-eye-r' }],
]

export const CowHead = createLucideIcon('cow-head', cowHead)
export const HorseHead = createLucideIcon('horse-head', horseHead)
export const PigHead = createLucideIcon('pig-head', pigHead)
export const SheepHead = createLucideIcon('sheep-head', sheepHead)
export const GoatHead = createLucideIcon('goat-head', goatHead)

/** The icon of each animal type, the one shown next to an animal's name. */
export const ANIMAL_TYPE_ICON: Record<Animal['tipo'], LucideIcon> = {
  Bovino: CowHead,
  Porcino: PigHead,
  Ovino: SheepHead,
  Caprino: GoatHead,
  Equino: HorseHead,
  Avícola: Bird,
  Otro: PawPrint,
}

/** Fill and icon colour of each type's chip (`--color-animal-*` in index.css). */
export const ANIMAL_TYPE_TONE: Record<Animal['tipo'], string> = {
  Bovino: 'bg-animal-bovino text-animal-bovino-foreground',
  Porcino: 'bg-animal-porcino text-animal-porcino-foreground',
  Ovino: 'bg-animal-ovino text-animal-ovino-foreground',
  Caprino: 'bg-animal-caprino text-animal-caprino-foreground',
  Equino: 'bg-animal-equino text-animal-equino-foreground',
  Avícola: 'bg-animal-avicola text-animal-avicola-foreground',
  Otro: 'bg-animal-otro text-animal-otro-foreground',
}
