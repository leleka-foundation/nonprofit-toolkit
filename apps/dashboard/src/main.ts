#!/usr/bin/env bun
/**
 * Donations dashboard server: wires BigQuery, exchange rates and Google
 * sign-in into the HTTP server.
 */
import {
  createDashboardService,
  createQueryRunner,
  fetchFxTable,
} from '@donations-etl/dashboard'
import { BigQuery } from '@google-cloud/bigquery'
import { join } from 'node:path'
import pino from 'pino'
import { loadConfig } from './config'
import { createGoogleAuth } from './google'
import { renderPage } from './page'
import { createServer } from './server'

const env = process.env
const config = loadConfig(env)
const logger = pino({ level: config.LOG_LEVEL })

const service = createDashboardService({
  config: {
    projectId: config.PROJECT_ID,
    datasetRaw: config.DATASET_RAW,
    datasetCanon: config.DATASET_CANON,
    timeZone: config.TIME_ZONE,
  },
  runQuery: createQueryRunner(new BigQuery({ projectId: config.PROJECT_ID })),
  loadFx: (currencies, from, to) => fetchFxTable(fetch, currencies, from, to),
  clock: () => new Date(),
  ttlMs: config.DATA_TTL_MINUTES * 60_000,
})

const app = createServer({
  service,
  google: createGoogleAuth({
    clientId: config.GOOGLE_CLIENT_ID,
    clientSecret: config.GOOGLE_CLIENT_SECRET,
    redirectUri: new URL('/auth/callback', config.BASE_URL).toString(),
    domain: config.ALLOWED_DOMAIN,
  }),
  allowedDomain: config.ALLOWED_DOMAIN,
  sessionSecret: config.SESSION_SECRET,
  secureCookies: config.BASE_URL.startsWith('https://'),
  page: renderPage({
    orgName: config.ORG_NAME,
    version: env.K_REVISION ?? 'dev',
  }),
  assetsDir: join(import.meta.dir, '..', 'web-dist'),
  logger,
})

app.listen(config.PORT, () => {
  logger.info({ port: config.PORT }, 'Dashboard listening')
  // Warm the data so the first viewer does not wait on BigQuery.
  void service.getData().mapErr((error) => {
    logger.error({ error }, 'Initial data load failed')
    return error
  })
})
