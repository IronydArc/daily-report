// When you study: hour of the day × weekday over the last weeks, one hue, five steps (the same
// steps as the heatmap). Columns are hours, rows are weekdays; the cells run hour by hour, so the
// heatmap's arrow keys work here too (left and right by hour, up and down by day).
import { esc, formatMinutes, clock12 } from '../util.js'
import { defineChart, htmlChart } from './runtime.js'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const tip = (lines) => esc(lines.filter(Boolean).join('\n'))

/** spec: { minutes: [7 weekdays][24 hours], weeks, label } */
export function hourGrid(id, spec) {
  const max = Math.max(1, ...spec.minutes.flat())
  const level = (value) => (value <= 0 ? 0 : Math.min(4, Math.ceil((value / max) * 4)))
  let first = true
  const cells = []
  for (let hour = 0; hour < 24; hour += 1) {
    for (let day = 0; day < 7; day += 1) {
      const value = spec.minutes[day][hour] || 0
      const slot = `${DAYS[day]}, ${clock12(hour * 60, true)} – ${clock12(hour * 60 + 60, true)}`
      const lines = [slot, value ? `Studied\t${formatMinutes(value)}` : 'No study', value ? `Per week\t${formatMinutes(value / spec.weeks)}` : '']
      cells.push(`<span class="hours-cell heat-cell" data-level="${level(value)}" data-cell data-key="${day}-${hour}" tabindex="${first ? 0 : -1}" style="--wi:${hour};--di:${day}" data-tip="${tip(lines)}" aria-label="${esc(`${slot}: ${value ? formatMinutes(value) : 'no study'}`)}"></span>`)
      first = false
    }
  }
  const marks = [0, 6, 12, 18].map((hour) => `<span style="grid-column:${hour + 1}">${esc(clock12(hour * 60, true))}</span>`).join('')
  return `<div class="hours heat"${htmlChart(id, 'hours', { max })}>
    <div class="hours-body">
      <div class="hours-days" aria-hidden="true">${DAYS.map((day) => `<span>${day.slice(0, 3)}</span>`).join('')}</div>
      <div class="hours-grid" role="group" aria-label="${esc(spec.label || 'Study time by hour and weekday')}" data-roving>${cells.join('')}</div>
    </div>
    <div class="hours-marks" aria-hidden="true">${marks}</div>
  </div>`
}

defineChart('hours', {
  engine: 'html',
  enter(element) {
    element.classList.add('is-arriving')
    window.setTimeout(() => element.classList.remove('is-arriving'), 1400)
    element.removeAttribute('data-viz-pending')
  }
})
