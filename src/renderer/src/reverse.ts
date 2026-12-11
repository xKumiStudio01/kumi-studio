// Clips that play backwards, on the window's side: which backwards copies are being made, how far
// along they are, and where each one is. The work itself is done by ffmpeg in the main process
// (main/reverse.ts; shared/reverse.ts has the idea). Until a copy is ready the clip shows nothing
// and is silent: its file cannot be played backwards as it is.
import type { Clip, MediaItem } from '../../shared/project'
import { canReverse, reverseKey, reverseRange } from '../../shared/reverse'
import { setState } from './store'

export interface ReverseJob {
  status: 'working' | 'ready' | 'failed'
  path?: string // the backwards copy
  start?: number // the moment of the file's MIRROR its first frame (or sample) shows
  stamp?: number // goes up each time a copy is made ready (a copy made again plays from a fresh address)
  fraction?: number // how far along (0..1)
  error?: string
}
const jobs = new Map<string, ReverseJob>()
let ticks = 0
let stamps = 0
const changed = () => setState({ reverseTick: ++ticks }) // (so the Clip tab and the timeline draw again)

let listening = false
function listen(): void {
  if (listening) return
  listening = true
  window.api.onReverseProgress((p) => {
    const job = jobs.get(p.key)
    if (!job || job.status !== 'working') return
    job.fraction = p.fraction
    changed()
  })
}

type Ask = { key: string; file: string; from: number; to: number; start: number; kind: 'view' | 'sound'; denoise: string }
// What a clip asks for: the file, the stretch of it, picture or sound (null: not a clip that plays backwards).
// sound: the clip is on an audio track.
export function reverseAsk(c: Clip, m: MediaItem | undefined, sound: boolean): Ask | null {
  if (!c.reverse || !m || !canReverse(c, m, sound ? 'audio' : 'video')) return null
  const r = reverseRange(c, m)
  if (!r) return null
  const kind = sound ? 'sound' : 'view'
  const denoise = sound ? c.denoise || '' : ''
  return { key: reverseKey(m.path, r, kind, denoise), file: m.path, ...r, kind, denoise }
}

function begin(a: Ask): void {
  listen()
  jobs.set(a.key, { status: 'working', fraction: 0 })
  changed()
  window.api.reverse(a.key, a.file, a.from, a.to, a.kind, a.denoise).then(
    (r) => {
      jobs.set(a.key, { status: 'ready', path: r.path, start: a.start, stamp: ++stamps })
      changed()
    },
    (e) => {
      const error = String((e as Error)?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '').split('\n')[0]
      jobs.set(a.key, { status: 'failed', error })
      setState({ status: `${a.file.split(/[\\/]/).pop()} could not be played backwards: ${error}` })
      changed()
    }
  )
}
// The backwards copy for a clip, when it is ready (null until then). Asking starts the work.
export function reversedCopy(c: Clip, m: MediaItem | undefined, sound: boolean): { path: string; start: number; stamp: number } | null {
  const a = reverseAsk(c, m, sound)
  if (!a) return null
  if (!jobs.has(a.key)) begin(a)
  const job = jobs.get(a.key)
  return job?.status === 'ready' && job.path ? { path: job.path, start: job.start || 0, stamp: job.stamp || 0 } : null
}
export function reverseJob(c: Clip, m: MediaItem | undefined, sound: boolean): ReverseJob | undefined {
  const a = reverseAsk(c, m, sound)
  return a ? jobs.get(a.key) : undefined
}
// A copy would not play (it was deleted from the cache while the editor was open): forget it, so
// the next look asks for it again.
export function reverseLost(copy: string): void {
  for (const [key, job] of jobs) {
    if (job.status !== 'ready' || job.path !== copy) continue
    jobs.delete(key)
    changed()
  }
}
// after a failure: try again the next time it is asked for
export function forgetFailedReverse(c: Clip, m: MediaItem | undefined, sound: boolean): void {
  const a = reverseAsk(c, m, sound)
  if (a && jobs.get(a.key)?.status === 'failed') jobs.delete(a.key)
}
