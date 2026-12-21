import { describe, expect, it } from 'vitest'
import { buildSlackUnfurl, isDashboardLink, slackEscape } from '../src/slack'
import { DEFAULT_STATE } from '../src/state'
import { buildView } from '../src/view'
import { data, donation } from './fixtures'

const view = (overrides = {}) =>
  buildView(
    data({
      donations: [
        donation({ date: '2026-12-02', gross: 150_000, source: 'paypal' }),
        donation({
          date: '2026-12-03',
          gross: 50_000,
          source: 'givebutter',
          campaign: '<b>&',
        }),
        donation({ date: '2025-12-03', gross: 100_000 }),
      ],
    }),
    { ...DEFAULT_STATE, period: 'mtd', ...overrides },
    { today: '2026-12-21' },
  )

describe('isDashboardLink', () => {
  it('matches the dashboard host only', () => {
    expect(
      isDashboardLink(
        'https://dash.example.com/?p=ytd',
        'https://dash.example.com',
      ),
    ).toBe(true)
    expect(
      isDashboardLink('https://other.example.com/', 'https://dash.example.com'),
    ).toBe(false)
    expect(isDashboardLink('not a url', 'https://dash.example.com')).toBe(false)
  })
})

describe('slackEscape', () => {
  it('escapes markup characters', () => {
    expect(slackEscape('<a> & b')).toBe('&lt;a&gt; &amp; b')
  })
})

describe('buildSlackUnfurl', () => {
  it('summarizes the view in English', () => {
    const { blocks } = buildSlackUnfurl(view(), 'en')
    expect(
      JSON.parse(JSON.stringify(blocks).replace(/[\u00a0\u2009\u202f]/g, ' ')),
    ).toEqual([
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: '*Donations · Month to date*\nDec 1 – 21, 2026 · All sources',
        },
      },
      {
        type: 'section',
        fields: [
          {
            type: 'mrkdwn',
            text: '*Raised*\n$2,000 (+100% vs same time last year)',
          },
          { type: 'mrkdwn', text: '*Gifts*\n2' },
          { type: 'mrkdwn', text: '*Donors*\n1' },
          { type: 'mrkdwn', text: '*Average gift*\n$1,000' },
        ],
      },
      {
        type: 'context',
        elements: [
          {
            type: 'mrkdwn',
            text: 'By source: PayPal $1,500 · Givebutter $500',
          },
        ],
      },
      {
        type: 'context',
        elements: [{ type: 'mrkdwn', text: 'Data as of Dec 21, 2026' }],
      },
    ])
  })

  it('names the previous period, filters, escaped keys and stale sources', () => {
    const v = view({
      compare: 'prev',
      sources: ['givebutter'],
      dimension: 'campaign',
    })
    const stale = {
      ...v,
      sources: {
        ...v.sources,
        states: v.sources.states.map((s) => ({
          ...s,
          status: 'stale' as const,
        })),
      },
    }
    const { blocks } = buildSlackUnfurl(stale, 'uk')
    const text = JSON.stringify(blocks)
    expect(text).toContain('Givebutter')
    expect(text).toContain('попередній період')
    expect(text).toContain('&lt;b&gt;&amp;')
    expect(text).toContain('Застарілі: 2')
  })

  it('handles no comparison and no gifts', () => {
    const { blocks } = buildSlackUnfurl(
      view({ compare: 'none', period: 'last7', sources: ['wise'] }),
      'en',
    )
    expect(blocks).toHaveLength(3)
    expect(JSON.stringify(blocks)).toContain('*Average gift*\\n–')
    expect(JSON.stringify(blocks)).toContain('*Raised*\\n$0"')
  })
})
