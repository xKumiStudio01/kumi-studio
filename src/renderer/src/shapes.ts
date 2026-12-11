// Shape clips: rectangles, circles, triangles and lines, filled with a color or a gradient.
// Like titles, the editor draws them itself: the preview on the picture, the export as pictures
// made by the same function, so both match. Everything about a shape is plain data on the clip
// (see ShapeProps in project.ts), and the animated parts are ordinary keyframes.
import type { Key, KeyProp, ShapeProps } from '../../shared/project'
import { DEFAULT_SHAPE } from '../../shared/project'

const rgba = (hex: string, a: number) => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '')
  return m ? `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${Math.max(0, Math.min(1, a))})` : hex
}

// Where the middle of the shape is, given that x / y name its anchor (its centre, or the middle of one edge).
function centreOffset(s: ShapeProps, pw: number, ph: number): [number, number] {
  switch (s.anchor) {
    case 'left':
      return [pw / 2, 0]
    case 'right':
      return [-pw / 2, 0]
    case 'top':
      return [0, ph / 2]
    case 'bottom':
      return [0, -ph / 2]
    default:
      return [0, 0]
  }
}

export function drawShape(ctx: CanvasRenderingContext2D, W: number, H: number, s: ShapeProps): void {
  const pw = Math.max(0, s.w * W)
  const ph = Math.max(0, s.h * H)
  if (pw < 0.01 || (ph < 0.01 && s.type !== 'line')) return
  const [ox, oy] = centreOffset(s, pw, ph)
  ctx.save()
  ctx.globalAlpha *= Math.max(0, Math.min(1, s.opacity ?? 1))
  ctx.translate(s.x * W, s.y * H)
  if (s.rotation) ctx.rotate((s.rotation * Math.PI) / 180)
  ctx.translate(ox, oy)

  // the color: plain, or a gradient across the shape
  let paint: string | CanvasGradient = rgba(s.fill, s.fillAlpha ?? 1)
  if (s.gradient === 'linear') {
    const a = ((s.angle || 0) * Math.PI) / 180
    const L = Math.abs((pw / 2) * Math.cos(a)) + Math.abs((ph / 2) * Math.sin(a)) || 1
    const g = ctx.createLinearGradient(-L * Math.cos(a), -L * Math.sin(a), L * Math.cos(a), L * Math.sin(a))
    g.addColorStop(0, rgba(s.fill, s.fillAlpha ?? 1))
    g.addColorStop(1, rgba(s.fill2, s.fill2Alpha ?? 1))
    paint = g
  } else if (s.gradient === 'radial') {
    // drawn on a circle and squeezed to the shape, so it follows a wide or tall shape
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    g.addColorStop(0, rgba(s.fill, s.fillAlpha ?? 1))
    g.addColorStop(1, rgba(s.fill2, s.fill2Alpha ?? 1))
    paint = g
  }
  const fillPath = () => {
    if (s.gradient === 'radial') {
      // drawn on a circle and squeezed to the shape, so it follows a wide or tall shape
      // (a rectangle's gradient reaches its corners, a circle's its edge)
      const reach = s.type === 'ellipse' ? 1 : Math.SQRT2
      ctx.save()
      ctx.clip()
      ctx.scale((pw / 2) * reach, (ph / 2) * reach)
      ctx.fillStyle = paint
      ctx.fillRect(-1, -1, 2, 2)
      ctx.restore()
    } else {
      ctx.fillStyle = paint
      ctx.fill()
    }
  }

  if (s.type === 'line') {
    // a line runs the shape's width; its height is how thick it is
    const thick = Math.max(1, ph)
    ctx.beginPath()
    const cap = s.radius > 0 ? thick / 2 : 0
    ctx.moveTo(-pw / 2 + cap, 0)
    ctx.lineTo(pw / 2 - cap, 0)
    ctx.lineWidth = thick
    ctx.lineCap = s.radius > 0 ? 'round' : 'butt'
    ctx.strokeStyle = s.gradient === 'radial' ? rgba(s.fill, s.fillAlpha ?? 1) : paint
    ctx.stroke()
    ctx.restore()
    return
  }
  ctx.beginPath()
  if (s.type === 'ellipse') ctx.ellipse(0, 0, pw / 2, ph / 2, 0, 0, Math.PI * 2)
  else if (s.type === 'triangle') {
    ctx.moveTo(0, -ph / 2)
    ctx.lineTo(pw / 2, ph / 2)
    ctx.lineTo(-pw / 2, ph / 2)
    ctx.closePath()
  } else ctx.roundRect(-pw / 2, -ph / 2, pw, ph, Math.max(0, Math.min(1, s.radius || 0)) * (Math.min(pw, ph) / 2))
  if (!s.noFill) fillPath()
  if (s.strokeWidth > 0) {
    ctx.lineWidth = (s.strokeWidth / 100) * H
    ctx.lineJoin = 'round'
    ctx.strokeStyle = s.stroke
    ctx.stroke()
  }
  ctx.restore()
}

// The box around a shape as fractions of the frame (its turn is ignored), for selecting and dragging it.
export function shapeBounds(s: ShapeProps): { x: number; y: number; w: number; h: number } {
  const h = s.type === 'line' ? Math.max(s.h, 0.02) : s.h
  let x = s.x - s.w / 2
  let y = s.y - h / 2
  if (s.anchor === 'left') x = s.x
  else if (s.anchor === 'right') x = s.x - s.w
  else if (s.anchor === 'top') y = s.y
  else if (s.anchor === 'bottom') y = s.y - h
  return { x, y, w: s.w, h }
}

// A see-through picture of the shape at the frame's size (reused from call to call).
let sheet: HTMLCanvasElement | null = null
export function shapeFrame(W: number, H: number, s: ShapeProps): HTMLCanvasElement {
  sheet ||= document.createElement('canvas')
  if (sheet.width !== W || sheet.height !== H) {
    sheet.width = W
    sheet.height = H
  }
  const ctx = sheet.getContext('2d')!
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.clearRect(0, 0, W, H)
  drawShape(ctx, W, H, s)
  return sheet
}

// ---------------- ready-made shapes ----------------
// Starting points, nothing more: every value (and every keyframe) can be changed afterwards in the Clip tab.
export interface ShapePreset {
  name: string
  what: string
  shape: Partial<ShapeProps>
  keys?: Partial<Record<KeyProp, Key[]>> // times are seconds from the start of the clip
  duration?: number
  fadeIn?: number
  fadeOut?: number
  round?: boolean // made as wide as it is tall in pixels (a true circle or square) whatever the frame's shape
}
export const SHAPE_PRESETS: ShapePreset[] = [
  { name: 'Rectangle', what: 'A plain box.', shape: { type: 'rect', w: 0.5, h: 0.14 } },
  { name: 'Circle', what: 'A round dot. Use Square in the Clip tab to keep it round.', shape: { type: 'ellipse', w: 0.3, h: 0.3 }, round: true },
  { name: 'Line', what: 'A straight line.', shape: { type: 'line', w: 0.6, h: 0.006 } },
  { name: 'Triangle', what: 'A triangle, pointing up.', shape: { type: 'triangle', w: 0.3, h: 0.16 } },
  {
    name: 'Lower-third bar',
    what: 'A dark bar that wipes in from the left, to sit behind a name.',
    shape: { type: 'rect', anchor: 'left', x: 0.05, y: 0.82, w: 0.62, h: 0.075, fill: '#12100E', fillAlpha: 0.86, radius: 0.15 },
    keys: { w: [{ t: 0, v: 0, ease: 'out' }, { t: 0.4, v: 0.62 }] },
    fadeOut: 0.3
  },
  {
    name: 'Underline',
    what: 'A thin line that draws itself from left to right.',
    shape: { type: 'line', anchor: 'left', x: 0.2, y: 0.56, w: 0.6, h: 0.006, fill: '#C79A4E', radius: 1 },
    keys: { w: [{ t: 0, v: 0, ease: 'inout' }, { t: 0.5, v: 0.6 }] }
  },
  {
    name: 'Bottom gradient',
    what: 'Darkens the bottom of the picture so titles and captions read clearly.',
    shape: { type: 'rect', x: 0.5, y: 0.75, w: 1, h: 0.5, gradient: 'linear', angle: 90, fill: '#000000', fillAlpha: 0, fill2: '#000000', fill2Alpha: 0.85 },
    fadeIn: 0.3,
    fadeOut: 0.3
  },
  {
    name: 'Vignette',
    what: 'Darkens the corners of the picture.',
    shape: { type: 'rect', x: 0.5, y: 0.5, w: 1, h: 1, gradient: 'radial', fill: '#000000', fillAlpha: 0, fill2: '#000000', fill2Alpha: 0.75 }
  },
  { name: 'Color background', what: 'A solid color over the whole frame (put it on a track under your titles).', shape: { type: 'rect', x: 0.5, y: 0.5, w: 1, h: 1, fill: '#12100E' } },
  {
    name: 'Pop-in badge',
    what: 'A circle that pops in with a little overshoot.',
    shape: { type: 'ellipse', x: 0.8, y: 0.2, w: 0.22, h: 0.22, fill: '#C2413A' },
    round: true,
    keys: { scale: [{ t: 0, v: 0, ease: 'out' }, { t: 0.22, v: 1.12, ease: 'inout' }, { t: 0.36, v: 1 }] }
  }
]
export const findShapePreset = (name?: string) => SHAPE_PRESETS.find((p) => p.name.toLowerCase() === String(name || '').trim().toLowerCase())
export const shapeFrom = (preset?: ShapePreset): ShapeProps => ({ ...DEFAULT_SHAPE, ...(preset?.shape || {}) })
