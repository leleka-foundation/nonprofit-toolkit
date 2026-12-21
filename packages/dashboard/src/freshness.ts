/**
 * Data state: which sources load automatically, which by hand, and whether
 * each one is up to date.
 */
import type { EtlRunSummary, SourceStat } from './data'

export interface FreshnessThresholds {
  /** An automatic source is stale once its last successful run is older. */
  automaticHours: number
  /** A manual source is stale once its last upload is older. */
  manualDays: number
  /** A source with no donation for this long is flagged as quiet. */
  quietDays: number
}

export const DEFAULT_THRESHOLDS: FreshnessThresholds = {
  automaticHours: 36,
  manualDays: 35,
  quietDays: 60,
}

export interface SourceState {
  source: string
  /** Automatic: the scheduled job loads it. Manual: someone uploads it. */
  mode: 'automatic' | 'manual'
  status: 'current' | 'stale'
  lastEventDate: string
  /** ISO timestamp of the last successful load. */
  lastLoadedAt: string
  events: number
  /** No donation for a while: may be expected (a closed platform) or a gap. */
  quiet: boolean
}

export interface PipelineState {
  lastRunAt: string | null
  lastRunStatus: 'started' | 'succeeded' | 'failed' | null
  lastSuccessAt: string | null
}

const HOUR = 3_600_000
const DAY = 24 * HOUR

const ageMs = (now: string, then: string): number =>
  Date.parse(now) - Date.parse(then)

/** How long a source looks back for a scheduled run that loaded it. */
const AUTOMATIC_LOOKBACK_DAYS = 14

const MODE_ORDER: Record<SourceState['mode'], number> = {
  automatic: 0,
  manual: 1,
}

export function sourceStates(
  stats: SourceStat[],
  runs: EtlRunSummary[],
  now: string,
  thresholds: FreshnessThresholds = DEFAULT_THRESHOLDS,
): SourceState[] {
  const scheduled = runs.filter(
    (r) =>
      r.mode === 'daily' &&
      r.status === 'succeeded' &&
      ageMs(now, r.startedAt) <= AUTOMATIC_LOOKBACK_DAYS * DAY,
  )
  const lastScheduled = (source: string): string | null =>
    scheduled
      .filter((r) => r.sources.includes(source))
      .reduce<
        string | null
      >((latest, r) => (latest === null || r.startedAt > latest ? r.startedAt : latest), null)

  const today = now.slice(0, 10)
  const states = stats.map((s): SourceState => {
    const lastRun = lastScheduled(s.source)
    const automatic = lastRun !== null
    const current = automatic
      ? ageMs(now, lastRun) <= thresholds.automaticHours * HOUR
      : ageMs(now, s.lastLoadedAt) <= thresholds.manualDays * DAY
    return {
      source: s.source,
      mode: automatic ? 'automatic' : 'manual',
      status: current ? 'current' : 'stale',
      lastEventDate: s.lastEventDate,
      lastLoadedAt:
        automatic && lastRun > s.lastLoadedAt ? lastRun : s.lastLoadedAt,
      events: s.events,
      quiet: ageMs(today, s.lastEventDate) > thresholds.quietDays * DAY,
    }
  })
  return states.sort(
    (a, b) =>
      MODE_ORDER[a.mode] - MODE_ORDER[b.mode] ||
      b.lastEventDate.localeCompare(a.lastEventDate) ||
      a.source.localeCompare(b.source),
  )
}

export function pipelineState(runs: EtlRunSummary[]): PipelineState {
  const daily = [...runs]
    .filter((r) => r.mode === 'daily')
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  const last = daily[0] ?? null
  const success = daily.find((r) => r.status === 'succeeded') ?? null
  return {
    lastRunAt: last?.startedAt ?? null,
    lastRunStatus: last?.status ?? null,
    lastSuccessAt: success?.startedAt ?? null,
  }
}
