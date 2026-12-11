// A mask: the part of a clip that shows, or the part its effects apply to (see `scope`). Plain data
// on the clip (clip.mask; missing = all of it).
//
// The mask belongs to the clip's own picture: for a video or a photo that is the part of the file
// that is used (after cropping), so the mask moves, sizes and turns with the clip. For a title, a
// shape and an adjustment layer it is the whole frame.
//
// It is drawn ONCE, as a small picture (renderer/mask.ts), and that same picture is used by the
// preview and handed to the export, so the two agree on every soft edge.
//
// Three shapes: a rectangle and an ellipse (placed with x, y, w, h and turned), and "path": a shape
// drawn by hand, its corners listed in `points`.
export type MaskShape = 'rect' | 'ellipse' | 'path'
export interface ClipMask {
  shape: MaskShape
  x: number // centre, as a fraction of the picture (0.5 = middle). For a drawn shape: the middle of its corners.
  y: number
  w: number // width and height, as fractions of the picture's width and height
  h: number
  rotation?: number // degrees clockwise, around the mask's own centre (rectangle and ellipse)
  round?: number // rectangle only: 0 = square corners, 1 = fully rounded ends
  feather?: number // how soft the edge is, as a percent of the picture's height (0 = a hard edge)
  invert?: boolean // show everything EXCEPT the shape
  points?: [number, number][] // a drawn shape: its corners in order, as fractions of the picture
  smooth?: boolean // a drawn shape: round its corners off into curves
  // What the mask does on a video or picture clip. Missing: it CUTS the clip to the shape (only
  // that part shows). 'effects': the whole clip shows, and its sharpen / blur, LUTs and colour
  // apply only inside the shape (outside it with invert): blur the edges, darken them, blur one
  // spot. On a title or shape it always cuts; on an adjustment layer it always limits the change.
  scope?: 'effects'
}
// A mask that limits the clip's effects to its shape instead of cutting the clip.
export const limitsEffects = (m?: ClipMask | null): boolean => m?.scope === 'effects'
export const DEFAULT_MASK: ClipMask = { shape: 'rect', x: 0.5, y: 0.5, w: 0.5, h: 0.5 }
export const MASK_LIMITS = {
  x: [-0.5, 1.5] as [number, number],
  y: [-0.5, 1.5] as [number, number],
  w: [0.01, 3] as [number, number],
  h: [0.01, 3] as [number, number],
  rotation: [-180, 180] as [number, number],
  round: [0, 1] as [number, number],
  feather: [0, 30] as [number, number]
}
export const MAX_MASK_POINTS = 48
const num = (v: unknown, [lo, hi]: [number, number], dflt: number) => (typeof v === 'number' && isFinite(v) ? Math.max(lo, Math.min(hi, v)) : dflt)
const r4 = (x: number) => Math.round(x * 10000) / 10000

// The corners of a drawn shape from anything: numbers inside the picture's reach, no corner twice
// in a row, at most MAX_MASK_POINTS. null: fewer than three are left.
export function cleanPoints(list: unknown): [number, number][] | null {
  if (!Array.isArray(list)) return null
  const out: [number, number][] = []
  for (const p of list) {
    if (!Array.isArray(p) || p.length < 2) continue
    const x = Number(p[0])
    const y = Number(p[1])
    if (!isFinite(x) || !isFinite(y)) continue
    const q: [number, number] = [r4(Math.max(-0.5, Math.min(1.5, x))), r4(Math.max(-0.5, Math.min(1.5, y)))]
    const last = out[out.length - 1]
    if (last && Math.abs(last[0] - q[0]) < 0.002 && Math.abs(last[1] - q[1]) < 0.002) continue
    out.push(q)
  }
  if (out.length > 1 && Math.abs(out[0][0] - out[out.length - 1][0]) < 0.002 && Math.abs(out[0][1] - out[out.length - 1][1]) < 0.002) out.pop()
  return out.length >= 3 ? out.slice(0, MAX_MASK_POINTS) : null
}

// A tidy mask from anything: every number inside its range, nothing stored that is at its default.
export function cleanMask(m: Partial<ClipMask> | null | undefined): ClipMask | null {
  if (!m || (m.shape !== 'rect' && m.shape !== 'ellipse' && m.shape !== 'path')) return null
  const out: ClipMask = {
    shape: m.shape,
    x: r4(num(m.x, MASK_LIMITS.x, 0.5)),
    y: r4(num(m.y, MASK_LIMITS.y, 0.5)),
    w: r4(num(m.w, MASK_LIMITS.w, 0.5)),
    h: r4(num(m.h, MASK_LIMITS.h, 0.5))
  }
  const feather = num(m.feather, MASK_LIMITS.feather, 0)
  if (m.shape === 'path') {
    // drawn by hand; with no corners given, it starts as the box the mask had
    const hw = out.w / 2
    const hh = out.h / 2
    const points = cleanPoints(m.points) || [
      [r4(out.x - hw), r4(out.y - hh)],
      [r4(out.x + hw), r4(out.y - hh)],
      [r4(out.x + hw), r4(out.y + hh)],
      [r4(out.x - hw), r4(out.y + hh)]
    ]
    out.points = points
    // x, y, w, h follow the corners (so going back to a rectangle starts from the same place)
    const xs = points.map((p) => p[0])
    const ys = points.map((p) => p[1])
    out.x = r4((Math.min(...xs) + Math.max(...xs)) / 2)
    out.y = r4((Math.min(...ys) + Math.max(...ys)) / 2)
    out.w = r4(Math.max(0.01, Math.max(...xs) - Math.min(...xs)))
    out.h = r4(Math.max(0.01, Math.max(...ys) - Math.min(...ys)))
    if (m.smooth) out.smooth = true
  } else {
    const rotation = num(m.rotation, MASK_LIMITS.rotation, 0)
    const round = num(m.round, MASK_LIMITS.round, 0)
    if (rotation) out.rotation = Math.round(rotation * 10) / 10
    if (round && m.shape === 'rect') out.round = Math.round(round * 100) / 100
  }
  if (feather) out.feather = Math.round(feather * 100) / 100
  if (m.invert) out.invert = true
  if (m.scope === 'effects') out.scope = 'effects'
  return out
}

// The size of the mask's picture for a clip picture pw x ph: the same shape, 1280 on its long side
// at most (a mask is smooth, it does not need every pixel).
// moving: a mask with keyframes needs a picture per frame, so each one is smaller (640).
export function maskRaster(pw: number, ph: number, moving = false): [number, number] {
  const k = Math.min(1, (moving ? 640 : 1280) / Math.max(pw, ph, 1))
  return [Math.max(2, Math.round(pw * k)), Math.max(2, Math.round(ph * k))]
}

// A drawn shape with its corners rounded off: each corner pulls the line towards it, and the line
// passes through the middle of every side. Returned as curve pieces [from, corner, to] (in the
// units the corners are given in), one per corner; drawn with a quadratic curve each.
export function smoothPieces(pts: [number, number][]): [[number, number], [number, number], [number, number]][] {
  const n = pts.length
  const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  return pts.map((p, i) => [mid(pts[(i + n - 1) % n], p), p, mid(p, pts[(i + 1) % n])])
}

// The outline of the mask as points, in fractions of the picture (for drawing it over the viewer).
// corners: the dots to drag: the four corners of the box around a rectangle or ellipse (turned
// with it), or the corners of a drawn shape.
export function maskOutline(m: ClipMask, pw: number, ph: number): { points: [number, number][]; corners: [number, number][] } {
  if (m.shape === 'path' && m.points) {
    if (!m.smooth) return { points: m.points, corners: m.points }
    const points: [number, number][] = []
    for (const [a, c, b] of smoothPieces(m.points)) {
      for (let k = 0; k < 10; k++) {
        const t = k / 10
        points.push([(1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]])
      }
    }
    return { points, corners: m.points }
  }
  const cx = m.x * pw
  const cy = m.y * ph
  const hw = (m.w * pw) / 2
  const hh = (m.h * ph) / 2
  const a = ((m.rotation || 0) * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  const at = (x: number, y: number): [number, number] => [(cx + x * cos - y * sin) / pw, (cy + x * sin + y * cos) / ph]
  const corners = [at(-hw, -hh), at(hw, -hh), at(hw, hh), at(-hw, hh)]
  if (m.shape === 'rect') return { points: corners, corners }
  const points: [number, number][] = []
  for (let i = 0; i < 64; i++) {
    const t = (i / 64) * Math.PI * 2
    points.push(at(Math.cos(t) * hw, Math.sin(t) * hh))
  }
  return { points, corners }
}

// Fewer corners for a line drawn freehand: the corners that matter are kept, so the outline stays
// within `eps` of what was drawn (the points and eps in the same units).
export function simplifyPath(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length < 3) return pts
  const keep = new Uint8Array(pts.length)
  keep[0] = keep[pts.length - 1] = 1
  const stack: [number, number][] = [[0, pts.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    const [ax, ay] = pts[a]
    const dx = pts[b][0] - ax
    const dy = pts[b][1] - ay
    const len = Math.hypot(dx, dy)
    let worst = 0
    let at = -1
    for (let i = a + 1; i < b; i++) {
      // how far this point is from the straight line a..b (from a itself, when a and b are the same spot)
      const d = len < 1e-9 ? Math.hypot(pts[i][0] - ax, pts[i][1] - ay) : Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / len
      if (d > worst) {
        worst = d
        at = i
      }
    }
    if (at > 0 && worst > eps) {
      keep[at] = 1
      stack.push([a, at], [at, b])
    }
  }
  return pts.filter((_, i) => keep[i])
}
