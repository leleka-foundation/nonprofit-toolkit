/**
 * Dashboard view state and its URL encoding.
 *
 * Everything a viewer can change lives here, so a view is shared by copying
 * its URL. Parsing is lenient: a value it does not recognize falls back to the
 * default, so an old or hand-edited link still opens a working view.
 */
import { z } from 'zod'

export const PERIODS = [
  'last7',
  'last30',
  'last90',
  'mtd',
  'qtd',
  'ytd',
  'lastMonth',
  'lastQuarter',
  'lastYear',
  'last12m',
  'all',
  'custom',
] as const
export type Period = (typeof PERIODS)[number]

export const GRANULARITIES = [
  'auto',
  'day',
  'week',
  'month',
  'quarter',
  'year',
] as const
export type Granularity = (typeof GRANULARITIES)[number]
export type ResolvedGranularity = Exclude<Granularity, 'auto'>

export const COMPARES = ['yoy', 'prev', 'none'] as const
export type Compare = (typeof COMPARES)[number]

export const MEASURES = ['gross', 'net'] as const
export type Measure = (typeof MEASURES)[number]

export const DIMENSIONS = [
  'source',
  'channel',
  'campaign',
  'recurring',
  'size',
  'currency',
] as const
export type Dimension = (typeof DIMENSIONS)[number]

export const LANGS = ['en', 'uk'] as const
export type Lang = (typeof LANGS)[number]

export interface ViewState {
  period: Period
  /** Inclusive start, YYYY-MM-DD. Only used by the custom period. */
  from: string | null
  /** Inclusive end, YYYY-MM-DD. Only used by the custom period. */
  to: string | null
  granularity: Granularity
  compare: Compare
  measure: Measure
  dimension: Dimension
  /** Sources to include. Empty means every source. */
  sources: string[]
  /** Language the link was shared in, if any. */
  lang: Lang | null
}

export const DEFAULT_STATE: ViewState = {
  period: 'last12m',
  from: null,
  to: null,
  granularity: 'auto',
  compare: 'yoy',
  measure: 'gross',
  dimension: 'source',
  sources: [],
  lang: null,
}

const IsoDateSchema = z.iso.date()
const SourceIdSchema = z.string().regex(/^[a-z0-9_]{1,40}$/)

function pick<T extends string>(
  allowed: readonly T[],
  value: string | null,
  fallback: T,
): T {
  return allowed.find((candidate) => candidate === value) ?? fallback
}

function isoDate(value: string | null): string | null {
  return IsoDateSchema.safeParse(value).success ? value : null
}

/**
 * Read a view state from URL query parameters.
 */
export function parseViewState(params: URLSearchParams): ViewState {
  const requested = pick(PERIODS, params.get('p'), DEFAULT_STATE.period)
  const from = isoDate(params.get('from'))
  const to = isoDate(params.get('to'))
  const customIsValid = from !== null && to !== null && from <= to
  const period =
    requested === 'custom' && !customIsValid ? DEFAULT_STATE.period : requested

  const sources = (params.get('s') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => SourceIdSchema.safeParse(s).success)

  const lang = params.get('lang')

  return {
    period,
    from: period === 'custom' ? from : null,
    to: period === 'custom' ? to : null,
    granularity: pick(
      GRANULARITIES,
      params.get('g'),
      DEFAULT_STATE.granularity,
    ),
    compare: pick(COMPARES, params.get('c'), DEFAULT_STATE.compare),
    measure: pick(MEASURES, params.get('m'), DEFAULT_STATE.measure),
    dimension: pick(DIMENSIONS, params.get('d'), DEFAULT_STATE.dimension),
    sources: [...new Set(sources)].sort(),
    lang: LANGS.find((l) => l === lang) ?? null,
  }
}

/**
 * Write a view state as URL query parameters, leaving out defaults so shared
 * links stay short.
 */
export function serializeViewState(state: ViewState): URLSearchParams {
  const params = new URLSearchParams()
  if (state.period !== DEFAULT_STATE.period) params.set('p', state.period)
  if (state.period === 'custom' && state.from !== null && state.to !== null) {
    params.set('from', state.from)
    params.set('to', state.to)
  }
  if (state.granularity !== DEFAULT_STATE.granularity) {
    params.set('g', state.granularity)
  }
  if (state.compare !== DEFAULT_STATE.compare) params.set('c', state.compare)
  if (state.measure !== DEFAULT_STATE.measure) params.set('m', state.measure)
  if (state.dimension !== DEFAULT_STATE.dimension) {
    params.set('d', state.dimension)
  }
  if (state.sources.length > 0) {
    params.set('s', [...state.sources].sort().join(','))
  }
  if (state.lang !== null) params.set('lang', state.lang)
  return params
}
