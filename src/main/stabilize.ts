// Stabilizing shaky footage (see shared/stabilize.ts for the idea). Two steps with ffmpeg's
// "vidstab", both on a stretch of the ORIGINAL file:
//   look   (vidstabdetect)     how the camera moved between frames -> a small ".trf" file
//   steady (vidstabtransform)  each frame moved the other way, the picture enlarged just enough
// The "look" result is kept per file and stretch; the steadied COPY for the preview (no wider or
// taller than 1080 on its short side, easy to play) is kept per strength. Everything lives in the
// app's own cache folder, never next to the footage.
//
// The EXPORT does not use the copy. It reads the same stretch of the original file with the same
// ffmpeg seek, runs the same "steady" step with the same .trf file and settings, and then takes
// the frames the clip needs: the original's quality, the preview's motion.
import { ChildProcess, spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import type { ExportRange, Project } from '../shared/project'
import { isStabilize, SMOOTH_SECONDS, StabilizeLevel, stableRange } from '../shared/stabilize'
import { FFMPEG } from './media'

// (2: the picture is moved with "bilinear" resampling. "bicubic" took nearly three times as long on 3K
// footage, in the copy and in every export, for a picture that measured 46 dB from this one: the same to the eye.)
const VERSION = 2
const SIDE = 1080 // the short side of the preview copy at most
const MAX_BYTES = 10 * 1024 ** 3 // the cache is kept under this: what was used longest ago goes first
const cacheDir = () => path.join(app.getPath('userData'), 'cache', 'stable')

export interface StableResult {
  copy: string // the steadied copy for the preview
  start: number // the moment of the file (seconds) the copy's first frame shows
  zoom: number // how much the picture was enlarged to hide its moving edges, in percent
  // for the export:
  trf: string // the camera path
  ss: string // where the stretch starts and how long it is, exactly as ffmpeg was given them
  t: string
  from: number
  options: string // the settings of the "steady" step
}

function lookKey(file: string, from: number, to: number, ref: number | null): string {
  const st = fs.statSync(file)
  return crypto.createHash('sha1').update(`${VERSION}|${file.toLowerCase()}|${st.size}|${Math.round(st.mtimeMs)}|${from}|${to}|${ref ?? ''}`).digest('hex').slice(0, 24)
}

// (run in the cache folder: the .trf file is then named without a path, which ffmpeg's filter settings cannot take a Windows drive letter in)
let current: ChildProcess | null = null
function run(args: string[], seconds: number, onProgress?: (fraction: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn(FFMPEG, args, { windowsHide: true, cwd: cacheDir() })
    current = proc
    let err = ''
    let rest = ''
    proc.stdout.on('data', (b: Buffer) => {
      const lines = (rest + b.toString()).split(/\r?\n/)
      rest = lines.pop() || ''
      for (const line of lines) {
        const m = /^out_time_(?:us|ms)=(\d+)/.exec(line)
        if (m && seconds > 0) onProgress?.(Math.min(1, Number(m[1]) / 1e6 / seconds))
      }
    })
    proc.stderr.on('data', (b: Buffer) => {
      err = (err + b.toString()).slice(-20000)
    })
    proc.on('error', reject)
    proc.on('close', (code) => {
      if (current === proc) current = null
      if (code === 0) resolve(err)
      else reject(new Error(`The footage could not be steadied (ffmpeg ${code}):\n${err.slice(-500)}`))
    })
  })
}

const inUse = new Set<string>() // files given out since the editor started: the preview or an export may be reading them
async function prune(): Promise<void> {
  const names = await fs.promises.readdir(cacheDir())
  const files = await Promise.all(names.filter((n) => !n.includes('.part.')).map(async (n) => ({ file: path.join(cacheDir(), n), st: await fs.promises.stat(path.join(cacheDir(), n)) })))
  let total = files.reduce((s, f) => s + f.st.size, 0)
  for (const f of files.sort((a, b) => a.st.mtimeMs - b.st.mtimeMs)) {
    if (total <= MAX_BYTES) break
    if (inUse.has(f.file)) continue
    await fs.promises.unlink(f.file).catch(() => {})
    total -= f.st.size
  }
}
const touch = (file: string) => {
  const now = new Date()
  fs.promises.utimes(file, now, now).catch(() => {}) // (used just now: it stays in the cache longest)
}

const stepOptions = (level: StabilizeLevel, fps: number): string =>
  level === 'lock' ? 'tripod=1:optzoom=1:interpol=bilinear' : `smoothing=${Math.max(1, Math.round(SMOOTH_SECONDS[level] * (fps > 0 ? fps : 30)))}:optzoom=1:interpol=bilinear`

async function make(file: string, from: number, to: number, level: StabilizeLevel, ref: number | null, fps: number, onProgress?: (fraction: number) => void): Promise<StableResult> {
  await fs.promises.mkdir(cacheDir(), { recursive: true })
  const key = lookKey(file, from, to, ref)
  const ss = from.toFixed(6)
  const t = (to - from).toFixed(6)
  const trf = path.join(cacheDir(), `${key}.trf`)
  const lookInfo = path.join(cacheDir(), `${key}.json`)
  const copy = path.join(cacheDir(), `${key}_${level}.mp4`)
  const copyInfo = path.join(cacheDir(), `${key}_${level}.json`)
  const options = stepOptions(level, fps)
  const readJson = <T>(f: string): T | null => {
    try {
      return JSON.parse(fs.readFileSync(f, 'utf8')) as T
    } catch {
      return null
    }
  }
  // ---- look: how the camera moved ----
  let look = fs.existsSync(trf) ? readJson<{ start: number }>(lookInfo) : null
  if (!look) {
    // "hold still": the frame everything is lined up with, counted from the start of the stretch
    const tripod = ref !== null ? `:tripod=${Math.max(1, Math.round((ref - from) * (fps > 0 ? fps : 30)) + 1)}` : ''
    const part = `${key}.part.trf`
    const log = await run(
      // (the second, tiny branch only tells when the first frame of the stretch is: the copy starts there)
      ['-y', '-hide_banner', '-nostats', '-v', 'info', '-progress', 'pipe:1', '-ss', ss, '-t', t, '-i', file, '-filter_complex', `[0:v:0]split[a][b];[a]vidstabdetect=shakiness=8:accuracy=15:stepsize=6:mincontrast=0.25${tripod}:result=${part}[x];[b]select='eq(n,0)',showinfo[y]`, '-map', '[x]', '-f', 'null', '-', '-map', '[y]', '-f', 'null', '-'],
      to - from,
      (f) => onProgress?.(f * 0.45)
    )
    const first = /pts_time:\s*(-?[\d.]+)/.exec(log)
    look = { start: from + Math.max(0, first ? Number(first[1]) : 0) }
    await fs.promises.rename(path.join(cacheDir(), part), trf)
    await fs.promises.writeFile(lookInfo, JSON.stringify(look), 'utf8')
  }
  // ---- steady: the copy for the preview ----
  let made = fs.existsSync(copy) ? readJson<{ zoom: number }>(copyInfo) : null
  if (!made) {
    const part = `${key}_${level}.part.mp4`
    const scale = `scale='if(gt(iw,ih),-2,trunc(min(${SIDE},iw)/2)*2)':'if(gt(iw,ih),trunc(min(${SIDE},ih)/2)*2,-2)':flags=bilinear,format=yuv420p`
    const log = await run(
      // (every frame of the stretch, each at its own moment counted from the first: no frames added or dropped)
      ['-y', '-hide_banner', '-nostats', '-v', 'info', '-progress', 'pipe:1', '-ss', ss, '-t', t, '-i', file, '-map', '0:v:0', '-vf', `vidstabtransform=input=${key}.trf:${options},${scale},setpts=PTS-STARTPTS`, '-fps_mode', 'passthrough', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-g', '12', '-bf', '0', '-an', '-movflags', '+faststart', '-f', 'mp4', part],
      to - from,
      (f) => onProgress?.(0.45 + f * 0.54)
    )
    const zoom = /Final zoom:\s*(-?[\d.]+)/.exec(log)
    made = { zoom: zoom ? Math.round(Number(zoom[1]) * 10) / 10 : 0 }
    await fs.promises.rename(path.join(cacheDir(), part), copy)
    await fs.promises.writeFile(copyInfo, JSON.stringify(made), 'utf8')
    prune().catch(() => {})
  }
  onProgress?.(1)
  for (const f of [trf, lookInfo, copy, copyInfo]) {
    inUse.add(f)
    touch(f)
  }
  return { copy, start: look.start, zoom: made.zoom, trf, ss, t, from, options }
}

const jobs = new Map<string, Promise<StableResult>>()
let line: Promise<unknown> = Promise.resolve() // one piece of work at a time
let stopped = false

// The steadied copy of a stretch of a file, with what the export needs to do the same. Made now
// if it is not there yet.
export function ensureStable(file: string, from: number, to: number, level: StabilizeLevel, ref: number | null, fps: number, onProgress?: (fraction: number) => void): Promise<StableResult> {
  if (!isStabilize(level)) return Promise.reject(new Error('Unknown strength.'))
  let id: string
  try {
    id = `${lookKey(file, from, to, ref)}_${level}`
  } catch {
    return Promise.reject(new Error(`The file is offline: ${file}`))
  }
  const running = jobs.get(id)
  if (running) return running
  const job = line.then(() => (stopped ? Promise.reject(new Error('The editor is closing.')) : make(file, from, to, level, ref, fps, onProgress)))
  line = job.catch(() => {})
  jobs.set(id, job)
  job.finally(() => jobs.delete(id)).catch(() => {})
  return job
}

// For an export: every clip of the project that is stabilized gets its camera path copied into
// the render's own folder (ffmpeg is started there), and says where in the file to start reading
// and which filter steadies it. The work is done first if it is not done yet.
export async function stableFiles(project: Project, dir: string, range?: ExportRange | null): Promise<Map<string, { ss: string; t: string; from: number; filter: string }>> {
  const out = new Map<string, { ss: string; t: string; from: number; filter: string }>()
  const video = new Set(project.tracks.filter((tr) => tr.kind === 'video').map((tr) => tr.id))
  const media = new Map(project.media.map((m) => [m.id, m]))
  const copied = new Map<string, string>()
  for (const c of project.clips) {
    if (!isStabilize(c.stabilize) || c.off || !video.has(c.trackId)) continue
    if (range && (c.start >= range.end || c.start + c.duration <= range.start)) continue
    const m = media.get(c.mediaId)
    if (!m || m.sequenceId || m.kind !== 'video' || !fs.existsSync(m.path)) continue
    const r = stableRange(c, m.duration || 0)
    if (!r) continue
    let done: StableResult
    try {
      done = await ensureStable(m.path, r.from, r.to, c.stabilize, r.ref, m.fps || project.settings.fps)
    } catch (e) {
      throw new Error(`"${c.name || m.name}" could not be stabilized: ${String((e as Error).message || e).split('\n')[0]}`)
    }
    let name = copied.get(done.trf)
    if (!name) {
      name = `stab_${copied.size}.trf`
      await fs.promises.copyFile(done.trf, path.join(dir, name))
      copied.set(done.trf, name)
    }
    out.set(c.id, { ss: done.ss, t: done.t, from: done.from, filter: `vidstabtransform=input=${name}:${done.options}` })
  }
  return out
}

// the editor is closing: work that is half done is given up (it is done again next time)
export function stopStable(): void {
  stopped = true
  try {
    current?.kill()
  } catch {
    /* already gone */
  }
}
