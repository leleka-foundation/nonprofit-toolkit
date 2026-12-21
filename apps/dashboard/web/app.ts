/**
 * The page controller: owns the view state, keeps it in the URL, fetches
 * views, and wires up controls, chart hover and sharing.
 */
import {
  MESSAGES,
  bucketLabel,
  detectLang,
  keyLabel,
  money,
  parseView,
  parseViewState,
  serializeViewState,
  signedPercent,
  type DashboardView,
  type Lang,
  type ViewState,
} from '@donations-etl/dashboard/client'
import { CHART_PAD, bucketAt, chartSvg, geometry } from './chart'
import {
  rangeText,
  renderContent,
  renderError,
  renderFooter,
  renderShell,
  renderSourcePicker,
  type Theme,
  type UiState,
} from './render'

export interface AppDeps {
  window: Window
  fetchFn: (url: string, init: RequestInit) => Promise<Response>
  storage: Pick<Storage, 'getItem' | 'setItem'> | null
}

/** The URL parameter each select controls. */
const FIELD_PARAMS: Record<string, string | undefined> = {
  period: 'p',
  compare: 'c',
  dimension: 'd',
  granularity: 'g',
}

const LANG_KEY = 'dash-lang'
const THEME_KEY = 'dash-theme'

function readStorage(deps: AppDeps, key: string): string | null {
  try {
    return deps.storage?.getItem(key) ?? null
  } catch {
    return null
  }
}

function writeStorage(deps: AppDeps, key: string, value: string): void {
  try {
    deps.storage?.setItem(key, value)
  } catch {
    // Private browsing can refuse storage; the choice then lasts this visit.
  }
}

const isTheme = (v: string | null): v is Theme =>
  v === 'system' || v === 'light' || v === 'dark'
const isLang = (v: string | null): v is Lang => v === 'en' || v === 'uk'

const withQuery = (path: string, query: string): string =>
  query === '' ? path : `${path}?${query}`

/** The URL that opens a view, in a language, for sharing. */
export function shareUrl(
  origin: string,
  path: string,
  state: ViewState,
  lang: Lang,
): string {
  return withQuery(
    `${origin}${path}`,
    serializeViewState({ ...state, lang }).toString(),
  )
}

export interface App {
  /** The state currently shown. */
  state: () => ViewState
  lang: () => Lang
  view: () => DashboardView | null
  /** Resolves when the newest request has been drawn. */
  idle: () => Promise<void>
}

export function startApp(root: HTMLElement, deps: AppDeps): App {
  const win = deps.window
  const doc = win.document
  let state = parseViewState(new URLSearchParams(win.location.search))
  const storedLang = readStorage(deps, LANG_KEY)
  let lang: Lang = isLang(storedLang)
    ? storedLang
    : (state.lang ?? detectLang(win.navigator.languages))
  const storedTheme = readStorage(deps, THEME_KEY)
  const ui: UiState = {
    theme: isTheme(storedTheme) ? storedTheme : 'system',
    chartMode: 'chart',
    breakdownAll: false,
    monthsAll: false,
  }
  let view: DashboardView | null = null
  let controller: AbortController | null = null
  let pending: Promise<void> = Promise.resolve()
  let hover: number | null = null

  const m = () => MESSAGES[lang]

  /** An element of the page, or a detached stand-in if it is not drawn. */
  const node = (id: string): HTMLElement => {
    const el = root.querySelector(`#${id}`)
    return el instanceof HTMLElement ? el : doc.createElement('div')
  }

  // Lang in the URL only says what the sharer read; the reader keeps theirs.
  const urlState = (): ViewState => ({ ...state, lang: null })

  function applyTheme(): void {
    if (ui.theme === 'system') delete doc.documentElement.dataset.theme
    else doc.documentElement.dataset.theme = ui.theme
    for (const b of root.querySelectorAll('[data-action="theme"]')) {
      b.setAttribute(
        'aria-pressed',
        String(b.getAttribute('data-value') === ui.theme),
      )
    }
  }

  function shell(): void {
    doc.documentElement.lang = lang
    doc.title = m().title
    root.innerHTML = renderShell(
      m(),
      lang,
      state,
      ui,
      view?.sources.available ?? [],
    )
    root.removeAttribute('aria-busy')
    redraw()
  }

  function toast(text: string): void {
    const el = node('toast')
    el.textContent = text
    el.classList.add('show')
    win.setTimeout(() => el.classList.remove('show'), 2200)
  }

  function drawChart(v: DashboardView): void {
    const box = root.querySelector('#chart')
    if (!(box instanceof HTMLElement)) return
    const width = Math.max(280, Math.floor(box.clientWidth || 800))
    const height = width < 560 ? 240 : 300
    box.querySelector('svg')?.remove()
    box.insertAdjacentHTML('afterbegin', chartSvg(v, width, height, m(), lang))
    hideTooltip()
  }

  function showTooltip(
    v: DashboardView,
    box: HTMLElement,
    svg: SVGSVGElement,
    index: number,
  ): void {
    const bucket = v.chart.buckets[index]
    /* istanbul ignore next -- @preserve callers clamp the index to the buckets */
    if (bucket === undefined) return
    hover = index
    const n = v.chart.buckets.length
    const g = geometry(
      Number(svg.getAttribute('width')),
      Number(svg.getAttribute('height')),
      n,
    )
    const band = svg.querySelector('.hover-band')
    band?.setAttribute('x', String(CHART_PAD.left + g.band * index))
    band?.setAttribute('visibility', 'visible')

    const tooltip = node('tooltip')
    tooltip.replaceChildren()
    const add = (
      tag: string,
      cls: string,
      text: string,
      parent: Element = tooltip,
    ): HTMLElement => {
      const el = doc.createElement(tag)
      el.className = cls
      el.textContent = text
      parent.append(el)
      return el
    }
    add('p', 'tt-title', bucketLabel(bucket.start, v.granularity, lang, 'long'))
    add('p', 'tt-total', money(bucket.total, lang))
    if (bucket.previous !== null) {
      const change =
        bucket.previous.total === 0
          ? null
          : (bucket.total - bucket.previous.total) /
            Math.abs(bucket.previous.total)
      add(
        'p',
        'tt-cmp',
        `${bucketLabel(bucket.previous.from, v.granularity, lang, 'long')}: ${money(bucket.previous.total, lang)} (${signedPercent(change, lang)})`,
      )
    }
    const list = add('ul', 'tt-series', '')
    for (const s of [...v.chart.series].reverse()) {
      const value = bucket.values[s.key] ?? 0
      if (value === 0) continue
      const li = add('li', '', '', list)
      add(
        'i',
        `line-key s${s.slot}${v.breakdown.ordinal ? ' ord' : ''}`,
        '',
        li,
      )
      add('strong', '', money(value, lang), li)
      add('span', '', keyLabel(m(), v.state.dimension, s.key), li)
    }
    tooltip.hidden = false
    const center = CHART_PAD.left + g.band * (index + 0.5)
    const fitsRight = center + 16 + tooltip.offsetWidth <= box.clientWidth
    const left = fitsRight ? center + 16 : center - 16 - tooltip.offsetWidth
    tooltip.style.left = `${Math.max(0, left)}px`
  }

  function hideTooltip(): void {
    hover = null
    node('tooltip').hidden = true
    root
      .querySelector('#chart .hover-band')
      ?.setAttribute('visibility', 'hidden')
  }

  function draw(v: DashboardView): void {
    const content = node('content')
    content.classList.remove('is-loading')
    content.innerHTML = renderContent(v, m(), lang, ui)
    node('range-label').textContent = rangeText(v, m(), lang)
    node('footer').innerHTML = renderFooter(v, m(), lang)
    const picker = node('source-picker')
    if (picker.querySelector('details[open]') === null) {
      picker.outerHTML = renderSourcePicker(
        m(),
        lang,
        state,
        v.sources.available,
      )
    }
    drawChart(v)
  }

  function redraw(): void {
    if (view !== null) draw(view)
  }

  function showError(): void {
    const content = node('content')
    content.classList.remove('is-loading')
    content.innerHTML = renderError(m())
  }

  function load(): Promise<void> {
    controller?.abort()
    const abort = new AbortController()
    controller = abort
    node('content').classList.add('is-loading')
    pending = deps
      .fetchFn(
        withQuery('/api/view', serializeViewState(urlState()).toString()),
        {
          credentials: 'same-origin',
          signal: abort.signal,
          headers: { Accept: 'application/json' },
        },
      )
      .then(async (response) => {
        if (abort.signal.aborted) return
        if (response.status === 401) {
          win.location.assign(
            `/auth/login?next=${encodeURIComponent(win.location.pathname + win.location.search)}`,
          )
          return
        }
        const parsed = response.ok ? parseView(await response.json()) : null
        if (abort.signal.aborted) return
        if (parsed === null) {
          showError()
          return
        }
        view = parsed
        draw(parsed)
      })
      .catch(() => {
        if (!abort.signal.aborted) showError()
      })
    return pending
  }

  function setState(patch: Partial<ViewState>): void {
    state = { ...state, ...patch }
    win.history.pushState(
      null,
      '',
      withQuery(
        win.location.pathname,
        serializeViewState(urlState()).toString(),
      ),
    )
    node('custom-range').hidden = state.period !== 'custom'
    void load()
  }

  function copyLink(): void {
    const url = shareUrl(
      win.location.origin,
      win.location.pathname,
      state,
      lang,
    )
    // Older browsers and insecure origins have no clipboard; offer the link.
    void Promise.resolve()
      .then(() => win.navigator.clipboard.writeText(url))
      .then(
        () => toast(m().copied),
        () => win.prompt(m().copyLink, url),
      )
  }

  function onAction(action: string | null, value: string | null): void {
    switch (action) {
      case 'lang':
        if (isLang(value) && value !== lang) {
          lang = value
          writeStorage(deps, LANG_KEY, value)
          shell()
        }
        break
      case 'theme':
        if (isTheme(value)) {
          ui.theme = value
          writeStorage(deps, THEME_KEY, value)
          applyTheme()
        }
        break
      case 'measure':
        if (value === 'gross' || value === 'net') {
          for (const b of root.querySelectorAll('[data-action="measure"]')) {
            b.setAttribute(
              'aria-pressed',
              String(b.getAttribute('data-value') === value),
            )
          }
          setState({ measure: value })
        }
        break
      case 'chart-mode':
        if (value === 'chart' || value === 'table') {
          ui.chartMode = value
          redraw()
        }
        break
      case 'toggle-breakdown':
        ui.breakdownAll = !ui.breakdownAll
        redraw()
        break
      case 'toggle-months':
        ui.monthsAll = !ui.monthsAll
        redraw()
        break
      case 'all-sources':
        for (const box of root.querySelectorAll<HTMLInputElement>(
          'input[data-action="source"]',
        )) {
          box.checked = false
        }
        setState({ sources: [] })
        break
      case 'copy':
        copyLink()
        break
      case 'retry':
        void load()
        break
    }
  }

  root.addEventListener('click', (event) => {
    const target =
      event.target instanceof Element
        ? event.target.closest('[data-action]')
        : null
    if (target !== null) {
      onAction(
        target.getAttribute('data-action'),
        target.getAttribute('data-value'),
      )
    }
  })

  root.addEventListener('change', (event) => {
    const target = event.target
    if (target instanceof HTMLSelectElement) {
      const field = target.getAttribute('data-field') ?? ''
      const param = FIELD_PARAMS[field]
      if (param === undefined) return
      if (field === 'period' && target.value === 'custom') {
        node('custom-range').hidden = false
        return
      }
      const params = serializeViewState(urlState())
      params.set(param, target.value)
      if (field === 'period') {
        params.delete('from')
        params.delete('to')
      }
      setState(parseViewState(params))
      return
    }
    if (
      target instanceof HTMLInputElement &&
      target.getAttribute('data-action') === 'source'
    ) {
      const checked = [
        ...root.querySelectorAll<HTMLInputElement>(
          'input[data-action="source"]',
        ),
      ]
        .filter((b) => b.checked)
        .map((b) => b.value)
      setState({
        sources:
          checked.length === view?.sources.available.length ? [] : checked,
      })
    }
  })

  root.addEventListener('submit', (event) => {
    const form = event.target
    if (!(form instanceof HTMLFormElement) || form.id !== 'custom-range') return
    event.preventDefault()
    const value = (name: string): string =>
      form.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.value ?? ''
    const next = parseViewState(
      new URLSearchParams({
        p: 'custom',
        from: value('from'),
        to: value('to'),
      }),
    )
    if (next.period === 'custom') {
      setState({ period: 'custom', from: next.from, to: next.to })
    }
  })

  root.addEventListener('pointermove', (event) => {
    const box = root.querySelector('#chart')
    const svg = box?.querySelector('svg')
    if (
      !(box instanceof HTMLElement) ||
      !(svg instanceof SVGSVGElement) ||
      view === null ||
      !(event.target instanceof Node) ||
      !box.contains(event.target)
    ) {
      return
    }
    const rect = svg.getBoundingClientRect()
    const width = Number(svg.getAttribute('width'))
    const x = ((event.clientX - rect.left) / (rect.width || width)) * width
    const n = view.chart.buckets.length
    const index = bucketAt(
      x,
      geometry(width, Number(svg.getAttribute('height')), n),
      n,
    )
    if (index !== hover) showTooltip(view, box, svg, index)
  })

  root.addEventListener('pointerleave', hideTooltip, true)

  root.addEventListener('keydown', (event) => {
    const box = event.target
    const svg =
      box instanceof HTMLElement && box.id === 'chart'
        ? box.querySelector('svg')
        : null
    if (!(box instanceof HTMLElement) || svg === null || view === null) return
    const n = view.chart.buckets.length
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault()
      const step = event.key === 'ArrowRight' ? 1 : -1
      const from = hover ?? (step === 1 ? -1 : n)
      showTooltip(view, box, svg, Math.min(n - 1, Math.max(0, from + step)))
    } else if (event.key === 'Escape') {
      hideTooltip()
    }
  })

  root.addEventListener('focusout', (event) => {
    if (event.target instanceof HTMLElement && event.target.id === 'chart') {
      hideTooltip()
    }
  })

  win.addEventListener('popstate', () => {
    state = parseViewState(new URLSearchParams(win.location.search))
    shell()
    void load()
  })

  let resizeTimer = 0
  win.addEventListener('resize', () => {
    win.clearTimeout(resizeTimer)
    resizeTimer = win.setTimeout(redraw, 120)
  })

  shell()
  applyTheme()
  void load()

  return {
    state: () => state,
    lang: () => lang,
    view: () => view,
    idle: () => pending,
  }
}
