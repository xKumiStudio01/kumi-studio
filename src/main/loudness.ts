// How loud something is, measured the way streaming services do it (EBU R128: LUFS and true
// peak), with the bundled ffmpeg. Two things can be measured: a piece of one media file, and the
// whole mix of the timeline exactly as the export would make it.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { channelPan, ClipChannels } from '../shared/audio'
import type { Loudness } from '../shared/audio'
import { ExportRange, Project, projectDuration } from '../shared/project'
import { addAudioMix } from './export'
import { FFMPEG, FFPROBE } from './media'
import { execFile } from 'node:child_process'

// ffmpeg's summary at the end of an ebur128 run -> numbers
export function parseLoudness(log: string): Loudness {
  const tail = log.slice(log.lastIndexOf('Summary:'))
  const num = (re: RegExp) => {
    const m = re.exec(tail)
    if (!m) return null
    const v = Number(m[1])
    return isFinite(v) ? v : null
  }
  const lufs = num(/I:\s+(-?[\d.]+|-?inf)\s+LUFS/)
  const peak = num(/Peak:\s+(-?[\d.]+|-?inf)\s+dBFS/)
  const range = num(/LRA:\s+(-?[\d.]+)\s+LU/)
  return { lufs: lufs !== null && lufs > -69.9 ? lufs : null, peak: peak !== null && peak > -99 ? Math.round(peak * 10) / 10 : null, ...(range !== null ? { range } : {}) }
}
// the average level of the left and the right side, from an astats run in the same log
function parseSides(log: string): [number | null, number | null] | undefined {
  const side = (n: number) => {
    const m = new RegExp(`Channel: ${n}\\s*\\n[^\\n]*RMS level dB: (-?[\\d.]+|-?inf|nan)`).exec(log)
    if (!m) return undefined
    const v = Number(m[1])
    return isFinite(v) && v > -110 ? Math.round(v * 10) / 10 : null
  }
  const l = side(1)
  const r = side(2)
  return l === undefined || r === undefined ? undefined : [l, r]
}

function run(args: string[], cwd?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn(FFMPEG, args, { windowsHide: true, cwd })
    let err = ''
    proc.stderr.on('data', (b: Buffer) => {
      err = (err + b.toString()).slice(-6000)
    })
    proc.on('error', reject)
    proc.on('close', (code) => (code === 0 ? resolve(err) : reject(new Error(`Could not measure the loudness (ffmpeg ${code}):\n${err.slice(-600)}`))))
  })
}

const METER = 'ebur128=peak=true:framelog=quiet'
const cache = new Map<string, Loudness>()

// A piece of one file (seconds of the file), as it is on disk: no volume, fades or speed applied.
// channels: the clip's left / right choice ("left", "right", "mix"), which changes how loud it is.
// `sides` in the answer is always the recording itself, before that choice.
export async function measureFile(file: string, start: number, duration: number, channels?: string | null): Promise<Loudness> {
  let stamp = ''
  try {
    const st = fs.statSync(file)
    stamp = `${st.size}:${st.mtimeMs}`
  } catch {
    throw new Error(`The file is offline: ${file}`)
  }
  const sides0 = channelPan(channels as ClipChannels | null)
  const key = `${file}|${stamp}|${start.toFixed(3)}|${duration.toFixed(3)}|${sides0}`
  const have = cache.get(key)
  if (have) return have
  const log = await run(['-hide_banner', '-nostats', '-ss', Math.max(0, start).toFixed(4), '-t', Math.max(0.05, duration).toFixed(4), '-i', file, '-vn', '-af', `aformat=sample_rates=48000:channel_layouts=stereo,astats=measure_overall=none:measure_perchannel=RMS_level,${sides0 ? `${sides0},` : ''}${METER}`, '-f', 'null', '-'])
  const out = parseLoudness(log)
  const sides = parseSides(log)
  if (sides) out.sides = sides
  cache.set(key, out)
  return out
}

// The whole mix (or the In/Out range of it), built by the same code as the export's sound.
export async function measureMix(project: Project, range?: ExportRange | null): Promise<Loudness & { seconds: number }> {
  // (clips that play backwards are measured from their backwards copies, as they will be exported)
  project = await (await import('./reverse')).reversedProject(project, range, { video: false, strict: false })
  const total = projectDuration(project)
  const R0 = range ? range.start : 0
  const R1 = range ? range.end : total
  const D = R1 - R0
  if (!(D > 0)) throw new Error('The timeline is empty.')
  const args = ['-hide_banner', '-nostats', '-f', 'lavfi', '-t', D.toFixed(4), '-i', 'anullsrc=r=48000:cl=stereo']
  const graph: string[] = []
  // files that are offline are left out here (the export itself refuses to run without them)
  const media = new Map(project.media.filter((m) => fs.existsSync(m.path)).map((m) => [m.id, m]))
  // (clips with noise reduction are measured cleaned, as they will be exported)
  const { cleanFiles } = await import('./clean')
  addAudioMix(project, media, R0, R1, args, graph, 1, '0:a', 'mix', await cleanFiles(project, range, false))
  graph.push(`[mix]${METER}[measured]`)
  const graphFile = path.join(os.tmpdir(), `vedit-loud-${Date.now()}-${Math.round(Math.random() * 1e6)}.txt`)
  fs.writeFileSync(graphFile, graph.join(';\n'), 'utf8')
  try {
    const log = await run([...args, '-filter_complex_script', graphFile, '-map', '[measured]', '-t', D.toFixed(4), '-f', 'null', '-'])
    return { ...parseLoudness(log), seconds: D }
  } finally {
    fs.promises.unlink(graphFile).catch(() => {})
  }
}

// How many channels a file's sound has (1 = mono, 2 = stereo). 0 = no sound, or it cannot be read.
const channelCache = new Map<string, number>()
export function audioChannels(file: string): Promise<number> {
  let stamp = ''
  try {
    const st = fs.statSync(file)
    stamp = `${file}|${st.size}:${st.mtimeMs}`
  } catch {
    return Promise.resolve(0)
  }
  const have = channelCache.get(stamp)
  if (have !== undefined) return Promise.resolve(have)
  return new Promise((resolve) => {
    execFile(FFPROBE, ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=channels', '-of', 'csv=p=0', file], { windowsHide: true }, (err, out) => {
      const n = err ? 0 : Math.max(0, Math.round(Number(String(out).trim().split(/\r?\n/)[0]) || 0))
      channelCache.set(stamp, n)
      resolve(n)
    })
  })
}
