// "This week against plan" in two views: bars (the meter list) and concentric activity rings,
// one ring per track. Both are plain HTML/SVG coloured by CSS, so theme switches need no code;
// the runtime plays their entrance on first view and animates later value changes.
import { esc, formatMinutes, toHours } from '../util.js'
import { defineChart, htmlChart } from './runtime.js'

const MODE_KEY = 'st-viz-meters'
const SIZE = 220
const CENTRE = SIZE / 2
const CUBIC_OUT = [0.33, 1, 0.68, 1]
const CUBIC_IN_OUT = 'cubic-bezier(0.65, 0, 0.35, 1)'

/** The stored view for the plan panel: 'bars' (default) or 'rings'. */
export function meterMode() {
  try {
    return window.localStorage.getItem(MODE_KEY) === 'rings' ? 'rings' : 'bars'
  } catch (error) {
    return 'bars'
  }
}

export function setMeterMode(mode) {
  try { window.localStorage.setItem(MODE_KEY, mode === 'rings' ? 'rings' : 'bars') } catch (error) { /* optional */ }
}

const tip = (lines) => esc(lines.filter(Boolean).join('\n'))

function lines(row) {
  return [
    row.label,
    `Logged\t${formatMinutes(row.minutes)}`,
    row.target ? `Planned\t${formatMinutes(row.target)}` : 'Nothing planned',
    row.target ? `Of plan\t${Math.round((row.minutes / row.target) * 100)}%` : ''
  ]
}

function spoken(row) {
  return [row.label, `${formatMinutes(row.minutes)} logged`, row.target ? `${formatMinutes(row.target)} planned` : 'Nothing planned'].join(', ')
}

function valueText(row) {
  return `${toHours(row.minutes)}<span> / ${toHours(row.target || 0)} h</span>`
}

const HOURS = { lines, spoken, value: valueText }
const formatOf = (settings) => ({ ...HOURS, ...(settings.format || {}) })

// Bars ---------------------------------------------------------------------------------

/**
 * Actual against target per row, on one shared scale.
 * rows: [{ key, label, minutes, target (minutes) }]
 * options: { id, label, hidden }; with an id the fills spring in on first view.
 */
export function meterBars(rows, options) {
  const settings = options || {}
  const fmt = formatOf(settings)
  const max = Math.max(1, ...rows.map((row) => Math.max(row.minutes, row.target || 0)))
  const pct = (value) => Math.round((value / max) * 1000) / 10
  const spec = { rows: rows.map((row) => ({ key: row.key, pct: pct(row.minutes) })) }
  const attributes = settings.id ? `${htmlChart(settings.id, 'meters', spec)} data-viz-view="bars"` : ''
  return `<ul class="meters" aria-label="${esc(settings.label || 'Progress against plan')}"${attributes}${settings.hidden ? ' hidden' : ''}>${rows.map((row) => {
    const over = !settings.format && row.target > 0 && row.minutes > row.target * 1.25
    return `<li class="meter" tabindex="0" data-key="${esc(row.key)}" data-track="${esc(row.key)}" data-tip="${tip(fmt.lines(row))}" aria-label="${esc(fmt.spoken(row))}">
      <span class="meter-label"><i class="swatch" data-track="${esc(row.key)}"></i>${esc(row.label)}</span>
      <span class="meter-value">${fmt.value(row)}${over ? '<span class="meter-flag">above plan</span>' : ''}</span>
      <span class="meter-bar" aria-hidden="true">
        <span class="meter-fill" data-track="${esc(row.key)}" style="--w:${pct(row.minutes)}%"${row.minutes > 0 ? '' : ' data-empty'}></span>
        ${row.target ? `<span class="meter-target" style="--pos:${pct(row.target)}%"></span>` : ''}
      </span>
    </li>`
  }).join('')}</ul>`
}

defineChart('meters', {
  engine: 'html',
  snapshot: (spec) => Object.fromEntries(spec.rows.map((row) => [row.key, row.pct])),
  enter(element, spec, ctx) {
    const fills = [...element.querySelectorAll('.meter-fill')]
    fills.forEach((fill) => { fill.style.width = '0%' })
    element.removeAttribute('data-viz-pending')
    void ctx.loadMotion().then((motion) => {
      fills.forEach((fill, index) => {
        const target = fill.style.getPropertyValue('--w')
        if (!motion) {
          fill.style.width = ''
          return
        }
        // A soft spring; a full bar must not overshoot its track.
        motion.animate(fill, { width: ['0%', target] }, { type: 'spring', visualDuration: 0.7, bounce: parseFloat(target) > 96 ? 0 : 0.2, delay: 0.12 + index * (ctx.motion.stagger / 1000) })
      })
    })
  },
  update(element, before, spec) {
    for (const row of spec.rows) {
      const from = before[row.key]
      if (from == null || Math.abs(from - row.pct) < 0.1 || element.hidden) continue
      const fill = element.querySelector(`.meter-fill[data-track="${CSS.escape(row.key)}"]`)
      if (fill) fill.animate([{ width: `${from}%` }, { width: `${row.pct}%` }], { duration: 550, easing: CUBIC_IN_OUT })
    }
  }
})

// Rings ----------------------------------------------------------------------------------

/** How far round a ring goes: 1 is the plan; past 1 it laps again (drawn up to twice round). */
function ringValue(row) {
  if (row.target > 0) return Math.min(2, row.minutes / row.target)
  return row.minutes > 0 ? 1 : 0
}

function geometry(count) {
  const stroke = count > 6 ? Math.max(5, Math.floor(66 / count) - 3) : 8
  const pitch = stroke + 3
  return { stroke, pitch, outer: CENTRE - stroke / 2 - 4 }
}

function ringShape(row, index, shape, fmt) {
  const radius = shape.outer - index * shape.pitch
  const value = ringValue(row)
  const first = Math.min(1, value) * 100
  const second = Math.max(0, value - 1) * 100
  const circle = (className, extra) => `<circle class="${className}" cx="${CENTRE}" cy="${CENTRE}" r="${radius}" stroke-width="${shape.stroke}"${extra || ''}/>`
  return `<g class="viz-ring" data-ring="${esc(row.key)}" data-track="${esc(row.key)}" data-tip="${tip(fmt.lines(row))}" data-tip-follow>
    ${circle('viz-ring-track')}
    ${value > 0 ? circle('viz-ring-arc', ` pathLength="100" stroke-dasharray="${first.toFixed(2)} 100"`) : ''}
    ${second > 0 ? circle('viz-ring-arc viz-ring-lap', ` pathLength="100" stroke-dasharray="${second.toFixed(2)} 100"`) : ''}
    ${value > 0 ? `<g class="viz-ring-tip" style="transform:rotate(${(value * 360).toFixed(1)}deg)"><circle cx="${CENTRE + radius}" cy="${CENTRE}" r="${(shape.stroke * 0.26).toFixed(2)}"/></g>` : ''}
    <circle class="viz-ring-hit" cx="${CENTRE}" cy="${CENTRE}" r="${radius}" stroke-width="${shape.pitch}"/>
  </g>`
}

/**
 * Concentric activity rings, one per row (outermost first), with the total in the middle and
 * a compact legend with values beside it. options: { id, label, planned (minutes), hidden }
 */
export function meterRings(rows, options) {
  const settings = options || {}
  const fmt = formatOf(settings)
  const shape = geometry(rows.length)
  const total = rows.reduce((sum, row) => sum + row.minutes, 0)
  const planned = settings.planned != null ? settings.planned : rows.reduce((sum, row) => sum + (row.target || 0), 0)
  const spec = { rows: rows.map((row) => ({ key: row.key, value: Math.round(ringValue(row) * 1000) / 1000 })) }
  const attributes = settings.id ? `${htmlChart(settings.id, 'rings', spec)} data-viz-view="rings"` : ''
  const summary = fmt.summary ? fmt.summary(rows, settings) : `${settings.label || 'Progress against plan'}: ${formatMinutes(total)} of ${formatMinutes(planned)}. ${rows.map((row) => `${row.label} ${toHours(row.minutes)} of ${toHours(row.target || 0)} h`).join(', ')}.`
  const centre = fmt.centre ? fmt.centre(rows, settings) : { total: `${toHours(total)} h`, of: `of ${toHours(planned)} h` }
  return `<div class="rings"${attributes}${settings.hidden ? ' hidden' : ''}>
    <div class="rings-figure">
      <svg class="rings-svg" viewBox="0 0 ${SIZE} ${SIZE}" role="img" aria-label="${esc(summary)}">
        <g transform="rotate(-90 ${CENTRE} ${CENTRE})">${rows.map((row, index) => ringShape(row, index, shape, fmt)).join('')}</g>
      </svg>
      <p class="rings-centre" aria-hidden="true"><span class="rings-total">${esc(centre.total)}</span><span class="rings-of">${esc(centre.of)}</span></p>
    </div>
    <ul class="rings-legend">${rows.map((row) => `<li class="rings-item" tabindex="0" data-key="${esc(row.key)}" data-ring-key="${esc(row.key)}" data-track="${esc(row.key)}" data-tip="${tip(fmt.lines(row))}" aria-label="${esc(fmt.spoken(row))}">
      <i class="swatch" data-track="${esc(row.key)}"></i><span class="rings-name">${esc(row.label)}</span><span class="rings-value">${fmt.value(row)}</span>
    </li>`).join('')}</ul>
  </div>`
}

/** Draws one ring at a given value (0 to 2 laps): both arcs and the tip. */
function setRing(ring, value) {
  const arcs = ring.querySelectorAll('.viz-ring-arc')
  const tipGroup = ring.querySelector('.viz-ring-tip')
  if (arcs[0]) arcs[0].setAttribute('stroke-dasharray', `${(Math.min(1, value) * 100).toFixed(2)} 100`)
  if (arcs[1]) arcs[1].setAttribute('stroke-dasharray', `${(Math.max(0, value - 1) * 100).toFixed(2)} 100`)
  if (tipGroup) tipGroup.style.transform = `rotate(${(value * 360).toFixed(1)}deg)`
}

function sweep(motion, ring, from, to, options) {
  if (!motion) {
    setRing(ring, to)
    return
  }
  setRing(ring, from)
  motion.animate(from, to, { ...options, onUpdate: (value) => setRing(ring, value) })
}

defineChart('rings', {
  engine: 'html',
  snapshot: (spec) => Object.fromEntries(spec.rows.map((row) => [row.key, row.value])),
  enter(element, spec, ctx) {
    const rings = [...element.querySelectorAll('.viz-ring')]
    rings.forEach((ring) => setRing(ring, 0))
    element.removeAttribute('data-viz-pending')
    void ctx.loadMotion().then((motion) => {
      spec.rows.forEach((row, index) => {
        const ring = rings[index]
        if (!ring || !row.value) return
        sweep(motion, ring, 0, row.value, { duration: (ctx.motion.enter + 300 * Math.max(0, row.value - 1)) / 1000, ease: CUBIC_OUT, delay: 0.1 + index * (ctx.motion.stagger / 1000) })
      })
    })
  },
  update(element, before, spec, ctx) {
    if (element.hidden) return
    void ctx.loadMotion().then((motion) => {
      spec.rows.forEach((row) => {
        const from = before[row.key]
        const ring = element.querySelector(`.viz-ring[data-ring="${CSS.escape(row.key)}"]`)
        if (from == null || !ring || Math.abs(from - row.value) < 0.002) return
        sweep(motion, ring, from, row.value, { duration: ctx.motion.update / 1000, ease: [0.65, 0, 0.35, 1] })
      })
    })
  }
})

/** Hover or focus on a ring or its legend row: emphasise that ring, dim the others. */
export function focusRing(element, on) {
  const rings = element.closest('.rings')
  if (!rings) return
  const key = element.dataset.ringKey || element.dataset.ring
  rings.classList.toggle('has-focus', on)
  rings.querySelectorAll('.viz-ring, .rings-item').forEach((item) => {
    item.classList.toggle('is-focus', on && (item.dataset.ring || item.dataset.ringKey) === key)
  })
}
