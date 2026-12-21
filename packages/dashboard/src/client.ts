/**
 * The part of the package the browser needs: URL state, text and formatting,
 * plus the view's types. Kept apart from the data loading so the page bundle
 * stays small.
 */
export * from './format'
export type { PipelineState, SourceState } from './freshness'
export * from './i18n'
export type { DateRange } from './periods'
export * from './state'
export type {
  BreakdownRow,
  ChartBucket,
  DashboardView,
  PeriodRow,
  Totals,
} from './view'
export { parseView } from './view-schema'
