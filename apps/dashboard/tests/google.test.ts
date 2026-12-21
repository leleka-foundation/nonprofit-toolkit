import { beforeEach, describe, expect, it, vi } from 'vitest'

const client = {
  generateAuthUrl: vi.fn<(opts: object) => string>(
    () => 'https://accounts.example.com/auth',
  ),
  getToken:
    vi.fn<
      (code: string) => Promise<{ tokens: { id_token?: string | null } }>
    >(),
  verifyIdToken:
    vi.fn<
      (opts: object) => Promise<{ getPayload: () => object | undefined }>
    >(),
}

vi.mock('google-auth-library', () => ({
  OAuth2Client: vi.fn(function OAuth2Client() {
    return client
  }),
}))

const { createGoogleAuth } = await import('../src/google')

const auth = () =>
  createGoogleAuth({
    clientId: 'id',
    clientSecret: 'secret',
    redirectUri: 'https://dash.example.com/auth/callback',
    domain: 'example.com',
  })

describe('createGoogleAuth', () => {
  beforeEach(() => {
    client.getToken.mockResolvedValue({ tokens: { id_token: 'tok' } })
    client.verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        email: 'a@example.com',
        email_verified: true,
        hd: 'example.com',
      }),
    })
  })

  it('builds the sign-in URL for the domain', () => {
    expect(auth().authUrl('state')).toBe('https://accounts.example.com/auth')
    expect(client.generateAuthUrl).toHaveBeenCalledWith({
      scope: ['openid', 'email'],
      state: 'state',
      hd: 'example.com',
      prompt: 'select_account',
    })
  })

  it('identifies the account from a code', async () => {
    expect((await auth().identify('code'))._unsafeUnwrap()).toEqual({
      email: 'a@example.com',
      emailVerified: true,
      domain: 'example.com',
    })
    expect(client.verifyIdToken).toHaveBeenCalledWith({
      idToken: 'tok',
      audience: 'id',
    })
  })

  it('reports an account without a domain or verification', async () => {
    client.verifyIdToken.mockResolvedValue({
      getPayload: () => ({ email: 'someone@example.net' }),
    })
    expect((await auth().identify('code'))._unsafeUnwrap()).toEqual({
      email: 'someone@example.net',
      emailVerified: false,
      domain: null,
    })
  })

  it('reports each failure', async () => {
    client.verifyIdToken.mockResolvedValue({ getPayload: () => undefined })
    expect((await auth().identify('c'))._unsafeUnwrapErr()).toBe(
      'Google ID token had no email',
    )
    client.verifyIdToken.mockRejectedValue(new Error('bad'))
    expect((await auth().identify('c'))._unsafeUnwrapErr()).toBe(
      'Google ID token did not verify',
    )
    client.getToken.mockResolvedValue({ tokens: { id_token: null } })
    expect((await auth().identify('c'))._unsafeUnwrapErr()).toBe(
      'Google returned no ID token',
    )
    client.getToken.mockRejectedValue(new Error('bad'))
    expect((await auth().identify('c'))._unsafeUnwrapErr()).toBe(
      'Sign-in code was rejected',
    )
  })
})
