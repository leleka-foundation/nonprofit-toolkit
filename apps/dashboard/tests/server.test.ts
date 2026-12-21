import {
  DEFAULT_STATE,
  buildView,
  type DashboardService,
  type DashboardView,
  type ViewState,
} from '@donations-etl/dashboard'
import { errAsync, okAsync } from 'neverthrow'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pino from 'pino'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { GoogleAuth } from '../src/google'
import { SESSION_COOKIE, STATE_COOKIE, createServer } from '../src/server'
import { signToken } from '../src/session'

const SECRET = 'k'.repeat(40)
const NOW = 1_800_000_000_000
const assets = mkdtempSync(join(tmpdir(), 'dash-assets-'))
writeFileSync(join(assets, 'app.js'), 'console.log(1)')

const VIEW: DashboardView = buildView(
  {
    donations: [],
    unconverted: [],
    fxError: null,
    earliest: '2026-01-01',
    sources: [],
    runs: [],
    loadedAt: '2026-12-21T14:00:00Z',
  },
  DEFAULT_STATE,
  { today: '2026-12-21' },
)
const getView = vi.fn<
  (state: ViewState) => ReturnType<DashboardService['getView']>
>(() => okAsync(VIEW))
const identify = vi.fn<GoogleAuth['identify']>(() =>
  okAsync({
    email: 'a@example.com',
    emailVerified: true,
    domain: 'example.com',
  }),
)

const app = createServer({
  service: { getData: vi.fn<DashboardService['getData']>(), getView },
  google: {
    authUrl: (state) => `https://accounts.example.com/?state=${state}`,
    identify,
  },
  allowedDomain: 'example.com',
  sessionSecret: SECRET,
  secureCookies: true,
  page: { html: '<html>dashboard</html>', csp: "default-src 'self'" },
  assetsDir: assets,
  logger: pino({ level: 'silent' }),
  now: () => NOW,
})

const portOf = (s: { address: () => unknown }): number => {
  const address = s.address()
  return typeof address === 'object' &&
    address !== null &&
    'port' in address &&
    typeof address.port === 'number'
    ? address.port
    : 0
}

let base = ''
let server: ReturnType<typeof app.listen>
beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve())
  })
  base = `http://127.0.0.1:${portOf(server)}`
})
afterAll(() => {
  server.close()
})

const session = `${SESSION_COOKIE}=${signToken(SECRET, { email: 'a@example.com' }, NOW + 1000)}`
const get = (path: string, cookie?: string) =>
  fetch(`${base}${path}`, {
    redirect: 'manual',
    headers: cookie === undefined ? {} : { cookie },
  })

describe('server', () => {
  it('answers health checks and serves assets without a session', async () => {
    expect(await (await get('/healthz')).json()).toEqual({ ok: true })
    const asset = await get('/assets/app.js')
    expect(asset.status).toBe(200)
    expect(asset.headers.get('x-content-type-options')).toBe('nosniff')
    expect((await get('/assets/missing.js')).status).toBe(404)
  })

  it('sends visitors without a session to sign in, keeping their view', async () => {
    const res = await get('/?p=ytd')
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/auth/login?next=%2F%3Fp%3Dytd')
    const api = await get('/api/view')
    expect(api.status).toBe(401)
  })

  it('serves the page with its security policy to a signed-in viewer', async () => {
    const res = await get('/', session)
    expect(await res.text()).toBe('<html>dashboard</html>')
    expect(res.headers.get('content-security-policy')).toBe(
      "default-src 'self'",
    )
  })

  it('serves views from the URL state', async () => {
    const res = await get('/api/view?p=mtd&d=channel', session)
    expect(await res.json()).toEqual(JSON.parse(JSON.stringify(VIEW)))
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect(getView).toHaveBeenLastCalledWith({
      ...DEFAULT_STATE,
      period: 'mtd',
      dimension: 'channel',
    })
    await get('/api/view', session)
    expect(getView).toHaveBeenLastCalledWith(DEFAULT_STATE)
  })

  it('reports unavailable data', async () => {
    getView.mockReturnValueOnce(errAsync({ type: 'query', message: 'down' }))
    const res = await get('/api/view', session)
    expect(res.status).toBe(503)
  })

  async function startSignIn(
    next: string,
  ): Promise<{ state: string; nonce: string }> {
    const res = await get(`/auth/login?next=${encodeURIComponent(next)}`)
    expect(res.status).toBe(302)
    const state =
      new URL(res.headers.get('location') ?? '').searchParams.get('state') ?? ''
    const cookie = res.headers.get('set-cookie') ?? ''
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('Secure')
    const nonce = /dash_signin=([^;]+)/.exec(cookie)?.[1] ?? ''
    return { state, nonce }
  }

  it('signs in an account from the allowed domain and returns to the view', async () => {
    const { state, nonce } = await startSignIn('/?p=ytd')
    const res = await get(
      `/auth/callback?code=c&state=${encodeURIComponent(state)}`,
      `${STATE_COOKIE}=${nonce}`,
    )
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/?p=ytd')
    expect(res.headers.get('set-cookie')).toContain(`${SESSION_COOKIE}=`)
  })

  it('refuses a callback without a matching sign-in', async () => {
    const { state } = await startSignIn('/')
    expect(
      (await get(`/auth/callback?code=c&state=${encodeURIComponent(state)}`))
        .status,
    ).toBe(400)
    expect((await get('/auth/callback?code=c')).status).toBe(400)
    const { state: s2, nonce } = await startSignIn('/')
    expect(
      (
        await get(
          `/auth/callback?state=${encodeURIComponent(s2)}`,
          `${STATE_COOKIE}=${nonce}`,
        )
      ).status,
    ).toBe(400)
  })

  it('refuses failed sign-ins and other domains', async () => {
    const attempt = async () => {
      const { state, nonce } = await startSignIn('/')
      return (
        await get(
          `/auth/callback?code=c&state=${encodeURIComponent(state)}`,
          `${STATE_COOKIE}=${nonce}`,
        )
      ).status
    }
    identify.mockReturnValueOnce(errAsync('bad'))
    expect(await attempt()).toBe(401)
    identify.mockReturnValueOnce(
      okAsync({
        email: 'someone@example.net',
        emailVerified: true,
        domain: null,
      }),
    )
    expect(await attempt()).toBe(403)
    identify.mockReturnValueOnce(
      okAsync({
        email: 'a@example.com',
        emailVerified: false,
        domain: 'example.com',
      }),
    )
    expect(await attempt()).toBe(403)
  })

  it('leaves Secure off cookies for local development', async () => {
    const local = createServer({
      service: { getData: vi.fn<DashboardService['getData']>(), getView },
      google: { authUrl: () => 'https://accounts.example.com/', identify },
      allowedDomain: 'example.com',
      sessionSecret: SECRET,
      secureCookies: false,
      page: { html: '', csp: '' },
      assetsDir: assets,
      logger: pino({ level: 'silent' }),
    })
    const s2 = local.listen(0)
    await new Promise((r) => s2.once('listening', r))
    const res = await fetch(`http://127.0.0.1:${portOf(s2)}/auth/logout`, {
      redirect: 'manual',
    })
    s2.close()
    expect(res.headers.get('set-cookie')).not.toContain('Secure')
  })

  it('signs out', async () => {
    const res = await get('/auth/logout', session)
    expect(res.headers.get('location')).toBe('/signed-out')
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0')
    expect(await (await get('/signed-out')).text()).toContain('Signed out')
  })
})
