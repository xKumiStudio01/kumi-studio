// A take lives outside the project until Accept. Only the monitor reads it. It cannot
// leak into a save, autosave or the export of another sequence.
import type { Clip, Key, Project } from '../../shared/project'
import { authoredScene, camProp, CAM_RANGE, type CamField, type SceneCamera } from '../../shared/scene'
import { valueAt } from '../../shared/ease'
import { clamp } from '../../shared/camera-settings'
import { getPlayhead, getState, commit, setState, subscribe } from './store'
import { engine } from './engine'
import { useSyncExternalStore } from 'react'

export type Tracks = Partial<Record<CamField, Key[]>>
type Take = {
  original: Project
  shot: Clip
  first: number
  last: number
  tracks: Tracks
  preview: Clip
  review: boolean
  stopped: number
}
let take: Take | undefined
const listeners = new Set<() => void>()
function announce() { listeners.forEach(l => l()) }
function listen(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } }
export const currentTake = () => take
export const useTake = () => useSyncExternalStore(listen,currentTake)
export const monitorClip = (c: Clip) => take?.shot === c ? take.preview : c
export const recording = (id: string) => take?.shot.id === id && !take.review
const snap = (t: number, fps: number) => Math.round(t*fps)/fps
// Iterative maximum deviation from each line. Every discarded sample must fit the
// requested error, including reversals and complete turns with identical endpoints.
export function reduceKeys(keys: Key[], tolerance: number) {
  if (keys.length < 2) return keys
  if (keys.every(q => q.v === keys[0].v)) return keys.slice(0,1)
  const keep = new Set([0, keys.length-1])
  const work = [[0, keys.length-1]]
  while (work.length) {
    const [lo,hi] = work.pop()!
    const a = keys[lo], b = keys[hi]
    let worst = tolerance, split = -1
    for (let i=lo+1;i<hi;i++) {
      const q = keys[i]
      const error = Math.abs(q.v-a.v-(b.v-a.v)*(q.t-a.t)/(b.t-a.t))
      if (error > worst) { worst = error; split = i }
    }
    if (split > 0) {
      keep.add(split)
      work.push([lo,split],[split,hi])
    }
  }
  return keys.filter((_,i) => keep.has(i))
}
export function startTake(c: Clip, range?: {start: number; end: number}) {
  if (take) throw new Error('Accept or cancel the current take first.')
  const original = getState().project
  const fps = original.settings.fps
  const first = snap((range?.start ?? c.start)-c.start,fps)
  const last = snap((range?.end ?? c.start+c.duration)-c.start,fps)
  if (!Number.isFinite(first+last) || first<0 || last>c.duration+.0001 || last<=first || (last-first)*fps>36000)
    throw new Error('Choose a range within the shot of 1 to 36,000 frames.')
  engine.pause()
  engine.seek(c.start+first)
  take = { original, shot:c, first, last, tracks:{}, preview:c, review:false, stopped:last }
  setState({selection:[c.id], sideTab:'clip',status:'Recording camera • Drag to turn, Shift to move, wheel to zoom.'})
  announce()
  engine.play()
  return { recording:true, first, last }
}
function frameOf(t: Take) {
  return clamp(snap(getPlayhead().time-t.shot.start,t.original.settings.fps),t.first,t.last)
}
export function operate(id: string, patch: Partial<SceneCamera>) {
  const t = take
  if (!t || !recording(id)) return false
  const time = frameOf(t)
  const keys = { ...t.preview.keys }
  for (const f of Object.keys(patch) as CamField[]) {
    const v = patch[f]!
    if (!Number.isFinite(v)) continue
    const prop = camProp(f)
    const points = t.tracks[f] ||= [{ t:t.first, v:authoredScene(t.shot,t.shot.start+t.first).camera[f] }]
    while (points.length && points[points.length-1].t >= time) points.pop()
    points.push({t:time, v:clamp(v,...CAM_RANGE[f])})
    keys[prop] = points
  }
  t.preview = { ...t.shot, keys }
  return true
}
// Hold between gestures, interpolate dropped frames within a gesture.
export function grab(id: string, fields: CamField[]) {
  if (!take || !recording(id)) return
  const cam = authoredScene(take.preview,getPlayhead().time).camera
  operate(id,Object.fromEntries(fields.map(f=>[f,cam[f]])))
}
export function reviewTake(smooth = 0, tolerance = .002) {
  const t = take
  if (!t) throw new Error('No camera take.')
  if (!Number.isFinite(smooth) || smooth<0 || smooth>1 || !Number.isFinite(tolerance) || tolerance<0 || tolerance>1)
    throw new Error('Use smoothing and tolerance from 0 to 1.')
  const {shot,first,original} = t
  const fps = original.settings.fps
  if (!t.review) t.stopped = Math.min(t.last,Math.max(first+1/fps,frameOf(t)))
  t.review = true
  engine.pause()
  const keys = {...shot.keys}
  const end = t.stopped
  for (const f of Object.keys(t.tracks) as CamField[]) {
    const prop = camProp(f), old = keys[prop] || []
    const samples: Key[] = []
    const radius = Math.round(smooth*fps*.2)
    for (let i=0;i<=Math.round((end-first)*fps);i++) {
      const time = first+i/fps
      let sum = 0, weights = 0
      for (let j=-radius;j<=radius;j++) {
        const w = radius+1-Math.abs(j)
        sum += w*valueAt(t.tracks[f],clamp(time+j/fps,first,end),0)
        weights += w
      }
      samples.push({t:time,v:sum/weights})
    }
    const reduced = reduceKeys(samples,tolerance)
    if (reduced.length === 1) reduced.push(samples[samples.length-1])
    const base = shot.scene!.camera[f]
    // Guard both sides of the punch. Keep all keys outside, plus boundary
    // samples so interpolation doesn't run over the rest of the shot.
    const left = old.filter(k=>k.t < first-1e-7), right = old.filter(k=>k.t > end+1e-7)
    const guard = (time: number) => ({t:time,v:valueAt(old,time,base)})
    if (first>0 && (!left.length || left[left.length-1].t < first-1/fps-1e-7)) left.push(guard(first-1/fps))
    if (end < shot.duration-1e-7 && (!right.length || right[0].t > end+1/fps+1e-7)) right.unshift(guard(end+1/fps))
    keys[prop] = [...left,...reduced,...right]
  }
  take = { ...t, preview:{...shot,keys} }
  engine.seek(shot.start+first)
  announce()
  setState({status:'Review the take with Play. Accept to write keys, or cancel to keep the original.'})
  return {review:true,tracks:Object.keys(t.tracks),end:shot.start+end}
}
export function finishTake(accept: boolean) {
  const t = take
  if (!t) throw new Error('No camera take.')
  if (accept && !t.review) throw new Error('Stop the recording to review it first.')
  take = undefined
  engine.pause()
  announce()
  const changed = accept && t.original === getState().project && !!Object.keys(t.tracks).length
  if (changed) commit({...t.original, clips:t.original.clips.map(c=>c===t.shot ? t.preview : c)})
  setState({status:changed ? 'Camera take saved as keyframes.' : 'Original camera kept.'})
  return { accepted:changed }
}
export function recordingTick(time: number) {
  if (take && !take.review && time >= take.shot.start+take.last-1e-7) reviewTake()
}
// A project replacement or an unrelated edit must never be overwritten by a stale take.
export function watchTakes() {
  subscribe(() => {
    if (take && take.original !== getState().project) {
      take = undefined
      announce()
      engine.pause()
      setState({status:'Camera take cancelled because the project changed.'})
    }
  })
}
