import { describe, expect, it } from 'vitest'
import {
  DEFAULT_STATE,
  parseViewState,
  serializeViewState,
  type ViewState,
} from '../src/state'

const parse = (query: string): ViewState =>
  parseViewState(new URLSearchParams(query))

describe('parseViewState', () => {
  it('returns the defaults for an empty query', () => {
    expect(parse('')).toEqual(DEFAULT_STATE)
  })

  it('reads every field', () => {
    expect(
      parse(
        'p=custom&from=2026-01-01&to=2026-03-31&g=week&c=prev&m=net&d=channel&s=paypal,givebutter&lang=uk',
      ),
    ).toEqual({
      period: 'custom',
      from: '2026-01-01',
      to: '2026-03-31',
      granularity: 'week',
      compare: 'prev',
      measure: 'net',
      dimension: 'channel',
      sources: ['givebutter', 'paypal'],
      lang: 'uk',
    })
  })

  it('falls back to defaults for unknown values', () => {
    expect(parse('p=forever&g=hour&c=x&m=y&d=z&lang=fr')).toEqual(DEFAULT_STATE)
  })

  it('drops a custom period with missing or reversed dates', () => {
    expect(parse('p=custom&from=2026-02-01').period).toBe('last12m')
    expect(parse('p=custom&from=2026-02-01&to=2026-01-01')).toMatchObject({
      period: 'last12m',
      from: null,
      to: null,
    })
    expect(parse('p=custom&from=2026-02-30&to=2026-03-01').period).toBe(
      'last12m',
    )
  })

  it('ignores dates outside a custom period', () => {
    expect(parse('p=ytd&from=2026-01-01&to=2026-02-01')).toMatchObject({
      period: 'ytd',
      from: null,
      to: null,
    })
  })

  it('keeps only well-formed, distinct source ids', () => {
    expect(parse('s=paypal,,PayPal,paypal,check_deposits,a-b').sources).toEqual(
      ['check_deposits', 'paypal'],
    )
  })
})

describe('serializeViewState', () => {
  it('writes nothing for the defaults', () => {
    expect(serializeViewState(DEFAULT_STATE).toString()).toBe('')
  })

  it('writes changed fields and round-trips', () => {
    const state: ViewState = {
      period: 'custom',
      from: '2025-01-01',
      to: '2025-12-31',
      granularity: 'month',
      compare: 'none',
      measure: 'net',
      dimension: 'size',
      sources: ['wise', 'benevity'],
      lang: 'en',
    }
    const params = serializeViewState(state)
    expect(params.toString()).toBe(
      'p=custom&from=2025-01-01&to=2025-12-31&g=month&c=none&m=net&d=size&s=benevity%2Cwise&lang=en',
    )
    expect(parseViewState(params)).toEqual({
      ...state,
      sources: ['benevity', 'wise'],
    })
  })

  it('leaves out dates when a custom period lacks them', () => {
    expect(
      serializeViewState({ ...DEFAULT_STATE, period: 'custom' }).toString(),
    ).toBe('p=custom')
  })
})
