/**
 * Google sign-in, behind a small interface the server and tests share.
 */
import { OAuth2Client } from 'google-auth-library'
import { ResultAsync, errAsync, okAsync } from 'neverthrow'

export interface GoogleIdentity {
  email: string
  emailVerified: boolean
  /** Google Workspace domain of the account, if any. */
  domain: string | null
}

export interface GoogleAuth {
  authUrl: (state: string) => string
  identify: (code: string) => ResultAsync<GoogleIdentity, string>
}

export function createGoogleAuth(options: {
  clientId: string
  clientSecret: string
  redirectUri: string
  domain: string
}): GoogleAuth {
  const client = new OAuth2Client({
    clientId: options.clientId,
    clientSecret: options.clientSecret,
    redirectUri: options.redirectUri,
  })
  return {
    authUrl: (state) =>
      client.generateAuthUrl({
        scope: ['openid', 'email'],
        state,
        hd: options.domain,
        prompt: 'select_account',
      }),
    identify: (code) =>
      ResultAsync.fromPromise(
        client.getToken(code),
        () => 'Sign-in code was rejected',
      )
        .andThen(({ tokens }) =>
          typeof tokens.id_token === 'string'
            ? okAsync(tokens.id_token)
            : errAsync('Google returned no ID token'),
        )
        .andThen((idToken) =>
          ResultAsync.fromPromise(
            client.verifyIdToken({ idToken, audience: options.clientId }),
            () => 'Google ID token did not verify',
          ),
        )
        .andThen((ticket) => {
          const payload = ticket.getPayload()
          return payload?.email === undefined
            ? errAsync('Google ID token had no email')
            : okAsync({
                email: payload.email,
                emailVerified: payload.email_verified === true,
                domain: payload.hd ?? null,
              })
        }),
  }
}
