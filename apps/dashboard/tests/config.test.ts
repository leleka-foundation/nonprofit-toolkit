import { describe, expect, it } from 'vitest'
import { loadConfig } from '../src/config'

const BASE = {
  BASE_URL: 'https://dash.example.com',
  PROJECT_ID: 'p',
  GOOGLE_CLIENT_ID: 'id',
  GOOGLE_CLIENT_SECRET: 'secret',
  ALLOWED_DOMAIN: 'example.com',
  SESSION_SECRET: 'x'.repeat(32),
}

describe('loadConfig', () => {
  it('applies defaults', () => {
    expect(loadConfig(BASE)).toMatchObject({
      PORT: 8080,
      DATASET_RAW: 'donations_raw',
      DATASET_CANON: 'donations',
      TIME_ZONE: 'America/Los_Angeles',
      DATA_TTL_MINUTES: 15,
    })
  })

  it('rejects a short session secret', () => {
    expect(() => loadConfig({ ...BASE, SESSION_SECRET: 'short' })).toThrow()
  })
})
