/**
 * Date ranges, comparison ranges and time buckets.
 *
 * All dates are calendar dates (YYYY-MM-DD) in the organization's time zone;
 * the caller converts "now" into that zone once. Ranges are half-open:
 * `from` is included and `to` is excluded.
 */
import { DateTime, type DurationLike } from 'luxon'
import type { Compare, Period, ResolvedGranularity, ViewState } from './state'

export interface DateRange {
  /** First day, included. */
  from: string
  /** Day after the last day, excluded. */
  to: string
}

export interface Bucket {
  /** First day of the bucket, clamped to the range. */
  from: string
  /** Day after the bucket's last day, clamped to the range. */
  to: string
  /** First day of the whole calendar bucket, used for labels. */
  start: string
  /** True when the range cuts the calendar bucket short. */
  partial: boolean
}

const ONE: Record<'month' | 'quarter' | 'year', DurationLike> = {
  month: { months: 1 },
  quarter: { quarters: 1 },
  year: { years: 1 },
}

const day = (iso: string): DateTime => DateTime.fromISO(iso, { zone: 'utc' })

/** Format a date as YYYY-MM-DD, or '' for an invalid one. */
export const iso = (dt: DateTime): string => dt.toISODate() ?? ''

/** Last day of the calendar year that holds a date. */
export function endOfYear(date: string): string {
  return iso(day(date).endOf('year'))
}

/** Add a duration to a date. */
export function shiftDate(date: string, by: DurationLike): string {
  return iso(day(date).plus(by))
}

/** Number of days in a range. */
export function rangeDays(range: DateRange): number {
  return Math.round(day(range.to).diff(day(range.from), 'days').days)
}

/**
 * Resolve the state's period into a range, given today's date and the date of
 * the earliest donation (for "all time").
 */
export function resolveRange(
  state: ViewState,
  today: string,
  earliest: string,
): DateRange {
  const t = day(today)
  const tomorrow = iso(t.plus({ days: 1 }))
  const fromStartOf = (unit: 'month' | 'quarter' | 'year'): DateRange => ({
    from: iso(t.startOf(unit)),
    to: tomorrow,
  })
  const previous = (unit: 'month' | 'quarter' | 'year'): DateRange => {
    const start = t.startOf(unit).minus(ONE[unit])
    return { from: iso(start), to: iso(t.startOf(unit)) }
  }
  const lastDays = (n: number): DateRange => ({
    from: iso(t.minus({ days: n - 1 })),
    to: tomorrow,
  })

  switch (state.period) {
    case 'last7':
      return lastDays(7)
    case 'last30':
      return lastDays(30)
    case 'last90':
      return lastDays(90)
    case 'mtd':
      return fromStartOf('month')
    case 'qtd':
      return fromStartOf('quarter')
    case 'ytd':
      return fromStartOf('year')
    case 'lastMonth':
      return previous('month')
    case 'lastQuarter':
      return previous('quarter')
    case 'lastYear':
      return previous('year')
    case 'last12m':
      return {
        from: iso(t.startOf('month').minus({ months: 11 })),
        to: tomorrow,
      }
    case 'all':
      return { from: earliest < today ? earliest : today, to: tomorrow }
    case 'custom':
      return {
        from: state.from ?? today,
        to: shiftDate(state.to ?? today, { days: 1 }),
      }
  }
}

/** How far back "previous period" reaches for each period. */
function previousStep(period: Period, range: DateRange): DurationLike {
  switch (period) {
    case 'mtd':
    case 'lastMonth':
      return { months: 1 }
    case 'qtd':
    case 'lastQuarter':
      return { quarters: 1 }
    case 'ytd':
    case 'lastYear':
      return { years: 1 }
    case 'last12m':
      return { months: 12 }
    default:
      return { days: rangeDays(range) }
  }
}

/**
 * The range a view is compared with, or null when there is none. "All time"
 * has nothing before it, so it is never compared.
 */
export function comparisonRange(
  period: Period,
  compare: Compare,
  range: DateRange,
): DateRange | null {
  if (compare === 'none' || period === 'all') return null
  const step: DurationLike =
    compare === 'yoy' ? { years: 1 } : previousStep(period, range)
  return {
    from: iso(day(range.from).minus(step)),
    to: iso(day(range.to).minus(step)),
  }
}

/** Pick a bucket size that gives a readable number of bars. */
export function autoGranularity(range: DateRange): ResolvedGranularity {
  const days = rangeDays(range)
  if (days <= 62) return 'day'
  if (days <= 190) return 'week'
  if (days <= 1100) return 'month'
  return 'quarter'
}

/** First day of the calendar bucket that holds a date. */
export function bucketStart(
  date: string,
  granularity: ResolvedGranularity,
): string {
  const d = day(date)
  switch (granularity) {
    case 'day':
      return date
    case 'week':
      return iso(d.startOf('week'))
    case 'month':
      return iso(d.startOf('month'))
    case 'quarter':
      return iso(d.startOf('quarter'))
    case 'year':
      return iso(d.startOf('year'))
  }
}

const STEP: Record<ResolvedGranularity, DurationLike> = {
  day: { days: 1 },
  week: { weeks: 1 },
  month: { months: 1 },
  quarter: { quarters: 1 },
  year: { years: 1 },
}

/** Split a range into calendar buckets, clamping the first and last. */
export function buckets(
  range: DateRange,
  granularity: ResolvedGranularity,
): Bucket[] {
  const result: Bucket[] = []
  let start = bucketStart(range.from, granularity)
  while (start < range.to) {
    const end = shiftDate(start, STEP[granularity])
    const from = start < range.from ? range.from : start
    const to = end > range.to ? range.to : end
    result.push({ from, to, start, partial: from !== start || to !== end })
    start = end
  }
  return result
}
