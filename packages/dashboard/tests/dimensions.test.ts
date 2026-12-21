import { describe, expect, it } from 'vitest'
import {
  channelKey,
  dimensionKey,
  isOrdinal,
  rankKeys,
  sizeKey,
} from '../src/dimensions'
import { donation } from './fixtures'

describe('channelKey', () => {
  it.each([
    [null, 'none'],
    ['  ', 'none'],
    ['Credit Card', 'card'],
    ['BlueSnap (Apple Pay)', 'card'],
    ['Braintree', 'card'],
    ['My Rewards', 'rewards'],
    ['ach', 'bank_transfer'],
    ['wire', 'bank_transfer'],
    ['Donation', 'other_method'],
    ['other', 'other_method'],
    ['Payroll', 'payroll'],
    ['Corporate Grant', 'corporate_grant'],
  ])('%s -> %s', (input, expected) => {
    expect(channelKey(input)).toBe(expected)
  })
})

describe('sizeKey', () => {
  it.each([
    [9_999, 'lt100'],
    [10_000, '100_500'],
    [49_999, '100_500'],
    [50_000, '500_1k'],
    [100_000, '1k_10k'],
    [1_000_000, '10k_plus'],
  ])('%d -> %s', (cents, expected) => {
    expect(sizeKey(cents)).toBe(expected)
  })
})

describe('dimensionKey', () => {
  const d = donation({ campaign: 'Winter', currency: 'EUR', gross: 60_000 })
  it.each([
    ['source', 'givebutter'],
    ['channel', 'card'],
    ['campaign', 'Winter'],
    ['recurring', 'one_time'],
    ['size', '500_1k'],
    ['currency', 'EUR'],
  ] as const)('%s', (dimension, expected) => {
    expect(dimensionKey(dimension, d)).toBe(expected)
  })

  it('maps missing values', () => {
    expect(dimensionKey('campaign', donation())).toBe('none')
    expect(dimensionKey('recurring', donation({ recurring: true }))).toBe(
      'recurring',
    )
    expect(dimensionKey('recurring', donation({ recurring: null }))).toBe(
      'unknown',
    )
  })
})

describe('rankKeys', () => {
  it('uses fixed orders for size and recurrence', () => {
    expect(rankKeys('size', [])).toEqual([
      'lt100',
      '100_500',
      '500_1k',
      '1k_10k',
      '10k_plus',
    ])
    expect(rankKeys('recurring', [])).toEqual([
      'recurring',
      'one_time',
      'unknown',
    ])
  })

  it('ranks other dimensions by amount, then name', () => {
    expect(
      rankKeys('source', [
        donation({ source: 'paypal', gross: 100 }),
        donation({ source: 'wise', gross: 500 }),
        donation({ source: 'benevity', gross: 100 }),
        donation({ source: 'paypal', gross: 300 }),
      ]),
    ).toEqual(['wise', 'paypal', 'benevity'])
  })
})

describe('isOrdinal', () => {
  it('is true for gift size only', () => {
    expect(isOrdinal('size')).toBe(true)
    expect(isOrdinal('source')).toBe(false)
  })
})
