#!/usr/bin/env bun
/**
 * Pre-commit credential scan. All logic lives in secret-scan-lib.ts.
 *
 * Usage: bun scripts/check-secrets.ts
 */
import { spawnRunner } from './command-runner'
import { scanStagedSecrets } from './secret-scan-lib'

const result = await scanStagedSecrets(spawnRunner)
if (result.isErr()) {
  console.error(result.error.message)
  process.exit(1)
}
