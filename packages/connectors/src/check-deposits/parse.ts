/**
 * Parsers for the free-text cells of the check deposits spreadsheet.
 *
 * Each returns null when the cell can't be read, so that the row is rejected
 * instead of loaded with a made-up value.
 */
import { dollarsToCents } from '@donations-etl/types'
import { DateTime } from 'luxon'

/** A dollar amount such as "2000", "$2,000" or "$1,234.56". */
const DOLLAR_AMOUNT = /^\d+(\.\d{1,2})?$/

/** Date formats used in the sheet: "9/18/2023", "09/18/2023", "2026-01-27". */
const DATE_FORMATS = ['M/d/yyyy', 'yyyy-MM-dd']

/**
 * Parse an amount like "$2,000" or "1234.56" to cents.
 *
 * Returns null for anything that isn't a positive dollar amount.
 */
export function parseAmountToCents(amountStr: string): number | null {
  const cleaned = amountStr.replace(/[$,]/g, '').trim()
  if (!DOLLAR_AMOUNT.test(cleaned)) {
    return null
  }
  const cents = dollarsToCents(Number(cleaned))
  return cents > 0 ? cents : null
}

/**
 * Parse a date like "9/18/2023" or "2026-01-27" to an ISO datetime at UTC
 * midnight.
 *
 * Returns null for any other format.
 */
export function parseDateToISO(dateStr: string): string | null {
  const trimmed = dateStr.trim()
  for (const format of DATE_FORMATS) {
    const dt = DateTime.fromFormat(trimmed, format, { zone: 'utc' })
    if (dt.isValid) {
      return dt.toISO()
    }
  }
  return null
}
