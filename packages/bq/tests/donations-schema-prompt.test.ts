import { SourceEnum } from '@donations-etl/types'
import { describe, expect, it } from 'vitest'
import { buildDonationsSchemaPrompt } from '../src/donations-schema-prompt'

describe('buildDonationsSchemaPrompt', () => {
  const prompt = buildDonationsSchemaPrompt('my-project.donations')

  it('names the fully-qualified events table', () => {
    expect(prompt).toContain('The table is `my-project.donations.events`')
  })

  it('lists every supported source, so a new connector reaches the prompt', () => {
    const sourceRow = prompt
      .split('\n')
      .find((line) => line.startsWith('| source | STRING |'))
    expect(sourceRow).toBe(
      `| source | STRING | Payment platform: ${SourceEnum.options.map((s) => `'${s}'`).join(', ')} |`,
    )
    expect(sourceRow).toContain("'benevity'")
  })

  it('documents is_recurring and that NULL is not one-off', () => {
    expect(prompt).toContain(
      '| is_recurring | BOOL | TRUE = recurring gift, FALSE = known one-off, NULL = source has no signal |',
    )
    expect(prompt).toContain(
      '12. **Recurring** means `is_recurring = TRUE`. NULL means the source has no signal (bank, Wise, Venmo, checks), so never count NULL as one-off: one-off means `is_recurring = FALSE`.',
    )
  })
})
