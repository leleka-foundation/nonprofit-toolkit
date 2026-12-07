/**
 * Tests for reconciling Mercury check deposits against the checks sheet.
 */
import type { CheckItem, CheckReconciliationData } from '@donations-etl/bq'
import { DateTime } from 'luxon'
import { errAsync, okAsync } from 'neverthrow'
import pino from 'pino'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  MATCH_WINDOW_DAYS,
  findUnrecordedDeposits,
  formatUnrecordedChecksAlert,
  runCheckReconciliation,
  type CheckReconcileDeps,
} from '../src/check-reconcile'
import type { Config } from '../src/config'

const logger = pino({ level: 'silent' })

function deposit(
  externalId: string,
  date: string,
  amountCents: number,
  label = `Check Deposit From Payer ${externalId}`,
): CheckItem {
  return { externalId, date, amountCents, label }
}

function recorded(
  externalId: string,
  date: string,
  amountCents: number,
): CheckItem {
  return { externalId, date, amountCents, label: `Payer ${externalId}` }
}

describe('findUnrecordedDeposits', () => {
  it('matches a deposit to a recorded check of the same amount near its date', () => {
    const data: CheckReconciliationData = {
      deposits: [deposit('d1', '2026-03-07', 50000)],
      recorded: [recorded('r1', '2026-03-09', 50000)],
    }
    expect(findUnrecordedDeposits(data)).toEqual([])
  })

  it('reports a deposit with no recorded check', () => {
    const d = deposit('d1', '2026-03-07', 50000)
    expect(findUnrecordedDeposits({ deposits: [d], recorded: [] })).toEqual([d])
  })

  it('does not match a different amount', () => {
    const d = deposit('d1', '2026-03-07', 50000)
    expect(
      findUnrecordedDeposits({
        deposits: [d],
        recorded: [recorded('r1', '2026-03-07', 50001)],
      }),
    ).toEqual([d])
  })

  it('matches up to the window on either side, and no further', () => {
    const inside = {
      deposits: [
        deposit('early', '2026-03-01', 100),
        deposit('late', '2026-03-31', 200),
      ],
      recorded: [
        recorded('r1', '2026-03-31', 100), // 30 days after
        recorded('r2', '2026-03-01', 200), // 30 days before
      ],
    }
    expect(findUnrecordedDeposits(inside, 30)).toEqual([])

    const d = deposit('d1', '2026-03-01', 100)
    expect(
      findUnrecordedDeposits(
        { deposits: [d], recorded: [recorded('r1', '2026-04-01', 100)] },
        30,
      ),
    ).toEqual([d])
  })

  it('uses a 30-day window by default', () => {
    expect(MATCH_WINDOW_DAYS).toBe(30)
    const d = deposit('d1', '2026-03-01', 100)
    expect(
      findUnrecordedDeposits({
        deposits: [d],
        recorded: [recorded('r1', '2026-04-01', 100)],
      }),
    ).toEqual([d])
  })

  it('uses each recorded check for one deposit only', () => {
    const second = deposit('d2', '2026-07-31', 25000)
    expect(
      findUnrecordedDeposits({
        deposits: [deposit('d1', '2026-07-31', 25000), second],
        recorded: [recorded('r1', '2026-07-30', 25000)],
      }),
    ).toEqual([second])
  })

  it('matches two deposits of the same amount to two recorded checks', () => {
    expect(
      findUnrecordedDeposits({
        deposits: [
          deposit('d1', '2026-11-10', 100000),
          deposit('d2', '2026-11-10', 100000),
        ],
        recorded: [
          recorded('r1', '2026-11-09', 100000),
          recorded('r2', '2026-11-09', 100000),
        ],
      }),
    ).toEqual([])
  })

  it('pairs each deposit with the nearest recorded check', () => {
    // d1 is processed first. r-far is also within its window, but taking it
    // would leave d2 (33 days from r-near) unmatched.
    const data = {
      deposits: [
        deposit('d1', '2026-05-01', 100),
        deposit('d2', '2026-06-05', 100),
      ],
      recorded: [
        recorded('r-far', '2026-05-28', 100),
        recorded('r-near', '2026-05-03', 100),
      ],
    }
    expect(findUnrecordedDeposits(data)).toEqual([])
  })

  it('breaks a tie in distance by the earlier recorded check', () => {
    // Both are 2 days from d1; d1 takes the earlier one, leaving the later
    // one, which is within d2's window, for d2.
    const data = {
      deposits: [
        deposit('d1', '2026-05-10', 100),
        deposit('d2', '2026-06-11', 100),
      ],
      recorded: [
        recorded('r-after', '2026-05-12', 100),
        recorded('r-before', '2026-05-08', 100),
      ],
    }
    expect(findUnrecordedDeposits(data)).toEqual([])
  })

  it('returns unrecorded deposits in date order whatever the input order', () => {
    const a = deposit('a', '2026-03-07', 1)
    const b = deposit('b', '2026-01-02', 2)
    const c = deposit('c', '2026-01-02', 3)
    expect(
      findUnrecordedDeposits({ deposits: [a, c, b], recorded: [] }),
    ).toEqual([b, c, a])
  })
})

describe('formatUnrecordedChecksAlert', () => {
  it('lists each deposit with its date, amount and description', () => {
    expect(
      formatUnrecordedChecksAlert([
        deposit('d1', '2026-09-22', 300000, 'Check Deposit From Example Fund'),
        deposit('d2', '2026-10-01', 2500, 'Check Deposit From Pat Example'),
      ]),
    ).toBe(
      [
        ':warning: *2 check deposits in Mercury have no row in the checks sheet*',
        'A check counts as a donation only once it has a row. Add a row for each, or ignore one that was not a donation.',
        '• 2026-09-22  $3,000.00  Check Deposit From Example Fund',
        '• 2026-10-01  $25.00  Check Deposit From Pat Example',
      ].join('\n'),
    )
  })

  it('uses the singular for one deposit', () => {
    expect(
      formatUnrecordedChecksAlert([deposit('d1', '2026-09-22', 100, 'X')]),
    ).toMatch(/^:warning: \*1 check deposit in Mercury has no row/)
  })

  it('shows a placeholder when Mercury gave no description', () => {
    expect(
      formatUnrecordedChecksAlert([deposit('d1', '2026-09-22', 100, '')]),
    ).toContain('• 2026-09-22  $1.00  (no description)')
  })
})

describe('runCheckReconciliation', () => {
  type QueryFn = CheckReconcileDeps['bqClient']['queryCheckReconciliation']
  type PostFn = CheckReconcileDeps['slackClient']['chat']['postMessage']

  const now = DateTime.fromISO('2026-12-07T09:00:00Z', { zone: 'utc' })
  let config: Config
  let query: ReturnType<typeof vi.fn<QueryFn>>
  let post: ReturnType<typeof vi.fn<PostFn>>
  let deps: CheckReconcileDeps

  beforeEach(() => {
    config = {
      PROJECT_ID: 'test-project',
      BUCKET: 'test-bucket',
      DATASET_RAW: 'donations_raw',
      DATASET_CANON: 'donations',
      LOOKBACK_HOURS: 48,
      LOG_LEVEL: 'info',
      MERCURY_API_KEY: 'mercury-key',
      CHECK_DEPOSITS_SPREADSHEET_ID: 'sheet-id',
      CHECK_DEPOSITS_SHEET_NAME: 'checks',
      CHECK_RECONCILE_GRACE_DAYS: 7,
      CHECK_RECONCILE_LOOKBACK_DAYS: 90,
      SLACK_BOT_TOKEN: 'xoxb-test-token',
      REPORT_SLACK_CHANNEL: 'C123',
    }
    query = vi.fn<QueryFn>()
    post = vi.fn<PostFn>().mockResolvedValue({ ok: true })
    deps = {
      bqClient: { queryCheckReconciliation: query },
      slackClient: { chat: { postMessage: post } },
    }
  })

  it('queries from the lookback start with the match window', async () => {
    query.mockReturnValue(okAsync({ deposits: [], recorded: [] }))

    await runCheckReconciliation(config, logger, deps, now)

    expect(query).toHaveBeenCalledWith('2026-09-08', MATCH_WINDOW_DAYS)
  })

  it('posts nothing when every deposit is recorded', async () => {
    query.mockReturnValue(
      okAsync({
        deposits: [deposit('d1', '2026-11-10', 100000)],
        recorded: [recorded('r1', '2026-11-09', 100000)],
      }),
    )

    const result = await runCheckReconciliation(config, logger, deps, now)

    expect(result._unsafeUnwrap()).toEqual({ unrecorded: [], alert: 'none' })
    expect(post).not.toHaveBeenCalled()
  })

  it('waits out the grace period before alerting on a deposit', async () => {
    const old = deposit('old', '2026-11-30', 100) // 7 days before now
    query.mockReturnValue(
      okAsync({
        deposits: [old, deposit('new', '2026-12-01', 200)],
        recorded: [],
      }),
    )

    const result = await runCheckReconciliation(config, logger, deps, now)

    expect(result._unsafeUnwrap()).toEqual({ unrecorded: [old], alert: 'sent' })
    expect(post).toHaveBeenCalledWith({
      channel: 'C123',
      text: formatUnrecordedChecksAlert([old]),
    })
  })

  it('reports skipped when Slack is not configured', async () => {
    const old = deposit('old', '2026-11-01', 100)
    query.mockReturnValue(okAsync({ deposits: [old], recorded: [] }))

    const result = await runCheckReconciliation(
      { ...config, SLACK_BOT_TOKEN: undefined },
      logger,
      deps,
      now,
    )

    expect(result._unsafeUnwrap()).toEqual({
      unrecorded: [old],
      alert: 'skipped',
    })
    expect(post).not.toHaveBeenCalled()
  })

  it('does nothing unless both Mercury and the checks sheet are configured', async () => {
    const noMercury = await runCheckReconciliation(
      { ...config, MERCURY_API_KEY: undefined },
      logger,
      deps,
      now,
    )
    const noSheet = await runCheckReconciliation(
      { ...config, CHECK_DEPOSITS_SPREADSHEET_ID: undefined },
      logger,
      deps,
      now,
    )

    expect(noMercury._unsafeUnwrap()).toEqual({
      unrecorded: [],
      alert: 'not-configured',
    })
    expect(noSheet._unsafeUnwrap()).toEqual({
      unrecorded: [],
      alert: 'not-configured',
    })
    expect(query).not.toHaveBeenCalled()
  })

  it('returns a bigquery error when the query fails', async () => {
    query.mockReturnValue(
      errAsync({
        type: 'query',
        message: 'Failed to query check reconciliation',
      }),
    )

    const result = await runCheckReconciliation(config, logger, deps, now)

    expect(result._unsafeUnwrapErr()).toEqual({
      type: 'bigquery',
      message: 'Failed to query check reconciliation',
    })
  })

  it('returns a slack error when every channel rejects the alert', async () => {
    post.mockRejectedValue(new Error('channel_not_found'))
    query.mockReturnValue(
      okAsync({ deposits: [deposit('old', '2026-11-01', 100)], recorded: [] }),
    )

    const result = await runCheckReconciliation(config, logger, deps, now)

    expect(result._unsafeUnwrapErr()).toEqual({
      type: 'slack',
      message:
        'Failed to post unrecorded checks alert to Slack: C123: channel_not_found',
    })
  })

  it('uses the current time when none is given', async () => {
    query.mockReturnValue(okAsync({ deposits: [], recorded: [] }))

    await runCheckReconciliation(config, logger, deps)

    const expected = DateTime.utc().minus({ days: 90 }).toISODate()
    expect(query).toHaveBeenCalledWith(expected, MATCH_WINDOW_DAYS)
  })
})
