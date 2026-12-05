// Chart runtime. Views render charts as HTML strings; after every render hydrate() mounts new
// charts, moves live ones into their fresh placeholders and disposes the ones that are gone,
// so the frequent full-page re-renders never rebuild, flicker or replay a chart.
//
// Two engines share one registry, keyed by a stable chart id (for example 'dash-time'):
// - 'echarts' types render a fixed-height placeholder that ECharts draws into. ECharts loads
//   lazily the first time a page has one; pages without charts load nothing.
// - 'html' types are plain markup from the view. The runtime runs their entrance on first
//   view, animates later value changes and marks them on or off screen so CSS effects pause.
import { esc } from '../util.js'
import { palette, rem, reduceMotion, isDark, onThemeChange, CHART_MOTION } from '../theme.js'

const types = new Map()
const pending = new Map()
const live = new Map()
const byElement = new WeakMap()
let echarts = null
let loading = null
let failed = false
let motionLoading = null
let intersection = null
let resizing = null
let installed = false
let remembered = null

// Registry -------------------------------------------------------------------------

/**
 * Registers a chart type.
 * ECharts types: { option(spec, ctx), fallback?(spec), keys?, mounted?(chart, entry, ctx),
 *   layoutKey?(spec, ctx), replaceMerge? }
 * HTML types: { engine: 'html', enter?(el, spec, ctx), update?(el, before, spec, ctx),
 *   snapshot?(spec), hydrated?(el, entry, ctx) }
 */
export function defineChart(type, definition) {
  types.set(type, { engine: 'echarts', ...definition })
}

/** The placeholder an ECharts type renders into. Call it inside a view's template. */
export function chartSlot(id, type, spec, options) {
  const settings = options || {}
  pending.set(id, { type, spec })
  const style = [settings.height ? `--viz-h:${settings.height}` : '', settings.mobileHeight ? `--viz-h-sm:${settings.mobileHeight}` : ''].filter(Boolean).join(';')
  return `<figure class="viz viz-${esc(type)}${settings.className ? ` ${esc(settings.className)}` : ''}" data-viz-slot="${esc(id)}"${style ? ` style="${style}"` : ''}>
    <div class="viz-host" data-viz="${esc(id)}" data-viz-engine="echarts" role="img" tabindex="0" aria-label="${esc(settings.label || '')}" data-no-fx></div>
    <p class="visually-hidden" aria-live="polite" data-viz-live></p>
  </figure>`
}

/** Attributes for the root element of an HTML chart type. */
export function htmlChart(id, type, spec) {
  pending.set(id, { type, spec })
  const entry = live.get(id)
  const waiting = !(entry && entry.entered) && !reduceMotion()
  return ` data-viz="${esc(id)}" data-viz-engine="html" data-no-fx${waiting ? ' data-viz-pending' : ''}${entry && entry.visible ? ' data-viz-on' : ''}`
}

export function chartEntry(id) {
  return live.get(id) || null
}

/** The live ECharts instance for an id, or null before it mounts. */
export function chartInstance(id) {
  const entry = live.get(id)
  return entry && entry.chart ? entry.chart : null
}

// Hydrate ----------------------------------------------------------------------------

/** After every render: mount, move, update and dispose charts. */
export function hydrate(main) {
  install()
  const seen = new Set()
  main.querySelectorAll('[data-viz]').forEach((element) => {
    const id = element.dataset.viz
    const next = pending.get(id)
    const definition = next && types.get(next.type)
    if (!definition || seen.has(id)) return
    seen.add(id)
    let entry = live.get(id)
    if (entry && entry.type !== next.type) {
      destroy(entry)
      entry = null
    }
    if (definition.engine === 'html') hydrateHtml(element, id, next, definition, entry)
    else hydrateCanvas(element, id, next, definition, entry)
  })
  live.forEach((entry, id) => { if (!seen.has(id)) destroy(entry) })
  pending.clear()
  restoreFocus(main)
}

function hydrateCanvas(element, id, next, definition, existing) {
  let entry = existing
  if (!entry) {
    entry = {
      id, type: next.type, def: definition, engine: 'echarts', host: element, chart: null, spec: next.spec, specKey: '',
      applied: '', entered: false, visible: false, ready: false, state: {}, keyIndex: null, hoverIndex: null
    }
    live.set(id, entry)
    byElement.set(element, entry)
    observeVisibility(element)
    observeSize(element)
  } else if (entry.host !== element) {
    // Keep the live chart: its host (canvas and all) moves into the new placeholder.
    entry.host.setAttribute('aria-label', element.getAttribute('aria-label') || '')
    element.replaceWith(entry.host)
  }
  entry.spec = next.spec
  entry.specKey = JSON.stringify(next.spec)
  if (failed) {
    renderFallback(entry)
    return
  }
  void loadECharts()
  if (entry.chart) apply(entry)
  else maybeMount(entry)
}

function hydrateHtml(element, id, next, definition, existing) {
  let entry = existing
  if (!entry) {
    entry = { id, type: next.type, def: definition, engine: 'html', el: null, key: '', spec: next.spec, entered: false, visible: false, ready: false, before: null, state: {} }
    live.set(id, entry)
  }
  const key = markupKey(element)
  const old = entry.el
  if (old && old !== element && key === entry.key) {
    // Nothing changed: keep the old element, so running animations, ripples and the
    // keyboard position carry on as if there had been no re-render.
    element.replaceWith(old)
    return
  }
  if (old && old !== element && intersection) intersection.unobserve(old)
  entry.el = element
  entry.key = key
  entry.spec = next.spec
  byElement.set(element, entry)
  observeVisibility(element)
  const reduced = reduceMotion()
  if (reduced) {
    entry.entered = true
    element.removeAttribute('data-viz-pending')
  }
  const ctx = htmlContext(entry)
  if (old && entry.entered && entry.before && !reduced && definition.update) definition.update(element, entry.before, next.spec, ctx)
  entry.before = definition.snapshot ? definition.snapshot(next.spec) : null
  if (definition.hydrated) definition.hydrated(element, entry, ctx)
  syncEffects(entry)
}

/** The rendered markup without the runtime's own state attributes, to spot real changes. */
function markupKey(element) {
  const copy = element.cloneNode(true)
  for (const name of ['data-viz-pending', 'data-viz-on', 'hidden']) copy.removeAttribute(name)
  return copy.outerHTML
}

function destroy(entry) {
  if (entry.chart) entry.chart.dispose()
  const element = entry.engine === 'html' ? entry.el : entry.host
  if (element && intersection) intersection.unobserve(element)
  if (element && resizing && entry.engine !== 'html') resizing.unobserve(element)
  entry.chart = null
  live.delete(entry.id)
}

// ECharts ---------------------------------------------------------------------------------

/** Loads ECharts once (and waits for the web fonts so canvas labels measure correctly). */
export function loadECharts() {
  if (!loading) {
    loading = Promise.all([import('../../vendor/echarts.js'), fontsReady()])
      .then(([module]) => {
        echarts = module
        live.forEach((entry) => { if (entry.engine === 'echarts') maybeMount(entry) })
        return module
      })
      .catch((error) => {
        failed = true
        console.warn('Charts are showing their simple version: the chart library did not load.', error && error.message ? error.message : '')
        live.forEach((entry) => { if (entry.engine === 'echarts') renderFallback(entry) })
        return null
      })
  }
  return loading
}

function fontsReady() {
  if (!document.fonts || !document.fonts.ready) return Promise.resolve()
  return Promise.race([document.fonts.ready, new Promise((resolve) => window.setTimeout(resolve, 1500))])
}

function maybeMount(entry) {
  if (entry.chart || !echarts || failed) return
  if (!reduceMotion() && !entry.ready) return
  const host = entry.host
  if (!host.isConnected || !host.clientWidth || !host.clientHeight) return
  try {
    entry.chart = echarts.init(host, null, { renderer: 'canvas' })
    const ctx = context(entry, true)
    entry.chart.setOption(entry.def.option(entry.spec, ctx))
    entry.applied = signature(entry, ctx)
    entry.entered = true
    if (entry.def.mounted) entry.def.mounted(entry.chart, entry, ctx)
    syncEffects(entry)
  } catch (error) {
    console.warn('A chart could not be drawn, showing its simple version.', error && error.message ? error.message : '')
    if (entry.chart) entry.chart.dispose()
    entry.chart = null
    renderFallback(entry)
  }
}

/** Re-applies the option when its inputs changed (data, theme, text size, layout, state). */
function apply(entry, force) {
  if (!entry.chart) return
  syncSize(entry)
  const ctx = context(entry, false)
  const key = signature(entry, ctx)
  if (!force && key === entry.applied) return
  entry.chart.setOption(entry.def.option(entry.spec, ctx), { replaceMerge: entry.def.replaceMerge || ['series'] })
  entry.applied = key
  syncEffects(entry)
}

/** A text size change resizes the placeholder; the canvas follows before the new option lands. */
function syncSize(entry) {
  const width = entry.host.clientWidth
  const height = entry.host.clientHeight
  if (width && height && (width !== entry.chart.getWidth() || height !== entry.chart.getHeight())) entry.chart.resize()
}

/** Rebuilds one chart now, for example after a legend toggle changed entry.state. */
export function refresh(id) {
  const entry = live.get(id)
  if (entry) apply(entry)
}

function context(entry, entering) {
  const reduced = reduceMotion()
  const width = entry.host.clientWidth
  return {
    id: entry.id,
    echarts,
    entry,
    host: entry.host,
    state: entry.state,
    palette: palette(),
    dark: isDark(),
    rem,
    reduced,
    entering: !!entering && !reduced,
    effects: !reduced,
    motion: CHART_MOTION,
    width,
    height: entry.host.clientHeight
  }
}

function signature(entry, ctx) {
  const root = document.documentElement
  const layout = entry.def.layoutKey ? entry.def.layoutKey(entry.spec, ctx) : ''
  return [entry.specKey, root.dataset.theme, root.dataset.text, layout, ctx.reduced, JSON.stringify(entry.state)].join('|')
}

function renderFallback(entry) {
  if (entry.engine !== 'echarts' || !entry.def.fallback) return
  const host = entry.host
  host.classList.add('is-fallback')
  // The figure is new after every render; marking it drops the canvas-only spacing (styles.css).
  if (host.parentElement && host.parentElement.matches('[data-viz-slot]')) host.parentElement.classList.add('viz-fallback')
  host.removeAttribute('role')
  host.removeAttribute('tabindex')
  host.removeAttribute('aria-label')
  host.innerHTML = entry.def.fallback(entry.spec)
}

/** Hides every ECharts tooltip. Before a re-render it also remembers which chart had focus. */
export function hideAll(options) {
  if (options && options.beforeRender) rememberFocus()
  live.forEach((entry) => hideTip(entry))
}

export function hideTip(entry) {
  if (!entry.chart) return
  entry.chart.dispatchAction({ type: 'hideTip' })
}

// Keyboard: arrow keys step through a chart's marks and show each one's tooltip. ---------------
// Optional hooks on keys: step(spec, index, key, ctx) for other arrow layouts (rows, trees),
// activate(chart, index, spec, ctx) for Enter, leave(chart, entry) when keyboard reading ends.

const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']

export function handleKey(event) {
  const host = event.target
  if (!host || !host.matches || !host.matches('.viz-host[data-viz]')) return false
  const entry = live.get(host.dataset.viz)
  if (!entry || !entry.chart || !entry.def.keys) return false
  const keys = entry.def.keys
  const count = keys.count(entry.spec)
  if (event.key === 'Escape') {
    hideTip(entry)
    leaveKeys(entry)
    return true
  }
  if (!count) return false
  const back = keys.vertical ? ['ArrowUp'] : ['ArrowLeft']
  const forward = keys.vertical ? ['ArrowDown'] : ['ArrowRight']
  const current = Math.min(count - 1, entry.keyIndex == null ? keys.initial(entry.spec) : entry.keyIndex)
  if (event.key === 'Enter' && keys.activate) {
    event.preventDefault()
    keys.activate(entry.chart, current, entry.spec, context(entry, false))
    return true
  }
  let index = null
  if (event.key === 'Home') index = 0
  else if (event.key === 'End') index = count - 1
  else if (keys.step && ARROWS.includes(event.key)) index = entry.keyIndex == null ? current : keys.step(entry.spec, current, event.key, context(entry, false))
  else if (back.includes(event.key)) index = entry.keyIndex == null ? current : Math.max(0, current - 1)
  else if (forward.includes(event.key)) index = entry.keyIndex == null ? current : Math.min(count - 1, current + 1)
  if (index == null) return false
  event.preventDefault()
  showKey(entry, Math.max(0, Math.min(count - 1, index)))
  return true
}

function leaveKeys(entry) {
  if (entry.chart && entry.def.keys && entry.def.keys.leave) entry.def.keys.leave(entry.chart, entry)
}

/** Keyboard focus on a chart shows the tooltip of its current mark. */
export function focusChart(host) {
  const entry = live.get(host.dataset.viz)
  if (!entry || !entry.chart || !entry.def.keys) return
  if (!host.matches(':focus-visible')) return
  const count = entry.def.keys.count(entry.spec)
  if (!count) return
  showKey(entry, Math.min(count - 1, entry.keyIndex == null ? entry.def.keys.initial(entry.spec) : entry.keyIndex))
}

export function blurChart(host) {
  const entry = live.get(host.dataset.viz)
  if (!entry) return
  hideTip(entry)
  leaveKeys(entry)
}

function showKey(entry, index) {
  entry.keyIndex = index
  const ctx = context(entry, false)
  entry.def.keys.show(entry.chart, index, entry.spec, ctx)
  const region = entry.host.parentElement && entry.host.parentElement.querySelector('[data-viz-live]')
  if (region && entry.def.keys.describe) region.textContent = entry.def.keys.describe(entry.spec, index, ctx)
}

// Focus survives re-renders: the focused chart (or chart item) gets focus back afterwards. ------

/** A selector that finds the focused chart, chart item, legend button or view toggle again. */
function focusSelector(active) {
  const quote = (value) => `"${CSS.escape(value)}"`
  const chart = active.closest('[data-viz]')
  if (chart) {
    const item = active === chart ? null : active.closest('[data-key]')
    return `[data-viz=${quote(chart.dataset.viz)}]${item && chart.contains(item) ? ` [data-key=${quote(item.dataset.key)}]` : ''}`
  }
  const legend = active.closest('[data-viz-legend]')
  if (legend && active.dataset.legendKey) return `[data-viz-legend=${quote(legend.dataset.vizLegend)}] [data-legend-key=${quote(active.dataset.legendKey)}]`
  const modes = active.closest('[data-viz-modes]')
  if (modes && active.dataset.vizMode) return `[data-viz-modes=${quote(modes.dataset.vizModes)}] [data-viz-mode=${quote(active.dataset.vizMode)}]`
  const ranges = active.closest('[data-viz-ranges]')
  if (ranges && active.dataset.vizRange) return `[data-viz-ranges=${quote(ranges.dataset.vizRanges)}] [data-viz-range=${quote(active.dataset.vizRange)}]`
  return null
}

function rememberFocus() {
  const active = document.activeElement
  remembered = null
  if (!active || active === document.body || !active.closest) return
  const selector = focusSelector(active)
  if (selector) remembered = { selector, at: Date.now() }
}

function restoreFocus(main) {
  if (!remembered) return
  const memo = remembered
  remembered = null
  const active = document.activeElement
  if ((active && active !== document.body) || Date.now() - memo.at > 1000) return
  const target = main.querySelector(memo.selector)
  if (!target || !target.focus) return
  // A roving group (the heatmap) keeps exactly one tab stop: the restored cell.
  const group = target.closest('[data-roving]')
  if (group) {
    group.querySelectorAll('[tabindex="0"]').forEach((item) => { item.tabIndex = -1 })
    target.tabIndex = 0
  }
  target.focus({ preventScroll: true })
}

// Visibility, size, theme ----------------------------------------------------------------

function observeVisibility(element) {
  if (!intersection) intersection = new IntersectionObserver(onIntersect, { threshold: [0, 0.3] })
  intersection.observe(element)
}

function onIntersect(records) {
  for (const record of records) {
    const entry = byElement.get(record.target)
    const element = entry && (entry.engine === 'html' ? entry.el : entry.host)
    if (!entry || element !== record.target) continue
    entry.visible = record.isIntersecting
    if (record.isIntersecting && (record.intersectionRatio >= 0.3 || record.intersectionRect.height >= window.innerHeight * 0.5)) entry.ready = true
    if (entry.engine === 'html') maybeEnter(entry)
    else if (!entry.chart) maybeMount(entry)
    syncEffects(entry)
  }
}

function observeSize(element) {
  if (!resizing) {
    resizing = new ResizeObserver((records) => {
      window.requestAnimationFrame(() => {
        for (const record of records) {
          const entry = byElement.get(record.target)
          if (!entry || entry.host !== record.target || !live.has(entry.id)) continue
          if (!entry.chart) {
            maybeMount(entry)
            continue
          }
          if (entry.host.clientWidth && entry.host.clientHeight) apply(entry)
        }
      })
    })
  }
  resizing.observe(element)
}

/** Continuous effects (comets, ripples, glows) run only on screen and in a visible tab. */
function syncEffects(entry) {
  const on = entry.visible && document.visibilityState !== 'hidden'
  if (entry.engine === 'echarts') {
    if (!entry.chart) return
    const animation = entry.chart.getZr().animation
    if (on) animation.resume()
    else animation.pause()
  } else if (entry.el) {
    entry.el.toggleAttribute('data-viz-on', on)
  }
}

function install() {
  if (installed) return
  installed = true
  onThemeChange(() => live.forEach((entry) => apply(entry)))
  document.addEventListener('visibilitychange', () => live.forEach(syncEffects))
  const query = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
  if (query && query.addEventListener) query.addEventListener('change', () => live.forEach((entry) => apply(entry, true)))
}

// HTML charts --------------------------------------------------------------------------------

/** Loads Motion once, for the HTML charts' springs. Resolves to null if it cannot load. */
export function loadMotion() {
  if (!motionLoading) motionLoading = import('../../vendor/motion.js').catch(() => null)
  return motionLoading
}

function htmlContext(entry) {
  return { id: entry.id, entry, state: entry.state, reduced: reduceMotion(), dark: isDark(), motion: CHART_MOTION, loadMotion }
}

function maybeEnter(entry) {
  const element = entry.el
  if (entry.entered || !entry.ready || !element || !element.isConnected || element.hidden) return
  entry.entered = true
  if (reduceMotion() || !entry.def.enter) {
    element.removeAttribute('data-viz-pending')
    return
  }
  entry.def.enter(element, entry.spec, htmlContext(entry))
}

/** Plays an HTML chart's entrance again, for example when a toggle shows it. */
export function replay(id) {
  const entry = live.get(id)
  if (!entry || entry.engine !== 'html' || !entry.el) return
  if (reduceMotion()) {
    entry.entered = true
    entry.el.removeAttribute('data-viz-pending')
    return
  }
  entry.entered = false
  entry.el.setAttribute('data-viz-pending', '')
  const box = entry.el.getBoundingClientRect()
  entry.visible = box.height > 0 && box.bottom > 0 && box.top < window.innerHeight
  entry.ready = entry.visible
  syncEffects(entry)
  maybeEnter(entry)
}
