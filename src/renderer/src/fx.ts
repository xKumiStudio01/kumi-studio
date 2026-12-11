// Effects in the preview. The numbers come from shared/fx.ts (the export uses the same ones);
// here they become browser filters:
//   - temperature / tint / exposure / blacks / midtones and the color wheels: an SVG filter (two colour transfer steps)
//   - brightness / contrast / saturation: the browser's own filter functions
//   - sharpen: an SVG 3 x 3 convolution; blur: the browser's blur, on a copy of the picture whose
//     edge pixels are repeated outwards first (so the edges do not go dark)
import type { ClipColor } from '../../shared/project'
import { slidersNeutral } from '../../shared/project'
import { blurMargin, blurSigma, ClipFx, gradeOf, isNeutralFx, sharpenKernel } from '../../shared/fx'

const NS = 'http://www.w3.org/2000/svg'
let defs: SVGDefsElement | null = null
const made = new Map<string, string>() // settings -> the id of the filter made for them
let counter = 0
function holder(): SVGDefsElement {
  if (defs) return defs
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('width', '0')
  svg.setAttribute('height', '0')
  svg.style.position = 'absolute'
  defs = document.createElementNS(NS, 'defs')
  svg.appendChild(defs)
  document.body.appendChild(svg)
  return defs
}
function filterFor(key: string, build: (f: SVGFilterElement) => void): string {
  const have = made.get(key)
  if (have) return have
  // dragging a slider makes many of these: the oldest ones go
  if (made.size > 300) {
    const [oldKey, oldId] = made.entries().next().value as [string, string]
    made.delete(oldKey)
    document.getElementById(oldId)?.remove()
  }
  const f = document.createElementNS(NS, 'filter')
  const id = `vfx${counter++}`
  f.setAttribute('id', id)
  f.setAttribute('color-interpolation-filters', 'sRGB') // work on the picture's own values, as ffmpeg does
  f.setAttribute('x', '0')
  f.setAttribute('y', '0')
  f.setAttribute('width', '100%')
  f.setAttribute('height', '100%')
  build(f)
  holder().appendChild(f)
  made.set(key, id)
  return id
}
const el = (name: string, attrs: Record<string, string | number>) => {
  const e = document.createElementNS(NS, name)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v))
  return e
}

// The whole colour correction of a clip as a canvas filter string ('' = nothing to do).
export function colorFilter(c?: ClipColor | null): string {
  if (!c) return ''
  const parts: string[] = []
  const g = gradeOf(c)
  if (!g.plain) {
    // (each of red, green and blue has its own numbers: that is how the color wheels tint one part of the picture)
    const id = filterFor(`g:${g.gain.join(',')}:${g.lift.join(',')}:${g.exponent.join(',')}`, (f) => {
      const gains = el('feComponentTransfer', {})
      const curve = el('feComponentTransfer', {})
      ;['R', 'G', 'B'].forEach((ch, i) => {
        gains.appendChild(el(`feFunc${ch}`, { type: 'linear', slope: g.gain[i], intercept: 0 }))
        curve.appendChild(el(`feFunc${ch}`, { type: 'gamma', amplitude: 1 - g.lift[i], exponent: g.exponent[i], offset: g.lift[i] }))
      })
      f.appendChild(gains)
      f.appendChild(curve)
    })
    parts.push(`url(#${id})`)
  }
  if (!slidersNeutral({ ...c, temperature: 0, tint: 0, exposure: 0, gamma: 1, blacks: 0, wheels: undefined })) parts.push(`brightness(${c.brightness}) contrast(${c.contrast}) saturate(${c.saturation})`)
  return parts.join(' ')
}

function sharpenFilter(amount: number): string {
  const k = sharpenKernel(amount)
  const id = filterFor(`s:${k.ints.join(',')}`, (f) => {
    f.appendChild(el('feConvolveMatrix', { order: 3, kernelMatrix: k.ints.map((v) => v / k.divisor).join(' '), divisor: 1, bias: 0, edgeMode: 'duplicate', preserveAlpha: 'true' }))
  })
  return `url(#${id})`
}

// spare canvases for the sharpened / blurred copies (they keep their size between frames)
const pool: HTMLCanvasElement[] = []
function sheet(i: number, w: number, h: number): HTMLCanvasElement {
  while (pool.length <= i) pool.push(document.createElement('canvas'))
  const s = pool[i]
  if (s.width !== w || s.height !== h) {
    s.width = w
    s.height = h
  } else s.getContext('2d')!.clearRect(0, 0, w, h)
  return s
}

// The part (sx, sy, sw, sh) of a picture, sharpened and blurred as the clip asks, at its own size.
// srcH: the height the blur is measured against. slot: which set of spare canvases to use (two
// clips can be on screen at once). Returns null when the clip has no such effect.
export function processed(src: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, fx: ClipFx | undefined | null, srcH: number, slot = 0): HTMLCanvasElement | null {
  if (isNeutralFx(fx)) return null
  const w = Math.max(2, Math.round(sw))
  const h = Math.max(2, Math.round(sh))
  const base = slot * 3
  // the piece itself, sharpened if asked
  const a = sheet(base, w, h)
  const ac = a.getContext('2d')!
  ac.filter = fx!.sharpen ? sharpenFilter(fx!.sharpen) : 'none'
  ac.drawImage(src, sx, sy, sw, sh, 0, 0, w, h)
  ac.filter = 'none'
  if (!fx!.blur) return a
  // blur: first a copy with its edge pixels repeated outwards, then that copy blurred
  const sigma = blurSigma(fx!.blur, srcH)
  const m = blurMargin(sigma)
  const b = sheet(base + 1, w + 2 * m, h + 2 * m)
  const bc = b.getContext('2d')!
  bc.imageSmoothingEnabled = false
  bc.drawImage(a, m, m)
  bc.drawImage(a, 0, 0, 1, h, 0, m, m, h) // left
  bc.drawImage(a, w - 1, 0, 1, h, w + m, m, m, h) // right
  bc.drawImage(b, 0, m, w + 2 * m, 1, 0, 0, w + 2 * m, m) // top, corners included
  bc.drawImage(b, 0, m + h - 1, w + 2 * m, 1, 0, m + h, w + 2 * m, m) // bottom, corners included
  const out = sheet(base + 2, w, h)
  const oc = out.getContext('2d')!
  oc.filter = `blur(${sigma}px)`
  oc.drawImage(b, -m, -m)
  oc.filter = 'none'
  return out
}
