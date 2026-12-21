import { describe, expect, it, vi } from 'vitest'
import { createQueryRunner, type QueryClient } from '../src/bigquery'

describe('createQueryRunner', () => {
  it('passes the query and parameters and returns the rows', async () => {
    const query = vi.fn<QueryClient['query']>(async () => [[{ a: 1 }], {}])
    const rows = await createQueryRunner({ query })('SELECT 1', { tz: 'UTC' })
    expect(rows._unsafeUnwrap()).toEqual([{ a: 1 }])
    expect(query).toHaveBeenCalledWith({
      query: 'SELECT 1',
      params: { tz: 'UTC' },
    })
  })

  it('reports failures', async () => {
    const run = (cause: unknown) =>
      createQueryRunner({
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- non-Error rejections are one of the cases
        query: async () => Promise.reject(cause),
      })('SELECT 1', {})
    expect((await run(new Error('denied')))._unsafeUnwrapErr()).toEqual({
      type: 'query',
      message: 'BigQuery query failed: denied',
    })
    expect((await run('boom'))._unsafeUnwrapErr().message).toBe(
      'BigQuery query failed: boom',
    )
  })
})
