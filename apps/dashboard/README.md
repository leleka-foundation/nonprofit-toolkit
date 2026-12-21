# Donations dashboard

A web dashboard over the canonical `donations.events` table: totals, breakdowns,
period comparisons and the state of every data source.

- **Totals:** raised (gross or after fees), gifts, donors, average gift and the
  share from recurring gifts, each against the comparison period.
- **Over time:** stacked columns by the chosen breakdown with the comparison
  period as a dashed line; hover or arrow keys for details, or switch to a table.
- **Breakdowns:** source, payment method, campaign, recurring or one-time, gift
  size and currency.
- **Periods:** presets (last 7/30/90 days, month/quarter/year to date, last
  month/quarter/year, last 12 months, all time) or a custom range; grouped by
  day, week, month, quarter or year.
- **Comparisons:** same time last year or the previous period; a month-by-month
  table (each month against the month before and the same month last year, over
  the same days) and a year-by-year table (this year so far against the same
  dates last year).
- **Data state:** which sources the daily job loads (automatic) and which are
  uploaded by hand (manual), whether each is up to date, its latest donation and
  when it was last loaded, plus the last daily run.
- English and Ukrainian, light and dark (following the system by default),
  usable on a phone.

No donor names, emails or addresses leave BigQuery: the query reads amounts,
dates, sources, campaigns and payment methods, and reduces each donor to an
opaque fingerprint used only to count distinct donors.

## Amounts and currencies

Everything is shown in US dollars. Gifts in other currencies are converted at
the European Central Bank reference rate of their own date (via the Frankfurter
API, `api.frankfurter.dev`). If the rates cannot be fetched, the dashboard
still loads with US dollar gifts only and says so at the top. Only succeeded
donations count. Days, months and years follow `TIME_ZONE`.

## Sharing

Every setting is in the URL, so copying the address (or the **Copy link**
button) shares the exact view. A link also carries the sharer's language for
Slack previews; the person opening it keeps their own language.

Slack cannot open the dashboard (it needs a sign-in), so the Slack bot builds
link previews itself: with `DASHBOARD_URL` set, it answers Slack's
`link_shared` event with a summary of that view (period, total and change,
gifts, donors, average gift, top breakdown rows, data freshness).

## Access

The page and its API require a Google sign-in from `ALLOWED_DOMAIN`. Sessions
are signed cookies (`SESSION_SECRET`) that last 7 days; nothing is stored
server-side.

## Deploying

```bash
./scripts/deploy-dashboard.sh
```

It reuses the MCP server's Google OAuth client and the runtime service
account. After the first deploy:

1. Add `<dashboard URL>/auth/callback` to the OAuth client's authorized
   redirect URIs (Google Cloud console, APIs & Services, Credentials).
2. For Slack previews: set `DASHBOARD_URL` in `.env` and redeploy the Slack bot
   (`./scripts/deploy-service.sh`). In the Slack app's settings add the
   `links:read` and `links:write` bot scopes, subscribe to the `link_shared`
   bot event, add the dashboard's domain under **App unfurl domains**, and
   reinstall the app.

## Configuration

| Variable           | Default               | Description                           |
| ------------------ | --------------------- | ------------------------------------- |
| `BASE_URL`         | (required)            | Public URL, for the sign-in redirect  |
| `PROJECT_ID`       | (required)            | GCP project with the datasets         |
| `ALLOWED_DOMAIN`   | (required)            | Google Workspace domain allowed in    |
| `GOOGLE_CLIENT_*`  | (required)            | OAuth web client ID and secret        |
| `SESSION_SECRET`   | (required)            | Signs session cookies, 32+ chars      |
| `DATASET_RAW`      | `donations_raw`       | Runs and watermarks                   |
| `DATASET_CANON`    | `donations`           | Canonical events                      |
| `TIME_ZONE`        | `America/Los_Angeles` | Time zone for days and months         |
| `DATA_TTL_MINUTES` | `15`                  | How long data is served before reload |
| `ORG_NAME`         | `Your Organization`   | Page title                            |

## Freshness rules

- **Automatic:** the source appeared in a successful daily run in the last 14
  days. Up to date while that run is under 36 hours old.
- **Manual:** everything else. Up to date while the last upload is under 35
  days old.
- **No recent donations:** no donation in 60 days, which may be expected (a
  closed platform) or a gap worth checking.

The thresholds live in `packages/dashboard/src/freshness.ts`.

## Layout

- `packages/dashboard`: data loading, exchange rates, view computation, URL
  state, English and Ukrainian text, formatting and Slack previews. Shared by
  this app and the Slack bot.
- `apps/dashboard/src`: the Express server and Google sign-in.
- `apps/dashboard/web`: the page (plain TypeScript and SVG, no framework),
  bundled with `bun build`.
