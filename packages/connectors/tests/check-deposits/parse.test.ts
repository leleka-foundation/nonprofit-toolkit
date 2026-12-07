/**
 * Tests for check deposits cell parsers.
 */
import { describe, expect, it } from 'vitest'
import {
  parseAmountToCents,
  parseDateToISO,
} from '../../src/check-deposits/parse'

describe('parseAmountToCents', () => {
  it.each([
    ['$2,000', 200000],
    ['$500', 50000],
    ['$10,000', 1000000],
    ['$1,000,000', 100000000],
    ['$1,234.56', 123456],
    ['1234.56', 123456],
    ['2000', 200000],
    ['  $500  ', 50000],
    ['$0.01', 1],
    ['$0.99', 99],
    ['110.3', 11030],
  ])('parses %j to %i cents', (input, expected) => {
    expect(parseAmountToCents(input)).toBe(expected)
  })

  it.each([
    ['empty string', ''],
    ['text', 'invalid'],
    ['zero', '0'],
    ['zero with cents', '$0.00'],
    ['negative amount', '-100'],
    ['amount with trailing text', '100 USD'],
    ['more than two decimal places', '10.005'],
    ['two numbers', '100 200'],
  ])('returns null for %s', (_label, input) => {
    expect(parseAmountToCents(input)).toBeNull()
  })
})

describe('parseDateToISO', () => {
  it.each([
    ['9/18/2023', '2023-09-18T00:00:00.000Z'],
    ['11/5/2023', '2023-11-05T00:00:00.000Z'],
    ['1/15/2024', '2024-01-15T00:00:00.000Z'],
    ['12/31/2023', '2023-12-31T00:00:00.000Z'],
    ['01/05/2024', '2024-01-05T00:00:00.000Z'],
    ['2026-01-27', '2026-01-27T00:00:00.000Z'],
    ['  9/18/2023  ', '2023-09-18T00:00:00.000Z'],
  ])('parses %j to %s', (input, expected) => {
    expect(parseDateToISO(input)).toBe(expected)
  })

  it.each([
    ['empty string', ''],
    ['text', 'invalid'],
    ['space-separated date', '2023 09 24'],
    ['date with a prefix', 'Checks 2022-12-27'],
    ['impossible date', '2/30/2026'],
    ['two-digit year', '9/18/23'],
  ])('returns null for %s', (_label, input) => {
    expect(parseDateToISO(input)).toBeNull()
  })
})
