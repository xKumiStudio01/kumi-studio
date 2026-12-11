// How a transition looks in the preview. Two finished pictures (the clip going out, A, and the
// clip coming in, B, each on a see-through sheet the size of the frame) are joined according to
// how far the transition has got (u: 0 at its start, 1 at its end). The formulas are the ones
// ffmpeg's xfade filter uses for the export (its "progress" runs the other way: p = 1 - u), so
// the two match.
import { cleanTransition, Transition } from '../../shared/transitions'

type Sheet = HTMLCanvasElement
const smooth = (lo: number, hi: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}
const STOPS = 16

// a + b where each is first cut out by a mask: `mask(g)` fills the gradient that says how much of B shows
function mixByMask(out: CanvasRenderingContext2D, W: number, H: number, A: Sheet, B: Sheet, s1: Sheet, s2: Sheet, paintB: (c: CanvasRenderingContext2D, weight: (w: number) => string) => void): void {
  for (const [sheet, src, isB] of [
    [s1, A, false],
    [s2, B, true]
  ] as [Sheet, Sheet, boolean][]) {
    const c = sheet.getContext('2d')!
    c.globalCompositeOperation = 'source-over'
    c.clearRect(0, 0, W, H)
    c.drawImage(src, 0, 0)
    c.globalCompositeOperation = 'destination-in'
    // B is kept where the mask is solid; A where it is clear
    paintB(c, (w) => `rgba(0,0,0,${(isB ? w : 1 - w).toFixed(4)})`)
    c.globalCompositeOperation = 'source-over'
  }
  out.save()
  out.globalCompositeOperation = 'lighter'
  out.drawImage(s1, 0, 0)
  out.drawImage(s2, 0, 0)
  out.restore()
}

// Draw the joined picture onto `ctx` (whatever is already there, the tracks below, stays under it).
// tmp: three spare sheets of the frame's size.
export function drawTransition(ctx: CanvasRenderingContext2D, W: number, H: number, A: Sheet, B: Sheet, tr: Transition, u: number, tmp: [Sheet, Sheet, Sheet]): void {
  const t = cleanTransition(tr)
  const p = 1 - Math.max(0, Math.min(1, u)) // xfade's progress
  const [s0, s1, s2] = tmp
  const c0 = s0.getContext('2d')!
  c0.globalCompositeOperation = 'source-over'
  c0.globalAlpha = 1
  c0.clearRect(0, 0, W, H)

  if (t.kind === 'dipBlack' || t.kind === 'dipWhite') {
    // the old clip gives way to the colour early, the new clip comes out of it late
    const sa = smooth(0.8, 1, p)
    const sb = smooth(0.2, 1, p)
    const wA = sa * p
    const wB = (1 - sb) * (1 - p)
    c0.globalCompositeOperation = 'lighter'
    c0.globalAlpha = wA
    c0.drawImage(A, 0, 0)
    c0.globalAlpha = wB
    c0.drawImage(B, 0, 0)
    c0.globalAlpha = Math.max(0, 1 - wA - wB)
    c0.fillStyle = t.kind === 'dipWhite' ? '#fff' : '#000'
    c0.fillRect(0, 0, W, H)
  } else if (t.kind === 'push') {
    const d = t.dir === 'left' || t.dir === 'right' ? (1 - p) * W : (1 - p) * H
    if (t.dir === 'left') {
      c0.drawImage(A, -d, 0)
      c0.drawImage(B, W - d, 0)
    } else if (t.dir === 'right') {
      c0.drawImage(A, d, 0)
      c0.drawImage(B, d - W, 0)
    } else if (t.dir === 'up') {
      c0.drawImage(A, 0, -d)
      c0.drawImage(B, 0, H - d)
    } else {
      c0.drawImage(A, 0, d)
      c0.drawImage(B, 0, d - H)
    }
  } else if (t.kind === 'wipe' && !t.soft) {
    // a hard line: each side shows one clip only
    const part = (src: Sheet, x: number, y: number, w: number, h: number) => {
      if (w <= 0 || h <= 0) return
      c0.save()
      c0.beginPath()
      c0.rect(x, y, w, h)
      c0.clip()
      c0.drawImage(src, 0, 0)
      c0.restore()
    }
    if (t.dir === 'left') {
      const z = Math.floor(W * p) + 1 // B where x > W * p
      part(A, 0, 0, z, H)
      part(B, z, 0, W - z, H)
    } else if (t.dir === 'right') {
      const z = Math.floor(W * (1 - p)) + 1 // A where x > W * (1 - p)
      part(B, 0, 0, z, H)
      part(A, z, 0, W - z, H)
    } else if (t.dir === 'up') {
      const z = Math.floor(H * p) + 1
      part(A, 0, 0, W, z)
      part(B, 0, z, W, H - z)
    } else {
      const z = Math.floor(H * (1 - p)) + 1
      part(B, 0, 0, W, z)
      part(A, 0, z, W, H - z)
    }
  } else if (t.kind === 'wipe') {
    // a soft edge: how much of B shows runs smoothly from 0 to 1 across one frame width, sliding along
    const horizontal = t.dir === 'left' || t.dir === 'right'
    const size = horizontal ? W : H
    const flip = t.dir === 'right' || t.dir === 'down'
    mixByMask(c0, W, H, A, B, s1, s2, (c, weight) => {
      // along the axis: B's share = smooth(1 + c - 2p), c = 0..1 (mirrored for right / down)
      const from = (2 * p - 1) * size
      const to = 2 * p * size
      const g = horizontal ? c.createLinearGradient(flip ? W - from : from, 0, flip ? W - to : to, 0) : c.createLinearGradient(0, flip ? H - from : from, 0, flip ? H - to : to)
      for (let k = 0; k <= STOPS; k++) g.addColorStop(k / STOPS, weight(smooth(0, 1, k / STOPS)))
      c.fillStyle = g
      c.fillRect(0, 0, W, H)
    })
  } else if (t.kind === 'circle') {
    const z = Math.hypot(W / 2, H / 2)
    const closing = t.dir === 'close'
    const pp = ((closing ? 1 - p : p) - 0.5) * 3
    mixByMask(c0, W, H, A, B, s1, s2, (c, weight) => {
      // at distance r from the middle: opening, A's share is smooth(r / z + pp); closing, B's share is
      const g = c.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, z)
      for (let k = 0; k <= STOPS * 2; k++) {
        const r = k / (STOPS * 2)
        const s = smooth(0, 1, r + pp)
        g.addColorStop(r, weight(closing ? s : 1 - s))
      }
      c.fillStyle = g
      c.fillRect(0, 0, W, H)
    })
  } else if (t.kind === 'zoom') {
    // the old clip is blown up from its middle, then gives way
    const zf = Math.max(0.0005, smooth(0.5, 1, p))
    const wA = smooth(0, 0.5, p)
    c0.globalCompositeOperation = 'lighter'
    c0.globalAlpha = wA
    // enlarged without smoothing, as the export does it; at the very end it is one single pixel's colour
    const sw = zf * W
    const sh = zf * H
    c0.imageSmoothingEnabled = false
    if (sw < 1.5 || sh < 1.5) c0.drawImage(A, Math.ceil((W - 1) / 2), Math.ceil((H - 1) / 2), 1, 1, 0, 0, W, H)
    else c0.drawImage(A, (W - sw) / 2, (H - sh) / 2, sw, sh, 0, 0, W, H)
    c0.imageSmoothingEnabled = true
    c0.globalAlpha = 1 - wA
    c0.drawImage(B, 0, 0)
  } else {
    // a plain cross dissolve
    c0.globalCompositeOperation = 'lighter'
    c0.globalAlpha = p
    c0.drawImage(A, 0, 0)
    c0.globalAlpha = 1 - p
    c0.drawImage(B, 0, 0)
  }
  c0.globalAlpha = 1
  c0.globalCompositeOperation = 'source-over'
  ctx.drawImage(s0, 0, 0)
}
