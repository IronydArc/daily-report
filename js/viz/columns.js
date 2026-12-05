// Stacked columns on one value axis (Time by track, review history, outreach), drawn by ECharts:
// thin columns, a 4px rounded top on the top segment, 2px gaps between segments, hairline
// gridlines, and an optional dashed reference line (plan or ceiling) with a small comet gliding
// along it. Light mode keeps soft gradients; dark mode adds luminous fills and glow on emphasis.
// The static HTML version below is the fallback when ECharts cannot load.
import { esc, formatMinutes } from '../util.js'
import { mix, alpha, fillGradient, glow } from '../theme.js'
import { defineChart } from './runtime.js'
import { tipHtml, tooltipOption } from './tip.js'

const MAX_WIDTH = 24
const GAP = 2
// Round head on top, long tapering tail below: ECharts turns a symbol's top towards its motion.
// The path is 10 × 60; COMET_SIZE keeps that ratio, so the head stays a round 6px dot.
const COMET = 'path://M5 0C7.76 0 10 2.24 10 5C10 6.2 9.6 7.3 8.9 8.2L5.6 59.2C5.4 60.3 4.6 60.3 4.4 59.2L1.1 8.2C0.4 7.3 0 6.2 0 5C0 2.24 2.24 0 5 0Z'
const COMET_SIZE = [6, 36]
const OUTREACH = {
  messages: (colours) => mix(colours.break, colours.surface, 0.45),
  conversations: (colours) => colours.break,
  proposals: (colours) => colours.study
}

/** A round axis maximum and its tick step (at most four steps). */
export function niceScale(top) {
  const steps = [1, 2, 5, 10, 20, 25, 50, 100]
  const value = Math.max(1, top)
  const step = steps.find((item) => value / item <= 4) || 100
  return { max: Math.ceil(value / step) * step, step }
}

const inHours = (spec) => spec.unit === 'h'
const amountOf = (column, key) => Math.max(0, Number(column.values[key]) || 0)
const toAxis = (spec, value) => (inHours(spec) ? value / 60 : value)

export function formatValue(spec, value) {
  return inHours(spec) ? formatMinutes(value) : String(Math.round(value))
}

function tickLabel(spec, value) {
  if (!value) return '0'
  return inHours(spec) ? `${value} h` : String(value)
}

/** Series colour: a colour of its own (subjects), plan tags by key, grey for the rest. */
export function seriesColor(spec, key, colours) {
  const own = spec.colors && spec.colors[key]
  if (own && own[0] === '#') return colours.dark ? mix(own, '#ffffff', 0.2) : own
  if (spec.palette === 'outreach') return OUTREACH[key] ? OUTREACH[key](colours) : colours.untagged
  return colours.tracks[key] || colours.untagged
}

/** The attribute styles.css colours a swatch by (tracks use data-track, others data-series). */
export function swatchAttr(spec, key) {
  return spec.palette === 'outreach' ? `data-series="${esc(key)}"` : `data-track="${esc(key)}"`
}

/** Stacks bottom to top; hidden series take no space. The top visible segment gets the round end. */
function layout(spec, hidden) {
  const order = spec.stackReverse ? [...spec.series].reverse() : spec.series
  const shown = spec.series.filter((item) => !hidden.has(item.key))
  const totals = spec.columns.map((column) => shown.reduce((sum, item) => sum + amountOf(column, item.key), 0))
  const stacks = spec.columns.map((column) => {
    let base = 0
    let top = null
    const parts = {}
    for (const item of order) {
      const amount = hidden.has(item.key) ? 0 : amountOf(column, item.key)
      const size = toAxis(spec, amount)
      parts[item.key] = { lo: base, hi: base + size, amount }
      base += size
      if (amount > 0) top = item.key
    }
    return { parts, top, height: base }
  })
  const reference = spec.reference && spec.reference.value ? toAxis(spec, spec.reference.value) : 0
  const scale = niceScale(Math.max(toAxis(spec, Math.max(0, ...totals)), reference))
  return { totals, stacks, scale, reference, shown }
}

function gutter(ctx) {
  return ctx.rem(ctx.width < 520 ? 2.1 : 2.4)
}

let measurer = null

/** A label's width in pixels, measured in the chart's own font (the current one is bold). */
function labelWidth(column, ctx) {
  if (!measurer) measurer = document.createElement('canvas').getContext('2d')
  measurer.font = `${column.current ? 600 : 400} ${ctx.rem(0.6875)}px ${ctx.palette.fonts.sans}`
  return measurer.measureText(column.label).width
}

const band = (spec, ctx) => (ctx.width - gutter(ctx)) / Math.max(1, spec.columns.length)

/** Charts whose labels would touch label every other column, always keeping the latest. */
function isNarrow(spec, ctx) {
  const widest = Math.max(0, ...spec.columns.map((column) => labelWidth(column, ctx)))
  return widest + ctx.rem(0.6) > band(spec, ctx)
}

/** Room on the right for the last label, centred under the last column (the canvas clips). */
function rightRoom(spec, ctx) {
  const last = spec.columns[spec.columns.length - 1]
  if (!last) return 1
  return Math.max(1, Math.ceil(labelWidth(last, ctx) / 2 - band(spec, ctx) / 2) + 2)
}

function columnTip(spec, index, ctx) {
  const column = spec.columns[index]
  if (!column) return ''
  const hidden = new Set(ctx.state.hidden || [])
  const shown = spec.series.filter((item) => !hidden.has(item.key))
  const rows = shown.map((item) => {
    const amount = amountOf(column, item.key)
    return { label: item.label, value: formatValue(spec, amount), color: seriesColor(spec, item.key, ctx.palette), muted: !amount }
  })
  const total = shown.reduce((sum, item) => sum + amountOf(column, item.key), 0)
  return tipHtml(column.title, rows, spec.total === false ? null : { label: 'Total', value: formatValue(spec, total) })
}

function describe(spec, index) {
  const column = spec.columns[index]
  if (!column) return ''
  const parts = spec.series.filter((item) => amountOf(column, item.key) > 0).map((item) => `${item.label} ${formatValue(spec, amountOf(column, item.key))}`)
  // Without a total (plain counts of different things), the parts alone describe the column.
  if (spec.total === false) return `${column.title}: ${parts.length ? parts.join(', ') : 'nothing logged'}.`
  const total = spec.series.reduce((sum, item) => sum + amountOf(column, item.key), 0)
  return `${column.title}: ${formatValue(spec, total)} in total${parts.length ? `. ${parts.join(', ')}` : ''}.`
}

/** Where a column's tooltip points: its centre and the top of its stack, in chart pixels. */
function anchor(chart, plan, index) {
  const stack = plan.stacks[index]
  const point = chart.convertToPixel({ gridIndex: 0 }, [index, stack ? stack.height : 0])
  return point || [0, 0]
}

/** The hovered column: from the segment series' tooltip params, else the keyboard position. */
function hoveredIndex(params, entry) {
  const list = (Array.isArray(params) ? params : [params]).filter((item) => item && /^s-/.test(item.seriesId || ''))
  return list.length && list[0].dataIndex != null ? list[0].dataIndex : entry.keyIndex
}

function tipPosition(ctx, plan) {
  return (point, params, dom, rect, size) => {
    const chart = ctx.entry.chart
    const index = hoveredIndex(params, ctx.entry)
    const [width, height] = size.contentSize
    const [x, top] = chart && index != null ? anchor(chart, plan, index) : point
    const box = ctx.host.getBoundingClientRect()
    const left = Math.max(8 - box.left, Math.min(window.innerWidth - 8 - box.left - width, x - width / 2))
    const above = top - height - 10
    if (box.top + above >= 8) return [left, above]
    // No room above: sit beside the column instead.
    const side = x + 18 + width < window.innerWidth - box.left - 8 ? x + 18 : x - 18 - width
    return [side, Math.max(4, point[1] - height / 2)]
  }
}

function segmentSeries(spec, item, plan, ctx) {
  const colours = ctx.palette
  const color = seriesColor(spec, item.key, colours)
  const fill = fillGradient(color)
  const lifted = fillGradient(mix(color, '#ffffff', ctx.dark ? 0.16 : 0.12))
  const entering = ctx.entering
  return {
    type: 'custom',
    id: `s-${item.key}`,
    name: item.label,
    coordinateSystem: 'cartesian2d',
    xAxisIndex: 0,
    yAxisIndex: 0,
    encode: { x: 0, y: 1 },
    data: spec.columns.map((column, index) => [index, plan.stacks[index].parts[item.key].hi]),
    clip: false,
    z: 2,
    animationDuration: ctx.motion.enter,
    animationEasing: 'cubicOut',
    animationDelay: (index) => index * ctx.motion.stagger,
    animationDurationUpdate: ctx.motion.update,
    animationEasingUpdate: 'cubicInOut',
    animationDelayUpdate: 0,
    renderItem: (params, api) => {
      const index = params.dataIndex
      const stack = plan.stacks[index]
      const part = stack.parts[item.key]
      const [x, yHigh] = api.coord([index, part.hi])
      const [, yLow] = api.coord([index, part.lo])
      const [, base] = api.coord([index, 0])
      const width = Math.max(4, Math.min(MAX_WIDTH, api.size([1, 0])[0] * 0.64))
      const gap = part.lo > 0 ? GAP : 0
      const present = part.amount > 0
      const height = present ? Math.max(2, yLow - yHigh - gap) : 0
      return {
        type: 'rect',
        shape: { x: x - width / 2, y: yLow - gap - height, width, height, r: stack.top === item.key ? [4, 4, 0, 0] : 0 },
        style: { fill, opacity: present ? 1 : 0, transition: ['opacity'], enterFrom: entering ? undefined : { opacity: 0 } },
        originX: x,
        originY: base,
        enterFrom: entering ? { scaleY: 0 } : undefined,
        transition: ['shape'],
        silent: !present,
        focus: 'series',
        blurScope: 'coordinateSystem',
        emphasis: { style: { fill: lifted, ...glow(color, 0.9) } },
        blur: { style: { opacity: present ? 0.25 : 0 } }
      }
    }
  }
}

function referenceSeries(spec, plan, ctx) {
  const colours = ctx.palette
  const head = ctx.dark ? mix(colours.study, '#ffffff', 0.35) : colours.study
  const size = ctx.rem(0.6875)
  const phase = [...ctx.id].reduce((sum, character) => sum + character.charCodeAt(0), 0) % 1600
  return {
    type: 'lines',
    id: 'reference',
    coordinateSystem: 'cartesian2d',
    xAxisIndex: 1,
    yAxisIndex: 1,
    zlevel: 1,
    z: 3,
    silent: true,
    clip: true,
    polyline: false,
    // The path runs past both edges, so the comet glides in, crosses in about three seconds,
    // and rests off-chart for about two before the next pass.
    data: [{ coords: [[-0.3, plan.reference], [1.3, plan.reference]] }],
    lineStyle: { width: 0, opacity: 0 },
    effect: {
      show: ctx.effects,
      period: 5,
      delay: 1100 + phase,
      constantSpeed: 0,
      symbol: COMET,
      symbolSize: COMET_SIZE,
      color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: head }, { offset: 0.14, color: head }, { offset: 1, color: alpha(head, 0) }] },
      trailLength: 0,
      loop: true,
      roundTrip: false,
      shadowBlur: ctx.dark ? 12 : 0,
      shadowColor: ctx.dark ? alpha(head, 0.9) : 'transparent'
    },
    tooltip: { show: false },
    markLine: {
      silent: true,
      symbol: ['none', 'none'],
      precision: 2,
      animation: !ctx.reduced,
      animationDuration: ctx.motion.enter,
      animationEasing: 'cubicOut',
      animationDurationUpdate: ctx.motion.update,
      lineStyle: { type: [4, 3], color: colours.ink3, width: 1.5, opacity: 1 },
      label: {
        show: true,
        position: 'insideEndTop',
        formatter: spec.reference.label,
        color: colours.ink3,
        fontFamily: colours.fonts.sans,
        fontSize: size,
        lineHeight: Math.round(size * 1.4),
        backgroundColor: colours.surface,
        padding: [0, ctx.rem(0.3)],
        borderRadius: 4,
        distance: [0, ctx.rem(0.2)]
      },
      emphasis: { disabled: true },
      data: [{ yAxis: plan.reference }]
    }
  }
}

function option(spec, ctx) {
  const colours = ctx.palette
  const hidden = new Set(ctx.state.hidden || [])
  const plan = layout(spec, hidden)
  const font = colours.fonts.sans
  const size = ctx.rem(0.6875)
  // Must match the room stackedColumns() adds to the placeholder height.
  const box = { left: gutter(ctx), right: rightRoom(spec, ctx), top: ctx.rem(plan.reference ? 1.25 : 0.6), bottom: ctx.rem(1.6), outerBoundsMode: 'none', show: false }
  const count = spec.columns.length
  const narrow = isNarrow(spec, ctx)
  const current = spec.columns.findIndex((column) => column.current)
  const grids = [{ id: 'plot', ...box }]
  const xAxes = [{
    id: 'x',
    gridIndex: 0,
    type: 'category',
    data: spec.columns.map((column) => column.label),
    boundaryGap: true,
    axisLine: { show: true, lineStyle: { color: colours.line, width: 1 } },
    axisTick: { show: false },
    splitLine: { show: false },
    axisLabel: {
      show: true,
      color: colours.muted,
      fontFamily: font,
      fontSize: size,
      margin: ctx.rem(0.45),
      hideOverlap: false,
      interval: narrow ? (index) => (count - 1 - index) % 2 === 0 : 0,
      formatter: (value, index) => (index === current ? `{now|${value}}` : value),
      rich: { now: { fontFamily: font, fontSize: size, fontWeight: 600, color: colours.ink } }
    }
  }]
  const yAxes = [{
    id: 'y',
    gridIndex: 0,
    type: 'value',
    min: 0,
    max: plan.scale.max,
    interval: plan.scale.step,
    axisLine: { show: false },
    axisTick: { show: false },
    splitLine: { show: true, lineStyle: { color: colours.lineSoft, width: 1, type: 'solid' } },
    axisLabel: { show: true, color: colours.muted, fontFamily: font, fontSize: size, margin: ctx.rem(0.5), formatter: (value) => tickLabel(spec, value) }
  }]
  const series = spec.series.map((item) => segmentSeries(spec, item, plan, ctx))
  if (plan.reference) {
    // The comet's own grid reaches a little above and below the plot, so the comet is not cut
    // in half when the line sits at the top of the scale; its y range grows by the same
    // amount, so the line lands on exactly the same pixel as on the plot's axis.
    const pad = Math.min(box.top - 2, ctx.rem(0.75))
    const perPixel = plan.scale.max / Math.max(1, ctx.height - box.top - box.bottom)
    grids.push({ id: 'reference', ...box, top: box.top - pad, bottom: box.bottom - pad })
    const quiet = { show: false, axisPointer: { show: false, triggerTooltip: false } }
    xAxes.push({ id: 'reference-x', gridIndex: 1, type: 'value', min: 0, max: 1, ...quiet })
    yAxes.push({ id: 'reference-y', gridIndex: 1, type: 'value', min: -pad * perPixel, max: plan.scale.max + pad * perPixel, ...quiet })
    series.push(referenceSeries(spec, plan, ctx))
  }
  return {
    animation: !ctx.reduced,
    animationThreshold: 4000,
    stateAnimation: { duration: ctx.reduced ? 0 : 220, easing: 'cubicOut' },
    textStyle: { fontFamily: font },
    aria: { enabled: false },
    grid: grids,
    xAxis: xAxes,
    yAxis: yAxes,
    tooltip: tooltipOption(ctx, {
      axisPointer: { type: 'shadow', axis: 'x', snap: true, animation: !ctx.reduced, shadowStyle: { color: alpha(colours.ink, ctx.dark ? 0.07 : 0.05) } },
      formatter: (params) => columnTip(spec, hoveredIndex(params, ctx.entry), ctx),
      position: tipPosition(ctx, plan)
    }),
    series
  }
}

/** Keyboard: left and right step through the columns and show each one's tooltip. */
const keys = {
  count: (spec) => spec.columns.length,
  initial: (spec) => {
    const current = spec.columns.findIndex((column) => column.current)
    return current > -1 ? current : spec.columns.length - 1
  },
  show: (chart, index, spec, ctx) => {
    const plan = layout(spec, new Set(ctx.state.hidden || []))
    const [x, top] = anchor(chart, plan, index)
    chart.dispatchAction({ type: 'showTip', x, y: Math.max(top, 1) })
  },
  describe: (spec, index) => describe(spec, index)
}

defineChart('columns', {
  option,
  keys,
  // The comet's grid is scaled to the plot's height in pixels, so a height change re-applies.
  layoutKey: (spec, ctx) => `${isNarrow(spec, ctx) ? 'narrow' : 'wide'}-${ctx.width < 520 ? 's' : 'l'}-${Math.round(ctx.height)}-${rightRoom(spec, ctx)}`,
  replaceMerge: ['series', 'grid', 'xAxis', 'yAxis'],
  fallback: (spec) => staticColumns(spec),
  mounted: (chart, entry) => {
    // Hovering a segment emphasises its legend entry too.
    chart.on('mouseover', (event) => { if (event.seriesId) markLegend(entry.id, event.seriesId.replace(/^s-/, '')) })
    chart.on('mouseout', () => markLegend(entry.id, null))
    chart.on('globalout', () => markLegend(entry.id, null))
  }
})

function markLegend(id, key) {
  const legend = document.querySelector(`[data-viz-legend="${CSS.escape(id)}"]`)
  if (!legend) return
  legend.classList.toggle('has-focus', !!key)
  legend.querySelectorAll('.legend-item').forEach((item) => item.classList.toggle('is-focus', !!key && item.dataset.legendKey === key))
}

// Static fallback ------------------------------------------------------------------------------

function gridLines(scale, spec) {
  const lines = []
  for (let value = 0; value <= scale.max; value += scale.step) {
    lines.push(`<span style="--v:${(value / scale.max) * 100}" data-label="${esc(tickLabel(spec, value))}"></span>`)
  }
  return `<div class="chart-grid" aria-hidden="true">${lines.join('')}</div>`
}

const tipText = (lines) => esc(lines.filter(Boolean).join('\n'))

/** The plain HTML/CSS columns: shown when ECharts cannot load, and for charts without an id. */
export function staticColumns(spec) {
  const { columns, series, reference, label } = spec
  const order = spec.stackReverse ? [...series].reverse() : series
  const totals = columns.map((column) => series.reduce((sum, item) => sum + amountOf(column, item.key), 0))
  const scale = niceScale(Math.max(toAxis(spec, Math.max(0, ...totals)), reference && reference.value ? toAxis(spec, reference.value) : 0))
  const pct = (value) => Math.min(100, (toAxis(spec, value) / scale.max) * 100)
  return `<figure class="chart" aria-label="${esc(label)}">
    <div class="chart-plot">
      <div class="chart-area">
        ${gridLines(scale, spec)}
        ${reference && reference.value ? `<div class="chart-ref" style="--v:${pct(reference.value)}" aria-hidden="true"><span>${esc(reference.label)}</span></div>` : ''}
        <div class="chart-cols">${columns.map((column, index) => {
          const total = totals[index]
          const lines = [column.title, ...series.filter((item) => amountOf(column, item.key) > 0).map((item) => `${item.label}\t${formatValue(spec, amountOf(column, item.key))}`), spec.total === false ? '' : `Total\t${formatValue(spec, total)}`]
          const spoken = `${column.title}: ${formatValue(spec, total)}${series.filter((item) => amountOf(column, item.key) > 0).map((item) => `, ${item.label} ${formatValue(spec, amountOf(column, item.key))}`).join('')}`
          return `<div class="chart-col${column.current ? ' is-current' : ''}" tabindex="0" role="img" aria-label="${esc(spoken)}" data-tip="${tipText(lines)}">
            <div class="chart-stack" style="--h:${pct(total)}%">${order.filter((item) => amountOf(column, item.key) > 0).map((item) => `<span class="chart-seg" ${swatchAttr(spec, item.key)} style="--s:${amountOf(column, item.key)}${spec.colors && spec.colors[item.key] ? `;--track:${esc(spec.colors[item.key])}` : ''}"></span>`).join('')}</div>
            <span class="chart-x">${esc(column.label)}</span>
          </div>`
        }).join('')}</div>
      </div>
    </div>
  </figure>`
}
