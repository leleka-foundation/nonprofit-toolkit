import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE } from '../src/state'
import { buildView } from '../src/view'
import { parseView } from '../src/view-schema'
import { data, donation } from './fixtures'

describe('parseView', () => {
  it('accepts a view as the server sends it', () => {
    const view = buildView(data({ donations: [donation()] }), DEFAULT_STATE, {
      today: '2026-12-21',
    })
    expect(parseView(JSON.parse(JSON.stringify(view)))).toEqual(view)
  })

  it('rejects anything else', () => {
    expect(parseView({ error: 'Sign-in required' })).toBeNull()
    expect(parseView(null)).toBeNull()
  })
})
