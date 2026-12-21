import { DEFAULT_STATE, MESSAGES } from '@donations-etl/dashboard'
import { describe, expect, it } from 'vitest'
import { esc } from '../html'
import {
  delta,
  rangeText,
  renderBreakdown,
  renderChartCard,
  renderContent,
  renderDataState,
  renderError,
  renderFooter,
  renderKpis,
  renderMonths,
  renderNotes,
  renderShell,
  renderSourcePicker,
  renderYears,
  type UiState,
} from '../render'
import { donation, plain, view } from './fixtures'

const en = MESSAGES.en
const uk = MESSAGES.uk
const UI: UiState = {
  theme: 'system',
  chartMode: 'chart',
  breakdownAll: false,
  monthsAll: false,
}

describe('esc', () => {
  it('escapes markup', () => {
    expect(esc(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    )
  })
})

describe('renderShell', () => {
  it('renders the header and filters with the state selected', () => {
    const html = renderShell(
      en,
      'en',
      { ...DEFAULT_STATE, period: 'ytd', measure: 'net' },
      { ...UI, theme: 'dark' },
      ['paypal'],
    )
    expect(html).toContain('<option value="ytd" selected>Year to date</option>')
    expect(html).toContain('data-value="net" aria-pressed="true"')
    expect(html).toContain('data-value="dark" aria-pressed="true"')
    expect(html).toContain('data-value="en" aria-pressed="true"')
    expect(html).toContain('data-form="custom" hidden')
  })

  it('shows the custom range for a custom period, in Ukrainian', () => {
    const html = renderShell(
      uk,
      'uk',
      {
        ...DEFAULT_STATE,
        period: 'custom',
        from: '2026-01-01',
        to: '2026-02-01',
      },
      UI,
      [],
    )
    expect(html).not.toContain('data-form="custom" hidden')
    expect(html).toContain('value="2026-01-01"')
    expect(html).toContain('Копіювати посилання')
  })
})

describe('renderSourcePicker', () => {
  it('summarizes the selection', () => {
    const all = renderSourcePicker(en, 'en', DEFAULT_STATE, ['paypal', 'wise'])
    expect(all).toContain('<summary>All sources</summary>')
    expect(all).toContain('data-action="all-sources" disabled')
    const two = renderSourcePicker(
      en,
      'en',
      { ...DEFAULT_STATE, sources: ['paypal', 'check_deposits'] },
      ['paypal'],
    )
    expect(two).toContain('<summary>PayPal, Checks</summary>')
    expect(two).toContain('value="paypal" checked')
    const three = renderSourcePicker(
      en,
      'en',
      { ...DEFAULT_STATE, sources: ['a', 'b', 'c'] },
      [],
    )
    expect(three).toContain('<summary>3 sources</summary>')
  })
})

describe('delta', () => {
  it('pairs the color with an arrow and a sign', () => {
    expect(delta(0.25, 'en')).toContain('delta up')
    expect(delta(0.25, 'en')).toContain('▲')
    expect(delta(-0.25, 'en')).toContain('delta down')
    expect(delta(0, 'en')).toContain('delta flat')
    expect(delta(null, 'en')).toBe('<span class="delta flat">–</span>')
  })
})

describe('renderKpis', () => {
  it('shows totals against the comparison', () => {
    const html = plain(renderKpis(view(), en, 'en'))
    expect(html).toContain('$400')
    expect(html).toContain('vs same time last year · $420')
    expect(html).toContain(
      'title="Counted where the source identifies the donor"',
    )
  })

  it('says when there is no comparison and handles an empty period', () => {
    const html = renderKpis(
      view({
        compare: 'none',
        period: 'custom',
        from: '2020-01-01',
        to: '2020-01-02',
      }),
      en,
      'en',
    )
    expect(html).toContain('No comparison')
    expect(html).toContain('<p class="tile-value">–</p>')
    const prev = renderKpis(view({ compare: 'prev', measure: 'net' }), en, 'en')
    expect(prev).toContain('Raised after fees')
    expect(prev).toContain('vs previous period')
  })
})

describe('renderChartCard', () => {
  it('holds the chart, legend and controls', () => {
    const html = renderChartCard(view(), en, 'en', UI)
    expect(html).toContain('id="chart"')
    expect(html).toContain(
      '<i class="line-key" aria-hidden="true"></i>Same time last year',
    )
    expect(html).toContain('<option value="source" selected>Source</option>')
  })

  it('shows a table instead of the chart', () => {
    const html = plain(
      renderChartCard(view(), en, 'en', { ...UI, chartMode: 'table' }),
    )
    expect(html).toContain('<table class="data">')
    expect(html).toContain('Dec 1, 2026')
    const noCmp = renderChartCard(
      view({ compare: 'none', dimension: 'size' }),
      en,
      'en',
      { ...UI, chartMode: 'table' },
    )
    expect(noCmp).not.toContain('Same time last year')
    expect(noCmp).toContain('sw s2 ord')
  })

  it('shows a dash where the comparison has no matching bucket', () => {
    const v = view(
      { period: 'custom', from: '2024-02-01', to: '2024-03-01' },
      { donations: [donation({ date: '2024-02-10' })] },
    )
    const html = renderChartCard(v, en, 'en', { ...UI, chartMode: 'table' })
    expect(html).toContain('<td class="num">–</td>')
  })

  it('says when there is nothing to draw', () => {
    const html = renderChartCard(
      view({
        compare: 'none',
        period: 'custom',
        from: '2020-01-01',
        to: '2020-01-02',
      }),
      en,
      'en',
      UI,
    )
    expect(html).toContain('No donations in this period')
    const both = renderChartCard(
      view({ period: 'custom', from: '2020-01-01', to: '2020-01-02' }),
      en,
      'en',
      UI,
    )
    expect(both).toContain('No donations in this period')
  })
})

describe('renderBreakdown', () => {
  const many = Array.from({ length: 12 }, (_, i) =>
    donation({
      date: '2026-12-02',
      campaign: `Campaign ${i}`,
      gross: 1000 * (i + 1),
    }),
  )

  it('lists the top rows and offers the rest', () => {
    const v = view({ dimension: 'campaign' }, { donations: many })
    const short = renderBreakdown(v, en, 'en', UI)
    expect(short.match(/class="brow"/g)).toHaveLength(10)
    expect(short).toContain('Show all 12')
    const long = renderBreakdown(v, en, 'en', { ...UI, breakdownAll: true })
    expect(long.match(/class="brow"/g)).toHaveLength(12)
    expect(long).toContain('Show fewer')
  })

  it('uses the ordered palette for gift sizes', () => {
    expect(
      renderBreakdown(view({ dimension: 'size' }), en, 'en', UI),
    ).toContain('fill s2 ord')
  })

  it('escapes names and handles empty and comparison-free views', () => {
    const v = view(
      { dimension: 'campaign', compare: 'none' },
      { donations: [donation({ date: '2026-12-02', campaign: '<script>' })] },
    )
    const html = renderBreakdown(v, en, 'en', UI)
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toContain('with-change')
    expect(
      renderBreakdown(
        view({
          period: 'custom',
          from: '2020-01-01',
          to: '2020-01-02',
          compare: 'none',
        }),
        en,
        'en',
        UI,
      ),
    ).toContain('No donations')
    const zero = renderBreakdown(
      view({}, { donations: [donation({ date: '2025-12-02' })] }),
      en,
      'en',
      UI,
    )
    expect(zero).toContain('width="0"')
  })
})

describe('period tables', () => {
  it('renders months, marks the current one, and expands', () => {
    const v = view({ period: 'all' })
    const html = renderMonths(v, en, 'en', UI)
    expect(html).toContain('December 2026 · so far')
    expect(html).toContain('Show all 24')
    expect(renderMonths(v, en, 'en', { ...UI, monthsAll: true })).toContain(
      'Show fewer',
    )
    expect(renderMonths(view(), en, 'en', UI)).not.toContain('Show all')
  })

  it('renders years', () => {
    const html = renderYears(view(), en, 'en')
    expect(html).toContain('2026 · so far')
    expect(html).toContain('>2025<')
  })
})

describe('renderDataState', () => {
  it('shows how each source loads and whether it is current', () => {
    const html = renderDataState(view(), en, 'en')
    expect(html).toContain('Daily load succeeded 21 hours ago')
    expect(html).toContain('badge automatic')
    expect(html).toContain('badge manual')
    expect(html).toContain('Out of date')
    expect(html).toContain('No recent donations')
  })

  it('shows a failed or missing daily load', () => {
    const failed = view(
      {},
      {
        runs: [
          {
            startedAt: '2026-12-21T10:00:00Z',
            status: 'failed',
            mode: 'daily',
            sources: [],
          },
        ],
      },
    )
    expect(renderDataState(failed, en, 'en')).toContain(
      'Daily load failed 4 hours ago',
    )
    expect(renderDataState(view({}, { runs: [] }), en, 'en')).toContain(
      'No daily load in the last 30 days',
    )
  })
})

describe('renderNotes', () => {
  it('warns about exchange rates', () => {
    expect(renderNotes(view(), en)).toBe('')
    expect(
      renderNotes(
        view(
          {},
          { fxError: 'down', unconverted: [{ currency: 'EUR', gifts: 2 }] },
        ),
        en,
      ),
    ).toContain('Exchange rates are unavailable')
    expect(
      renderNotes(
        view({}, { unconverted: [{ currency: 'XYZ', gifts: 2 }] }),
        en,
      ),
    ).toContain('XYZ (2)')
  })
})

describe('page pieces', () => {
  it('renders the whole content, range, footer and error', () => {
    expect(renderContent(view(), en, 'en', UI)).toContain('class="kpis"')
    expect(plain(rangeText(view(), en, 'en'))).toBe(
      'Dec 1 – 21, 2026 · vs Dec 1 – 21, 2025',
    )
    expect(plain(rangeText(view({ compare: 'none' }), en, 'en'))).toBe(
      'Dec 1 – 21, 2026',
    )
    expect(plain(renderFooter(view(), en, 'en'))).toContain(
      'Data as of Dec 21, 2026',
    )
    expect(renderError(en)).toContain('data-action="retry"')
  })
})
