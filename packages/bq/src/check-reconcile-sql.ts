/**
 * SQL for reconciling Mercury check deposits against recorded checks.
 *
 * The merge drops every Mercury check deposit, so a check only becomes a
 * donation once it is a row in the check deposits sheet. This query returns
 * both sides so the runner can find deposits nobody has recorded yet.
 */
import type { BigQueryConfig } from './types'

/**
 * Generate the reconciliation query. It returns one row per item:
 * - kind = 'deposit': a Mercury check deposit on or after @from_date, the
 *   latest staged copy of each, leaving out returned (failed) checks
 * - kind = 'recorded': a check_deposits donation on or after
 *   @from_date minus @window_days, so a check recorded before its deposit
 *   still matches
 *
 * Uses named parameters @from_date (YYYY-MM-DD) and @window_days.
 */
export function generateCheckReconciliationSql(config: BigQueryConfig): string {
  const { datasetRaw, datasetCanon } = config

  return `
WITH latest_deposits AS (
  SELECT *
  FROM \`${datasetRaw}.stg_events\`
  WHERE source = 'mercury'
    AND payment_method = 'check'
    AND event_ts >= TIMESTAMP(@from_date)
  QUALIFY ROW_NUMBER() OVER (PARTITION BY external_id ORDER BY ingested_at DESC) = 1
)
SELECT
  'deposit' AS kind,
  external_id,
  amount_cents,
  FORMAT_DATE('%F', DATE(event_ts)) AS event_date,
  COALESCE(description, '') AS label
FROM latest_deposits
WHERE status != 'failed'
UNION ALL
SELECT
  'recorded' AS kind,
  external_id,
  amount_cents,
  FORMAT_DATE('%F', DATE(event_ts)) AS event_date,
  COALESCE(payer_name, '') AS label
FROM \`${datasetCanon}.events\`
WHERE source = 'check_deposits'
  AND event_ts >= TIMESTAMP_SUB(TIMESTAMP(@from_date), INTERVAL @window_days DAY)
`
}
