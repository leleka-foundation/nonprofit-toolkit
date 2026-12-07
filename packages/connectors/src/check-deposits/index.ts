/**
 * Check Deposits connector exports.
 *
 * Reads donation data from Google Sheets check deposits spreadsheet.
 */

// Client
export { CheckDepositsClient } from './client'

// Connector
export {
  CheckDepositsConnector,
  type CheckDepositsConnectorOptions,
  type ICheckDepositsClient,
} from './connector'

// Schema (CheckDepositsConfig is exported from ../types)
export {
  CheckDepositRowSchema,
  CheckDepositsConfigSchema,
  type CheckDepositRow,
} from './schema'

// Cell parsers
export { parseAmountToCents, parseDateToISO } from './parse'

// Transformer
export {
  generateExternalId,
  parseAddress,
  transformCheckDepositRow,
  transformCheckDepositRows,
} from './transformer'
