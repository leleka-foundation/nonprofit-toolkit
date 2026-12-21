import { errAsync, okAsync } from 'neverthrow'
import { describe, expect, it, vi } from 'vitest'
import {
  convertDonations,
  donationsSql,
  loadDashboardData,
  runsSql,
  sourcesSql,
  type DataConfig,
  type FxLoader,
  type QueryRunner,
} from '../src/data'
import { buildFxTable } from '../src/fx'

const CONFIG: DataConfig = {
  projectId: 'proj',
  datasetRaw: 'raw',
  datasetCanon: 'canon',
  timeZone: 'America/Los_Angeles',
}

const donationRow = (overrides: Record<string, unknown> = {}) => ({
  date: '2026-12-01',
  source: 'givebutter',
  currency: 'USD',
  amount_cents: '1000',
  net_amount_cents: 950,
  recurring: true,
  campaign: 'Winter',
  channel: 'credit_card',
  donor_key: '123',
  ...overrides,
})

const sourceRow = {
  source: 'givebutter',
  last_event_date: '2026-12-01',
  last_loaded_at: '2026-12-20T17:00:00Z',
  events: '1',
}

const runRow = (metrics: string | null) => ({
  started_at: '2026-12-20T17:00:00Z',
  status: 'succeeded',
  mode: 'daily',
  metrics,
})

function runner(rows: {
  donations: unknown[]
  sources: unknown[]
  runs: unknown[]
}) {
  return vi.fn<QueryRunner>((sql) => {
    if (sql.includes('etl_runs')) return okAsync(rows.runs)
    if (sql.includes('GROUP BY e.source')) return okAsync(rows.sources)
    return okAsync(rows.donations)
  })
}

describe('SQL', () => {
  it('reads only succeeded donations without names or contact details', () => {
    const sql = donationsSql(CONFIG)
    expect(sql).toContain('`proj.canon.events`')
    expect(sql).toContain("status = 'succeeded'")
    expect(sql).toContain('FARM_FINGERPRINT')
    expect(sql).not.toMatch(
      /AS donor_name|AS donor_email|donor_address|donor_phone/,
    )
  })

  it('reads sources with watermarks and recent runs', () => {
    expect(sourcesSql(CONFIG)).toContain('`proj.raw.etl_watermarks`')
    expect(runsSql(CONFIG)).toContain('`proj.raw.etl_runs`')
  })
})

describe('convertDonations', () => {
  it('converts amounts and sets aside currencies without a rate', () => {
    const fx = buildFxTable({ '2026-12-01': { EUR: 0.5 } })
    const rows = [
      {
        ...donationRow({ currency: 'EUR' }),
        amount_cents: 1000,
        net_amount_cents: 900,
        recurring: null,
        campaign: null,
        channel: null,
        donor_key: null,
      },
      {
        ...donationRow({ currency: 'XYZ' }),
        amount_cents: 1,
        net_amount_cents: 1,
        recurring: null,
        campaign: null,
        channel: null,
        donor_key: null,
      },
      {
        ...donationRow({ currency: 'XYZ' }),
        amount_cents: 1,
        net_amount_cents: 1,
        recurring: null,
        campaign: null,
        channel: null,
        donor_key: null,
      },
      {
        ...donationRow({ currency: 'ABC' }),
        amount_cents: 1,
        net_amount_cents: 1,
        recurring: null,
        campaign: null,
        channel: null,
        donor_key: null,
      },
    ]
    expect(convertDonations(rows, fx)).toEqual({
      donations: [
        {
          date: '2026-12-01',
          source: 'givebutter',
          currency: 'EUR',
          gross: 2000,
          net: 1800,
          recurring: null,
          campaign: null,
          channel: null,
          donorKey: null,
        },
      ],
      unconverted: [
        { currency: 'ABC', gifts: 1 },
        { currency: 'XYZ', gifts: 2 },
      ],
    })
  })
})

describe('loadDashboardData', () => {
  const loadFx = vi.fn<FxLoader>(() =>
    okAsync(buildFxTable({ '2020-01-01': { EUR: 0.5 } })),
  )

  it('loads, parses and converts everything', async () => {
    const runQuery = runner({
      donations: [
        donationRow(),
        donationRow({
          date: '2025-03-01',
          currency: 'EUR',
          recurring: null,
          campaign: undefined,
          channel: null,
          donor_key: null,
        }),
      ],
      sources: [sourceRow],
      runs: [
        runRow('{"sources":{"paypal":{},"givebutter":{}}}'),
        runRow(null),
        runRow('null'),
      ],
    })
    const result = await loadDashboardData(
      CONFIG,
      runQuery,
      loadFx,
      '2026-12-21',
      '2026-12-21T14:00:00Z',
    )
    const data = result._unsafeUnwrap()
    expect(loadFx).toHaveBeenCalledWith(
      ['USD', 'EUR'],
      '2025-03-01',
      '2026-12-21',
    )
    expect(runQuery).toHaveBeenCalledWith(
      expect.stringContaining('FARM_FINGERPRINT'),
      { time_zone: 'America/Los_Angeles' },
    )
    expect(data).toEqual({
      donations: [
        {
          date: '2026-12-01',
          source: 'givebutter',
          currency: 'USD',
          gross: 1000,
          net: 950,
          recurring: true,
          campaign: 'Winter',
          channel: 'credit_card',
          donorKey: '123',
        },
        {
          date: '2025-03-01',
          source: 'givebutter',
          currency: 'EUR',
          gross: 2000,
          net: 1900,
          recurring: null,
          campaign: null,
          channel: null,
          donorKey: null,
        },
      ],
      unconverted: [],
      fxError: null,
      earliest: '2025-03-01',
      sources: [
        {
          source: 'givebutter',
          lastEventDate: '2026-12-01',
          lastLoadedAt: '2026-12-20T17:00:00Z',
          events: 1,
        },
      ],
      runs: [
        {
          startedAt: '2026-12-20T17:00:00Z',
          status: 'succeeded',
          mode: 'daily',
          sources: ['givebutter', 'paypal'],
        },
        {
          startedAt: '2026-12-20T17:00:00Z',
          status: 'succeeded',
          mode: 'daily',
          sources: [],
        },
        {
          startedAt: '2026-12-20T17:00:00Z',
          status: 'succeeded',
          mode: 'daily',
          sources: [],
        },
      ],
      loadedAt: '2026-12-21T14:00:00Z',
    })
  })

  it('keeps US dollar gifts when exchange rates fail', async () => {
    const runQuery = runner({
      donations: [donationRow(), donationRow({ currency: 'EUR' })],
      sources: [],
      runs: [],
    })
    const result = await loadDashboardData(
      CONFIG,
      runQuery,
      () => errAsync({ type: 'fx', message: 'down' }),
      '2026-12-21',
      'now',
    )
    const data = result._unsafeUnwrap()
    expect(data.fxError).toBe('down')
    expect(data.donations).toHaveLength(1)
    expect(data.unconverted).toEqual([{ currency: 'EUR', gifts: 1 }])
    expect(data.earliest).toBe('2026-12-01')
  })

  it('starts at today with no donations', async () => {
    const result = await loadDashboardData(
      CONFIG,
      runner({ donations: [], sources: [], runs: [] }),
      loadFx,
      '2026-12-21',
      'now',
    )
    expect(result._unsafeUnwrap().earliest).toBe('2026-12-21')
  })

  it('rejects unexpected rows', async () => {
    const result = await loadDashboardData(
      CONFIG,
      runner({ donations: [{ date: 'x' }], sources: [], runs: [] }),
      loadFx,
      '2026-12-21',
      'now',
    )
    const error = result._unsafeUnwrapErr()
    expect(error.type).toBe('validation')
    expect(error.message).toContain('Unexpected donation row')
  })

  it('rejects unreadable run metrics', async () => {
    for (const metrics of ['{oops', '{"sources":5}']) {
      const result = await loadDashboardData(
        CONFIG,
        runner({ donations: [], sources: [], runs: [runRow(metrics)] }),
        loadFx,
        '2026-12-21',
        'now',
      )
      expect(result._unsafeUnwrapErr().message).toContain(
        'Unreadable run metrics',
      )
    }
  })

  it('passes query errors through', async () => {
    const runQuery = vi.fn<QueryRunner>(() =>
      errAsync({ type: 'query', message: 'denied' }),
    )
    const result = await loadDashboardData(
      CONFIG,
      runQuery,
      loadFx,
      '2026-12-21',
      'now',
    )
    expect(result._unsafeUnwrapErr()).toEqual({
      type: 'query',
      message: 'denied',
    })
  })
})
