import type { DashboardData, Donation } from '../src/data'

export function donation(overrides: Partial<Donation> = {}): Donation {
  return {
    date: '2026-12-01',
    source: 'givebutter',
    currency: 'USD',
    gross: 10_000,
    net: 9_500,
    recurring: false,
    campaign: null,
    channel: 'credit_card',
    donorKey: 'donor-1',
    ...overrides,
  }
}

export function data(overrides: Partial<DashboardData> = {}): DashboardData {
  return {
    donations: [],
    unconverted: [],
    fxError: null,
    earliest: '2024-01-01',
    sources: [
      {
        source: 'givebutter',
        lastEventDate: '2026-12-20',
        lastLoadedAt: '2026-12-20T17:00:00Z',
        events: 3,
      },
      {
        source: 'paypal',
        lastEventDate: '2026-12-19',
        lastLoadedAt: '2026-12-20T17:00:00Z',
        events: 2,
      },
    ],
    runs: [
      {
        startedAt: '2026-12-20T17:00:00Z',
        status: 'succeeded',
        mode: 'daily',
        sources: ['givebutter', 'paypal'],
      },
    ],
    loadedAt: '2026-12-21T14:00:00Z',
    ...overrides,
  }
}
