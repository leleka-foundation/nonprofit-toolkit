/**
 * Run dashboard queries on BigQuery.
 */
import { ResultAsync } from 'neverthrow'
import type { QueryRunner } from './data'

/** The one BigQuery client method the dashboard uses. */
export interface QueryClient {
  query: (options: {
    query: string
    params: Record<string, string>
    location?: string
  }) => Promise<[unknown[], ...unknown[]]>
}

export function createQueryRunner(client: QueryClient): QueryRunner {
  return (sql, params) =>
    ResultAsync.fromPromise(client.query({ query: sql, params }), (cause) => ({
      type: 'query' as const,
      message: `BigQuery query failed: ${cause instanceof Error ? cause.message : String(cause)}`,
    })).map(([rows]) => rows)
}
