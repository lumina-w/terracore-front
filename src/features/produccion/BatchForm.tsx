import { useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import {
  FormFacility,
  FormField,
  FormModal,
  IdField,
  NotesField,
} from '@/components/molecules/form-modal'
import { CreatedAtField } from '@/components/molecules/created-at-field'
import { LocationField } from '@/components/shared/LocationField'
import { CustomSelect, DatePickerInput } from '@/components/shared/form-fields'
import { CancelButton, SaveButton } from '@/components/ui/action-buttons'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { Input } from '@/components/ui/input'
import { NumberInput } from '@/components/ui/number-input'
import { facilityFieldState, type FacilityOption } from '@/lib/facilityField'
import { orderFormFields } from '@/lib/fieldOrder'
import { PROD_FIELD_ORDER, type ProdFieldKey } from './produccionCsv'
import { roundQty, QTY_DECIMALS, QTY_INPUT_HINT, QTY_MAX, quantityFromClean } from '@/lib/quantity'
import { isMissing } from '@/lib/requiredFields'
import { todayInBogota } from '@/lib/dates'
import { cn } from '@/lib/utils'
import type { Usuario } from '@/features/usuarios/types'
import type { Insumo } from '@/features/insumos/types'
import type { Crop } from '@/features/cultivos/types'
import { batchAfterClosureError, cropDisplayName, cropsForBatch } from '@/features/cultivos/types'
import {
  BRANCH_LABEL,
  PRODUCT_SUGGESTIONS,
  TYPE_INFO,
  animalCompatible,
  cropYields,
  needsAnimals,
  typeOfCrop,
  typesOfBranch,
  type Branch,
  type ProductionType,
} from './catalog'
import { batchProductionCost } from './batchFields'
import { DECIMAL_INPUT_HINT, DECIMAL_LIMITS, fmtCOP, parseDecimalInput } from './numbers'
import { BATCH_STATUS_LABEL, type LoteProd } from './types'

const UNITS = ['L', 'kg', 'unidades', 'docena', 'saco', 'caja', 'g', 'ml']
const LEGACY_PREFIX = 'legacy:'
const INPUT = 'max-md:h-12 max-md:rounded-xl'

interface SupplyDraft {
  supplyId: string
  name: string
  quantity: string
  unit: string
  unitCost: number | null
}

interface Draft {
  nombre: string
  rama: Branch
  tipo: ProductionType
  producto: string
  fecha: string
  facility: string
  ubicacion: string
  animales: string[]
  crop: string
  area: string
  cantidad: string
  unidad: string
  supplies: SupplyDraft[]
  costo: string
  salePrice: string
  responsable: string
  horas: string
  notas: string
}

/** An animal of the herd as the origin picker needs it (read from Dexie). */
interface HerdAnimal {
  id: string
  code: string
  name: string
  type: string
  sex: string
  species: string
  purposes: string[]
  location: string
  facility: string | null
  birthDate: string
  exitedAt: string | null
  exitReason: string | null
}

const samePlace = (a: string, b: string) =>
  a.trim().localeCompare(b.trim(), 'es', { sensitivity: 'base' }) === 0

/**
 * The create and edit form of a production batch, on the shared `FormModal`.
 * What was obtained (branch, type, product), where it came from (the animals of
 * the facility and location, or one crop cycle that brings its place and area),
 * how much and what it cost: supplies consumed plus an extra cost, with the
 * total and the cost per unit shown as they are typed.
 */
export function BatchForm({
  initial,
  title,
  subtitle,
  teamUsers,
  insumos,
  crops,
  facilities,
  defaultFacility,
  isAdmin,
  currentUserId,
  onCancel,
  onSave,
}: {
  initial?: LoteProd
  title: string
  subtitle: string
  teamUsers: Usuario[]
  insumos: Insumo[]
  crops: Crop[]
  facilities: FacilityOption[]
  /** The facility on screen, or the tenant's only one. */
  defaultFacility: string | null
  isAdmin: boolean
  currentUserId: string
  onCancel: () => void
  onSave: (l: LoteProd) => Promise<void> | void
}) {
  const today = todayInBogota()
  const facilityState = facilityFieldState(facilities, initial?.facility, !!initial)
  const [busy, setBusy] = useState(false)
  const [d, setD] = useState<Draft>(() => {
    const tipo = initial?.tipo ?? 'leche'
    return {
      nombre: initial?.nombre ?? '',
      rama: initial?.rama ?? TYPE_INFO[tipo].branch ?? 'pecuaria',
      tipo,
      producto: initial?.productoNombre ?? '',
      fecha: initial?.fecha ?? today,
      facility: initial?.facility ?? defaultFacility ?? facilityState.defaultId,
      ubicacion: initial?.ubicacion ?? '',
      animales: initial?.animales ?? [],
      crop: initial?.crop ?? '',
      area: initial?.area != null ? String(initial.area) : '',
      cantidad: initial ? String(initial.cantidad) : '',
      unidad: initial?.unidad ?? TYPE_INFO[tipo].unit,
      supplies: initial?.suppliesUsed.length
        ? initial.suppliesUsed.map((s) => ({
            // A line saved with no link to the inventory moved no stock and stays
            // unlinked: linking it by name would consume it whole on save.
            supplyId: s.supply_id ?? '',
            name: s.name,
            quantity: String(s.quantity),
            unit: s.unit,
            unitCost: s.unit_cost ?? null,
          }))
        : [],
      costo: initial?.costo != null ? String(initial.costo) : '',
      salePrice: initial?.sale_price != null ? String(initial.sale_price) : '',
      responsable: initial?.responsable ?? (isAdmin ? '' : currentUserId),
      horas: initial?.horas != null ? String(initial.horas) : '',
      notas: initial?.notas ?? '',
    }
  })
  const initialRef = useRef(d)
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }))

  const herdRows = useLiveQuery(() => db.animals.filter((a) => !a.deleted_at).toArray(), [])
  const herd = useMemo<HerdAnimal[]>(
    () =>
      (herdRows ?? []).map((a) => {
        const r = a as unknown as Record<string, unknown>
        return {
          id: String(r.id),
          code: String(r.code ?? ''),
          name: String(r.name ?? ''),
          type: String(r.type ?? '').toLowerCase(),
          sex: String(r.sex ?? ''),
          species: String(r.species ?? ''),
          purposes: Array.isArray(r.purposes) ? (r.purposes as string[]) : [],
          location: String(r.location ?? ''),
          facility: (r.facility as string | null) ?? null,
          birthDate: String(r.birth_date ?? ''),
          exitedAt: (r.exited_at as string | null) ?? null,
          exitReason: (r.exit_reason as string | null) ?? null,
        }
      }),
    [herdRows],
  )

  // Animals of the facility and location that can have produced this product on
  // that day. The server checks the location history; offline the form uses
  // where each animal is now. Animals already linked stay listed.
  const candidates = useMemo(() => {
    const onDay = (a: HerdAnimal) =>
      (!a.birthDate || a.birthDate <= d.fecha) &&
      (!a.exitedAt ||
        a.exitedAt >= d.fecha ||
        (d.tipo === 'carnes' && a.exitReason === 'beneficio'))
    return herd
      .filter(
        (a) =>
          d.animales.includes(a.id) ||
          ((!d.facility || a.facility === d.facility) &&
            (!d.ubicacion || samePlace(a.location, d.ubicacion)) &&
            onDay(a) &&
            animalCompatible(a, d.tipo, d.producto)),
      )
      .sort((a, b) => a.code.localeCompare(b.code, 'es', { numeric: true }))
  }, [herd, d.facility, d.ubicacion, d.fecha, d.tipo, d.producto, d.animales])

  const cropOptions = useMemo(
    () =>
      cropsForBatch(crops, d.fecha, d.crop)
        .filter(
          (c) =>
            c.id === d.crop ||
            ((!d.facility || c.facility === d.facility) && cropYields(c.type, d.tipo)),
        )
        .map((c) => ({
          value: c.id,
          label: `${c.code} · ${cropDisplayName(c)}${c.variety ? ` ${c.variety}` : ''}`,
          sub: c.location || undefined,
        })),
    [crops, d.fecha, d.crop, d.facility, d.tipo],
  )
  const pickedCrop = d.crop ? crops.find((c) => c.id === d.crop) : undefined
  const plantedArea = pickedCrop ? Number(pickedCrop.area_hectares) : null

  const pickBranch = (rama: Branch) => {
    const tipo = typesOfBranch(rama).includes(d.tipo) ? d.tipo : typesOfBranch(rama)[0]
    setD((x) => ({
      ...x,
      rama,
      tipo,
      unidad: initial ? x.unidad : TYPE_INFO[tipo].unit,
      animales: rama === 'pecuaria' ? x.animales : [],
      crop: rama === 'agricola' ? x.crop : '',
      area: rama === 'agricola' ? x.area : '',
    }))
  }
  const pickType = (tipo: ProductionType) =>
    setD((x) => ({ ...x, tipo, unidad: initial ? x.unidad : TYPE_INFO[tipo].unit }))
  const pickCrop = (id: string) => {
    const c = crops.find((x) => x.id === id)
    setD((x) => ({
      ...x,
      crop: id,
      // The cycle brings its facility and location; a new batch of `otro` takes
      // the type the cycle yields.
      facility: c?.facility ?? x.facility,
      ubicacion: c?.location ?? x.ubicacion,
      tipo: x.tipo === 'otro' && c ? typeOfCrop(c.type) : x.tipo,
    }))
  }
  const toggleAnimal = (id: string) =>
    set(
      'animales',
      d.animales.includes(id) ? d.animales.filter((x) => x !== id) : [...d.animales, id],
    )

  const setSupply = (i: number, patch: Partial<SupplyDraft>) =>
    set(
      'supplies',
      d.supplies.map((s, j) => (j === i ? { ...s, ...patch } : s)),
    )

  // On edit the stock already paid for the original consumption, so only the
  // increase has to fit in what is left.
  const originalQty = useMemo(() => {
    const m = new Map<string, number>()
    for (const s of initial?.suppliesUsed ?? []) {
      if (s.supply_id) m.set(s.supply_id, (m.get(s.supply_id) ?? 0) + Number(s.quantity || 0))
    }
    return m
  }, [initial])

  const cantidad = quantityFromClean(d.cantidad)
  const area = d.area.trim() ? parseDecimalInput(d.area) : null
  const horas = parseDecimalInput(d.horas)
  const costo = parseDecimalInput(d.costo)
  const salePrice = parseDecimalInput(d.salePrice)
  const lineQty = (s: SupplyDraft) => quantityFromClean(s.quantity)

  const cantidadError =
    d.cantidad.trim() === ''
      ? null
      : cantidad === null
        ? QTY_INPUT_HINT
        : cantidad <= 0 || cantidad > QTY_MAX
          ? 'La cantidad debe ser mayor que 0.'
          : null
  const areaError =
    d.area.trim() === ''
      ? null
      : area === null || area < 0
        ? DECIMAL_INPUT_HINT
        : plantedArea != null && area > plantedArea
          ? `No puede superar el área sembrada del ciclo (${plantedArea} ha).`
          : null
  const horasError =
    d.horas.trim() === ''
      ? null
      : horas === null || horas < 0 || horas > DECIMAL_LIMITS.hours
        ? 'Las horas deben estar entre 0 y 999,99.'
        : null
  const moneyError = (raw: string, n: number | null) =>
    raw.trim() === ''
      ? null
      : n === null || n < 0 || n > DECIMAL_LIMITS.money
        ? 'El valor debe ser positivo y menor a 10.000 millones.'
        : null
  const costoError = moneyError(d.costo, costo)
  const salePriceError = moneyError(d.salePrice, salePrice)
  const lineError = (s: SupplyDraft) => {
    if (!s.name || s.quantity.trim() === '') return null
    const q = lineQty(s)
    if (q === null) return QTY_INPUT_HINT
    return q <= 0 ? 'La cantidad debe ser mayor que 0.' : null
  }
  const overStock = (s: SupplyDraft) => {
    const ins = s.supplyId ? insumos.find((x) => x._uuid === s.supplyId) : undefined
    const q = lineQty(s)
    if (!ins || q === null) return false
    return roundQty(q - (originalQty.get(ins._uuid) ?? 0)) > ins.cantidad
  }

  const cropOrDateChanged =
    d.crop !== initialRef.current.crop || d.fecha !== initialRef.current.fecha
  const cropClosedError = cropOrDateChanged ? batchAfterClosureError(pickedCrop, d.fecha) : null
  const originError =
    d.rama === 'pecuaria'
      ? needsAnimals(d.tipo) && d.animales.length === 0
        ? 'Selecciona al menos un animal que haya aportado al lote.'
        : null
      : !d.crop
        ? 'Selecciona el ciclo de cultivo del que salió el lote.'
        : cropClosedError

  const linkedSupplies = d.supplies.filter((s) => s.name.trim())
  const cost = batchProductionCost(
    {
      cantidad: cantidad ?? 0,
      costo: costo ?? 0,
      suppliesUsed: linkedSupplies.map((s) => ({
        name: s.name,
        quantity: lineQty(s) ?? 0,
        unit: s.unit,
        supply_id: s.supplyId || null,
        unit_cost: s.unitCost,
      })),
    },
    (id) => insumos.find((x) => x._uuid === id)?.unit_cost ?? null,
  )

  const isDirty = JSON.stringify(d) !== JSON.stringify(initialRef.current)
  const valid =
    d.nombre.trim() &&
    d.producto.trim() &&
    d.fecha &&
    d.facility &&
    d.ubicacion.trim() &&
    !originError &&
    cantidad !== null &&
    !cantidadError &&
    d.unidad &&
    !areaError &&
    (!isAdmin || d.responsable) &&
    horas !== null &&
    !horasError &&
    !costoError &&
    !salePriceError &&
    !isMissing(d.costo, initialRef.current.costo, !!initial) &&
    !isMissing(d.salePrice, initialRef.current.salePrice, !!initial) &&
    linkedSupplies.every((s) => !lineError(s) && !overStock(s))

  const existingBatches = useLiveQuery(() => db.production_batches.toArray(), [], [])
  const codePreview = useMemo(() => {
    if (initial?.id) return initial.id
    const prefix = TYPE_INFO[d.tipo].prefix
    const base = `${prefix}-`
    const seq =
      existingBatches.filter((b) => String(b.batch_code ?? '').startsWith(base)).length + 1
    return `${base}${String(seq).padStart(3, '0')}`
  }, [initial?.id, d.tipo, existingBatches])

  const submit = async () => {
    if (!valid || busy) return
    setBusy(true)
    try {
      await onSave({
        _uuid: initial?._uuid ?? '',
        id: initial?.id ?? '',
        nombre: d.nombre.trim(),
        rama: d.rama,
        tipo: d.tipo,
        producto: TYPE_INFO[d.tipo].label,
        productoNombre: d.producto.trim(),
        fecha: d.fecha,
        facility: d.facility || null,
        ubicacion: d.ubicacion.trim(),
        animales: d.rama === 'pecuaria' ? d.animales : [],
        crop: d.rama === 'agricola' ? d.crop || null : null,
        area: d.rama === 'agricola' ? area : null,
        cantidad: cantidad ?? 0,
        unidad: d.unidad,
        suppliesUsed: linkedSupplies.map((s) => ({
          name: s.name.trim(),
          quantity: lineQty(s) ?? 0,
          unit: s.unit.trim() || 'unidad',
          ...(s.supplyId ? { supply_id: s.supplyId } : {}),
          ...(s.unitCost != null ? { unit_cost: s.unitCost } : {}),
        })),
        responsable: d.responsable,
        horas,
        // An emptied field clears it on purpose; the current value goes back as is.
        costo: d.costo.trim() === '' ? null : costo,
        sale_price: d.salePrice.trim() === '' ? null : salePrice,
        notas: d.notas,
      })
    } finally {
      setBusy(false)
    }
  }

  const unitLabel = d.unidad || 'unidad'

  return (
    <FormModal
      icon={initial ? 'pencil' : 'layers'}
      title={title}
      subtitle={subtitle}
      onClose={onCancel}
      footer={
        <>
          <CancelButton onClick={onCancel} />
          <SaveButton disabled={!valid || busy || (!!initial && !isDirty)} onClick={submit} />
        </>
      }
    >
      {orderFormFields<ProdFieldKey>(PROD_FIELD_ORDER, {
        id: (
          <IdField
            id="lote-id"
            className={INPUT}
            value={codePreview}
            hint={initial ? undefined : 'El número se asigna al guardar.'}
          />
        ),
        nombre: (
          <FormField id="lote-nombre" label="Nombre" required>
            <Input
              id="lote-nombre"
              className={INPUT}
              placeholder="Ej.: Ordeño de la mañana"
              maxLength={255}
              value={d.nombre}
              onChange={(e) => set('nombre', e.target.value)}
            />
          </FormField>
        ),
        rama: (
          <div className="md:col-span-2">
            <FormField id="lote-rama" label="Rama" required>
              <CustomSelect
                id="lote-rama"
                value={d.rama}
                options={(['pecuaria', 'agricola'] as Branch[]).map((b) => ({
                  value: b,
                  label: BRANCH_LABEL[b],
                }))}
                onChange={(v) => pickBranch(v as Branch)}
              />
            </FormField>
          </div>
        ),
        producto: (
          <FormField
            id="lote-tipo"
            label="Tipo de producción"
            required
            hint="Define el prefijo del ID."
          >
            <CustomSelect
              value={d.tipo}
              onChange={(v) => pickType(v as ProductionType)}
              options={typesOfBranch(d.rama).map((t) => ({ value: t, label: TYPE_INFO[t].label }))}
            />
          </FormField>
        ),
        productoNombre: (
          <FormField
            id="lote-producto"
            label="Producto"
            required
            hint="Lo que se obtuvo dentro del tipo."
          >
            <Input
              id="lote-producto"
              className={INPUT}
              list="lote-producto-opciones"
              placeholder={PRODUCT_SUGGESTIONS[d.tipo][0] ?? 'Ej.: Huevo de gallina'}
              maxLength={255}
              value={d.producto}
              onChange={(e) => set('producto', e.target.value)}
            />
            <datalist id="lote-producto-opciones">
              {PRODUCT_SUGGESTIONS[d.tipo].map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </FormField>
        ),
        fecha: (
          <FormField id="lote-fecha" label="Fecha de producción" required>
            <DatePickerInput value={d.fecha} onChange={(v) => set('fecha', v)} max={today} />
          </FormField>
        ),
        origen: (
          <>
            <FormField
              id="lote-ciclo"
              label="Ciclo de cultivo"
              required={d.rama === 'agricola'}
              error={d.rama === 'agricola' && d.crop ? cropClosedError : null}
              disabledTip={
                d.rama === 'agricola' ? undefined : 'Solo aplica a lotes de rama agrícola.'
              }
              hint={
                d.rama === 'agricola' && cropOptions.length === 0
                  ? 'No hay ciclos de esta sede que den este tipo.'
                  : undefined
              }
            >
              <CustomSelect
                value={d.crop}
                onChange={pickCrop}
                options={cropOptions}
                placeholder="Seleccionar ciclo"
                disabled={d.rama !== 'agricola'}
                searchable
              />
            </FormField>
            <div className="md:col-span-2">
              <FormField
                id="lote-animales"
                label="Animales que aportaron"
                required={d.rama === 'pecuaria' && needsAnimals(d.tipo)}
                disabledTip={
                  d.rama !== 'pecuaria'
                    ? 'Solo aplica a lotes de rama pecuaria.'
                    : !needsAnimals(d.tipo)
                      ? 'Este tipo de producción no requiere vincular animales.'
                      : undefined
                }
                hint={
                  d.rama === 'pecuaria' && needsAnimals(d.tipo)
                    ? d.ubicacion
                      ? `Animales compatibles con ${d.producto || TYPE_INFO[d.tipo].label.toLowerCase()} en ${d.ubicacion}.`
                      : 'Elige primero la ubicación.'
                    : undefined
                }
              >
                {d.rama !== 'pecuaria' || !needsAnimals(d.tipo) ? (
                  <Input id="lote-animales" className={INPUT} value="-" disabled readOnly />
                ) : candidates.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border px-3 py-3 text-sm text-muted-foreground">
                    {d.ubicacion
                      ? 'No hay animales compatibles en esta ubicación. Revisa la especie, el sexo y la finalidad en Animales.'
                      : 'Sin ubicación no hay animales para elegir.'}
                  </p>
                ) : (
                  <div className="flex max-h-56 flex-col overflow-y-auto rounded-xl border border-border">
                    {candidates.map((a) => (
                      <label
                        key={a.id}
                        className="flex cursor-pointer items-center gap-3 border-b border-muted px-3 py-2.5 text-sm last:border-0 hover:bg-background"
                      >
                        <Checkbox
                          checked={d.animales.includes(a.id)}
                          onCheckedChange={() => toggleAnimal(a.id)}
                          aria-label={`${a.code} ${a.name}`}
                        />
                        <span className="font-mono text-xs text-muted-foreground">{a.code}</span>
                        <span className="flex-1 truncate font-medium text-foreground">
                          {a.name}
                        </span>
                        <span className="text-xs text-muted-foreground">{a.location}</span>
                      </label>
                    ))}
                  </div>
                )}
                {d.rama === 'pecuaria' && needsAnimals(d.tipo) && d.animales.length > 0 && (
                  <span className="text-xs text-muted-foreground">
                    {d.animales.length}{' '}
                    {d.animales.length === 1 ? 'animal seleccionado' : 'animales seleccionados'}
                  </span>
                )}
              </FormField>
            </div>
          </>
        ),
        ubicacion:
          d.rama === 'agricola' ? (
            <FormField
              id="lote-ubicacion-ciclo"
              label="Ubicación"
              required
              hint="Sale del ciclo de cultivo."
              disabledTip="La ubicación se hereda del ciclo de cultivo seleccionado."
            >
              <Input
                id="lote-ubicacion-ciclo"
                className={INPUT}
                value={d.ubicacion || '-'}
                disabled
                readOnly
              />
            </FormField>
          ) : (
            <LocationField
              id="lote-ubicacion"
              facility={d.facility}
              value={d.ubicacion}
              onChange={(v) => setD((x) => ({ ...x, ubicacion: v, animales: [] }))}
              required
              hint="Donde se produjo, por ejemplo Gallinero 2."
            />
          ),
        sede: (
          <FormFacility
            id="lote-sede"
            facilities={facilities}
            state={facilityState}
            hadFacility={!!initial?.facility}
            value={d.facility}
            onChange={(v) =>
              setD((x) => ({ ...x, facility: v, ubicacion: '', animales: [], crop: '' }))
            }
          />
        ),
        cantidad: (
          <>
            <FormField id="lote-cantidad" label="Cantidad producida" required error={cantidadError}>
              <NumberInput
                id="lote-cantidad"
                className={INPUT}
                invalid={!!cantidadError}
                placeholder="0"
                decimals={QTY_DECIMALS}
                value={d.cantidad}
                onValueChange={(v) => set('cantidad', v)}
              />
            </FormField>
            <FormField id="lote-unidad" label="Unidad" required>
              <CustomSelect
                value={d.unidad}
                onChange={(v) => set('unidad', v)}
                options={[...new Set([...UNITS, d.unidad].filter(Boolean))].map((u) => ({
                  value: u,
                  label: u,
                }))}
              />
            </FormField>
          </>
        ),
        area: (
          <>
            <FormField
              id="lote-area-sembrada"
              label="Área sembrada del ciclo"
              disabledTip={
                d.rama === 'agricola'
                  ? 'Dato de referencia tomado del ciclo de cultivo seleccionado.'
                  : 'Solo aplica a lotes de rama agrícola.'
              }
            >
              <Input
                id="lote-area-sembrada"
                className={INPUT}
                value={d.rama === 'agricola' && plantedArea != null ? `${plantedArea} ha` : '-'}
                disabled
                readOnly
              />
            </FormField>
            <FormField
              id="lote-area"
              label="Área cosechada (ha)"
              hint={d.rama === 'agricola' ? 'Solo si se recolectó una parte del ciclo.' : undefined}
              error={d.rama === 'agricola' ? areaError : null}
              disabledTip={
                d.rama === 'agricola' ? undefined : 'Solo aplica a lotes de rama agrícola.'
              }
            >
              <NumberInput
                id="lote-area"
                className={INPUT}
                invalid={d.rama === 'agricola' && !!areaError}
                placeholder="0"
                value={d.rama === 'agricola' ? d.area : ''}
                disabled={d.rama !== 'agricola'}
                onValueChange={(v) => set('area', v)}
              />
            </FormField>
          </>
        ),
        disponible: (
          <FormField
            id="lote-disponible"
            label="Disponible"
            disabledTip="Lo calcula el sistema restando ventas y salidas a la cantidad producida."
          >
            <Input
              id="lote-disponible"
              className={INPUT}
              value={
                initial
                  ? initial.estado === 'anulado'
                    ? `0 ${unitLabel}`
                    : `${initial.cantidad.toLocaleString('es-CO')} ${unitLabel}`
                  : d.cantidad
                    ? `${d.cantidad} ${unitLabel}`
                    : '-'
              }
              disabled
              readOnly
            />
          </FormField>
        ),
        estado: (
          <FormField
            id="lote-estado"
            label="Estado"
            disabledTip="Lo calcula el sistema según el stock disponible o si el lote fue anulado."
          >
            <Input
              id="lote-estado"
              className={INPUT}
              value={initial ? BATCH_STATUS_LABEL[initial.estado ?? 'disponible'] : 'Disponible'}
              disabled
              readOnly
            />
          </FormField>
        ),
        voidedAt: (
          <FormField
            id="lote-voided-at"
            label="Fecha anulación"
            disabledTip="Se registra automáticamente al anular el lote."
          >
            <Input
              id="lote-voided-at"
              className={INPUT}
              value={initial?.voidedAt ? initial.voidedAt.slice(0, 10) : '-'}
              disabled
              readOnly
            />
          </FormField>
        ),
        voidReason: (
          <FormField
            id="lote-void-reason"
            label="Motivo anulación"
            disabledTip="Se registra automáticamente al anular el lote."
          >
            <Input
              id="lote-void-reason"
              className={INPUT}
              value={initial?.voidReason || '-'}
              disabled
              readOnly
            />
          </FormField>
        ),
        insumos: (
          <div className="md:col-span-2">
            <FormField
              id="lote-insumos"
              label="Insumos consumidos"
              hint={
                insumos.length === 0
                  ? 'No hay insumos registrados en el inventario.'
                  : initial
                    ? 'Al guardar, el stock de cada insumo se ajusta por la diferencia con lo que el lote ya tenía.'
                    : 'Al guardar se descuenta del stock y el lote guarda el costo de cada insumo en ese momento.'
              }
            >
              {(() => {
                const usedIds = new Set(d.supplies.map((x) => x.supplyId).filter(Boolean))
                const availableOptions = insumos
                  .filter((x) => !usedIds.has(x._uuid))
                  .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
                  .map((x) => ({
                    label: x.nombre,
                    value: x._uuid,
                    sub: `${x.cantidad.toLocaleString('es-CO')} ${x.unidad}`,
                  }))
                return (
                  <div className="flex flex-col gap-2.5">
                    <CustomSelect
                      id="lote-insumos"
                      value=""
                      onChange={(v) => {
                        const found = insumos.find((x) => x._uuid === v)
                        if (!found) return
                        set('supplies', [
                          ...d.supplies,
                          {
                            supplyId: found._uuid,
                            name: found.nombre,
                            quantity: '',
                            unit: found.unidad,
                            // A new line takes the cost the supply has now; the
                            // server freezes it when the consumption is saved.
                            unitCost: null,
                          },
                        ])
                      }}
                      options={availableOptions}
                      placeholder={
                        availableOptions.length > 0
                          ? 'Seleccionar insumo…'
                          : insumos.length === 0
                            ? 'Sin insumos en inventario'
                            : 'Todos los insumos agregados'
                      }
                      searchable
                      searchPlaceholder="Buscar insumo…"
                    />

                    {d.supplies.length > 0 && (
                      <div className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border bg-card">
                        {d.supplies.map((s, i) => {
                          const ins = s.supplyId
                            ? insumos.find((x) => x._uuid === s.supplyId)
                            : undefined
                          const err = lineError(s)
                          const unitCost = s.unitCost ?? ins?.unit_cost ?? null
                          return (
                            <div
                              key={s.supplyId || `${LEGACY_PREFIX}${s.name}-${i}`}
                              className="flex flex-col gap-1 px-3.5 py-2.5"
                            >
                              <div className="flex items-center gap-3">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="truncate text-sm font-medium text-foreground">
                                      {s.name}
                                    </span>
                                    {!s.supplyId && (
                                      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-2xs font-medium text-muted-foreground">
                                        Sin vínculo
                                      </span>
                                    )}
                                  </div>
                                  {ins && (
                                    <p className="mt-0.5 text-2xs text-muted-foreground">
                                      Stock:{' '}
                                      <span
                                        className={cn(
                                          'font-semibold',
                                          overStock(s)
                                            ? 'text-warning-foreground'
                                            : 'text-foreground',
                                        )}
                                      >
                                        {ins.cantidad.toLocaleString('es-CO')} {ins.unidad}
                                      </span>
                                      {unitCost != null && ` · ${fmtCOP(unitCost)} / ${ins.unidad}`}
                                      {overStock(s) && ' · Supera el stock'}
                                    </p>
                                  )}
                                </div>

                                <div className="flex shrink-0 items-center gap-1.5">
                                  <div className="flex items-center rounded-lg border border-border bg-background focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/20">
                                    <NumberInput
                                      aria-label={`Cantidad de ${s.name || 'insumo'}`}
                                      className={cn(
                                        'h-9 w-24 border-0 bg-transparent px-2.5 text-right text-sm shadow-none focus-visible:ring-0',
                                        overStock(s) && 'text-warning-foreground',
                                      )}
                                      invalid={!!err}
                                      placeholder="0"
                                      decimals={QTY_DECIMALS}
                                      value={s.quantity}
                                      onValueChange={(v) => setSupply(i, { quantity: v })}
                                    />
                                    <span className="border-l border-border/70 px-2.5 text-xs font-medium text-muted-foreground">
                                      {s.unit || '-'}
                                    </span>
                                  </div>

                                  <IconButton
                                    variant="ghost"
                                    size="sm"
                                    aria-label="Quitar insumo"
                                    onClick={() =>
                                      set(
                                        'supplies',
                                        d.supplies.filter((_, j) => j !== i),
                                      )
                                    }
                                    className="text-muted-foreground hover:bg-destructive-100 hover:text-destructive"
                                  >
                                    <Icon name="x" size={14} />
                                  </IconButton>
                                </div>
                              </div>
                              {err && <span className="text-2xs text-destructive">{err}</span>}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })()}
            </FormField>
          </div>
        ),
        costo: (
          <FormField
            id="lote-costo"
            label="Costo extra (COP)"
            required
            hint="Mano de obra, transporte u otros, sin los insumos."
            error={costoError}
          >
            <NumberInput
              id="lote-costo"
              className={INPUT}
              invalid={!!costoError}
              placeholder="0"
              value={d.costo}
              onValueChange={(v) => set('costo', v)}
            />
          </FormField>
        ),
        sale_price: (
          <>
            <FormField
              id="lote-precio"
              label={`Precio de venta por ${unitLabel} (COP)`}
              required
              error={salePriceError}
            >
              <NumberInput
                id="lote-precio"
                className={INPUT}
                invalid={!!salePriceError}
                placeholder="0"
                value={d.salePrice}
                onValueChange={(v) => set('salePrice', v)}
              />
            </FormField>

            <div className="md:col-span-2">
              <div className="overflow-hidden rounded-xl border border-border bg-muted/30">
                <div className="flex items-center justify-between border-b border-border/70 px-4 py-2">
                  <span className="text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                    Resumen de costos
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Por {unitLabel}:{' '}
                    <span className="font-semibold tabular-nums text-foreground">
                      {cost.perUnit != null ? fmtCOP(cost.perUnit) : '-'}
                    </span>
                  </span>
                </div>
                <div className="grid grid-cols-1 divide-y divide-border/70 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                  {[
                    { label: 'Insumos', value: fmtCOP(cost.supplies), strong: false },
                    { label: 'Costo extra', value: fmtCOP(cost.extra), strong: false },
                    { label: 'Costo total', value: fmtCOP(cost.total), strong: true },
                  ].map(({ label, value, strong }) => (
                    <div
                      key={label}
                      className="flex items-baseline justify-between gap-2 px-4 py-3 sm:flex-col sm:gap-0.5"
                    >
                      <span className="text-xs text-muted-foreground">{label}</span>
                      <span
                        className={cn(
                          'tabular-nums text-foreground',
                          strong ? 'text-base font-bold' : 'text-sm font-semibold',
                        )}
                      >
                        {value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        ),
        responsable: (
          <FormField
            id="lote-responsable"
            label="Responsable"
            required={isAdmin}
            disabledTip={
              isAdmin ? undefined : 'Solo un administrador puede asignar o cambiar el responsable.'
            }
          >
            {isAdmin ? (
              <CustomSelect
                value={d.responsable}
                onChange={(v) => set('responsable', v)}
                placeholder="Seleccionar responsable"
                options={teamUsers
                  .filter((u) => u.position.toLowerCase() !== 'veterinario')
                  .map((u) => ({
                    label: u.position ? `${u.nombre} - ${u.position}` : u.nombre,
                    value: u._uuid,
                  }))}
              />
            ) : (
              <Input
                id="lote-responsable"
                className={INPUT}
                value={teamUsers.find((u) => u._uuid === d.responsable)?.nombre ?? 'Tú'}
                disabled
                readOnly
              />
            )}
          </FormField>
        ),
        horas: (
          <FormField id="lote-horas" label="Horas de trabajo" required error={horasError}>
            <NumberInput
              id="lote-horas"
              className={INPUT}
              invalid={!!horasError}
              placeholder="0"
              value={d.horas}
              onValueChange={(v) => set('horas', v)}
            />
          </FormField>
        ),
        created_at: (
          <CreatedAtField id="lote-created-at" className={INPUT} createdAt={initial?.createdAt} />
        ),
        notas: (
          <div className="md:col-span-2">
            <NotesField
              id="lote-notas"
              value={d.notas}
              onChange={(v) => set('notas', v)}
              placeholder="Observaciones del lote"
            />
          </div>
        ),
      })}
      {originError && d.rama === 'agricola' && !d.crop && (
        <span className="sr-only" role="status">
          {originError}
        </span>
      )}
    </FormModal>
  )
}
