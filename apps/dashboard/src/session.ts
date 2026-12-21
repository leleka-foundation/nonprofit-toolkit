/**
 * Signed tokens for the session cookie and the sign-in round trip.
 *
 * A token is base64url(JSON) + "." + base64url(HMAC-SHA256), so the server
 * keeps no session store and any instance can verify any token.
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'

const sign = (secret: string, body: string): string =>
  createHmac('sha256', secret).update(body).digest('base64url')

/** Sign a payload that expires at `expiresAt` (ms since epoch). */
export function signToken(
  secret: string,
  payload: Record<string, unknown>,
  expiresAt: number,
): string {
  const body = Buffer.from(
    JSON.stringify({ ...payload, exp: expiresAt }),
  ).toString('base64url')
  return `${body}.${sign(secret, body)}`
}

/**
 * Verify a token's signature and expiry and parse its payload, or return
 * null for anything that does not check out.
 */
export function verifyToken<T>(
  secret: string,
  token: string | undefined,
  schema: z.ZodType<T>,
  now: number,
): T | null {
  if (token === undefined) return null
  const [body, signature, ...rest] = token.split('.')
  if (body === undefined || signature === undefined || rest.length > 0) {
    return null
  }
  const expected = Buffer.from(sign(secret, body))
  const actual = Buffer.from(signature)
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return null
  }
  const parsed = z
    .object({ exp: z.number() })
    .and(schema)
    .safeParse(safeParse(Buffer.from(body, 'base64url').toString('utf8')))
  if (!parsed.success || parsed.data.exp < now) return null
  return parsed.data
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** Read one cookie from a Cookie header. */
export function readCookie(
  header: string | undefined,
  name: string,
): string | undefined {
  for (const part of (header ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=')
    if (key === name) return value.join('=')
  }
  return undefined
}

/** A path inside this site to return to after sign-in; anything else is "/". */
export function safeNext(next: unknown): string {
  return typeof next === 'string' &&
    next.startsWith('/') &&
    !next.startsWith('//') &&
    !next.startsWith('/\\')
    ? next
    : '/'
}
