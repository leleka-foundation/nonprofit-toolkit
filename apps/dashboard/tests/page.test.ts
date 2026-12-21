import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { THEME_SCRIPT, renderPage } from '../src/page'

describe('renderPage', () => {
  it('escapes the title, versions assets and allows only its own script', () => {
    const { html, csp } = renderPage({ orgName: 'A & <B>', version: 'rev 1' })
    expect(html).toContain('<title>A &amp; &lt;B&gt; · Donations</title>')
    expect(html).toContain('/assets/app.js?v=rev%201')
    expect(html).toContain(`<script>${THEME_SCRIPT}</script>`)
    const hash = createHash('sha256').update(THEME_SCRIPT).digest('base64')
    expect(csp).toContain(`script-src 'self' 'sha256-${hash}'`)
    expect(csp).toContain("frame-ancestors 'none'")
  })
})
