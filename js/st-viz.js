// The tracker's charts and motion. index.html renders empty hosts ([data-st-viz]) and, whenever
// the data behind them changes, hands this module a plain-data payload (window.StudyViz.paint).
// This module renders every host of the current view, then hydrates the charts once over the
// main column, so charts that did not change keep running untouched.
//
// Hosts: dash (the Dashboard view), timeline (Track), report-timeline and report-mix (Report).
import { esc, formatMinutes, dateKey, addDays, weekStart, parseDate, plural } from './util.js'
import { mix, reduceMotion } from './theme.js'
import { stackedColumns, legend, tableTwin, heatmap, heatLevel, hourGrid, donut, dayStrip, meterList, meterRings, meterToggle, meterMode, installChartEvents, hideChartTip, hydrateCharts } from './charts.js'
import { installFx, afterPaint } from './st-fx.js'

const COLS_KEY = 'st-viz-cols'
const TOP = 6
const RHYTHM_WEEKS = 12
const HEAT_WEEKS = 26
const PHONE_WEEKS = 13
const WINDOW_DAYS = 28
const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })
const longDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' })

let last = null
const painted = new WeakMap()

// Helpers ---------------------------------------------------------------------------------------

const colourOf = (payload, hex) => (payload.theme === 'dark' && /^#[0-9a-f]{6}$/i.test(hex || '') ? mix(hex, '#ffffff', 0.2) : (hex || 'var(--muted-2)'))
const studyOf = (list) => (list || []).reduce((sum, entry) => sum + (entry.t === 's' ? entry.d : 0), 0)
const breakOf = (list) => (list || []).reduce((sum, entry) => sum + (entry.t === 'b' ? entry.d : 0), 0)
const keyOf = (date) => dateKey(date)

function colsMode(payload) {
  if (!payload.owner || !payload.tags) return 'subjects'
  try { return window.localStorage.getItem(COLS_KEY) === 'tags' ? 'tags' : 'subjects' } catch (error) { return 'subjects' }
}

/** Subjects with time in the window, biggest first; past the top few they share "Other". */
function topSubjects(payload, totals) {
  const known = new Map(payload.subjects.map((subject) => [subject.id, subject]))
  const ranked = Object.entries(totals).filter(([, minutes]) => minutes > 0).sort((a, b) => b[1] - a[1])
  const top = ranked.slice(0, ranked.length > TOP + 1 ? TOP : TOP + 1).map(([id]) => id)
  const series = top.map((id) => {
    const subject = known.get(id)
    return { key: id, label: subject ? subject.name : 'Removed subject', color: colourOf(payload, subject ? subject.color : ''), hex: subject ? subject.color : '' }
  })
  const rest = ranked.length > top.length
  if (rest) series.push({ key: 'other', label: 'Other', color: 'var(--muted-2)' })
  const bucket = (id) => (top.includes(id) ? id : 'other')
  return { series, bucket }
}

function tile(label, value, format, sub) {
  return `<div class="stv-tile" data-st-reveal>
    <span class="stv-tile-label">${esc(label)}</span>
    <span class="stv-tile-value"><span class="st-count" data-count="${Math.round(value)}" data-format="${format}">${esc(format === 'min' ? formatMinutes(value) : format === 'pct' ? `${Math.round(value)}%` : String(Math.round(value)))}</span></span>
    ${sub ? `<span class="stv-tile-sub">${esc(sub)}</span>` : ''}
  </div>`
}

function panel(title, sub, body, extra) {
  return `<section class="stv-panel" data-st-reveal${extra ? ` ${extra}` : ''}>
    <div class="stv-head"><div><h2 class="stv-title">${esc(title)}</h2>${sub ? `<p class="stv-sub">${esc(sub)}</p>` : ''}</div>${body.aside || ''}</div>
    ${body.html}
  </section>`
}

// Dashboard -------------------------------------------------------------------------------------

function dashboard(payload) {
  const days = payload.days || {}
  const today = parseDate(payload.today)
  const day = (date) => days[keyOf(date)] || []
  const monday = weekStart(today)

  // Tiles.
  const elapsed = Math.round((today - monday) / 86400000) + 1
  let thisWeek = 0
  let lastWeek = 0
  for (let index = 0; index < elapsed; index += 1) {
    thisWeek += studyOf(day(addDays(monday, index)))
    lastWeek += studyOf(day(addDays(monday, index - 7)))
  }
  let windowStudy = 0
  let windowBreak = 0
  let activeDays = 0
  for (let index = 0; index < WINDOW_DAYS; index += 1) {
    const list = day(addDays(today, -index))
    const minutes = studyOf(list)
    windowStudy += minutes
    windowBreak += breakOf(list)
    if (minutes > 0) activeDays += 1
  }
  let streak = 0
  let cursor = studyOf(day(today)) > 0 ? today : addDays(today, -1)
  while (studyOf(day(cursor)) > 0 && streak < 400) { streak += 1; cursor = addDays(cursor, -1) }
  let best = 0
  let run = 0
  for (let index = HEAT_WEEKS * 7; index >= 0; index -= 1) {
    run = studyOf(day(addDays(today, -index))) > 0 ? run + 1 : 0
    best = Math.max(best, run)
  }
  const diff = thisWeek - lastWeek
  const tiles = `<div class="stv-tiles">
    ${tile('This week', thisWeek, 'min', lastWeek || thisWeek ? (diff === 0 ? 'Same as last week so far' : `${diff > 0 ? '+' : '−'}${formatMinutes(Math.abs(diff))} vs last week so far`) : '')}
    ${tile('Daily average', windowStudy / WINDOW_DAYS, 'min', `Last 4 weeks · ${plural(activeDays, 'day')} studied`)}
    ${tile('Streak', streak, 'int', `${streak === 1 ? 'day' : 'days'} · best ${best}`)}
    ${tile('Focus', windowStudy + windowBreak ? (windowStudy / (windowStudy + windowBreak)) * 100 : 0, 'pct', 'Study against breaks, last 4 weeks')}
  </div>`

  // 12 weeks of columns, by subject or (owner) by tag.
  const first = addDays(monday, -7 * (RHYTHM_WEEKS - 1))
  const subjectTotals = {}
  for (let index = 0; index < RHYTHM_WEEKS * 7; index += 1) {
    for (const entry of day(addDays(first, index))) if (entry.t === 's') subjectTotals[entry.s] = (subjectTotals[entry.s] || 0) + entry.d
  }
  const mode = colsMode(payload)
  const subjectById = new Map(payload.subjects.map((subject) => [subject.id, subject]))
  const tagKeys = payload.tags ? payload.tags.map((tag) => tag.key) : []
  let series
  let bucket
  let reference = null
  if (mode === 'tags') {
    series = payload.tags.map((tag) => ({ key: tag.key, label: tag.label })).concat([{ key: 'untagged', label: 'No tag', color: 'var(--muted-2)' }])
    bucket = (id) => {
      const subject = subjectById.get(id)
      return subject && subject.track && tagKeys.includes(subject.track) ? subject.track : 'untagged'
    }
    const plan = payload.tags.reduce((sum, tag) => sum + (Number(tag.weekly_hours) || 0) * 60, 0)
    if (plan) reference = { value: plan, label: `Plan ${Math.round(plan / 6) / 10}h` }
  } else {
    const top = topSubjects(payload, subjectTotals)
    series = top.series
    bucket = top.bucket
  }
  const weeks = Array.from({ length: RHYTHM_WEEKS }, (_, week) => {
    const start = addDays(first, week * 7)
    const values = {}
    let total = 0
    let studied = 0
    for (let index = 0; index < 7; index += 1) {
      const list = day(addDays(start, index))
      const minutes = studyOf(list)
      total += minutes
      if (minutes > 0) studied += 1
      for (const entry of list) if (entry.t === 's') values[bucket(entry.s)] = (values[bucket(entry.s)] || 0) + entry.d
    }
    return { start, values, total, studied, current: week === RHYTHM_WEEKS - 1 }
  })
  const columns = series.length ? stackedColumns({
    id: 'st-weeks',
    label: `Study time per week, last ${RHYTHM_WEEKS} weeks, by ${mode === 'tags' ? 'tag' : 'subject'}`,
    columns: weeks.map((week) => ({ label: shortDate.format(week.start), title: `Week of ${shortDate.format(week.start)}`, current: week.current, values: week.values })),
    // The chart tints subject colours for dark mode itself, so it gets them as stored.
    series: series.map((item) => ({ key: item.key, label: item.label, color: item.hex || '' })),
    reference
  }) : '<p class="stv-empty">Nothing logged in these weeks yet.</p>'
  const switcher = payload.owner && payload.tags
    ? `<div class="segments segments-compact" role="group" aria-label="Group weeks by">${[['subjects', 'Subjects'], ['tags', 'Tags']].map(([value, text]) => `<button type="button" class="segment${mode === value ? ' is-active' : ''}" data-st-cols="${value}" aria-pressed="${mode === value}">${text}</button>`).join('')}</div>`
    : ''
  const weekPanel = panel('Last 12 weeks', `${formatMinutes(weeks.reduce((sum, week) => sum + week.total, 0))} studied`, {
    aside: switcher,
    html: `${columns}${series.length > 1 ? legend(series, { chart: 'st-weeks', label: mode === 'tags' ? 'Show or hide tags' : 'Show or hide subjects' }) : ''}
      ${tableTwin('Show as table', ['Week of', 'Study', 'Days studied'], [...weeks].reverse().map((week) => [shortDate.format(week.start), formatMinutes(week.total), String(week.studied)]))}`
  }, 'data-wide')

  // Heatmap.
  const heatStart = addDays(monday, -7 * (HEAT_WEEKS - 1))
  const heatWeeks = Array.from({ length: HEAT_WEEKS }, (_, week) => Array.from({ length: 7 }, (__, index) => {
    const date = addDays(heatStart, week * 7 + index)
    const key = keyOf(date)
    return date > today ? { key, future: true } : { key, minutes: studyOf(days[key]), label: longDate.format(date) }
  }))
  const activeHeat = heatWeeks.flat().filter((cell) => !cell.future && cell.minutes > 0).length
  const heatPanel = panel('Every day', `${plural(activeHeat, 'day')} studied in ${HEAT_WEEKS} weeks`, {
    html: heatmap(heatWeeks, { id: 'st-heat', label: `Study time per day, last ${HEAT_WEEKS} weeks`, phoneWeeks: PHONE_WEEKS })
  }, 'data-wide')

  // Hour of day × weekday, last 12 weeks.
  const grid = Array.from({ length: 7 }, () => new Array(24).fill(0))
  for (let index = 0; index < RHYTHM_WEEKS * 7; index += 1) {
    const date = addDays(today, -index)
    const weekday = (date.getDay() + 6) % 7
    for (const entry of day(date)) {
      if (entry.t !== 's') continue
      for (let minute = entry.f; minute < entry.f + entry.d; minute += 1) {
        const hour = Math.floor((minute % 1440) / 60)
        const dayShift = Math.floor(minute / 1440)
        grid[(weekday + dayShift) % 7][hour] += 1
      }
    }
  }
  const busiest = (() => {
    let top = { value: 0, day: 0, hour: 0 }
    grid.forEach((row, dayIndex) => row.forEach((value, hour) => { if (value > top.value) top = { value, day: dayIndex, hour } }))
    return top
  })()
  const hoursPanel = panel('When you study', busiest.value ? `Busiest hour: ${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][busiest.day]} ${busiest.hour % 12 || 12} ${busiest.hour < 12 ? 'AM' : 'PM'}` : 'Last 12 weeks', {
    html: hourGrid('st-hours', { minutes: grid, weeks: RHYTHM_WEEKS, label: 'Study time by hour and weekday, last 12 weeks' })
  })

  // Subject mix, last 4 weeks.
  const mixTotals = {}
  for (let index = 0; index < WINDOW_DAYS; index += 1) {
    for (const entry of day(addDays(today, -index))) if (entry.t === 's') mixTotals[entry.s] = (mixTotals[entry.s] || 0) + entry.d
  }
  const mixTop = topSubjects(payload, mixTotals)
  const slices = mixTop.series.map((item) => ({ key: item.key, label: item.label, color: item.color, minutes: 0 }))
  for (const [id, minutes] of Object.entries(mixTotals)) {
    const slice = slices.find((item) => item.key === mixTop.bucket(id))
    if (slice) slice.minutes += minutes
  }
  const mixHtml = donut('st-mix', { slices: slices.filter((slice) => slice.minutes > 0), caption: 'last 4 weeks', label: 'Study time by subject, last 4 weeks' })
  const mixPanel = panel('Subject mix', 'Last 4 weeks', { html: mixHtml || '<p class="stv-empty">Nothing logged in the last 4 weeks.</p>' })

  // This week by tag (owner).
  let tagPanel = ''
  if (payload.owner && payload.tags && payload.subjects.some((subject) => subject.track)) {
    const byTag = {}
    for (let index = 0; index < 7; index += 1) {
      for (const entry of day(addDays(monday, index))) {
        if (entry.t !== 's') continue
        const subject = subjectById.get(entry.s)
        if (subject && subject.track && tagKeys.includes(subject.track)) byTag[subject.track] = (byTag[subject.track] || 0) + entry.d
      }
    }
    const rows = payload.tags.map((tag) => ({ key: tag.key, label: tag.label, minutes: byTag[tag.key] || 0, target: (Number(tag.weekly_hours) || 0) * 60 }))
    const planned = rows.reduce((sum, row) => sum + row.target, 0)
    const logged = rows.reduce((sum, row) => sum + row.minutes, 0)
    const meterMode_ = meterMode()
    tagPanel = panel('This week by tag', planned ? `${formatMinutes(logged)} of ${formatMinutes(planned)} planned` : formatMinutes(logged), {
      aside: meterToggle({ id: 'st-tags', label: 'Show this week as' }),
      html: `${meterList(rows, { id: 'st-tag-bars', label: 'This week by tag', hidden: meterMode_ !== 'bars' })}${meterRings(rows, { id: 'st-tag-rings', label: 'This week by tag', planned, hidden: meterMode_ !== 'rings' })}`
    }, 'data-viz-panel="st-tags" data-wide')
  }

  return `<div class="stv">
    ${tiles}
    <div class="stv-grid">
      ${weekPanel}
      ${tagPanel}
      ${heatPanel}
      ${hoursPanel}
      ${mixPanel}
    </div>
  </div>`
}

// Track and Report: the day ----------------------------------------------------------------------

function blocksOf(payload) {
  const subjectById = new Map(payload.subjects.map((subject) => [subject.id, subject]))
  const blocks = (payload.day || []).map((entry) => {
    const to = entry.to < entry.from ? entry.to + 1440 : entry.to
    if (entry.type === 'break') return { kind: entry.away ? 'away' : 'break', from: entry.from, to, label: entry.label, color: entry.away ? 'var(--away)' : 'var(--break)' }
    const subject = subjectById.get(entry.subject)
    return { kind: 'study', from: entry.from, to, label: subject ? subject.name : 'Removed subject', color: colourOf(payload, subject ? subject.color : '') }
  })
  if (payload.running) {
    const run = payload.running
    const to = Math.max(run.from + 1, run.to)
    const subject = subjectById.get(run.subject)
    blocks.push(run.type === 'break'
      ? { kind: run.away ? 'away' : 'break', from: run.from, to, label: run.label, color: run.away ? 'var(--away)' : 'var(--break)', live: true }
      : { kind: 'study', from: run.from, to, label: subject ? subject.name : 'Study', color: colourOf(payload, subject ? subject.color : ''), live: true })
  }
  return blocks.sort((a, b) => a.from - b.from)
}

function timeline(payload, id, className) {
  const blocks = blocksOf(payload)
  if (!blocks.length) return ''
  const kinds = [['study', 'Study'], ['break', 'Break'], ['away', 'Away']].filter(([kind]) => blocks.some((block) => block.kind === kind))
  return `<section class="${className}" data-st-reveal>
    <div class="stv-label">Timeline</div>
    ${dayStrip(id, { blocks, now: payload.now, label: 'The day on one timeline' })}
    <div class="day-key" aria-hidden="true">${kinds.map(([kind, text]) => `<span><i data-kind="${kind}"></i>${text}</span>`).join('')}</div>
  </section>`
}

function reportMix(payload) {
  const totals = {}
  for (const entry of payload.day || []) {
    if (entry.type === 'break') continue
    const to = entry.to < entry.from ? entry.to + 1440 : entry.to
    totals[entry.subject] = (totals[entry.subject] || 0) + (to - entry.from)
  }
  const top = topSubjects(payload, totals)
  const slices = top.series.map((item) => ({ key: item.key, label: item.label, color: item.color, minutes: 0 }))
  for (const [id, minutes] of Object.entries(totals)) {
    const slice = slices.find((item) => item.key === top.bucket(id))
    if (slice) slice.minutes += minutes
  }
  return donut('st-report-mix', { slices: slices.filter((slice) => slice.minutes > 0), label: 'Study time by subject' })
}

// Painting --------------------------------------------------------------------------------------

function build(name, payload) {
  if (name === 'dash') return payload.view === 'dash' ? dashboard(payload) : ''
  if (name === 'timeline') return payload.view === 'track' ? timeline(payload, 'st-track-day', 'stv-day') : ''
  if (name === 'report-timeline') return payload.view === 'report' ? timeline(payload, 'st-report-day', 'stv-day stv-day-report') : ''
  if (name === 'report-mix') return payload.view === 'report' ? reportMix(payload) : ''
  return ''
}

const comparable = (html) => html.replace(/ data-viz-(?:on|pending)/g, '')

function paint(payload) {
  if (!payload) return
  last = payload
  const hosts = [...document.querySelectorAll('[data-st-viz]')]
  if (!hosts.length) return
  const next = hosts.map((host) => ({ host, html: build(host.dataset.stViz, payload) }))
  const changed = next.filter(({ host, html }) => {
    const before = painted.get(host)
    return before == null || comparable(before) !== comparable(html)
  })
  if (!changed.length) return
  hideChartTip()
  // Hydrating drops every chart it does not find rendered again, so all hosts are rendered
  // together; the runtime keeps the element of any chart whose markup did not change.
  const fresh = []
  for (const { host, html } of next) {
    if (!painted.has(host)) fresh.push(host)
    painted.set(host, html)
    host.innerHTML = html
    host.hidden = !html
  }
  const root = document.querySelector('[data-main]') || document.body
  hydrateCharts(root)
  afterPaint(fresh)
}

function onClick(event) {
  const cols = event.target.closest('[data-st-cols]')
  if (cols && last) {
    try { window.localStorage.setItem(COLS_KEY, cols.dataset.stCols) } catch (error) { /* optional */ }
    paint(last)
  }
}

installChartEvents(document)
installFx(document)
document.addEventListener('click', onClick)

/** After a re-render that did not change the data: fills any host the template has just recreated. */
function check() {
  if (!last) return
  for (const host of document.querySelectorAll('[data-st-viz]')) {
    if (!painted.has(host)) { paint(last); return }
  }
}

window.StudyViz = { paint, check, reduced: reduceMotion }
document.dispatchEvent(new CustomEvent('studyviz:ready'))
