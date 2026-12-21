import { errAsync, okAsync } from 'neverthrow'
import { describe, expect, it, vi } from 'vitest'
import type { FxLoader, QueryRunner } from '../src/data'
import { EMPTY_FX } from '../src/fx'
import { createDashboardService, todayIn } from '../src/service'
import { DEFAULT_STATE } from '../src/state'

const CONFIG = {
  projectId: 'p',
  datasetRaw: 'r',
  datasetCanon: 'c',
  timeZone: 'America/Los_Angeles',
}

function setup(fail = false) {
  let now = new Date('2026-12-21T14:00:00Z')
  let calls = 0
  const runQuery = vi.fn<QueryRunner>((sql) => {
    if (sql.includes('FARM_FINGERPRINT')) calls += 1
    if (fail) return errAsync({ type: 'query', message: 'down' })
    if (sql.includes('FARM_FINGERPRINT')) {
      return okAsync([
        {
          date: '2026-12-20',
          source: 'givebutter',
          currency: 'USD',
          amount_cents: 100 * calls,
          net_amount_cents: 90,
          recurring: null,
          campaign: null,
          channel: null,
          donor_key: null,
        },
      ])
    }
    return okAsync([])
  })
  const loadFx = vi.fn<FxLoader>(() => okAsync(EMPTY_FX))
  const service = createDashboardService({
    config: CONFIG,
    runQuery,
    loadFx,
    clock: () => now,
    ttlMs: 60_000,
  })
  return {
    service,
    runQuery,
    loads: () => calls,
    advance: (ms: number) => {
      now = new Date(now.getTime() + ms)
    },
  }
}

describe('todayIn', () => {
  it('uses the time zone, or empty for an invalid one', () => {
    const now = new Date('2026-12-21T05:00:00Z')
    expect(todayIn(now, 'America/Los_Angeles')).toBe('2026-12-20')
    expect(todayIn(now, 'UTC')).toBe('2026-12-21')
    expect(todayIn(now, 'Not/AZone')).toBe('')
  })
})

describe('createDashboardService', () => {
  it('loads once and serves views from memory', async () => {
    const { service, loads } = setup()
    const [a, b] = await Promise.all([
      service.getView(DEFAULT_STATE),
      service.getView({ ...DEFAULT_STATE, period: 'mtd' }),
    ])
    expect(loads()).toBe(1)
    expect(a._unsafeUnwrap().totals.amount).toBe(100)
    expect(b._unsafeUnwrap().today).toBe('2026-12-21')
  })

  it('serves the old copy while reloading after the time to live', async () => {
    const { service, loads, advance } = setup()
    await service.getData()
    advance(61_000)
    const stale = await service.getData()
    expect(stale._unsafeUnwrap().donations[0]?.gross).toBe(100)
    expect(loads()).toBe(2)
    await vi.waitFor(async () => {
      const fresh = await service.getData()
      expect(fresh._unsafeUnwrap().donations[0]?.gross).toBe(200)
    })
  })

  it('reports a failed first load and tries again next time', async () => {
    const { service, loads } = setup(true)
    expect(
      (await service.getView(DEFAULT_STATE))._unsafeUnwrapErr().message,
    ).toBe('down')
    await service.getData()
    expect(loads()).toBe(2)
  })
})
