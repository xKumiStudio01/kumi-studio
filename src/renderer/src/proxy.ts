// Lighter copies ("proxies") of heavy video, on the window's side: how heavy each file is, which
// copies are being made, how far along they are, and where each finished copy is. The work itself
// is done by ffmpeg in the main process (main/proxy.ts). Until a copy is ready, and whenever
// "show the originals" is on, the preview shows the original file.
import type { MediaWeight } from '../../shared/proxy'
import { setState } from './store'

export interface ProxyJob {
  status: 'working' | 'ready' | 'failed'
  path?: string // the lighter copy
  stamp?: number // goes up each time a copy is made ready (a copy made again plays from a fresh address)
  fraction?: number // how far along (0..1)
  error?: string
}
const jobs = new Map<string, ProxyJob>()
const waiting = new Map<string, Promise<string>>()
const weights = new Map<string, MediaWeight | null>() // null = asked, no answer yet
let ticks = 0
let stamps = 0
const changed = () => setState({ proxyTick: ++ticks }) // (so the Media tab, the banner and the monitor draw again)
const nameOf = (file: string) => file.split(/[\\/]/).pop() || file

// How heavy a file is to edit with (null until the answer is in; asking once starts the look).
export function weightOf(file: string): MediaWeight | null {
  const have = weights.get(file)
  if (have !== undefined) return have
  weights.set(file, null)
  window.api
    .mediaWeight(file)
    .then((w) => {
      weights.set(file, w)
      changed()
    })
    .catch(() => {})
  return null
}

let listening = false
function listen(): void {
  if (listening) return
  listening = true
  window.api.onProxyProgress((p) => {
    const job = jobs.get(p.file)
    if (!job || job.status !== 'working') return
    job.fraction = p.fraction
    changed()
  })
}

// The lighter copy of a file. Starts making it when nobody has asked yet.
export function whenProxy(file: string): Promise<string> {
  const have = waiting.get(file)
  if (have) return have
  listen()
  jobs.set(file, { status: 'working', fraction: 0 })
  changed()
  const p = window.api.makeProxy(file).then(
    (path) => {
      jobs.set(file, { status: 'ready', path, stamp: ++stamps })
      changed()
      return path
    },
    (e) => {
      const error = String((e as Error)?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '').split('\n')[0]
      jobs.set(file, { status: 'failed', error })
      setState({ status: `A lighter copy of ${nameOf(file)} could not be made: ${error}` })
      changed()
      throw new Error(error)
    }
  )
  p.catch(() => {})
  waiting.set(file, p)
  return p
}
// Where the lighter copy is, when it is ready (null until then). Asking starts the work.
export function proxyCopy(file: string): { path: string; stamp: number } | null {
  if (!jobs.has(file)) whenProxy(file).catch(() => {})
  const job = jobs.get(file)
  return job?.status === 'ready' && job.path ? { path: job.path, stamp: job.stamp || 0 } : null
}
export const proxyJob = (file: string): ProxyJob | undefined => jobs.get(file)
// A copy would not play (it was deleted from the cache while the editor was open): forget it, so
// the next look asks for it again and it is made anew. Until then the original shows.
export function proxyLost(copy: string): void {
  for (const [file, job] of jobs) {
    if (job.status !== 'ready' || job.path !== copy) continue
    jobs.delete(file)
    waiting.delete(file)
    changed()
  }
}
// after a failure: try again the next time it is asked for
export function forgetFailedProxy(file: string): void {
  if (jobs.get(file)?.status === 'failed') {
    jobs.delete(file)
    waiting.delete(file)
  }
}
