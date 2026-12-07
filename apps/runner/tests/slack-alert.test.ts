/**
 * Tests for posting to the alert channel.
 */
import pino from 'pino'
import { describe, expect, it, vi } from 'vitest'
import type { Config } from '../src/config'
import { postSlackAlert, type SlackAlertDeps } from '../src/slack-alert'

const logger = pino({ level: 'silent' })

const config: Config = {
  PROJECT_ID: 'test-project',
  BUCKET: 'test-bucket',
  DATASET_RAW: 'donations_raw',
  DATASET_CANON: 'donations',
  LOOKBACK_HOURS: 48,
  LOG_LEVEL: 'info',
  CHECK_DEPOSITS_SHEET_NAME: 'checks',
  CHECK_RECONCILE_GRACE_DAYS: 7,
  CHECK_RECONCILE_LOOKBACK_DAYS: 90,
  SLACK_BOT_TOKEN: 'xoxb-test-token',
  ALERT_SLACK_CHANNEL: '#alerts',
  REPORT_SLACK_CHANNEL: 'C123',
}

type PostFn = SlackAlertDeps['slackClient']['chat']['postMessage']

describe('postSlackAlert', () => {
  it('posts the text to the alert channel', async () => {
    const post = vi.fn<PostFn>().mockResolvedValue({ ok: true })

    const result = await postSlackAlert(config, 'hello', 'test alert', logger, {
      slackClient: { chat: { postMessage: post } },
    })

    expect(result._unsafeUnwrap()).toBe('sent')
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith({ channel: '#alerts', text: 'hello' })
  })

  it('names the message in the error when every channel rejects it', async () => {
    const post = vi
      .fn<PostFn>()
      .mockRejectedValueOnce(new Error('not_in_channel'))
      .mockRejectedValueOnce('rate_limited')

    const result = await postSlackAlert(config, 'hello', 'test alert', logger, {
      slackClient: { chat: { postMessage: post } },
    })

    expect(result._unsafeUnwrapErr()).toEqual({
      type: 'slack',
      message:
        'Failed to post test alert to Slack: #alerts: not_in_channel; C123: rate_limited',
    })
  })

  it('skips when no channel is configured', async () => {
    const post = vi.fn<PostFn>()

    const result = await postSlackAlert(
      {
        ...config,
        ALERT_SLACK_CHANNEL: undefined,
        REPORT_SLACK_CHANNEL: undefined,
      },
      'hello',
      'test alert',
      logger,
      { slackClient: { chat: { postMessage: post } } },
    )

    expect(result._unsafeUnwrap()).toBe('skipped')
    expect(post).not.toHaveBeenCalled()
  })
})
