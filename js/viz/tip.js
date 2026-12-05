// One tooltip look for every chart: a bold heading, then rows of a colour key, a label and a
// value in Plex Mono (styles.css, .chart-tip and .viz-tip). The global [data-tip] tooltip
// builds it from text; ECharts tooltips render the same markup through tipHtml().
import { esc } from '../util.js'

/**
 * Tooltip markup for ECharts formatters. Every string is escaped.
 * rows: [{ label, value, color, muted }]; total: { label, value } under a hairline.
 */
export function tipHtml(title, rows, total) {
  const body = (rows || []).map((row) => `<span class="tip-row${row.muted ? ' is-muted' : ''}">${row.color ? `<i class="tip-key" style="background:${esc(row.color)}"></i>` : ''}<span class="tip-label">${esc(row.label)}</span>${row.value != null && row.value !== '' ? `<b class="tip-value">${esc(row.value)}</b>` : ''}</span>`).join('')
  const foot = total ? `<span class="tip-row tip-total"><span class="tip-label">${esc(total.label)}</span><b class="tip-value">${esc(total.value)}</b></span>` : ''
  return `<strong class="tip-head">${esc(title)}</strong>${body}${foot}`
}

// ECharts writes its own inline styles on the tooltip box; these come last and win, so the
// box matches .chart-tip exactly and follows the theme through the CSS custom properties.
const TIP_CSS = [
  'display:grid', 'gap:0.1rem', 'max-width:17rem', 'padding:0.55rem 0.75rem', 'border:0', 'border-radius:var(--radius-sm)',
  'background-color:var(--ink)', 'color:var(--bg)', 'box-shadow:var(--shadow-lift)', 'font:0.8125rem/1.4 var(--sans)',
  'white-space:normal', 'z-index:50'
].join(';')

/** The shared ECharts tooltip settings (axis trigger by default). */
export function tooltipOption(ctx, extra) {
  return {
    show: true,
    trigger: 'axis',
    triggerOn: 'mousemove|click',
    renderMode: 'html',
    appendTo: 'body',
    confine: false,
    className: 'viz-tip',
    enterable: false,
    showDelay: 0,
    hideDelay: 60,
    transitionDuration: ctx.reduced ? 0 : 0.2,
    displayTransition: !ctx.reduced,
    backgroundColor: ctx.palette.ink,
    borderWidth: 0,
    borderRadius: 8,
    padding: 0,
    shadowBlur: 0,
    shadowColor: 'transparent',
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    textStyle: { color: ctx.palette.bg, fontFamily: ctx.palette.fonts.sans, fontSize: ctx.rem(0.8125) },
    extraCssText: TIP_CSS,
    ...extra
  }
}

/**
 * Fills the global tooltip from a data-tip string. The first line is the heading; a line
 * "label<TAB>value" becomes a row with the value in Plex Mono; other lines stay plain.
 * A target with data-track gets its track colour as a key beside the heading.
 */
export function fillTip(element, text, target) {
  element.replaceChildren()
  const colour = target && target.hasAttribute('data-track') ? getComputedStyle(target).getPropertyValue('--track').trim() : ''
  text.split('\n').forEach((line, index) => {
    if (index === 0) {
      const head = document.createElement('strong')
      head.className = 'tip-head'
      if (colour) {
        const key = document.createElement('i')
        key.className = 'tip-key'
        key.style.background = colour
        head.append(key)
      }
      head.append(document.createTextNode(line))
      element.append(head)
      return
    }
    const tab = line.indexOf('\t')
    if (tab < 0) {
      const plain = document.createElement('span')
      plain.textContent = line
      element.append(plain)
      return
    }
    const row = document.createElement('span')
    row.className = 'tip-row'
    const label = document.createElement('span')
    label.className = 'tip-label'
    label.textContent = line.slice(0, tab)
    const value = document.createElement('b')
    value.className = 'tip-value'
    value.textContent = line.slice(tab + 1)
    row.append(label, value)
    element.append(row)
  })
}
