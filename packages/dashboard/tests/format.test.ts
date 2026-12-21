import { describe, expect, it } from 'vitest'
import {
  ago,
  bucketLabel,
  count,
  date,
  money,
  moneyCompact,
  percent,
  range,
  signedPercent,
} from '../src/format'

/** ICU spacing differs between runtimes; compare with plain spaces. */
const plain = (s: string): string => s.replace(/[\u00a0\u2009\u202f]/g, ' ')

describe('format', () => {
  it('formats money', () => {
    expect(money(123_456_78, 'en')).toBe('$123,457')
    expect(plain(money(123_456_78, 'uk'))).toBe('123 457 $')
    expect(moneyCompact(123_456_789, 'en')).toBe('$1.2M')
    expect(moneyCompact(5_000, 'en')).toBe('$50')
  })

  it('formats counts and percentages', () => {
    expect(count(12345, 'en')).toBe('12,345')
    expect(percent(0.256, 'en')).toBe('26%')
    expect(percent(0.004, 'en')).toBe('0.4%')
    expect(percent(0, 'en')).toBe('0%')
    expect(signedPercent(0.256, 'en')).toBe('+26%')
    expect(signedPercent(-0.05, 'en')).toBe('−5%')
    expect(signedPercent(0, 'en')).toBe('0%')
    expect(signedPercent(null, 'en')).toBe('–')
  })

  it('formats dates and ranges', () => {
    expect(date('2026-12-21', 'en')).toBe('Dec 21, 2026')
    expect(plain(range('2026-01-01', '2026-12-22', 'en'))).toBe(
      'Jan 1 – Dec 21, 2026',
    )
  })

  it('labels buckets', () => {
    expect(bucketLabel('2026-12-21', 'day', 'en')).toBe('Dec 21')
    expect(bucketLabel('2026-12-21', 'week', 'en', 'long')).toBe('Dec 21, 2026')
    expect(bucketLabel('2026-12-01', 'month', 'en')).toBe('Dec 2026')
    expect(bucketLabel('2026-12-01', 'month', 'en', 'long')).toBe(
      'December 2026',
    )
    expect(bucketLabel('2026-10-01', 'quarter', 'en')).toBe('Q4 2026')
    expect(bucketLabel('2026-01-01', 'year', 'en')).toBe('2026')
  })

  it('says how long ago', () => {
    const now = '2026-12-21T14:00:00Z'
    expect(ago('2026-12-21T13:30:00Z', now, 'en')).toBe('30 minutes ago')
    expect(ago('2026-12-21T11:00:00Z', now, 'en')).toBe('3 hours ago')
    expect(ago('2026-12-19T14:00:00Z', now, 'en')).toBe('2 days ago')
  })
})
