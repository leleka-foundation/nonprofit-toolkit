/**
 * Link previews for dashboard links posted in Slack.
 *
 * Slack calls this bot (link_shared) when someone posts a link on the
 * dashboard's domain. The bot answers with a summary of that exact view,
 * built from the same data the page shows.
 */
import {
  buildSlackUnfurl,
  isDashboardLink,
  parseViewState,
  type DashboardService,
  type SlackUnfurl,
} from '@donations-etl/dashboard'
import type { Logger } from 'pino'

export interface LinkSharedEvent {
  channel: string
  message_ts: string
  links: { url: string; domain: string }[]
  unfurl_id?: string
  source?: string
}

export type UnfurlFn = (
  args:
    | {
        channel: string
        ts: string
        unfurls: Record<string, SlackUnfurl>
      }
    | {
        unfurl_id: string
        source: 'composer' | 'conversations_history'
        unfurls: Record<string, SlackUnfurl>
      },
) => Promise<unknown>

export async function handleLinkShared(
  event: LinkSharedEvent,
  unfurl: UnfurlFn,
  deps: { dashboardUrl: string; service: DashboardService; logger: Logger },
): Promise<void> {
  const unfurls: Record<string, SlackUnfurl> = {}
  for (const { url } of event.links) {
    if (!isDashboardLink(url, deps.dashboardUrl)) continue
    const state = parseViewState(new URL(url).searchParams)
    const view = await deps.service.getView(state)
    if (view.isErr()) {
      deps.logger.warn({ error: view.error }, 'No preview for dashboard link')
      continue
    }
    unfurls[url] = buildSlackUnfurl(view.value, state.lang ?? 'en')
  }
  if (Object.keys(unfurls).length === 0) return
  const { source, unfurl_id: unfurlId } = event
  let args: Parameters<UnfurlFn>[0] = {
    channel: event.channel,
    ts: event.message_ts,
    unfurls,
  }
  if (
    unfurlId !== undefined &&
    (source === 'composer' || source === 'conversations_history')
  ) {
    args = { unfurl_id: unfurlId, source, unfurls }
  }
  try {
    await unfurl(args)
  } catch (error) {
    deps.logger.warn(
      { error: error instanceof Error ? error.message : String(error) },
      'Slack refused the dashboard preview',
    )
  }
}
