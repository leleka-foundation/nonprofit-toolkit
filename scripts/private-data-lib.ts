/**
 * Keep organization and donor data out of this public repository.
 *
 * Secret scanners (Betterleaks) catch credentials, but not a donor's name, a
 * real email address, or the nonprofit's own identifiers pasted into a test
 * fixture. This check covers that gap with two kinds of rule:
 *
 * - Pattern rules: email addresses outside reserved example domains, US phone
 *   numbers outside the fictional 555 exchange, and EINs other than the
 *   placeholders the fixtures use.
 * - A denylist of the deployment's real identifiers. It is never committed:
 *   terms come from PRIVATE_DATA_DENYLIST (a CI secret, or .env), from the
 *   gitignored .private-data-denylist file, and from the identifying values
 *   already configured in .env (PROJECT_ID, ORG_NAME, ...).
 *
 * A line that legitimately needs a flagged value carries the marker
 * `private-data:allow`.
 */
import { Command } from 'commander'
import { Result, ResultAsync, err, ok, okAsync } from 'neverthrow'
import { z } from 'zod'
import type { CommandRunner } from './command-runner'
import { describeParseError } from './secret-lib'

export type { CommandRunner }

export interface PrivateDataError {
  type: 'usage' | 'git'
  message: string
}

export type PrivateDataRule = 'email' | 'phone' | 'ein' | 'denylist'

export interface PrivateDataFinding {
  file: string
  line: number
  rule: PrivateDataRule
  match: string
}

export interface CheckOptions {
  /** Check every tracked file instead of only staged files. */
  all: boolean
}

/** Marker that exempts a single line from every rule. */
export const ALLOW_MARKER = 'private-data:allow'

/**
 * .env keys whose values identify a particular deployment or nonprofit.
 */
export const IDENTIFYING_ENV_KEYS = [
  'PROJECT_ID',
  'BUCKET',
  'ORG_NAME',
  'ORG_ADDRESS',
  'MCP_ALLOWED_DOMAIN',
  'BASE_URL',
  'GOOGLE_CLIENT_ID',
  'WISE_PROFILE_ID',
  'PATREON_CAMPAIGN_ID',
  'CHECK_DEPOSITS_SPREADSHEET_ID',
  'BENEVITY_CAUSE_ID',
  'REPORT_SLACK_CHANNEL',
  'ALERT_SLACK_CHANNEL',
  'SLACK_APP_ID',
] as const

/** Terms shorter than this would match too much ordinary text. */
const MIN_TERM_LENGTH = 4

/** Files that are allowed to name the organization or hold no source text. */
const EXCLUDED_FILES = [
  /^LICENSE$/,
  // This check's own tests must contain the values it blocks.
  /^scripts\/private-data-lib\.test\.ts$/,
  /(^|\/)bun\.lock$/,
  /\.(png|jpe?g|gif|ico|pdf|woff2?|ttf|zip|gz)$/i,
]

/** Domains reserved for documentation and testing (RFC 2606 / RFC 6761). */
const ALLOWED_EMAIL_DOMAINS = [
  /^example\.(com|org|net)$/,
  /\.(example|test|invalid|localhost|local)$/,
  /^(example|test|invalid|localhost|local)$/,
  /^users\.noreply\.github\.com$/,
]

/** Exact addresses that are public and not personal. */
const ALLOWED_EMAILS = ['noreply@anthropic.com', 'git@github.com']

/** EINs used as placeholders throughout docs and fixtures. */
const ALLOWED_EINS = ['12-3456789', '00-0000000']

const EMAIL_PATTERN =
  /[A-Za-z0-9_%+-](?:[A-Za-z0-9._%+-]*[A-Za-z0-9_%+-])?@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}/g

const PHONE_PATTERN =
  /(?<![\d-])(?:\+?1[-. ]?)?\(?([2-9]\d{2})\)?[-. ]([2-9]\d{2})[-. ](\d{4})(?![\d-])/g

const EIN_PATTERN = /(?<![\d-])\d{2}-\d{7}(?![\d-])/g

/**
 * Split a denylist (newlines or commas) into lowercase terms, dropping blanks,
 * `#` comments and terms too short to match safely.
 */
export function parseDenylist(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((term) => term.trim().toLowerCase())
    .filter((term) => term.length >= MIN_TERM_LENGTH && !term.startsWith('#'))
}

/**
 * Parse `KEY=value` lines the way .env files are written (quotes stripped).
 */
export function parseEnvFile(text: string): Record<string, string> {
  const entries: Record<string, string> = {}
  for (const raw of text.split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(raw)
    if (match?.[1] === undefined || match[2] === undefined) continue
    entries[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2')
  }
  return entries
}

/**
 * Collect every denylist term from the configured sources.
 *
 * @param env Process environment (Bun loads .env and .env.local into it).
 * @param denylistFile Contents of .private-data-denylist, or '' when absent.
 * @param exampleEnv Contents of .env.example: its placeholder values are not
 *   identifying, so a value still equal to one of them is skipped.
 */
export function collectDenylist(
  env: Record<string, string | undefined>,
  denylistFile: string,
  exampleEnv: string,
): string[] {
  const placeholders = parseEnvFile(exampleEnv)
  const fromEnvValues = IDENTIFYING_ENV_KEYS.flatMap((key) => {
    const value = env[key]?.trim()
    if (value === undefined || value === '' || value === placeholders[key]) {
      return []
    }
    return [value]
  })
  const terms = [
    ...parseDenylist(env.PRIVATE_DATA_DENYLIST ?? ''),
    ...parseDenylist(denylistFile),
    ...parseDenylist(fromEnvValues.join('\n')),
  ]
  return [...new Set(terms)]
}

function isAllowedEmail(address: string): boolean {
  const lowerDomain = address.slice(address.indexOf('@') + 1).toLowerCase()
  return (
    ALLOWED_EMAILS.includes(address.toLowerCase()) ||
    ALLOWED_EMAIL_DOMAINS.some((pattern) => pattern.test(lowerDomain))
  )
}

/**
 * Find private data in one line of text. Returns the offending matches.
 */
export function scanLine(
  text: string,
  denylist: readonly string[],
): { rule: PrivateDataRule; match: string }[] {
  if (text.includes(ALLOW_MARKER)) return []

  const findings: { rule: PrivateDataRule; match: string }[] = []

  for (const m of text.matchAll(EMAIL_PATTERN)) {
    if (!isAllowedEmail(m[0])) {
      findings.push({ rule: 'email', match: m[0] })
    }
  }
  for (const m of text.matchAll(PHONE_PATTERN)) {
    const fictional = m[1] === '555' || m[2] === '555'
    if (!fictional) findings.push({ rule: 'phone', match: m[0] })
  }
  for (const m of text.matchAll(EIN_PATTERN)) {
    if (!ALLOWED_EINS.includes(m[0]))
      findings.push({ rule: 'ein', match: m[0] })
  }
  const lower = text.toLowerCase()
  for (const term of denylist) {
    if (lower.includes(term)) findings.push({ rule: 'denylist', match: term })
  }
  return findings
}

/**
 * Scan a file's contents. Excluded and binary files yield no findings.
 */
export function scanFile(
  file: string,
  content: string,
  denylist: readonly string[],
): PrivateDataFinding[] {
  if (EXCLUDED_FILES.some((pattern) => pattern.test(file))) return []
  if (content.includes('\0')) return []
  return content
    .split('\n')
    .flatMap((text, index) =>
      scanLine(text, denylist).map((f) => ({ file, line: index + 1, ...f })),
    )
}

/**
 * Hide most of a matched value, so the report itself does not repeat it in
 * CI logs. Short values keep only their first character.
 */
export function redact(value: string): string {
  const keep = value.length > 8 ? 3 : 1
  return `${value.slice(0, keep)}${'*'.repeat(value.length - keep)}`
}

export function formatFindings(
  findings: readonly PrivateDataFinding[],
): string {
  const lines = [
    '',
    '==========================================',
    '  BLOCKED: possible private data',
    '==========================================',
    '',
    'This repository is public. These lines look like real organization or',
    'donor data. Replace them with synthetic values (example.com emails,',
    "555 phone numbers, EIN 12-3456789, names like 'Jane Doe').",
    '',
    ...findings.map(
      (f) => `  ${f.file}:${f.line}  [${f.rule}]  ${redact(f.match)}`,
    ),
    '',
    `If a value is public and intended, add "${ALLOW_MARKER}" to that line.`,
    '',
  ]
  return lines.join('\n')
}

const OptsSchema = z.object({ all: z.boolean().optional() })

export function parseArgs(
  args: string[],
): Result<CheckOptions, PrivateDataError> {
  const program = new Command()
    .name('check-private-data')
    .description('Block organization and donor data from being committed')
    .option('--all', 'check every tracked file instead of staged files')
    .exitOverride()
    .configureOutput({ writeErr: () => undefined, writeOut: () => undefined })

  return Result.fromThrowable(
    (): unknown => program.parse(args, { from: 'user' }).opts(),
    (error): PrivateDataError => ({
      type: 'usage',
      message: describeParseError(error),
    }),
  )().andThen((opts) => {
    const parsed = OptsSchema.safeParse(opts)
    /* istanbul ignore if -- @preserve commander only produces a boolean flag */
    if (!parsed.success) {
      return err<CheckOptions, PrivateDataError>({
        type: 'usage',
        message: parsed.error.message,
      })
    }
    return ok<CheckOptions, PrivateDataError>({ all: parsed.data.all ?? false })
  })
}

function runGit(
  runner: CommandRunner,
  args: string[],
): ResultAsync<string, PrivateDataError> {
  return ResultAsync.fromPromise(
    runner('git', args),
    (error): PrivateDataError => ({
      type: 'git',
      message: `git ${args.join(' ')}: ${String(error)}`,
    }),
  ).andThen((result) =>
    result.code === 0
      ? ok(result.stdout)
      : err<string, PrivateDataError>({
          type: 'git',
          message: `git ${args.join(' ')} exited ${result.code}: ${result.stderr.trim()}`,
        }),
  )
}

/**
 * Files to check: staged additions and modifications, or every tracked file.
 */
export function listFiles(
  options: CheckOptions,
  runner: CommandRunner,
): ResultAsync<string[], PrivateDataError> {
  const args = options.all
    ? ['ls-files', '-z']
    : ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']
  return runGit(runner, args).map((out) =>
    out.split('\0').filter((file) => file !== ''),
  )
}

/**
 * Scan the index version of each file: what is staged is what gets committed,
 * and in CI the index matches the checked-out commit.
 */
export function checkPrivateData(
  options: CheckOptions,
  denylist: readonly string[],
  runner: CommandRunner,
): ResultAsync<PrivateDataFinding[], PrivateDataError> {
  // One file at a time: a full-tree check would otherwise spawn a git process
  // per tracked file all at once.
  return listFiles(options, runner).andThen((files) =>
    files.reduce<ResultAsync<PrivateDataFinding[], PrivateDataError>>(
      (found, file) =>
        found.andThen((soFar) =>
          runGit(runner, ['show', `:${file}`]).map((content) => [
            ...soFar,
            ...scanFile(file, content, denylist),
          ]),
        ),
      okAsync([]),
    ),
  )
}
