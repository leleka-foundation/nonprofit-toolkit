import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { readCookie, safeNext, signToken, verifyToken } from '../src/session'

const SECRET = 's'.repeat(40)
const Schema = z.object({ email: z.string() })

describe('tokens', () => {
  it('round-trips a payload until it expires', () => {
    const token = signToken(SECRET, { email: 'a@example.com' }, 2000)
    expect(verifyToken(SECRET, token, Schema, 1000)).toEqual({
      email: 'a@example.com',
      exp: 2000,
    })
    expect(verifyToken(SECRET, token, Schema, 3000)).toBeNull()
  })

  it('rejects tampered, foreign, malformed and missing tokens', () => {
    const token = signToken(SECRET, { email: 'a@example.com' }, 2000)
    const [body, sig] = token.split('.')
    const forged = `${Buffer.from(JSON.stringify({ email: 'b@example.com', exp: 2000 })).toString('base64url')}.${sig}`
    expect(verifyToken(SECRET, forged, Schema, 1000)).toBeNull()
    expect(verifyToken('t'.repeat(40), token, Schema, 1000)).toBeNull()
    expect(verifyToken(SECRET, `${body}.x`, Schema, 1000)).toBeNull()
    expect(verifyToken(SECRET, `${token}.extra`, Schema, 1000)).toBeNull()
    expect(verifyToken(SECRET, 'nodot', Schema, 1000)).toBeNull()
    expect(verifyToken(SECRET, undefined, Schema, 1000)).toBeNull()
  })

  it('rejects a signed body that is not the expected JSON', () => {
    const sign = (text: string): string => {
      const body = Buffer.from(text).toString('base64url')
      return `${body}.${createHmac('sha256', SECRET).update(body).digest('base64url')}`
    }
    expect(verifyToken(SECRET, sign('{bad'), Schema, 0)).toBeNull()
    expect(verifyToken(SECRET, sign('{"exp":5}'), Schema, 0)).toBeNull()
  })
})

describe('readCookie', () => {
  it('finds a cookie by name', () => {
    expect(readCookie('a=1; b=x=y; c=3', 'b')).toBe('x=y')
    expect(readCookie('a=1', 'b')).toBeUndefined()
    expect(readCookie(undefined, 'b')).toBeUndefined()
  })
})

describe('safeNext', () => {
  it('only allows paths on this site', () => {
    expect(safeNext('/?p=ytd')).toBe('/?p=ytd')
    expect(safeNext('//evil.example.com')).toBe('/')
    expect(safeNext('/\\evil.example.com')).toBe('/')
    expect(safeNext('https://evil.example.com')).toBe('/')
    expect(safeNext(['/x'])).toBe('/')
  })
})
