import { describe, expect, it, vi } from 'vitest'
import {
  EMPTY_FX,
  FRANKFURTER_URL,
  buildFxTable,
  fetchFxTable,
  rateOn,
  toUsdCents,
  yearChunks,
  type FetchFn,
} from '../src/fx'

const table = buildFxTable({
  '2026-01-05': { EUR: 0.9, GBP: 0.8 },
  '2026-01-02': { EUR: 0.8 },
  '2026-01-06': { EUR: 1.0 },
})

describe('rateOn', () => {
  it('uses the rate of the day, or the last one before it', () => {
    expect(rateOn(table, 'EUR', '2026-01-05')).toBe(0.9)
    expect(rateOn(table, 'EUR', '2026-01-04')).toBe(0.8)
    expect(rateOn(table, 'EUR', '2026-02-01')).toBe(1.0)
  })

  it('uses the first rate for dates before the series', () => {
    expect(rateOn(table, 'EUR', '2025-12-01')).toBe(0.8)
  })

  it('is null for an unknown currency or an empty series', () => {
    expect(rateOn(table, 'JPY', '2026-01-05')).toBeNull()
    expect(
      rateOn(
        { series: new Map([['XXX', { dates: [], rates: [] }]]) },
        'XXX',
        '2026-01-01',
      ),
    ).toBeNull()
  })
})

describe('toUsdCents', () => {
  it('passes US dollars through and converts others', () => {
    expect(toUsdCents(table, 'USD', '2026-01-05', 1234)).toBe(1234)
    expect(toUsdCents(table, 'EUR', '2026-01-05', 900)).toBe(1000)
    expect(toUsdCents(table, 'JPY', '2026-01-05', 900)).toBeNull()
  })
})

describe('yearChunks', () => {
  it('splits a range at year ends', () => {
    expect(yearChunks('2024-11-01', '2026-02-03')).toEqual([
      { from: '2024-11-01', to: '2024-12-31' },
      { from: '2025-01-01', to: '2025-12-31' },
      { from: '2026-01-01', to: '2026-02-03' },
    ])
  })

  it('stops on an invalid date', () => {
    expect(yearChunks('', '2026-01-01')).toEqual([])
  })
})

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status })

describe('fetchFxTable', () => {
  it('needs no request for US dollars alone', async () => {
    const fetchFn = vi.fn<FetchFn>()
    const result = await fetchFxTable(
      fetchFn,
      ['USD'],
      '2026-01-01',
      '2026-01-02',
    )
    expect(result._unsafeUnwrap()).toBe(EMPTY_FX)
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('requests each year once and merges the answers', async () => {
    const fetchFn = vi.fn<FetchFn>(async (url) =>
      url.includes('2025-12-25')
        ? json({ rates: { '2025-12-31': { EUR: 0.9 } } })
        : json({ rates: { '2026-01-02': { EUR: 0.8, GBP: 0.7 } } }),
    )
    const result = await fetchFxTable(
      fetchFn,
      ['GBP', 'EUR', 'USD', 'EUR'],
      '2026-01-01',
      '2026-01-03',
    )
    expect(fetchFn.mock.calls.map(([url]) => url)).toEqual([
      `${FRANKFURTER_URL}/2025-12-25..2025-12-31?base=USD&symbols=EUR,GBP`,
      `${FRANKFURTER_URL}/2026-01-01..2026-01-03?base=USD&symbols=EUR,GBP`,
    ])
    const fx = result._unsafeUnwrap()
    expect(rateOn(fx, 'EUR', '2026-01-01')).toBe(0.9)
    expect(rateOn(fx, 'EUR', '2026-01-02')).toBe(0.8)
    expect(rateOn(fx, 'GBP', '2026-01-03')).toBe(0.7)
  })

  it('reports a failed request', async () => {
    const result = await fetchFxTable(
      async () => Promise.reject(new Error('offline')),
      ['EUR'],
      '2026-01-10',
      '2026-01-11',
    )
    expect(result._unsafeUnwrapErr()).toEqual({
      type: 'fx',
      message: 'Exchange rate request failed: offline',
    })
  })

  it('reports a non-Error rejection', async () => {
    const result = await fetchFxTable(
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the case under test
      async () => Promise.reject('boom'),
      ['EUR'],
      '2026-01-10',
      '2026-01-11',
    )
    expect(result._unsafeUnwrapErr().message).toBe(
      'Exchange rate request failed: boom',
    )
  })

  it('reports an HTTP error', async () => {
    const result = await fetchFxTable(
      async () => json({}, 503),
      ['EUR'],
      '2026-01-10',
      '2026-01-11',
    )
    expect(result._unsafeUnwrapErr().message).toBe(
      'Exchange rate request failed with HTTP 503',
    )
  })

  it('reports a body that is not JSON', async () => {
    const result = await fetchFxTable(
      async () => new Response('<html>', { status: 200 }),
      ['EUR'],
      '2026-01-10',
      '2026-01-11',
    )
    expect(result._unsafeUnwrapErr().message).toBe(
      'Exchange rate response was not JSON',
    )
  })

  it('reports an unexpected shape', async () => {
    const result = await fetchFxTable(
      async () => json({ rates: { '2026-01-10': { EUR: -1 } } }),
      ['EUR'],
      '2026-01-10',
      '2026-01-11',
    )
    expect(result._unsafeUnwrapErr().message).toBe(
      'Exchange rate response had an unexpected shape',
    )
  })
})
