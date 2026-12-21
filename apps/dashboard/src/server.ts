/**
 * HTTP server for the donations dashboard.
 *
 * Everything except the static assets and the health check needs a signed-in
 * account from the allowed Google Workspace domain.
 */
import { parseViewState, type DashboardService } from '@donations-etl/dashboard'
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express'
import { randomBytes } from 'node:crypto'
import type { Logger } from 'pino'
import { z } from 'zod'
import type { GoogleAuth } from './google'
import type { Page } from './page'
import { readCookie, safeNext, signToken, verifyToken } from './session'

export const SESSION_COOKIE = 'dash_session'
export const STATE_COOKIE = 'dash_signin'
const SESSION_MS = 7 * 24 * 3_600_000
const STATE_MS = 10 * 60_000

const SessionSchema = z.object({ email: z.string() })
const SignInSchema = z.object({ next: z.string(), nonce: z.string() })

export interface ServerOptions {
  service: DashboardService
  google: GoogleAuth
  allowedDomain: string
  sessionSecret: string
  /** Secure cookies need HTTPS; off only for local development. */
  secureCookies: boolean
  /** The page shell and its Content-Security-Policy. */
  page: Page
  /** Directory of the built page script and styles. */
  assetsDir: string
  logger: Logger
  now?: () => number
}

function cookie(
  name: string,
  value: string,
  maxAgeMs: number,
  secure: boolean,
): string {
  return [
    `${name}=${value}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(maxAgeMs / 1000)}`,
    ...(secure ? ['Secure'] : []),
  ].join('; ')
}

export function createServer(options: ServerOptions): Express {
  const { service, google, sessionSecret, logger } = options
  const now = options.now ?? Date.now
  const app = express()
  app.disable('x-powered-by')

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'same-origin')
    res.setHeader('X-Frame-Options', 'DENY')
    next()
  })

  app.get('/healthz', (_req, res) => {
    res.json({ ok: true })
  })

  app.use(
    '/assets',
    express.static(options.assetsDir, { maxAge: '1h', fallthrough: false }),
  )

  const sessionOf = (req: Request): { email: string } | null =>
    verifyToken(
      sessionSecret,
      readCookie(req.headers.cookie, SESSION_COOKIE),
      SessionSchema,
      now(),
    )

  app.get('/auth/login', (req, res) => {
    const nonce = randomBytes(16).toString('base64url')
    const state = signToken(
      sessionSecret,
      { next: safeNext(req.query.next), nonce },
      now() + STATE_MS,
    )
    res.setHeader(
      'Set-Cookie',
      cookie(STATE_COOKIE, nonce, STATE_MS, options.secureCookies),
    )
    res.redirect(302, google.authUrl(state))
  })

  app.get('/auth/callback', async (req, res) => {
    const signIn = verifyToken(
      sessionSecret,
      typeof req.query.state === 'string' ? req.query.state : undefined,
      SignInSchema,
      now(),
    )
    const nonce = readCookie(req.headers.cookie, STATE_COOKIE)
    const code = typeof req.query.code === 'string' ? req.query.code : null
    if (signIn === null || nonce !== signIn.nonce || code === null) {
      res.status(400).type('text').send('Sign-in expired. Please try again.')
      return
    }
    const identity = await google.identify(code)
    if (identity.isErr()) {
      logger.warn({ error: identity.error }, 'Sign-in failed')
      res.status(401).type('text').send('Sign-in failed. Please try again.')
      return
    }
    const { email, emailVerified, domain } = identity.value
    if (!emailVerified || domain !== options.allowedDomain) {
      logger.warn({ domain }, 'Sign-in from outside the allowed domain')
      res
        .status(403)
        .type('text')
        .send(
          `Only @${options.allowedDomain} accounts can open this dashboard.`,
        )
      return
    }
    logger.info({ email }, 'Signed in')
    res.setHeader('Set-Cookie', [
      cookie(
        SESSION_COOKIE,
        signToken(sessionSecret, { email }, now() + SESSION_MS),
        SESSION_MS,
        options.secureCookies,
      ),
      cookie(STATE_COOKIE, '', 0, options.secureCookies),
    ])
    res.redirect(302, signIn.next)
  })

  app.get('/auth/logout', (_req, res) => {
    res.setHeader(
      'Set-Cookie',
      cookie(SESSION_COOKIE, '', 0, options.secureCookies),
    )
    res.redirect(302, '/signed-out')
  })

  app.get('/signed-out', (_req, res) => {
    res
      .type('html')
      .send(
        '<!doctype html><meta charset="utf-8"><title>Signed out</title><p>Signed out. <a href="/">Sign in again</a></p>',
      )
  })

  const requireSession = (
    req: Request,
    res: Response,
    next: NextFunction,
  ): void => {
    if (sessionOf(req) !== null) {
      next()
      return
    }
    if (req.path.startsWith('/api/')) {
      res.status(401).json({ error: 'Sign-in required' })
      return
    }
    res.redirect(302, `/auth/login?next=${encodeURIComponent(req.originalUrl)}`)
  }

  app.get('/api/view', requireSession, async (req, res) => {
    const state = parseViewState(
      new URLSearchParams(req.originalUrl.split('?')[1] ?? ''),
    )
    const view = await service.getView(state)
    if (view.isErr()) {
      logger.error({ error: view.error }, 'Could not build view')
      res.status(503).json({ error: 'Data is unavailable right now' })
      return
    }
    res.setHeader('Cache-Control', 'private, no-store')
    res.json(view.value)
  })

  app.get('/', requireSession, (_req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Content-Security-Policy', options.page.csp)
    res.type('html').send(options.page.html)
  })

  return app
}
