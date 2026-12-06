/**
 * Scan staged changes for credentials with Betterleaks before they are committed.
 *
 * Betterleaks is a standalone binary (no npm package), so the pre-commit hook
 * reports how to install it when it is missing instead of failing obscurely.
 * CI runs the same scanner over the full history.
 */
import { ResultAsync, err, ok } from 'neverthrow'
import type { CommandRunner } from './command-runner'

export type { CommandRunner }

/** Betterleaks release the hook and CI are pinned to. */
export const BETTERLEAKS_VERSION = 'v1.10.1'

export const BETTERLEAKS_INSTALL = `go install github.com/betterleaks/betterleaks@${BETTERLEAKS_VERSION}`

export interface SecretScanError {
  type: 'missing' | 'leaks' | 'failed'
  message: string
}

export const STAGED_SCAN_ARGS = [
  'git',
  '--pre-commit',
  '--staged',
  '--redact',
  '--no-banner',
  '--verbose',
  '.',
]

/**
 * Run Betterleaks on the staged diff. Exit 0 means clean, 1 means leaks found;
 * anything else is a scanner failure.
 */
export function scanStagedSecrets(
  runner: CommandRunner,
): ResultAsync<void, SecretScanError> {
  return ResultAsync.fromPromise(
    runner('betterleaks', STAGED_SCAN_ARGS),
    (): SecretScanError => ({
      type: 'missing',
      message: `betterleaks is not installed. Install it with:\n  ${BETTERLEAKS_INSTALL}\n(and make sure $(go env GOPATH)/bin is on your PATH)`,
    }),
  ).andThen((result) => {
    const output = `${result.stdout}${result.stderr}`.trim()
    if (result.code === 0) return ok(undefined)
    if (result.code === 1) {
      return err<void, SecretScanError>({
        type: 'leaks',
        message: `COMMIT BLOCKED: Betterleaks found credentials in staged changes.\n\n${output}\n\nRemove them, and rotate any real credential that was exposed.`,
      })
    }
    return err<void, SecretScanError>({
      type: 'failed',
      message: `betterleaks exited ${result.code}:\n${output}`,
    })
  })
}
