// Finding the cuts INSIDE one video file ("Cut at scene changes").
//
// A film that was made elsewhere, or generated whole by a video model, comes in as one long file with
// its cuts baked in. To rearrange or shorten its shots it has to become one clip a shot first.
//
// Main (main/scenes.ts) has ffmpeg say for every frame of the clip's stretch how much the picture
// changed from the frame before (its "scene" score, 0..1). What counts as a cut is decided HERE, in
// plain JS, so the suite can try the rule on numbers: a cut is one frame that changes a lot while the
// frames around it change little. Fast action, a shaking camera or falling dust change every frame a
// bit, for a while; a cut changes one frame a lot. So a frame is a cut when its score is
//   - at least `least`,
//   - at least `over` times what is usual just around it (the middle value of the six frames
//     before and the six after), and
//   - the largest within `gap` seconds either side (the frame right after a cut often scores too).
// Measured on a generated ten-shot film, its two previz exports and a made-up film of six stretches:
// "medium" found every cut on its exact frame and none in three single takes full of movement;
// "low" missed cuts between shots of the same place; "high" cut a shaking close-up in three.
// A dissolve between two shots is not one frame's change, and is not found.
import { Clip, localAtOffset, sourceOffset } from './project'

export type SceneLevel = 'low' | 'medium' | 'high'
export const SCENE_LEVELS: Record<SceneLevel, { least: number; over: number; what: string }> = {
  low: { least: 0.25, over: 8, what: 'only the plainest cuts' },
  medium: { least: 0.1, over: 6, what: 'every hard cut (the usual choice)' },
  high: { least: 0.05, over: 4, what: 'also faint cuts; may cut inside a shot with a lot of movement' }
}
export const sceneLevel = (v: unknown): SceneLevel => {
  const s = String(v ?? '').trim().toLowerCase()
  return s === 'low' || s === 'high' ? s : 'medium'
}
// one frame: [its time, how much the picture changed from the frame before it]
export type FrameChange = [number, number]
export const SCENE_GAP = 0.3 // seconds: no two cuts closer than this
const AROUND = 6 // frames each side that say what is usual
const QUIET = 0.004 // (a still picture changes by nothing: "six times nothing" must not make every flicker a cut)

// The times of the frames that are the FIRST frame of a new shot.
export function findCuts(frames: FrameChange[], level: SceneLevel = 'medium', gap = SCENE_GAP): number[] {
  const { least, over } = SCENE_LEVELS[level] || SCENE_LEVELS.medium
  const out: number[] = []
  for (let i = 1; i < frames.length; i++) {
    const [t, s] = frames[i]
    if (s < least) continue
    const near: number[] = []
    for (let k = -AROUND; k <= AROUND; k++) if (k && frames[i + k]) near.push(frames[i + k][1])
    near.sort((a, b) => a - b)
    if (s < over * Math.max(near[near.length >> 1] || 0, QUIET)) continue
    let top = true
    for (let k = i - 1; k >= 0 && t - frames[k][0] < gap; k--) if (frames[k][1] > s) top = false
    for (let k = i + 1; k < frames.length && frames[k][0] - t < gap; k++) if (frames[k][1] >= s) top = false
    if (top) out.push(t)
  }
  return out
}

// Where a clip is cut for cuts found in its file (`fileCuts`: seconds into the FILE). Each lands on the
// first frame of the timeline that shows the new shot, so no piece starts with a frame of the shot
// before it. A clip that plays faster, slower or on a speed ramp is cut where those moments play.
export function cutTimesFor(c: Clip, fileCuts: number[], fps: number): number[] {
  const used = sourceOffset(c, c.duration)
  const out: number[] = []
  for (const f of fileCuts) {
    const s = f - c.in
    if (s <= 0 || s >= used) continue
    const t = Math.ceil((c.start + localAtOffset(c, s)) * fps - 1e-4) / fps
    if (t < c.start + 0.5 / fps || t > c.start + c.duration - 0.5 / fps) continue
    if (!out.length || t - out[out.length - 1] > 0.5 / fps) out.push(t)
  }
  return out
}
