import { describe, expect, it } from 'vitest'
import { MESSAGES, detectLang, keyLabel, titleCase } from '../src/i18n'
import { DIMENSIONS } from '../src/state'

const en = MESSAGES.en
const uk = MESSAGES.uk

describe('messages', () => {
  it('has the same keys in both languages', () => {
    const shape = (o: unknown, prefix = ''): string[] =>
      typeof o === 'object' && o !== null
        ? Object.keys(o)
            .flatMap((k) => shape(Reflect.get(o, k), `${prefix}${k}.`))
            .sort()
        : [prefix]
    expect(shape(uk)).toEqual(shape(en))
  })

  it('renders the parameterized strings', () => {
    for (const m of [en, uk]) {
      expect(m.sourcesSelected(1)).toMatch(/1/)
      expect(m.sourcesSelected(3)).toMatch(/3/)
      expect(m.vs('x')).toContain('x')
      expect(m.breakdownTitle('Source').toLowerCase()).toContain('source')
      expect(m.showAll(9)).toContain('9')
      expect(m.pipelineOk('now')).toContain('now')
      expect(m.pipelineFailed('now')).toContain('now')
      expect(m.unconverted('EUR')).toContain('EUR')
      expect(m.updated('today')).toContain('today')
      expect(m.slackRaised('$5')).toContain('$5')
    }
    expect(en.sourcesSelected(1)).toBe('1 source')
  })
})

describe('detectLang', () => {
  it('prefers Ukrainian when the browser lists it', () => {
    expect(detectLang(['en-US', 'uk-UA'])).toBe('uk')
    expect(detectLang(['ru', 'en'])).toBe('en')
    expect(detectLang([])).toBe('en')
  })
})

describe('keyLabel', () => {
  it('labels keys of every dimension', () => {
    expect(DIMENSIONS.map((d) => keyLabel(en, d, 'other'))).toEqual(
      Array(6).fill('Other'),
    )
    expect(keyLabel(en, 'source', 'check_deposits')).toBe('Checks')
    expect(keyLabel(uk, 'source', 'check_deposits')).toBe('Чеки')
    expect(keyLabel(en, 'source', 'new_platform')).toBe('New platform')
    expect(keyLabel(en, 'channel', 'card')).toBe('Card')
    expect(keyLabel(en, 'channel', 'crypto')).toBe('Crypto')
    expect(keyLabel(en, 'campaign', 'none')).toBe('Not set')
    expect(keyLabel(en, 'campaign', 'Winter')).toBe('Winter')
    expect(keyLabel(en, 'recurring', 'recurring')).toBe('Recurring')
    expect(keyLabel(en, 'recurring', 'x')).toBe('x')
    expect(keyLabel(en, 'size', '10k_plus')).toBe('$10,000 and up')
    expect(keyLabel(en, 'size', 'x')).toBe('x')
    expect(keyLabel(en, 'currency', 'EUR')).toBe('EUR')
  })

  it('title-cases ids', () => {
    expect(titleCase('check_deposits')).toBe('Check deposits')
    expect(titleCase('')).toBe('')
  })
})
