/**
 * The page shell. It carries no data: the script fetches the view after the
 * page loads, so the HTML is the same for everyone.
 */
import { createHash } from 'node:crypto'

/**
 * Applied before the page paints, so a dark-mode viewer never sees a white
 * flash. Reads the theme the viewer picked; "system" leaves it to the OS.
 */
export const THEME_SCRIPT =
  "try{var t=localStorage.getItem('dash-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}"

const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

export interface Page {
  html: string
  /** Content-Security-Policy that allows exactly this page's scripts. */
  csp: string
}

export function renderPage(options: {
  orgName: string
  version: string
}): Page {
  const title = escapeHtml(`${options.orgName} · Donations`)
  const v = encodeURIComponent(options.version)
  const hash = createHash('sha256').update(THEME_SCRIPT).digest('base64')
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="robots" content="noindex, nofollow">
<title>${title}</title>
<meta property="og:title" content="${title}">
<meta property="og:description" content="Donations dashboard">
<script>${THEME_SCRIPT}</script>
<link rel="stylesheet" href="/assets/app.css?v=${v}">
<script type="module" src="/assets/app.js?v=${v}"></script>
</head>
<body>
<div id="app" aria-busy="true"></div>
<noscript>This dashboard needs JavaScript.</noscript>
</body>
</html>`
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'sha256-${hash}'`,
    "style-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ')
  return { html, csp }
}
