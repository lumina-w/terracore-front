import { withFacility } from '@/features/facilities/facilitiesService'
import { batchCost, type LocalSnapshot } from '@/lib/localMetrics'
import { fetchWithAuth } from '@/services/auth'
import { throwApiError } from '@/lib/apiError'
import {
  EXPENSE_CATEGORY_LABEL,
  type DetailFigure,
  type DetailResponse,
  type DetailRow,
} from '@/features/finance/moneyTypes'

type Row = Record<string, unknown>

const PERSONNEL = new Set(['salario', 'jornal', 'contratista'])
const num = (v: unknown) => Number(v ?? 0) || 0
const day = (v: unknown) => (typeof v === 'string' ? v.slice(0, 10) : '')
const cents = (n: number) => Math.round(n * 100) / 100

/** Which summary figure each row of the Resumen opens. */
export const FIGURE_LABEL: Record<DetailFigure, string> = {
  ventas: 'Ventas del período',
  lotes_vendidos: 'Lotes de producción vendidos',
  lotes_pecuarios_vendidos: 'Lotes pecuarios vendidos',
  lotes_agricolas_vendidos: 'Lotes agrícolas vendidos',
  insumos_vendidos: 'Insumos vendidos',
  herramientas_vendidas: 'Herramientas vendidas',
  animales_vendidos: 'Ventas de animales',
  compra_animales: 'Compra de animales',
  cultivos: 'Gastos de cultivos',
  insumos: 'Insumos consumidos',
  costo_ventas: 'Costo de lo vendido',
  personal: 'Gastos de personal',
  otros_gastos: 'Otros gastos',
  salud: 'Gastos de salud',
  cobros: 'Cobros del período',
  pagos: 'Pagos del período',
  por_cobrar: 'Por cobrar',
  por_pagar: 'Por pagar',
  herramientas: 'Mantenimiento de herramientas',
  perdidas: 'Pérdidas del período',
}

/** The records behind one figure, from the server (`/finance/summary/detail/`). */
export async function fetchFigureDetail(
  figure: DetailFigure,
  start: string,
  end: string,
  facilityId: string | null,
): Promise<DetailResponse> {
  const query = `figure=${figure}&start=${start}&end=${end}`
  const res = await fetchWithAuth(
    withFacility(`/api/v1/finance/summary/detail/?${query}`, facilityId),
  )
  if (!res.ok) await throwApiError(res)
  return res.json() as Promise<DetailResponse>
}

/**
 * The same list computed on this device, for when there is no connection. It
 * follows `finance.ledger.detail_rows` in the backend: change both together.
 */
export function localFigureDetail(
  snap: LocalSnapshot,
  figure: DetailFigure,
  start: string,
  end: string,
  facilityId: string | null,
): DetailResponse {
  const inFacility = (r: Row) => facilityId === null || r.facility === facilityId
  const within = (d: string) => d !== '' && d >= start && d <= end
  const sales = (snap.sales ?? []).filter(
    (s) => inFacility(s) && within(day(s.date)) && s.batch != null,
  )
  const saleTotal = (s: Row) =>
    s.total == null || s._dirty === true ? cents(num(s.quantity) * num(s.unit_price)) : num(s.total)
  const soldAnimals = snap.animals.filter(
    (a) => inFacility(a) && a.exit_reason === 'venta' && within(day(a.exited_at)),
  )
  const animalRows = (): DetailRow[] =>
    soldAnimals.map((a) => ({
      model: 'animal',
      id: String(a.id),
      date: day(a.exited_at),
      label: `Venta de animal ${String(a.code ?? '')}`.trim(),
      amount: num(a.sale_value),
    }))
  const parentLabel = (model: string, r: Row) =>
    model === 'sale'
      ? `Venta: ${String(r.product ?? '')}`
      : model === 'expense'
        ? `Gasto: ${String(r.description ?? '')}`
        : `Compra ${String(r.invoice_number ?? '')}`.trim()

  let rows: DetailRow[] = []
  if (
    figure === 'ventas' ||
    figure === 'lotes_vendidos' ||
    figure === 'lotes_pecuarios_vendidos' ||
    figure === 'lotes_agricolas_vendidos'
  ) {
    const batchBranch = new Map(
      (snap.batches ?? []).map((b) => [String(b.id), String(b.branch ?? '')]),
    )
    const lotSales =
      figure === 'lotes_pecuarios_vendidos'
        ? sales.filter((s) => batchBranch.get(String(s.batch)) === 'pecuaria')
        : figure === 'lotes_agricolas_vendidos'
          ? sales.filter((s) => batchBranch.get(String(s.batch)) === 'agricola')
          : sales
    rows = [
      ...lotSales.map((s): DetailRow => ({
        model: 'sale',
        id: String(s.id),
        date: day(s.date),
        label: String(s.product ?? ''),
        amount: saleTotal(s),
      })),
      ...(figure === 'ventas' ? animalRows() : []),
    ]
  } else if (figure === 'insumos_vendidos') {
    const supplies = new Map((snap.supplies ?? []).map((s) => [String(s.id), s]))
    rows = (snap.movements ?? [])
      .filter(
        (m) =>
          String(m.reason) === 'Venta' &&
          within(day(m.sale_date)) &&
          inFacility(supplies.get(String(m.supply)) ?? {}),
      )
      .map((m) => ({
        model: 'supply' as const,
        id: String(m.supply),
        date: day(m.sale_date),
        label: `Venta de insumo: ${String(supplies.get(String(m.supply))?.name ?? '')}`,
        amount: num(m.sale_total),
      }))
  } else if (figure === 'herramientas_vendidas') {
    rows = (snap.tools ?? [])
      .filter((t) => inFacility(t) && t.exit_reason === 'venta' && within(day(t.exited_at)))
      .map((t) => ({
        model: 'tool' as const,
        id: String(t.id),
        date: day(t.exited_at),
        label: `Venta de herramienta: ${String(t.name ?? '')}`,
        amount: num(t.sale_value),
      }))
  } else if (figure === 'animales_vendidos') {
    rows = animalRows().filter((r) => r.amount > 0)
  } else if (figure === 'compra_animales') {
    rows = snap.animals
      .filter((a) => inFacility(a) && within(day(a.acquired_at)) && num(a.purchase_price) > 0)
      .map((a): DetailRow => ({
        model: 'animal',
        id: String(a.id),
        date: day(a.acquired_at),
        label: `Compra de animal ${String(a.code ?? '')}`.trim(),
        amount: num(a.purchase_price),
      }))
  } else if (figure === 'cultivos') {
    rows = (snap.crops ?? [])
      .filter((c) => inFacility(c) && within(day(c.planting_date)))
      .flatMap((c): DetailRow[] => {
        const cost = cents(num(c.planting_cost) + num(c.maintenance_cost))
        return cost > 0
          ? [
              {
                model: 'crop',
                id: String(c.id),
                date: day(c.planting_date),
                label: String(c.name ?? ''),
                amount: cost,
              },
            ]
          : []
      })
  } else if (figure === 'insumos') {
    const suppliesById = new Map((snap.supplies ?? []).map((s) => [String(s.id), s]))
    const excluded = new Set(['Producción registrada', 'Vacuna registrada'])
    rows = (snap.movements ?? [])
      .filter((m) => {
        const supply = suppliesById.get(String(m.supply))
        return (
          supply &&
          inFacility(supply) &&
          m.tipo === 'salida' &&
          m.unit_cost == null &&
          !excluded.has(String(m.reason ?? '')) &&
          within(m.day)
        )
      })
      .flatMap((m): DetailRow[] => {
        const supply = suppliesById.get(String(m.supply))!
        const cost = cents(num(m.cantidad) * num(supply.unit_cost))
        return cost > 0
          ? [
              {
                model: 'supply',
                id: String(supply.id),
                date: m.day,
                label: String(supply.name ?? ''),
                amount: cost,
              },
            ]
          : []
      })
  } else if (figure === 'costo_ventas') {
    const unitCost = new Map(snap.supplies.map((x) => [String(x.id), x.unit_cost]))
    const batches = new Map(snap.batches.map((b) => [String(b.id), b]))
    for (const s of sales) {
      const b = s.batch ? batches.get(String(s.batch)) : undefined
      if (!b || !(num(b.quantity) > 0)) continue
      const unit = batchCost(b, unitCost, snap.expenses ?? []).total / num(b.quantity)
      rows.push({
        model: 'sale',
        id: String(s.id),
        date: day(s.date),
        label: `${String(s.product ?? '')} (${String(b.batch_code ?? '')})`,
        amount: cents(num(s.quantity) * unit),
      })
    }
  } else if (figure === 'personal' || figure === 'otros_gastos') {
    rows = (snap.expenses ?? [])
      .filter(
        (e) =>
          inFacility(e) &&
          within(day(e.date)) &&
          !e.batch &&
          PERSONNEL.has(String(e.category)) === (figure === 'personal'),
      )
      .map((e) => ({
        model: 'expense',
        id: String(e.id),
        date: day(e.date),
        label: `${String(e.description ?? '')} · ${EXPENSE_CATEGORY_LABEL[e.category as keyof typeof EXPENSE_CATEGORY_LABEL] ?? ''}`,
        amount: num(e.amount),
      }))
  } else if (figure === 'salud') {
    const animalFacility = new Map(snap.animals.map((a) => [String(a.id), a.facility]))
    const animalCode = new Map(snap.animals.map((a) => [String(a.id), String(a.code ?? '')]))
    rows = snap.vaccines
      .filter((v) => {
        const facility = v.facility ?? animalFacility.get(String(v.animal)) ?? null
        return (facilityId === null || facility === facilityId) && within(day(v.applied_at))
      })
      .map((v) => ({
        model: 'health_event' as const,
        id: String(v.id),
        date: day(v.applied_at),
        label: `${String(v.vaccine_name ?? 'Evento')} (${animalCode.get(String(v.animal)) ?? ''})`,
        amount: cents(num(v.treatment_cost) + num(v.dose_quantity) * num(v.dose_unit_cost)),
      }))
      .filter((r) => r.amount > 0)
  } else if (figure === 'cobros' || figure === 'pagos') {
    const direction = figure === 'cobros' ? 'cobro' : 'pago'
    const parents = new Map<string, { model: 'sale' | 'expense' | 'purchase'; row: Row }>()
    for (const s of snap.sales ?? []) parents.set(String(s.id), { model: 'sale', row: s })
    for (const e of snap.expenses ?? []) parents.set(String(e.id), { model: 'expense', row: e })
    for (const p of snap.purchases) parents.set(String(p.id), { model: 'purchase', row: p })
    for (const p of snap.payments ?? []) {
      if (p.direction !== direction || !inFacility(p) || !within(day(p.date))) continue
      const parentId = String(p.sale ?? p.expense ?? p.purchase ?? '')
      const parent = parents.get(parentId)
      if (!parent) continue
      rows.push({
        model: 'payment',
        id: String(p.id),
        date: day(p.date),
        label: parentLabel(parent.model, parent.row),
        amount: num(p.amount),
        parent_model: parent.model,
        parent_id: parentId,
      })
    }
    if (figure === 'cobros') rows.push(...animalRows())
  } else {
    const paid = new Map<string, number>()
    for (const p of snap.payments ?? []) {
      if (day(p.date) > end) continue
      const id = String(p.sale ?? p.expense ?? p.purchase ?? '')
      paid.set(id, (paid.get(id) ?? 0) + num(p.amount))
    }
    const upToEnd = (r: Row) => inFacility(r) && day(r.date) !== '' && day(r.date) <= end
    const owedRows = (
      model: 'sale' | 'expense' | 'purchase',
      list: Row[],
      amount: (r: Row) => number,
    ) =>
      list.filter(upToEnd).flatMap((r): DetailRow[] => {
        const owed = cents(amount(r) - (paid.get(String(r.id)) ?? 0))
        return owed > 0
          ? [
              {
                model,
                id: String(r.id),
                date: day(r.date),
                label: parentLabel(model, r),
                amount: owed,
              },
            ]
          : []
      })
    rows =
      figure === 'por_cobrar'
        ? owedRows('sale', snap.sales ?? [], saleTotal)
        : [
            ...owedRows('expense', snap.expenses ?? [], (e) => num(e.amount)),
            ...owedRows(
              'purchase',
              snap.purchases.filter((p) => String(p.status) !== 'cancelada'),
              (p) => num(p.total_amount),
            ),
          ]
  }
  if (figure === 'herramientas') {
    // A maintenance takes its tool's facility, as on the server.
    const tools = new Map(snap.tools.map((t) => [String(t.id), t]))
    rows = (snap.toolMaintenances ?? []).flatMap((m): DetailRow[] => {
      const tool = tools.get(String(m.tool))
      if (!tool || !inFacility(tool) || !within(day(m.date))) return []
      return [
        {
          model: 'tool',
          id: String(tool.id),
          date: day(m.date),
          label: `Mantenimiento: ${String(tool.name ?? '')}`,
          amount: num(m.cost),
        },
      ]
    })
  } else if (figure === 'perdidas') {
    rows = snap.losses
      .filter((l) => inFacility(l) && within(day(l.occurred_at)))
      .map((l) => ({
        model: 'loss',
        id: String(l.id),
        date: day(l.occurred_at),
        label: String(l.description || l.cause || 'Pérdida'),
        amount: num(l.estimated_value),
      }))
  }
  rows.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  return {
    figure,
    period_start: start,
    period_end: end,
    count: rows.length,
    total: cents(rows.reduce((s, r) => s + r.amount, 0)),
    results: rows,
  }
}
