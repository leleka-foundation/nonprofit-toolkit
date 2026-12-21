/**
 * Breakdown dimensions: how a donation is grouped for each one.
 */
import type { Donation } from './data'
import type { Dimension } from './state'

/** Gift sizes, smallest first, by gross US dollars. */
export const SIZE_KEYS = [
  'lt100',
  '100_500',
  '500_1k',
  '1k_10k',
  '10k_plus',
] as const

export const RECURRING_KEYS = ['recurring', 'one_time', 'unknown'] as const

/** Key for donations a source left blank on this dimension. */
export const NONE_KEY = 'none'

/** Key for everything folded together past the named series. */
export const OTHER_KEY = 'other'

/** Named series a chart draws before folding the rest into "other". */
export const MAX_SERIES = 7

const CARD = new Set([
  'credit_card',
  'card',
  'bluesnap',
  'bluesnap_(apple_pay)',
  'braintree',
])

/**
 * Collapse the payment methods sources report into a shared vocabulary.
 * Unrecognized methods keep their own (normalized) name.
 */
export function channelKey(channel: string | null): string {
  if (channel === null) return NONE_KEY
  const key = channel.trim().toLowerCase().replace(/\s+/g, '_')
  if (key === '') return NONE_KEY
  if (CARD.has(key)) return 'card'
  if (key === 'my_rewards') return 'rewards'
  if (key === 'ach' || key === 'wire') return 'bank_transfer'
  if (key === 'donation') return 'other_method'
  if (key === 'other') return 'other_method'
  return key
}

export function sizeKey(grossCents: number): string {
  if (grossCents < 10_000) return 'lt100'
  if (grossCents < 50_000) return '100_500'
  if (grossCents < 100_000) return '500_1k'
  if (grossCents < 1_000_000) return '1k_10k'
  return '10k_plus'
}

export function dimensionKey(dimension: Dimension, d: Donation): string {
  switch (dimension) {
    case 'source':
      return d.source
    case 'channel':
      return channelKey(d.channel)
    case 'campaign':
      return d.campaign ?? NONE_KEY
    case 'recurring':
      return d.recurring === null
        ? 'unknown'
        : d.recurring
          ? 'recurring'
          : 'one_time'
    case 'size':
      return sizeKey(d.gross)
    case 'currency':
      return d.currency
  }
}

/** Whether a dimension's values have a natural order (smallest first). */
export function isOrdinal(dimension: Dimension): boolean {
  return dimension === 'size'
}

/**
 * Every key of a dimension in a stable order: fixed for gift size and
 * recurrence, otherwise by all-time amount. Colors follow this order, so a
 * source keeps its color whatever period or filter is chosen.
 */
export function rankKeys(
  dimension: Dimension,
  donations: Donation[],
): string[] {
  if (dimension === 'size') return [...SIZE_KEYS]
  if (dimension === 'recurring') return [...RECURRING_KEYS]
  const totals = new Map<string, number>()
  for (const d of donations) {
    const key = dimensionKey(dimension, d)
    totals.set(key, (totals.get(key) ?? 0) + d.gross)
  }
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key]) => key)
}
