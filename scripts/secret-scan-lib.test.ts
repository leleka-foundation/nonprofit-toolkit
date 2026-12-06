/**
 * Tests for the Betterleaks pre-commit wrapper.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  BETTERLEAKS_INSTALL,
  BETTERLEAKS_VERSION,
  STAGED_SCAN_ARGS,
  scanStagedSecrets,
  type CommandRunner,
} from './secret-scan-lib'

const runnerReturning = (code: number, stdout = '', stderr = '') =>
  vi.fn<CommandRunner>(() => Promise.resolve({ code, stdout, stderr }))

describe('scanStagedSecrets', () => {
  it('scans the staged diff with redaction and passes when clean', async () => {
    const runner = runnerReturning(0, '', 'no leaks found')
    expect((await scanStagedSecrets(runner)).isOk()).toBe(true)
    expect(runner).toHaveBeenCalledWith('betterleaks', STAGED_SCAN_ARGS)
    expect(STAGED_SCAN_ARGS).toEqual([
      'git',
      '--pre-commit',
      '--staged',
      '--redact',
      '--no-banner',
      '--verbose',
      '.',
    ])
  })

  it('blocks the commit and shows the findings when leaks are found', async () => {
    const runner = runnerReturning(
      1,
      'Finding: REDACTED\nFile: a.ts\n',
      'leaks found: 1',
    )
    const error = (await scanStagedSecrets(runner))._unsafeUnwrapErr()
    expect(error.type).toBe('leaks')
    expect(error.message).toBe(
      'COMMIT BLOCKED: Betterleaks found credentials in staged changes.\n\nFinding: REDACTED\nFile: a.ts\nleaks found: 1\n\nRemove them, and rotate any real credential that was exposed.',
    )
  })

  it('reports other exit codes as scanner failures', async () => {
    const runner = runnerReturning(2, '', 'bad config')
    expect((await scanStagedSecrets(runner))._unsafeUnwrapErr()).toEqual({
      type: 'failed',
      message: 'betterleaks exited 2:\nbad config',
    })
  })

  it('explains how to install betterleaks when it cannot be started', async () => {
    const runner = vi.fn<CommandRunner>(() =>
      Promise.reject(new Error('spawn betterleaks ENOENT')),
    )
    const error = (await scanStagedSecrets(runner))._unsafeUnwrapErr()
    expect(error.type).toBe('missing')
    expect(error.message).toContain(BETTERLEAKS_INSTALL)
    expect(BETTERLEAKS_INSTALL).toBe(
      'go install github.com/betterleaks/betterleaks@v1.10.1',
    )
  })
})

describe('BETTERLEAKS_VERSION', () => {
  it('matches the version CI installs', () => {
    const ci = readFileSync(
      join(__dirname, '..', '.github', 'workflows', 'ci.yml'),
      'utf8',
    )
    expect(ci).toContain(
      `go install github.com/betterleaks/betterleaks@${BETTERLEAKS_VERSION}`,
    )
  })
})
