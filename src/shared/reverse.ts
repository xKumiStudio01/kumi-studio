// Playing a clip backwards: clip.reverse.
//
// THE IDEA THAT KEEPS EVERY EDIT WORKING: a reversed clip reads its file in a MIRROR. In the
// mirror the file's last frame comes first. The clip's `in`, its speed and speed ramp, trims,
// splits, slips and transitions then mean what they always mean, counted in the mirror's time,
// and none of that code has to know that the clip plays backwards:
//
//     moment of the file  =  mirrorOf(media) - (moment of the mirror)
//
// Only what really READS the file turns a mirror time back into a file time: the preview and the
// export (they play a backwards COPY of the stretch the clip uses, made by main/reverse.ts), the
// thumbnails and waveform on the timeline, a loudness measurement, the timeline file for another
// editor. Switching Reverse on or off rewrites `in` once (reverseIn), so the clip keeps showing
// the same stretch of footage.
//
// A browser cannot play a video file backwards smoothly, which is why the preview needs a copy;
// the export reads a copy as well (made the same way, at the original's size and quality), so
// the two show the same frame at every moment.
import { Clip, MediaItem, sourceOffset } from './project'

type MirrorOf = Pick<MediaItem, 'duration' | 'fps' | 'kind'>

// How long a file's mirror is, in seconds. For a video file it is a whole number of the file's
// own frames, so that frame k of the file is exactly frame (frames - 1 - k) of the mirror; for a
// sound file it is simply the file's length.
export function mirrorOf(m: MirrorOf): number {
  const d = m.duration > 0 ? m.duration : 0
  const f = m.kind === 'video' && m.fps && m.fps > 0 ? m.fps : 0
  return f ? Math.ceil(d * f - 1e-3) / f : d
}

const tidy = (x: number): number => Math.round(x * 1e6) / 1e6

// The clip's `in` after Reverse is switched (on or off: it is the same sum both ways), so that the
// clip keeps the stretch of footage it has.
export function reverseIn(c: Clip, m: MirrorOf): number {
  return tidy(Math.max(0, mirrorOf(m) - (c.in + sourceOffset(c, c.duration))))
}

// The moment of the FILE at which the stretch a reversed clip uses begins (its lowest moment).
export const fileIn = (c: Clip, m: MirrorOf): number => (c.reverse ? reverseIn(c, m) : c.in)

// Can this clip be played backwards at all? (footage and sound from a file; not a still, a
// title, a freeze frame or a sequence used as a clip)
export function canReverse(c: Clip, m: MediaItem | undefined, track: 'video' | 'audio' | undefined): boolean {
  if (!m || m.sequenceId || c.kind || c.freeze) return false
  if (!(m.duration > 0)) return false // (a file whose length is not known has no mirror to count in)
  return track === 'audio' ? m.hasAudio && m.kind !== 'image' : track === 'video' ? m.kind === 'video' : false
}

// The stretch a backwards copy is made of: what the clip uses, with PAD seconds more on each side
// (a transition plays a little of a clip beyond its ends), widened to whole steps of GRID seconds
// so that a small trim does not ask for the work again.
//   start      the moment of the MIRROR the copy's first frame (or sample) shows
//   from, to   the same stretch as moments of the FILE (to = mirror - start)
// For a video file the stretch begins and ends on the file's own frames, so that a frame of the
// copy is a frame of the file.
export const REVERSE_PAD = 2
export const REVERSE_GRID = 2
export function reverseRange(c: Pick<Clip, 'in' | 'duration' | 'speed' | 'keys' | 'freeze' | 'reverse'>, m: MirrorOf): { start: number; from: number; to: number } | null {
  if (!c.reverse || c.freeze) return null
  const M = mirrorOf(m)
  if (!(M > 0)) return null
  const a = c.in
  const b = c.in + sourceOffset(c as Clip, c.duration)
  let s0 = Math.max(0, Math.floor((Math.min(a, b) - REVERSE_PAD) / REVERSE_GRID) * REVERSE_GRID)
  let s1 = Math.min(M, Math.ceil((Math.max(a, b) + REVERSE_PAD) / REVERSE_GRID) * REVERSE_GRID)
  const f = m.kind === 'video' && m.fps && m.fps > 0 ? m.fps : 0
  if (f) {
    s0 = Math.floor(s0 * f + 1e-6) / f
    s1 = Math.min(M, Math.ceil(s1 * f - 1e-6) / f)
  }
  if (!(s1 - s0 > 0.05)) return null
  return { start: tidy(s0), from: tidy(Math.max(0, M - s1)), to: tidy(M - s0) }
}

// 'view': the copy the preview plays (not larger than Full HD, easy to play).
// 'full': the copy an export reads (the file's own size, colour depth and near its quality).
// 'sound': the sound of the stretch, backwards (the preview and the export use the same one).
export type ReverseKind = 'view' | 'full' | 'sound'
// One name for a piece of work: the same file, stretch and kind is the same work.
// (denoise: a sound clip with noise reduction is reversed from its cleaned sound)
export const reverseKey = (file: string, r: { from: number; to: number }, kind: ReverseKind, denoise = ''): string => `${file}|${r.from}|${r.to}|${kind}|${denoise}`
