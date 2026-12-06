#!/usr/bin/env bun
/**
 * Block organization and donor data from being committed to this public repo.
 *
 * Usage: bun scripts/check-private-data.ts [--all]
 *
 * Without --all it checks staged files (pre-commit); with --all, every tracked
 * file (CI). Bun loads .env and .env.local, whose identifying values join the
 * denylist. All logic lives in private-data-lib.ts.
 */
import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { spawnRunner } from './command-runner'
import {
  checkPrivateData,
  collectDenylist,
  formatFindings,
  parseArgs,
} from './private-data-lib'

const readOptional = async (path: string): Promise<string> =>
  z.string().parse(await readFile(path, 'utf8').catch(() => ''))

const options = parseArgs(process.argv.slice(2))
if (options.isErr()) {
  console.error(options.error.message)
  process.exit(1)
}

const denylist = collectDenylist(
  process.env,
  await readOptional('.private-data-denylist'),
  await readOptional('.env.example'),
)

const result = await checkPrivateData(options.value, denylist, spawnRunner)
if (result.isErr()) {
  console.error(result.error.message)
  process.exit(1)
}
if (result.value.length > 0) {
  console.error(formatFindings(result.value))
  process.exit(1)
}
if (denylist.length === 0) {
  console.warn(
    'check-private-data: no denylist configured (PRIVATE_DATA_DENYLIST, .private-data-denylist or .env); pattern rules only.',
  )
}
