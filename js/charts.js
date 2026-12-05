// Charts: the public API the tracker's visuals use (the same chart system as the other portals).
//
// Rules: one value axis per chart; thin bars with a 4px rounded data end; recessive solid
// gridlines; a legend for two or more series; a hover and focus tooltip on every mark; a table
// twin for the column chart; subjects keep their own colours, tags use the tag palette, and text
// always stays in the text inks.
//
// st-viz.js calls hideChartTip() before it repaints, hydrateCharts() after, and
// installChartEvents() once. The runtime behind them (js/viz/runtime.js) keeps charts alive
// across repaints.
import { esc } from './util.js'
import { chartSlot, chartEntry, chartInstance, hydrate, hideAll, handleKey, focusChart, blurChart, refresh, replay } from './viz/runtime.js'
import { staticColumns } from './viz/columns.js'
import { meterBars, meterRings, meterMode, setMeterMode, focusRing } from './viz/meters.js'
import { heatGrid } from './viz/heat.js'
import { fillTip } from './viz/tip.js'
import { focusSlice } from './viz/donut.js'

export { heatLevel } from './viz/heat.js'
export { meterMode } from './viz/meters.js'
export { dayStrip } from './viz/day.js'
export { hourGrid } from './viz/hours.js'
export { donut } from './viz/donut.js'

/**
 * The colour key under a chart. A series can bring its own colour (subjects); otherwise its key
 * picks the tag colour. With { chart: id } it is interactive: hovering or focusing an entry
 * emphasises that series and dims the rest; clicking hides or shows it (aria-pressed).
 */
export function legend(series, options) {
  const settings = options || {}
  const key = (item) => `data-track="${esc(item.key)}"${item.color ? ` style="--track:${esc(item.color)}"` : ''}`
  if (!settings.chart) return `<div class="legend chart-legend">${series.map((item) => `<span><i ${key(item)}></i>${esc(item.label)}</span>`).join('')}</div>`
  const entry = chartEntry(settings.chart)
  const hidden = new Set(entry && entry.state.hidden ? entry.state.hidden : [])
  return `<div class="legend chart-legend viz-legend" role="group" aria-label="${esc(settings.label || 'Show or hide series')}" data-viz-legend="${esc(settings.chart)}">${series.map((item) => `<button type="button" class="legend-item" data-legend-key="${esc(item.key)}" ${key(item)} aria-pressed="${!hidden.has(item.key)}"><i aria-hidden="true"></i>${esc(item.label)}</button>`).join('')}</div>`
}

/** The table behind a chart, in a closed <details>. The first column is the row heading. */
export function tableTwin(summary, head, rows, foot, options) {
  const textColumns = (options && options.text) || 1
  const kind = (index) => (index > 0 && index < textColumns ? ' class="cell-text"' : '')
  const line = (row) => row.map((cell, index) => index === 0 ? `<th scope="row">${esc(cell)}</th>` : `<td${kind(index)}>${esc(cell)}</td>`).join('')
  return `<details class="chart-table">
    <summary>${esc(summary)}</summary>
    <div class="table-wrap"><table class="table table-numbers">
      <thead><tr>${head.map((cell, index) => `<th scope="col"${kind(index)}>${esc(cell)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((row) => `<tr>${line(row)}</tr>`).join('')}</tbody>
      ${foot ? `<tfoot><tr>${line(foot)}</tr></tfoot>` : ''}
    </table></div>
  </details>`
}

/**
 * Stacked columns on one value axis, amounts in minutes (shown as hours).
 * columns: [{ label, title, values: { key: minutes }, current }]; series: [{ key, label, color }]
 * reference: { value, label } (a dashed line with a comet); id: a stable chart id.
 */
export function stackedColumns(options) {
  const series = options.series.map((item) => ({ key: item.key, label: item.label }))
  const colors = Object.fromEntries(options.series.filter((item) => item.color).map((item) => [item.key, item.color]))
  const reference = options.reference
  const spec = {
    columns: options.columns.map((column) => ({
      label: column.label,
      title: column.title,
      current: !!column.current,
      values: Object.fromEntries(series.map((item) => [item.key, Math.max(0, Number(column.values[item.key]) || 0)]))
    })),
    series,
    colors,
    reference: reference && reference.value ? { value: reference.value, label: reference.label } : null,
    unit: 'h',
    palette: 'tracks',
    stackReverse: false,
    total: true,
    label: options.label || ''
  }
  if (!options.id) return staticColumns(spec)
  const room = spec.reference ? ' + 1.25rem' : ' + 0.6rem'
  return chartSlot(options.id, 'columns', spec, {
    height: `calc(${options.height || '13rem'}${room})`,
    mobileHeight: `calc(${options.mobileHeight || '11rem'}${room})`,
    className: spec.reference ? 'viz-has-ref' : '',
    label: `${spec.label}. Use the arrow keys to read each column.`
  })
}

/** Logged against planned per row, on one shared scale. rows: [{ key, label, minutes, target }] */
export function meterList(rows, options) {
  return meterBars(rows, options)
}

/** The same rows as concentric rings. */
export { meterRings }

/** The Bars | Rings switch for a meters panel (the panel carries data-viz-panel). */
export function meterToggle(options) {
  const settings = options || {}
  const mode = meterMode()
  return `<div class="segments segments-compact viz-modes" role="group" aria-label="${esc(settings.label || 'Show as')}" data-viz-modes="${esc(settings.id || 'meters')}">
    ${[['bars', 'Bars'], ['rings', 'Rings']].map(([value, text]) => `<button type="button" class="segment${mode === value ? ' is-active' : ''}" data-viz-mode="${value}" aria-pressed="${mode === value}">${text}</button>`).join('')}
  </div>`
}

/** A weeks × weekdays calendar heatmap. weeks: [[cell × 7]] oldest first; options: { id, label, phoneWeeks } */
export function heatmap(weeks, options) {
  return heatGrid(weeks, options)
}

// Tooltip for HTML marks ([data-tip]) -----------------------------------------------------

let tipElement = null
let tipTarget = null

function showTip(target, point) {
  const text = target.getAttribute('data-tip')
  if (!text) return
  if (!tipElement) {
    tipElement = document.createElement('div')
    tipElement.className = 'chart-tip'
    tipElement.setAttribute('aria-hidden', 'true')
    document.body.append(tipElement)
  }
  if (tipTarget !== target) fillTip(tipElement, text, target)
  tipTarget = target
  tipElement.classList.add('is-visible')
  placeTip(target, point)
}

/** Above the mark (or the pointer, for marks that ask for it), kept inside the window. */
function placeTip(target, point) {
  const follow = point && target.hasAttribute('data-tip-follow')
  const box = follow ? { left: point.x, width: 0, top: point.y - 6, bottom: point.y + 22 } : target.getBoundingClientRect()
  const tipBox = tipElement.getBoundingClientRect()
  const left = Math.min(window.innerWidth - tipBox.width - 8, Math.max(8, box.left + box.width / 2 - tipBox.width / 2))
  const above = box.top - tipBox.height - 8
  tipElement.style.left = `${left}px`
  tipElement.style.top = `${above > 8 ? above : box.bottom + 8}px`
}

function hideTip(target) {
  if (!tipElement || (target && target !== tipTarget)) return
  tipElement.classList.remove('is-visible')
  tipTarget = null
}

/** Called before a re-render, which removes the element the tooltip points at. */
export function hideChartTip() {
  hideTip()
  hideAll({ beforeRender: true })
}

/** Called after every render with the new page content: mounts, moves and disposes charts. */
export function hydrateCharts(main) {
  hydrate(main)
}

// Interactions ---------------------------------------------------------------------------------

function emphasise(item, on) {
  const legendElement = item.closest('[data-viz-legend]')
  if (!legendElement) return
  legendElement.classList.toggle('has-focus', on)
  legendElement.querySelectorAll('.legend-item').forEach((other) => other.classList.toggle('is-focus', on && other === item))
  const chart = chartInstance(legendElement.dataset.vizLegend)
  if (!chart) return
  const seriesId = `s-${item.dataset.legendKey}`
  if (on && item.getAttribute('aria-pressed') !== 'false') chart.dispatchAction({ type: 'highlight', seriesId })
  else chart.dispatchAction({ type: 'downplay', seriesId })
}

/** Legend click: hide or show a series. At least one series always stays visible. */
function toggleSeries(item) {
  const legendElement = item.closest('[data-viz-legend]')
  const entry = legendElement && chartEntry(legendElement.dataset.vizLegend)
  if (!entry) return
  const key = item.dataset.legendKey
  const hidden = new Set(entry.state.hidden || [])
  if (hidden.has(key)) hidden.delete(key)
  else if (legendElement.querySelectorAll('.legend-item[aria-pressed="true"]').length > 1) hidden.add(key)
  else return
  entry.state.hidden = [...hidden]
  item.setAttribute('aria-pressed', String(!hidden.has(key)))
  refresh(entry.id)
  emphasise(item, item.matches(':hover, :focus-visible'))
}

/** Bars | Rings: show the chosen view, remember it, and play its entrance. */
function switchView(button) {
  const group = button.closest('[data-viz-modes]')
  const panel = button.closest('[data-viz-panel]')
  const mode = button.dataset.vizMode
  if (!group || !panel || button.classList.contains('is-active')) return
  group.querySelectorAll('[data-viz-mode]').forEach((item) => {
    item.classList.toggle('is-active', item === button)
    item.setAttribute('aria-pressed', String(item === button))
  })
  setMeterMode(mode)
  hideTip()
  let shown = null
  panel.querySelectorAll('[data-viz-view]').forEach((view) => {
    view.hidden = view.dataset.vizView !== mode
    if (!view.hidden) shown = view
  })
  if (shown) replay(shown.dataset.viz)
}

/** Heatmap days: left and right move by week, up and down by day. */
function moveInGrid(event) {
  const cell = event.target.closest('[data-cell]')
  const grid = cell && cell.closest('[data-roving]')
  const moves = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }
  if (!grid || !(event.key in moves)) return
  event.preventDefault()
  const all = [...grid.children]
  const next = all[all.indexOf(cell) + moves[event.key]]
  if (next && next.hasAttribute('data-cell') && next.offsetParent) {
    cell.tabIndex = -1
    next.tabIndex = 0
    next.focus()
  }
}

const ringPart = (target) => target.closest && target.closest('.viz-ring, .rings-item')
const slicePart = (target) => target.closest && target.closest('.donut [data-key]')

/** One delegated listener set for every chart on the page. */
export function installChartEvents(root) {
  root.addEventListener('pointerover', (event) => {
    const target = event.target.closest('[data-tip]')
    if (target) showTip(target, { x: event.clientX, y: event.clientY })
    const legendItem = event.target.closest('.legend-item')
    if (legendItem && !legendItem.contains(event.relatedTarget)) emphasise(legendItem, true)
    const ring = ringPart(event.target)
    if (ring) focusRing(ring, true)
    const slice = slicePart(event.target)
    if (slice) focusSlice(slice, true)
  })
  root.addEventListener('pointermove', (event) => {
    if (tipTarget && tipTarget.hasAttribute('data-tip-follow') && tipTarget.contains(event.target)) placeTip(tipTarget, { x: event.clientX, y: event.clientY })
  }, { passive: true })
  root.addEventListener('pointerout', (event) => {
    const target = event.target.closest('[data-tip]')
    if (target && !target.contains(event.relatedTarget)) hideTip(target)
    const legendItem = event.target.closest('.legend-item')
    if (legendItem && !legendItem.contains(event.relatedTarget) && !legendItem.matches(':focus-visible')) emphasise(legendItem, false)
    const ring = ringPart(event.target)
    if (ring && !(event.relatedTarget && ringPart(event.relatedTarget))) focusRing(ring, false)
    const slice = slicePart(event.target)
    if (slice && !(event.relatedTarget && slicePart(event.relatedTarget))) focusSlice(slice, false)
  })
  root.addEventListener('focusin', (event) => {
    const target = event.target.closest('[data-tip]')
    if (target) showTip(target)
    if (event.target.matches('.legend-item')) emphasise(event.target, true)
    if (event.target.matches('.rings-item')) focusRing(event.target, true)
    if (event.target.matches('.donut-item')) focusSlice(event.target, true)
    if (event.target.matches('.viz-host[data-viz]')) focusChart(event.target)
  })
  root.addEventListener('focusout', (event) => {
    const target = event.target.closest('[data-tip]')
    if (target) hideTip(target)
    if (event.target.matches('.legend-item')) emphasise(event.target, false)
    if (event.target.matches('.rings-item')) focusRing(event.target, false)
    if (event.target.matches('.donut-item')) focusSlice(event.target, false)
    if (event.target.matches('.viz-host[data-viz]')) blurChart(event.target)
  })
  root.addEventListener('click', (event) => {
    const legendItem = event.target.closest('.legend-item')
    if (legendItem) toggleSeries(legendItem)
    const mode = event.target.closest('[data-viz-mode]')
    if (mode) switchView(mode)
  })
  // The tracker scrolls its main column, not the window: listen to every scroll.
  document.addEventListener('scroll', () => hideTip(), { passive: true, capture: true })
  root.addEventListener('keydown', (event) => {
    if (handleKey(event)) return
    if (event.key === 'Escape') hideTip()
    moveInGrid(event)
  })
}
