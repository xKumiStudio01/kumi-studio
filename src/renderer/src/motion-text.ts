// Animated titles: the 12 motion presets (Stomp, Glitch, Split Reveal, Stencil Spray, Word Swap,
// Counter Roll, Stack Build, Flip Board, Z-Push, Cube Rotate, Stamp, Engraved), ported from the
// Remotion versions to plain canvas drawing.
//
// One function draws a text clip at a moment of its own time. The preview calls it every frame
// and the export calls it once per frame to make pictures, so the two always match. It draws on
// a see-through canvas of its own (some presets blend colors, which must not mix with the video).
//
// Timings are the approved ones, in frames at 30 per second ("f" below), whatever the project's
// frame rate. Sizes are relative to the text size, so a preset looks the same at any size.
import type { TextAnim, TextProps } from '../../shared/project'

export interface MotionPreset {
  name: string
  what: string // what it does
  text: string // how the clip's text is used
  accent: string // default second color
  sample: string // text for a new title made with this preset
  size: number // a good starting text size (percent of the frame height)
  knobs: Knob[] // this preset's own settings
  noOut?: boolean // playing it backwards at the end makes no sense for this one (it steps through content)
}
// One adjustable setting of a preset. Times are in frames at 30 per second (30 = one second).
export interface Knob {
  id: string
  label: string
  min: number
  max: number
  step: number
  value: number // what the approved preset uses
  toggle?: boolean // on / off (1 / 0) instead of a slider
  hint?: string
}
const GOLD = '#C79A4E'
export const MOTION_PRESETS: MotionPreset[] = [
  { name: 'Stomp', what: 'Words drop one after another and squash as they land. The last word is in the accent color.', text: 'One to three words.', accent: GOLD, sample: 'BIG\nNEWS\nTODAY', size: 11, knobs: [{ id: 'gap', label: 'Gap between words', min: 2, max: 24, step: 1, value: 8, hint: 'Frames between one word landing and the next starting to fall (30 = one second).' }, { id: 'bounce', label: 'Bounce', min: 0, max: 1, step: 0.01, value: 0.38 }, { id: 'height', label: 'Drop height', min: 0.2, max: 2, step: 0.05, value: 1 }] },
  { name: 'Glitch', what: 'Color-split, jittering slices that snap clean, with one aftershock.', text: 'One or two lines.', accent: GOLD, sample: 'WAIT,\nWHAT?', size: 9, knobs: [{ id: 'strength', label: 'Strength', min: 0, max: 2.5, step: 0.05, value: 1 }, { id: 'length', label: 'Glitch length', min: 6, max: 90, step: 1, value: 22, hint: 'How long it jitters before snapping clean, in frames (30 = one second).' }, { id: 'aftershock', label: 'Aftershock', min: 0, max: 1, step: 1, value: 1, toggle: true }] },
  { name: 'Split Reveal', what: 'A seam draws across and the top and bottom halves slide in from opposite sides.', text: 'One line.', accent: GOLD, sample: 'GOT A MINUTE?', size: 9.5, knobs: [{ id: 'distance', label: 'Slide distance', min: 0.1, max: 2, step: 0.05, value: 1 }, { id: 'gap', label: 'Gap between halves', min: 0, max: 15, step: 1, value: 3 }, { id: 'seam', label: 'Seam line', min: 0, max: 1, step: 1, value: 1, toggle: true }] },
  { name: 'Stencil Spray', what: 'A taped stencil plate is sprayed in three passes, then peels away and leaves painted letters.', text: 'One short line (about 11 characters).', accent: GOLD, sample: 'COME ON IN', size: 10, knobs: [{ id: 'pass', label: 'Spray pass length', min: 4, max: 30, step: 1, value: 11, hint: 'Frames for each of the three spray passes (30 = one second).' }, { id: 'mist', label: 'Overspray', min: 0, max: 2.5, step: 0.05, value: 1 }] },
  { name: 'Word Swap', what: 'The first line stays put and the word under it snaps through a list.', text: 'First line stays; every line after it is one word of the list.', accent: GOLD, sample: 'WE LOVE\nMOVIES\nMUSIC\nGAMES', size: 9, knobs: [{ id: 'hold', label: 'Time per word', min: 7, max: 60, step: 1, value: 13, hint: 'Frames each word stays before the next snaps in (30 = one second).' }], noOut: true },
  { name: 'Counter Roll', what: 'Odometer digits spin and land left to right. With no number in it, the letters roll instead.', text: 'A number, or a word. Lines above the last one become a small label over it (EST. / 1959).', accent: GOLD, sample: 'EST.\n1959', size: 13.5, knobs: [{ id: 'roll', label: 'Roll length', min: 8, max: 90, step: 1, value: 30 }, { id: 'gap', label: 'Gap between digits', min: 0, max: 20, step: 1, value: 5, hint: 'Frames between one digit (or letter) landing and the next.' }, { id: 'blur', label: 'Blur while fast', min: 0, max: 2.5, step: 0.05, value: 1 }], noOut: true },
  { name: 'Stack Build', what: 'Lines arrive as colored labels from alternating sides and settle tilted.', text: 'Two or three lines.', accent: GOLD, sample: 'ONE IDEA\nTWO HANDS\nTHREE DAYS', size: 6.8, knobs: [{ id: 'gap', label: 'Gap between lines', min: 1, max: 24, step: 1, value: 7 }, { id: 'tilt', label: 'Tilt', min: 0, max: 8, step: 0.1, value: 1.5 }, { id: 'distance', label: 'Slide distance', min: 0.1, max: 2, step: 0.05, value: 1 }] },
  { name: 'Flip Board', what: 'Split-flap tiles cycle letters and lock in left to right.', text: 'One short line: a web address, phone number or code.', accent: GOLD, sample: 'YOURSITE.COM', size: 4.3, knobs: [{ id: 'start', label: 'Shuffle time', min: 0, max: 60, step: 1, value: 10, hint: 'Frames the tiles shuffle before the first one locks (30 = one second).' }, { id: 'gap', label: 'Time per tile', min: 0.5, max: 10, step: 0.5, value: 2.5 }] },
  { name: 'Z-Push', what: 'Line one flies in from far away, line two comes from behind the camera.', text: 'Two lines.', accent: GOLD, sample: 'READY\nOR NOT?', size: 10, knobs: [{ id: 'gap', label: 'Gap between lines', min: 0, max: 40, step: 1, value: 10 }, { id: 'depth', label: 'Depth', min: 0.2, max: 2, step: 0.05, value: 1 }, { id: 'drift', label: 'Slow drift after', min: 0, max: 1, step: 1, value: 1, toggle: true }] },
  { name: 'Cube Rotate', what: 'The words sit on a block that rolls over to show the second line.', text: 'Two lines: before and after.', accent: GOLD, sample: 'BEFORE\nAFTER', size: 10.4, knobs: [{ id: 'hold', label: 'Time on first line', min: 8, max: 120, step: 1, value: 28, hint: 'Frames the first line shows before the block rolls over (30 = one second).' }], noOut: true },
  { name: 'Stamp', what: 'A rubber stamp slams down at an angle with rough ink and a kick.', text: 'One or two words.', accent: '#C2413A', sample: 'APPROVED', size: 7.8, knobs: [{ id: 'angle', label: 'Angle', min: -30, max: 30, step: 1, value: -8 }, { id: 'kick', label: 'Kick', min: 0, max: 3, step: 0.05, value: 1 }, { id: 'wear', label: 'Worn ink', min: 0, max: 2.5, step: 0.05, value: 1 }] },
  { name: 'Engraved', what: 'A gunmetal plate tilts in, the letters are traced and filled with inlay, and a light sweeps across.', text: 'One line, and a small second line under it.', accent: GOLD, sample: 'YOUR NAME\nSINCE 1959', size: 9.9, knobs: [{ id: 'tilt', label: 'Tilt-in angle', min: 0, max: 75, step: 1, value: 38 }, { id: 'sweep', label: 'Light sweep', min: 0, max: 1, step: 1, value: 1, toggle: true }] }
]
export const findPreset = (name?: string) => MOTION_PRESETS.find((p) => p.name.toLowerCase() === String(name || '').trim().toLowerCase())

// ---------------- small maths ----------------
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
type Ease = (x: number) => number
const inQuad: Ease = (x) => x * x
const inCubic: Ease = (x) => x * x * x
const outCubic: Ease = (x) => 1 - Math.pow(1 - x, 3)
const inOutQuad: Ease = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2)
// cubic-bezier(x1, y1, x2, y2), solved for x by bisection
const bezier = (x1: number, y1: number, x2: number, y2: number): Ease => {
  const at = (a: number, b: number, s: number) => 3 * a * s * (1 - s) * (1 - s) + 3 * b * s * s * (1 - s) + s * s * s
  return (x) => {
    let lo = 0
    let hi = 1
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2
      if (at(x1, x2, mid) < x) lo = mid
      else hi = mid
    }
    return at(y1, y2, (lo + hi) / 2)
  }
}
const easeInOut = bezier(0.65, 0, 0.35, 1)
const easeOutExpo = bezier(0.16, 1, 0.3, 1)
// value at frame f, going from a to b between frames f0 and f1 (held outside)
const go = (f: number, f0: number, f1: number, a = 0, b = 1, ease?: Ease) => {
  const x = clamp01((f - f0) / (f1 - f0))
  return a + (b - a) * (ease ? ease(x) : x)
}
// a decaying wobble after an impact frame; 0 before it
const ring = (f: number, at: number, amp: number, decay = 2.5, speed = 1.1) => {
  const t = f - at
  return t < 0 ? 0 : amp * Math.exp(-t / decay) * Math.cos(t * speed)
}
// a spring from 0 to 1 that starts at frame 0 (mass 1), as Remotion's
const spring = (f: number, damping: number, stiffness: number) => {
  if (f <= 0) return 0
  const t = f / 30
  const w0 = Math.sqrt(stiffness)
  const zeta = damping / (2 * w0)
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta)
    return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t))
  }
  return 1 - Math.exp(-w0 * t) * (1 + w0 * t)
}
// the same "random" number every time for the same label
const rnd = (seed: string) => {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  h ^= h >>> 13
  h = Math.imul(h, 0x5bd1e995)
  h ^= h >>> 15
  return (h >>> 0) / 4294967296
}
const gauss = (seed: string) => rnd(seed + 'a') + rnd(seed + 'b') + rnd(seed + 'c') - 1.5

// ---------------- drawing helpers ----------------
type Ctx = CanvasRenderingContext2D
const pool: HTMLCanvasElement[] = []
// a spare see-through canvas of at least this size (number `i` keeps several apart in one frame)
function spare(i: number, w: number, h: number): { cv: HTMLCanvasElement; c: Ctx } {
  const cv = (pool[i] ||= document.createElement('canvas'))
  const W = Math.max(2, Math.ceil(w))
  const H = Math.max(2, Math.ceil(h))
  if (cv.width !== W || cv.height !== H) {
    cv.width = W
    cv.height = H
  }
  const c = cv.getContext('2d')!
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.globalAlpha = 1
  c.globalCompositeOperation = 'source-over'
  c.filter = 'none'
  c.shadowColor = 'transparent'
  c.clearRect(0, 0, W, H)
  return { cv, c }
}
// Artwork that is the same on every frame of a move (a stamp with its worn ink, for one) is drawn
// once and kept. `key` must name everything it depends on.
const kept = new Map<string, HTMLCanvasElement>()
function keep(key: string, w: number, h: number, draw: (c: Ctx, cv: HTMLCanvasElement) => void): HTMLCanvasElement {
  let cv = kept.get(key)
  if (cv) return cv
  cv = document.createElement('canvas')
  cv.width = Math.max(2, Math.ceil(w))
  cv.height = Math.max(2, Math.ceil(h))
  draw(cv.getContext('2d')!, cv)
  kept.set(key, cv)
  if (kept.size > 8) kept.delete(kept.keys().next().value as string)
  return cv
}
const fontOf = (t: TextProps, px: number, family?: string, weight?: number) =>
  `${t.italic ? 'italic ' : ''}${weight ?? (t.bold ? 700 : 400)} ${px}px ${family || `"${t.font}"`}, "Segoe UI", Arial, sans-serif`
function setType(c: Ctx, t: TextProps, px: number, opts: { family?: string; weight?: number; spacing?: number; baseline?: CanvasTextBaseline } = {}) {
  c.font = fontOf(t, px, opts.family, opts.weight)
  c.textAlign = 'center'
  c.textBaseline = opts.baseline || 'middle'
  c.lineJoin = 'round'
  ;(c as unknown as { letterSpacing: string }).letterSpacing = `${opts.spacing || 0}px`
}
// one line of type, centred on x / y, with the clip's outline and shadow
function word(c: Ctx, t: TextProps, text: string, x: number, y: number, px: number, color: string, opts: { family?: string; weight?: number; spacing?: number; plain?: boolean } = {}) {
  setType(c, t, px, opts)
  // letter spacing adds a gap after the last letter too: shift so the letters stay centred
  const dx = (opts.spacing || 0) / 2
  if (!opts.plain && t.shadow) {
    c.save()
    c.shadowColor = 'rgba(0,0,0,0.75)'
    c.shadowBlur = px * 0.18
    c.shadowOffsetY = px * 0.06
    c.fillStyle = color
    c.fillText(text, x + dx, y)
    c.restore()
  }
  if (!opts.plain && t.outline > 0) {
    c.strokeStyle = t.outlineColor
    c.lineWidth = (t.outline / 100) * px * 2
    c.strokeText(text, x + dx, y)
  }
  c.fillStyle = color
  c.fillText(text, x + dx, y)
}
function widthOf(c: Ctx, t: TextProps, text: string, px: number, opts: { family?: string; weight?: number; spacing?: number } = {}) {
  setType(c, t, px, opts)
  return c.measureText(text).width
}
const linesOf = (t: TextProps) =>
  (t.text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
const rgba = (hex: string, a: number) => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  return m ? `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})` : hex
}
const STENCIL_FAMILY = (t: TextProps) => '"Stencil", "Stencil Std", "Big Shoulders Stencil Display", "' + t.font + '"'
const INK = '#12100E'
const MAROON = '#5A1A2B'

interface Scene {
  c: Ctx
  W: number
  H: number
  t: TextProps
  f: number // frames at 30 per second since the clip started
  px: number // text size in pixels
  cx: number
  cy: number
  accent: string
  second: string
  lines: string[]
  k: Record<string, number> // this preset's settings (see Knob), with the approved values where not changed
}

// 01 STOMP
function stomp(s: Scene) {
  const { c, t, f, px, cx, cy } = s
  const words = s.lines.join(' ').split(/\s+/).filter(Boolean)
  const k = px / 210
  const lineH = px * 0.95
  const top = cy - (words.length * lineH) / 2
  words.forEach((w, i) => {
    const start = 4 + i * s.k.gap
    const land = start + 7
    if (f < start) return
    const y = go(f, start, land, -1400 * k * s.k.height, 0, inQuad)
    const squash = f >= land ? ring(f, land, s.k.bounce) : 0
    c.save()
    c.translate(cx, top + lineH * (i + 1) + y) // the bottom of the word: it squashes against the "floor"
    c.scale(1 + squash * 0.6, 1 - squash)
    word(c, t, w, 0, -lineH / 2, px, i === words.length - 1 && words.length > 1 ? s.accent : t.color)
    c.restore()
  })
}

// 02 GLITCH
function glitch(s: Scene) {
  const { c, t, f, px, cx, cy, W } = s
  const k = px / 170
  const F = Math.floor(f)
  const L = s.k.length
  const active = f < L || (s.k.aftershock > 0 && f >= L + 20 && f < L + 25)
  const amt = (active ? (f < L ? go(f, 0, L, 1, 0.3) : 0.6) : 0) * s.k.strength
  const bucket = Math.floor(f / 2)
  if (!(f > 6 || rnd(`flick-${F}`) > 0.35)) return
  const lineH = px * 0.95
  const blockH = s.lines.length * lineH
  const top = cy - blockH / 2
  const block = (color: string, dx: number, plain: boolean) => s.lines.forEach((l, i) => word(c, t, l, cx + dx, top + lineH * (i + 0.5), px, color, { plain }))
  if (!amt) return block(t.color, 0, false)
  const slices = 7
  const pad = px * 0.2
  for (let i = 0; i < slices; i++) {
    const shift = (rnd(`slice-${i}-${bucket}`) - 0.5) * 140 * k * amt
    const split = 14 * k * amt + 2 * k * amt * rnd(`rgb-${bucket}`)
    c.save()
    c.beginPath()
    c.rect(0, top - pad + ((blockH + pad * 2) * i) / slices, W, (blockH + pad * 2) / slices + 0.5)
    c.clip()
    c.globalCompositeOperation = 'screen'
    block('#ff2b3a', shift - split, true)
    block('#20e6ff', shift + split, true)
    c.globalCompositeOperation = 'source-over'
    block('#ffffff', shift, false)
    c.restore()
  }
}

// 03 SPLIT REVEAL
function splitReveal(s: Scene) {
  const { c, t, f, px, cx, cy, W } = s
  const k = px / 200
  const lineH = px * 0.95
  const blockH = s.lines.length * lineH
  const top = cy - blockH / 2
  const blockW = Math.max(...s.lines.map((l) => widthOf(c, t, l, px)))
  const seam = go(f, 0, 10, 0, 1, easeInOut)
  const a = spring(f - 6, 18, 140)
  const b = spring(f - 6 - s.k.gap, 18, 140)
  const seamFade = go(f, 22, 34, 1, 0)
  const half = (isTop: boolean, p: number) => {
    c.save()
    c.beginPath()
    if (isTop) c.rect(-W, top - px, W * 3, cy - (top - px))
    else c.rect(-W, cy, W * 3, top + blockH + px - cy)
    c.clip()
    const dx = (1 - p) * (isTop ? -1300 : 1300) * k * s.k.distance
    s.lines.forEach((l, i) => word(c, t, l, cx + dx, top + lineH * (i + 0.5), px, t.color))
    c.restore()
  }
  half(true, a)
  half(false, b)
  if (s.k.seam > 0 && seam > 0 && seamFade > 0) {
    c.save()
    c.globalAlpha *= seamFade
    c.fillStyle = s.accent
    const w = (blockW + 120 * k) * seam
    c.fillRect(cx - w / 2, cy - 3 * k, w, 6 * k)
    c.restore()
  }
}

// 04 STENCIL SPRAY
function stencilSpray(s: Scene) {
  const { c, t, f, px, cx, cy } = s
  const k = px / 190
  const text = s.lines.join(' ')
  const family = STENCIL_FAMILY(t)
  const type = { family, weight: 800, spacing: 6 * k, baseline: 'alphabetic' as CanvasTextBaseline }
  const PW = Math.max(1000 * k, widthOf(c, t, text, px, type) + 160 * k) // the plate
  const PH = 380 * k
  const M = 200 * k // room around the plate for spray and the peel
  const baseline = 262 * k
  const rows = [138 * k, 188 * k, 238 * k]
  const passLen = Math.max(2, Math.round(s.k.pass))
  const sprayStart = 6
  const sprayFrames = rows.length * passLen
  const plateIn = go(f, 0, 7, 0, 1, easeOutExpo)
  const lift = go(f, sprayStart + sprayFrames + 4, sprayStart + sprayFrames + 16, 0, 1, inCubic)
  const nozzle = (q: number) => {
    const pass = Math.min(rows.length - 1, Math.floor(q / passLen))
    const u = (q - pass * passLen) / passLen
    return { x: pass % 2 === 0 ? 30 * k + u * (PW - 60 * k) : PW - 30 * k - u * (PW - 60 * k), y: rows[pass] }
  }
  const painted = Math.max(0, Math.min(sprayFrames, Math.floor(f - sprayStart)))

  // where spray has landed (soft white blobs)
  const mask = spare(0, PW + M * 2, PH + M * 2)
  mask.c.filter = `blur(${7 * k}px)`
  mask.c.fillStyle = '#fff'
  const mist: { x: number; y: number; r: number }[] = []
  mask.c.beginPath()
  for (let q = 0; q < painted; q++) {
    for (let d = 0; d < 3; d++) {
      const n = nozzle(q + d / 3)
      for (let j = 0; j < 6; j++) {
        const id = `${q}-${d}-${j}`
        const bx = M + n.x + gauss('px' + id) * 46 * k
        const by = M + n.y + gauss('py' + id) * 34 * k
        const br = (14 + rnd('pr' + id) * 20) * k
        mask.c.moveTo(bx + br, by)
        mask.c.arc(bx, by, br, 0, Math.PI * 2)
      }
      for (let j = 0; j < Math.round(4 * s.k.mist); j++) {
        const id = `${q}-${d}-${j}`
        mist.push({ x: n.x + gauss('mx' + id) * 120 * k, y: n.y + gauss('my' + id) * 90 * k, r: (1.2 + rnd('mr' + id) * 3.2) * k })
      }
    }
  }
  mask.c.fill('nonzero') // one blurred fill for all of it
  mask.c.filter = 'none'
  const ox = cx - PW / 2 - M // where the spare canvases sit in the frame
  const oy = cy - PH / 2 - M

  // paint on the wall: a soft halo and the crisp letters, only where spray has landed
  const paint = spare(1, PW + M * 2, PH + M * 2)
  setType(paint.c, t, px, type)
  paint.c.save()
  paint.c.filter = `blur(${7 * k}px)`
  paint.c.globalAlpha = 0.22
  paint.c.strokeStyle = s.accent
  paint.c.lineWidth = 10 * k
  paint.c.strokeText(text, M + PW / 2 + 3 * k, M + baseline)
  paint.c.restore()
  paint.c.fillStyle = s.accent
  paint.c.fillText(text, M + PW / 2 + 3 * k, M + baseline)
  paint.c.globalCompositeOperation = 'destination-in'
  paint.c.drawImage(mask.cv, 0, 0)
  c.drawImage(paint.cv, ox, oy)

  // the stencil plate with cut-out letters, carrying its own overspray when it lifts
  const plateAlpha = plateIn * (1 - lift)
  if (plateAlpha > 0.003) {
    const plate = spare(2, PW + M * 2, PH + M * 2)
    const p = plate.c
    const rect = () => {
      p.beginPath()
      p.roundRect(M, M + 40 * k, PW, PH - 80 * k, 10 * k)
    }
    const grad = p.createLinearGradient(0, M + 40 * k, 0, M + PH - 40 * k)
    grad.addColorStop(0, '#7a6a55')
    grad.addColorStop(1, '#5b4e3f')
    rect()
    p.fillStyle = grad
    p.fill()
    p.strokeStyle = '#3a3128'
    p.lineWidth = 4 * k
    p.stroke()
    // overspray on the plate
    const over = spare(3, PW + M * 2, PH + M * 2)
    over.c.fillStyle = rgba(s.accent, 0.55)
    over.c.fillRect(M, M + 40 * k, PW, PH - 80 * k)
    over.c.globalCompositeOperation = 'destination-in'
    over.c.drawImage(mask.cv, 0, 0)
    p.save()
    rect()
    p.clip()
    p.drawImage(over.cv, 0, 0)
    p.fillStyle = rgba(s.accent, 0.7)
    p.beginPath()
    for (const m of mist) {
      p.moveTo(M + m.x + m.r, M + m.y)
      p.arc(M + m.x, M + m.y, m.r, 0, Math.PI * 2)
    }
    p.fill()
    p.restore()
    // the letters are holes
    setType(p, t, px, type)
    p.globalCompositeOperation = 'destination-out'
    p.fillStyle = '#000'
    p.fillText(text, M + PW / 2 + 3 * k, M + baseline)
    p.globalCompositeOperation = 'source-over'
    // strips of tape
    const tape = (x: number, y: number) => {
      p.save()
      p.translate(x, y)
      p.rotate((-14 * Math.PI) / 180)
      p.fillStyle = 'rgba(217,205,180,0.85)'
      p.fillRect(-40 * k, -13 * k, 80 * k, 26 * k)
      p.restore()
    }
    tape(M + 26 * k, M + 43 * k)
    tape(M + PW - 26 * k, M + PH - 45 * k)
    c.save()
    c.globalAlpha *= plateAlpha
    // the peel: up and away, turning about the top right corner
    c.translate(ox + lift * 40 * k, oy + (1 - plateIn) * -30 * k - lift * 160 * k)
    c.translate(M + PW, M)
    c.rotate((lift * -7 * Math.PI) / 180)
    c.translate(-(M + PW), -M)
    c.drawImage(plate.cv, 0, 0)
    c.restore()
  }
  // the nozzle's hot spot while spraying
  if (painted > 0 && painted < sprayFrames) {
    const n = nozzle(painted)
    c.save()
    c.filter = `blur(${7 * k}px)`
    c.fillStyle = rgba(s.accent, 0.35)
    c.beginPath()
    c.arc(cx - PW / 2 + n.x, cy - PH / 2 + n.y, 40 * k, 0, Math.PI * 2)
    c.fill()
    c.restore()
  }
}

// 05 WORD SWAP
function wordSwap(s: Scene) {
  const { c, t, f, px, cx, cy, W } = s
  const k = px / 170
  const lead = s.lines.length > 1 ? s.lines[0] : ''
  const words = s.lines.length > 1 ? s.lines.slice(1) : s.lines.join(' ').split(/\s+/).filter(Boolean)
  const leadPx = (px * 110) / 170
  const lineH = px * 1.05
  const leadH = lead ? leadPx * 0.95 + 10 * k : 0
  const top = cy - (leadH + lineH) / 2
  let steps = 0
  for (let i = 0; i < words.length - 1; i++) steps += go(f, 8 + i * s.k.hold, 14 + i * s.k.hold, 0, 1, easeInOut)
  const enter = go(f, 0, 8, 0, 1, easeOutExpo)
  c.save()
  c.globalAlpha *= enter
  if (lead) word(c, t, lead, cx, top + (leadPx * 0.95) / 2 + (1 - enter) * 40 * k, leadPx, t.color)
  c.beginPath()
  c.rect(0, top + leadH, W, lineH)
  c.clip()
  words.forEach((w, i) => {
    const y = top + leadH + lineH * (i + 0.5 - steps)
    if (y > top + leadH - lineH && y < top + leadH + lineH * 2) word(c, t, w, cx, y, px, s.accent)
  })
  c.restore()
}

// 06 COUNTER ROLL
// Which characters of the big line roll: its digits, or, when it has no digit at all, its letters.
// tighten: a long word lands its letters closer together, so the whole word does not take forever.
function rollPlan(value: string): { rolls: (ch: string) => boolean; count: number; tighten: number } {
  const digits = value.replace(/\D/g, '').length
  if (digits) return { rolls: (ch) => /\d/.test(ch), count: digits, tighten: 1 }
  const letters = value.replace(/[^A-Za-z]/g, '').length
  return { rolls: (ch) => /[A-Za-z]/.test(ch), count: letters, tighten: letters > 8 ? 8 / letters : 1 }
}
function counterRoll(s: Scene) {
  const { c, t, f, px, cx, cy } = s
  const k = px / 260
  const label = s.lines.slice(0, -1).join(' ') // every line above the last one
  const value = s.lines[s.lines.length - 1] || ''
  const roll = rollPlan(value)
  const labelPx = (px * 80) / 260
  const h = px
  const labelH = label ? labelPx * 0.95 + 10 * k : 0
  const top = cy - (labelH + h) / 2
  if (label) word(c, t, label, cx, top + (labelPx * 0.95) / 2, labelPx, s.accent, { spacing: 16 * k })
  const chars = value.split('')
  const cell = px * 0.56
  const widths = chars.map((ch) => (/\d/.test(ch) ? cell : ch === ' ' ? cell * 0.5 : Math.max(cell * 0.45, widthOf(c, t, ch, px))))
  let x = cx - widths.reduce((n, w) => n + w, 0) / 2
  let digit = 0
  chars.forEach((ch, i) => {
    const mid = x + widths[i] / 2
    x += widths[i]
    if (!roll.rolls(ch)) return word(c, t, ch, mid, top + labelH + h / 2, px, t.color)
    const d = digit++
    const isDigit = /\d/.test(ch)
    const gap = s.k.gap * roll.tighten
    // a digit spins through 0-9 and stops on its number; a letter spins through other letters and stops on itself
    const last = isDigit ? (2 + d) * 10 + Number(ch) : Math.min(2 + d, 5) * 10
    const upper = ch === ch.toUpperCase()
    const seed = Math.floor(rnd(value + i) * 26)
    const symbol = (q: number) => {
      if (isDigit) return String(q % 10)
      if (q >= last) return ch
      const l = String.fromCharCode(65 + ((seed + q * 7) % 26))
      return upper ? l : l.toLowerCase()
    }
    const p = go(f, 4 + d * gap, 4 + s.k.roll + d * gap, 0, 1, outCubic)
    const pos = p * last
    const speed = 1 - p
    c.save()
    c.beginPath()
    c.rect(mid - cell, top + labelH, cell * 2, h)
    c.clip()
    if (speed > 0.02 && s.k.blur > 0) c.filter = `blur(${speed * 6 * k * s.k.blur}px)`
    const n = Math.floor(pos)
    for (const q of [n, n + 1]) word(c, t, symbol(q), mid, top + labelH + h * (q - pos + 0.5), px, t.color)
    c.restore()
  })
}

// 07 STACK BUILD
function stackBuild(s: Scene) {
  const { c, t, f, px, cx, cy } = s
  const k = px / 130
  const fills = [s.second, s.accent, t.color]
  const inks = [t.color, INK, INK]
  const boxH = px * 0.95 + 24 * k
  const gap = 14 * k
  const total = s.lines.length * boxH + (s.lines.length - 1) * gap
  s.lines.forEach((l, i) => {
    const p = spring(f - 3 - i * s.k.gap, 12, 160)
    const side = i % 2 === 0 ? -1 : 1
    const w = widthOf(c, t, l, px) + 68 * k
    c.save()
    c.translate(cx + (1 - p) * side * 1300 * k * s.k.distance, cy - total / 2 + boxH / 2 + i * (boxH + gap))
    c.rotate((((1 - p) * side * -14 + side * s.k.tilt) * Math.PI) / 180)
    c.fillStyle = fills[i % 3]
    c.fillRect(-w / 2, -boxH / 2, w, boxH)
    word(c, t, l, 0, -2 * k, px, inks[i % 3], { plain: true })
    c.restore()
  })
}

// 08 FLIP BOARD
function flipBoard(s: Scene) {
  const { c, t, f, px, cx, cy, W } = s
  const text = s.lines.join(' ').toUpperCase()
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  const n = Math.max(1, text.length)
  let cell = px / 1.15
  cell = Math.min(cell, (W * 0.94) / (n + (n - 1) * (5 / 72))) // never wider than the frame
  const k = cell / 72
  const gap = 5 * k
  const tileH = cell * 1.5
  const left = cx - (n * cell + (n - 1) * gap) / 2
  const F = Math.floor(f)
  text.split('').forEach((ch, i) => {
    const lockAt = s.k.start + i * s.k.gap
    const locked = f >= lockAt
    const shown = locked || ch === ' ' ? ch : letters[Math.floor(rnd(`fb-${i}-${Math.floor(f / 2)}`) * letters.length)]
    const flap = locked ? ring(f, lockAt, 0.25, 1.5, 1.6) : (F % 2) * 0.18
    const appear = go(f, i * 0.8, i * 0.8 + 3)
    if (appear <= 0) return
    const x = left + i * (cell + gap)
    const y = cy - tileH / 2
    c.save()
    c.globalAlpha *= appear
    c.save()
    c.shadowColor = 'rgba(0,0,0,0.5)'
    c.shadowBlur = 14 * k
    c.shadowOffsetY = 6 * k
    const g = c.createLinearGradient(0, y, 0, y + tileH)
    g.addColorStop(0, '#3a332d')
    g.addColorStop(0.5, '#2a2521')
    g.addColorStop(0.5, '#1f1b18')
    g.addColorStop(1, '#2a2521')
    c.fillStyle = g
    c.beginPath()
    c.roundRect(x, y, cell, tileH, 6 * k)
    c.fill()
    c.restore()
    c.strokeStyle = rgba(s.accent, 0.4)
    c.lineWidth = Math.max(1, k)
    c.beginPath()
    c.roundRect(x, y, cell, tileH, 6 * k)
    c.stroke()
    c.save()
    c.beginPath()
    c.roundRect(x, y, cell, tileH, 6 * k)
    c.clip()
    c.translate(x + cell / 2, cy)
    c.scale(1, 1 - Math.abs(flap))
    word(c, t, shown, 0, 0, cell * 1.15, locked ? t.color : '#bdb4a6', { plain: true })
    c.restore()
    c.fillStyle = 'rgba(0,0,0,0.7)'
    c.fillRect(x, cy - k, cell, 2 * k)
    c.restore()
  })
}

// 09 Z-PUSH
function zPush(s: Scene) {
  const { c, t, f, px, cx, cy } = s
  const k = px / 190
  const far = s.lines[0] || ''
  const near = s.lines.slice(1).join(' ')
  const a = go(f, 2, 20, 0, 1, easeOutExpo)
  const b = go(f, 2 + s.k.gap, 18 + s.k.gap, 0, 1, easeOutExpo)
  const drift = s.k.drift > 0 ? go(f, 10 + s.k.gap, 56 + s.k.gap) : 0
  const lineH = px * 0.95
  const one = (text: string, y: number, z: number, alpha: number, blur: number, color: string) => {
    if (!text || alpha <= 0.003) return
    const sc = 900 / (900 - z) // how big it looks from the camera
    if (sc <= 0 || sc > 40) return
    c.save()
    c.globalAlpha *= alpha
    c.translate(cx, cy)
    c.scale(1 + drift * 0.04, 1 + drift * 0.04)
    c.scale(sc, sc)
    if (blur > 0.3) c.filter = `blur(${blur / sc}px)`
    word(c, t, text, 0, y, px, color)
    c.restore()
  }
  one(far, near ? -lineH / 2 : 0, (1 - a) * -4000 * s.k.depth, a, (1 - a) * 14 * k, t.color)
  one(near, lineH / 2, (1 - b) * Math.min(880, 820 * s.k.depth), Math.min(1, b * 3), (1 - b) * 22 * k, s.accent)
}

// 10 CUBE ROTATE
function cubeRotate(s: Scene) {
  const { c, t, f, px, cx, cy } = s
  const k = px / 200
  const faces = [s.lines[0] || '', s.lines.slice(1).join(' ') || s.lines[0] || '']
  const h = px * 1.1
  const intro = spring(f, 16, 120)
  const roll = spring(f - s.k.hold, 13, 120)
  const a = (((1 - intro) * -90 + roll * 90) * Math.PI) / 180
  const P = 1400 * k
  const face = (text: string, color: string, y: number, z: number, squeeze: number) => {
    if (squeeze <= 0.01) return // turned away
    const sc = P / (P - z)
    c.save()
    c.translate(cx, cy + y * sc)
    c.scale(sc, sc * squeeze)
    word(c, t, text, 0, 0, px, color)
    c.restore()
  }
  face(faces[0], t.color, (-h / 2) * Math.sin(a), (h / 2) * Math.cos(a) - h / 2, Math.cos(a))
  face(faces[1], s.accent, (h / 2) * Math.cos(a), (h / 2) * Math.sin(a) - h / 2, Math.sin(a))
}

// 11 STAMP
function stamp(s: Scene) {
  const { c, t, f, px, cx, cy } = s
  const k = px / 150
  const text = s.lines.join(' ')
  const hit = 9
  const down = go(f, 2, hit, 0, 1, inCubic)
  if (down <= 0) return
  const kick = ring(f, hit, 18 * k * s.k.kick, 2, 2.4)
  const tw = widthOf(c, t, text, px, { spacing: 6 * k })
  const bw = tw + 88 * k + 20 * k
  const bh = px * 0.95 + 40 * k + 20 * k
  const pad = 24 * k
  const stampCv = keep(`stamp|${text}|${px.toFixed(2)}|${t.font}|${t.bold}|${t.italic}|${s.accent}|${s.k.wear}`, bw + pad * 2, bh + pad * 2, (p, cv) => {
  const st = { cv }
  p.strokeStyle = s.accent
  p.lineWidth = 10 * k
  p.strokeRect(pad + 5 * k, pad + 5 * k, bw - 10 * k, bh - 10 * k)
  p.lineWidth = 4 * k
  p.strokeRect(pad - 12 * k, pad - 12 * k, bw + 24 * k, bh + 24 * k)
  word(p, t, text, st.cv.width / 2, st.cv.height / 2 - 2 * k, px, s.accent, { spacing: 6 * k, plain: true })
  // worn ink: bite small bits out of it (always the same bits)
  p.globalCompositeOperation = 'destination-out'
  const specks = Math.round(((st.cv.width * st.cv.height) / (190 * k * k)) * s.k.wear)
  for (let i = 0; i < specks; i++) {
    p.globalAlpha = 0.35 + rnd('sa' + i) * 0.65
    p.beginPath()
    p.ellipse(rnd('sx' + i) * st.cv.width, rnd('sy' + i) * st.cv.height, (1 + rnd('sr' + i) * 4.5) * k, (1 + rnd('sq' + i) * 3) * k, rnd('st' + i) * Math.PI, 0, Math.PI * 2)
    p.fill()
  }
  })
  const st = { cv: stampCv }
  c.save()
  c.globalAlpha *= down
  c.translate(cx + kick, cy + kick * 0.6)
  c.rotate((s.k.angle * Math.PI) / 180)
  const sc = 2.6 - 1.6 * down
  c.scale(sc, sc)
  c.drawImage(st.cv, -st.cv.width / 2, -st.cv.height / 2)
  c.restore()
}

// 12 ENGRAVED
function engraved(s: Scene) {
  const { c, t, f, px, cx, cy } = s
  const k = px / 190
  const text = s.lines[0] || ''
  const sub = s.lines.slice(1).join(' ')
  const type = { spacing: 10 * k, baseline: 'alphabetic' as CanvasTextBaseline, weight: 700 }
  const PW = Math.max(940 * k, widthOf(c, t, text, px, type) + 200 * k)
  const PH = 440 * k
  const M = 70 * k // room for the shadow
  const plate = spring(f, 16, 110)
  const carve = go(f, 6, 18)
  const trace = go(f, 6, 30, 0, 1, inOutQuad)
  const inlay = go(f, 26, 40, 0, 1, outCubic)
  const traceFade = go(f, 36, 46, 1, 0.25)
  const subIn = go(f, 34, 44)
  const sweep = go(f, 42, 60, -0.4, 1.4, easeInOut)
  const textTop = 140 * k
  const baseline = 300 * k
  const pl = spare(0, PW + M * 2, PH + M * 2)
  const p = pl.c
  p.translate(M, M)
  const shape = (inset = 0, r = 22 * k) => {
    p.beginPath()
    p.roundRect(inset, inset, PW - inset * 2, PH - inset * 2, r)
  }
  // steel, brushed grain, bevelled rim, corner screws
  const steel = p.createLinearGradient(0, 0, 0, PH)
  steel.addColorStop(0, '#57534d')
  steel.addColorStop(0.5, '#36332f')
  steel.addColorStop(1, '#4a4641')
  p.save()
  p.shadowColor = 'rgba(0,0,0,0.6)'
  p.shadowBlur = 30 * k
  p.shadowOffsetY = 24 * k
  shape()
  p.fillStyle = steel
  p.fill()
  p.restore()
  p.save()
  shape()
  p.clip()
  for (let i = 0; i < 150; i++) {
    p.fillStyle = rnd('gc' + i) > 0.5 ? `rgba(255,255,255,${0.02 + rnd('ga' + i) * 0.05})` : `rgba(0,0,0,${0.03 + rnd('gb' + i) * 0.08})`
    p.fillRect(0, rnd('gy' + i) * PH, PW, (0.6 + rnd('gh' + i) * 1.6) * k)
  }
  p.restore()
  const bevel = p.createLinearGradient(0, 0, 0, PH)
  bevel.addColorStop(0, '#a8a196')
  bevel.addColorStop(1, '#141311')
  shape(3 * k, 20 * k)
  p.strokeStyle = bevel
  p.lineWidth = 6 * k
  p.stroke()
  shape(26 * k, 10 * k)
  p.strokeStyle = 'rgba(27,26,24,0.7)'
  p.lineWidth = 2 * k
  p.stroke()
  const screw = (x: number, y: number, turn: number) => {
    const g = p.createRadialGradient(x - 4 * k, y - 4 * k, 0, x, y, 11 * k)
    g.addColorStop(0, '#c9c2b6')
    g.addColorStop(1, '#4b4741')
    p.fillStyle = g
    p.strokeStyle = '#151412'
    p.lineWidth = 1.5 * k
    p.beginPath()
    p.arc(x, y, 11 * k, 0, Math.PI * 2)
    p.fill()
    p.stroke()
    p.save()
    p.translate(x, y)
    p.rotate((turn * Math.PI) / 180)
    p.lineWidth = 2.5 * k
    p.beginPath()
    p.moveTo(-7 * k, 0)
    p.lineTo(7 * k, 0)
    p.stroke()
    p.restore()
  }
  screw(48 * k, 48 * k, 20)
  screw(PW - 48 * k, 48 * k, 75)
  screw(48 * k, PH - 48 * k, 130)
  screw(PW - 48 * k, PH - 48 * k, 160)
  // the cut: a lit lower lip, then the dark recess
  setType(p, t, px, type)
  const tx = PW / 2 + 5 * k
  p.globalAlpha = carve * 0.35
  p.fillStyle = '#cfc6b6'
  p.fillText(text, tx, baseline + 3 * k)
  p.globalAlpha = carve * 0.9
  p.fillStyle = '#0f0e0d'
  p.fillText(text, tx, baseline)
  // the graver tracing around each letter
  if (trace > 0) {
    p.globalAlpha = traceFade
    p.strokeStyle = '#f1dfb2'
    p.lineWidth = 2.5 * k
    p.setLineDash([1400 * k, 1400 * k])
    p.lineDashOffset = 1400 * k * (1 - trace)
    p.strokeText(text, tx, baseline)
    p.setLineDash([])
  }
  // gold inlay rising inside the cut
  if (inlay > 0) {
    p.save()
    p.globalAlpha = 1
    p.beginPath()
    p.rect(0, baseline + 10 * k - inlay * (baseline - textTop + 20 * k), PW, PH)
    p.clip()
    const gold = p.createLinearGradient(0, textTop, 0, baseline)
    gold.addColorStop(0, '#f6e6bd')
    gold.addColorStop(0.5, s.accent)
    gold.addColorStop(1, '#8a6a32')
    p.fillStyle = gold
    p.fillText(text, tx, baseline)
    p.restore()
  }
  if (sub && subIn > 0) {
    p.globalAlpha = subIn
    setType(p, t, 36 * k, { spacing: 20 * k, baseline: 'alphabetic', weight: 600, family: '"Segoe UI"' })
    p.fillStyle = s.accent
    p.fillText(sub, PW / 2 + 10 * k, 372 * k)
  }
  p.globalAlpha = 1
  // a light sweeping across the steel
  if (s.k.sweep > 0 && f >= 42 && f <= 61) {
    p.save()
    shape()
    p.clip()
    p.globalCompositeOperation = 'screen'
    p.transform(1, 0, Math.tan((-18 * Math.PI) / 180), 1, 0, 0)
    const x0 = sweep * PW - 160 * k + PH * 0.16
    const sheen = p.createLinearGradient(x0, 0, x0 + 320 * k, 0)
    sheen.addColorStop(0, 'rgba(255,255,255,0)')
    sheen.addColorStop(0.5, 'rgba(255,248,230,0.5)')
    sheen.addColorStop(1, 'rgba(255,255,255,0)')
    p.fillStyle = sheen
    p.fillRect(x0, -40 * k, 320 * k, PH + 80 * k)
    p.restore()
  }
  // the plate tilts into place
  c.save()
  c.globalAlpha *= Math.min(1, plate * 2.5)
  c.translate(cx, cy)
  const sc = 0.88 + Math.min(1.05, plate) * 0.12
  c.scale(sc, sc * Math.cos((Math.max(0, 1 - plate) * s.k.tilt * Math.PI) / 180))
  c.drawImage(pl.cv, -pl.cv.width / 2, -pl.cv.height / 2)
  c.restore()
}

const DRAW: Record<string, (s: Scene) => void> = {
  stomp,
  glitch,
  'split reveal': splitReveal,
  'stencil spray': stencilSpray,
  'word swap': wordSwap,
  'counter roll': counterRoll,
  'stack build': stackBuild,
  'flip board': flipBoard,
  'z-push': zPush,
  'cube rotate': cubeRotate,
  stamp,
  engraved
}

// A preset's settings: the approved values, with the clip's own changes on top.
export function knobsOf(anim: TextAnim): Record<string, number> {
  const preset = findPreset(anim.preset)
  const out: Record<string, number> = {}
  for (const kn of preset?.knobs || []) {
    const v = anim.set?.[kn.id]
    out[kn.id] = typeof v === 'number' && Number.isFinite(v) ? Math.max(kn.min, Math.min(kn.max, v)) : kn.value
  }
  return out
}
const speedOf = (anim: TextAnim) => Math.max(0.1, Math.min(8, anim.speed || 1))
const delayOf = (anim: TextAnim) => Math.max(0, anim.delay || 0)

// How many frames (at 30 a second, at normal speed) a preset takes to finish moving.
function settleFrames(t: TextProps, anim: TextAnim): number {
  const lines = linesOf(t)
  const words = lines.join(' ').split(/\s+/).filter(Boolean).length
  const chars = lines.join(' ').length
  const roll = rollPlan(lines[lines.length - 1] || '')
  const k = knobsOf(anim)
  const frames: Record<string, number> = {
    stomp: 4 + Math.max(0, words - 1) * (k.gap ?? 8) + 7 + 26,
    glitch: (k.length ?? 22) + 28,
    'split reveal': 54 + (k.gap ?? 3),
    'stencil spray': 6 + 3 * Math.max(2, Math.round(k.pass ?? 11)) + 23,
    'word swap': 16 + Math.max(0, (lines.length > 1 ? lines.length - 1 : words) - 1) * (k.hold ?? 13),
    'counter roll': 6 + (k.roll ?? 30) + Math.max(0, roll.count - 1) * (k.gap ?? 5) * roll.tighten,
    'stack build': 3 + lines.length * (k.gap ?? 7) + 55,
    'flip board': (k.start ?? 10) + chars * (k.gap ?? 2.5) + 14,
    'z-push': 58 + (k.gap ?? 10),
    'cube rotate': (k.hold ?? 28) + 60,
    stamp: 9 + 24,
    engraved: 64
  }
  return (frames[anim.preset.toLowerCase()] ?? 60) + 1
}
// Seconds after the clip starts at which the preset has stopped moving (its delay and speed counted in).
export function motionSettle(t: TextProps, anim: TextAnim): number {
  return delayOf(anim) + settleFrames(t, anim) / 30 / speedOf(anim)
}
const playsOut = (anim: TextAnim) => !!anim.out && !findPreset(anim.preset)?.noOut
// Is the title changing at this moment? (While it is not, one picture can stand for many frames.)
export function motionMoving(t: TextProps, anim: TextAnim, local: number, dur: number): boolean {
  if (local < motionSettle(t, anim)) return true
  return playsOut(anim) && local > dur - settleFrames(t, anim) / 30 / speedOf(anim)
}

// Draw an animated text clip as it looks `local` seconds after it starts. `ctx` must be a
// see-through canvas of the frame's size, already cleared.
// dur: how long the clip is, needed when the preset also plays out (backwards) at the end.
export function drawMotionText(ctx: Ctx, W: number, H: number, t: TextProps, anim: TextAnim, local: number, dur = Infinity): void {
  const preset = findPreset(anim.preset)
  const fn = preset && DRAW[preset.name.toLowerCase()]
  const lines = linesOf(t)
  if (!fn || !lines.length) return
  ctx.save()
  if (t.rotation) {
    // the whole animated title is turned around its own place in the frame
    ctx.translate(t.x * W, t.y * H)
    ctx.rotate((t.rotation * Math.PI) / 180)
    ctx.translate(-t.x * W, -t.y * H)
  }
  ctx.globalAlpha = Math.max(0, Math.min(1, t.opacity ?? 1))
  let px = Math.max(4, (t.size / 100) * H)
  // never wider than the frame: long text makes the whole title smaller instead of running off the edges
  const key = preset!.name.toLowerCase()
  const joined = lines.join(' ')
  const widest = (items: string[], opts?: { family?: string; weight?: number; spacing?: number }) => Math.max(1, ...items.map((l) => widthOf(ctx, t, l, px, opts)))
  let natural = widest(lines)
  if (key === 'stomp') natural = widest(joined.split(/\s+/))
  else if (key === 'counter roll') natural = Math.max(widest([lines[lines.length - 1]]), lines[lines.length - 1].length * px * 0.56, lines.length > 1 ? (widest([lines.slice(0, -1).join(' ')], { spacing: px * 0.062 }) * 80) / 260 : 0)
  else if (key === 'stack build') natural = widest(lines) + px * 0.75
  else if (key === 'stamp') natural = widest([joined], { spacing: px * 0.04 }) + px * 1.1
  else if (key === 'stencil spray') natural = widest([joined], { family: STENCIL_FAMILY(t), weight: 800, spacing: px * 0.03 }) + px * 0.95
  else if (key === 'engraved') natural = Math.max(px * 4.95, widest([lines[0]], { weight: 700, spacing: px * 0.05 }) + px * 1.15)
  else if (key === 'flip board') natural = 0 // sizes its own tiles to the frame
  const room = W * (['stamp', 'stencil spray', 'engraved', 'stack build'].includes(key) ? 0.9 : 0.94)
  if (natural > room) px *= room / natural
  fn({
    c: ctx,
    W,
    H,
    t,
    // The preset's own clock, in frames at 30 a second: it starts after the delay, runs at the chosen
    // speed, and, when "play it out" is on, runs backwards towards the end of the clip.
    // Snapped to a thousandth of a frame, so a hair's difference in the time can never change what is drawn.
    f: Math.round(Math.max(0, Math.min(local - delayOf(anim), playsOut(anim) ? dur - local : Infinity)) * 30 * speedOf(anim) * 1000) / 1000,
    k: knobsOf(anim),
    px,
    cx: t.x * W,
    cy: t.y * H,
    accent: anim.accent || preset!.accent,
    second: anim.second || MAROON,
    lines
  })
  ctx.restore()
}

// A see-through canvas of the frame's size with the animated text on it (reused from call to call).
let stage: HTMLCanvasElement | null = null
export function motionFrame(W: number, H: number, t: TextProps, anim: TextAnim, local: number, dur = Infinity): HTMLCanvasElement {
  stage ||= document.createElement('canvas')
  if (stage.width !== W || stage.height !== H) {
    stage.width = W
    stage.height = H
  }
  const ctx = stage.getContext('2d')!
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, W, H)
  drawMotionText(ctx, W, H, t, anim, local, dur)
  return stage
}
