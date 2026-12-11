// Noise reduction, on the window's side: which files are being cleaned, how far along they are,
// and where each cleaned copy is. The work itself is done by ffmpeg in the main process
// (main/clean.ts). Until a copy is ready the preview plays the sound as recorded.
import type { DenoiseLevel } from '../../shared/audio'
import { setState } from './store'

export interface CleanJob {
  status: 'working' | 'ready' | 'failed'
  path?: string // the cleaned copy
  stamp?: number // goes up each time a copy is made ready (a copy made again plays from a fresh address)
  fraction?: number // how far along (0..1)
  error?: string
}
const jobs = new Map<string, CleanJob>()
const waiting = new Map<string, Promise<string>>()
const keyOf = (file: string, level: string) => `${file}|${level}`
let ticks = 0
let stamps = 0
const changed = () => setState({ cleanTick: ++ticks }) // (so the Sound tab and the timeline draw again)
const nameOf = (file: string) => file.split(/[\\/]/).pop() || file

let listening = false
function listen(): void {
  if (listening) return
  listening = true
  window.api.onCleanProgress((p) => {
    const job = jobs.get(keyOf(p.file, p.level))
    if (!job || job.status !== 'working') return
    job.fraction = p.fraction
    changed()
  })
}

// The cleaned copy of a file's sound. Starts making it when nobody has asked yet.
export function whenClean(file: string, level: DenoiseLevel): Promise<string> {
  const key = keyOf(file, level)
  const have = waiting.get(key)
  if (have) return have
  listen()
  jobs.set(key, { status: 'working', fraction: 0 })
  changed()
  const p = window.api.cleanSound(file, level).then(
    (path) => {
      jobs.set(key, { status: 'ready', path, stamp: ++stamps })
      changed()
      return path
    },
    (e) => {
      const error = String((e as Error)?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '').split('\n')[0]
      jobs.set(key, { status: 'failed', error })
      setState({ status: `The noise could not be taken out of ${nameOf(file)}: ${error}` })
      changed()
      throw new Error(error)
    }
  )
  p.catch(() => {})
  waiting.set(key, p)
  return p
}
// Where the cleaned copy is, when it is ready (null until then). Asking starts the work.
export function cleanedCopy(file: string, level: DenoiseLevel): { path: string; stamp: number } | null {
  const key = keyOf(file, level)
  if (!jobs.has(key)) whenClean(file, level).catch(() => {})
  const job = jobs.get(key)
  return job?.status === 'ready' && job.path ? { path: job.path, stamp: job.stamp || 0 } : null
}
export const cleanJob = (file: string, level: DenoiseLevel): CleanJob | undefined => jobs.get(keyOf(file, level))
// A cleaned copy would not play (it was deleted from the cache while the editor was open): forget
// it, so the next look asks for it again and it is made anew. Until then the recorded sound plays.
export function cleanLost(copy: string): void {
  for (const [key, job] of jobs) {
    if (job.status !== 'ready' || job.path !== copy) continue
    jobs.delete(key)
    waiting.delete(key)
    changed()
  }
}
// after a failure: try again the next time it is asked for
export function forgetFailed(file: string, level: DenoiseLevel): void {
  const key = keyOf(file, level)
  if (jobs.get(key)?.status === 'failed') {
    jobs.delete(key)
    waiting.delete(key)
  }
}
