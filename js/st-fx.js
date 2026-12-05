// Motion for the tracker: panels rise in as they scroll into view, numbers count up, buttons
// ripple where they are pressed, and logging a study session sends up a small burst of
// particles (glowing in dark mode only). Reduced motion and printing leave everything still;
// start states are set from JS only on elements about to animate, so a failure shows all.
import { formatMinutes } from './util.js'
import { palette, reduceMotion, isDark } from './theme.js'

const html = document.documentElement
let printing = false
let installed = false
let observer = null
let layer = null

const motionOn = () => !printing && !reduceMotion()
const applyFlag = () => html.toggleAttribute('data-fx', motionOn())

function overlay() {
  if (!layer || !layer.isConnected) {
    layer = document.createElement('div')
    layer.className = 'st-layer'
    layer.setAttribute('aria-hidden', 'true')
    document.body.append(layer)
  }
  return layer
}

// Reveal and count-up -----------------------------------------------------------------------

function show(element, delay) {
  if (!element.hasAttribute('data-st-hidden')) return
  element.style.setProperty('--st-delay', `${delay || 0}ms`)
  element.setAttribute('data-st-shown', '')
  // One frame with the transition on before the start state goes.
  window.requestAnimationFrame(() => {
    element.removeAttribute('data-st-hidden')
    window.setTimeout(() => {
      element.removeAttribute('data-st-shown')
      element.style.removeProperty('--st-delay')
    }, 900 + (delay || 0))
  })
  element.querySelectorAll('.st-count[data-count]').forEach((count) => countUp(count, delay))
}

function showAll(root) {
  ;(root || document).querySelectorAll('[data-st-hidden]').forEach((element) => {
    element.removeAttribute('data-st-hidden')
    element.removeAttribute('data-st-shown')
  })
}

function format(value, kind) {
  if (kind === 'min') return formatMinutes(value)
  if (kind === 'pct') return `${Math.round(value)}%`
  return String(Math.round(value))
}

function countUp(element, delay) {
  const target = Number(element.dataset.count) || 0
  const kind = element.dataset.format
  if (!motionOn() || target <= 0) return
  const final = element.textContent
  const duration = 900
  const start = performance.now() + (delay || 0)
  element.textContent = format(0, kind)
  const frame = (now) => {
    if (!element.isConnected) return
    const t = Math.min(1, Math.max(0, (now - start) / duration))
    const eased = 1 - Math.pow(1 - t, 3)
    element.textContent = t >= 1 ? final : format(target * eased, kind)
    if (t < 1) window.requestAnimationFrame(frame)
  }
  window.requestAnimationFrame(frame)
}

function onIntersect(records) {
  const entering = records.filter((record) => record.isIntersecting).map((record) => record.target)
  entering.forEach((element, index) => {
    observer.unobserve(element)
    show(element, Math.min(index, 6) * 70)
  })
}

/** Hosts filled for the first time: their panels rise in as they come into view. */
export function afterPaint(hosts) {
  if (!hosts.length || !motionOn()) return
  try {
    if (!observer) observer = new IntersectionObserver(onIntersect, { threshold: 0.12 })
    for (const host of hosts) {
      host.querySelectorAll('[data-st-reveal]').forEach((element) => {
        element.setAttribute('data-st-hidden', '')
        observer.observe(element)
      })
    }
    // Belt and braces: nothing stays hidden if the observer never reports.
    window.setTimeout(() => hosts.forEach((host) => host.isConnected && host.querySelectorAll('[data-st-hidden]').forEach((element) => {
      const box = element.getBoundingClientRect()
      if (box.top < window.innerHeight && box.bottom > 0) show(element, 0)
    })), 1500)
  } catch (error) {
    hosts.forEach(showAll)
    window.setTimeout(() => { throw error }, 0)
  }
}

// Press ripple --------------------------------------------------------------------------------

function ripple(button, event) {
  const box = button.getBoundingClientRect()
  if (!box.width || !box.height) return
  const style = getComputedStyle(button)
  const clip = document.createElement('span')
  clip.style.cssText = `position:absolute;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;overflow:hidden;border-radius:${style.borderRadius};color:${style.color}`
  const size = Math.max(box.width, box.height) * 2.4
  const dot = document.createElement('span')
  dot.className = 'st-ripple'
  dot.style.cssText = `left:${event.clientX - box.left - size / 2}px;top:${event.clientY - box.top - size / 2}px;width:${size}px;height:${size}px`
  clip.append(dot)
  overlay().append(clip)
  const animation = dot.animate([{ transform: 'scale(0)', opacity: 0.2 }, { transform: 'scale(1)', opacity: 0 }], { duration: 560, easing: 'cubic-bezier(0.2, 0.75, 0.25, 1)' })
  animation.onfinish = () => clip.remove()
  window.setTimeout(() => clip.remove(), 900)
}

function onPointerDown(event) {
  if (!motionOn() || event.button > 0) return
  const button = event.target.closest && event.target.closest('[data-app-root] button')
  if (!button || button.disabled) return
  ripple(button, event)
}

// Burst -----------------------------------------------------------------------------------------

export function burst(element) {
  if (!element || !motionOn()) return
  const box = element.getBoundingClientRect()
  if (!box.width && !box.height) return
  const size = 280
  const half = size / 2
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  const canvas = document.createElement('canvas')
  const context = canvas.getContext && canvas.getContext('2d')
  if (!context) return
  canvas.className = 'st-burst'
  canvas.width = Math.round(size * ratio)
  canvas.height = Math.round(size * ratio)
  canvas.style.cssText = `left:${box.left + box.width / 2 - half}px;top:${box.top + box.height / 2 - half}px;width:${size}px;height:${size}px`
  overlay().append(canvas)
  context.scale(ratio, ratio)
  const colours = palette()
  const tones = [colours.study, colours.break, colours.learn, colours.good]
  const dark = isDark()
  const particles = Array.from({ length: 18 }, (_, index) => {
    const angle = (index / 18) * Math.PI * 2 + (Math.random() - 0.5) * 0.5
    const speed = 230 + Math.random() * 200
    return { x: 0, y: 0, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 100, size: 1.7 + Math.random() * 2, colour: tones[index % 2 === 0 ? 0 : 1 + (index % 3)], streak: index % 4 === 1, life: 540 + Math.random() * 240 }
  })
  const start = performance.now()
  let last = start
  const frame = (now) => {
    if (!canvas.isConnected) return
    const elapsed = now - start
    const step = Math.min(0.05, (now - last) / 1000)
    last = now
    context.clearRect(0, 0, size, size)
    context.save()
    context.translate(half, half)
    if (dark) context.globalCompositeOperation = 'lighter'
    let alive = false
    for (const particle of particles) {
      const t = elapsed / particle.life
      if (t >= 1) continue
      alive = true
      particle.vx *= Math.pow(0.04, step)
      particle.vy = particle.vy * Math.pow(0.08, step) + 900 * step
      particle.x += particle.vx * step
      particle.y += particle.vy * step
      context.globalAlpha = 1 - t * t
      context.shadowBlur = dark ? 8 : 0
      context.shadowColor = particle.colour
      if (particle.streak) {
        const speed = Math.hypot(particle.vx, particle.vy) || 1
        const length = Math.min(9, 3 + speed / 40)
        context.strokeStyle = particle.colour
        context.lineWidth = particle.size * 0.8
        context.lineCap = 'round'
        context.beginPath()
        context.moveTo(particle.x, particle.y)
        context.lineTo(particle.x - (particle.vx / speed) * length, particle.y - (particle.vy / speed) * length)
        context.stroke()
      } else {
        context.fillStyle = particle.colour
        context.beginPath()
        context.arc(particle.x, particle.y, particle.size * (1 - 0.35 * t), 0, Math.PI * 2)
        context.fill()
      }
    }
    context.restore()
    if (alive) window.requestAnimationFrame(frame)
    else canvas.remove()
  }
  window.requestAnimationFrame(frame)
  window.setTimeout(() => canvas.remove(), 1600)
}

/** Logging a study session (the run button while a study timer runs) earns a burst. */
function onClickCapture(event) {
  const button = event.target.closest && event.target.closest('[data-runbtn]')
  if (button && !button.disabled && button.dataset.logs === '1') burst(button)
}

// Lifecycle --------------------------------------------------------------------------------------

function onBeforePrint() {
  printing = true
  applyFlag()
  showAll()
  document.querySelectorAll('[data-viz-pending]').forEach((element) => element.removeAttribute('data-viz-pending'))
}

function onAfterPrint() {
  printing = false
  applyFlag()
}

export function installFx(root) {
  if (installed) return
  installed = true
  const target = root || document
  applyFlag()
  target.addEventListener('pointerdown', onPointerDown, { passive: true })
  target.addEventListener('click', onClickCapture, true)
  window.addEventListener('beforeprint', onBeforePrint)
  window.addEventListener('afterprint', onAfterPrint)
  const query = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
  if (query && query.addEventListener) query.addEventListener('change', () => { applyFlag(); if (!motionOn()) showAll() })
}
