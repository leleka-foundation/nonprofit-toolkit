/**
 * Configuration for the dashboard server, from environment variables.
 */
import { z } from 'zod'

export const ConfigSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8080),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),

  /** Public URL of the dashboard, for the sign-in redirect. */
  BASE_URL: z.url(),

  PROJECT_ID: z.string().min(1),
  DATASET_RAW: z.string().default('donations_raw'),
  DATASET_CANON: z.string().default('donations'),
  /** Days, months and years are counted in this time zone. */
  TIME_ZONE: z.string().default('America/Los_Angeles'),

  /** Google OAuth web client (the MCP server's client works too). */
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  /** Only accounts in this Google Workspace domain may sign in. */
  ALLOWED_DOMAIN: z.string().min(1),
  /** Signs session cookies. At least 32 characters. */
  SESSION_SECRET: z.string().min(32),

  /** How long loaded data is served before a background reload. */
  DATA_TTL_MINUTES: z.coerce.number().positive().default(15),

  /** Shown in the page title. */
  ORG_NAME: z.string().default('Your Organization'),
})

export type Config = z.infer<typeof ConfigSchema>

export function loadConfig(env: Record<string, string | undefined>): Config {
  return ConfigSchema.parse(env)
}
