import { describe, expect, it } from 'vitest'
import type { EtlRunSummary, SourceStat } from '../src/data'
import { pipelineState, sourceStates } from '../src/freshness'

const NOW = '2026-12-21T14:00:00Z'

const stat = (
  source: string,
  lastEventDate: string,
  lastLoadedAt: string,
): SourceStat => ({
  source,
  lastEventDate,
  lastLoadedAt,
  events: 10,
})

const run = (
  startedAt: string,
  sources: string[],
  status: EtlRunSummary['status'] = 'succeeded',
  mode = 'daily',
): EtlRunSummary => ({ startedAt, status, mode, sources })

describe('sourceStates', () => {
  it('classifies sources by how they load and how fresh they are', () => {
    const states = sourceStates(
      [
        stat('benevity', '2026-10-31', '2026-12-07T02:15:00Z'),
        stat('venmo', '2025-12-16', '2026-01-25T20:04:00Z'),
        stat('givebutter', '2026-12-20', '2026-12-19T00:00:00Z'),
        stat('wise', '2026-12-17', '2026-12-20T17:02:00Z'),
        stat('paypal', '2026-12-17', '2026-12-20T17:02:00Z'),
      ],
      [
        run('2026-12-20T17:00:00Z', ['givebutter', 'paypal']),
        run('2026-12-18T17:00:00Z', ['wise']),
        run('2026-12-21T10:00:00Z', ['wise'], 'failed'),
        run('2026-12-21T09:00:00Z', ['venmo'], 'succeeded', 'backfill'),
        run('2026-11-01T17:00:00Z', ['benevity']),
      ],
      NOW,
    )
    expect(states).toEqual([
      {
        source: 'givebutter',
        mode: 'automatic',
        status: 'current',
        lastEventDate: '2026-12-20',
        lastLoadedAt: '2026-12-20T17:00:00Z',
        events: 10,
        quiet: false,
      },
      {
        source: 'paypal',
        mode: 'automatic',
        status: 'current',
        lastEventDate: '2026-12-17',
        lastLoadedAt: '2026-12-20T17:02:00Z',
        events: 10,
        quiet: false,
      },
      {
        source: 'wise',
        mode: 'automatic',
        status: 'stale',
        lastEventDate: '2026-12-17',
        lastLoadedAt: '2026-12-20T17:02:00Z',
        events: 10,
        quiet: false,
      },
      {
        source: 'benevity',
        mode: 'manual',
        status: 'current',
        lastEventDate: '2026-10-31',
        lastLoadedAt: '2026-12-07T02:15:00Z',
        events: 10,
        quiet: false,
      },
      {
        source: 'venmo',
        mode: 'manual',
        status: 'stale',
        lastEventDate: '2025-12-16',
        lastLoadedAt: '2026-01-25T20:04:00Z',
        events: 10,
        quiet: true,
      },
    ])
  })

  it('takes the latest of several runs for a source', () => {
    const [state] = sourceStates(
      [stat('paypal', '2026-12-20', '2026-12-01T00:00:00Z')],
      [
        run('2026-12-19T17:00:00Z', ['paypal']),
        run('2026-12-20T17:00:00Z', ['paypal']),
        run('2026-12-18T17:00:00Z', ['paypal']),
      ],
      NOW,
    )
    expect(state?.lastLoadedAt).toBe('2026-12-20T17:00:00Z')
  })

  it('accepts custom thresholds and breaks ties by name', () => {
    const states = sourceStates(
      [
        stat('b', '2026-12-01', '2026-12-20T00:00:00Z'),
        stat('a', '2026-12-01', '2026-12-20T00:00:00Z'),
      ],
      [],
      NOW,
      { automaticHours: 1, manualDays: 1, quietDays: 1 },
    )
    expect(states.map((s) => [s.source, s.status, s.quiet])).toEqual([
      ['a', 'stale', true],
      ['b', 'stale', true],
    ])
  })
})

describe('pipelineState', () => {
  it('reports the latest daily run and the latest success', () => {
    expect(
      pipelineState([
        run('2026-12-19T17:00:00Z', []),
        run('2026-12-21T17:00:00Z', [], 'failed'),
        run('2026-12-22T17:00:00Z', [], 'succeeded', 'backfill'),
      ]),
    ).toEqual({
      lastRunAt: '2026-12-21T17:00:00Z',
      lastRunStatus: 'failed',
      lastSuccessAt: '2026-12-19T17:00:00Z',
    })
  })

  it('is empty without runs', () => {
    expect(pipelineState([])).toEqual({
      lastRunAt: null,
      lastRunStatus: null,
      lastSuccessAt: null,
    })
  })
})
