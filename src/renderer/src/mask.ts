// Masks in the editor: the mask's picture (white where the clip shows, see-through where it does
// not), used by the preview and handed to the export as a PNG, so both use the very same pixels.
import { ClipMask, maskRaster, smoothPieces } from '../../shared/mask'
import { placement } from '../../shared/motion'
import type { Clip, Project, TextPicture } from '../../shared/project'
import { isDrawn, projectDuration } from '../../shared/project'
import { clipBlends, clipWindow } from '../../shared/motion'
import { hasMaskKeys, maskAt } from '../../shared/keys'

// Draw the mask for a clip picture pw x ph onto a canvas of its own (maskRaster in size).
// moving: the mask has keyframes, so its pictures are the smaller kind (see maskRaster).
export function drawMask(m: ClipMask, pw: number, ph: number, into?: HTMLCanvasElement, moving = false): HTMLCanvasElement {
  const [w, h] = maskRaster(pw, ph, moving)
  const cv = into || document.createElement('canvas')
  cv.width = w
  cv.height = h
  const ctx = cv.getContext('2d')!
  ctx.clearRect(0, 0, w, h)
  const shape = () => {
    if (m.shape === 'path' && m.points) {
      // drawn by hand: straight from corner to corner, or with the corners rounded off
      const pts = m.points.map(([u, v]) => [u * w, v * h] as [number, number])
      ctx.beginPath()
      if (m.smooth) {
        const pieces = smoothPieces(pts)
        ctx.moveTo(pieces[0][0][0], pieces[0][0][1])
        for (const [, c, b] of pieces) ctx.quadraticCurveTo(c[0], c[1], b[0], b[1])
      } else {
        ctx.moveTo(pts[0][0], pts[0][1])
        for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1])
      }
      ctx.closePath()
      ctx.fillStyle = '#fff'
      ctx.fill()
      return
    }
    const mw = Math.max(1, m.w * w)
    const mh = Math.max(1, m.h * h)
    ctx.save()
    ctx.translate(m.x * w, m.y * h)
    if (m.rotation) ctx.rotate((m.rotation * Math.PI) / 180)
    ctx.beginPath()
    if (m.shape === 'ellipse') ctx.ellipse(0, 0, mw / 2, mh / 2, 0, 0, Math.PI * 2)
    else {
      const r = Math.max(0, Math.min(1, m.round || 0)) * (Math.min(mw, mh) / 2)
      if (r > 0) ctx.roundRect(-mw / 2, -mh / 2, mw, mh, r)
      else ctx.rect(-mw / 2, -mh / 2, mw, mh)
    }
    ctx.fillStyle = '#fff'
    ctx.fill()
    ctx.restore()
  }
  // the soft edge: the shape blurred, centred on its own edge
  const sigma = ((m.feather || 0) / 100) * h
  if (sigma > 0.2) ctx.filter = `blur(${sigma.toFixed(2)}px)`
  if (m.invert) {
    ctx.filter = 'none'
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    if (sigma > 0.2) ctx.filter = `blur(${sigma.toFixed(2)}px)`
    ctx.globalCompositeOperation = 'destination-out'
    shape()
    ctx.globalCompositeOperation = 'source-over'
  } else shape()
  ctx.filter = 'none'
  return cv
}

// the masks in use, kept between frames (a few; dragging a slider makes many)
const made = new Map<string, HTMLCanvasElement>()
export function maskPicture(m: ClipMask, pw: number, ph: number, moving = false): HTMLCanvasElement {
  const [w, h] = maskRaster(pw, ph, moving)
  const key = `${w}x${h}:${JSON.stringify(m)}`
  const have = made.get(key)
  if (have) return have
  let into: HTMLCanvasElement | undefined
  if (made.size >= 12) {
    const [oldKey, old] = made.entries().next().value as [string, HTMLCanvasElement]
    made.delete(oldKey)
    into = old // reuse the oldest canvas
  }
  const cv = drawMask(m, pw, ph, into, moving)
  made.set(key, cv)
  return cv
}

// spare canvases for the masked copies of a clip's picture
const pool: HTMLCanvasElement[] = []
// The part (sx, sy, sw, sh) of a picture with the mask applied, w x h pixels in size.
// slot: which spare canvas to use (two clips can be on screen at once).
export function masked(src: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, m: ClipMask, w: number, h: number, slot = 0, moving = false): HTMLCanvasElement {
  while (pool.length <= slot) pool.push(document.createElement('canvas'))
  const cv = pool[slot]
  w = Math.max(2, Math.round(w))
  h = Math.max(2, Math.round(h))
  if (cv.width !== w || cv.height !== h) {
    cv.width = w
    cv.height = h
  }
  const ctx = cv.getContext('2d')!
  ctx.globalCompositeOperation = 'source-over'
  ctx.clearRect(0, 0, w, h)
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, w, h)
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(maskPicture(m, sw, sh, moving), 0, 0, w, h)
  ctx.globalCompositeOperation = 'source-over'
  return cv
}

// A mask that limits the EFFECTS: the untouched part (sx, sy, sw, sh) of the clip's picture, with
// the changed and masked copy of it (`cut`, from masked()) laid over it through the clip's colour
// filter. The result is as big as `cut`. slot: which spare canvas to use.
const bases: HTMLCanvasElement[] = []
export function changedInside(plain: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, cut: HTMLCanvasElement, filter: string, slot = 0): HTMLCanvasElement {
  while (bases.length <= slot) bases.push(document.createElement('canvas'))
  const cv = bases[slot]
  if (cv.width !== cut.width || cv.height !== cut.height) {
    cv.width = cut.width
    cv.height = cut.height
  }
  const ctx = cv.getContext('2d')!
  ctx.globalCompositeOperation = 'source-over'
  ctx.clearRect(0, 0, cv.width, cv.height)
  ctx.drawImage(plain, sx, sy, sw, sh, 0, 0, cv.width, cv.height)
  if (filter) ctx.filter = filter
  ctx.drawImage(cut, 0, 0)
  ctx.filter = 'none'
  return cv
}

// The size of the picture a clip's mask is measured against: the used part of its file, or the
// frame for a title, a shape and an adjustment layer. null: not known (the file has no size yet).
export function maskSpace(project: Project, c: Clip): { w: number; h: number } | null {
  const { width: W, height: H } = project.settings
  if (isDrawn(c)) return { w: W, h: H }
  const m = project.media.find((x) => x.id === c.mediaId)
  if (!m?.width || !m.height) return null
  const p = placement(W, H, m.width, m.height, c.transform)
  return { w: p.sw, h: p.sh }
}

// Every mask of the project for the export (clip id -> its picture). A mask that stands still is
// one picture. One that moves is a picture for every frame on which it changes, with how many
// frames each one lasts: the same hand-over an animated title uses. Only the part inside the export
// range is made. tell: called now and then with how many pictures are done.
export async function maskImagesFor(project: Project, range: { start: number; end: number } | null = null, tell?: (made: number) => void): Promise<Record<string, TextPicture>> {
  const out: Record<string, TextPicture> = {}
  const fps = project.settings.fps
  const R0 = range ? range.start : 0
  const R1 = range ? range.end : projectDuration(project)
  const blends = clipBlends(project)
  let made = 0
  for (const c of project.clips) {
    if (!c.mask || c.off) continue
    const space = maskSpace(project, c)
    if (!space) continue
    if (!hasMaskKeys(c)) {
      out[c.id] = drawMask(c.mask, space.w, space.h).toDataURL('image/png')
      continue
    }
    const win = clipWindow(c, blends.get(c.id), R0, R1, fps)
    if (!win) continue
    const images: string[] = []
    const items: { image: number; frames: number }[] = []
    const sheet = document.createElement('canvas')
    let last = ''
    for (let j = 0; j < win.f1 - win.f0; j++) {
      // the mask as it is on this export frame (the very moment the preview shows for it)
      const pose = maskAt(c, R0 + (win.f0 + j) / fps)!
      const key = JSON.stringify(pose)
      if (key === last) {
        items[items.length - 1].frames++
        continue
      }
      last = key
      images.push(drawMask(pose, space.w, space.h, sheet, true).toDataURL('image/png'))
      items.push({ image: images.length - 1, frames: 1 })
      if (++made % 8 === 0) {
        tell?.(made)
        await new Promise((r) => setTimeout(r)) // let the window breathe
      }
    }
    if (images.length) out[c.id] = { images, items }
  }
  return out
}
