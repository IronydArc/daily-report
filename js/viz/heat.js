// The study heatmap: a weeks × weekdays grid with five fixed steps (phones can show only the
// latest weeks), with a
// diagonal fade-in on first view, a calm ripple on the three best days and, in dark mode, a
// soft glow on the hottest cells. Plain HTML and CSS (styles.css, "Charts and visualisations"):
// the runtime marks the grid on screen, so the ripples only run while it can be seen.
import { esc, formatMinutes } from '../util.js'
import { defineChart, htmlChart } from './runtime.js'

// The cells' diagonal fade-in ends by then (styles.css: viz-cell-in plus the longest delay).
const ARRIVAL = 1100
const BEST_NOTES = ['Best day of these weeks', 'Second-best day', 'Third-best day']

/** Fixed, readable steps: none, under 30 min, under 1.5 h, under 3 h, 3 h or more. */
export function heatLevel(minutes) {
  if (!minutes) return 0
  if (minutes < 30) return 1
  if (minutes < 90) return 2
  if (minutes < 180) return 3
  return 4
}

const scoreOf = (cell) => (cell.score != null ? cell.score : cell.minutes || 0)
const levelOf = (cell) => (cell.level != null ? cell.level : heatLevel(cell.minutes))

const tip = (lines) => esc(lines.filter(Boolean).join('\n'))

/** The three days with the most study; a tie goes to the more recent day. */
function bestDays(cells) {
  return cells
    .filter((cell) => !cell.future && scoreOf(cell) > 0)
    .sort((a, b) => scoreOf(b) - scoreOf(a) || (a.key < b.key ? 1 : -1))
    .slice(0, 3)
    .map((cell) => cell.key)
}

function cellHtml(cell, position, focusable, rank, early) {
  const place = `--wi:${position.week};--di:${position.day}`
  const hide = early ? ' data-early' : ''
  if (cell.future) return `<span class="heat-cell" data-level="future"${hide} style="${place}" aria-hidden="true"></span>`
  const note = rank ? BEST_NOTES[rank - 1] : ''
  const lines = cell.lines ? [cell.label, ...cell.lines, note] : [cell.label, cell.minutes ? `${formatMinutes(cell.minutes)} studied` : 'No study logged', ...(cell.extra || []), note]
  const spoken = cell.spoken ? `${cell.label}: ${cell.spoken}${note ? `. ${note}` : ''}` : `${cell.label}: ${cell.minutes ? formatMinutes(cell.minutes) : 'no study'}${note ? `. ${note}` : ''}`
  return `<span class="heat-cell" data-level="${levelOf(cell)}"${hide} data-cell data-key="${esc(cell.key)}" style="${place}${rank ? `;--rank:${rank - 1}` : ''}"${rank ? ` data-best="${rank}"` : ''} tabindex="${focusable ? 0 : -1}" data-tip="${tip(lines)}" aria-label="${esc(spoken)}"></span>`
}

/**
 * A weeks × weekdays calendar heatmap (one hue, light to dark).
 * weeks: [[{ key, minutes, future, label, extra }] × 7] oldest first
 * options: { id, label, phoneWeeks }; phoneWeeks shows only the latest weeks on phones. With an id the grid fades in on first view and the best days ripple.
 */
export function heatGrid(weeks, options) {
  const settings = options || {}
  const cells = weeks.flatMap((week) => week)
  const early = settings.phoneWeeks && settings.phoneWeeks < weeks.length ? weeks.length - settings.phoneWeeks : 0
  const firstFocusable = weeks.slice(early).flat().find((cell) => !cell.future)
  const best = bestDays(cells)
  const attributes = settings.id ? htmlChart(settings.id, 'heat', { best }) : ''
  return `<div class="heat"${attributes}>
    <div class="heat-body">
      <div class="heat-days" aria-hidden="true"><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span><span>Sun</span></div>
      <div class="heat-grid" style="--weeks:${weeks.length}${early ? `;--weeks-sm:${weeks.length - early}` : ''}" role="group" aria-label="${esc(settings.label || 'Study time per day')}" data-roving>
        ${weeks.map((week, weekIndex) => week.map((cell, dayIndex) => cellHtml(cell, { week: weekIndex, day: dayIndex }, cell === firstFocusable, best.indexOf(cell.key) + 1, weekIndex < early)).join('')).join('')}
      </div>
    </div>
    <div class="heat-legend" aria-hidden="true"><span>Less</span>${[0, 1, 2, 3, 4].map((level) => `<i data-level="${level}"></i>`).join('')}<span>More</span></div>
  </div>`
}

defineChart('heat', {
  engine: 'html',
  enter(element) {
    // The CSS animation runs while the class is on; taking it off afterwards keeps later
    // re-renders and hover outlines free of it.
    element.classList.add('is-arriving')
    element.removeAttribute('data-viz-pending')
    window.setTimeout(() => element.classList.remove('is-arriving'), ARRIVAL)
  }
})
