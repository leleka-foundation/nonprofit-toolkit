/**
 * Dashboard service: loads data once, keeps it in memory, and serves views.
 *
 * Data is reloaded after `ttlMs`. A view asked for after that still gets the
 * copy in memory straight away while a reload runs in the background, so
 * nobody waits on BigQuery except the very first request.
 */
import { DateTime } from 'luxon'
import { okAsync, type ResultAsync } from 'neverthrow'
import {
  loadDashboardData,
  type DashboardData,
  type DashboardError,
  type DataConfig,
  type FxLoader,
  type QueryRunner,
} from './data'
import type { FreshnessThresholds } from './freshness'
import type { ViewState } from './state'
import { buildView, type DashboardView } from './view'

export interface ServiceOptions {
  config: DataConfig
  runQuery: QueryRunner
  loadFx: FxLoader
  clock: () => Date
  ttlMs: number
  thresholds?: FreshnessThresholds
}

export interface DashboardService {
  getData: () => ResultAsync<DashboardData, DashboardError>
  getView: (state: ViewState) => ResultAsync<DashboardView, DashboardError>
}

/** Today's date in a time zone. */
export function todayIn(now: Date, timeZone: string): string {
  return DateTime.fromJSDate(now).setZone(timeZone).toISODate() ?? ''
}

export function createDashboardService(
  options: ServiceOptions,
): DashboardService {
  const { config, runQuery, loadFx, clock, ttlMs } = options
  let cached: { data: DashboardData; at: number } | null = null
  let inflight: ResultAsync<DashboardData, DashboardError> | null = null

  const refresh = (): ResultAsync<DashboardData, DashboardError> => {
    if (inflight !== null) return inflight
    const now = clock()
    inflight = loadDashboardData(
      config,
      runQuery,
      loadFx,
      todayIn(now, config.timeZone),
      now.toISOString(),
    )
      .map((data) => {
        cached = { data, at: now.getTime() }
        inflight = null
        return data
      })
      .mapErr((error) => {
        inflight = null
        return error
      })
    return inflight
  }

  const getData = (): ResultAsync<DashboardData, DashboardError> => {
    if (cached === null) return refresh()
    if (clock().getTime() - cached.at > ttlMs) {
      // Serve the copy in memory; a failed reload keeps it for the next try.
      void refresh()
    }
    return okAsync(cached.data)
  }

  return {
    getData,
    getView: (state) =>
      getData().map((data) =>
        buildView(data, state, {
          today: todayIn(clock(), config.timeZone),
          thresholds: options.thresholds,
        }),
      ),
  }
}
