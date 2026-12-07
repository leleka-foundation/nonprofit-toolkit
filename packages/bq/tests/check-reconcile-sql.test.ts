/**
 * Tests for the check reconciliation SQL.
 */
import { describe, expect, it } from 'vitest'
import { generateCheckReconciliationSql } from '../src/check-reconcile-sql'
import type { BigQueryConfig } from '../src/types'

describe('generateCheckReconciliationSql', () => {
  const config: BigQueryConfig = {
    projectId: 'test-project',
    datasetRaw: 'raw_ds',
    datasetCanon: 'canon_ds',
  }

  const sql = generateCheckReconciliationSql(config)

  it('reads Mercury check deposits from staging, where the merge never drops them', () => {
    expect(sql).toContain('FROM `raw_ds.stg_events`')
    expect(sql).toContain("source = 'mercury'")
    expect(sql).toContain("payment_method = 'check'")
  })

  it('keeps only the latest staged copy of each deposit', () => {
    expect(sql).toContain(
      'ROW_NUMBER() OVER (PARTITION BY external_id ORDER BY ingested_at DESC) = 1',
    )
  })

  it('leaves out returned checks', () => {
    expect(sql).toContain("status != 'failed'")
  })

  it('reads recorded checks from the canonical table', () => {
    expect(sql).toContain('FROM `canon_ds.events`')
    expect(sql).toContain("source = 'check_deposits'")
  })

  it('looks back further for recorded checks than for deposits, by the match window', () => {
    expect(sql).toContain('event_ts >= TIMESTAMP(@from_date)')
    expect(sql).toContain(
      'event_ts >= TIMESTAMP_SUB(TIMESTAMP(@from_date), INTERVAL @window_days DAY)',
    )
  })

  it('returns both kinds of rows with dates as YYYY-MM-DD strings', () => {
    expect(sql).toContain("'deposit' AS kind")
    expect(sql).toContain("'recorded' AS kind")
    expect(sql).toContain("FORMAT_DATE('%F', DATE(event_ts)) AS event_date")
    expect(sql).toContain('UNION ALL')
  })
})
