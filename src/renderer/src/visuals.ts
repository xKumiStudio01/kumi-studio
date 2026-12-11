// Thumbnails and waveforms of the media, for drawing on timeline clips and in the Media list.
// They are made in the background by the main process (once per file) and kept here while the
// editor is open. Until one arrives, clips are simply drawn plain.
import { useSyncExternalStore } from 'react'
import type { MediaItem } from '../../shared/project'

export interface Visuals {
  img?: HTMLImageElement // one row of thumbnails
  tw: number
  th: number
  count: number
  step: number // seconds of the file between two thumbnails (0 for a still)
  peaks?: Uint8Array // loudness, `rate` values per second, 0..255
  rate: number
}

const cache = new Map<string, Visuals | null>() // by file path
const posters = new Map<string, string | null>()
const asked = new Set<string>()
const listeners = new Set<() => void>()
let version = 0
const bump = () => {
  version++
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
// Re-renders the caller whenever a new thumbnail strip, waveform or poster arrives.
export const useVisualsVersion = () => useSyncExternalStore(subscribe, () => version)

const request = (m: MediaItem) => ({ path: m.path, kind: m.kind, duration: m.duration, width: m.width, height: m.height, hasVideo: m.hasVideo, hasAudio: m.hasAudio })

// The full set for a media file that is on the timeline. Asks for it on first use.
export function getVisuals(m: MediaItem | undefined, offline = false): Visuals | undefined {
  if (!m || m.sequenceId) return undefined
  const have = cache.get(m.path)
  if (have !== undefined) return have || undefined
  if (offline || asked.has('v:' + m.path)) return undefined
  asked.add('v:' + m.path)
  window.api
    .mediaVisuals(request(m))
    .then(async (r) => {
      if (!r) {
        asked.delete('v:' + m.path) // offline or failed: try again another time
        return
      }
      const v: Visuals = { tw: r.tw || 0, th: r.th || 0, count: r.count || 0, step: r.step || 0, peaks: r.peaks, rate: r.rate || 50 }
      if (r.sprite) {
        const img = new Image()
        img.src = r.sprite
        await img.decode().catch(() => {})
        if (img.naturalWidth) v.img = img
      }
      cache.set(m.path, v)
      bump()
    })
    .catch(() => asked.delete('v:' + m.path))
  return undefined
}

// One small picture for the Media list (quick to make, it does not read the whole file).
export function getPoster(m: MediaItem, offline = false): string | undefined {
  if (m.sequenceId) return undefined
  const have = posters.get(m.path)
  if (have !== undefined) return have || undefined
  if (offline || !m.hasVideo || asked.has('p:' + m.path)) return undefined
  asked.add('p:' + m.path)
  window.api
    .mediaPoster(request(m))
    .then((url) => {
      posters.set(m.path, url)
      if (url) bump()
    })
    .catch(() => {})
  return undefined
}

// Draw the visible part of a clip's filmstrip. x0 = the clip pixel that sits at the canvas's left edge.
// frozen: a freeze frame shows the one picture at clipIn all the way along.
export function drawFilmstrip(ctx: CanvasRenderingContext2D, v: Visuals, w: number, h: number, clipIn: number, zoom: number, x0: number, frozen = false, mirror = 0): void {
  if (!v.img || !v.count) return
  const slotW = Math.max(4, (v.tw * h) / v.th)
  // slots are pinned to the file's own time, so trimming or splitting a clip does not shuffle its pictures
  const origin = clipIn * zoom + x0 // file-time pixels at the canvas's left edge
  for (let k = Math.floor(origin / slotW); k * slotW - origin < w; k++) {
    // (mirror: a clip that plays backwards. Its pictures run the other way: the file's mirror, see shared/reverse.ts)
    const t0 = frozen ? clipIn : ((k + 0.5) * slotW) / zoom
    const t = mirror && !frozen ? Math.max(0, mirror - t0) : t0
    const i = v.step > 0 ? Math.max(0, Math.min(v.count - 1, Math.floor(t / v.step))) : 0
    ctx.drawImage(v.img, i * v.tw, 0, v.tw, v.th, k * slotW - origin, 0, slotW, h)
  }
}

// volume: the clip's gain, or a function giving it at a clip pixel (when it has volume keyframes)
export function drawWaveform(ctx: CanvasRenderingContext2D, v: Visuals, w: number, h: number, clipIn: number, zoom: number, x0: number, volume: number | ((px: number) => number), mirror = 0): void {
  const p = v.peaks
  if (!p || !p.length) return
  const mid = h / 2
  const gainAt = typeof volume === 'function' ? volume : () => volume
  ctx.fillStyle = 'rgba(255,255,255,0.62)'
  ctx.beginPath()
  for (let x = 0; x < w; x++) {
    const at = clipIn + (x0 + x) / zoom
    const t0 = mirror ? mirror - at - 1 / zoom : at // (a clip that plays backwards: the sound of the file's mirror)
    const i0 = Math.max(0, Math.floor(t0 * v.rate))
    const i1 = Math.min(p.length, Math.max(i0 + 1, Math.ceil((t0 + 1 / zoom) * v.rate)))
    let peak = 0
    for (let i = i0; i < i1; i++) if (p[i] > peak) peak = p[i]
    const amp = Math.min(1, Math.pow(peak / 255, 0.7) * Math.max(0, Math.min(2, gainAt(x0 + x))))
    const bar = Math.max(1, amp * (h - 2))
    ctx.rect(x, mid - bar / 2, 1, bar)
  }
  ctx.fill()
}
