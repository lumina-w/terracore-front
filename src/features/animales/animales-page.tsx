import { useState, useMemo, useEffect, useRef } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { isNextDoseAlert } from '@/features/salud-animal/doseStatus'
import { fromBackend as vaccineFromBackend } from '@/features/salud-animal/saludService'
import type { BackendVaccineRecord, VacunaRecord } from '@/features/salud-animal/types'
import { useInitialSearch } from '@/hooks/useInitialSearch'
import { ListPanel, ListPanelHeader } from '@/components/shared/ListPanel'
import { DeleteConfirmCard } from '@/components/molecules/delete-confirm-modal'
import { TableSkeleton } from '@/components/ui/skeleton'
import { lockedRowProps, LOCKED_ROW_CLASS } from '@/lib/facilityLock'
import { useFacilityLock, useLockedModalSetter } from '@/hooks/useFacilityLock'
import { FormGrid, FormGridWide } from '@/components/molecules/form-grid'
import {
  FormFacility,
  FormField,
  FormModal,
  IdField,
  NotesField,
  NotesInput,
} from '@/components/molecules/form-modal'
import { CreatedAtField } from '@/components/molecules/created-at-field'
import { facilityFieldState } from '@/lib/facilityField'
import { orderByFieldKeys, orderFormFields } from '@/lib/fieldOrder'
import { type AnimalFieldKey } from '@/features/animales/importSpecs'
import { animalesToCsv as toCSV } from '@/features/animales/animalesExport'
import { fmtCOP } from '@/features/animales/format'
import { AnimalesImportModal } from '@/features/animales/animalesImport'
import { isMissing } from '@/lib/requiredFields'
import type { ColFilterVal, RangeFilter } from '@/components/shared/SortableTh'
import {
  ActionsCell,
  ColumnCells,
  ColumnHeads,
  CreatedAtCell,
  DataHead,
  DataRow,
  DataTable,
  DateCell,
  IdCell,
  MoneyCell,
  NameCell,
  NoteCell,
  QtyCell,
  RowActions,
  SelectAllTh,
  SelectCell,
  TD,
} from '@/components/shared/DataTable'
import {
  col,
  notesCol,
  plainCol,
  type ColumnDef,
  type HeadControls,
} from '@/components/shared/useTableControls'
import { useSearchParams } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { Pagination } from '@/components/shared/Pagination'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { Button } from '@/components/ui/button'
import { CancelButton, DeleteButton, ExitButton, SaveButton } from '@/components/ui/action-buttons'
import { Input } from '@/components/ui/input'
import { NumberInput } from '@/components/ui/number-input'
import { Chip, ChipGroup } from '@/components/ui/chip'
import { Segmented, Segment } from '@/components/molecules/segmented'
import { HistoryNotice } from '@/components/shared/HistoryNotice'
import { LocationField } from '@/components/shared/LocationField'
import { CustomSelect, DatePickerInput, INPUT_MOBILE } from '@/components/shared/form-fields'
import { MultiSelect } from '@/components/shared/MultiSelect'
import { AVIAN_SPECIES, PURPOSES_BY_TYPE, PURPOSE_LABEL } from '@/features/produccion/catalog'
import { AnimalTypeIcon } from '@/components/ui/animal-type-icon'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Icon } from '@/components/ui/icon'
import { PageHeader } from '@/components/molecules/page-header'
import { ModuleActions } from '@/components/molecules/module-actions'
import { useTabActions } from '@/hooks/useTabActions'
import { MobileListFilters } from '@/components/molecules/mobile-list-filters'
import { SearchField } from '@/components/molecules/search-field'
import { EmptyState } from '@/components/molecules/empty-state'
import { ModalOverlay, ModalShell } from '@/components/molecules/modal-shell'
import { HealthBadge } from '@/components/animals/HealthBadge'
import { ExitReasonBadge } from '@/components/animals/ExitReasonBadge'
import { cn } from '@/lib/utils'
import { todayInBogota } from '@/lib/dates'
import { ApiError } from '@/lib/apiError'
import {
  EXIT_REASON_LABEL,
  isExited,
  type Animal,
  type ExitReason,
} from '@/features/animales/types'
import type { ExitInput } from '@/features/animales/animalesService'
import {
  TYPE_MAP_INV,
  importAnimales,
  patchAnimalNote,
  fromBackend,
} from '@/features/animales/animalesService'
import { fetchAllPages } from '@/services/auth'
import type { BackendAnimal } from '@/features/animales/types'
import { ANIMAL_SEXOS, animalAge } from '@/features/animales/types'
import { logCsvActivity } from '@/services/csvActivity'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'
import { useLostInvestment } from '@/lib/animalLoss'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import { ExportConfirmModal } from '@/components/ExportConfirmModal'
import { useAnimales } from '@/hooks/useAnimales'
import { useTakenCodes } from '@/hooks/useTakenCodes'
import { useRole } from '@/hooks/useRole'
import { useLeaveTo } from '@/hooks/useReturnTo'
import { EXPORT_ROLE_BLOCKED_MSG } from '@/lib/plan'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { LockedLine } from '@/components/shared/LockedFeature'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { AnimalDetailModal } from '@/components/animals/AnimalDetailModal'
import { AnimalsSummaryCards } from '@/components/animals/AnimalsSummaryCards'
import { useActiveFacility } from '@/context/facility-context'
import { useStampImportFacility } from '@/hooks/useWriteFacility'
import { useImportLocations } from '@/hooks/useImportLocations'
import { withFacility } from '@/features/facilities/facilitiesService'
import type { Facility } from '@/features/facilities/types'
import { useToast } from '@/hooks/useToast'
import { useCsvImport } from '@/hooks/useCsvImport'
import { useModalHistory } from '@/hooks/useModalHistory'

type ModalState =
  | { kind: 'new' }
  | { kind: 'edit'; row: Animal }
  | { kind: 'delete'; row: Animal }
  | { kind: 'import' }
  | { kind: 'detail'; row: Animal }
  | { kind: 'bulk-delete' }
  | { kind: 'exit'; row: Animal }
  | { kind: 'revert'; row: Animal }
  | { kind: 'birth'; row: Animal }

const TIPOS = ['Bovino', 'Porcino', 'Ovino', 'Caprino', 'Equino', 'Avícola', 'Otro']

const RAZAS_BY_TIPO: Record<string, string[]> = {
  Bovino: ['Holstein', 'Normando', 'Gyr', 'Brahman', 'Nelore', 'Cebú', 'Shorthorn'],
  Porcino: ['Landrace', 'Duroc', 'Pietrain', 'Yorkshire', 'Hampshire', 'Criollo Colombiano'],
  Ovino: [
    'Katahdin',
    'Santa Inés',
    'Dorper',
    'Pelibuey',
    'Charollais',
    'Corriedale',
    'Romney Marsh',
    'Merino Rambouillet',
    'Criolla',
  ],
  Caprino: ['Saanen', 'Alpina', 'Toggenburg', 'Anglonubiana', 'Boer', 'Angora'],
  Equino: [
    'Paso Fino Colombiano',
    'Trocha Pura',
    'Trocha-Galope',
    'Trote-Galope',
    'Criollo Llanero Araucano',
    'Pura Sangre',
  ],
  Avícola: [
    'Leghorn',
    'Babcock Brown',
    'Lohmann Brown',
    'Dekalb Warren',
    'Hisex Brown',
    'Rhode Island Red',
    'Sussex',
    'Plymouth Rock',
    'Ross',
    'Hubbard',
    'Cornish',
  ],
  Otro: [],
}

const TIPO_PREFIX: Record<string, string> = {
  Bovino: 'BOV',
  Porcino: 'POR',
  Ovino: 'OVI',
  Caprino: 'CAP',
  Equino: 'EQU',
  Avícola: 'AVI',
  Otro: 'OTR',
}

function nextAnimalId(tipo: string, existing: Pick<Animal, 'id'>[]): string {
  const prefix = TIPO_PREFIX[tipo] ?? tipo.slice(0, 3).toUpperCase()
  const re = new RegExp(`^${prefix}-(\\d+)$`)
  const max = existing.reduce((m, a) => {
    const match = a.id.match(re)
    return match ? Math.max(m, parseInt(match[1], 10)) : m
  }, 0)
  return `${prefix}-${String(max + 1).padStart(3, '0')}`
}

const SALUDES: Animal['salud'][] = [
  'Saludable',
  'En tratamiento',
  'Enfermo',
  'Cuarentena',
  'Fallecido',
]
// What a living animal can be: a death is registered with Dar de baja → Muerte
// (which sets Fallecido), so the form and the import never offer it.
const SALUDES_VIVO = SALUDES.filter((x) => x !== 'Fallecido')

// ── Server-side query builder ─────────────────────────────────────────────
const TIPO_TO_API: Record<string, string> = {
  Bovino: 'bovino',
  Porcino: 'porcino',
  Ovino: 'ovino',
  Caprino: 'caprino',
  Equino: 'equino',
  Avícola: 'avicola',
  Otro: 'otro',
}
const SALUD_TO_API: Record<string, string> = {
  Saludable: 'sano',
  Enfermo: 'enfermo',
  'En tratamiento': 'en_tratamiento',
  Cuarentena: 'cuarentena',
  Fallecido: 'fallecido',
}
const PURPOSE_TO_API: Record<string, string> = Object.fromEntries(
  Object.entries(PURPOSE_LABEL).map(([value, label]) => [label, value]),
)
const SORT_FIELD_MAP: Record<string, string> = {
  id: 'code',
  nombre: 'name',
  nombre_id: 'name',
  tipo: 'type',
  raza: 'breed',
  sexo: 'sex',
  nacimiento: 'birth_date',
  peso: 'weight_kg',
  purchase_price: 'purchase_price',
  salud: 'health_status',
  ubicacion: 'location',
  especie: 'species',
  madre: 'mother__name',
  acquired_at: 'acquired_at',
  exit_reason: 'exit_reason',
  exited_at: 'exited_at',
  sale_value: 'sale_value',
  health_before_exit: 'health_before_exit',
  created_at: 'created_at',
  // Older first is the lowest birth date: the age sorts the other way round.
  edad: 'birth_date',
}

function buildQueryString(
  search: string,
  colFilters: Record<string, ColFilterVal>,
  sortKey: string | null,
  sortDir: 'asc' | 'desc',
  newMonthFilter: boolean,
  showExited = false,
  facilityIdByName: Map<string, string> = new Map(),
): string {
  const p = new URLSearchParams()
  p.set('page_size', '500')
  // The list is the active herd unless "Dados de baja" is on.
  p.set('exited', showExited ? 'true' : 'false')

  const searchTerms: string[] = []
  if (search.trim()) searchTerms.push(search.trim())
  if (typeof colFilters.id === 'string' && colFilters.id) searchTerms.push(colFilters.id)
  if (typeof colFilters.nombre === 'string' && colFilters.nombre)
    searchTerms.push(colFilters.nombre)
  if (searchTerms.length > 0) p.set('search', searchTerms.join(' '))

  const multiMap: [string, string, Record<string, string>][] = [
    ['tipo', 'type', TIPO_TO_API],
    ['salud', 'health_status', SALUD_TO_API],
    ['health_before_exit', 'health_before_exit', SALUD_TO_API],
    ['ubicacion', 'location', {}],
    ['raza', 'breed', {}],
    ['sexo', 'sex', { Macho: 'macho', Hembra: 'hembra' }],
    ['especie', 'species', {}],
    ['finalidad', 'purpose', PURPOSE_TO_API],
  ]
  for (const [col, apiParam, valMap] of multiMap) {
    const val = colFilters[col]
    if (Array.isArray(val) && val.length > 0) val.forEach((v) => p.append(apiParam, valMap[v] ?? v))
  }

  const sedes = colFilters.sede
  if (Array.isArray(sedes))
    for (const name of sedes) p.append('facility_in', facilityIdByName.get(name) ?? name)

  const peso = colFilters.peso as RangeFilter | undefined
  if (peso?.min) p.set('weight_min', peso.min)
  if (peso?.max) p.set('weight_max', peso.max)

  const price = colFilters.purchase_price as RangeFilter | undefined
  if (price?.min) p.set('purchase_price_min', price.min)
  if (price?.max) p.set('purchase_price_max', price.max)

  if (typeof colFilters.madre === 'string' && colFilters.madre.trim())
    p.set('mother', colFilters.madre.trim())
  else if (Array.isArray(colFilters.madre)) for (const m of colFilters.madre) p.append('mother', m)

  const range = (key: string, min: string, max: string) => {
    const r = colFilters[key] as RangeFilter | undefined
    if (r?.min) p.set(min, r.min)
    if (r?.max) p.set(max, r.max)
  }
  range('acquired_at', 'acquired_at_min', 'acquired_at_max')
  range('exited_at', 'exited_at_min', 'exited_at_max')
  range('created_at', 'created_at_min', 'created_at_max')
  range('sale_value', 'sale_value_min', 'sale_value_max')
  const reasons = colFilters.exit_reason
  if (Array.isArray(reasons))
    for (const label of reasons)
      p.append(
        'exit_reason',
        Object.entries(EXIT_REASON_LABEL).find(([, l]) => l === label)?.[0] ?? label,
      )

  // Edad in years becomes a birth date range: older than `min` is born before.
  const edad = colFilters.edad as RangeFilter | undefined
  const yearsAgo = (years: string) => {
    const d = new Date(todayInBogota() + 'T12:00:00')
    d.setDate(d.getDate() - Math.round(Number(years) * 365.25))
    return d.toISOString().slice(0, 10)
  }
  if (edad?.min) p.set('birth_date_max', yearsAgo(edad.min))
  if (edad?.max) p.set('birth_date_min', yearsAgo(edad.max))

  const nac = colFilters.nacimiento as RangeFilter | undefined
  if (nac?.min) p.set('birth_date_min', nac.min)
  if (nac?.max) p.set('birth_date_max', nac.max)

  if (newMonthFilter) {
    const today = todayInBogota()
    const [year, month] = today.split('-')
    p.set('created_month', `${year}-${month}`)
  }

  if (sortKey) {
    const field = SORT_FIELD_MAP[sortKey]
    const desc = sortKey === 'edad' ? sortDir === 'asc' : sortDir === 'desc'
    if (field) p.set('ordering', desc ? `-${field}` : field)
  }

  return p.toString()
}

// ── Helpers ────────────────────────────────────────────────────────────────
function fmtDate(iso: string) {
  if (!iso) return '-'
  const [y, m, d] = iso.split('-')
  return y && m && d ? `${d}/${m}/${y}` : '-'
}

function triggerDownload(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), {
    href: url,
    download: filename,
  })
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ── AnimalForm ─────────────────────────────────────────────────────────────
type AnimalDraft = {
  id: string
  nombre: string
  tipo: string
  raza: string
  sexo: string
  nacimiento: string
  peso: string
  salud: string
  ubicacion: string
  purchase_price: string
  acquired_at: string
  note: string
  facility: string
  especie: string
  finalidades: string[]
  madre: string
  exit_reason: string
  exited_at: string
  sale_value: string
  exit_note: string
  health_before_exit: string
}

interface AnimalFormProps {
  title: string
  sub: string
  initial?: Animal
  existingAnimals?: Pick<Animal, 'id'>[]
  onCancel: () => void
  onSave: (a: Animal) => void
  ubicaciones?: string[]
  razas?: string[]
  facilities?: (Pick<Facility, 'id' | 'name'> & Partial<Pick<Facility, 'is_active'>>)[]
  /** Females of the herd that can be a mother. */
  mothers?: Pick<Animal, '_uuid' | 'id' | 'nombre' | 'tipo' | 'nacimiento' | 'facility'>[]
  /** "Registrar nacimiento": a new animal born to this one. */
  bornTo?: Animal
  /** Only admins can edit immutable identity/origin/financial fields after creation. */
  isAdmin?: boolean
}

const ANIMAL_FORM_ORDER: readonly AnimalFieldKey[] = [
  'id',
  'nombre',
  'tipo',
  'raza',
  'especie',
  'sexo',
  'finalidad',
  'peso',
  'nacimiento',
  'sede',
  'ubicacion',
  'purchase_price',
  'acquired_at',
  'salud',
  'madre',
  'exit_reason',
  'exited_at',
  'sale_value',
  'health_before_exit',
  'exit_note',
  'notas',
  'created_at',
]

function AnimalForm({
  title,
  sub,
  initial,
  existingAnimals = [],
  onCancel,
  onSave,
  razas: _razas = [],
  facilities = [],
  mothers = [],
  bornTo,
  isAdmin = false,
}: AnimalFormProps) {
  const facilityState = facilityFieldState(facilities, initial?.facility, !!initial)
  const [d, setD] = useState<AnimalDraft>(() =>
    initial
      ? {
          ...initial,
          sexo: initial.sexo ?? '',
          peso: String(initial.peso),
          purchase_price: String(initial.purchase_price ?? ''),
          acquired_at: initial.acquired_at ?? '',
          note: initial.note ?? '',
          facility: initial.facility ?? '',
          especie: initial.especie ?? '',
          finalidades: initial.finalidades ?? [],
          madre: initial.madre ?? '',
          exit_reason: initial.exit_reason ?? '',
          exited_at: initial.exited_at ?? '',
          sale_value: initial.sale_value != null ? String(initial.sale_value) : '',
          exit_note: initial.exit_note ?? '',
          health_before_exit: initial.health_before_exit ?? '',
        }
      : bornTo
        ? {
            // A birth: the calf takes the mother's type, breed, species and place,
            // and joins the herd the day it is born, at no purchase cost.
            id: nextAnimalId(bornTo.tipo, existingAnimals),
            nombre: '',
            tipo: bornTo.tipo,
            raza: bornTo.raza,
            sexo: '',
            nacimiento: todayInBogota(),
            peso: '',
            salud: 'Saludable',
            ubicacion: bornTo.ubicacion,
            purchase_price: '0',
            acquired_at: todayInBogota(),
            note: '',
            facility: bornTo.facility ?? facilityState.defaultId,
            especie: bornTo.especie ?? '',
            finalidades: [],
            madre: bornTo._uuid,
            exit_reason: '',
            exited_at: '',
            sale_value: '',
            exit_note: '',
            health_before_exit: '',
          }
        : {
            id: nextAnimalId('Porcino', existingAnimals),
            nombre: '',
            tipo: 'Porcino',
            raza: '',
            sexo: '',
            nacimiento: '',
            peso: '',
            salud: 'Saludable',
            ubicacion: '',
            purchase_price: '',
            acquired_at: '',
            note: '',
            facility: facilityState.defaultId,
            especie: '',
            finalidades: [],
            madre: '',
            exit_reason: '',
            exited_at: '',
            sale_value: '',
            exit_note: '',
            health_before_exit: '',
          },
  )
  const initialRef = useRef(d)
  const set = (k: Exclude<keyof AnimalDraft, 'finalidades'>, v: string) =>
    setD((prev) => ({ ...prev, [k]: v }))
  const backendType = TYPE_MAP_INV[d.tipo as Animal['tipo']] ?? 'otro'
  const purposeOptions = PURPOSES_BY_TYPE[backendType] ?? []
  const motherOptions = mothers.filter(
    (m) =>
      m._uuid !== initial?._uuid &&
      m.tipo === d.tipo &&
      (!d.nacimiento || !m.nacimiento || m.nacimiento < d.nacimiento),
  )

  const setTipo = (tipo: string) =>
    setD((prev) => ({
      ...prev,
      tipo,
      id: initial && tipo === initial.tipo ? initial.id : nextAnimalId(tipo, existingAnimals),
      raza: RAZAS_BY_TIPO[tipo]?.includes(prev.raza) ? prev.raza : '',
      especie: tipo === 'Avícola' ? prev.especie : '',
      finalidades: [],
      madre: '',
    }))

  const showExitFields = Boolean(initial && isExited(initial))
  const lockedForOperator = Boolean(initial && !isAdmin)
  const operatorLockTip =
    'Solo un administrador puede modificar este dato después de registrar el animal.'
  const lockTipo = lockedForOperator || Boolean(bornTo)
  const lockEspecie = lockedForOperator && Boolean(initial?.especie)
  const lockRaza = lockedForOperator && Boolean(initial?.raza)
  const lockSexo = lockedForOperator && Boolean(initial?.sexo)
  const lockNacimiento = lockedForOperator && Boolean(initial?.nacimiento)
  const lockMadre = lockedForOperator && Boolean(initial?.madre)
  const lockPurchasePrice = lockedForOperator && initial?.purchase_price != null
  const lockAcquiredAt = lockedForOperator && Boolean(initial?.acquired_at)
  const isDirty = JSON.stringify(d) !== JSON.stringify(initialRef.current)
  const sameInitialType = Boolean(initial && d.tipo === initial.tipo)
  const requiredFilled = !!(
    d.id.trim() &&
    d.nombre.trim() &&
    d.tipo &&
    d.raza.trim() &&
    // Required on create; an old animal saved without it stays editable.
    !isMissing(d.sexo, initialRef.current.sexo, !!initial) &&
    // Required on create (and when changing type); an old animal saved without it stays editable.
    !isMissing(d.finalidades, initialRef.current.finalidades, sameInitialType) &&
    d.nacimiento &&
    d.peso !== '' &&
    d.salud &&
    d.ubicacion &&
    (d.tipo !== 'Avícola' || d.especie || (sameInitialType && !initialRef.current.especie)) &&
    d.purchase_price !== '' &&
    // Required on create; an old animal saved without it stays editable.
    !isMissing(d.acquired_at, initialRef.current.acquired_at, !!initial) &&
    (!showExitFields ||
      !d.exit_reason ||
      (!!d.exited_at &&
        d.sale_value !== '' &&
        (d.exit_reason === 'venta' || Number(d.sale_value) === 0) &&
        !!d.exit_note.trim()))
  )
  const acquiredError =
    d.acquired_at && d.acquired_at > todayInBogota()
      ? 'La fecha de adquisición no puede ser futura.'
      : d.acquired_at && d.nacimiento && d.acquired_at < d.nacimiento
        ? 'No puede ser anterior a la fecha de nacimiento.'
        : null
  const exitedError =
    d.exit_reason && d.exited_at && d.exited_at > todayInBogota()
      ? 'La fecha de salida no puede ser futura.'
      : d.exit_reason && d.exited_at && d.acquired_at && d.exited_at < d.acquired_at
        ? 'No puede ser anterior a la fecha de adquisición.'
        : null
  const valid = requiredFilled && !acquiredError && !exitedError && (initial ? isDirty : true)

  return (
    <FormModal
      icon={initial ? 'pencil' : 'beef'}
      title={title}
      subtitle={sub}
      onClose={onCancel}
      footer={
        <>
          <CancelButton onClick={onCancel} />
          <SaveButton
            disabled={!valid}
            onClick={() =>
              valid &&
              onSave({
                _uuid: initial?._uuid ?? '',
                ...d,
                tipo: d.tipo as Animal['tipo'],
                sexo: d.sexo as Animal['sexo'],
                peso: Number(d.peso) || 0,
                salud: d.salud as Animal['salud'],
                purchase_price: d.purchase_price === '' ? null : Number(d.purchase_price),
                acquired_at: d.acquired_at || null,
                facility: d.facility || null,
                especie: d.especie.trim(),
                finalidades: d.finalidades,
                madre: d.madre || null,
                exit_reason: (d.exit_reason || null) as ExitReason | null,
                exited_at: d.exit_reason ? d.exited_at || null : null,
                sale_value: d.exit_reason
                  ? d.sale_value === ''
                    ? null
                    : Number(d.sale_value)
                  : null,
                exit_note: d.exit_reason ? d.exit_note.trim() : '',
                health_before_exit: d.health_before_exit,
              })
            }
          />
        </>
      }
    >
      {orderFormFields<AnimalFieldKey>(ANIMAL_FORM_ORDER, {
        id: (
          <IdField
            id="animal-id"
            className={INPUT_MOBILE}
            value={d.id}
            disabledTip="Se calcula automáticamente con el prefijo del tipo de animal y el siguiente consecutivo disponible (ej. BOV-001)."
          />
        ),
        nombre: (
          <FormField id="animal-nombre" label="Nombre" required>
            <Input
              id="animal-nombre"
              className={INPUT_MOBILE}
              placeholder="Ej. Gordo"
              value={d.nombre}
              onChange={(e) => set('nombre', e.target.value)}
            />
          </FormField>
        ),
        tipo: (
          <FormField
            id="animal-tipo"
            label="Tipo"
            required
            disabledTip={
              bornTo
                ? 'La cría es del mismo tipo que su madre.'
                : lockedForOperator
                  ? operatorLockTip
                  : undefined
            }
          >
            {/* A calf takes its mother's type. On edit, only admins can change the
                type, which recalculates the ID prefix and resets type-specific fields. */}
            <CustomSelect
              id="animal-tipo"
              value={d.tipo}
              options={TIPOS}
              onChange={setTipo}
              disabled={lockTipo}
              placeholder="Seleccionar tipo…"
            />
          </FormField>
        ),
        especie:
          d.tipo === 'Avícola' ? (
            <FormGridWide>
              <FormField
                id="animal-especie"
                label="Especie"
                required
                disabledTip={lockEspecie ? operatorLockTip : undefined}
              >
                <CustomSelect
                  id="animal-especie"
                  value={d.especie}
                  options={[...AVIAN_SPECIES]}
                  onChange={(v) => set('especie', v)}
                  disabled={lockEspecie}
                  placeholder="Seleccionar especie…"
                />
              </FormField>
            </FormGridWide>
          ) : undefined,
        raza: (
          <FormField
            id="animal-raza"
            label="Raza"
            required
            disabledTip={lockRaza ? operatorLockTip : undefined}
          >
            {(RAZAS_BY_TIPO[d.tipo] ?? []).length === 0 ? (
              // "Otro" has no list to pick from: the breed (or cross) is typed.
              <Input
                id="animal-raza"
                className={INPUT_MOBILE}
                placeholder="Ej. Cruce criollo"
                maxLength={100}
                value={d.raza}
                onChange={(e) => set('raza', e.target.value)}
                disabled={lockRaza}
              />
            ) : (
              <CustomSelect
                id="animal-raza"
                value={d.raza}
                options={RAZAS_BY_TIPO[d.tipo] ?? []}
                onChange={(v) => set('raza', v)}
                disabled={lockRaza}
                placeholder="Seleccionar raza…"
              />
            )}
          </FormField>
        ),
        sexo: (
          <FormField
            id="animal-sexo"
            label="Sexo"
            required
            disabledTip={lockSexo ? operatorLockTip : undefined}
          >
            <CustomSelect
              id="animal-sexo"
              value={d.sexo}
              options={[...ANIMAL_SEXOS]}
              onChange={(v) => set('sexo', v)}
              disabled={lockSexo}
              placeholder="Seleccionar sexo…"
            />
          </FormField>
        ),
        finalidad: (
          <FormField
            id="animal-finalidad"
            label="Finalidad productiva"
            required
            hint="Decide en qué lotes de producción puede aparecer. Puedes marcar varias."
          >
            <MultiSelect
              id="animal-finalidad"
              values={d.finalidades}
              options={purposeOptions.map((p) => ({ value: p, label: PURPOSE_LABEL[p] }))}
              onChange={(finalidades) => setD((prev) => ({ ...prev, finalidades }))}
            />
          </FormField>
        ),
        peso: (
          <FormField id="animal-peso" label="Peso" required>
            <NumberInput
              id="animal-peso"
              className={INPUT_MOBILE}
              placeholder="120"
              suffix="kg"
              value={d.peso}
              onValueChange={(v) => set('peso', v)}
            />
          </FormField>
        ),
        ubicacion: (
          <LocationField
            id="animal-ubicacion"
            facility={d.facility || null}
            value={d.ubicacion}
            onChange={(v) => set('ubicacion', v)}
            required
          />
        ),
        sede: (
          <FormFacility
            id="animal-sede"
            facilities={facilities}
            state={facilityState}
            hadFacility={!!initial?.facility}
            value={d.facility}
            onChange={(v) => set('facility', v)}
          />
        ),
        salud: (
          <FormField
            id="animal-salud"
            label="Salud"
            required
            // A record from before the rule: it stays until someone gives it de baja.
            hint={
              d.salud === 'Fallecido'
                ? 'Figura como fallecido. Si murió, usa Dar de baja → Muerte.'
                : undefined
            }
          >
            <CustomSelect
              id="animal-salud"
              value={d.salud}
              options={SALUDES_VIVO}
              onChange={(v) => set('salud', v)}
            />
          </FormField>
        ),
        nacimiento: (
          <FormField
            id="animal-nacimiento"
            label="Fecha de nacimiento"
            required
            disabledTip={lockNacimiento ? operatorLockTip : undefined}
          >
            <DatePickerInput
              id="animal-nacimiento"
              value={d.nacimiento}
              onChange={(v) => set('nacimiento', v)}
              max={todayInBogota()}
              disabled={lockNacimiento}
            />
          </FormField>
        ),
        madre: (
          <FormField
            id="animal-madre"
            label="Madre"
            hint={
              bornTo
                ? 'Registro de nacimiento.'
                : motherOptions.length === 0
                  ? d.nacimiento
                    ? `No hay hembras ${d.tipo} registradas con fecha de nacimiento anterior.`
                    : `No hay hembras ${d.tipo} registradas todavía.`
                  : 'Solo si nació en la finca.'
            }
            disabledTip={lockMadre ? operatorLockTip : undefined}
          >
            <CustomSelect
              id="animal-madre"
              value={d.madre}
              options={[
                { value: '', label: 'Sin madre registrada' },
                ...motherOptions.map((m) => ({
                  value: m._uuid,
                  label: `${m.id} · ${m.nombre}`,
                })),
              ]}
              onChange={(v) => set('madre', v)}
              disabled={lockMadre}
              searchable={motherOptions.length > 0}
              searchPlaceholder="Buscar por nombre o ID…"
              placeholder="Sin madre registrada"
            />
          </FormField>
        ),
        purchase_price: (
          <FormField
            id="animal-precio"
            label="Precio de adquisición (COP)"
            required
            disabledTip={lockPurchasePrice ? operatorLockTip : undefined}
          >
            <NumberInput
              id="animal-precio"
              className={INPUT_MOBILE}
              prefix="$"
              placeholder="Ej. 2.500.000"
              value={d.purchase_price}
              onValueChange={(v) => set('purchase_price', v)}
              disabled={lockPurchasePrice}
            />
          </FormField>
        ),
        acquired_at: (
          <FormField
            id="animal-adquisicion"
            label="Fecha de adquisición"
            required
            error={acquiredError}
            disabledTip={lockAcquiredAt ? operatorLockTip : undefined}
          >
            <DatePickerInput
              id="animal-adquisicion"
              value={d.acquired_at}
              onChange={(v) => set('acquired_at', v)}
              max={todayInBogota()}
              min={d.nacimiento || undefined}
              disabled={lockAcquiredAt}
            />
          </FormField>
        ),
        exit_reason: showExitFields ? (
          <FormField id="animal-exit-reason" label="Motivo de baja">
            <CustomSelect
              id="animal-exit-reason"
              value={d.exit_reason ? EXIT_REASON_LABEL[d.exit_reason as ExitReason] : ''}
              options={['Sin baja', ...Object.values(EXIT_REASON_LABEL)]}
              onChange={(label) => {
                const reason =
                  (Object.entries(EXIT_REASON_LABEL).find(([, l]) => l === label)?.[0] as
                    ExitReason | undefined) ?? ''
                setD((prev) => ({
                  ...prev,
                  exit_reason: reason,
                  exited_at: reason ? prev.exited_at || todayInBogota() : '',
                  sale_value: reason ? (reason === 'venta' ? prev.sale_value : '0') : '',
                  exit_note: reason ? prev.exit_note : '',
                  health_before_exit: reason ? prev.health_before_exit : '',
                }))
              }}
              placeholder="Sin baja"
            />
          </FormField>
        ) : undefined,
        exited_at: showExitFields ? (
          <FormField
            id="animal-exited-at"
            label="Fecha de baja"
            required={!!d.exit_reason}
            error={exitedError}
            disabledTip={!d.exit_reason ? 'Se habilita al elegir un motivo de baja.' : undefined}
          >
            <DatePickerInput
              id="animal-exited-at"
              value={d.exited_at}
              onChange={(v) => set('exited_at', v)}
              max={todayInBogota()}
              min={d.acquired_at || d.nacimiento || undefined}
              disabled={!d.exit_reason}
            />
          </FormField>
        ) : undefined,
        sale_value: showExitFields ? (
          <FormField
            id="animal-sale-value"
            label="Valor de venta (COP)"
            required={!!d.exit_reason}
            disabledTip={
              !d.exit_reason
                ? 'Se habilita al elegir un motivo de baja.'
                : d.exit_reason !== 'venta'
                  ? 'Solo se habilita cuando el motivo de baja es Venta; en otros motivos es 0.'
                  : undefined
            }
          >
            <NumberInput
              id="animal-sale-value"
              className={INPUT_MOBILE}
              prefix="$"
              placeholder="0"
              value={d.sale_value}
              onValueChange={(v) => set('sale_value', v)}
              disabled={!d.exit_reason || d.exit_reason !== 'venta'}
            />
          </FormField>
        ) : undefined,
        exit_note: showExitFields ? (
          <FormGridWide>
            <FormField
              id="animal-exit-note"
              label="Nota de baja"
              required={!!d.exit_reason}
              disabledTip={!d.exit_reason ? 'Se habilita al elegir un motivo de baja.' : undefined}
            >
              <Input
                id="animal-exit-note"
                className={INPUT_MOBILE}
                placeholder="Motivo o detalle de la baja…"
                maxLength={500}
                value={d.exit_note}
                onChange={(e) => set('exit_note', e.target.value)}
                disabled={!d.exit_reason}
              />
            </FormField>
          </FormGridWide>
        ) : undefined,
        health_before_exit: showExitFields ? (
          <FormField
            id="animal-health-before-exit"
            label="Salud previa"
            disabledTip={!d.exit_reason ? 'Se habilita al elegir un motivo de baja.' : undefined}
          >
            <CustomSelect
              id="animal-health-before-exit"
              value={d.health_before_exit}
              options={['Sin registro', ...SALUDES]}
              onChange={(v) => set('health_before_exit', v === 'Sin registro' ? '' : v)}
              disabled={!d.exit_reason}
              placeholder="Sin registro"
            />
          </FormField>
        ) : undefined,
        notas: (
          <NotesField
            id="animal-nota"
            placeholder="Observaciones sobre este animal…"
            value={d.note}
            onChange={(v) => set('note', v)}
          />
        ),
        created_at: (
          <CreatedAtField
            id="animal-created-at"
            className={INPUT_MOBILE}
            createdAt={initial?.created_at}
          />
        ),
      })}
    </FormModal>
  )
}

// ── AnimalCard: mobile view ───────────────────────────────────────────────
// ── ExitAnimalModal ────────────────────────────────────────────────────────
const EXIT_REASONS: ExitReason[] = ['venta', 'muerte', 'beneficio', 'otro']

/**
 * The result of an exit, whatever the reason: the sale value (0 unless it is a
 * sale) minus what was put into the animal (purchase price plus health costs).
 */
function ExitResult({
  animal,
  saleValue,
  className,
}: {
  animal: Animal
  saleValue: number
  className?: string
}) {
  const { purchase, health, total } = useLostInvestment(animal._uuid, animal.purchase_price)
  // The result is Rentabilidad, which Semilla does not include: it sees the parts only.
  const { profitability } = useModuleAccess()
  // Venta + / compra − / sanidad −: the list under the result shows the same sum.
  const result = saleValue - total
  const gain = result > 0
  if (!profitability) {
    return (
      <div className={cn('flex flex-col gap-2 rounded-xl bg-muted px-3.5 py-3 text-sm', className)}>
        <ul className="m-0 flex list-disc flex-col gap-0.5 pl-4 text-xs tabular-nums">
          <li>Venta: + {fmtCOP(saleValue)}</li>
          <li>Compra: − {fmtCOP(purchase)}</li>
          <li>Sanidad: − {fmtCOP(health)}</li>
        </ul>
        <LockedLine text="Con Profesional ves la ganancia o pérdida de cada animal." />
      </div>
    )
  }
  return (
    <div
      className={cn(
        // One row, two columns: the result on the left, how it adds up on the right.
        'grid grid-cols-2 items-center gap-3 rounded-xl px-3.5 py-3 text-sm',
        gain ? 'bg-success-100 text-success-foreground' : 'bg-destructive-100 text-destructive-900',
        className,
      )}
    >
      <span className="flex flex-col gap-0.5">
        <span className="text-xs">
          {gain ? 'Ganancia' : result === 0 ? 'Sin ganancia ni pérdida' : 'Pérdida'}
        </span>
        <span className="text-lg font-bold tabular-nums">{fmtCOP(Math.abs(result))}</span>
      </span>
      <ul className="m-0 flex list-disc flex-col gap-0.5 pl-4 text-xs tabular-nums">
        <li>Venta: + {fmtCOP(saleValue)}</li>
        <li>Compra: − {fmtCOP(purchase)}</li>
        <li>Sanidad: − {fmtCOP(health)}</li>
      </ul>
    </div>
  )
}

/**
 * "Dar de baja": the animal leaves the herd without being deleted, so its sale
 * stays in the P&L and its history stays. Reason, value and date travel together.
 */
function ExitAnimalModal({
  animal,
  onCancel,
  onConfirm,
}: {
  animal: Animal
  onCancel: () => void
  onConfirm: (exit: ExitInput) => Promise<void>
}) {
  const [reason, setReason] = useState<ExitReason>('venta')
  const [saleValue, setSaleValue] = useState('')
  const [exitedAt, setExitedAt] = useState(todayInBogota)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  // Not before the animal joined the herd (or was born, for an old record).
  const minDate = animal.acquired_at || animal.nacimiento || undefined
  const dateError = !exitedAt
    ? 'Elige la fecha de la baja.'
    : exitedAt > todayInBogota()
      ? 'La fecha de la baja no puede ser futura.'
      : minDate && exitedAt < minDate
        ? 'No puede ser anterior a la adquisición del animal.'
        : null
  const valueMissing = reason === 'venta' && saleValue === ''
  const noteMissing = reason === 'otro' && note.trim() === ''
  const valid = !dateError && !valueMissing && !noteMissing && !busy

  return (
    <ModalShell
      icon="log-out"
      tone="warning"
      size="sm"
      title={`Dar de baja a ${animal.nombre}`}
      subtitle="Sale del hato activo sin borrar su historial."
      onClose={onCancel}
      footer={
        <>
          <CancelButton onClick={onCancel} />
          <ExitButton
            disabled={!valid}
            onClick={async () => {
              setBusy(true)
              try {
                await onConfirm({
                  reason,
                  saleValue: reason === 'venta' ? Number(saleValue) || 0 : 0,
                  exitedAt,
                  note,
                })
              } finally {
                setBusy(false)
              }
            }}
          />
        </>
      }
    >
      <FormGrid>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="exit-reason" required className="mb-0">
            Motivo
          </Label>
          <CustomSelect
            id="exit-reason"
            value={EXIT_REASON_LABEL[reason]}
            options={EXIT_REASONS.map((x) => EXIT_REASON_LABEL[x])}
            onChange={(v) => {
              const next = EXIT_REASONS.find((x) => EXIT_REASON_LABEL[x] === v) ?? 'venta'
              setReason(next)
              if (next !== 'venta') setSaleValue('')
            }}
          />
        </div>
        {reason === 'venta' ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="exit-value" required className="mb-0">
              Valor de la venta (COP)
            </Label>
            <NumberInput
              id="exit-value"
              className={INPUT_MOBILE}
              prefix="$"
              placeholder="Ej. 3.000.000"
              value={saleValue}
              onValueChange={setSaleValue}
            />
            <span className="text-xs text-muted-foreground">
              Entra como ingreso del mes de la baja. Escribe 0 si no hubo pago.
            </span>
          </div>
        ) : null}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="exit-date" required className="mb-0">
            Fecha de la baja
          </Label>
          <DatePickerInput
            id="exit-date"
            value={exitedAt}
            onChange={setExitedAt}
            max={todayInBogota()}
            min={minDate}
          />
          {dateError && <span className="text-xs text-destructive">{dateError}</span>}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor="exit-note"
            required={reason === 'otro'}
            optional={reason !== 'otro'}
            className="mb-0"
          >
            Notas
          </Label>
          <NotesInput
            id="exit-note"
            rows={2}
            maxLength={500}
            placeholder={
              reason === 'otro'
                ? 'Por qué salió: se donó, se perdió en el monte…'
                : 'Detalles de la baja'
            }
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <span className="text-xs text-muted-foreground text-right">{note.length}/500</span>
        </div>
      </FormGrid>
      <ExitResult
        animal={animal}
        saleValue={reason === 'venta' ? Number(saleValue) || 0 : 0}
        className="mt-4"
      />
    </ModalShell>
  )
}

function AnimalCard({
  r,
  onEdit,
  onDelete,
  onDetail,
  onExit,
  onRevert,
  canWrite,
  canDelete,
}: {
  r: Animal
  onEdit: () => void
  onDelete: () => void
  onDetail: () => void
  onExit: () => void
  onRevert: () => void
  canWrite?: boolean
  canDelete?: boolean
}) {
  const hasActions = canWrite || canDelete
  return (
    <div className="bg-white border border-border rounded-xl overflow-hidden">
      <button
        type="button"
        onClick={onDetail}
        className="w-full flex items-center gap-3 p-3 text-left cursor-pointer hover:bg-background transition-colors duration-[120ms]"
      >
        <AnimalTypeIcon tipo={r.tipo} size={40} className="size-11 rounded-xl" />
        <span className="flex-1 min-w-0 flex flex-col gap-1">
          <span className="flex items-center justify-between gap-2">
            <span className="text-base font-semibold text-foreground truncate">{r.nombre}</span>
            <span className="flex items-center gap-1">
              {/* An exited animal shows why it left; its health no longer applies. */}
              {r.exit_reason ? (
                <ExitReasonBadge
                  value={r.exit_reason}
                  prefix="Baja: "
                  dot={false}
                  className="text-2xs"
                />
              ) : (
                <HealthBadge value={r.salud} className="text-2xs" />
              )}
            </span>
          </span>
          <span className="text-xs text-muted-foreground">
            <span className="font-mono">{r.id}</span>
            {r.raza ? ` · ${r.raza}` : ''}
            {r.sexo ? ` · ${r.sexo}` : ''} · {r.peso} kg
          </span>
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
            <span>{r.tipo}</span>
            <span>{r.ubicacion}</span>
            {r.nacimiento && <span>{fmtDate(r.nacimiento)}</span>}
            {r.purchase_price != null && <span>Adq: {fmtCOP(r.purchase_price)}</span>}
          </span>
        </span>
      </button>
      {hasActions && (
        <div className="flex gap-2 p-3 pt-0">
          {canWrite && (
            <Button
              variant="outline"
              iconLeft={<Icon name="pencil" size={14} />}
              className="flex-1"
              onClick={onEdit}
            >
              Editar
            </Button>
          )}
          {canWrite &&
            (isExited(r) ? (
              <Button
                variant="outline"
                iconLeft={<Icon name="undo-2" size={14} />}
                className="flex-1"
                onClick={onRevert}
              >
                Revertir baja
              </Button>
            ) : (
              <ExitButton iconSize={14} className="flex-1" onClick={onExit} />
            ))}
          {canDelete && (
            <DeleteButton
              className="flex-1"
              onClick={onDelete}
              title="Solo para un registro cargado por error: quita también su venta del estado de resultados"
            />
          )}
        </div>
      )}
    </div>
  )
}

const EXIT_ONLY_COLS = [
  'nombre_id',
  'exit_reason',
  'exited_at',
  'sale_value',
  'exit_note',
  'health_before_exit',
]

const HAT_ONLY_COLS = ['id', 'nombre', 'salud']

type AnimalTableColKey = AnimalFieldKey | 'nombre_id'

const HAT_TABLE_ORDER: readonly AnimalTableColKey[] = [
  'id',
  'nombre',
  'salud',
  'tipo',
  'especie',
  'raza',
  'sexo',
  'finalidad',
  'peso',
  'edad',
  'nacimiento',
  'ubicacion',
  'sede',
  'madre',
  'purchase_price',
  'acquired_at',
  'notas',
  'created_at',
  'acciones',
]

const EXITED_TABLE_ORDER: readonly AnimalTableColKey[] = [
  'nombre_id',
  'exit_reason',
  'exited_at',
  'sale_value',
  'exit_note',
  'health_before_exit',
  'tipo',
  'especie',
  'raza',
  'sexo',
  'finalidad',
  'peso',
  'edad',
  'nacimiento',
  'ubicacion',
  'sede',
  'madre',
  'purchase_price',
  'acquired_at',
  'notas',
  'created_at',
  'acciones',
]

const EXCLUDE_DEAD_SALUD = ['Saludable', 'En tratamiento', 'Enfermo', 'Cuarentena'] as const

// ── AnimalesContent ────────────────────────────────────────────────────────
function AnimalesContent() {
  const { isAdmin, canWrite, canDelete, canExport, canImport } = useRole()
  const leaveTo = useLeaveTo()
  const { csvImport: canImportCsv, csvExport: canExportCsv, csvExportLocked } = useModuleAccess()
  const { facilityId, facilities } = useActiveFacility()
  const stampFacility = useStampImportFacility()
  const addImportLocations = useImportLocations()
  const { isBlocked, isReadOnly, isExportBlocked } = useTrialGuard()
  const [blockModal, setBlockModal] = useState(false)
  const [pastDueModal, setPastDueModal] = useState(false)
  const [showExportReq, setShowExportReq] = useState(false)
  const [showExportConfirm, setShowExportConfirm] = useState(false)
  const [exportApprovalId, setExportApprovalId] = useState<string | null>(null)
  const [exportBusy, setExportBusy] = useState(false)
  const guard = (action: () => void) => {
    if (isBlocked) {
      setBlockModal(true)
      return
    }
    if (isReadOnly) {
      setPastDueModal(true)
      return
    }
    action()
  }
  const hasActions = canWrite || canDelete
  const {
    animals: data,
    allAnimals,
    total,
    loading,
    error: fetchError,
    load,
    create,
    update,
    registerExit,
    revertExit,
    remove,
    refetch,
    bulkDelete: bulkDeleteAnimalesHook,
  } = useAnimales()
  const takenAnimalCodes = useTakenCodes('animals')
  const [searchParams] = useSearchParams()
  const [query, setQuery] = useInitialSearch()
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [colFilters, setCols] = useState<Record<string, ColFilterVal>>({})
  const [openFilter, setOpenFilt] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [newMonthFilter, setNewMonthFilter] = useState(false)
  const tabParam = searchParams.get('tab')
  const [showExited, setShowExited] = useState(
    tabParam === 'bajas' || tabParam === 'historial' || searchParams.get('exited') === 'true',
  )
  useEffect(() => {
    if (tabParam === 'bajas' || tabParam === 'historial') setShowExited(true)
    else if (tabParam === 'hato' || tabParam === 'activos') setShowExited(false)
  }, [tabParam])
  const [metaAnimals, setMetaAnimals] = useState<Animal[]>([])
  const [modal, setModalRaw, finishModal] = useModalHistory<ModalState>()
  const [refreshTrigger, setRefreshTrigger] = useState(0)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [noteModal, setNoteModal] = useState<{
    _uuid: string
    id: string
    nombre: string
    currentNote: string
  } | null>(null)
  const [editNoteText, setEditNoteText] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [noteError, setNoteError] = useState<string | null>(null)
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const headerCheckRef = useRef<HTMLInputElement>(null)
  const ubicaciones = useMemo(
    () => [...new Set(metaAnimals.map((r) => r.ubicacion).filter(Boolean))].sort(),
    [metaAnimals],
  )
  const razas = useMemo(
    () => [...new Set(metaAnimals.map((r) => r.raza).filter(Boolean))].sort(),
    [metaAnimals],
  )
  // The chips count the herd on screen: the active animals, or the ones given de baja.
  const scopeMeta = useMemo(
    () => metaAnimals.filter((a) => (showExited ? isExited(a) : !isExited(a))),
    [metaAnimals, showExited],
  )
  const facilityNameById = useMemo(
    () => new Map(facilities.map((f) => [f.id, f.name])),
    [facilities],
  )
  const facilityIdByName = useMemo(
    () => new Map(facilities.map((f) => [f.name, f.id])),
    [facilities],
  )
  const sedeOptions = useMemo(
    () =>
      (facilityId ? facilities.filter((f) => f.id === facilityId) : facilities)
        .map((f) => f.name)
        .sort(),
    [facilities, facilityId],
  )
  const showToast = useToast()
  const rawVaccines = useLiveQuery(
    () => db.vaccine_records.filter((r) => !r.deleted_at).toArray(),
    [],
  )
  const urgentVaccineByAnimal = useMemo(() => {
    const map = new Map<string, VacunaRecord>()
    if (!rawVaccines) return map
    for (const raw of rawVaccines as unknown as BackendVaccineRecord[]) {
      const v = vaccineFromBackend(raw)
      if (!v.animalId || !isNextDoseAlert(v, 5)) continue
      const prev = map.get(v.animalId)
      if (!prev || v.proxima.localeCompare(prev.proxima) < 0) {
        map.set(v.animalId, v)
      }
    }
    return map
  }, [rawVaccines])
  const importRows = useCsvImport<Animal>({
    module: 'animales',
    noun: { one: 'animal importado', many: 'animales importados' },
    run: async (rows) => {
      // Rows with no facility of their own (no "Sede" column, or a blank cell)
      // are born into the facility on screen, same as a manual create.
      const stamped = stampFacility(rows)
      const result = await importAnimales(stamped)
      if (result.status !== 'VALIDATION_FAILED') {
        await addImportLocations(
          stamped.map((r) => ({ facility: r.facility, location: r.ubicacion })),
        )
      }
      return result
    },
    close: finishModal,
    refresh: () => {
      refetch()
      setRefreshTrigger((n) => n + 1)
    },
  })

  useEffect(() => {
    const excludeDead = searchParams.get('exclude_dead') === 'true'
    const newMonth = searchParams.get('new_month') === 'true'
    // A slice of the dashboard donut opens the list with `type`, `sex`,
    // `health_status` or `breed` in the backend's values; the filters hold the labels.
    const labelsFromUrl = (param: string, toApi: Record<string, string>) =>
      searchParams
        .getAll(param)
        .map((v) => Object.keys(toApi).find((label) => toApi[label] === v))
        .filter((label): label is string => !!label)
    const urlFilters: [string, string[]][] = [
      ['tipo', labelsFromUrl('type', TIPO_TO_API)],
      ['sexo', labelsFromUrl('sex', { Macho: 'macho', Hembra: 'hembra' })],
      ['salud', labelsFromUrl('health_status', SALUD_TO_API)],
      // Breeds are free text: the list filters by the stored value itself.
      ['raza', searchParams.getAll('breed')],
    ]
    setCols((prev) => {
      const next = { ...prev }
      if (excludeDead) {
        next.salud = [...EXCLUDE_DEAD_SALUD]
      } else if (
        Array.isArray(prev.salud) &&
        EXCLUDE_DEAD_SALUD.every((v) => (prev.salud as string[]).includes(v)) &&
        (prev.salud as string[]).length === EXCLUDE_DEAD_SALUD.length
      ) {
        delete next.salud
      }
      for (const [col, labels] of urlFilters) if (labels.length > 0) next[col] = labels
      return next
    })
    setNewMonthFilter(newMonth)
  }, [searchParams])

  useEffect(() => {
    setPage(1)
    setSelectedIds(new Set())
  }, [query, colFilters, newMonthFilter, showExited, facilityId])

  useEffect(() => {
    const qs = buildQueryString(
      query,
      colFilters,
      sortKey,
      sortDir,
      newMonthFilter,
      showExited,
      facilityIdByName,
    )
    const t = setTimeout(() => load(qs), 300)
    return () => clearTimeout(t)
  }, [query, colFilters, sortKey, sortDir, newMonthFilter, showExited, load, facilityIdByName])

  // Metadata fetch: all animals for summary cards + dropdown options
  useEffect(() => {
    let alive = true
    setMetaAnimals([])
    fetchAllPages<BackendAnimal>(withFacility('/api/v1/animals/?page_size=500', facilityId))
      .then((all) => {
        if (alive) setMetaAnimals(all.map(fromBackend))
      })
      .catch(() => {
        if (alive) setMetaAnimals([])
      })
    return () => {
      alive = false
    }
  }, [refreshTrigger, facilityId])

  const lockOf = useFacilityLock()
  const rowLock = (r: Animal) => lockOf(r.facility)
  const setModal = useLockedModalSetter(setModalRaw, rowLock, (msg) => showToast(msg, 'error'))

  // The detail modal shows the record as it is now, so coming back to it after
  // an edit or a baja shows the change.
  const fresh =
    modal?.kind === 'detail'
      ? (data.find((a) => a._uuid === modal.row._uuid) ??
        metaAnimals.find((a) => a._uuid === modal.row._uuid) ??
        modal.row)
      : null

  const setColFilter = (col: string, val: ColFilterVal) => setCols((f) => ({ ...f, [col]: val }))
  const hasActiveFilter =
    query.trim() !== '' ||
    newMonthFilter ||
    sortKey !== null ||
    Object.values(colFilters).some((v) => {
      if (!v) return false
      if (Array.isArray(v)) return v.length > 0
      if (typeof v === 'object')
        return (v as RangeFilter).min !== '' || (v as RangeFilter).max !== ''
      return String(v) !== ''
    })

  const clearAll = () => {
    setCols({})
    setQuery('')
    setNewMonthFilter(false)
    setSortKey(null)
    setSortDir('asc')
  }

  const switchTab = (exited: boolean) => {
    setShowExited(exited)
    setSelectedIds(new Set())
    setCols((prev) => {
      const next = { ...prev }
      if (exited) {
        for (const k of HAT_ONLY_COLS) delete next[k]
      } else {
        for (const k of EXIT_ONLY_COLS) delete next[k]
      }
      return next
    })
    if (exited && sortKey && HAT_ONLY_COLS.includes(sortKey)) {
      setSortKey(null)
      setSortDir('asc')
    } else if (!exited && sortKey && EXIT_ONLY_COLS.includes(sortKey)) {
      setSortKey(null)
      setSortDir('asc')
    }
  }

  const onSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  const filterSummary = useMemo(() => {
    const parts: string[] = []
    if (query) parts.push(`"${query}"`)
    const fmtRange = (rf: RangeFilter, unit = '') =>
      rf.min && rf.max
        ? `${rf.min} – ${rf.max}${unit}`
        : rf.min
          ? `desde ${rf.min}${unit}`
          : `hasta ${rf.max}${unit}`
    for (const [col, val] of Object.entries(colFilters)) {
      if (!val || (Array.isArray(val) && !val.length)) continue
      if (col === 'tipo') parts.push(`Tipo: ${(val as string[]).join(', ')}`)
      else if (col === 'salud') parts.push(`Salud: ${(val as string[]).join(', ')}`)
      else if (col === 'health_before_exit')
        parts.push(`Salud previa: ${(val as string[]).join(', ')}`)
      else if (col === 'exit_reason') parts.push(`Motivo: ${(val as string[]).join(', ')}`)
      else if (col === 'ubicacion') parts.push(`Ubicación: ${(val as string[]).join(', ')}`)
      else if (col === 'sede') parts.push(`Sede: ${(val as string[]).join(', ')}`)
      else if (col === 'raza') parts.push(`Raza: ${(val as string[]).join(', ')}`)
      else if (col === 'sexo') parts.push(`Sexo: ${(val as string[]).join(', ')}`)
      else if (col === 'id') parts.push(`ID: ${Array.isArray(val) ? val.join(', ') : `"${val}"`}`)
      else if (col === 'nombre')
        parts.push(`Nombre: ${Array.isArray(val) ? val.join(', ') : `"${val}"`}`)
      else if (col === 'nombre_id') parts.push(`Nombre / ID: ${(val as string[]).join(', ')}`)
      else if (col === 'peso') {
        const rf = val as RangeFilter
        if (rf.min || rf.max) parts.push(`Peso: ${fmtRange(rf, ' kg')}`)
      } else if (col === 'purchase_price') {
        const rf = val as RangeFilter
        if (rf.min || rf.max) parts.push(`Precio adq.: ${fmtRange(rf)}`)
      } else if (col === 'nacimiento') {
        const rf = val as RangeFilter
        if (rf.min || rf.max) parts.push(`Nacimiento: ${fmtRange(rf)}`)
      }
    }
    return parts
  }, [query, colFilters])

  const tabSource = scopeMeta.length > 0 ? scopeMeta : data
  const nombreOptions = useMemo(
    () =>
      [...new Set(tabSource.map((a) => a.nombre).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' }),
      ),
    [tabSource],
  )
  const idOptions = useMemo(
    () =>
      [...new Set(tabSource.map((a) => a.id).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' }),
      ),
    [tabSource],
  )

  // The list is filtered and sorted by the server (`buildParams`), so the header gets the
  // page's own state instead of `useTableControls`.
  const headControls: HeadControls = {
    sortKey,
    sortDir,
    onSort,
    filters: colFilters,
    setFilter: setColFilter,
    openFilter,
    setOpenFilter: setOpenFilt,
    options: {
      id: idOptions,
      nombre: nombreOptions,
    },
    tabOptions: {
      nombre_id: [
        { key: 'nombre', label: 'Nombre', options: nombreOptions },
        { key: 'id', label: 'ID', options: idOptions },
      ],
    },
  }
  const especies = [...new Set(metaAnimals.map((a) => a.especie ?? '').filter(Boolean))].sort(
    (a, b) => a.localeCompare(b, 'es'),
  )
  // The export names the mother, the way the import links her.
  const motherName = new Map(metaAnimals.map((a) => [a._uuid, a.nombre]))
  const madres = [
    ...new Set(
      metaAnimals.map((a) => (a.madre ? (motherName.get(a.madre) ?? '') : '')).filter(Boolean),
    ),
  ].sort((a, b) => a.localeCompare(b, 'es'))
  const tableOrder = showExited ? EXITED_TABLE_ORDER : HAT_TABLE_ORDER
  const columns: ColumnDef<Animal>[] = orderByFieldKeys(
    [
      col({ key: 'id', label: 'Identificador único', filter: 'list' }),
      col({ key: 'nombre', label: 'Nombre del animal', filter: 'list' }),
      col<Animal>({
        key: 'nombre_id',
        label: 'Animal (nombre e identificador)',
        filter: 'list',
        value: (r) => r.nombre,
        tabs: [
          { key: 'nombre', label: 'Nombre', value: (r) => r.nombre },
          { key: 'id', label: 'ID', value: (r) => r.id },
        ],
      }),
      col<Animal>({
        key: 'exit_reason',
        label: 'Motivo de baja',
        filter: 'list',
        options: Object.values(EXIT_REASON_LABEL),
      }),
      col({ key: 'salud', label: 'Estado de salud', filter: 'list', options: SALUDES }),
      col({ key: 'tipo', label: 'Tipo de animal', filter: 'list', options: TIPOS }),
      col({ key: 'especie', label: 'Especie', filter: 'list', options: especies }),
      col({ key: 'raza', label: 'Raza', filter: 'list', options: razas }),
      col({
        key: 'sexo',
        label: 'Sexo',
        filter: 'list',
        search: false,
        options: [...ANIMAL_SEXOS],
      }),
      col({
        key: 'finalidad',
        label: 'Finalidad productiva',
        filter: 'list',
        options: Object.values(PURPOSE_LABEL),
      }),
      col({ key: 'peso', label: 'Peso', filter: 'number', format: 'weight' }),
      col({ key: 'ubicacion', label: 'Ubicación', filter: 'list', options: ubicaciones }),
      col({ key: 'sede', label: 'Sede', filter: 'list', options: sedeOptions }),
      col({
        key: 'nacimiento',
        label: 'Fecha de nacimiento',
        filter: 'date',
        maxDate: todayInBogota(),
      }),
      col({
        key: 'edad',
        label: 'Edad',
        filter: 'number',
        format: 'years',
        rangeDecimals: 1,
      }),
      col({ key: 'madre', label: 'Madre', filter: 'list', options: madres }),
      col({
        key: 'purchase_price',
        label: 'Precio de adquisición',
        filter: 'number',
        format: 'money',
      }),
      col({
        key: 'acquired_at',
        label: 'Fecha de adquisición',
        filter: 'date',
        maxDate: todayInBogota(),
      }),
      col<Animal>({
        key: 'exited_at',
        label: 'Fecha de baja',
        filter: 'date',
        maxDate: todayInBogota(),
      }),
      col<Animal>({
        key: 'sale_value',
        label: 'Valor de venta',
        filter: 'number',
        format: 'money',
      }),
      notesCol<Animal>('exit_note', (r) => r.exit_note, 'Nota de baja'),
      col<Animal>({
        key: 'health_before_exit',
        label: 'Estado de salud antes de la baja',
        filter: 'list',
        options: SALUDES,
      }),
      notesCol<Animal>('notas', (r) => r.note, 'Notas del animal'),
      col<Animal>({
        key: 'created_at',
        label: 'Fecha de creación',
        filter: 'date',
        value: (r) => r.created_at ?? '',
      }),
      plainCol('acciones', 'Acciones', 'right'),
    ],
    tableOrder,
    (c) => c.key,
  )

  const hasClientNameIdFilter =
    (Array.isArray(colFilters.nombre_id) && colFilters.nombre_id.length > 0) ||
    (Array.isArray(colFilters.id) && colFilters.id.length > 0) ||
    (Array.isArray(colFilters.nombre) && colFilters.nombre.length > 0)

  const filteredData = useMemo(() => {
    let out = data
    const nombreIdSel = colFilters.nombre_id
    if (Array.isArray(nombreIdSel) && nombreIdSel.length > 0) {
      out = out.filter((r) => nombreIdSel.includes(r.nombre) || nombreIdSel.includes(r.id))
    }
    const idSel = colFilters.id
    if (Array.isArray(idSel) && idSel.length > 0) {
      out = out.filter((r) => idSel.includes(r.id))
    }
    const nombreSel = colFilters.nombre
    if (Array.isArray(nombreSel) && nombreSel.length > 0) {
      out = out.filter((r) => nombreSel.includes(r.nombre))
    }
    return out
  }, [data, colFilters.nombre_id, colFilters.id, colFilters.nombre])

  // Sede sorts by the facility name, which only the page knows: the query sorts
  // the rest.
  const sortedData = useMemo(() => {
    if (sortKey !== 'sede') return filteredData
    const name = (r: Animal) => (r.facility ? (facilityNameById.get(r.facility) ?? '') : '')
    const dir = sortDir === 'asc' ? 1 : -1
    return [...filteredData].sort((a, b) => name(a).localeCompare(name(b), 'es') * dir)
  }, [filteredData, sortKey, sortDir, facilityNameById])
  const displayData = sortedData.slice((page - 1) * pageSize, page * pageSize)

  const allPageUuids = displayData.map((r) => r._uuid)
  const allSelectedOnPage =
    allPageUuids.length > 0 && allPageUuids.every((uuid) => selectedIds.has(uuid))
  const someSelectedOnPage = allPageUuids.some((uuid) => selectedIds.has(uuid))
  const headerIndeterminate = someSelectedOnPage && !allSelectedOnPage

  useEffect(() => {
    if (headerCheckRef.current) headerCheckRef.current.indeterminate = headerIndeterminate
  }, [headerIndeterminate])

  const toggleSelectAll = () => {
    if (selectedIds.size > 0) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(displayData.map((r) => r._uuid)))
    }
  }

  const toggleSelect = (uuid: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(uuid)) next.delete(uuid)
      else next.add(uuid)
      return next
    })
  }

  const confirmBulkDelete = async () => {
    const ids = [...selectedIds]
    setBulkDeleting(true)
    try {
      const result = await bulkDeleteAnimalesHook(ids)
      setSelectedIds(new Set())
      finishModal()
      setRefreshTrigger((n) => n + 1)
      // Online, the server's own count and message (queued offline, there is
      // none yet: fall back to what was requested).
      showToast(
        result?.message ??
          `${ids.length} ${ids.length === 1 ? 'animal eliminado' : 'animales eliminados'}`,
      )
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Error al eliminar', 'error')
      // A 403 does not change by asking again (the token says admin, the
      // server says otherwise): close the confirmation and drop the selection
      // instead of leaving a button that can only fail the same way. Any other
      // failure keeps both, so it can be retried.
      if (e instanceof ApiError && e.status === 403) {
        setSelectedIds(new Set())
        finishModal()
      }
    } finally {
      setBulkDeleting(false)
    }
  }

  const openNoteEditor = (r: Animal) => {
    setNoteModal({ _uuid: r._uuid, id: r.id, nombre: r.nombre, currentNote: r.note ?? '' })
    setEditNoteText(r.note ?? '')
    setNoteError(null)
  }

  const saveNote = async () => {
    if (!noteModal) return
    setSavingNote(true)
    setNoteError(null)
    try {
      await patchAnimalNote(noteModal._uuid, editNoteText)
      refetch()
      setNoteModal(null)
      showToast(`Nota de ${noteModal.nombre} guardada`)
    } catch (e) {
      setNoteError(e instanceof Error ? e.message : 'Error al guardar')
    } finally {
      setSavingNote(false)
    }
  }

  const doExport = async () => {
    setExportBusy(true)
    try {
      triggerDownload(`animales_${todayInBogota()}.csv`, toCSV(data, facilityNameById, motherName))
      showToast(
        `${data.length} ${data.length === 1 ? 'animal exportado' : 'animales exportados'} a CSV`,
      )
      logCsvActivity('exportacion', 'animales', data.length)
      if (exportApprovalId) consumeExportApproval(exportApprovalId)
      setShowExportConfirm(false)
    } finally {
      setExportBusy(false)
    }
  }

  const onExportClick = async () => {
    // Not the write guard: an overdue or cancelled account still exports.
    if (isExportBlocked) {
      setBlockModal(true)
      return
    }
    if (!canExport) {
      showToast(EXPORT_ROLE_BLOCKED_MSG, 'error')
      return
    }
    // The server decides who needs approval: a Profesional or Enterprise
    // admin is approved on the spot (`checkExportApproval`).
    setExportBusy(true)
    const { approved, id } = await checkExportApproval('animales')
    setExportBusy(false)
    if (!approved) {
      setShowExportReq(true)
      return
    }
    setExportApprovalId(id)
    setShowExportConfirm(true)
  }

  const activeTab = showExited ? 'bajas' : 'hato'
  const tabActions = useTabActions(activeTab, {
    hato: {
      label: 'Agregar animal',
      icon: 'beef',
      onCreate: canWrite ? () => guard(() => setModal({ kind: 'new' })) : undefined,
    },
  })

  const pageHeader = (
    <PageHeader
      title="Registro de animales"
      subtitle="Cada animal de tu finca con su especie, raza, sexo, peso, finalidad y estado de salud. Regístralos por sede, enlaza las crías con su madre y filtra o exporta el listado cuando lo necesites."
    />
  )

  if (loading)
    return (
      <div className="p-4 md:p-6 lg:p-8 flex flex-col gap-4 lg:gap-6">
        {pageHeader}
        <AnimalsSummaryCards animalsLoading refreshTrigger={refreshTrigger} animals={[]} />
        <TableSkeleton label="Cargando animales…" />
      </div>
    )
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  const activeSalud = (colFilters.salud as string[] | undefined) ?? []
  const activeExitReason = (colFilters.exit_reason as string[] | undefined) ?? []
  const toggleFilter = (col: 'tipo' | 'salud' | 'exit_reason', value: string) => {
    const cur = (colFilters[col] as string[] | undefined) ?? []
    setColFilter(col, cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value])
  }
  const clearAnimalSort = () => {
    setSortKey(null)
    setSortDir('asc')
  }
  const skippedCols = [
    ...(hasActions ? [] : ['acciones']),
    ...(showExited ? HAT_ONLY_COLS : EXIT_ONLY_COLS),
  ]
  const isFormModal =
    modal?.kind === 'new' ||
    modal?.kind === 'edit' ||
    modal?.kind === 'birth' ||
    modal?.kind === 'import'

  return (
    <div className="p-4 lg:p-6 flex flex-col gap-4 lg:gap-6">
      {/* Filter popover backdrop */}

      {/* ── Page header ─────────────────────────────────────────────────── */}
      {pageHeader}

      {/* ── Summary cards ───────────────────────────────────────────────── */}
      <AnimalsSummaryCards
        totalAnimals={(allAnimals ?? metaAnimals).length}
        animalsLoading={loading}
        refreshTrigger={refreshTrigger}
        animals={allAnimals ?? metaAnimals}
      />

      {/* ── Filters + list ──────────────────────────────────────────────── */}
      <ListPanel
        actions={
          <ModuleActions
            {...tabActions}
            persistClearFilters
            persistExport
            selectedCount={showExited ? 0 : selectedIds.size}
            onDeleteSelected={
              !showExited && canDelete ? () => setModal({ kind: 'bulk-delete' }) : undefined
            }
            itemLabel={['animal', 'animales']}
            onClearFilters={clearAll}
            hasActiveFilter={hasActiveFilter}
            onImport={
              canImport && canImportCsv
                ? () => guard(() => setModal({ kind: 'import' }))
                : undefined
            }
            exportLocked={csvExportLocked}
            onExport={canExportCsv ? onExportClick : undefined}
            exportDisabled={total === 0 || exportBusy}
          />
        }
        toolbar={
          <ListPanelHeader centered>
            <div className="flex flex-wrap items-center gap-2 max-lg:order-first">
              <SearchField
                placeholder="Buscar nombre, ID o raza…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                variant="toolbar"
              />
              {selectedIds.size > 0 && (
                <Badge tone="info" dot={false}>
                  {selectedIds.size} {selectedIds.size === 1 ? 'seleccionado' : 'seleccionados'}
                </Badge>
              )}
            </div>

            <Segmented
              ariaLabel="Sección de animales"
              value={showExited ? 'bajas' : 'hato'}
              onValueChange={(v) => switchTab(v === 'bajas')}
              className="max-lg:w-full max-md:rounded-xl lg:justify-self-center"
            >
              <Segment value="hato">
                <Icon name="paw-print" size={15} /> En el hato
              </Segment>
              <Segment value="bajas">
                <Icon name="history" size={15} /> Dados de baja
              </Segment>
            </Segmented>

            <div className="hidden lg:flex flex-wrap justify-end gap-1.5">
              {!showExited ? (
                <ChipGroup
                  label="Estado de salud"
                  all={{
                    active: activeSalud.length === 0,
                    count: scopeMeta.length,
                    onClick: () => setColFilter('salud', []),
                  }}
                >
                  {SALUDES_VIVO.map((sal) => (
                    <Chip
                      key={sal}
                      active={activeSalud.includes(sal)}
                      count={scopeMeta.filter((a) => a.salud === sal).length}
                      className="shrink-0 max-md:h-9"
                      onClick={() => toggleFilter('salud', sal)}
                    >
                      {sal}
                    </Chip>
                  ))}
                </ChipGroup>
              ) : (
                <ChipGroup
                  label="Motivo de baja"
                  all={{
                    active: activeExitReason.length === 0,
                    count: scopeMeta.length,
                    onClick: () => setColFilter('exit_reason', []),
                  }}
                >
                  {Object.entries(EXIT_REASON_LABEL).map(([reasonKey, label]) => (
                    <Chip
                      key={reasonKey}
                      active={activeExitReason.includes(label)}
                      count={scopeMeta.filter((a) => a.exit_reason === reasonKey).length}
                      className="shrink-0 max-md:h-9"
                      onClick={() => toggleFilter('exit_reason', label)}
                    >
                      {label}
                    </Chip>
                  ))}
                </ChipGroup>
              )}
            </div>
          </ListPanelHeader>
        }
        footer={
          total > 0 && (
            <Pagination
              total={hasClientNameIdFilter ? sortedData.length : total}
              pageSize={pageSize}
              page={page}
              onPage={setPage}
              onPageSize={(s) => {
                setPageSize(s)
                setPage(1)
              }}
            />
          )
        }
      >
        {/* ── Mobile filters (< lg) ──────────────────────────────────────────── */}
        <MobileListFilters
          columns={columns}
          controls={{ ...headControls, clearSort: clearAnimalSort }}
          filters={showExited ? ['tipo', 'exit_reason'] : ['tipo', 'salud']}
          sorts={showExited ? ['exited_at', 'nombre', 'peso'] : ['nombre', 'peso', 'nacimiento']}
        />

        {showExited && (
          <div className="lg:px-4 lg:pt-4 lg:pb-3">
            <HistoryNotice shown={total} total={scopeMeta.length} noun={['baja', 'bajas']}>
              Animales que salieron del hato por venta, muerte, beneficio u otro motivo, con su
              fecha, valor y estado previo.
            </HistoryNotice>
          </div>
        )}

        {sortedData.length === 0 && (
          <EmptyState
            icon={showExited ? 'history' : 'rabbit'}
            title={showExited ? 'Sin animales dados de baja' : 'Sin animales registrados'}
            description={
              total === 0 && !hasActiveFilter
                ? showExited
                  ? 'Los animales que des de baja por venta, muerte o beneficio aparecerán aquí.'
                  : 'Agrega tu primer animal o impórtalos desde una plantilla.'
                : filterSummary.length > 0
                  ? filterSummary.join(' · ')
                  : undefined
            }
            filtered={total > 0 || hasActiveFilter}
          />
        )}

        {/* ── Mobile card list (< lg) ──────────────────────────────────────── */}
        {sortedData.length > 0 && (
          <div className="lg:hidden flex flex-col gap-2">
            {displayData.map((r) => (
              <div
                key={r.id}
                {...lockedRowProps(rowLock(r))}
                className={cn(rowLock(r) && LOCKED_ROW_CLASS)}
              >
                <AnimalCard
                  r={r}
                  onEdit={() => guard(() => setModal({ kind: 'edit', row: r }))}
                  onDelete={() => guard(() => setModal({ kind: 'delete', row: r }))}
                  onExit={() => guard(() => setModal({ kind: 'exit', row: r }))}
                  onRevert={() => guard(() => setModal({ kind: 'revert', row: r }))}
                  onDetail={() => setModal({ kind: 'detail', row: r })}
                  canWrite={canWrite}
                  canDelete={canDelete}
                />
              </div>
            ))}
          </div>
        )}

        {/* ── Desktop table (lg+) ─────────────────────────────────────────── */}
        <DataTable className="hidden lg:block" isEmpty={sortedData.length === 0} emptyState={null}>
          <DataHead>
            {canDelete && (
              <SelectAllTh
                checkRef={headerCheckRef}
                checked={allSelectedOnPage}
                onChange={toggleSelectAll}
              />
            )}
            <ColumnHeads columns={columns} controls={headControls} skip={skippedCols} />
          </DataHead>
          <tbody>
            {displayData.map((r) => (
              <DataRow key={r.id} selected={selectedIds.has(r._uuid)} lock={rowLock(r)}>
                {canDelete && (
                  <SelectCell
                    label={r.nombre}
                    checked={selectedIds.has(r._uuid)}
                    onChange={() => toggleSelect(r._uuid)}
                  />
                )}
                <ColumnCells<Animal, AnimalTableColKey>
                  columns={columns}
                  skip={skippedCols}
                  cells={{
                    id: <IdCell>{r.id}</IdCell>,
                    nombre: (
                      <NameCell
                        icon={<AnimalTypeIcon tipo={r.tipo} />}
                        name={r.nombre}
                        dirty={r._dirty}
                        onOpen={() => setModal({ kind: 'detail', row: r })}
                      />
                    ),
                    nombre_id: (
                      <NameCell
                        icon={<AnimalTypeIcon tipo={r.tipo} />}
                        name={r.nombre}
                        code={r.id}
                        dirty={r._dirty}
                        onOpen={() => setModal({ kind: 'detail', row: r })}
                      />
                    ),
                    tipo: <td className={TD}>{r.tipo || '-'}</td>,
                    especie: <td className={TD}>{r.especie || '-'}</td>,
                    raza: <td className={TD}>{r.raza || '-'}</td>,
                    sexo: <td className={TD}>{r.sexo || '-'}</td>,
                    finalidad: (
                      <td className={TD}>
                        {(r.finalidades ?? []).length > 0
                          ? (r.finalidades ?? [])
                              .map((p) => PURPOSE_LABEL[p as keyof typeof PURPOSE_LABEL] ?? p)
                              .join(', ')
                          : '-'}
                      </td>
                    ),
                    peso: <QtyCell value={r.peso} unit="kg" />,
                    ubicacion: <td className={TD}>{r.ubicacion || '-'}</td>,
                    sede: (
                      <td className={TD}>
                        {r.facility ? (facilityNameById.get(r.facility) ?? '-') : '-'}
                      </td>
                    ),
                    salud: (
                      <td className={TD}>
                        {showExited ? r.salud : <HealthBadge value={r.salud} />}
                      </td>
                    ),
                    nacimiento: <DateCell value={fmtDate(r.nacimiento)} />,
                    edad: (
                      <td className={TD}>
                        {r.nacimiento ? animalAge(r.nacimiento, todayInBogota()) : r.edad || '-'}
                      </td>
                    ),
                    madre: <td className={TD}>{(r.madre && motherName.get(r.madre)) || '-'}</td>,
                    purchase_price: <MoneyCell value={fmtCOP(r.purchase_price)} tone="expense" />,
                    acquired_at: <DateCell value={r.acquired_at ? fmtDate(r.acquired_at) : '-'} />,
                    exit_reason: (
                      <td className={TD}>
                        {r.exit_reason ? EXIT_REASON_LABEL[r.exit_reason] : '-'}
                      </td>
                    ),
                    exited_at: <DateCell value={r.exited_at ? fmtDate(r.exited_at) : '-'} />,
                    sale_value: <MoneyCell value={fmtCOP(r.sale_value)} tone="income" />,
                    exit_note: <NoteCell note={r.exit_note || null} />,
                    health_before_exit: <td className={TD}>{r.health_before_exit || '-'}</td>,
                    created_at: <CreatedAtCell value={r.created_at} />,
                    notas: (
                      <NoteCell
                        note={r.note ?? null}
                        onEdit={() => openNoteEditor(r)}
                        canWrite={canWrite}
                      />
                    ),
                    acciones: (
                      <ActionsCell>
                        {(() => {
                          const pendingVaccine = !isExited(r)
                            ? urgentVaccineByAnimal.get(r._uuid)
                            : undefined
                          return (
                            <RowActions
                              extra={
                                canWrite
                                  ? [
                                      ...(r.sexo === 'Hembra' && !isExited(r)
                                        ? [
                                            {
                                              key: 'birth',
                                              icon: 'paw-print',
                                              variant: 'tertiary' as const,
                                              label: `Registrar nacimiento de ${r.nombre}`,
                                              title: isBlocked
                                                ? 'Compra un plan para continuar'
                                                : 'Registrar nacimiento',
                                              onClick: () =>
                                                guard(() => setModal({ kind: 'birth', row: r })),
                                            },
                                          ]
                                        : []),
                                      ...(pendingVaccine
                                        ? [
                                            {
                                              key: 'vaccine',
                                              icon: 'syringe',
                                              variant: 'secondary' as const,
                                              label: `Registrar vacuna de ${r.nombre}`,
                                              title: isBlocked
                                                ? 'Compra un plan para continuar'
                                                : 'Registrar vacuna pendiente',
                                              onClick: () =>
                                                guard(() =>
                                                  leaveTo(
                                                    '/salud-animal',
                                                    { animalId: r._uuid },
                                                    {
                                                      animalId: r._uuid,
                                                      action: 'pending',
                                                      vaccineId: pendingVaccine._uuid,
                                                    },
                                                  ),
                                                ),
                                            },
                                          ]
                                        : []),
                                      {
                                        key: 'exit',
                                        icon: isExited(r) ? 'undo-2' : 'log-out',
                                        variant: 'primary' as const,
                                        label: `${isExited(r) ? 'Revertir baja de' : 'Dar de baja a'} ${r.nombre}`,
                                        title: isBlocked
                                          ? 'Compra un plan para continuar'
                                          : isExited(r)
                                            ? 'Revertir baja'
                                            : 'Dar de baja',
                                        onClick: () =>
                                          guard(() =>
                                            setModal({
                                              kind: isExited(r) ? 'revert' : 'exit',
                                              row: r,
                                            }),
                                          ),
                                      },
                                    ]
                                  : []
                              }
                              edit={
                                canWrite
                                  ? {
                                      label: `Editar ${r.nombre}`,
                                      title: isBlocked ? 'Compra un plan para continuar' : 'Editar',
                                      onClick: () =>
                                        guard(() => setModal({ kind: 'edit', row: r })),
                                    }
                                  : undefined
                              }
                              remove={
                                canDelete
                                  ? {
                                      label: `Eliminar ${r.nombre}`,
                                      title: isBlocked
                                        ? 'Compra un plan para continuar'
                                        : 'Eliminar (solo para un registro cargado por error)',
                                      onClick: () =>
                                        guard(() => setModal({ kind: 'delete', row: r })),
                                    }
                                  : undefined
                              }
                            />
                          )
                        })()}
                      </ActionsCell>
                    ),
                  }}
                />
              </DataRow>
            ))}
          </tbody>
        </DataTable>
      </ListPanel>

      {/* ── Modals ──────────────────────────────────────────────────────── */}
      {modal && (
        <ModalOverlay flush={isFormModal} onClose={() => setModal(null)}>
          {modal.kind === 'import' && (
            <AnimalesImportModal
              // Every code on the device (given de baja, other sedes, filtered out):
              // the server keeps a code unique per tenant.
              existingIds={takenAnimalCodes}
              facilities={facilities}
              onCancel={() => setModal(null)}
              onImport={importRows}
            />
          )}

          {(modal.kind === 'new' || modal.kind === 'edit' || modal.kind === 'birth') && (
            <AnimalForm
              title={
                modal.kind === 'new'
                  ? 'Nuevo animal'
                  : modal.kind === 'birth'
                    ? `Nacimiento de una cría de ${modal.row.nombre}`
                    : `Editar ${modal.row.nombre}`
              }
              sub={
                modal.kind === 'edit'
                  ? 'Modifica los campos y guarda los cambios.'
                  : modal.kind === 'birth'
                    ? 'La cría entra al inventario con su madre, su fecha de nacimiento y su propio ID.'
                    : 'Completa los datos del animal a registrar.'
              }
              initial={modal.kind === 'edit' ? modal.row : undefined}
              bornTo={modal.kind === 'birth' ? modal.row : undefined}
              isAdmin={isAdmin}
              mothers={metaAnimals.filter((a) => a.sexo === 'Hembra')}
              existingAnimals={
                modal.kind !== 'edit' || isAdmin
                  ? takenAnimalCodes.map((id) => ({ id }))
                  : undefined
              }
              ubicaciones={ubicaciones}
              razas={razas}
              facilities={facilities}
              onCancel={() => setModal(null)}
              onSave={async (row) => {
                if (modal.kind === 'new' || modal.kind === 'birth') {
                  try {
                    await create(row)
                    finishModal()
                    setRefreshTrigger((n) => n + 1)
                    showToast(
                      modal.kind === 'birth'
                        ? `Nacimiento de ${row.nombre} registrado`
                        : `Animal ${row.nombre} agregado`,
                    )
                  } catch (e) {
                    showToast(e instanceof Error ? e.message : String(e), 'error')
                  }
                } else {
                  try {
                    await update(row)
                    finishModal()
                    // The chips and filter options count from `metaAnimals`.
                    setRefreshTrigger((n) => n + 1)
                    showToast(`Animal ${row.nombre} actualizado`)
                  } catch (e) {
                    showToast(e instanceof Error ? e.message : String(e), 'error')
                  }
                }
              }}
            />
          )}

          {modal.kind === 'delete' && (
            <DeleteConfirmCard
              title="Eliminar animal"
              question={
                <>
                  ¿Seguro que quieres eliminar <strong>{modal.row.nombre}</strong> ({modal.row.id})
                  del registro?
                </>
              }
              guidance="Úsalo solo si lo cargaste por error: también quita su venta del estado de resultados. Si el animal salió del hato, usa «Dar de baja»."
              onCancel={() => setModal(null)}
              onConfirm={async () => {
                try {
                  await remove(modal.row._uuid)
                  finishModal()
                  setRefreshTrigger((n) => n + 1)
                  showToast(`Animal ${modal.row.nombre} eliminado`)
                } catch (e) {
                  showToast(e instanceof Error ? e.message : String(e), 'error')
                }
              }}
            />
          )}

          {modal.kind === 'exit' && (
            <ExitAnimalModal
              animal={modal.row}
              onCancel={() => setModal(null)}
              onConfirm={async (exit) => {
                try {
                  await registerExit(modal.row._uuid, exit)
                  finishModal()
                  setRefreshTrigger((n) => n + 1)
                  showToast(`Animal ${modal.row.nombre} dado de baja`)
                } catch (e) {
                  showToast(e instanceof Error ? e.message : String(e), 'error')
                }
              }}
            />
          )}

          {modal.kind === 'revert' && (
            <ModalShell
              icon="undo-2"
              tone="warning"
              size="sm"
              title="Revertir baja"
              subtitle="Vuelve al hato activo."
              onClose={() => setModal(null)}
              footer={
                <>
                  <CancelButton onClick={() => setModal(null)} />
                  <Button
                    variant="primary"
                    iconLeft={<Icon name="undo-2" size={16} />}
                    onClick={async () => {
                      try {
                        await revertExit(modal.row._uuid)
                        finishModal()
                        setRefreshTrigger((n) => n + 1)
                        showToast(`Baja de ${modal.row.nombre} revertida`)
                      } catch (e) {
                        showToast(e instanceof Error ? e.message : String(e), 'error')
                      }
                    }}
                  >
                    Revertir baja
                  </Button>
                </>
              }
            >
              <p className="m-0 text-md text-foreground">
                ¿Revertir la baja de <strong>{modal.row.nombre}</strong> ({modal.row.id})? Se borran
                el motivo, el valor de la venta y la fecha de la baja.
              </p>
            </ModalShell>
          )}

          {modal.kind === 'bulk-delete' && (
            <DeleteConfirmCard
              title={`Eliminar ${selectedIds.size} ${selectedIds.size === 1 ? 'animal' : 'animales'}`}
              question={
                <>
                  ¿Seguro que quieres eliminar <strong>{selectedIds.size}</strong>{' '}
                  {selectedIds.size === 1 ? 'animal' : 'animales'} del registro?
                </>
              }
              guidance="Úsalo solo si los cargaste por error: también quita sus ventas del estado de resultados. Si un animal salió del hato, usa «Dar de baja»."
              busy={bulkDeleting}
              onCancel={() => setModal(null)}
              onConfirm={confirmBulkDelete}
            />
          )}
        </ModalOverlay>
      )}

      {modal?.kind === 'detail' && fresh && (
        <AnimalDetailModal
          animal={fresh}
          motherName={fresh.madre ? motherName.get(fresh.madre) : undefined}
          motherId={fresh.madre ? metaAnimals.find((a) => a._uuid === fresh.madre)?.id : undefined}
          isOpen
          onClose={() => setModal(null)}
          onEdit={
            canWrite ? (row: Animal) => guard(() => setModal({ kind: 'edit', row })) : undefined
          }
          onDelete={
            canDelete ? () => guard(() => setModal({ kind: 'delete', row: fresh })) : undefined
          }
          onGoToPendingVaccine={
            canWrite
              ? (vaccine) =>
                  guard(() =>
                    leaveTo(
                      '/salud-animal',
                      { animalId: fresh._uuid },
                      { animalId: fresh._uuid, action: 'pending', vaccineId: vaccine._uuid },
                    ),
                  )
              : undefined
          }
          onRegisterVaccine={
            canWrite
              ? (row) =>
                  guard(() =>
                    leaveTo(
                      '/salud-animal',
                      { animalId: row._uuid },
                      { animalId: row._uuid, action: 'new' },
                    ),
                  )
              : undefined
          }
          moreActions={
            canWrite
              ? [
                  ...(fresh.sexo === 'Hembra' && !isExited(fresh)
                    ? [
                        {
                          label: 'Registrar nacimiento',
                          icon: 'paw-print',
                          variant: 'tertiary' as const,
                          onClick: () => guard(() => setModal({ kind: 'birth', row: fresh })),
                        },
                      ]
                    : []),
                  {
                    label: isExited(fresh) ? 'Revertir baja' : 'Dar de baja',
                    icon: isExited(fresh) ? 'undo-2' : 'log-out',
                    variant: 'primary' as const,
                    onClick: () =>
                      guard(() =>
                        setModal({ kind: isExited(fresh) ? 'revert' : 'exit', row: fresh }),
                      ),
                  },
                ]
              : undefined
          }
        />
      )}

      {noteModal && (
        <ModalOverlay onClose={() => setNoteModal(null)}>
          <ModalShell
            icon="sticky-note"
            size="sm"
            title="Notas"
            subtitle={`${noteModal.id} · ${noteModal.nombre}`}
            onClose={() => setNoteModal(null)}
            footer={
              <>
                <CancelButton onClick={() => setNoteModal(null)} />
                <SaveButton disabled={savingNote} onClick={saveNote} loading={savingNote} />
              </>
            }
          >
            <div className="flex flex-col gap-2">
              <NotesInput
                autoFocus
                maxLength={500}
                value={editNoteText}
                onChange={(e) => {
                  setEditNoteText(e.target.value)
                  setNoteError(null)
                }}
                rows={1}
                aria-label="Nota del animal"
                placeholder="Escribe una nota sobre este animal…"
              />
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">{editNoteText.length}/500</span>
                {noteError && (
                  <span className="flex items-center gap-1 text-xs font-medium text-destructive-900">
                    <Icon name="circle-alert" size={14} />
                    {noteError}
                  </span>
                )}
              </div>
            </div>
          </ModalShell>
        </ModalOverlay>
      )}

      {blockModal && <TrialBlockModal onClose={() => setBlockModal(false)} />}
      {pastDueModal && <PastDueModal onClose={() => setPastDueModal(false)} />}
      {showExportReq && (
        <ExportRequestModal
          module="animales"
          rowCount={total}
          onClose={() => setShowExportReq(false)}
        />
      )}
      {showExportConfirm && (
        <ExportConfirmModal
          module="animales"
          rowCount={data.length}
          busy={exportBusy}
          onClose={() => setShowExportConfirm(false)}
          onConfirm={doExport}
        />
      )}
    </div>
  )
}

// ── Export ─────────────────────────────────────────────────────────────────
export function AnimalesPage() {
  return (
    <AppLayout activeNav="animales">
      <AnimalesContent />
    </AppLayout>
  )
}
