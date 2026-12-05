// The day timeline: every entry of one day on a single time strip, from the first entry's hour to
// the last one's. Study blocks are full height in their subject's colour, breaks are shorter in
// the break colour, away time is hatched. A running timer grows live, and today shows a now line.
// Plain HTML and CSS (viz.css), so it prints as crisply as the rest of the report sheet.
import { esc, formatMinutes, clock12 } from '../util.js'
import { defineChart, htmlChart } from './runtime.js'

const tip = (lines) => esc(lines.filter(Boolean).join('\n'))

/** A whole-hour window around the blocks, at least six hours wide. */
export function dayWindow(blocks, now) {
  if (!blocks.length) return null
  let start = Math.min(...blocks.map((block) => block.from))
  let end = Math.max(...blocks.map((block) => block.to), now == null ? 0 : now)
  start = Math.floor(start / 60) * 60
  end = Math.ceil(end / 60) * 60
  if (end - start < 360) {
    const pad = (360 - (end - start)) / 2
    start = Math.max(0, Math.floor((start - pad) / 60) * 60)
    end = start + 360
  }
  return { start, end }
}

function tickStep(span) {
  if (span <= 480) return 60
  if (span <= 960) return 120
  return 180
}

/**
 * spec: { blocks: [{ kind: 'study' | 'break' | 'away', from, to, label, color, live }], now, label }
 * Minutes after midnight; an entry past midnight has to > 1440.
 */
export function dayStrip(id, spec) {
  const range = dayWindow(spec.blocks, spec.now)
  if (!range) return ''
  const span = range.end - range.start
  const at = (minute) => (((minute - range.start) / span) * 100).toFixed(3)
  const step = tickStep(span)
  const ticks = []
  for (let minute = range.start; minute <= range.end; minute += step) ticks.push(minute)
  const blocks = spec.blocks.map((block, index) => {
    const width = Math.max(0.4, ((block.to - block.from) / span) * 100)
    const lines = [block.label, `${clock12(block.from)} – ${clock12(block.to)}`, `Time\t${formatMinutes(block.to - block.from)}`, block.live ? 'Running now' : '']
    const spoken = `${block.label}, ${clock12(block.from)} to ${clock12(block.to)}, ${formatMinutes(block.to - block.from)}${block.live ? ', running now' : ''}`
    return `<span class="day-block" data-kind="${esc(block.kind)}"${block.live ? ' data-live' : ''} tabindex="0" style="left:${at(block.from)}%;width:${width.toFixed(3)}%;--block:${esc(block.color)};--i:${index}" data-tip="${tip(lines)}" aria-label="${esc(spoken)}"></span>`
  }).join('')
  const nowLine = spec.now != null && spec.now >= range.start && spec.now <= range.end
    ? `<span class="day-now" style="left:${at(spec.now)}%" aria-hidden="true"></span>` : ''
  return `<div class="day"${htmlChart(id, 'day', { n: spec.blocks.length })} role="group" aria-label="${esc(spec.label || 'The day on one timeline')}">
    <div class="day-track">${blocks}${nowLine}</div>
    <div class="day-axis" aria-hidden="true">${ticks.map((minute, index) => `<span style="left:${at(minute)}%"${index % 2 ? ' data-minor' : ''}>${esc(clock12(minute, true))}</span>`).join('')}</div>
  </div>`
}

defineChart('day', { engine: 'html' })
