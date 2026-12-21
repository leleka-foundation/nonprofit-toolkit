/**
 * Slack link previews for shared dashboard links.
 *
 * Slack cannot open the dashboard (it needs a sign-in), so the Slack bot
 * builds the preview itself from the same view the page would show.
 */
import { count, date, money, range, signedPercent } from './format'
import { keyLabel, MESSAGES } from './i18n'
import type { Lang } from './state'
import { change, type DashboardView } from './view'

export interface Mrkdwn {
  type: 'mrkdwn'
  text: string
}

/** The Block Kit blocks a preview uses. */
export type SlackBlock =
  | { type: 'section'; text: Mrkdwn }
  | { type: 'section'; fields: Mrkdwn[] }
  | { type: 'context'; elements: Mrkdwn[] }

export interface SlackUnfurl {
  blocks: SlackBlock[]
}

/** Only links to the dashboard's own host get a preview. */
export function isDashboardLink(url: string, dashboardUrl: string): boolean {
  try {
    return new URL(url).host === new URL(dashboardUrl).host
  } catch {
    return false
  }
}

const mrkdwn = (text: string): Mrkdwn => ({
  type: 'mrkdwn',
  text,
})

/** Escape the three characters Slack treats as markup in mrkdwn. */
export function slackEscape(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function buildSlackUnfurl(view: DashboardView, lang: Lang): SlackUnfurl {
  const m = MESSAGES[lang]
  const { state, totals, previousTotals } = view
  const compared =
    previousTotals === null
      ? ''
      : ` (${signedPercent(change(totals.amount, previousTotals.amount), lang)} ${m.vs(state.compare === 'yoy' ? m.sameTimeLastYear : m.previousPeriod)})`

  const scope =
    state.sources.length === 0
      ? m.allSources
      : state.sources.map((s) => keyLabel(m, 'source', s)).join(', ')

  const top = view.breakdown.rows
    .filter((r) => r.amount > 0)
    .slice(0, 4)
    .map(
      (r) =>
        `${slackEscape(keyLabel(m, state.dimension, r.key))} ${money(r.amount, lang)}`,
    )
    .join(' · ')

  const stale = view.sources.states.filter((s) => s.status === 'stale').length

  const blocks: SlackBlock[] = [
    {
      type: 'section',
      text: mrkdwn(
        `*${m.title} · ${m.periods[state.period]}*\n${range(view.range.from, view.range.to, lang)} · ${slackEscape(scope)}`,
      ),
    },
    {
      type: 'section',
      fields: [
        mrkdwn(
          `*${m.kpiRaised[state.measure]}*\n${money(totals.amount, lang)}${compared}`,
        ),
        mrkdwn(`*${m.kpiGifts}*\n${count(totals.gifts, lang)}`),
        mrkdwn(`*${m.kpiDonors}*\n${count(totals.donors, lang)}`),
        mrkdwn(
          `*${m.kpiAverage}*\n${totals.average === null ? '–' : money(totals.average, lang)}`,
        ),
      ],
    },
  ]
  if (top !== '') {
    blocks.push({
      type: 'context',
      elements: [
        mrkdwn(`${m.breakdownTitle(m.dimensions[state.dimension])}: ${top}`),
      ],
    })
  }
  blocks.push({
    type: 'context',
    elements: [
      mrkdwn(
        [
          m.updated(date(view.today, lang)),
          ...(stale > 0 ? [`${m.stale}: ${stale}`] : []),
        ].join(' · '),
      ),
    ],
  })
  return { blocks }
}
