// Small, dependency-free helpers shared by every module.

export function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character])
}

export function safeHttpUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') return ''
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : ''
  } catch (error) {
    return ''
  }
}

/** Parses YYYY-MM-DD or YYYY-MM into a local Date (first of month for month values). */
export function parseDate(value) {
  if (typeof value !== 'string') return null
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = match[3] ? Number(match[3]) : 1
  const date = new Date(year, month, day)
  return date.getFullYear() === year && date.getMonth() === month && date.getDate() === day ? date : null
}

export function isExactDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !!parseDate(value)
}

export function isMonth(value) {
  return /^\d{4}-\d{2}$/.test(value || '') && !!parseDate(value)
}

export function today() {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  return date
}

export function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function todayKey() {
  return dateKey(today())
}

export function addDays(date, days) {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

export function daysBetween(from, to) {
  return Math.round((to - from) / 86400000)
}

/** A date that is not in the future, or ''. Used for checked-on and done-on values. */
export function pastDate(value) {
  return isExactDate(value) && parseDate(value) <= today() ? value : ''
}

export function formatDate(value, style) {
  const date = parseDate(value)
  if (!date) return ''
  if (isMonth(value)) return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(date)
  const sameYear = date.getFullYear() === new Date().getFullYear()
  const options = style === 'long'
    ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
    : style === 'weekday'
      ? { weekday: 'short', day: 'numeric', month: 'short' }
      : { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }
  return new Intl.DateTimeFormat('en-GB', options).format(date)
}

export function relativeDays(days) {
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  if (days === -1) return 'yesterday'
  if (days > 1) return days < 14 ? `in ${days} days` : `in ${Math.round(days / 7)} weeks`
  const ago = -days
  return ago < 14 ? `${ago} days ago` : `${Math.round(ago / 7)} weeks ago`
}

/** Monday of the week containing the date. */
export function weekStart(date) {
  const start = new Date(date)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
  return start
}

export function uid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

export function clampNumber(value, min, max) {
  const number = Number(value)
  if (!Number.isFinite(number)) return min
  return Math.min(max, Math.max(min, number))
}

export function plural(count, singular, pluralForm) {
  return `${count} ${count === 1 ? singular : (pluralForm || `${singular}s`)}`
}

export function clip(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

export function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function storageGet(key) {
  try { return window.localStorage.getItem(key) } catch (error) { return null }
}

export function storageSet(key, value) {
  try { window.localStorage.setItem(key, value); return true } catch (error) { return false }
}

export function storageRemove(key) {
  try { window.localStorage.removeItem(key) } catch (error) { /* storage may be unavailable */ }
}

export function readJson(key) {
  const raw = storageGet(key)
  if (!raw) return null
  try { return JSON.parse(raw) } catch (error) { return null }
}

export function query(name) {
  return new URLSearchParams(window.location.search).get(name) || ''
}

export function minutesLabel(minutes) {
  const value = Math.max(0, Math.round(Number(minutes) || 0))
  if (value < 60) return `${value} min`
  const hours = value / 60
  return `${hours < 10 ? Math.round(hours * 10) / 10 : Math.round(hours)} h`
}

/** Minutes as one decimal of hours, e.g. 1.5 (the charts' value axes). */
export function toHours(minutes) {
  return Math.round((Number(minutes) || 0) / 6) / 10
}

/** 0m, 45m, 1h 20m, 12h: the tracker's own duration style. */
export function formatMinutes(minutes) {
  const value = Math.max(0, Math.round(Number(minutes) || 0))
  if (value < 60) return `${value}m`
  const hours = Math.floor(value / 60)
  const rest = value % 60
  return rest ? `${hours}h ${rest}m` : `${hours}h`
}

/** 9 AM, 12:30 PM: minutes after midnight on the tracker's 12-hour clock. */
export function clock12(minutes, short) {
  const value = ((Math.round(minutes) % 1440) + 1440) % 1440
  const hour = Math.floor(value / 60)
  const minute = value % 60
  const suffix = hour < 12 ? 'AM' : 'PM'
  const shown = (hour % 12) || 12
  return minute || !short ? `${shown}:${String(minute).padStart(2, '0')} ${suffix}` : `${shown} ${suffix}`
}

export function pct(value, max) {
  return max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0
}

export function debounce(fn, wait) {
  let timer = null
  const wrapped = (...args) => {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => fn(...args), wait)
  }
  wrapped.flush = (...args) => { window.clearTimeout(timer); fn(...args) }
  wrapped.cancel = () => window.clearTimeout(timer)
  return wrapped
}
