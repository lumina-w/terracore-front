import { BRANCH_LABEL, TYPE_INFO, normalizeType } from '@/features/produccion/catalog'
import type { Branch } from '@/features/produccion/catalog'
import { capitalize } from '@/lib/chartColors'

/** Origin picker of the "Producción" chart: the branch, the crop cycle or the animal type a batch came from. */

export const ALL_ORIGINS = 'Origen'

// The only animal type whose label is not the capitalized value.
const typeLabel = (t: string) => (t === 'avicola' ? 'Avícola' : capitalize(t))

export interface OriginBatch {
  date: string
  product_type: string
  branch?: string | null
  crop?: string | null
  animals?: string[] | null
}

export interface OriginCrop {
  id: string
  code?: string
  name?: string
}

export interface OriginAnimal {
  id: string
  type?: string
}

export interface OriginOption {
  /** `branch:<branch>`, `crop:<id>` or `animal:<type>`. */
  value: string
  label: string
}

/** Same rule as `fromBackend`: the stored branch, else the type's, else whether it has a crop. */
export function originBranch(b: OriginBatch): Branch {
  if (b.branch === 'pecuaria' || b.branch === 'agricola') return b.branch
  return TYPE_INFO[normalizeType(b.product_type)]?.branch ?? (b.crop ? 'agricola' : 'pecuaria')
}

function animalTypes(b: OriginBatch, typeById: Map<string, string>): string[] {
  return [
    ...new Set((b.animals ?? []).map((id) => typeById.get(id)).filter((t): t is string => !!t)),
  ]
}

/**
 * What the batches given came from, as picker options: each branch followed by
 * its crop cycles or animal types. A batch whose crop or animals are gone still
 * counts under its branch.
 */
export function originOptions(
  batches: OriginBatch[],
  crops: OriginCrop[],
  animals: OriginAnimal[],
): OriginOption[] {
  const cropById = new Map(crops.map((c) => [c.id, c]))
  const typeById = new Map(animals.map((a) => [a.id, a.type ?? '']))
  const branches = new Set<Branch>()
  const cropIds = new Set<string>()
  const types = new Set<string>()
  for (const b of batches) {
    const branch = originBranch(b)
    branches.add(branch)
    if (branch === 'agricola' && b.crop && cropById.has(b.crop)) cropIds.add(b.crop)
    if (branch === 'pecuaria') for (const t of animalTypes(b, typeById)) types.add(t)
  }
  const out: OriginOption[] = []
  if (branches.has('pecuaria')) {
    out.push({ value: 'branch:pecuaria', label: BRANCH_LABEL.pecuaria })
    for (const t of [...types].sort((a, b) => a.localeCompare(b, 'es')))
      out.push({ value: `animal:${t}`, label: `${BRANCH_LABEL.pecuaria}: ${typeLabel(t)}` })
  }
  if (branches.has('agricola')) {
    out.push({ value: 'branch:agricola', label: BRANCH_LABEL.agricola })
    const cycles = [...cropIds]
      .map((id) => cropById.get(id) as OriginCrop)
      .sort((a, b) => (a.code ?? '').localeCompare(b.code ?? '', 'es', { numeric: true }))
    for (const c of cycles) {
      const name = [c.code, c.name].filter(Boolean).join(' ')
      out.push({ value: `crop:${c.id}`, label: `${BRANCH_LABEL.agricola}: ${name || 'Cultivo'}` })
    }
  }
  return out
}

/** The batches that came from the origin picked; `null` keeps them all. */
export function batchesFromOrigin<T extends OriginBatch>(
  batches: T[],
  origin: string | null,
  animals: OriginAnimal[],
): T[] {
  if (!origin) return batches
  const [kind, id] = [origin.slice(0, origin.indexOf(':')), origin.slice(origin.indexOf(':') + 1)]
  if (kind === 'branch') return batches.filter((b) => originBranch(b) === id)
  if (kind === 'crop') return batches.filter((b) => b.crop === id)
  if (kind === 'animal') {
    const typeById = new Map(animals.map((a) => [a.id, a.type ?? '']))
    return batches.filter(
      (b) => originBranch(b) === 'pecuaria' && animalTypes(b, typeById).includes(id),
    )
  }
  return batches
}
