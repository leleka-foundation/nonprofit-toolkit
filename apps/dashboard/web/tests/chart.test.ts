import { MESSAGES } from '@donations-etl/dashboard'
import { describe, expect, it } from 'vitest'
import { CHART_PAD, bucketAt, chartSvg, geometry, niceScale } from '../chart'
import { donation, view } from './fixtures'

describe('niceScale', () => {
  it('rounds the top to a clean step', () => {
    expect(niceScale(0)).toEqual({ max: 1, ticks: [0] })
    expect(niceScale(950)).toEqual({
      max: 1000,
      ticks: [0, 250, 500, 750, 1000],
    })
    expect(niceScale(3_700_000)).toEqual({
      max: 4_000_000,
      ticks: [0, 1_000_000, 2_000_000, 3_000_000, 4_000_000],
    })
    expect(niceScale(130).max).toBe(150)
  })
})

describe('geometry and bucketAt', () => {
  it('sizes bands and caps bars at 24px', () => {
    const g = geometry(568, 300, 10)
    expect(g.plotWidth).toBe(500)
    expect(g.band).toBe(50)
    expect(g.barWidth).toBe(24)
    expect(geometry(10, 10, 0)).toMatchObject({
      plotWidth: 1,
      plotHeight: 1,
      barWidth: 1,
    })
  })

  it('clamps the bucket under a position', () => {
    const g = geometry(568, 300, 10)
    expect(bucketAt(CHART_PAD.left + 75, g, 10)).toBe(1)
    expect(bucketAt(0, g, 10)).toBe(0)
    expect(bucketAt(10_000, g, 10)).toBe(9)
  })
})

describe('chartSvg', () => {
  const m = MESSAGES.en

  it('draws stacked bars, axis ticks and the comparison line', () => {
    const svg = chartSvg(view(), 800, 300, m, 'en')
    expect(svg).toContain('role="img"')
    expect(svg).toContain('class="bar s')
    expect(svg).toContain('<polyline class="cmp"')
    expect(svg).toContain('class="cmp-dot"')
    expect(svg).toContain('>Dec 1<')
    expect(svg).not.toContain(' ordinal')
  })

  it('stacks several series in one bucket with gaps', () => {
    const v = view(
      {},
      {
        donations: [
          donation({ date: '2026-12-02', source: 'givebutter', gross: 50_000 }),
          donation({ date: '2026-12-02', source: 'paypal', gross: 40_000 }),
          donation({ date: '2026-12-02', source: 'wise', gross: 1 }),
        ],
      },
    )
    const svg = chartSvg(v, 800, 300, m, 'en')
    expect(svg.match(/class="bar s/g)).toHaveLength(2)
    expect(svg).toContain('Q')
  })

  it('leaves out the comparison and its dots when not needed', () => {
    expect(
      chartSvg(view({ compare: 'none' }), 800, 300, m, 'en'),
    ).not.toContain('cmp')
    const many = chartSvg(
      view({ period: 'last90', granularity: 'day' }),
      800,
      300,
      m,
      'en',
    )
    expect(many).toContain('<polyline class="cmp"')
    expect(many).not.toContain('cmp-dot')
  })

  it('marks ordinal dimensions and draws an empty view', () => {
    expect(chartSvg(view({ dimension: 'size' }), 800, 300, m, 'en')).toContain(
      'chart-svg ordinal',
    )
    const empty = chartSvg(
      view({ period: 'custom', from: '2020-01-01', to: '2020-01-05' }),
      800,
      300,
      m,
      'en',
    )
    expect(empty).not.toContain('class="bar')
  })
})
