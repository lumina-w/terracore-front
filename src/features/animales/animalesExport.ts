import { commaDecimal } from '@/components/shared/importCommon'
import { PURPOSE_LABEL } from '@/features/produccion/catalog'
import { ANIMAL_CSV_COLS } from './importSpecs'
import { EXIT_REASON_LABEL, type Animal } from './types'

function csvEscape(v: unknown) {
  const s = v == null ? '' : String(v)
  return /[,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** One line per animal, in `ANIMAL_CSV_COLS` order, so the file imports back. */
export function animalesToCsv(
  rows: Animal[],
  facilityNameById: Map<string, string>,
  motherNameById: Map<string, string>,
) {
  const head = ANIMAL_CSV_COLS.join(',')
  const body = rows
    .map((r) =>
      [
        r.id,
        r.nombre,
        r.tipo,
        r.especie ?? '',
        r.raza,
        r.sexo ?? '',
        (r.finalidades ?? [])
          .map((p) => (PURPOSE_LABEL as Record<string, string>)[p] ?? p)
          .join(','),
        commaDecimal(r.peso),
        r.ubicacion,
        r.facility ? (facilityNameById.get(r.facility) ?? '') : '',
        r.salud,
        r.nacimiento,
        r.madre ? (motherNameById.get(r.madre) ?? '') : '',
        commaDecimal(r.purchase_price),
        r.acquired_at ?? '',
        r.exit_reason ? EXIT_REASON_LABEL[r.exit_reason] : '',
        r.exited_at ?? '',
        r.exit_reason != null ? commaDecimal(r.sale_value) : '',
        r.exit_note ?? '',
        r.health_before_exit ?? '',
        r.created_at ?? '',
        r.note ?? '',
      ]
        .map(csvEscape)
        .join(','),
    )
    .join('\n')
  return head + '\n' + body
}
