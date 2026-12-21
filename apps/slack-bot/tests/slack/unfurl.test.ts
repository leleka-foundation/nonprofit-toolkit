import {
  DEFAULT_STATE,
  buildView,
  type DashboardService,
  type DashboardView,
} from '@donations-etl/dashboard'
import { errAsync, okAsync } from 'neverthrow'
import pino from 'pino'
import { describe, expect, it, vi } from 'vitest'
import { handleLinkShared, type UnfurlFn } from '../../src/slack/unfurl'

const view: DashboardView = buildView(
  {
    donations: [
      {
        date: '2026-12-02',
        source: 'paypal',
        currency: 'USD',
        gross: 10_000,
        net: 9_000,
        recurring: null,
        campaign: null,
        channel: null,
        donorKey: null,
      },
    ],
    unconverted: [],
    fxError: null,
    earliest: '2026-01-01',
    sources: [],
    runs: [],
    loadedAt: '2026-12-21T14:00:00Z',
  },
  { ...DEFAULT_STATE, period: 'mtd' },
  { today: '2026-12-21' },
)

const logger = pino({ level: 'silent' })
const DASH = 'https://dash.example.com'

function service(fail = false): DashboardService {
  return {
    getData: vi.fn<DashboardService['getData']>(),
    getView: vi.fn<DashboardService['getView']>(() =>
      fail ? errAsync({ type: 'query', message: 'down' }) : okAsync(view),
    ),
  }
}

const event = (urls: string[], extra = {}) => ({
  channel: 'C1',
  message_ts: '1.2',
  links: urls.map((url) => ({ url, domain: new URL(url).host })),
  ...extra,
})

describe('handleLinkShared', () => {
  it('previews dashboard links in the message', async () => {
    const unfurl = vi.fn<UnfurlFn>(async () => ({}))
    const svc = service()
    const url = `${DASH}/?p=mtd&lang=uk`
    await handleLinkShared(
      event([url, 'https://other.example.com/x']),
      unfurl,
      {
        dashboardUrl: DASH,
        service: svc,
        logger,
      },
    )
    expect(svc.getView).toHaveBeenCalledWith(
      expect.objectContaining({ period: 'mtd', lang: 'uk' }),
    )
    const args = unfurl.mock.calls[0]?.[0]
    expect(args).toMatchObject({ channel: 'C1', ts: '1.2' })
    expect(Object.keys(args?.unfurls ?? {})).toEqual([url])
    expect(JSON.stringify(args?.unfurls)).toContain('Пожертви')
  })

  it('answers composer previews by unfurl id, in English by default', async () => {
    const unfurl = vi.fn<UnfurlFn>(async () => ({}))
    await handleLinkShared(
      event([`${DASH}/`], { unfurl_id: 'U1', source: 'composer' }),
      unfurl,
      { dashboardUrl: DASH, service: service(), logger },
    )
    const args = unfurl.mock.calls[0]?.[0]
    expect(args).toMatchObject({ unfurl_id: 'U1', source: 'composer' })
    expect(JSON.stringify(args?.unfurls)).toContain('Donations')
  })

  it('falls back to the message for other sources', async () => {
    const unfurl = vi.fn<UnfurlFn>(async () => ({}))
    for (const source of ['conversations_history', 'other']) {
      await handleLinkShared(
        event([`${DASH}/`], { unfurl_id: 'U1', source }),
        unfurl,
        {
          dashboardUrl: DASH,
          service: service(),
          logger,
        },
      )
    }
    expect(unfurl.mock.calls[0]?.[0]).toMatchObject({
      unfurl_id: 'U1',
      source: 'conversations_history',
    })
    expect(unfurl.mock.calls[1]?.[0]).toMatchObject({
      channel: 'C1',
      ts: '1.2',
    })
  })

  it('does nothing without dashboard links or data', async () => {
    const unfurl = vi.fn<UnfurlFn>(async () => ({}))
    await handleLinkShared(event(['https://other.example.com/']), unfurl, {
      dashboardUrl: DASH,
      service: service(),
      logger,
    })
    await handleLinkShared(event([`${DASH}/`]), unfurl, {
      dashboardUrl: DASH,
      service: service(true),
      logger,
    })
    expect(unfurl).not.toHaveBeenCalled()
  })

  it('logs when Slack refuses the preview', async () => {
    const warn = vi.spyOn(logger, 'warn')
    for (const cause of [new Error('missing_scope'), 'nope']) {
      await handleLinkShared(
        event([`${DASH}/`]),
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- a non-Error rejection is one of the cases
        async () => Promise.reject(cause),
        { dashboardUrl: DASH, service: service(), logger },
      )
    }
    expect(warn).toHaveBeenCalledWith(
      { error: 'missing_scope' },
      'Slack refused the dashboard preview',
    )
  })
})
