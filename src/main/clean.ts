// Noise reduction: a cleaned copy of a file's sound. The noise (hiss, hum, room tone) is learned
// from the quietest moment of the recording, then taken out of all of it with ffmpeg's "afftdn".
// The copy is made once per file and strength, in the background, and kept in the app's own cache
// folder (never next to the footage). The preview plays that copy and the export reads the very
// same copy, so the two cannot differ.
//
// The copy keeps the recording's own channels and its place in time: sample 0 of the copy is time
// 0 of the file, so a clip's In point means the same moment in both.
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { audibleTracks } from '../shared/mixer'
import { DenoiseLevel, denoiseAmount } from '../shared/audio'
import type { ExportRange, Project } from '../shared/project'
import { FFMPEG } from './media'

const VERSION = 2
const PRINT = 0.36 // seconds of noise it learns from
// ffmpeg's afftdn hands every sample back 1200 samples late (25 ms at 48 kHz, whatever its
// settings) and keeps the last 1200 to itself. Left alone, a cleaned voice would lag its picture.
// So that much silence is added at the end before the filter and the same amount is cut from the
// start after it: the copy is exactly as long as the recording and in step with it.
// (tests/noise-test checks the timing against the recording.)
const DELAY = 1200
const MAX_BYTES = 6 * 1024 ** 3 // the cache is kept under this: the copies used longest ago go first
const cacheDir = () => path.join(app.getPath('userData'), 'cache', 'clean')

function keyFor(file: string, level: DenoiseLevel): string {
  const st = fs.statSync(file)
  return crypto.createHash('sha1').update(`${VERSION}|${file.toLowerCase()}|${st.size}|${Math.round(st.mtimeMs)}|${level}`).digest('hex').slice(0, 24)
}

function run(args: string[], onLine?: (line: string) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn(FFMPEG, args, { windowsHide: true })
    let out = ''
    let err = ''
    let rest = ''
    proc.stdout.on('data', (b: Buffer) => {
      const text = rest + b.toString()
      const lines = text.split(/\r?\n/)
      rest = lines.pop() || ''
      if (onLine) lines.forEach(onLine)
      else out += lines.join('\n') + '\n'
    })
    proc.stderr.on('data', (b: Buffer) => {
      err = (err + b.toString()).slice(-4000)
    })
    proc.on('error', reject)
    proc.on('close', (code) => (code === 0 ? resolve(out + rest) : reject(new Error(`The sound could not be cleaned (ffmpeg ${code}):\n${err.slice(-500)}`))))
  })
}

// The quietest moment of the file that is not plain digital silence: where only the noise is
// heard. Returns where it starts (seconds) and how long the file's sound is; at = null when the
// file is too short or has no such moment.
export async function quietSpot(file: string): Promise<{ at: number | null; seconds: number }> {
  const WIN = 0.125
  const levels: number[] = []
  await run(['-hide_banner', '-nostats', '-v', 'error', '-vn', '-i', file, '-af', `aresample=16000:first_pts=0,asetnsamples=n=2000:p=0,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-`, '-f', 'null', '-'], (line) => {
    const m = /RMS_level=(-?[\d.]+|-?inf|nan)/.exec(line)
    if (m) levels.push(isFinite(Number(m[1])) ? Number(m[1]) : -200)
  })
  const seconds = levels.length * WIN
  let best = -1
  let bestLevel = Infinity
  for (let i = 0; i + 2 < levels.length; i++) {
    const loudest = Math.max(levels[i], levels[i + 1], levels[i + 2])
    const quietest = Math.min(levels[i], levels[i + 1], levels[i + 2])
    if (quietest < -84) continue // digital silence: there is no noise in it to learn
    if (loudest < bestLevel) {
      bestLevel = loudest
      best = i
    }
  }
  return { at: best < 0 ? null : best * WIN, seconds }
}

async function make(file: string, level: DenoiseLevel, out: string, onProgress?: (fraction: number) => void): Promise<void> {
  await fs.promises.mkdir(cacheDir(), { recursive: true })
  onProgress?.(0.02)
  const spot = await quietSpot(file)
  onProgress?.(0.15)
  const nr = denoiseAmount(level)
  const part = out.replace(/\.wav$/, '.part.wav')
  const tell = (line: string) => {
    const m = /^out_time_(?:us|ms)=(\d+)/.exec(line)
    if (m && spot.seconds > 0) onProgress?.(Math.min(0.99, 0.15 + 0.85 * (Number(m[1]) / 1e6 / spot.seconds)))
  }
  const common = ['-y', '-hide_banner', '-nostats', '-v', 'error', '-progress', 'pipe:1']
  if (spot.at === null) {
    // nothing to learn the noise from: it works the noise out as it goes
    await run([...common, '-vn', '-i', file, '-af', `aresample=48000:first_pts=0,apad=pad_len=${DELAY},afftdn=nr=${nr}:nf=-45:tn=1,atrim=start_sample=${DELAY},asetpts=PTS-STARTPTS`, '-c:a', 'pcm_s16le', part], tell)
  } else {
    // The quiet moment is played to the filter first, so it has learned the noise before the real
    // sound starts; that lead-in is cut off again at the end.
    const graph =
      `[0:a]aresample=48000,asetpts=PTS-STARTPTS[noise];[1:a]aresample=48000:first_pts=0[all];` +
      `[noise][all]concat=n=2:v=0:a=1,apad=pad_len=${DELAY},asendcmd=c='0.0 afftdn sn start; ${(PRINT - 0.02).toFixed(2)} afftdn sn stop',afftdn=nr=${nr}:nf=-40,atrim=start_sample=${Math.round(PRINT * 48000) + DELAY},asetpts=PTS-STARTPTS[out]`
    await run([...common, '-vn', '-ss', spot.at.toFixed(3), '-t', String(PRINT), '-i', file, '-vn', '-i', file, '-filter_complex', graph, '-map', '[out]', '-c:a', 'pcm_s16le', part], tell)
  }
  await fs.promises.rename(part, out)
  onProgress?.(1)
  prune().catch(() => {})
}

const inUse = new Set<string>() // copies given out since the editor started: the preview may be playing them
// keep the cache under its size: the copies that were used longest ago are deleted first
// (never one that is in use now)
async function prune(): Promise<void> {
  const names = (await fs.promises.readdir(cacheDir())).filter((n) => n.endsWith('.wav') && !n.endsWith('.part.wav'))
  const files = await Promise.all(names.map(async (n) => ({ file: path.join(cacheDir(), n), st: await fs.promises.stat(path.join(cacheDir(), n)) })))
  let total = files.reduce((s, f) => s + f.st.size, 0)
  for (const f of files.sort((a, b) => a.st.mtimeMs - b.st.mtimeMs)) {
    if (total <= MAX_BYTES) break
    if (inUse.has(f.file)) continue
    await fs.promises.unlink(f.file).catch(() => {})
    total -= f.st.size
  }
}

const jobs = new Map<string, Promise<string>>()
let line: Promise<unknown> = Promise.resolve() // one file at a time

// The cleaned copy of a file's sound: made now if it is not there yet. Resolves with its path.
export function ensureClean(file: string, level: DenoiseLevel, onProgress?: (fraction: number) => void): Promise<string> {
  let key: string
  try {
    key = keyFor(file, level)
  } catch {
    return Promise.reject(new Error(`The file is offline: ${file}`))
  }
  const out = path.join(cacheDir(), `${key}.wav`)
  inUse.add(out)
  if (fs.existsSync(out)) {
    const now = new Date()
    fs.promises.utimes(out, now, now).catch(() => {}) // (used just now: it stays in the cache longest)
    return Promise.resolve(out)
  }
  const running = jobs.get(key)
  if (running) return running
  const job = line.then(() => make(file, level, out, onProgress)).then(() => out)
  line = job.catch(() => {})
  jobs.set(key, job)
  job.finally(() => jobs.delete(key)).catch(() => {})
  return job
}

// For an export (or measuring the mix): the cleaned copy of every clip that asks for one and is
// heard in the range. Returns clip id -> the file to read its sound from.
// strict: a clip that cannot be cleaned stops the export (rather than exporting it noisy).
export async function cleanFiles(project: Project, range?: ExportRange | null, strict = true): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const heard = audibleTracks(project.tracks)
  const media = new Map(project.media.map((m) => [m.id, m]))
  for (const c of project.clips) {
    if (!c.denoise || c.off || !heard.has(c.trackId)) continue
    if (range && (c.start >= range.end || c.start + c.duration <= range.start)) continue
    const m = media.get(c.mediaId)
    if (!m || m.sequenceId || !m.hasAudio || !fs.existsSync(m.path)) continue
    try {
      out.set(c.id, await ensureClean(m.path, c.denoise))
    } catch (e) {
      if (strict) throw new Error(`The noise reduction of "${c.name || m.name}" could not be made: ${String((e as Error).message || e).split('\n')[0]}`)
    }
  }
  return out
}
