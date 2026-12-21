/**
 * Loading dashboard data from BigQuery.
 *
 * The dashboard reads every succeeded donation once (a few columns, never a
 * donor's name or contact details) and keeps it in memory; every view is then
 * computed from that copy. Donors are reduced to an opaque fingerprint in SQL,
 * used only to count distinct donors.
 */
import { ResultAsync, errAsync, okAsync } from 'neverthrow'
import { z } from 'zod'
import { EMPTY_FX, toUsdCents, type FxError, type FxTable } from './fx'

export interface DashboardError {
  type: 'query' | 'validation'
  message: string
}

export type QueryRunner = (
  sql: string,
  params: Record<string, string>,
) => ResultAsync<unknown[], DashboardError>

export type FxLoader = (
  currencies: string[],
  from: string,
  to: string,
) => ResultAsync<FxTable, FxError>

export interface DataConfig {
  projectId: string
  datasetRaw: string
  datasetCanon: string
  timeZone: string
}

/** A succeeded donation, converted to US cents. */
export interface Donation {
  date: string
  source: string
  currency: string
  /** Gross amount in US cents. */
  gross: number
  /** Amount after platform fees, in US cents. */
  net: number
  recurring: boolean | null
  campaign: string | null
  channel: string | null
  donorKey: string | null
}

export interface UnconvertedCurrency {
  currency: string
  gifts: number
}

export interface SourceStat {
  source: string
  lastEventDate: string
  /** ISO timestamp of the latest load, from rows or the source's watermark. */
  lastLoadedAt: string
  events: number
}

export interface EtlRunSummary {
  startedAt: string
  status: 'started' | 'succeeded' | 'failed'
  mode: string
  sources: string[]
}

export interface DashboardData {
  donations: Donation[]
  unconverted: UnconvertedCurrency[]
  fxError: string | null
  earliest: string
  sources: SourceStat[]
  runs: EtlRunSummary[]
  loadedAt: string
}

const TIMESTAMP_FORMAT = '%FT%H:%M:%SZ'

export function donationsSql(config: DataConfig): string {
  return `
SELECT
  FORMAT_DATE('%F', DATE(event_ts, @time_zone)) AS date,
  source,
  currency,
  amount_cents,
  net_amount_cents,
  is_recurring AS recurring,
  NULLIF(TRIM(attribution_human), '') AS campaign,
  NULLIF(TRIM(payment_method), '') AS channel,
  CAST(FARM_FINGERPRINT(LOWER(COALESCE(
    NULLIF(TRIM(donor_email), ''),
    NULLIF(TRIM(donor_name), '')
  ))) AS STRING) AS donor_key
FROM \`${config.projectId}.${config.datasetCanon}.events\`
WHERE status = 'succeeded'`
}

export function sourcesSql(config: DataConfig): string {
  return `
SELECT
  e.source,
  FORMAT_DATE('%F', DATE(MAX(e.event_ts), @time_zone)) AS last_event_date,
  FORMAT_TIMESTAMP('${TIMESTAMP_FORMAT}', GREATEST(
    MAX(e.ingested_at),
    COALESCE(ANY_VALUE(w.updated_at), MAX(e.ingested_at))
  )) AS last_loaded_at,
  COUNT(*) AS events
FROM \`${config.projectId}.${config.datasetCanon}.events\` AS e
LEFT JOIN \`${config.projectId}.${config.datasetRaw}.etl_watermarks\` AS w
  ON w.source = e.source
WHERE e.status = 'succeeded'
GROUP BY e.source`
}

export function runsSql(config: DataConfig): string {
  return `
SELECT
  FORMAT_TIMESTAMP('${TIMESTAMP_FORMAT}', started_at) AS started_at,
  status,
  mode,
  TO_JSON_STRING(metrics) AS metrics
FROM \`${config.projectId}.${config.datasetRaw}.etl_runs\`
WHERE started_at >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 30 DAY)
ORDER BY started_at DESC`
}

const nullableString = z
  .string()
  .nullish()
  .transform((v) => v ?? null)

const DonationRowSchema = z.object({
  date: z.iso.date(),
  source: z.string(),
  currency: z.string(),
  amount_cents: z.coerce.number(),
  net_amount_cents: z.coerce.number(),
  recurring: z
    .boolean()
    .nullish()
    .transform((v) => v ?? null),
  campaign: nullableString,
  channel: nullableString,
  donor_key: nullableString,
})
type DonationRow = z.infer<typeof DonationRowSchema>

const SourceRowSchema = z.object({
  source: z.string(),
  last_event_date: z.iso.date(),
  last_loaded_at: z.string(),
  events: z.coerce.number(),
})

const MetricsSchema = z
  .object({ sources: z.record(z.string(), z.unknown()) })
  .nullable()

const RunRowSchema = z.object({
  started_at: z.string(),
  status: z.enum(['started', 'succeeded', 'failed']),
  mode: z.string(),
  metrics: z
    .string()
    .nullish()
    .transform((text, ctx): string[] => {
      if (text === null || text === undefined) return []
      const parsed = MetricsSchema.safeParse(safeJson(text))
      if (!parsed.success) {
        ctx.addIssue({ code: 'custom', message: 'Unreadable run metrics' })
        return z.NEVER
      }
      return Object.keys(parsed.data?.sources ?? {}).sort()
    }),
})

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function parseRows<T>(
  schema: z.ZodType<T>,
  what: string,
): (rows: unknown[]) => ResultAsync<T[], DashboardError> {
  return (rows) => {
    const parsed = z.array(schema).safeParse(rows)
    return parsed.success
      ? okAsync(parsed.data)
      : errAsync({
          type: 'validation',
          message: `Unexpected ${what} row: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
        })
  }
}

/** Convert raw rows to US dollars, setting aside currencies with no rate. */
export function convertDonations(
  rows: DonationRow[],
  fx: FxTable,
): { donations: Donation[]; unconverted: UnconvertedCurrency[] } {
  const donations: Donation[] = []
  const missing = new Map<string, number>()
  for (const row of rows) {
    const gross = toUsdCents(fx, row.currency, row.date, row.amount_cents)
    const net = toUsdCents(fx, row.currency, row.date, row.net_amount_cents)
    if (gross === null || net === null) {
      missing.set(row.currency, (missing.get(row.currency) ?? 0) + 1)
      continue
    }
    donations.push({
      date: row.date,
      source: row.source,
      currency: row.currency,
      gross,
      net,
      recurring: row.recurring,
      campaign: row.campaign,
      channel: row.channel,
      donorKey: row.donor_key,
    })
  }
  const unconverted = [...missing.entries()]
    .map(([currency, gifts]) => ({ currency, gifts }))
    .sort((a, b) => a.currency.localeCompare(b.currency))
  return { donations, unconverted }
}

/**
 * Load everything the dashboard shows. If exchange rates cannot be fetched,
 * the data still loads with only US dollar donations, and says so.
 */
export function loadDashboardData(
  config: DataConfig,
  runQuery: QueryRunner,
  loadFx: FxLoader,
  today: string,
  now: string,
): ResultAsync<DashboardData, DashboardError> {
  const params = { time_zone: config.timeZone }
  return ResultAsync.combine([
    runQuery(donationsSql(config), params).andThen(
      parseRows(DonationRowSchema, 'donation'),
    ),
    runQuery(sourcesSql(config), params).andThen(
      parseRows(SourceRowSchema, 'source'),
    ),
    runQuery(runsSql(config), {}).andThen(parseRows(RunRowSchema, 'run')),
  ] as const).andThen(([rows, sources, runs]) => {
    const earliest = rows.reduce(
      (min, r) => (r.date < min ? r.date : min),
      today,
    )
    const currencies = [...new Set(rows.map((r) => r.currency))]
    return loadFx(currencies, earliest, today)
      .map((fx) => ({ fx, fxError: null }))
      .orElse((error) => okAsync({ fx: EMPTY_FX, fxError: error.message }))
      .map(({ fx, fxError }) => {
        const { donations, unconverted } = convertDonations(rows, fx)
        return {
          donations,
          unconverted,
          fxError,
          earliest,
          sources: sources.map((s) => ({
            source: s.source,
            lastEventDate: s.last_event_date,
            lastLoadedAt: s.last_loaded_at,
            events: s.events,
          })),
          runs: runs.map((r) => ({
            startedAt: r.started_at,
            status: r.status,
            mode: r.mode,
            sources: r.metrics,
          })),
          loadedAt: now,
        }
      })
  })
}
