/**
 * HTML for every part of the page, as pure functions of the view, the text
 * and the page's own display settings.
 */
import {
  COMPARES,
  DIMENSIONS,
  GRANULARITIES,
  LOCALES,
  MEASURES,
  PERIODS,
  ago,
  bucketLabel,
  count,
  date,
  keyLabel,
  money,
  percent,
  range,
  signedPercent,
  type DashboardView,
  type Lang,
  type Messages,
  type PeriodRow,
  type Totals,
  type ViewState,
} from '@donations-etl/dashboard/client'
import { esc } from './html'

export type Theme = 'system' | 'light' | 'dark'

export interface UiState {
  theme: Theme
  chartMode: 'chart' | 'table'
  breakdownAll: boolean
  monthsAll: boolean
}

export const BREAKDOWN_ROWS = 10
export const MONTH_ROWS = 12

const option = (value: string, label: string, selected: boolean): string =>
  `<option value="${esc(value)}"${selected ? ' selected' : ''}>${esc(label)}</option>`

const pressed = (on: boolean): string =>
  `aria-pressed="${on ? 'true' : 'false'}"`

const ICONS: Record<Theme, string> = {
  system:
    '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="8" rx="1.5"/><path d="M6 14h4M8 11v3"/></svg>',
  light:
    '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3"/><path d="M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.6 11.6 13 13M3 13l1.4-1.4M11.6 4.4 13 3"/></svg>',
  dark: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 10.5A5.5 5.5 0 0 1 5.5 3a5.5 5.5 0 1 0 7.5 7.5Z"/></svg>',
}

const LINK_ICON =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.5 9.5 9.5 6.5M7 4.5l1-1a2.8 2.8 0 0 1 4 4l-1 1M9 11.5l-1 1a2.8 2.8 0 0 1-4-4l1-1"/></svg>'

/** The header and filter row. Rendered again only when the language changes. */
export function renderShell(
  m: Messages,
  lang: Lang,
  state: ViewState,
  ui: UiState,
  sources: string[],
): string {
  const themes = (['system', 'light', 'dark'] as const)
    .map(
      (t) =>
        `<button type="button" class="icon-btn" data-action="theme" data-value="${t}" ${pressed(ui.theme === t)} title="${esc(m.themes[t])}" aria-label="${esc(`${m.theme}: ${m.themes[t]}`)}">${ICONS[t]}</button>`,
    )
    .join('')
  const langs = (['en', 'uk'] as const)
    .map(
      (l) =>
        `<button type="button" data-action="lang" data-value="${l}" ${pressed(lang === l)} lang="${l}">${l === 'en' ? 'EN' : 'УК'}</button>`,
    )
    .join('')
  const custom = state.period === 'custom'
  return `
<header class="top">
  <div class="title">
    <h1>${esc(m.title)}</h1>
    <p class="sub" id="range-label">${esc(m.subtitle)}</p>
  </div>
  <div class="tools">
    <div class="seg" role="group" aria-label="${esc(m.language)}">${langs}</div>
    <div class="seg" role="group" aria-label="${esc(m.theme)}">${themes}</div>
    <button type="button" class="btn primary" data-action="copy">${LINK_ICON}<span>${esc(m.copyLink)}</span></button>
  </div>
</header>
<div class="filters" role="search">
  <label class="field">
    <span class="label">${esc(m.periodLabel)}</span>
    <select data-field="period">${PERIODS.map((p) => option(p, m.periods[p], p === state.period)).join('')}</select>
  </label>
  <form class="field custom-range" id="custom-range" data-form="custom"${custom ? '' : ' hidden'}>
    <label><span class="label">${esc(m.from)}</span><input type="date" name="from" value="${esc(state.from ?? '')}" required></label>
    <label><span class="label">${esc(m.to)}</span><input type="date" name="to" value="${esc(state.to ?? '')}" required></label>
    <button type="submit" class="btn">${esc(m.apply)}</button>
  </form>
  <label class="field">
    <span class="label">${esc(m.compareLabel)}</span>
    <select data-field="compare">${COMPARES.map((c) => option(c, m.compares[c], c === state.compare)).join('')}</select>
  </label>
  <div class="field">
    <span class="label" id="measure-label">${esc(m.measureLabel)}</span>
    <div class="seg" role="group" aria-labelledby="measure-label">${MEASURES.map(
      (x) =>
        `<button type="button" data-action="measure" data-value="${x}" ${pressed(state.measure === x)}>${esc(m.measures[x])}</button>`,
    ).join('')}</div>
  </div>
  ${renderSourcePicker(m, lang, state, sources)}
</div>
<main id="content" class="content"></main>
<footer class="foot" id="footer"></footer>
<div class="toast" id="toast" role="status" aria-live="polite"></div>`
}

export function renderSourcePicker(
  m: Messages,
  _lang: Lang,
  state: ViewState,
  sources: string[],
): string {
  const summary =
    state.sources.length === 0
      ? m.allSources
      : state.sources.length <= 2
        ? state.sources.map((s) => keyLabel(m, 'source', s)).join(', ')
        : m.sourcesSelected(state.sources.length)
  const items = sources
    .map(
      (s) =>
        `<label class="check"><input type="checkbox" data-action="source" value="${esc(s)}"${state.sources.includes(s) ? ' checked' : ''}><span>${esc(keyLabel(m, 'source', s))}</span></label>`,
    )
    .join('')
  return `<div class="field" id="source-picker">
    <span class="label">${esc(m.sourcesLabel)}</span>
    <details class="picker">
      <summary>${esc(summary)}</summary>
      <div class="menu">
        <button type="button" class="link" data-action="all-sources"${state.sources.length === 0 ? ' disabled' : ''}>${esc(m.clear)}</button>
        ${items}
      </div>
    </details>
  </div>`
}

/** An arrow, sign and percentage: never color alone. */
export function delta(change: number | null, lang: Lang): string {
  if (change === null) return '<span class="delta flat">–</span>'
  const dir = change > 0 ? 'up' : change < 0 ? 'down' : 'flat'
  const arrow = change > 0 ? '▲' : change < 0 ? '▼' : '■'
  return `<span class="delta ${dir}"><span aria-hidden="true">${arrow}</span> ${esc(signedPercent(change, lang))}</span>`
}

const rel = (current: number | null, previous: number | null): number | null =>
  current === null || previous === null || previous === 0
    ? null
    : (current - previous) / Math.abs(previous)

function compareLabel(m: Messages, view: DashboardView): string {
  return view.state.compare === 'yoy' ? m.sameTimeLastYear : m.previousPeriod
}

function tile(
  label: string,
  value: string,
  current: number | null,
  previous: number | null,
  previousText: string | null,
  m: Messages,
  view: DashboardView,
  lang: Lang,
  hint = '',
): string {
  const comparison =
    previousText === null
      ? ''
      : `<p class="cmp-line">${delta(rel(current, previous), lang)} <span class="muted">${esc(m.vs(compareLabel(m, view)))} · ${esc(previousText)}</span></p>`
  return `<div class="tile">
    <p class="tile-label"${hint === '' ? '' : ` title="${esc(hint)}"`}>${esc(label)}${hint === '' ? '' : ' <span class="hint" aria-hidden="true">ⓘ</span>'}</p>
    <p class="tile-value">${esc(value)}</p>
    ${comparison}
  </div>`
}

export function renderKpis(
  view: DashboardView,
  m: Messages,
  lang: Lang,
): string {
  const t: Totals = view.totals
  const p: Totals | null = view.previousTotals
  const measure = view.state.measure
  const avg = (x: Totals): string =>
    x.average === null ? '–' : money(x.average, lang)
  const share = (x: Totals): string =>
    x.recurringShare === null ? '–' : percent(x.recurringShare, lang)
  return `<section class="kpis" aria-label="${esc(m.total)}">
    <div class="tile hero">
      <p class="tile-label">${esc(m.kpiRaised[measure])}</p>
      <p class="hero-value">${esc(money(t.amount, lang))}</p>
      ${
        p === null
          ? `<p class="cmp-line muted">${esc(m.noComparison)}</p>`
          : `<p class="cmp-line">${delta(rel(t.amount, p.amount), lang)} <span class="muted">${esc(m.vs(compareLabel(m, view)))} · ${esc(money(p.amount, lang))}</span></p>`
      }
    </div>
    ${tile(m.kpiGifts, count(t.gifts, lang), t.gifts, p?.gifts ?? null, p === null ? null : count(p.gifts, lang), m, view, lang)}
    ${tile(m.kpiDonors, count(t.donors, lang), t.donors, p?.donors ?? null, p === null ? null : count(p.donors, lang), m, view, lang, m.donorsHint)}
    ${tile(m.kpiAverage, avg(t), t.average, p?.average ?? null, p === null ? null : avg(p), m, view, lang)}
    ${tile(m.kpiRecurring, share(t), t.recurringShare, p?.recurringShare ?? null, p === null ? null : share(p), m, view, lang)}
  </section>`
}

export function renderLegend(view: DashboardView, m: Messages): string {
  const dim = view.state.dimension
  const items = view.chart.series.map(
    (s) =>
      `<li><i class="sw s${s.slot}${view.breakdown.ordinal ? ' ord' : ''}" aria-hidden="true"></i>${esc(keyLabel(m, dim, s.key))}</li>`,
  )
  if (view.comparison !== null) {
    items.push(
      `<li><i class="line-key" aria-hidden="true"></i>${esc(m.compares[view.state.compare])}</li>`,
    )
  }
  return `<ul class="legend">${items.join('')}</ul>`
}

export function renderChartCard(
  view: DashboardView,
  m: Messages,
  lang: Lang,
  ui: UiState,
): string {
  const { state } = view
  const empty =
    view.totals.gifts === 0 && (view.previousTotals?.gifts ?? 0) === 0
  return `<section class="card chart-card">
    <div class="card-head">
      <h2>${esc(m.overTime)}</h2>
      <div class="card-tools">
        <label class="field inline"><span class="label">${esc(m.dimensionLabel)}</span>
          <select data-field="dimension">${DIMENSIONS.map((d) => option(d, m.dimensions[d], d === state.dimension)).join('')}</select></label>
        <label class="field inline"><span class="label">${esc(m.granularityLabel)}</span>
          <select data-field="granularity">${GRANULARITIES.map((g) => option(g, m.granularities[g], g === state.granularity)).join('')}</select></label>
        <div class="seg" role="group" aria-label="${esc(m.chartTable)}">
          <button type="button" data-action="chart-mode" data-value="chart" ${pressed(ui.chartMode === 'chart')}>${esc(m.chartView)}</button>
          <button type="button" data-action="chart-mode" data-value="table" ${pressed(ui.chartMode === 'table')}>${esc(m.tableView)}</button>
        </div>
      </div>
    </div>
    ${renderLegend(view, m)}
    ${
      empty
        ? `<p class="empty">${esc(m.noData)}</p>`
        : ui.chartMode === 'chart'
          ? '<div class="chart" id="chart" tabindex="0"><div class="tooltip" id="tooltip" hidden></div></div>'
          : renderChartTable(view, m, lang)
    }
  </section>`
}

export function renderChartTable(
  view: DashboardView,
  m: Messages,
  lang: Lang,
): string {
  const dim = view.state.dimension
  const hasPrev = view.comparison !== null
  const head = [
    `<th scope="col">${esc(m.granularities[view.granularity])}</th>`,
    `<th scope="col" class="num">${esc(m.total)}</th>`,
    ...(hasPrev
      ? [
          `<th scope="col" class="num">${esc(compareLabel(m, view))}</th>`,
          `<th scope="col" class="num">${esc(m.change)}</th>`,
        ]
      : []),
    ...view.chart.series.map(
      (s) => `<th scope="col" class="num">${esc(keyLabel(m, dim, s.key))}</th>`,
    ),
  ].join('')
  const rows = view.chart.buckets
    .map((b) => {
      const prev = b.previous?.total ?? null
      return `<tr><th scope="row">${esc(bucketLabel(b.start, view.granularity, lang, 'long'))}</th><td class="num">${esc(money(b.total, lang))}</td>${
        hasPrev
          ? `<td class="num">${esc(prev === null ? '–' : money(prev, lang))}</td><td class="num">${delta(rel(b.total, prev), lang)}</td>`
          : ''
      }${view.chart.series.map((s) => `<td class="num">${esc(money(b.values[s.key] ?? 0, lang))}</td>`).join('')}</tr>`
    })
    .join('')
  return `<div class="table-wrap"><table class="data"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`
}

export function renderBreakdown(
  view: DashboardView,
  m: Messages,
  lang: Lang,
  ui: UiState,
): string {
  const dim = view.state.dimension
  const rows = view.breakdown.rows
  const shown = ui.breakdownAll ? rows : rows.slice(0, BREAKDOWN_ROWS)
  const max = Math.max(1, ...rows.map((r) => r.amount))
  const hasPrev = view.comparison !== null
  const items = shown
    .map(
      (r) => `<li class="brow">
      <span class="bkey"><i class="sw s${r.slot}${view.breakdown.ordinal ? ' ord' : ''}" aria-hidden="true"></i><span class="bname" title="${esc(keyLabel(m, dim, r.key))}">${esc(keyLabel(m, dim, r.key))}</span></span>
      <svg class="bbar" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><rect class="track" width="100" height="8" rx="4"/><rect class="fill s${r.slot}${view.breakdown.ordinal ? ' ord' : ''}" width="${Math.max(r.amount > 0 ? 1 : 0, Math.round((r.amount / max) * 1000) / 10)}" height="8" rx="4"/></svg>
      <span class="num strong">${esc(money(r.amount, lang))}</span>
      <span class="num muted">${esc(percent(r.share, lang))}</span>
      ${hasPrev ? `<span class="num">${delta(r.change, lang)}</span>` : ''}
    </li>`,
    )
    .join('')
  const more =
    rows.length > BREAKDOWN_ROWS
      ? `<button type="button" class="link" data-action="toggle-breakdown">${esc(ui.breakdownAll ? m.showFewer : m.showAll(rows.length))}</button>`
      : ''
  return `<section class="card">
    <div class="card-head"><h2>${esc(m.breakdownTitle(m.dimensions[dim]))}</h2></div>
    ${rows.length === 0 ? `<p class="empty">${esc(m.noData)}</p>` : `<ul class="breakdown${hasPrev ? ' with-change' : ''}">${items}</ul>${more}`}
  </section>`
}

function periodTable(
  rows: PeriodRow[],
  kind: 'month' | 'year',
  today: string,
  m: Messages,
  lang: Lang,
): string {
  const max = Math.max(1, ...rows.map((r) => r.amount))
  const head =
    kind === 'month'
      ? `<th scope="col">${esc(m.month)}</th><th scope="col" class="num">${esc(m.amount)}</th><th scope="col" class="num hide-sm">${esc(m.gifts)}</th><th scope="col" class="num">${esc(m.vsPriorMonth)}</th><th scope="col" class="num">${esc(m.vsLastYear)}</th>`
      : `<th scope="col">${esc(m.year)}</th><th scope="col" class="num">${esc(m.amount)}</th><th scope="col" class="num hide-sm">${esc(m.gifts)}</th><th scope="col" class="num">${esc(m.vsPriorYear)}</th>`
  const body = rows
    .map((r) => {
      const label = `${bucketLabel(r.start, kind, lang, 'long')}${r.partial && r.to > today ? ` · ${m.soFar}` : ''}`
      return `<tr><th scope="row">${esc(label)}</th>
        <td class="num"><span class="cell-bar"><svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect class="track" width="100" height="6" rx="3"/><rect class="fill s1" width="${Math.round((r.amount / max) * 1000) / 10}" height="6" rx="3"/></svg><span>${esc(money(r.amount, lang))}</span></span></td>
        <td class="num hide-sm">${esc(count(r.gifts, lang))}</td>
        <td class="num">${delta(r.priorChange, lang)}</td>
        ${kind === 'month' ? `<td class="num">${delta(r.lastYearChange, lang)}</td>` : ''}</tr>`
    })
    .join('')
  return `<div class="table-wrap"><table class="data"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`
}

export function renderMonths(
  view: DashboardView,
  m: Messages,
  lang: Lang,
  ui: UiState,
): string {
  const rows = ui.monthsAll ? view.months : view.months.slice(0, MONTH_ROWS)
  const more =
    view.months.length > MONTH_ROWS
      ? `<button type="button" class="link" data-action="toggle-months">${esc(ui.monthsAll ? m.showFewer : m.showAll(view.months.length))}</button>`
      : ''
  return `<section class="card">
    <div class="card-head"><h2>${esc(m.monthsTitle)}</h2></div>
    <p class="card-hint">${esc(m.monthsHint)}</p>
    ${periodTable(rows, 'month', view.today, m, lang)}${more}
  </section>`
}

export function renderYears(
  view: DashboardView,
  m: Messages,
  lang: Lang,
): string {
  return `<section class="card">
    <div class="card-head"><h2>${esc(m.yearsTitle)}</h2></div>
    <p class="card-hint">${esc(m.yearsHint)}</p>
    ${periodTable(view.years, 'year', view.today, m, lang)}
  </section>`
}

export function renderDataState(
  view: DashboardView,
  m: Messages,
  lang: Lang,
): string {
  const now = view.notes.loadedAt
  const { pipeline, states } = view.sources
  const pipe =
    pipeline.lastRunAt === null
      ? `<p class="status warn"><span aria-hidden="true">!</span> ${esc(m.pipelineNone)}</p>`
      : pipeline.lastRunStatus === 'failed'
        ? `<p class="status bad"><span aria-hidden="true">✕</span> ${esc(m.pipelineFailed(ago(pipeline.lastRunAt, now, lang)))}</p>`
        : `<p class="status ok"><span aria-hidden="true">✓</span> ${esc(m.pipelineOk(ago(pipeline.lastRunAt, now, lang)))}</p>`
  const rows = states
    .map(
      (s) => `<tr>
      <th scope="row">${esc(keyLabel(m, 'source', s.source))}</th>
      <td><span class="badge ${s.mode}">${esc(s.mode === 'automatic' ? m.automatic : m.manual)}</span></td>
      <td><span class="status ${s.status === 'current' ? 'ok' : 'warn'}"><span aria-hidden="true">${s.status === 'current' ? '✓' : '!'}</span> ${esc(s.status === 'current' ? m.current : m.stale)}</span></td>
      <td>${esc(date(s.lastEventDate, lang))}${s.quiet ? `<br><span class="muted small">${esc(m.quiet)}</span>` : ''}</td>
      <td title="${esc(s.lastLoadedAt)}">${esc(ago(s.lastLoadedAt, now, lang))}</td>
    </tr>`,
    )
    .join('')
  return `<section class="card" id="data-state">
    <div class="card-head"><h2>${esc(m.dataTitle)}</h2></div>
    <p class="card-hint">${esc(m.dataHint)}</p>
    ${pipe}
    <div class="table-wrap"><table class="data sources"><thead><tr>
      <th scope="col">${esc(m.source)}</th><th scope="col">${esc(m.loading)}</th><th scope="col">${esc(m.status)}</th><th scope="col">${esc(m.lastDonation)}</th><th scope="col">${esc(m.lastLoaded)}</th>
    </tr></thead><tbody>${rows}</tbody></table></div>
  </section>`
}

export function renderNotes(view: DashboardView, m: Messages): string {
  const notes: string[] = []
  if (view.notes.fxError !== null) notes.push(m.fxFailed)
  else if (view.notes.unconverted.length > 0) {
    notes.push(
      m.unconverted(
        view.notes.unconverted
          .map((u) => `${u.currency} (${u.gifts})`)
          .join(', '),
      ),
    )
  }
  return notes
    .map(
      (n) =>
        `<p class="banner" role="note"><span aria-hidden="true">!</span> ${esc(n)}</p>`,
    )
    .join('')
}

export function renderContent(
  view: DashboardView,
  m: Messages,
  lang: Lang,
  ui: UiState,
): string {
  return `${renderNotes(view, m)}
${renderKpis(view, m, lang)}
${renderChartCard(view, m, lang, ui)}
<div class="grid-2">
${renderBreakdown(view, m, lang, ui)}
${renderMonths(view, m, lang, ui)}
</div>
<div class="grid-2">
${renderYears(view, m, lang)}
${renderDataState(view, m, lang)}
</div>`
}

export function rangeText(
  view: DashboardView,
  m: Messages,
  lang: Lang,
): string {
  const current = range(view.range.from, view.range.to, lang)
  return view.comparison === null
    ? current
    : `${current} · ${m.vs(range(view.comparison.from, view.comparison.to, lang))}`
}

export function renderFooter(
  view: DashboardView,
  m: Messages,
  lang: Lang,
): string {
  const when = new Intl.DateTimeFormat(LOCALES[lang], {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(view.notes.loadedAt))
  return `<span>${esc(m.updated(when))}</span>
  <a href="/auth/logout">${esc(m.signOut)}</a>`
}

export function renderError(m: Messages): string {
  return `<div class="card error" role="alert"><p>${esc(m.error)}</p><button type="button" class="btn" data-action="retry">${esc(m.retry)}</button></div>`
}
