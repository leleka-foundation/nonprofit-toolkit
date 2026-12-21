/**
 * Number and date formatting per language.
 */
import type { Lang, ResolvedGranularity } from './state'

export const LOCALES: Record<Lang, string> = { en: 'en-US', uk: 'uk-UA' }

/** US cents as whole dollars: $12,345. */
export function money(cents: number, lang: Lang): string {
  return new Intl.NumberFormat(LOCALES[lang], {
    style: 'currency',
    currency: 'USD',
    currencyDisplay: 'narrowSymbol',
    maximumFractionDigits: 0,
  }).format(cents / 100)
}

/** US cents, compact for axes and tight spaces: $1.2M. */
export function moneyCompact(cents: number, lang: Lang): string {
  return new Intl.NumberFormat(LOCALES[lang], {
    style: 'currency',
    currency: 'USD',
    currencyDisplay: 'narrowSymbol',
    notation: 'compact',
    maximumFractionDigits: Math.abs(cents) >= 100_000 ? 1 : 0,
  }).format(cents / 100)
}

export function count(n: number, lang: Lang): string {
  return new Intl.NumberFormat(LOCALES[lang]).format(n)
}

export function percent(share: number, lang: Lang): string {
  return new Intl.NumberFormat(LOCALES[lang], {
    style: 'percent',
    maximumFractionDigits: share !== 0 && Math.abs(share) < 0.01 ? 1 : 0,
  }).format(share)
}

/** A signed change: +12%, −4%, or an en dash when there is none. */
export function signedPercent(change: number | null, lang: Lang): string {
  if (change === null) return '–'
  const text = new Intl.NumberFormat(LOCALES[lang], {
    style: 'percent',
    maximumFractionDigits: Math.abs(change) < 0.1 ? 1 : 0,
    signDisplay: 'exceptZero',
  }).format(change)
  return text.replace('-', '−')
}

const utc = (iso: string): Date => new Date(`${iso}T00:00:00Z`)

/** A calendar date: Dec 21, 2026. */
export function date(iso: string, lang: Lang): string {
  return new Intl.DateTimeFormat(LOCALES[lang], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(utc(iso))
}

/** A half-open range as its first and last day: Jan 1 – Dec 21, 2026. */
export function range(from: string, toExclusive: string, lang: Lang): string {
  const last = new Date(utc(toExclusive).getTime() - 86_400_000)
  return new Intl.DateTimeFormat(LOCALES[lang], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatRange(utc(from), last)
}

/** Label for a chart bucket starting on a date. */
export function bucketLabel(
  start: string,
  granularity: ResolvedGranularity,
  lang: Lang,
  style: 'short' | 'long' = 'short',
): string {
  const locale = LOCALES[lang]
  const d = utc(start)
  switch (granularity) {
    case 'day':
    case 'week':
      return new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'short',
        ...(style === 'long' ? { year: 'numeric' } : {}),
        timeZone: 'UTC',
      }).format(d)
    case 'month':
      return new Intl.DateTimeFormat(locale, {
        month: style === 'long' ? 'long' : 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(d)
    case 'quarter':
      return `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${d.getUTCFullYear()}`
    case 'year':
      return String(d.getUTCFullYear())
  }
}

/** "3 hours ago" from two ISO timestamps. */
export function ago(then: string, now: string, lang: Lang): string {
  const seconds = (Date.parse(then) - Date.parse(now)) / 1000
  const rtf = new Intl.RelativeTimeFormat(LOCALES[lang], { numeric: 'auto' })
  const abs = Math.abs(seconds)
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute')
  if (abs < 86_400) return rtf.format(Math.round(seconds / 3600), 'hour')
  return rtf.format(Math.round(seconds / 86_400), 'day')
}
