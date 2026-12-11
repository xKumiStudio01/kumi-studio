// Stabilizing: taking the shake out of handheld footage. clip.stabilize says how much.
//
// How it works (main/stabilize.ts does the work, with ffmpeg's "vidstab"):
//   1. the stretch of the file the clip uses, plus a little on each side, is LOOKED AT once: how
//      the camera moved from each frame to the next is written to a small file;
//   2. from that, each frame is moved (and turned) the opposite way, so that what is left is the
//      smooth part of the camera's path; the picture is enlarged a little so the edges that move
//      in and out stay out of sight.
// The preview shows a steadied COPY of that stretch (made in the background, kept in the app's
// cache). The export does step 2 again on the ORIGINAL frames with the very same camera path, so
// it has the original's quality and the same motion as the preview.
import { Clip, sourceOffset } from './project'

// light / medium / strong: how much of the camera's own movement is ironed out (over how long a
// time its path is averaged). lock: every frame is lined up with one frame, as if on a tripod.
export type StabilizeLevel = 'light' | 'medium' | 'strong' | 'lock'
export const STABILIZE_CHOICES: { id: 'off' | StabilizeLevel; name: string; what: string }[] = [
  { id: 'off', name: 'Off', what: 'The footage as it was shot.' },
  { id: 'light', name: 'Light', what: 'Takes out the small, quick shake and keeps the camera’s own moves as they are.' },
  { id: 'medium', name: 'Medium', what: 'The usual choice for handheld footage: the shake goes, pans and walks become smooth.' },
  { id: 'strong', name: 'Strong', what: 'Irons out nearly everything, slow sway included. The picture is enlarged more.' },
  { id: 'lock', name: 'Hold still', what: 'As if on a tripod: every frame is lined up with the first one. Only for a shot where the camera was meant to stand still.' }
]
export const isStabilize = (v: unknown): v is StabilizeLevel => v === 'light' || v === 'medium' || v === 'strong' || v === 'lock'
// over how many seconds (each way) the camera's path is averaged
export const SMOOTH_SECONDS: Record<Exclude<StabilizeLevel, 'lock'>, number> = { light: 0.33, medium: 0.85, strong: 2 }

// The stretch of the file that is looked at for a clip: what the clip uses, with PAD seconds more
// on each side (a steady path needs to see a little before and after, and a transition plays a
// little of the clip beyond its ends), widened to whole steps of GRID seconds so that a small
// trim does not ask for the work again. ref: for "hold still", the moment every frame is lined up
// with (the clip's first frame).
export const STABLE_PAD = 2
export const STABLE_GRID = 2
export function stableRange(c: Pick<Clip, 'in' | 'duration' | 'speed' | 'keys' | 'freeze' | 'stabilize'>, mediaSeconds: number): { from: number; to: number; ref: number | null } | null {
  if (!isStabilize(c.stabilize) || c.freeze || !(mediaSeconds > 0)) return null
  const a = c.in
  const b = c.in + sourceOffset(c as Clip, c.duration)
  const from = Math.max(0, Math.floor((Math.min(a, b) - STABLE_PAD) / STABLE_GRID) * STABLE_GRID)
  const to = Math.min(mediaSeconds, Math.ceil((Math.max(a, b) + STABLE_PAD) / STABLE_GRID) * STABLE_GRID)
  if (!(to - from > 0.2)) return null
  return { from, to, ref: c.stabilize === 'lock' ? Math.round(Math.max(from, a) * 1000) / 1000 : null }
}
// One name for a piece of work: the same file, stretch, strength (and reference) is the same work.
export const stableKey = (file: string, r: { from: number; to: number; ref: number | null }, level: StabilizeLevel): string => `${file}|${r.from}|${r.to}|${level}|${r.ref ?? ''}`
