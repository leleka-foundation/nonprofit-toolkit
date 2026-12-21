import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE, type ViewState } from '../src/state'
import { buildView, change } from '../src/view'
import { data, donation } from './fixtures'

const TODAY = '2026-12-21'
const state = (overrides: Partial<ViewState> = {}): ViewState => ({
  ...DEFAULT_STATE,
  ...overrides,
})

const donations = [
  donation({
    date: '2026-12-01',
    source: 'givebutter',
    gross: 10_000,
    net: 9_000,
    recurring: true,
    donorKey: 'a',
  }),
  donation({
    date: '2026-12-15',
    source: 'paypal',
    gross: 30_000,
    net: 29_000,
    recurring: false,
    donorKey: 'b',
    channel: 'paypal',
  }),
  donation({
    date: '2026-12-20',
    source: 'paypal',
    gross: 20_000,
    net: 19_000,
    recurring: null,
    donorKey: null,
    channel: 'paypal',
  }),
  donation({
    date: '2026-11-10',
    source: 'givebutter',
    gross: 5_000,
    net: 4_000,
    donorKey: 'a',
  }),
  donation({
    date: '2025-12-05',
    source: 'givebutter',
    gross: 40_000,
    net: 38_000,
    donorKey: 'c',
  }),
  donation({
    date: '2025-11-30',
    source: 'paypal',
    gross: 1_000,
    net: 900,
    donorKey: 'd',
    channel: 'paypal',
  }),
]

describe('change', () => {
  it('is relative to the previous value, or null without one', () => {
    expect(change(150, 100)).toBe(0.5)
    expect(change(50, -100)).toBe(1.5)
    expect(change(5, 0)).toBeNull()
    expect(change(5, null)).toBeNull()
  })
})

describe('buildView', () => {
  it('computes totals, comparison, chart, breakdown and tables', () => {
    const view = buildView(data({ donations }), state({ period: 'mtd' }), {
      today: TODAY,
    })

    expect(view.range).toEqual({ from: '2026-12-01', to: '2026-12-22' })
    expect(view.comparison).toEqual({ from: '2025-12-01', to: '2025-12-22' })
    expect(view.granularity).toBe('day')
    expect(view.totals).toEqual({
      amount: 60_000,
      gifts: 3,
      donors: 2,
      average: 20_000,
      recurringShare: 10_000 / 60_000,
    })
    expect(view.previousTotals).toEqual({
      amount: 40_000,
      gifts: 1,
      donors: 1,
      average: 40_000,
      recurringShare: 0,
    })

    expect(view.chart.series).toEqual([
      { key: 'givebutter', slot: 1 },
      { key: 'paypal', slot: 2 },
    ])
    expect(view.chart.buckets).toHaveLength(21)
    expect(view.chart.buckets[14]).toEqual({
      from: '2026-12-15',
      to: '2026-12-16',
      start: '2026-12-15',
      partial: false,
      total: 30_000,
      values: { paypal: 30_000 },
      previous: { from: '2025-12-15', to: '2025-12-16', total: 0 },
    })
    expect(view.chart.buckets[4]?.previous?.total).toBe(40_000)

    expect(view.breakdown).toEqual({
      ordinal: false,
      rows: [
        {
          key: 'paypal',
          slot: 2,
          amount: 50_000,
          gifts: 2,
          share: 50_000 / 60_000,
          previous: 0,
          change: null,
        },
        {
          key: 'givebutter',
          slot: 1,
          amount: 10_000,
          gifts: 1,
          share: 10_000 / 60_000,
          previous: 40_000,
          change: -0.75,
        },
      ],
    })

    expect(view.months).toEqual([
      {
        start: '2026-12-01',
        from: '2026-12-01',
        to: '2026-12-22',
        partial: true,
        amount: 60_000,
        gifts: 3,
        prior: 5_000,
        priorChange: 11,
        lastYear: 40_000,
        lastYearChange: 0.5,
      },
    ])
    expect(
      view.years.map((y) => [y.start, y.amount, y.prior, y.partial]),
    ).toEqual([
      ['2026-01-01', 65_000, 41_000, true],
      ['2025-01-01', 41_000, 0, false],
      ['2024-01-01', 0, 0, false],
    ])
    expect(view.years[0]?.lastYear).toBeNull()

    expect(view.sources.available).toEqual(['givebutter', 'paypal'])
    expect(view.sources.states.map((s) => [s.source, s.status])).toEqual([
      ['givebutter', 'current'],
      ['paypal', 'current'],
    ])
    expect(view.sources.pipeline.lastRunStatus).toBe('succeeded')
    expect(view.notes).toEqual({
      unconverted: [],
      fxError: null,
      loadedAt: '2026-12-21T14:00:00Z',
    })
  })

  it('uses net amounts, a source filter and no comparison', () => {
    const view = buildView(
      data({ donations }),
      state({
        period: 'mtd',
        measure: 'net',
        compare: 'none',
        sources: ['givebutter', 'unknown'],
      }),
      { today: TODAY },
    )
    expect(view.state.sources).toEqual(['givebutter'])
    expect(view.totals.amount).toBe(9_000)
    expect(view.previousTotals).toBeNull()
    expect(view.comparison).toBeNull()
    expect(view.chart.buckets[0]?.previous).toBeNull()
    expect(view.breakdown.rows).toEqual([
      {
        key: 'givebutter',
        slot: 1,
        amount: 9_000,
        gifts: 1,
        share: 1,
        previous: null,
        change: null,
      },
    ])
  })

  it('keeps an explicit granularity and handles an empty period', () => {
    const view = buildView(
      data({ donations }),
      state({
        period: 'custom',
        from: '2024-06-01',
        to: '2024-06-30',
        granularity: 'week',
      }),
      { today: TODAY },
    )
    expect(view.granularity).toBe('week')
    expect(view.totals).toEqual({
      amount: 0,
      gifts: 0,
      donors: 0,
      average: null,
      recurringShare: null,
    })
    expect(view.chart.series).toEqual([])
    expect(view.breakdown.rows).toEqual([])
  })

  it('folds keys past the named series into other and shows previous-only keys', () => {
    const many = Array.from({ length: 9 }, (_, i) =>
      donation({
        date: '2026-12-02',
        campaign: `c${i}`,
        gross: (i + 1) * 1000,
      }),
    )
    const view = buildView(
      data({
        donations: [
          ...many,
          donation({ date: '2025-12-02', campaign: 'old', gross: 1 }),
        ],
      }),
      state({ period: 'mtd', dimension: 'campaign' }),
      { today: TODAY },
    )
    expect(view.chart.series.map((s) => s.key)).toEqual([
      'c8',
      'c7',
      'c6',
      'c5',
      'c4',
      'c3',
      'c2',
      'other',
    ])
    expect(view.chart.series.at(-1)).toEqual({ key: 'other', slot: 0 })
    expect(view.breakdown.rows.at(-1)).toMatchObject({
      key: 'old',
      amount: 0,
      previous: 1,
      change: -1,
      slot: 0,
    })
    expect(view.breakdown.rows.find((r) => r.key === 'c0')).toMatchObject({
      slot: 0,
      previous: 0,
    })
  })

  it('orders an ordinal dimension by its own order', () => {
    const view = buildView(
      data({ donations }),
      state({ period: 'mtd', dimension: 'size' }),
      { today: TODAY },
    )
    expect(view.breakdown.ordinal).toBe(true)
    expect(view.breakdown.rows.map((r) => r.key)).toEqual(['100_500'])
    const view2 = buildView(
      data({
        donations: [
          donation({ gross: 200_000 }),
          donation({ gross: 100 }),
          donation({ gross: 2_000_000, date: '2025-12-01' }),
        ],
      }),
      state({ period: 'mtd', dimension: 'size' }),
      { today: TODAY },
    )
    expect(view2.breakdown.rows.map((r) => r.key)).toEqual([
      'lt100',
      '1k_10k',
      '10k_plus',
    ])
  })

  it('breaks ties in the breakdown by previous amount, then key', () => {
    const view = buildView(
      data({
        donations: [
          donation({ date: '2026-12-02', source: 'b' }),
          donation({ date: '2026-12-02', source: 'a' }),
          donation({ date: '2026-12-02', source: 'c' }),
          donation({ date: '2025-12-02', source: 'c' }),
        ],
      }),
      state({ period: 'mtd' }),
      { today: TODAY },
    )
    expect(view.breakdown.rows.map((r) => r.key)).toEqual(['c', 'a', 'b'])
  })

  it('gives a zero share when only the comparison has gifts', () => {
    const view = buildView(
      data({ donations: [donation({ date: '2025-12-02' })] }),
      state({ period: 'mtd' }),
      { today: TODAY },
    )
    expect(view.breakdown.rows).toEqual([
      {
        key: 'givebutter',
        slot: 1,
        amount: 0,
        gifts: 0,
        share: 0,
        previous: 10_000,
        change: -1,
      },
    ])
  })

  it('breaks ties by key without a comparison', () => {
    const view = buildView(
      data({
        donations: [
          donation({ date: '2026-12-02', source: 'b' }),
          donation({ date: '2026-12-02', source: 'a' }),
        ],
      }),
      state({ period: 'mtd', compare: 'none' }),
      { today: TODAY },
    )
    expect(view.breakdown.rows.map((r) => r.key)).toEqual(['a', 'b'])
  })

  it('accepts custom freshness thresholds', () => {
    const view = buildView(data(), state(), {
      today: TODAY,
      thresholds: { automaticHours: 1, manualDays: 1, quietDays: 1 },
    })
    expect(view.sources.states.every((s) => s.status === 'stale')).toBe(true)
  })
})
