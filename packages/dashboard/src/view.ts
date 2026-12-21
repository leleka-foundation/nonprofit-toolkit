/**
 * Compute one dashboard view from loaded data and a view state.
 *
 * Pure: the same data and state always give the same view, which is what
 * lets the web page and the Slack link preview show identical numbers.
 */
import type { DashboardData, Donation, UnconvertedCurrency } from './data'
import {
  MAX_SERIES,
  OTHER_KEY,
  dimensionKey,
  isOrdinal,
  rankKeys,
} from './dimensions'
import {
  DEFAULT_THRESHOLDS,
  pipelineState,
  sourceStates,
  type FreshnessThresholds,
  type PipelineState,
  type SourceState,
} from './freshness'
import {
  autoGranularity,
  buckets,
  comparisonRange,
  resolveRange,
  shiftDate,
  type DateRange,
} from './periods'
import type { Measure, ResolvedGranularity, ViewState } from './state'

export interface Totals {
  /** US cents, gross or net per the view's measure. */
  amount: number
  gifts: number
  /** Distinct donors among gifts that identify one. */
  donors: number
  /** Average gift in US cents, or null with no gifts. */
  average: number | null
  /** Share of the amount from recurring gifts, or null with no amount. */
  recurringShare: number | null
}

export interface ChartBucket {
  from: string
  to: string
  start: string
  partial: boolean
  total: number
  /** Amount per series key. */
  values: Record<string, number>
  /** The comparison bucket at the same position, if any. */
  previous: { from: string; to: string; total: number } | null
}

export interface BreakdownRow {
  key: string
  /** Color slot: 1-7 for named series, 0 for keys folded into "other". */
  slot: number
  amount: number
  gifts: number
  share: number
  previous: number | null
  change: number | null
}

export interface PeriodRow {
  /** First day of the month or year. */
  start: string
  from: string
  to: string
  partial: boolean
  amount: number
  gifts: number
  /** The month or year before, over the same days. */
  prior: number
  priorChange: number | null
  /** The same days a year earlier (months only; years use prior). */
  lastYear: number | null
  lastYearChange: number | null
}

export interface DashboardView {
  state: ViewState
  today: string
  range: DateRange
  comparison: DateRange | null
  granularity: ResolvedGranularity
  totals: Totals
  previousTotals: Totals | null
  chart: { series: { key: string; slot: number }[]; buckets: ChartBucket[] }
  breakdown: { rows: BreakdownRow[]; ordinal: boolean }
  months: PeriodRow[]
  years: PeriodRow[]
  sources: {
    available: string[]
    states: SourceState[]
    pipeline: PipelineState
  }
  notes: {
    unconverted: UnconvertedCurrency[]
    fxError: string | null
    loadedAt: string
  }
}

/** Relative change, or null when there is nothing to compare with. */
export function change(
  current: number,
  previous: number | null,
): number | null {
  if (previous === null || previous === 0) return null
  return (current - previous) / Math.abs(previous)
}

const amountOf = (measure: Measure, d: Donation): number =>
  measure === 'net' ? d.net : d.gross

/**
 * Prefix sums over donations sorted by date, so any date range sums in
 * O(log n).
 */
class DateIndex {
  private readonly dates: string[]
  /** amounts[i] is the sum of the first i donations. */
  private readonly amounts: number[]

  constructor(donations: Donation[], measure: Measure) {
    const sorted = [...donations].sort((a, b) => a.date.localeCompare(b.date))
    this.dates = sorted.map((d) => d.date)
    let running = 0
    this.amounts = [0]
    for (const d of sorted) {
      running += amountOf(measure, d)
      this.amounts.push(running)
    }
  }

  /** Index of the first date not before `date`. */
  private lowerBound(date: string): number {
    let lo = 0
    let hi = this.dates.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      // prettier-ignore
      const value = this.dates[mid] ?? /* istanbul ignore next -- @preserve mid < length; noUncheckedIndexedAccess needs a fallback */ ''
      if (value < date) lo = mid + 1
      else hi = mid
    }
    return lo
  }

  private prefix(i: number): number {
    // prettier-ignore
    return this.amounts[i] ?? /* istanbul ignore next -- @preserve i <= length; noUncheckedIndexedAccess needs a fallback */ 0
  }

  sum(range: DateRange): { amount: number; gifts: number } {
    const a = this.lowerBound(range.from)
    const b = this.lowerBound(range.to)
    return { amount: this.prefix(b) - this.prefix(a), gifts: b - a }
  }
}

const inRange = (d: Donation, r: DateRange): boolean =>
  d.date >= r.from && d.date < r.to

function totals(donations: Donation[], measure: Measure): Totals {
  let amount = 0
  let recurring = 0
  const donors = new Set<string>()
  for (const d of donations) {
    const value = amountOf(measure, d)
    amount += value
    if (d.recurring === true) recurring += value
    if (d.donorKey !== null) donors.add(d.donorKey)
  }
  return {
    amount,
    gifts: donations.length,
    donors: donors.size,
    average: donations.length === 0 ? null : amount / donations.length,
    recurringShare: amount === 0 ? null : recurring / amount,
  }
}

function sumByKey(
  donations: Donation[],
  key: (d: Donation) => string,
  measure: Measure,
): Map<string, { amount: number; gifts: number }> {
  const out = new Map<string, { amount: number; gifts: number }>()
  for (const d of donations) {
    const k = key(d)
    const entry = out.get(k) ?? { amount: 0, gifts: 0 }
    entry.amount += amountOf(measure, d)
    entry.gifts += 1
    out.set(k, entry)
  }
  return out
}

function monthRows(index: DateIndex, range: DateRange): PeriodRow[] {
  return buckets(range, 'month')
    .map((b): PeriodRow => {
      const current = index.sum(b)
      const prior = index.sum({
        from: shiftDate(b.from, { months: -1 }),
        to: shiftDate(b.to, { months: -1 }),
      }).amount
      const lastYear = index.sum({
        from: shiftDate(b.from, { years: -1 }),
        to: shiftDate(b.to, { years: -1 }),
      }).amount
      return {
        start: b.start,
        from: b.from,
        to: b.to,
        partial: b.partial,
        amount: current.amount,
        gifts: current.gifts,
        prior,
        priorChange: change(current.amount, prior),
        lastYear,
        lastYearChange: change(current.amount, lastYear),
      }
    })
    .reverse()
}

function yearRows(
  index: DateIndex,
  earliest: string,
  today: string,
): PeriodRow[] {
  const range = { from: earliest, to: shiftDate(today, { days: 1 }) }
  return buckets(range, 'year')
    .map((b): PeriodRow => {
      const current = index.sum(b)
      const prior = index.sum({
        from: shiftDate(b.from, { years: -1 }),
        to: shiftDate(b.to, { years: -1 }),
      }).amount
      return {
        start: b.start,
        from: b.from,
        to: b.to,
        partial: b.partial,
        amount: current.amount,
        gifts: current.gifts,
        prior,
        priorChange: change(current.amount, prior),
        lastYear: null,
        lastYearChange: null,
      }
    })
    .reverse()
}

export interface ViewOptions {
  today: string
  thresholds?: FreshnessThresholds
}

export function buildView(
  data: DashboardData,
  requested: ViewState,
  options: ViewOptions,
): DashboardView {
  const { today } = options
  const available = [...new Set(data.sources.map((s) => s.source))].sort()
  const sources = requested.sources.filter((s) => available.includes(s))
  const state: ViewState = { ...requested, sources }
  const { measure, dimension } = state

  const scoped =
    sources.length === 0
      ? data.donations
      : data.donations.filter((d) => sources.includes(d.source))

  const range = resolveRange(state, today, data.earliest)
  const comparison = comparisonRange(state.period, state.compare, range)
  const granularity =
    state.granularity === 'auto' ? autoGranularity(range) : state.granularity

  const current = scoped.filter((d) => inRange(d, range))
  const previous =
    comparison === null ? null : scoped.filter((d) => inRange(d, comparison))

  // Series colors follow the all-time ranking, never the period's.
  const ranked = rankKeys(dimension, data.donations)
  const slotOf = new Map(
    ranked.slice(0, MAX_SERIES).map((key, i) => [key, i + 1]),
  )
  const seriesKey = (d: Donation): string => {
    const key = dimensionKey(dimension, d)
    return slotOf.has(key) ? key : OTHER_KEY
  }

  // Chart
  const index = new DateIndex(scoped, measure)
  const currentBuckets = buckets(range, granularity)
  const previousBuckets =
    comparison === null ? [] : buckets(comparison, granularity)
  const chartBuckets: ChartBucket[] = currentBuckets.map((b, i) => {
    const values: Record<string, number> = {}
    for (const d of current) {
      if (d.date >= b.from && d.date < b.to) {
        const key = seriesKey(d)
        values[key] = (values[key] ?? 0) + amountOf(measure, d)
      }
    }
    const pb = previousBuckets[i]
    return {
      from: b.from,
      to: b.to,
      start: b.start,
      partial: b.partial,
      total: index.sum(b).amount,
      values,
      previous:
        pb === undefined
          ? null
          : { from: pb.from, to: pb.to, total: index.sum(pb).amount },
    }
  })
  const seriesPresent = new Set(
    chartBuckets.flatMap((b) => Object.keys(b.values)),
  )
  const series = [
    ...ranked
      .slice(0, MAX_SERIES)
      .map((key, i) => ({ key, slot: i + 1 }))
      .filter((s) => seriesPresent.has(s.key)),
    ...(seriesPresent.has(OTHER_KEY) ? [{ key: OTHER_KEY, slot: 0 }] : []),
  ]

  // Breakdown: every key, current and previous.
  const keyOf = (d: Donation): string => dimensionKey(dimension, d)
  const now = sumByKey(current, keyOf, measure)
  const before = previous === null ? null : sumByKey(previous, keyOf, measure)
  const currentTotal = totals(current, measure)
  const keys = new Set([...now.keys(), ...(before?.keys() ?? [])])
  const rows: BreakdownRow[] = [...keys]
    .map((key) => {
      const c = now.get(key) ?? { amount: 0, gifts: 0 }
      const p = before === null ? null : (before.get(key)?.amount ?? 0)
      return {
        key,
        slot: slotOf.get(key) ?? 0,
        amount: c.amount,
        gifts: c.gifts,
        share: currentTotal.amount === 0 ? 0 : c.amount / currentTotal.amount,
        previous: p,
        change: change(c.amount, p),
      }
    })
    .sort((a, b) =>
      isOrdinal(dimension)
        ? ranked.indexOf(a.key) - ranked.indexOf(b.key)
        : b.amount - a.amount ||
          (b.previous ?? 0) - (a.previous ?? 0) ||
          a.key.localeCompare(b.key),
    )

  return {
    state,
    today,
    range,
    comparison,
    granularity,
    totals: currentTotal,
    previousTotals: previous === null ? null : totals(previous, measure),
    chart: { series, buckets: chartBuckets },
    breakdown: { rows, ordinal: isOrdinal(dimension) },
    months: monthRows(index, range),
    years: yearRows(index, data.earliest, today),
    sources: {
      available,
      states: sourceStates(
        data.sources,
        data.runs,
        data.loadedAt,
        options.thresholds ?? DEFAULT_THRESHOLDS,
      ),
      pipeline: pipelineState(data.runs),
    },
    notes: {
      unconverted: data.unconverted,
      fxError: data.fxError,
      loadedAt: data.loadedAt,
    },
  }
}
