// @vitest-environment happy-dom
import {
  buildView,
  parseViewState,
  type DashboardView,
} from '@donations-etl/dashboard'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { shareUrl, startApp, type App, type AppDeps } from '../app'
import { data } from './fixtures'

type FetchFn = AppDeps['fetchFn']

function viewFor(url: string): DashboardView {
  const query = url.split('?')[1] ?? ''
  return buildView(data(), parseViewState(new URLSearchParams(query)), {
    today: '2026-12-21',
  })
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

interface Setup {
  app: App
  root: HTMLElement
  fetchFn: ReturnType<typeof vi.fn<FetchFn>>
  store: Map<string, string>
}

async function setup(
  options: {
    search?: string
    fetchFn?: FetchFn
    storage?: AppDeps['storage']
    store?: Record<string, string>
  } = {},
): Promise<Setup> {
  window.history.replaceState(null, '', `/${options.search ?? ''}`)
  document.body.innerHTML = '<div id="app" aria-busy="true"></div>'
  delete document.documentElement.dataset.theme
  const root = document.getElementById('app')
  if (root === null) throw new Error('no root')
  const store = new Map(Object.entries(options.store ?? {}))
  const fetchFn = vi.fn<FetchFn>(
    options.fetchFn ?? (async (url) => json(viewFor(url))),
  )
  const storage: AppDeps['storage'] =
    options.storage === undefined
      ? {
          getItem: (k) => store.get(k) ?? null,
          setItem: (k, v) => void store.set(k, v),
        }
      : options.storage
  const app = startApp(root, { window, fetchFn, storage })
  await app.idle()
  return { app, root, fetchFn, store }
}

const $ = <T extends Element>(root: Element, selector: string): T => {
  const el = root.querySelector<T>(selector)
  if (el === null) throw new Error(`missing ${selector}`)
  return el
}

const click = async (app: App, el: Element): Promise<void> => {
  el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await app.idle()
}

const change = async (
  app: App,
  el: HTMLSelectElement | HTMLInputElement,
  value?: string,
): Promise<void> => {
  if (value !== undefined) el.value = value
  el.dispatchEvent(new Event('change', { bubbles: true }))
  await app.idle()
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('shareUrl', () => {
  it('includes the language and leaves out defaults', () => {
    const state = parseViewState(new URLSearchParams('p=ytd'))
    expect(shareUrl('https://d.example.com', '/', state, 'uk')).toBe(
      'https://d.example.com/?p=ytd&lang=uk',
    )
    expect(
      shareUrl(
        'https://d.example.com',
        '/',
        { ...state, period: 'last12m' },
        'uk',
      ),
    ).toBe('https://d.example.com/?lang=uk')
  })
})

describe('startApp', () => {
  it('loads the view for the URL and draws the page', async () => {
    const { app, root, fetchFn } = await setup({ search: '?p=mtd&lang=uk' })
    expect(fetchFn.mock.calls[0]?.[0]).toBe('/api/view?p=mtd')
    expect(app.lang()).toBe('uk')
    expect(document.documentElement.lang).toBe('uk')
    expect(root.hasAttribute('aria-busy')).toBe(false)
    expect(root.querySelector('.kpis')).not.toBeNull()
    expect(root.querySelector('#chart svg')).not.toBeNull()
    expect($(root, '#range-label').textContent).toContain('2026')
    expect($(root, '#source-picker').innerHTML).toContain('value="paypal"')
  })

  it('prefers the stored language and theme, and survives broken storage', async () => {
    const { app } = await setup({
      store: { 'dash-lang': 'en', 'dash-theme': 'dark' },
      search: '?lang=uk',
    })
    expect(app.lang()).toBe('en')
    expect(document.documentElement.dataset.theme).toBe('dark')
    const broken = await setup({
      storage: {
        getItem: () => {
          throw new Error('denied')
        },
        setItem: () => {
          throw new Error('denied')
        },
      },
    })
    expect(broken.app.lang()).toBe('en')
    await click(
      broken.app,
      $(broken.root, '[data-action="lang"][data-value="uk"]'),
    )
    expect(broken.app.lang()).toBe('uk')
    const none = await setup({ storage: null })
    expect(none.app.view()).not.toBeNull()
  })

  it('switches language and theme without reloading data', async () => {
    const { app, root, fetchFn, store } = await setup()
    await click(app, $(root, '[data-action="lang"][data-value="uk"]'))
    expect(store.get('dash-lang')).toBe('uk')
    expect(root.textContent).toContain('Пожертви')
    await click(app, $(root, '[data-action="lang"][data-value="uk"]'))
    await click(app, $(root, '[data-action="theme"][data-value="light"]'))
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(
      $(root, '[data-action="theme"][data-value="light"]').getAttribute(
        'aria-pressed',
      ),
    ).toBe('true')
    await click(app, $(root, '[data-action="theme"][data-value="system"]'))
    expect(document.documentElement.dataset.theme).toBeUndefined()
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('changes measure, selects and sources, keeping the URL in step', async () => {
    const { app, root, fetchFn } = await setup()
    await click(app, $(root, '[data-action="measure"][data-value="net"]'))
    expect(app.state().measure).toBe('net')
    expect(window.location.search).toBe('?m=net')
    await change(app, $(root, 'select[data-field="compare"]'), 'prev')
    await change(app, $(root, 'select[data-field="dimension"]'), 'channel')
    await change(app, $(root, 'select[data-field="granularity"]'), 'week')
    await change(app, $(root, 'select[data-field="period"]'), 'ytd')
    expect(app.state()).toMatchObject({
      compare: 'prev',
      dimension: 'channel',
      granularity: 'week',
      period: 'ytd',
    })
    expect(fetchFn.mock.calls.at(-1)?.[0]).toBe(
      '/api/view?p=ytd&g=week&c=prev&m=net&d=channel',
    )

    const boxes = root.querySelectorAll<HTMLInputElement>(
      'input[data-action="source"]',
    )
    const first = boxes[0]
    if (first === undefined) throw new Error('no boxes')
    first.checked = true
    await change(app, first)
    expect(app.state().sources).toEqual(['givebutter'])
    const all = [
      ...root.querySelectorAll<HTMLInputElement>('input[data-action="source"]'),
    ]
    for (const b of all) b.checked = true
    await change(app, all[0] ?? first)
    expect(app.state().sources).toEqual([])
    const again =
      root.querySelector<HTMLInputElement>('input[data-action="source"]') ??
      first
    again.checked = true
    await change(app, again)
    expect(app.state().sources).toEqual(['givebutter'])
    await click(app, $(root, '[data-action="all-sources"]'))
    expect(app.state().sources).toEqual([])
  })

  it('ignores unknown selects and inputs', async () => {
    const { app, root, fetchFn } = await setup()
    root.insertAdjacentHTML(
      'beforeend',
      '<select data-field="nope"><option>x</option></select><input id="plain">',
    )
    await change(app, $(root, 'select[data-field="nope"]'))
    await change(app, $(root, '#plain'))
    root.insertAdjacentHTML(
      'beforeend',
      '<button data-action="mystery">x</button><span id="bare">x</span>',
    )
    await click(app, $(root, '[data-action="mystery"]'))
    await click(app, $(root, '#bare'))
    root.insertAdjacentHTML(
      'beforeend',
      '<button data-action="measure" data-value="x">x</button><button data-action="chart-mode" data-value="x">x</button>',
    )
    await click(app, $(root, '[data-action="measure"][data-value="x"]'))
    await click(app, $(root, '[data-action="chart-mode"][data-value="x"]'))
    root.insertAdjacentHTML(
      'beforeend',
      '<button data-action="theme" data-value="x">x</button><select id="nofield"><option>x</option></select>',
    )
    await click(app, $(root, '[data-action="theme"][data-value="x"]'))
    await change(app, $(root, '#nofield'))
    const text = document.createTextNode('t')
    root.append(text)
    text.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    text.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
    )
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('applies a custom range from the form', async () => {
    const { app, root } = await setup()
    const period = $<HTMLSelectElement>(root, 'select[data-field="period"]')
    await change(app, period, 'custom')
    const form = $<HTMLFormElement>(root, '[data-form="custom"]')
    expect(form.hidden).toBe(false)
    $<HTMLInputElement>(form, 'input[name="from"]').value = '2026-02-01'
    $<HTMLInputElement>(form, 'input[name="to"]').value = '2026-01-01'
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await app.idle()
    expect(app.state().from).toBeNull()
    $<HTMLInputElement>(form, 'input[name="to"]').value = '2026-03-01'
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await app.idle()
    expect(app.state()).toMatchObject({
      period: 'custom',
      from: '2026-02-01',
      to: '2026-03-01',
    })
    $(form, 'input[name="to"]').remove()
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    expect(app.state().to).toBe('2026-03-01')
    expect(form.hidden).toBe(false)
    root.insertAdjacentHTML('beforeend', '<form id="other"></form>')
    $(root, '#other').dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    )
  })

  it('toggles table view and longer lists', async () => {
    const { app, root } = await setup({ search: '?p=all' })
    await click(app, $(root, '[data-action="chart-mode"][data-value="table"]'))
    expect(root.querySelector('.chart-card table')).not.toBeNull()
    await click(app, $(root, '[data-action="chart-mode"][data-value="chart"]'))
    expect(root.querySelector('#chart svg')).not.toBeNull()
    await click(app, $(root, '[data-action="toggle-months"]'))
    expect(root.textContent).toContain('Show fewer')
    root.insertAdjacentHTML(
      'beforeend',
      '<button data-action="toggle-breakdown">x</button>',
    )
    await click(app, $(root, '[data-action="toggle-breakdown"]'))
  })

  it('copies a share link, or offers it when the clipboard is unavailable', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { app, root } = await setup({ search: '?p=ytd' })
    const writeText = vi.fn<(text: string) => Promise<void>>(
      async () => undefined,
    )
    Object.defineProperty(window.navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    await click(app, $(root, '[data-action="copy"]'))
    await vi.waitFor(() => {
      expect($(root, '#toast').textContent).toBe('Link copied')
    })
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/?p=ytd&lang=en`,
    )
    vi.advanceTimersByTime(3000)
    expect($(root, '#toast').classList.contains('show')).toBe(false)
    vi.useRealTimers()
    const prompt = vi.fn<(message?: string, value?: string) => string | null>(
      () => null,
    )
    Object.defineProperty(window, 'prompt', {
      value: prompt,
      configurable: true,
    })
    writeText.mockRejectedValueOnce(new Error('denied'))
    await click(app, $(root, '[data-action="copy"]'))
    await vi.waitFor(() => {
      expect(prompt).toHaveBeenCalled()
    })
  })

  it('shows an error and retries', async () => {
    let fail = true
    const { app, root } = await setup({
      fetchFn: async (url) =>
        fail ? json({ error: 'x' }, 503) : json(viewFor(url)),
    })
    expect(root.textContent).toContain('could not load')
    fail = false
    await click(app, $(root, '[data-action="retry"]'))
    expect(root.querySelector('.kpis')).not.toBeNull()
  })

  it('shows an error for a network failure or an unexpected body', async () => {
    const down = await setup({
      fetchFn: async () => Promise.reject(new Error('offline')),
    })
    expect(down.root.textContent).toContain('could not load')
    const odd = await setup({ fetchFn: async () => json({ hello: 1 }) })
    expect(odd.root.textContent).toContain('could not load')
  })

  it('sends a signed-out viewer to sign in', async () => {
    const assign = vi.fn<(url: string) => void>()
    const fakeWindow = new Proxy(window, {
      get(target, key) {
        if (key === 'location') {
          return new Proxy(target.location, {
            get(loc, k) {
              const value: unknown =
                k === 'assign' ? assign : Reflect.get(loc, k)
              return value
            },
          })
        }
        const value: unknown = Reflect.get(target, key)
        if (typeof value !== 'function') return value
        const bound: unknown = value.bind(target)
        return bound
      },
    })
    window.history.replaceState(null, '', '/?p=ytd')
    document.body.innerHTML = '<div id="app"></div>'
    const root = $<HTMLElement>(document.body, '#app')
    const app = startApp(root, {
      window: fakeWindow,
      fetchFn: async () => json({}, 401),
      storage: null,
    })
    await app.idle()
    expect(assign).toHaveBeenCalledWith('/auth/login?next=%2F%3Fp%3Dytd')
  })

  it('drops answers to requests that were replaced', async () => {
    const pending: {
      url: string
      resolve: (r: Response) => void
      reject: (e: Error) => void
    }[] = []
    const { app, root } = await setup({
      fetchFn: (url) =>
        pending.length === 0 && !url.includes('m=') && !url.includes('c=')
          ? Promise.resolve(json(viewFor(url)))
          : new Promise<Response>((resolve, reject) =>
              pending.push({ url, resolve, reject }),
            ),
    })
    const press = (value: string): void => {
      $(root, `[data-action="measure"][data-value="${value}"]`).dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      )
    }
    // Answered after being replaced.
    press('net')
    press('gross')
    pending[0]?.resolve(json(viewFor(pending[0].url)))
    // Failed after being replaced.
    press('net')
    pending[1]?.reject(new Error('aborted'))
    // Replaced while its body was being read.
    const compare = $<HTMLSelectElement>(root, 'select[data-field="compare"]')
    compare.value = 'prev'
    compare.dispatchEvent(new Event('change', { bubbles: true }))
    const slowBody = new Response(
      new ReadableStream({
        start(controller) {
          setTimeout(() => {
            controller.enqueue(
              new TextEncoder().encode(
                JSON.stringify(viewFor(pending[3]?.url ?? '')),
              ),
            )
            controller.close()
          }, 20)
        },
      }),
    )
    pending[3]?.resolve(slowBody)
    await new Promise((r) => setTimeout(r, 5))
    press('gross')
    const last = pending.at(-1)
    last?.resolve(json(viewFor(last.url)))
    await app.idle()
    await new Promise((r) => setTimeout(r, 40))
    expect(app.view()?.state.measure).toBe('gross')
    expect(root.textContent).not.toContain('could not load')
  })

  it('waits for data before redrawing', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    window.history.replaceState(null, '', '/')
    document.body.innerHTML = '<div id="app"></div>'
    const root = $<HTMLElement>(document.body, '#app')
    const app = startApp(root, {
      window,
      fetchFn: () => new Promise<Response>(() => undefined),
      storage: null,
    })
    $(root, '[data-action="lang"][data-value="uk"]').dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    )
    root.insertAdjacentHTML(
      'beforeend',
      '<button data-action="toggle-months">x</button><button data-action="toggle-breakdown">x</button>',
    )
    $(root, '[data-action="toggle-months"]').dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    )
    $(root, '[data-action="toggle-breakdown"]').dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    )
    window.dispatchEvent(new Event('resize'))
    vi.advanceTimersByTime(200)
    expect(app.view()).toBeNull()
    vi.useRealTimers()
  })

  it('keeps an open source picker while redrawing', async () => {
    const { app, root } = await setup()
    $<HTMLDetailsElement>(root, '#source-picker details').open = true
    await click(app, $(root, '[data-action="measure"][data-value="net"]'))
    expect($<HTMLDetailsElement>(root, '#source-picker details').open).toBe(
      true,
    )
  })

  it('follows the browser back button and redraws on resize', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { app, root, fetchFn } = await setup({ search: '?p=ytd' })
    window.history.pushState(null, '', '/?p=mtd')
    window.dispatchEvent(new PopStateEvent('popstate'))
    await app.idle()
    expect(app.state().period).toBe('mtd')
    expect(fetchFn).toHaveBeenCalledTimes(2)
    window.dispatchEvent(new Event('resize'))
    vi.advanceTimersByTime(200)
    expect(root.querySelector('#chart svg')).not.toBeNull()
    vi.useRealTimers()
  })

  it('shows a tooltip on hover and with the keyboard', async () => {
    const { app, root } = await setup({ search: '?c=prev' })
    const chart = $<HTMLElement>(root, '#chart')
    const svg = $<SVGElement>(chart, 'svg')
    svg.dispatchEvent(
      new PointerEvent('pointermove', { bubbles: true, clientX: 400 }),
    )
    const tooltip = $<HTMLElement>(root, '#tooltip')
    expect(tooltip.hidden).toBe(false)
    expect(tooltip.textContent).toContain('$')
    svg.dispatchEvent(
      new PointerEvent('pointermove', { bubbles: true, clientX: 400 }),
    )
    chart.dispatchEvent(new PointerEvent('pointerleave', { bubbles: false }))
    expect(tooltip.hidden).toBe(true)
    root.dispatchEvent(
      new PointerEvent('pointermove', { bubbles: true, clientX: 400 }),
    )

    chart.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    )
    expect(tooltip.hidden).toBe(false)
    chart.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    )
    chart.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
    )
    chart.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    expect(tooltip.hidden).toBe(true)
    chart.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
    )
    chart.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    )
    chart.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    expect(tooltip.hidden).toBe(true)
    root.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
    )
    $(root, '.kpis').dispatchEvent(
      new FocusEvent('focusout', { bubbles: true }),
    )
    await app.idle()
  })

  it('places the tooltip on either side and covers other views', async () => {
    const width = vi
      .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockReturnValue(2000)
    const { app, root } = await setup({ search: '?c=none&d=size' })
    const chart = $<HTMLElement>(root, '#chart')
    chart.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
    )
    const tooltip = $<HTMLElement>(root, '#tooltip')
    expect(tooltip.style.left).not.toBe('0px')
    expect(tooltip.textContent).not.toContain('(')
    width.mockReturnValue(400)
    window.dispatchEvent(new Event('resize'))
    await new Promise((r) => setTimeout(r, 200))
    expect($(root, '#chart svg').getAttribute('height')).toBe('240')

    await click(app, $(root, '[data-action="chart-mode"][data-value="table"]'))
    root.dispatchEvent(new PointerEvent('pointerleave'))
    $(root, '.kpis').dispatchEvent(
      new PointerEvent('pointermove', { bubbles: true }),
    )
  })

  it('shows a comparison with nothing to compare against', async () => {
    const { root } = await setup({
      search: '?p=custom&from=2026-12-01&to=2026-12-02&c=prev',
    })
    const chart = $<HTMLElement>(root, '#chart')
    chart.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    )
    expect($(root, '#tooltip').textContent).toContain('(–)')
  })
})
