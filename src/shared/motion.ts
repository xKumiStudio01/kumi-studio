// Where a clip's picture sits in the frame (position, size, crop, opacity), fades, and cross
// dissolves. Pure maths shared by the preview (engine.ts) and the export (export.ts), so the two
// always agree.
import { Clip, clipEnd, isDrawn, localAtOffset, Project, Transform } from './project'
import { cleanTransition, isPlainDissolve, Transition } from './transitions'

export const NEUTRAL_TRANSFORM: Transform = { x: 0.5, y: 0.5, scale: 1, cropL: 0, cropT: 0, cropR: 0, cropB: 0, opacity: 1 }
export function isNeutralTransform(t?: Partial<Transform> | null): boolean {
  if (!t) return true
  const m = { ...NEUTRAL_TRANSFORM, ...t }
  return m.x === 0.5 && m.y === 0.5 && m.scale === 1 && !m.cropL && !m.cropT && !m.cropR && !m.cropB && m.opacity === 1 && !m.rotation && !m.flipH && !m.flipV
}
// Only position / size / crop (opacity aside): decides whether the export can use its plain "fit in the frame" path.
export function isPlainPlacement(t?: Partial<Transform> | null): boolean {
  return isNeutralTransform(t ? { ...t, opacity: 1 } : t)
}

export interface Placement {
  // the part of the source picture that is used (pixels of the source)
  sx: number
  sy: number
  sw: number
  sh: number
  // where that part lands in the frame (frame pixels; may reach outside the frame)
  dx: number
  dy: number
  dw: number
  dh: number
}
// scale 1 = the whole picture fits inside the frame. x / y are where its centre sits (0..1 of the frame).
export function placement(W: number, H: number, srcW: number, srcH: number, tr?: Partial<Transform> | null): Placement {
  const t = { ...NEUTRAL_TRANSFORM, ...(tr || {}) }
  const k = Math.min(W / srcW, H / srcH) * t.scale
  const fw = srcW * k
  const fh = srcH * k
  const left = t.x * W - fw / 2
  const top = t.y * H - fh / 2
  const l = Math.max(0, Math.min(0.95, t.cropL))
  const r = Math.max(0, Math.min(0.95 - l, t.cropR))
  const tp = Math.max(0, Math.min(0.95, t.cropT))
  const b = Math.max(0, Math.min(0.95 - tp, t.cropB))
  return {
    sx: srcW * l,
    sy: srcH * tp,
    sw: srcW * (1 - l - r),
    sh: srcH * (1 - tp - b),
    dx: left + fw * l,
    dy: top + fh * tp,
    dw: fw * (1 - l - r),
    dh: fh * (1 - tp - b)
  }
}
// The scale at which the picture fills the whole frame (no bars), for the "Fill" button.
export function fillScale(W: number, H: number, srcW: number, srcH: number): number {
  return Math.max(W / srcW, H / srcH) / Math.min(W / srcW, H / srcH)
}
// A picture's own pixels against the frame's. Scale 1 means "fits the frame", which says nothing
// about how big the file really is: a 1728 x 3072 clip in a 1080 x 1920 frame is shown at 62.5 %
// of its real size (fit = 0.625) and can be made 1.6 times bigger (real = 1.6) before one of its
// pixels covers more than one pixel of the frame, which is where it starts to look soft.
//   fit:   how big one pixel of the picture is at scale 1 (below 1 = the file is bigger than the frame)
//   real:  the scale at which the picture is shown at its real size (the "Real size" button)
//   shown: how big one pixel of the picture is at this scale (above 1 = it is being enlarged)
export function sizeFacts(W: number, H: number, srcW: number, srcH: number, scale = 1): { fit: number; real: number; shown: number } {
  const fit = Math.min(W / srcW, H / srcH)
  return { fit, real: 1 / fit, shown: fit * scale }
}

// ---- cross dissolves ----
// A clip with `dissolve` blends in from the clip right before it on the same track. The blend is
// centred on the cut, so the earlier clip plays a little past its end (tail) and the later clip
// starts a little before its start (lead), using spare footage beyond their edges. With no
// spare footage on one side, the blend sits on the other side of the cut.
export interface Blend {
  lead: number // seconds this clip is shown / heard before its start
  tail: number // seconds after its end
  inFrom?: number // the blend that brings this clip in: where it starts on the timeline, and how long it is
  inLen?: number
  outFrom?: number // the blend that takes this clip out (it is the earlier clip of a dissolve)
  outLen?: number
  // a transition other than a plain cross dissolve (video tracks only): its kind, and the clip on the other side
  inKind?: Transition
  inWith?: string
  outWith?: string
}
const EPS = 1e-4

export function clipBlends(p: Project): Map<string, Blend> {
  const out = new Map<string, Blend>()
  const media = new Map(p.media.map((m) => [m.id, m]))
  const get = (id: string) => {
    let b = out.get(id)
    if (!b) out.set(id, (b = { lead: 0, tail: 0 }))
    return b
  }
  const spareAfter = (c: Clip) => {
    const m = media.get(c.mediaId)
    if (isDrawn(c) || c.freeze || !m || m.kind === 'image') return Infinity
    return Math.max(0, localAtOffset(c, m.duration - c.in) - c.duration) // in timeline seconds: until the file runs out
  }
  const spareBefore = (c: Clip) => (isDrawn(c) || c.freeze || media.get(c.mediaId)?.kind === 'image' ? Infinity : Math.max(0, -localAtOffset(c, -c.in)))
  const byTrack = new Map<string, Clip[]>()
  const videoTracks = new Set(p.tracks.filter((t) => t.kind === 'video').map((t) => t.id))
  for (const c of p.clips) {
    if (c.off) continue // a clip that is turned off takes no part in a dissolve
    if (!byTrack.has(c.trackId)) byTrack.set(c.trackId, [])
    byTrack.get(c.trackId)!.push(c)
  }
  for (const list of byTrack.values()) {
    list.sort((a, b) => a.start - b.start)
    for (let i = 1; i < list.length; i++) {
      const A = list[i - 1]
      const B = list[i]
      const d = B.dissolve || 0
      if (d <= 0 || Math.abs(clipEnd(A) - B.start) > EPS) continue
      let before = Math.min(d / 2, spareBefore(B), A.duration / 2)
      let after = Math.min(d / 2, spareAfter(A), B.duration / 2)
      // what one side cannot give, the other side takes if it can
      before = Math.min(d - after, spareBefore(B), A.duration / 2)
      after = Math.min(d - before, spareAfter(A), B.duration / 2)
      if (before + after < 2 / p.settings.fps) continue
      const from = B.start - before
      Object.assign(get(B.id), { lead: before, inFrom: from, inLen: before + after })
      Object.assign(get(A.id), { tail: after, outFrom: from, outLen: before + after })
      if (videoTracks.has(B.trackId) && !isPlainDissolve(B.transition)) {
        Object.assign(get(B.id), { inKind: cleanTransition(B.transition), inWith: A.id })
        get(A.id).outWith = B.id
      }
    }
  }
  return out
}

// The part of a clip that falls inside an export of timeline seconds R0..R1, in whole frames.
// from: where the clip starts showing (its start, less a dissolve's lead). skip: seconds of the clip
// before the export begins. f0..f1: the export frames it covers. k1: the clip's own frame number at f0.
export interface ClipWindow {
  from: number
  ws: number
  we: number
  skip: number
  f0: number
  f1: number
  k1: number
}
export function clipWindow(c: Clip, b: Blend | undefined, R0: number, R1: number, fps: number): ClipWindow | null {
  const lead = b?.lead || 0
  const from = c.start - lead
  const len = c.duration + lead + (b?.tail || 0)
  const ws = Math.max(from, R0)
  const we = Math.min(from + len, R1)
  if (we - ws <= 1e-6) return null
  const f0 = Math.round((ws - R0) * fps)
  const f1 = Math.round((we - R0) * fps)
  if (f1 <= f0) return null
  const skip = ws - from
  return { from, ws, we, skip, f0, f1, k1: Math.round(skip * fps) }
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))

// How strongly a clip shows (picture: opacity, sound: volume) at time t, from its fades and dissolves. 0..1.
export function fadeFactor(c: Clip, b: Blend | undefined, t: number, sound: boolean): number {
  let f = 1
  // (in a transition other than a plain dissolve the picture is not faded: the two clips are joined another way)
  if (b?.inLen) f *= sound || !b.inKind ? clamp01((t - b.inFrom!) / b.inLen) : 1
  else if (c.fadeIn && c.fadeIn > 0) f *= clamp01((t - c.start) / c.fadeIn)
  if (b?.outLen) {
    // the picture underneath stays solid while the next one blends in over it; the sound fades out
    if (sound) f *= 1 - clamp01((t - b.outFrom!) / b.outLen)
  } else if (c.fadeOut && c.fadeOut > 0) f *= clamp01((clipEnd(c) - t) / c.fadeOut)
  return f
}
