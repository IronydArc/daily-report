// Subject mix: a donut of study time by subject, with the total in the middle and a legend with
// time and share. SVG coloured inline per subject; the arcs sweep in on first view. Hovering or
// focusing a slice or its legend row lifts that slice and dims the rest.
import { esc, formatMinutes } from '../util.js'
import { defineChart, htmlChart } from './runtime.js'

const tip = (lines) => esc(lines.filter(Boolean).join('\n'))
const R = 46
const GAP = 0.7

/** spec: { slices: [{ key, label, minutes, color }], caption, label } */
export function donut(id, spec) {
  const total = spec.slices.reduce((sum, slice) => sum + slice.minutes, 0)
  if (!total) return ''
  let start = 0
  const share = (minutes) => Math.round((minutes / total) * 100)
  const arcs = spec.slices.map((slice, index) => {
    const length = (slice.minutes / total) * 100
    const drawn = spec.slices.length > 1 ? Math.max(0.3, length - GAP) : 100
    const lines = [slice.label, `Time\t${formatMinutes(slice.minutes)}`, `Share\t${share(slice.minutes)}%`]
    const arc = `<circle class="donut-slice" data-key="${esc(slice.key)}" cx="60" cy="60" r="${R}" pathLength="100" stroke-dasharray="${drawn.toFixed(2)} 100" stroke-dashoffset="${(-start).toFixed(2)}" style="--slice:${esc(slice.color)};--i:${index}" data-tip="${tip(lines)}" data-tip-follow/>`
    start += length
    return arc
  }).join('')
  const summary = `${spec.label || 'Study time by subject'}: ${spec.slices.map((slice) => `${slice.label} ${formatMinutes(slice.minutes)}`).join(', ')}.`
  return `<div class="donut"${htmlChart(id, 'donut', { n: spec.slices.length })}>
    <figure class="donut-figure">
      <svg viewBox="0 0 120 120" role="img" aria-label="${esc(summary)}"><g transform="rotate(-90 60 60)"><circle class="donut-track" cx="60" cy="60" r="${R}"/>${arcs}</g></svg>
      <p class="donut-centre" aria-hidden="true"><span class="donut-total">${esc(formatMinutes(total))}</span>${spec.caption ? `<span class="donut-caption">${esc(spec.caption)}</span>` : ''}</p>
    </figure>
    <ul class="donut-legend">${spec.slices.map((slice) => `<li class="donut-item" tabindex="0" data-key="${esc(slice.key)}" style="--slice:${esc(slice.color)}" data-tip="${tip([slice.label, `Time\t${formatMinutes(slice.minutes)}`, `Share\t${share(slice.minutes)}%`])}" aria-label="${esc(`${slice.label}: ${formatMinutes(slice.minutes)}, ${share(slice.minutes)}%`)}">
      <i class="donut-key" aria-hidden="true"></i><span class="donut-name">${esc(slice.label)}</span><span class="donut-share">${share(slice.minutes)}%</span><span class="donut-value">${esc(formatMinutes(slice.minutes))}</span>
    </li>`).join('')}</ul>
  </div>`
}

/** Hover or focus on a slice or legend row: that slice stands out, the others dim. */
export function focusSlice(element, on) {
  const root = element.closest('.donut')
  if (!root) return
  const key = on ? element.dataset.key : null
  root.classList.toggle('has-focus', !!key)
  root.querySelectorAll('[data-key]').forEach((item) => item.classList.toggle('is-focus', !!key && item.dataset.key === key))
}

defineChart('donut', { engine: 'html' })
