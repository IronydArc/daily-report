// Shared look-and-feel tokens for charts and motion. Colours come from the CSS custom
// properties in styles.css, so canvas charts and animations always match the active light or
// dark theme. Light mode keeps the paper feel (soft gradients, no glow); dark mode adds glow
// and luminous gradients. Particle effects run in both themes unless motion is reduced.

// Chart series: the plan tags (owner only). index.html defines each as --t-<key>, in light and dark.
const TRACK_KEYS = ['applications', 'degree', 'freelance', 'learning', 'chinese', 'review_buffer']

const root = () => document.documentElement

export function isDark() {
  return root().dataset.theme === 'dark'
}

const motionQuery = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null

export function reduceMotion() {
  return !!(motionQuery && motionQuery.matches)
}

export function cssVar(name) {
  return getComputedStyle(root()).getPropertyValue(name).trim()
}

/** Pixels for a rem value at the current text size (standard, large, extra large). */
export function rem(value) {
  return value * (parseFloat(getComputedStyle(root()).fontSize) || 16)
}

// Colour maths ---------------------------------------------------------------------

/** '#rgb', '#rrggbb', 'rgb(…)' or 'rgba(…)' as [r, g, b, a]. Unknown input is mid grey. */
export function parseColor(color) {
  const value = String(color || '').trim()
  let match = /^#([0-9a-f]{3})$/i.exec(value)
  if (match) return [...match[1]].map((digit) => parseInt(digit + digit, 16)).concat(1)
  match = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(value)
  if (match) {
    const hex = match[1]
    return [0, 2, 4].map((index) => parseInt(hex.slice(index, index + 2), 16)).concat(match[2] ? parseInt(match[2], 16) / 255 : 1)
  }
  match = /^rgba?\(([^)]+)\)$/i.exec(value)
  if (match) {
    const parts = match[1].split(/[\s,/]+/).filter(Boolean).map(Number)
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0, parts.length > 3 ? parts[3] : 1]
  }
  return [128, 128, 128, 1]
}

function toHex([r, g, b]) {
  return `#${[r, g, b].map((channel) => Math.round(Math.min(255, Math.max(0, channel))).toString(16).padStart(2, '0')).join('')}`
}

/** Mixes `amount` (0–1) of colour b into colour a, like CSS color-mix in sRGB. */
export function mix(a, b, amount) {
  const from = parseColor(a)
  const to = parseColor(b)
  return toHex(from.map((channel, index) => channel + (to[index] - channel) * amount))
}

/** The colour at the given opacity, as rgba(). */
export function alpha(color, opacity) {
  const [r, g, b] = parseColor(color)
  return `rgba(${r}, ${g}, ${b}, ${opacity})`
}

// Palette --------------------------------------------------------------------------

let cached = null
let cachedTheme = ''

/** Every theme colour the charts and effects use, read once per theme. */
export function palette() {
  const theme = root().dataset.theme || 'light'
  if (cached && cachedTheme === theme) return cached
  const v = cssVar
  const lineSoft = v('--line-soft')
  const study = v('--study')
  cached = {
    dark: theme === 'dark',
    bg: v('--bg'),
    surface: v('--surface'),
    sheet: v('--sheet'),
    field: v('--field'),
    wash: v('--wash'),
    ink: v('--ink'),
    ink2: v('--ink-2'),
    ink3: v('--ink-3'),
    muted: v('--muted'),
    muted2: v('--muted-2'),
    faint: v('--faint'),
    line: v('--line'),
    lineSoft,
    study,
    studySoft: v('--study-soft'),
    break: v('--break'),
    breakSoft: v('--break-soft'),
    learn: v('--learn'),
    learnSoft: v('--learn-soft'),
    danger: v('--danger'),
    good: v('--good'),
    warn: v('--warn'),
    tracks: Object.fromEntries(TRACK_KEYS.map((key) => [key, v(`--t-${key}`)])),
    untagged: v('--muted-2'),
    // The heatmap's five fixed steps (styles.css builds the same ones with color-mix).
    heat: [lineSoft, mix(lineSoft, study, 0.3), mix(lineSoft, study, 0.55), mix(lineSoft, study, 0.8), study],
    fonts: { sans: v('--sans'), serif: v('--serif'), mono: v('--mono') }
  }
  cachedTheme = theme
  return cached
}

export function trackColor(key) {
  const colours = palette()
  return colours.tracks[key] || colours.untagged
}

/** Colours for dated items, matching the [data-kind] key in styles.css. */
export function kindColor(kind) {
  const colours = palette()
  if (kind === 'task') return colours.study
  if (kind === 'deadline' || kind === 'programme') return colours.break
  if (kind === 'event') return colours.learn
  if (kind === 'done') return colours.good
  return colours.ink3
}

/**
 * A vertical ECharts gradient for a series: soft in light mode, luminous in dark mode.
 * `horizontal` runs it left to right (for horizontal bars).
 */
export function fillGradient(color, options) {
  const settings = options || {}
  const colours = palette()
  const stops = colours.dark
    ? [{ offset: 0, color: mix(color, '#ffffff', 0.22) }, { offset: 1, color: alpha(color, 0.72) }]
    : [{ offset: 0, color: mix(color, colours.surface, 0.18) }, { offset: 1, color }]
  return settings.horizontal
    ? { type: 'linear', x: 0, y: 0, x2: 1, y2: 0, colorStops: [stops[1], stops[0]] }
    : { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: stops }
}

/** Glow for a mark: none in light mode, a soft halo in dark mode. `strength` 0–1. */
export function glow(color, strength) {
  const amount = strength == null ? 1 : strength
  if (!palette().dark || !amount) return { shadowBlur: 0, shadowColor: 'transparent' }
  return { shadowBlur: Math.round(18 * amount), shadowColor: alpha(color, 0.55 * Math.min(1, amount + 0.2)) }
}

// Motion presets --------------------------------------------------------------------

/** Spring presets for Motion's animate(). Seconds, like Motion's own options. */
export const SPRING = {
  soft: { type: 'spring', visualDuration: 0.55, bounce: 0.16 },
  snappy: { type: 'spring', visualDuration: 0.28, bounce: 0.3 },
  gentle: { type: 'spring', visualDuration: 0.8, bounce: 0.08 }
}

/** The same curve as --ease in styles.css. */
export const EASE = [0.2, 0.75, 0.25, 1]

/** Chart animation timings in milliseconds (ECharts uses ms). */
export const CHART_MOTION = { enter: 900, update: 550, stagger: 45 }

// Theme changes ----------------------------------------------------------------------

/** Calls back when the theme or text size changes on <html>. Returns a stop function. */
export function onThemeChange(callback) {
  const observer = new MutationObserver((records) => {
    if (records.some((record) => record.attributeName === 'data-theme')) cached = null
    callback()
  })
  observer.observe(root(), { attributes: true, attributeFilter: ['data-theme', 'data-text'] })
  return () => observer.disconnect()
}
