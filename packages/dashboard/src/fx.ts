/**
 * Foreign exchange rates for converting donations to US dollars.
 *
 * Rates come from the Frankfurter API, which publishes the European Central
 * Bank's daily reference rates. A donation is converted at the rate of its
 * own date, or the last published rate before it (weekends and holidays).
 */
import { ResultAsync, errAsync, okAsync } from 'neverthrow'
import { z } from 'zod'
import { endOfYear, shiftDate } from './periods'

export const FRANKFURTER_URL = 'https://api.frankfurter.dev/v1'

export interface FxError {
  type: 'fx'
  message: string
}

/** Units of each currency per 1 USD, by date. */
export interface FxTable {
  series: ReadonlyMap<string, { dates: string[]; rates: number[] }>
}

export type FetchFn = (url: string) => Promise<Response>

const TimeSeriesSchema = z.object({
  rates: z.record(z.iso.date(), z.record(z.string(), z.number().positive())),
})

/** An empty table, for when no currency needs converting. */
export const EMPTY_FX: FxTable = { series: new Map() }

/**
 * Build a table from per-date rate maps, as the API returns them.
 */
export function buildFxTable(
  byDate: Record<string, Record<string, number>>,
): FxTable {
  const series = new Map<string, { dates: string[]; rates: number[] }>()
  const dates = Object.entries(byDate).sort((a, b) => a[0].localeCompare(b[0]))
  for (const [date, rates] of dates) {
    for (const [currency, rate] of Object.entries(rates)) {
      const entry = series.get(currency) ?? { dates: [], rates: [] }
      entry.dates.push(date)
      entry.rates.push(rate)
      series.set(currency, entry)
    }
  }
  return { series }
}

/**
 * The rate in force on a date: the last one published on or before it, or the
 * first one published if the date predates the series.
 */
export function rateOn(
  fx: FxTable,
  currency: string,
  date: string,
): number | null {
  const entry = fx.series.get(currency)
  if (entry === undefined || entry.dates.length === 0) return null
  let lo = 0
  let hi = entry.dates.length - 1
  let found = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    // prettier-ignore
    const value = entry.dates[mid] ?? /* istanbul ignore next -- @preserve mid < length; noUncheckedIndexedAccess needs a fallback */ ''
    if (value <= date) {
      found = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  // prettier-ignore
  return entry.rates[found === -1 ? 0 : found] ?? /* istanbul ignore next -- @preserve the series is not empty */ null
}

/**
 * Convert an amount in cents of a currency to US cents, or null when there is
 * no rate for the currency.
 */
export function toUsdCents(
  fx: FxTable,
  currency: string,
  date: string,
  cents: number,
): number | null {
  if (currency === 'USD') return cents
  const rate = rateOn(fx, currency, date)
  return rate === null ? null : Math.round(cents / rate)
}

/** Split [from, to] into calendar-year pieces, one request each. */
export function yearChunks(
  from: string,
  to: string,
): { from: string; to: string }[] {
  const chunks: { from: string; to: string }[] = []
  let start = from
  while (start !== '' && start <= to) {
    const yearEnd = endOfYear(start)
    const end = yearEnd < to ? yearEnd : to
    chunks.push({ from: start, to: end })
    start = shiftDate(end, { days: 1 })
  }
  return chunks
}

function fetchChunk(
  fetchFn: FetchFn,
  currencies: string[],
  chunk: { from: string; to: string },
): ResultAsync<Record<string, Record<string, number>>, FxError> {
  const url = `${FRANKFURTER_URL}/${chunk.from}..${chunk.to}?base=USD&symbols=${currencies.join(',')}`
  return ResultAsync.fromPromise(fetchFn(url), (cause) => ({
    type: 'fx' as const,
    message: `Exchange rate request failed: ${cause instanceof Error ? cause.message : String(cause)}`,
  })).andThen((response) => {
    if (!response.ok) {
      return errAsync<Record<string, Record<string, number>>, FxError>({
        type: 'fx',
        message: `Exchange rate request failed with HTTP ${response.status}`,
      })
    }
    return ResultAsync.fromPromise(response.json(), () => ({
      type: 'fx' as const,
      message: 'Exchange rate response was not JSON',
    })).andThen((body) => {
      const parsed = TimeSeriesSchema.safeParse(body)
      return parsed.success
        ? okAsync(parsed.data.rates)
        : errAsync<Record<string, Record<string, number>>, FxError>({
            type: 'fx',
            message: 'Exchange rate response had an unexpected shape',
          })
    })
  })
}

/**
 * Fetch daily USD rates for the given currencies over [from, to]. The window
 * starts a week early so the first days always have a prior rate.
 */
export function fetchFxTable(
  fetchFn: FetchFn,
  currencies: string[],
  from: string,
  to: string,
): ResultAsync<FxTable, FxError> {
  const wanted = [...new Set(currencies.filter((c) => c !== 'USD'))].sort()
  if (wanted.length === 0) return okAsync(EMPTY_FX)
  const start = shiftDate(from, { days: -7 })
  return ResultAsync.combine(
    yearChunks(start, to).map((chunk) => fetchChunk(fetchFn, wanted, chunk)),
  ).map((parts) =>
    buildFxTable(
      parts.reduce<Record<string, Record<string, number>>>(
        (all, part) => ({ ...all, ...part }),
        {},
      ),
    ),
  )
}
