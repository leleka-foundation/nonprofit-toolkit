/**
 * Tests for the private-data check that keeps organization and donor data out
 * of this public repository.
 */
import { describe, expect, it, vi } from 'vitest'
import {
  ALLOW_MARKER,
  checkPrivateData,
  collectDenylist,
  formatFindings,
  listFiles,
  parseArgs,
  parseDenylist,
  parseEnvFile,
  redact,
  scanFile,
  scanLine,
  type CommandRunner,
} from './private-data-lib'

describe('parseDenylist', () => {
  it('splits on newlines and commas, lowercases and trims', () => {
    expect(parseDenylist('Acme Relief Fund\n acme-gcp-123 ,ACME.ORG')).toEqual([
      'acme relief fund',
      'acme-gcp-123',
      'acme.org',
    ])
  })

  it('drops blanks, comments and terms shorter than four characters', () => {
    expect(parseDenylist('\n# a comment\nabc\n, ,abcd\n')).toEqual(['abcd'])
  })
})

describe('parseEnvFile', () => {
  it('reads KEY=value lines and strips matching quotes', () => {
    expect(
      parseEnvFile(
        '# comment\nORG_NAME="Your Organization"\nPROJECT_ID=my-project\nBAD LINE\nREGION=\'us\'\nEMPTY=',
      ),
    ).toEqual({
      ORG_NAME: 'Your Organization',
      PROJECT_ID: 'my-project',
      REGION: 'us',
      EMPTY: '',
    })
  })
})

describe('collectDenylist', () => {
  const example = 'ORG_NAME=Your Organization\nPROJECT_ID=\n'

  it('merges the env var, the denylist file and identifying .env values', () => {
    expect(
      collectDenylist(
        {
          PRIVATE_DATA_DENYLIST: 'Secret Term,other-term',
          PROJECT_ID: 'acme-gcp-123',
          ORG_NAME: 'Acme Relief Fund',
          REGION: 'us-central1',
        },
        'file-term\n# comment',
        example,
      ),
    ).toEqual([
      'secret term',
      'other-term',
      'file-term',
      'acme-gcp-123',
      'acme relief fund',
    ])
  })

  it('skips values still equal to the .env.example placeholder, blank values and duplicates', () => {
    expect(
      collectDenylist(
        {
          ORG_NAME: 'Your Organization',
          PROJECT_ID: '  ',
          BUCKET: 'acme-bucket',
          PRIVATE_DATA_DENYLIST: 'ACME-BUCKET',
        },
        '',
        example,
      ),
    ).toEqual(['acme-bucket'])
  })

  it('returns no terms when nothing is configured', () => {
    expect(collectDenylist({}, '', '')).toEqual([])
  })
})

describe('scanLine', () => {
  it('flags real-looking email addresses', () => {
    expect(scanLine('contact: jane.donor@gmail.com', [])).toEqual([
      { rule: 'email', match: 'jane.donor@gmail.com' },
    ])
  })

  it('allows reserved example domains and known public addresses', () => {
    const line = [
      'a@example.com',
      'b@example.org',
      'c@example.net',
      'd@acme.example',
      'e@donor.test',
      'f@nowhere.invalid',
      'g@box.localhost',
      '1+bot@users.noreply.github.com',
      'Co-Authored-By: noreply@anthropic.com',
      'git@github.com:owner/repo',
    ].join(' ')
    expect(scanLine(line, [])).toEqual([])
  })

  it('does not treat SQL-style `PROJECT.@DATASET.events` as an email', () => {
    expect(scanLine('FROM `PROJECT.@DATASET.events`', [])).toEqual([])
  })

  it('flags US phone numbers unless the area code or exchange is 555', () => {
    expect(
      scanLine('call (415) 867-5309, (415) 555-0100 or 555-234-4567', []),
    ).toEqual([{ rule: 'phone', match: '(415) 867-5309' }])
    expect(scanLine('at 855-812-4430', [])).toEqual([
      { rule: 'phone', match: '855-812-4430' },
    ])
  })

  it('does not flag dates, IDs or long digit runs as phone numbers', () => {
    expect(
      scanLine('2026-01-15 id 1111111-1111 ref 000000-0000 12345678901', []),
    ).toEqual([])
  })

  it('flags EINs other than the placeholders', () => {
    expect(
      scanLine('EIN 47-2377309, example 12-3456789, unset 00-0000000', []),
    ).toEqual([{ rule: 'ein', match: '47-2377309' }])
  })

  it('matches denylist terms case-insensitively', () => {
    expect(scanLine('Charity: ACME RELIEF FUND', ['acme relief fund'])).toEqual(
      [{ rule: 'denylist', match: 'acme relief fund' }],
    )
  })

  it('skips any line carrying the allow marker', () => {
    expect(
      scanLine(`support 855-812-4430 ACME RELIEF FUND // ${ALLOW_MARKER}`, [
        'acme relief fund',
      ]),
    ).toEqual([])
  })
})

describe('scanFile', () => {
  it('reports each finding with its 1-based line number', () => {
    expect(
      scanFile(
        'packages/x/tests/fixture.test.ts',
        'ok line\nemail: jane@gmail.com\nein 47-2377309',
        [],
      ),
    ).toEqual([
      {
        file: 'packages/x/tests/fixture.test.ts',
        line: 2,
        rule: 'email',
        match: 'jane@gmail.com',
      },
      {
        file: 'packages/x/tests/fixture.test.ts',
        line: 3,
        rule: 'ein',
        match: '47-2377309',
      },
    ])
  })

  it('skips LICENSE, lockfiles, binaries and its own tests', () => {
    const bad = 'Copyright Acme Relief Fund jane@gmail.com'
    expect(scanFile('LICENSE', bad, ['acme relief fund'])).toEqual([])
    expect(scanFile('bun.lock', bad, [])).toEqual([])
    expect(scanFile('apps/x/bun.lock', bad, [])).toEqual([])
    expect(scanFile('docs/logo.PNG', bad, [])).toEqual([])
    expect(scanFile('scripts/private-data-lib.test.ts', bad, [])).toEqual([])
    expect(scanFile('data.bin', `a\0${bad}`, [])).toEqual([])
  })
})

describe('redact', () => {
  it('keeps three leading characters of long values', () => {
    expect(redact('jane@gmail.com')).toBe('jan***********')
  })

  it('keeps one leading character of short values', () => {
    expect(redact('abcdefgh')).toBe('a*******')
  })
})

describe('formatFindings', () => {
  it('lists redacted findings and explains how to fix them', () => {
    const report = formatFindings([
      { file: 'a.ts', line: 4, rule: 'email', match: 'jane@gmail.com' },
    ])
    expect(report).toContain('BLOCKED: possible private data')
    expect(report).toContain('  a.ts:4  [email]  jan***********')
    expect(report).not.toContain('jane@gmail.com')
    expect(report).toContain(`add "${ALLOW_MARKER}" to that line`)
  })
})

describe('parseArgs', () => {
  it('defaults to staged files', () => {
    expect(parseArgs([])._unsafeUnwrap()).toEqual({ all: false })
  })

  it('accepts --all', () => {
    expect(parseArgs(['--all'])._unsafeUnwrap()).toEqual({ all: true })
  })

  it('reports --help as a usage result instead of exiting', () => {
    expect(parseArgs(['--help'])._unsafeUnwrapErr().type).toBe('usage')
  })

  it('rejects unknown options', () => {
    expect(parseArgs(['--nope'])._unsafeUnwrapErr()).toEqual({
      type: 'usage',
      message: "error: unknown option '--nope'",
    })
  })
})

function fakeGit(
  files: Record<string, string>,
  overrides: Partial<Record<string, { code: number; stderr: string }>> = {},
): CommandRunner {
  return vi.fn<CommandRunner>((_command, args) => {
    const key = args.join(' ')
    const override = overrides[key]
    if (override) return Promise.resolve({ ...override, stdout: '' })
    if (args[0] === 'show') {
      const path = (args[1] ?? '').slice(1)
      return Promise.resolve({ code: 0, stdout: files[path] ?? '', stderr: '' })
    }
    return Promise.resolve({
      code: 0,
      stdout: Object.keys(files).join('\0') + '\0',
      stderr: '',
    })
  })
}

describe('listFiles', () => {
  it('lists staged additions and modifications by default', async () => {
    const runner = fakeGit({ 'a.ts': '', 'b.ts': '' })
    expect((await listFiles({ all: false }, runner))._unsafeUnwrap()).toEqual([
      'a.ts',
      'b.ts',
    ])
    expect(runner).toHaveBeenCalledWith('git', [
      'diff',
      '--cached',
      '--name-only',
      '--diff-filter=ACMR',
      '-z',
    ])
  })

  it('lists every tracked file with --all', async () => {
    const runner = fakeGit({ 'a.ts': '' })
    expect((await listFiles({ all: true }, runner))._unsafeUnwrap()).toEqual([
      'a.ts',
    ])
    expect(runner).toHaveBeenCalledWith('git', ['ls-files', '-z'])
  })

  it('reports a git failure with its stderr', async () => {
    const runner = fakeGit(
      {},
      { 'ls-files -z': { code: 128, stderr: 'fatal: not a git repository\n' } },
    )
    expect((await listFiles({ all: true }, runner))._unsafeUnwrapErr()).toEqual(
      {
        type: 'git',
        message: 'git ls-files -z exited 128: fatal: not a git repository',
      },
    )
  })

  it('reports a git that cannot be started', async () => {
    const runner = vi.fn<CommandRunner>(() =>
      Promise.reject(new Error('spawn git ENOENT')),
    )
    expect((await listFiles({ all: true }, runner))._unsafeUnwrapErr()).toEqual(
      { type: 'git', message: 'git ls-files -z: Error: spawn git ENOENT' },
    )
  })
})

describe('checkPrivateData', () => {
  it('scans the staged content of each file', async () => {
    const runner = fakeGit({
      'clean.ts': 'const email = "jane@example.com"',
      'leak.ts': 'line one\nconst org = "Acme Relief Fund"',
    })
    const result = await checkPrivateData(
      { all: false },
      ['acme relief fund'],
      runner,
    )
    expect(result._unsafeUnwrap()).toEqual([
      { file: 'leak.ts', line: 2, rule: 'denylist', match: 'acme relief fund' },
    ])
    expect(runner).toHaveBeenCalledWith('git', ['show', ':leak.ts'])
  })

  it('finds nothing when no files are staged', async () => {
    const runner = vi.fn<CommandRunner>(() =>
      Promise.resolve({ code: 0, stdout: '', stderr: '' }),
    )
    expect(
      (await checkPrivateData({ all: false }, [], runner))._unsafeUnwrap(),
    ).toEqual([])
  })

  it('stops at the first file git cannot show', async () => {
    const runner = fakeGit(
      { 'a.ts': 'x', 'b.ts': 'y' },
      { 'show :a.ts': { code: 128, stderr: 'fatal: bad path' } },
    )
    expect(
      (await checkPrivateData({ all: true }, [], runner))._unsafeUnwrapErr(),
    ).toEqual({
      type: 'git',
      message: 'git show :a.ts exited 128: fatal: bad path',
    })
    expect(runner).not.toHaveBeenCalledWith('git', ['show', ':b.ts'])
  })
})
