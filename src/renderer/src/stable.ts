// Stabilizing, on the window's side: which stretches of which files are being steadied, how far
// along they are, and where each steadied copy is. The work itself is done by ffmpeg in the main
// process (main/stabilize.ts). Until a copy is ready the preview shows the footage as it was shot.
import type { Clip, MediaItem } from '../../shared/project'
import { stableKey, stableRange, StabilizeLevel } from '../../shared/stabilize'
import { setState } from './store'

export interface StableJob {
  status: 'working' | 'ready' | 'failed'
  path?: string // the steadied copy
  start?: number // the moment of the file (seconds) its first frame shows
  zoom?: number // how much the picture was enlarged, in percent
  stamp?: number // goes up each time a copy is made ready (a copy made again plays from a fresh address)
  fraction?: number // how far along (0..1)
  error?: string
}
const jobs = new Map<string, StableJob>()
let ticks = 0
let stamps = 0
const changed = () => setState({ stableTick: ++ticks }) // (so the Clip tab and the timeline draw again)

let listening = false
function listen(): void {
  if (listening) return
  listening = true
  window.api.onStableProgress((p) => {
    const job = jobs.get(p.key)
    if (!job || job.status !== 'working') return
    job.fraction = p.fraction
    changed()
  })
}

// What a clip asks for: the file, the stretch of it, the strength (null: the clip is not one that is stabilized).
export function stableAsk(c: Clip, m: MediaItem | undefined): { key: string; file: string; from: number; to: number; ref: number | null; level: StabilizeLevel; fps: number } | null {
  if (!m || m.sequenceId || m.kind !== 'video' || !c.stabilize) return null
  const r = stableRange(c, m.duration || 0)
  if (!r) return null
  return { key: stableKey(m.path, r, c.stabilize), file: m.path, ...r, level: c.stabilize, fps: m.fps || 30 }
}

function begin(a: NonNullable<ReturnType<typeof stableAsk>>): void {
  listen()
  jobs.set(a.key, { status: 'working', fraction: 0 })
  changed()
  window.api.stabilize(a.key, a.file, a.from, a.to, a.level, a.ref, a.fps).then(
    (r) => {
      jobs.set(a.key, { status: 'ready', path: r.path, start: r.start, zoom: r.zoom, stamp: ++stamps })
      changed()
    },
    (e) => {
      const error = String((e as Error)?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '').split('\n')[0]
      jobs.set(a.key, { status: 'failed', error })
      setState({ status: `${a.file.split(/[\\/]/).pop()} could not be stabilized: ${error}` })
      changed()
    }
  )
}
// The steadied copy for a clip, when it is ready (null until then, and for a clip that is not
// stabilized). Asking starts the work.
export function stableCopy(c: Clip, m: MediaItem | undefined): { path: string; start: number; stamp: number } | null {
  const a = stableAsk(c, m)
  if (!a) return null
  if (!jobs.has(a.key)) begin(a)
  const job = jobs.get(a.key)
  return job?.status === 'ready' && job.path ? { path: job.path, start: job.start || 0, stamp: job.stamp || 0 } : null
}
export function stableJob(c: Clip, m: MediaItem | undefined): StableJob | undefined {
  const a = stableAsk(c, m)
  return a ? jobs.get(a.key) : undefined
}
// A copy would not play (it was deleted from the cache while the editor was open): forget it, so
// the next look asks for it again. Until then the footage shows as it was shot.
export function stableLost(copy: string): void {
  for (const [key, job] of jobs) {
    if (job.status !== 'ready' || job.path !== copy) continue
    jobs.delete(key)
    changed()
  }
}
// after a failure: try again the next time it is asked for
export function forgetFailedStable(c: Clip, m: MediaItem | undefined): void {
  const a = stableAsk(c, m)
  if (a && jobs.get(a.key)?.status === 'failed') jobs.delete(a.key)
}
