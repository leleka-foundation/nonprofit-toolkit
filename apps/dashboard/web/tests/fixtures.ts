import {
  DEFAULT_STATE,
  buildView,
  type DashboardData,
  type DashboardView,
  type Donation,
  type ViewState,
} from '@donations-etl/dashboard'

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
    donorKey: 'd1',
    ...overrides,
  }
}

export const DONATIONS: Donation[] = [
  donation({
    date: '2026-12-01',
    source: 'givebutter',
    gross: 10_000,
    recurring: true,
  }),
  donation({
    date: '2026-12-15',
    source: 'paypal',
    gross: 30_000,
    donorKey: 'd2',
  }),
  donation({ date: '2026-11-10', source: 'givebutter', gross: 5_000 }),
  donation({
    date: '2025-12-05',
    source: 'givebutter',
    gross: 40_000,
    donorKey: 'd3',
  }),
  donation({
    date: '2025-12-06',
    source: 'paypal',
    gross: 2_000,
    donorKey: 'd3',
  }),
]

export function data(overrides: Partial<DashboardData> = {}): DashboardData {
  return {
    donations: DONATIONS,
    unconverted: [],
    fxError: null,
    earliest: '2025-01-01',
    sources: [
      {
        source: 'givebutter',
        lastEventDate: '2026-12-15',
        lastLoadedAt: '2026-12-20T17:00:00Z',
        events: 3,
      },
      {
        source: 'paypal',
        lastEventDate: '2026-12-15',
        lastLoadedAt: '2026-12-20T17:00:00Z',
        events: 2,
      },
      {
        source: 'venmo',
        lastEventDate: '2025-06-01',
        lastLoadedAt: '2025-06-02T00:00:00Z',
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
    ],
    loadedAt: '2026-12-21T14:00:00Z',
    ...overrides,
  }
}

export function view(
  state: Partial<ViewState> = {},
  dataOverrides: Partial<DashboardData> = {},
): DashboardView {
  return buildView(
    data(dataOverrides),
    { ...DEFAULT_STATE, period: 'mtd', ...state },
    {
      today: '2026-12-21',
    },
  )
}

/** ICU spacing differs between runtimes; compare with plain spaces. */
export const plain = (s: string): string =>
  s.replace(/[\u00a0\u2009\u202f]/g, ' ')
