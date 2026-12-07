/**
 * Alert on Mercury check deposits that have no row in the checks sheet.
 *
 * The merge drops every Mercury check deposit, so a check counts as a
 * donation only once someone records it in the check deposits sheet. A
 * deposit nobody records is silently missing from the donations table. After
 * each daily run this finds deposits that have gone unrecorded for longer
 * than a grace period and posts them to the alert channel. It repeats daily
 * until each is recorded or falls out of the lookback window.
 */
import {
  BigQueryClient,
  type CheckItem,
  type CheckReconciliationData,
} from '@donations-etl/bq'
import { DateTime } from 'luxon'
import { okAsync, type ResultAsync } from 'neverthrow'
import type { Logger } from 'pino'
import type { Config } from './config'
import { formatCents } from './report-formatter'
import { postSlackAlert, type SlackAlertDeps } from './slack-alert'

/**
 * Most days between a deposit and the deposit date of the sheet row that
 * records it. Rows carry the date of the scan folder, which can fall a few
 * weeks either side of the day Mercury posted the deposit.
 */
export const MATCH_WINDOW_DAYS = 30

export interface CheckReconcileError {
  type: 'bigquery' | 'slack'
  message: string
}

export interface CheckReconcileResult {
  /** Deposits past the grace period with no recorded check. */
  unrecorded: CheckItem[]
  alert: 'sent' | 'skipped' | 'none' | 'not-configured'
}

/**
 * Dependencies, injectable for testing.
 */
export interface CheckReconcileDeps extends SlackAlertDeps {
  bqClient: {
    queryCheckReconciliation: (
      fromDate: string,
      windowDays: number,
    ) => ResultAsync<CheckReconciliationData, { type: string; message: string }>
  }
}

function daysBetween(a: string, b: string): number {
  return Math.abs(
    DateTime.fromISO(a, { zone: 'utc' }).diff(
      DateTime.fromISO(b, { zone: 'utc' }),
      'days',
    ).days,
  )
}

function byDateThenId(a: CheckItem, b: CheckItem): number {
  return (
    a.date.localeCompare(b.date) || a.externalId.localeCompare(b.externalId)
  )
}

/**
 * Find deposits that no recorded check accounts for.
 *
 * Pairs each deposit, oldest first, with the nearest unused recorded check of
 * the same amount within windowDays (the earlier one on a tie). Each recorded
 * check pairs with one deposit, so two $1,000 deposits need two $1,000 rows.
 * Returns the unpaired deposits, oldest first.
 */
export function findUnrecordedDeposits(
  data: CheckReconciliationData,
  windowDays: number = MATCH_WINDOW_DAYS,
): CheckItem[] {
  const available = [...data.recorded].sort(byDateThenId)
  const unrecorded: CheckItem[] = []

  for (const deposit of [...data.deposits].sort(byDateThenId)) {
    let best = -1
    let bestDistance = Infinity
    available.forEach((row, index) => {
      if (row.amountCents !== deposit.amountCents) return
      const distance = daysBetween(row.date, deposit.date)
      // Strictly nearer only: `available` is sorted, so a tie keeps the
      // earlier row.
      if (distance <= windowDays && distance < bestDistance) {
        best = index
        bestDistance = distance
      }
    })
    if (best === -1) {
      unrecorded.push(deposit)
    } else {
      available.splice(best, 1)
    }
  }

  return unrecorded
}

/**
 * Build the Slack message listing unrecorded deposits.
 */
export function formatUnrecordedChecksAlert(deposits: CheckItem[]): string {
  const count = deposits.length
  const heading =
    count === 1
      ? ':warning: *1 check deposit in Mercury has no row in the checks sheet*'
      : `:warning: *${count} check deposits in Mercury have no row in the checks sheet*`
  return [
    heading,
    'A check counts as a donation only once it has a row. Add a row for each, or ignore one that was not a donation.',
    ...deposits.map(
      (d) =>
        `• ${d.date}  ${formatCents(d.amountCents)}  ${d.label || '(no description)'}`,
    ),
  ].join('\n')
}

/**
 * Find Mercury check deposits from the last CHECK_RECONCILE_LOOKBACK_DAYS
 * that are older than CHECK_RECONCILE_GRACE_DAYS and unrecorded, and post
 * them to the alert channel.
 */
export function runCheckReconciliation(
  config: Config,
  logger: Logger,
  deps?: Partial<CheckReconcileDeps>,
  now: DateTime = DateTime.utc(),
): ResultAsync<CheckReconcileResult, CheckReconcileError> {
  if (!config.MERCURY_API_KEY || !config.CHECK_DEPOSITS_SPREADSHEET_ID) {
    return okAsync({ unrecorded: [], alert: 'not-configured' })
  }

  /* istanbul ignore next -- @preserve production default: tests inject mocks */
  const bqClient =
    deps?.bqClient ??
    new BigQueryClient(
      {
        projectId: config.PROJECT_ID,
        datasetRaw: config.DATASET_RAW,
        datasetCanon: config.DATASET_CANON,
      },
      { bucket: config.BUCKET },
    )

  const today = now.startOf('day')
  const fromDate = today
    .minus({ days: config.CHECK_RECONCILE_LOOKBACK_DAYS })
    .toFormat('yyyy-MM-dd')
  const lastDueDate = today
    .minus({ days: config.CHECK_RECONCILE_GRACE_DAYS })
    .toFormat('yyyy-MM-dd')

  return bqClient
    .queryCheckReconciliation(fromDate, MATCH_WINDOW_DAYS)
    .mapErr(
      (e): CheckReconcileError => ({ type: 'bigquery', message: e.message }),
    )
    .andThen((data) => {
      const unrecorded = findUnrecordedDeposits(data).filter(
        (d) => d.date <= lastDueDate,
      )
      logger.info(
        {
          deposits: data.deposits.length,
          recorded: data.recorded.length,
          unrecorded: unrecorded.length,
        },
        'Check deposits reconciled',
      )
      if (unrecorded.length === 0) {
        return okAsync<CheckReconcileResult, CheckReconcileError>({
          unrecorded,
          alert: 'none',
        })
      }
      return postSlackAlert(
        config,
        formatUnrecordedChecksAlert(unrecorded),
        'unrecorded checks alert',
        logger,
        deps,
      ).map((alert) => ({ unrecorded, alert }))
    })
}
