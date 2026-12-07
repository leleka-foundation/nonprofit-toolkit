/**
 * Tests for check deposits transformer functions.
 */
import { DateTime } from 'luxon'
import { describe, expect, it } from 'vitest'
import { CheckDepositRowSchema } from '../../src/check-deposits/schema'
import {
  generateExternalId,
  parseAddress,
  transformCheckDepositRow,
  transformCheckDepositRows,
} from '../../src/check-deposits/transformer'

describe('parseAddress', () => {
  it('returns null for empty string', () => {
    expect(parseAddress('')).toBeNull()
  })

  it('returns null for whitespace-only string', () => {
    expect(parseAddress('   ')).toBeNull()
  })

  it('parses address into line1 with US country', () => {
    const result = parseAddress('200 Myrtle Ave, Mill Valley CA 94941-1040')

    expect(result).toEqual({
      line1: '200 Myrtle Ave, Mill Valley CA 94941-1040',
      line2: null,
      city: null,
      state: null,
      postal_code: null,
      country: 'US',
    })
  })

  it('trims whitespace from address', () => {
    const result = parseAddress('  123 Main St  ')

    expect(result?.line1).toBe('123 Main St')
  })

  it('handles multi-line address as single line', () => {
    const result = parseAddress('123 Main St, Suite 100, City, ST 12345')

    expect(result?.line1).toBe('123 Main St, Suite 100, City, ST 12345')
  })
})

describe('generateExternalId', () => {
  const baseRow = CheckDepositRowSchema.parse({
    check_number: '12345',
    check_date: '9/18/2023',
    deposit_date: '9/20/2023',
    payer_name: 'Vanguard Charitable',
    donor_name: 'John Doe',
    amount: '$2,000',
    donor_email: '',
    donor_address: '',
    bank_contact_info: '',
    image_file: '',
  })

  it('generates deterministic ID for same input', () => {
    const id1 = generateExternalId(baseRow)
    const id2 = generateExternalId(baseRow)

    expect(id1).toBe(id2)
  })

  it('generates different IDs for different check numbers', () => {
    const row2 = { ...baseRow, check_number: '67890' }

    const id1 = generateExternalId(baseRow)
    const id2 = generateExternalId(row2)

    expect(id1).not.toBe(id2)
  })

  it('includes "check_" prefix', () => {
    const id = generateExternalId(baseRow)

    expect(id.startsWith('check_')).toBe(true)
  })

  it('generates different IDs for different payer names', () => {
    const row2 = { ...baseRow, payer_name: 'Schwab Charitable' }

    const id1 = generateExternalId(baseRow)
    const id2 = generateExternalId(row2)

    expect(id1).not.toBe(id2)
  })

  it('generates same ID when only non-key fields differ', () => {
    // Only payer_name + check_number determine the ID
    const row2 = {
      ...baseRow,
      donor_name: 'Jane Doe',
      amount: '$3,000',
      deposit_date: '10/1/2023',
    }

    const id1 = generateExternalId(baseRow)
    const id2 = generateExternalId(row2)

    expect(id1).toBe(id2)
  })
})

describe('transformCheckDepositRow', () => {
  const runId = '550e8400-e29b-41d4-a716-446655440000'

  const baseRow = CheckDepositRowSchema.parse({
    check_number: '12345',
    check_date: '9/18/2023',
    deposit_date: '9/20/2023',
    payer_name: 'Vanguard Charitable',
    donor_name: 'John Doe',
    amount: '$2,000',
    donor_email: 'john@example.com',
    donor_address: '123 Main St, City, ST 12345',
    bank_contact_info: 'Contact: Jane at Vanguard',
    image_file: 'checks-2023.csv',
  })

  it('transforms basic row correctly', () => {
    const result = transformCheckDepositRow(baseRow, runId)

    expect(result.source).toBe('check_deposits')

    expect(result.is_recurring).toBeNull()
    expect(result.external_id).toMatch(/^check_/)
    expect(result.amount_cents).toBe(200000)
    expect(result.fee_cents).toBe(0)
    expect(result.net_amount_cents).toBe(200000)
    expect(result.currency).toBe('USD')
    expect(result.donor_name).toBe('John Doe')
    expect(result.payer_name).toBe('Vanguard Charitable')
    expect(result.donor_email).toBe('john@example.com')
    expect(result.status).toBe('succeeded')
    expect(result.payment_method).toBe('check')
    expect(result.run_id).toBe(runId)
  })

  it('uses the parsed deposit_date as event_ts and check_date as created_at', () => {
    const result = transformCheckDepositRow(baseRow, runId)

    expect(result.event_ts).toBe('2023-09-20T00:00:00.000Z')
    expect(result.created_at).toBe('2023-09-18T00:00:00.000Z')
  })

  it('uses deposit_date as event_ts', () => {
    const result = transformCheckDepositRow(baseRow, runId)
    const eventTs = DateTime.fromISO(result.event_ts, { zone: 'utc' })

    expect(eventTs.month).toBe(9)
    expect(eventTs.day).toBe(20)
    expect(eventTs.year).toBe(2023)
  })

  it('uses check_date as created_at', () => {
    const result = transformCheckDepositRow(baseRow, runId)
    const createdAt = DateTime.fromISO(result.created_at, { zone: 'utc' })

    expect(createdAt.month).toBe(9)
    expect(createdAt.day).toBe(18)
    expect(createdAt.year).toBe(2023)
  })

  it('includes check details in source_metadata', () => {
    const result = transformCheckDepositRow(baseRow, runId)

    expect(result.source_metadata.check_number).toBe('12345')
    expect(result.source_metadata.check_date).toBe('9/18/2023')
    expect(result.source_metadata.bank_contact_info).toBe(
      'Contact: Jane at Vanguard',
    )
    expect(result.source_metadata.image_file).toBe('checks-2023.csv')
  })

  it('handles empty image_file in source_metadata', () => {
    const row = { ...baseRow, image_file: '' }
    const result = transformCheckDepositRow(row, runId)

    expect(result.source_metadata.image_file).toBeNull()
  })

  it('parses donor address', () => {
    const result = transformCheckDepositRow(baseRow, runId)

    expect(result.donor_address).toEqual({
      line1: '123 Main St, City, ST 12345',
      line2: null,
      city: null,
      state: null,
      postal_code: null,
      country: 'US',
    })
  })

  it('returns null for empty donor address', () => {
    const row = { ...baseRow, donor_address: '' }
    const result = transformCheckDepositRow(row, runId)

    expect(result.donor_address).toBeNull()
  })

  it('validates and sets donor email', () => {
    const result = transformCheckDepositRow(baseRow, runId)

    expect(result.donor_email).toBe('john@example.com')
  })

  it('returns null for empty donor email', () => {
    const row = { ...baseRow, donor_email: '' }
    const result = transformCheckDepositRow(row, runId)

    expect(result.donor_email).toBeNull()
  })

  it('returns null for invalid email (no @)', () => {
    const row = { ...baseRow, donor_email: 'invalid-email' }
    const result = transformCheckDepositRow(row, runId)

    expect(result.donor_email).toBeNull()
  })

  it('returns null for email with @ at start', () => {
    const row = { ...baseRow, donor_email: '@example.com' }
    const result = transformCheckDepositRow(row, runId)

    expect(result.donor_email).toBeNull()
  })

  it('returns null for email with @ at end', () => {
    const row = { ...baseRow, donor_email: 'user@' }
    const result = transformCheckDepositRow(row, runId)

    expect(result.donor_email).toBeNull()
  })

  it('sets donor_phone to null', () => {
    const result = transformCheckDepositRow(baseRow, runId)

    expect(result.donor_phone).toBeNull()
  })

  it('sets description to null', () => {
    const result = transformCheckDepositRow(baseRow, runId)

    expect(result.description).toBeNull()
  })

  it('sets attribution fields to null', () => {
    const result = transformCheckDepositRow(baseRow, runId)

    expect(result.attribution).toBeNull()
    expect(result.attribution_human).toBeNull()
  })

  it('sets ingested_at to current time', () => {
    const before = DateTime.utc()
    const result = transformCheckDepositRow(baseRow, runId)
    const after = DateTime.utc()

    const ingestedAt = DateTime.fromISO(result.ingested_at, { zone: 'utc' })
    expect(ingestedAt >= before).toBe(true)
    expect(ingestedAt <= after).toBe(true)
  })

  it('handles empty donor_name', () => {
    const row = { ...baseRow, donor_name: '' }
    const result = transformCheckDepositRow(row, runId)

    expect(result.donor_name).toBeNull()
  })

  it('handles empty payer_name', () => {
    const row = { ...baseRow, payer_name: '' }
    const result = transformCheckDepositRow(row, runId)

    expect(result.payer_name).toBeNull()
  })
})

describe('transformCheckDepositRows', () => {
  const runId = '550e8400-e29b-41d4-a716-446655440000'

  const createRow = (id: number) =>
    CheckDepositRowSchema.parse({
      check_number: `${10000 + id}`,
      check_date: `9/${id}/2023`,
      deposit_date: `9/${id + 1}/2023`,
      payer_name: `Payer ${id}`,
      donor_name: `Donor ${id}`,
      amount: `$${id * 1000}`,
      donor_email: '',
      donor_address: '',
      bank_contact_info: '',
      image_file: '',
    })

  it('transforms multiple rows', () => {
    const rows = [createRow(1), createRow(2), createRow(3)]

    const result = transformCheckDepositRows(rows, runId)

    expect(result).toHaveLength(3)
    expect(result[0]?.donor_name).toBe('Donor 1')
    expect(result[1]?.donor_name).toBe('Donor 2')
    expect(result[2]?.donor_name).toBe('Donor 3')
  })

  it('returns empty array for empty input', () => {
    const result = transformCheckDepositRows([], runId)

    expect(result).toEqual([])
  })

  it('sets same runId for all events', () => {
    const rows = [createRow(1), createRow(2)]

    const result = transformCheckDepositRows(rows, runId)

    expect(result[0]?.run_id).toBe(runId)
    expect(result[1]?.run_id).toBe(runId)
  })
})
