/**
 * Zod schemas for Google Sheets check deposits data.
 *
 * Validates rows from the check deposits spreadsheet.
 */
import { z } from 'zod'

import { parseAmountToCents, parseDateToISO } from './parse'

/**
 * Raw row from Google Sheets.
 *
 * Headers: check_date, check_number, image_file, deposit_date, payer_name,
 *          donor_name, amount, donor_email, donor_address, bank_contact_info
 *
 * Unique key: payer_name + check_number
 */
const CheckDepositSheetRowSchema = z.object({
  // Required fields
  check_number: z.string().min(1, 'check_number is required'),
  check_date: z.string().min(1, 'check_date is required'),
  deposit_date: z.string().min(1, 'deposit_date is required'),
  payer_name: z.string().min(1, 'payer_name is required'),
  donor_name: z.string().min(1, 'donor_name is required'),
  amount: z.string().min(1, 'amount is required'), // "$2,000" format
  // Optional fields
  donor_email: z.string().default(''),
  donor_address: z.string().default(''),
  bank_contact_info: z.string().default(''),
  image_file: z.string().default(''), // Scan of the check, for traceability
})

/**
 * A sheet row whose amount and dates have been read.
 *
 * A row whose amount or dates can't be read fails validation, so it is
 * skipped and reported instead of being loaded as $0 or dated to the run.
 */
export const CheckDepositRowSchema = CheckDepositSheetRowSchema.transform(
  (row, ctx) => {
    const amount_cents = parseAmountToCents(row.amount)
    const deposit_ts = parseDateToISO(row.deposit_date)
    const check_ts = parseDateToISO(row.check_date)

    if (amount_cents === null) {
      ctx.addIssue({
        code: 'custom',
        message: `amount "${row.amount}" is not a positive dollar amount`,
        input: row.amount,
      })
    }
    if (deposit_ts === null) {
      ctx.addIssue({
        code: 'custom',
        message: `deposit_date "${row.deposit_date}" is not M/D/YYYY or YYYY-MM-DD`,
        input: row.deposit_date,
      })
    }
    if (check_ts === null) {
      ctx.addIssue({
        code: 'custom',
        message: `check_date "${row.check_date}" is not M/D/YYYY or YYYY-MM-DD`,
        input: row.check_date,
      })
    }
    if (amount_cents === null || deposit_ts === null || check_ts === null) {
      return z.NEVER
    }

    return { ...row, amount_cents, deposit_ts, check_ts }
  },
)

export type CheckDepositRow = z.output<typeof CheckDepositRowSchema>

/**
 * Configuration for the check deposits connector.
 */
export const CheckDepositsConfigSchema = z.object({
  spreadsheetId: z.string().min(1, 'spreadsheetId is required'),
  sheetName: z.string().default('checks'),
})

export type CheckDepositsConfig = z.infer<typeof CheckDepositsConfigSchema>
