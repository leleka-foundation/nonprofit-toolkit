/**
 * Post a message to the runner's alert channel.
 *
 * Posts to ALERT_SLACK_CHANNEL, falling back to REPORT_SLACK_CHANNEL if Slack
 * rejects the post (e.g. the bot was never invited to the alert channel), so
 * an alert is not lost to a config slip.
 */
import { WebClient } from '@slack/web-api'
import { ResultAsync, errAsync, okAsync } from 'neverthrow'
import type { Logger } from 'pino'
import type { Config } from './config'

export interface SlackAlertError {
  type: 'slack'
  message: string
}

/**
 * Dependencies for posting an alert, injectable for testing.
 */
export interface SlackAlertDeps {
  slackClient: {
    chat: {
      postMessage: (args: { channel: string; text: string }) => Promise<unknown>
    }
  }
}

/**
 * Post text to the alert channel, trying the report channel next.
 *
 * `what` names the message in logs and errors (e.g. "failure alert").
 * Returns 'skipped' when Slack is not configured.
 */
export function postSlackAlert(
  config: Config,
  text: string,
  what: string,
  logger: Logger,
  deps?: Partial<SlackAlertDeps>,
): ResultAsync<'sent' | 'skipped', SlackAlertError> {
  const token = config.SLACK_BOT_TOKEN
  const channels = [
    ...new Set(
      [config.ALERT_SLACK_CHANNEL, config.REPORT_SLACK_CHANNEL].filter(
        (channel): channel is string => !!channel,
      ),
    ),
  ]
  if (!token || channels.length === 0) {
    logger.warn(
      `SLACK_BOT_TOKEN or a Slack channel (ALERT_SLACK_CHANNEL / REPORT_SLACK_CHANNEL) not set; skipping ${what}`,
    )
    return okAsync('skipped')
  }

  const slackClient = deps?.slackClient ?? new WebClient(token)

  const attempt = (
    index: number,
    failures: string[],
  ): ResultAsync<'sent', SlackAlertError> => {
    const channel = channels[index]
    if (channel === undefined) {
      return errAsync({
        type: 'slack',
        message: `Failed to post ${what} to Slack: ${failures.join('; ')}`,
      })
    }
    return ResultAsync.fromPromise(
      slackClient.chat.postMessage({ channel, text }),
      (cause) =>
        `${channel}: ${cause instanceof Error ? cause.message : String(cause)}`,
    )
      .map(() => 'sent' as const)
      .orElse((failure) => {
        logger.warn({ channel, failure, what }, 'Slack alert post rejected')
        return attempt(index + 1, [...failures, failure])
      })
  }

  return attempt(0, [])
}
