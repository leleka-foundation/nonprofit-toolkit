/**
 * The "over time" chart: stacked columns per series with the comparison
 * period as a dashed line. Rendered as an SVG string; the page adds hover.
 */
import {
  bucketLabel,
  moneyCompact,
  type DashboardView,
  type Lang,
  type Messages,
} from '@donations-etl/dashboard/client'
import { esc } from './html'

export const CHART_PAD = { top: 12, right: 12, bottom: 28, left: 56 }
const MAX_BAR = 24
const GAP = 2
const RADIUS = 4

/** A round axis maximum and its ticks: 0, step, 2·step, … */
export function niceScale(
  max: number,
  ticks = 4,
): { max: number; ticks: number[] } {
  if (max <= 0) return { max: 1, ticks: [0] }
  const raw = max / ticks
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = Math.min(
    ...[1, 2, 2.5, 5, 10].map((f) => f * magnitude).filter((s) => s >= raw),
  )
  const top = Math.ceil(max / step) * step
  return {
    max: top,
    ticks: Array.from(
      { length: Math.round(top / step) + 1 },
      (_, i) => i * step,
    ),
  }
}

export interface Geometry {
  width: number
  height: number
  plotWidth: number
  plotHeight: number
  band: number
  barWidth: number
}

export function geometry(width: number, height: number, n: number): Geometry {
  const plotWidth = Math.max(1, width - CHART_PAD.left - CHART_PAD.right)
  const plotHeight = Math.max(1, height - CHART_PAD.top - CHART_PAD.bottom)
  const band = plotWidth / Math.max(1, n)
  const barWidth = Math.max(1, Math.min(MAX_BAR, band * 0.7))
  return { width, height, plotWidth, plotHeight, band, barWidth }
}

/** Index of the bucket under an x position in the SVG, clamped. */
export function bucketAt(x: number, g: Geometry, n: number): number {
  const i = Math.floor((x - CHART_PAD.left) / g.band)
  return Math.min(n - 1, Math.max(0, i))
}

/** A column whose top corners are rounded, square at the baseline. */
function topRounded(x: number, y: number, w: number, h: number): string {
  const r = Math.min(RADIUS, w / 2, h)
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
}

const round = (n: number): number => Math.round(n * 10) / 10

export function chartSvg(
  view: DashboardView,
  width: number,
  height: number,
  m: Messages,
  lang: Lang,
): string {
  const { buckets, series } = view.chart
  const n = buckets.length
  const g = geometry(width, height, n)
  const peak = Math.max(
    0,
    ...buckets.map((b) => Math.max(b.total, b.previous?.total ?? 0)),
  )
  const scale = niceScale(peak)
  const y = (v: number): number =>
    CHART_PAD.top + g.plotHeight - (Math.max(0, v) / scale.max) * g.plotHeight
  const baseline = CHART_PAD.top + g.plotHeight

  const grid = scale.ticks
    .map(
      (t) =>
        `<line class="grid" x1="${CHART_PAD.left}" x2="${width - CHART_PAD.right}" y1="${round(y(t))}" y2="${round(y(t))}"/>` +
        `<text class="tick" x="${CHART_PAD.left - 8}" y="${round(y(t)) + 4}" text-anchor="end">${esc(moneyCompact(t, lang))}</text>`,
    )
    .join('')

  // At most one x label per ~72px, always including the first.
  const every = Math.max(1, Math.ceil(n / Math.max(1, g.plotWidth / 72)))
  const labels = buckets
    .map((b, i) =>
      i % every === 0
        ? `<text class="tick" x="${round(CHART_PAD.left + g.band * (i + 0.5))}" y="${height - 8}" text-anchor="middle">${esc(bucketLabel(b.start, view.granularity, lang))}</text>`
        : '',
    )
    .join('')

  const bars = buckets
    .map((b, i) => {
      const x = round(CHART_PAD.left + g.band * i + (g.band - g.barWidth) / 2)
      const parts = series
        .map((s) => ({ slot: s.slot, value: b.values[s.key] ?? 0 }))
        .filter((p) => p.value > 0)
      let top = baseline
      const segments = parts
        .map((p, j) => {
          const h = baseline - y(p.value)
          const yTop = top - h
          top = yTop
          // A 2px surface gap separates stacked segments.
          return { slot: p.slot, yTop, visible: h - (j === 0 ? 0 : GAP) }
        })
        .filter((seg) => seg.visible > 0)
      return segments
        .map((seg, j) => {
          const d =
            j === segments.length - 1
              ? topRounded(
                  x,
                  round(seg.yTop),
                  round(g.barWidth),
                  round(seg.visible),
                )
              : `M${x},${round(seg.yTop + seg.visible)}V${round(seg.yTop)}H${round(x + g.barWidth)}V${round(seg.yTop + seg.visible)}Z`
          return `<path class="bar s${seg.slot}" d="${d}"/>`
        })
        .join('')
    })
    .join('')

  const points = buckets
    .map((b, i) =>
      b.previous === null
        ? null
        : {
            x: round(CHART_PAD.left + g.band * (i + 0.5)),
            y: round(y(b.previous.total)),
          },
    )
    .filter((p): p is { x: number; y: number } => p !== null)
  const comparison =
    points.length === 0
      ? ''
      : `<polyline class="cmp" points="${points.map((p) => `${p.x},${p.y}`).join(' ')}"/>` +
        (points.length <= 40
          ? points
              .map(
                (p) =>
                  `<circle class="cmp-dot" cx="${p.x}" cy="${p.y}" r="3"/>`,
              )
              .join('')
          : '')

  const title = esc(m.overTime)
  return `<svg class="chart-svg${view.breakdown.ordinal ? ' ordinal' : ''}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${title}">
<g>${grid}</g>
<line class="axis" x1="${CHART_PAD.left}" x2="${width - CHART_PAD.right}" y1="${baseline}" y2="${baseline}"/>
<rect class="hover-band" x="0" y="${CHART_PAD.top}" width="${round(g.band)}" height="${round(g.plotHeight)}" visibility="hidden"/>
<g>${bars}</g>
<g>${comparison}</g>
<g>${labels}</g>
</svg>`
}
