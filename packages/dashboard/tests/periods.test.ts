import { DateTime } from 'luxon'
import { describe, expect, it } from 'vitest'
import {
  autoGranularity,
  bucketStart,
  buckets,
  comparisonRange,
  endOfYear,
  iso,
  rangeDays,
  resolveRange,
  shiftDate,
} from '../src/periods'
import { DEFAULT_STATE, type Period } from '../src/state'

const TODAY = '2026-12-21'
const resolve = (
  period: Period,
  from: string | null = null,
  to: string | null = null,
) => resolveRange({ ...DEFAULT_STATE, period, from, to }, TODAY, '2015-10-06')

describe('resolveRange', () => {
  it.each([
    ['last7', '2026-12-15', '2026-12-22'],
    ['last30', '2026-11-22', '2026-12-22'],
    ['last90', '2026-09-23', '2026-12-22'],
    ['mtd', '2026-12-01', '2026-12-22'],
    ['qtd', '2026-10-01', '2026-12-22'],
    ['ytd', '2026-01-01', '2026-12-22'],
    ['lastMonth', '2026-11-01', '2026-12-01'],
    ['lastQuarter', '2026-07-01', '2026-10-01'],
    ['lastYear', '2025-01-01', '2026-01-01'],
    ['last12m', '2026-01-01', '2026-12-22'],
    ['all', '2015-10-06', '2026-12-22'],
  ] as const)('%s', (period, from, to) => {
    expect(resolve(period)).toEqual({ from, to })
  })

  it('uses custom dates, end included', () => {
    expect(resolve('custom', '2026-02-01', '2026-02-28')).toEqual({
      from: '2026-02-01',
      to: '2026-03-01',
    })
  })

  it('falls back to today for a custom period without dates', () => {
    expect(resolve('custom')).toEqual({ from: TODAY, to: '2026-12-22' })
  })

  it('starts all time today when there is no earlier donation', () => {
    expect(
      resolveRange({ ...DEFAULT_STATE, period: 'all' }, TODAY, '2027-01-01'),
    ).toEqual({ from: TODAY, to: '2026-12-22' })
  })
})

describe('comparisonRange', () => {
  const range = { from: '2026-12-01', to: '2026-12-22' }

  it('is null without a comparison or for all time', () => {
    expect(comparisonRange('mtd', 'none', range)).toBeNull()
    expect(comparisonRange('all', 'yoy', range)).toBeNull()
  })

  it('shifts a year back for year over year', () => {
    expect(comparisonRange('mtd', 'yoy', range)).toEqual({
      from: '2025-12-01',
      to: '2025-12-22',
    })
  })

  it.each([
    ['mtd', { from: '2026-11-01', to: '2026-11-22' }],
    ['lastMonth', { from: '2026-11-01', to: '2026-11-22' }],
    ['qtd', { from: '2026-09-01', to: '2026-09-22' }],
    ['lastQuarter', { from: '2026-09-01', to: '2026-09-22' }],
    ['ytd', { from: '2025-12-01', to: '2025-12-22' }],
    ['lastYear', { from: '2025-12-01', to: '2025-12-22' }],
    ['last12m', { from: '2025-12-01', to: '2025-12-22' }],
    ['last30', { from: '2026-11-10', to: '2026-12-01' }],
    ['custom', { from: '2026-11-10', to: '2026-12-01' }],
  ] as const)('previous period for %s', (period, expected) => {
    expect(comparisonRange(period, 'prev', range)).toEqual(expected)
  })

  it('clamps month ends', () => {
    expect(
      comparisonRange('lastMonth', 'prev', {
        from: '2026-03-01',
        to: '2026-03-31',
      }),
    ).toEqual({ from: '2026-02-01', to: '2026-02-28' })
  })
})

describe('autoGranularity', () => {
  it.each([
    [{ from: '2026-12-01', to: '2026-12-22' }, 'day'],
    [{ from: '2026-10-01', to: '2026-12-02' }, 'day'],
    [{ from: '2026-07-01', to: '2026-12-22' }, 'week'],
    [{ from: '2025-01-01', to: '2026-12-22' }, 'month'],
    [{ from: '2015-01-01', to: '2026-12-22' }, 'quarter'],
  ] as const)('%o -> %s', (range, expected) => {
    expect(autoGranularity(range)).toBe(expected)
  })
})

describe('bucketStart', () => {
  it.each([
    ['day', '2026-12-17'],
    ['week', '2026-12-14'],
    ['month', '2026-12-01'],
    ['quarter', '2026-10-01'],
    ['year', '2026-01-01'],
  ] as const)('%s', (granularity, expected) => {
    expect(bucketStart('2026-12-17', granularity)).toBe(expected)
  })
})

describe('buckets', () => {
  it('clamps the first and last bucket and flags them partial', () => {
    expect(buckets({ from: '2026-11-15', to: '2027-01-10' }, 'month')).toEqual([
      {
        from: '2026-11-15',
        to: '2026-12-01',
        start: '2026-11-01',
        partial: true,
      },
      {
        from: '2026-12-01',
        to: '2027-01-01',
        start: '2026-12-01',
        partial: false,
      },
      {
        from: '2027-01-01',
        to: '2027-01-10',
        start: '2027-01-01',
        partial: true,
      },
    ])
  })

  it('handles each granularity', () => {
    const range = { from: '2026-01-01', to: '2027-01-01' }
    expect(buckets(range, 'day')).toHaveLength(365)
    expect(buckets(range, 'week')).toHaveLength(53)
    expect(buckets(range, 'quarter')).toHaveLength(4)
    expect(buckets(range, 'year')).toEqual([
      {
        from: '2026-01-01',
        to: '2027-01-01',
        start: '2026-01-01',
        partial: false,
      },
    ])
  })

  it('is empty for an empty range', () => {
    expect(buckets({ from: '2026-01-01', to: '2026-01-01' }, 'day')).toEqual([])
  })
})

describe('date helpers', () => {
  it('shifts, counts and formats dates', () => {
    expect(shiftDate('2026-03-31', { months: -1 })).toBe('2026-02-28')
    expect(rangeDays({ from: '2026-01-01', to: '2026-02-01' })).toBe(31)
    expect(endOfYear('2026-05-05')).toBe('2026-12-31')
    expect(iso(DateTime.fromISO('nope'))).toBe('')
  })
})
