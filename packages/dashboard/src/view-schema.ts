/**
 * Zod schema for a dashboard view, so the page can check what the server
 * sends before it draws anything.
 */
import { z } from 'zod'
import {
  COMPARES,
  DIMENSIONS,
  GRANULARITIES,
  LANGS,
  MEASURES,
  PERIODS,
} from './state'
import type { DashboardView } from './view'

const RangeSchema = z.object({ from: z.string(), to: z.string() })

const TotalsSchema = z.object({
  amount: z.number(),
  gifts: z.number(),
  donors: z.number(),
  average: z.number().nullable(),
  recurringShare: z.number().nullable(),
})

const PeriodRowSchema = z.object({
  start: z.string(),
  from: z.string(),
  to: z.string(),
  partial: z.boolean(),
  amount: z.number(),
  gifts: z.number(),
  prior: z.number(),
  priorChange: z.number().nullable(),
  lastYear: z.number().nullable(),
  lastYearChange: z.number().nullable(),
})

export const DashboardViewSchema = z.object({
  state: z.object({
    period: z.enum(PERIODS),
    from: z.string().nullable(),
    to: z.string().nullable(),
    granularity: z.enum(GRANULARITIES),
    compare: z.enum(COMPARES),
    measure: z.enum(MEASURES),
    dimension: z.enum(DIMENSIONS),
    sources: z.array(z.string()),
    lang: z.enum(LANGS).nullable(),
  }),
  today: z.string(),
  range: RangeSchema,
  comparison: RangeSchema.nullable(),
  granularity: z.enum(['day', 'week', 'month', 'quarter', 'year']),
  totals: TotalsSchema,
  previousTotals: TotalsSchema.nullable(),
  chart: z.object({
    series: z.array(z.object({ key: z.string(), slot: z.number() })),
    buckets: z.array(
      z.object({
        from: z.string(),
        to: z.string(),
        start: z.string(),
        partial: z.boolean(),
        total: z.number(),
        values: z.record(z.string(), z.number()),
        previous: z
          .object({ from: z.string(), to: z.string(), total: z.number() })
          .nullable(),
      }),
    ),
  }),
  breakdown: z.object({
    ordinal: z.boolean(),
    rows: z.array(
      z.object({
        key: z.string(),
        slot: z.number(),
        amount: z.number(),
        gifts: z.number(),
        share: z.number(),
        previous: z.number().nullable(),
        change: z.number().nullable(),
      }),
    ),
  }),
  months: z.array(PeriodRowSchema),
  years: z.array(PeriodRowSchema),
  sources: z.object({
    available: z.array(z.string()),
    states: z.array(
      z.object({
        source: z.string(),
        mode: z.enum(['automatic', 'manual']),
        status: z.enum(['current', 'stale']),
        lastEventDate: z.string(),
        lastLoadedAt: z.string(),
        events: z.number(),
        quiet: z.boolean(),
      }),
    ),
    pipeline: z.object({
      lastRunAt: z.string().nullable(),
      lastRunStatus: z.enum(['started', 'succeeded', 'failed']).nullable(),
      lastSuccessAt: z.string().nullable(),
    }),
  }),
  notes: z.object({
    unconverted: z.array(z.object({ currency: z.string(), gifts: z.number() })),
    fxError: z.string().nullable(),
    loadedAt: z.string(),
  }),
})

/** Check a view received over the network. */
export function parseView(body: unknown): DashboardView | null {
  const parsed = DashboardViewSchema.safeParse(body)
  return parsed.success ? parsed.data : null
}
